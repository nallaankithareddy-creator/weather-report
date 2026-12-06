import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server/index.js';
import { loadConfig } from '../server/config.js';
import { buildDashboard, buildDaily, buildHourly, localDate } from '../server/openweather.js';
import { createWeatherService } from '../server/openweather.js';

const NOW = 1_700_000_000; // fixed UNIX seconds
const TZ = 0; // UTC for deterministic assertions

function currentPayload(overrides = {}) {
  return {
    coord: { lat: 51.5072, lon: -0.1276 },
    weather: [{ id: 803, main: 'Clouds', description: 'broken clouds', icon: '04d' }],
    main: {
      temp: 12.34,
      feels_like: 11.1,
      temp_min: 10,
      temp_max: 14,
      humidity: 71,
      pressure: 1012,
    },
    visibility: 10000,
    wind: { speed: 4.4, deg: 210, gust: 7.1 },
    clouds: { all: 75 },
    dt: NOW,
    sys: { country: 'GB', sunrise: NOW - 3600, sunset: NOW + 3600 },
    timezone: TZ,
    name: 'London',
    ...overrides,
  };
}

function forecastPayload() {
  const list = [];
  for (let i = 1; i <= 40; i += 1) {
    const dt = NOW + i * 3 * 3600;
    list.push({
      dt,
      main: { temp: 10 + (i % 5), feels_like: 9, temp_min: 8 + (i % 4), temp_max: 15 + (i % 3), humidity: 60 },
      weather: [{ id: 500, main: 'Rain', description: 'light rain', icon: '10d' }],
      wind: { speed: 3 },
      pop: i % 4 === 0 ? 0.8 : 0.1,
    });
  }
  return { list, city: { timezone: TZ } };
}

test('mapCurrentWeather + buildDashboard expose every required metric', () => {
  const data = buildDashboard(currentPayload(), forecastPayload());
  assert.equal(data.source, 'openweathermap');
  assert.equal(data.location.name, 'London');
  assert.equal(data.location.country, 'GB');
  assert.equal(data.current.temp, 12.3);
  assert.equal(data.current.humidity, 71);
  assert.equal(data.current.pressure, 1012);
  assert.equal(data.current.visibility, 10000);
  assert.equal(data.current.windSpeed, 4.4);
  assert.equal(data.current.condition.main, 'Clouds');
  assert.equal(data.current.isDay, true);
});

test('hourly forecast starts with "now" and returns 8 slots', () => {
  const data = buildDashboard(currentPayload(), forecastPayload());
  assert.equal(data.hourly.length, 8);
  assert.equal(data.hourly[0].isNow, true);
  assert.equal(data.hourly[1].dt, NOW + 3 * 3600);
  assert.equal(data.hourly[1].pop, 10);
  assert.ok(data.hourly.every((slot) => typeof slot.temp === 'number'));
});

test('daily aggregation yields five ordered days with min/max', () => {
  const data = buildDashboard(currentPayload(), forecastPayload());
  assert.equal(data.daily.length, 5);
  const dates = data.daily.map((day) => day.date);
  assert.deepEqual(dates, [...dates].sort());
  for (const day of data.daily) {
    assert.ok(day.max >= day.min);
    assert.ok(day.pop >= 0 && day.pop <= 100);
    assert.ok(day.condition.main.length > 0);
  }
});

test('localDate respects the city timezone offset', () => {
  // NOW is 2023-11-14T22:13:20Z, so a +12h zone is already on the next day.
  assert.equal(localDate(NOW, 0), '2023-11-14');
  assert.equal(localDate(NOW, 12 * 3600), '2023-11-15');
  assert.equal(localDate(NOW, -12 * 3600), '2023-11-14');
});

test('hourly handles a forecast list shorter than requested', () => {
  const short = { list: forecastPayload().list.slice(0, 2) };
  const current = buildDashboard(currentPayload(), short).current;
  const hourly = buildHourly(current, short);
  assert.equal(hourly.length, 3);
});

test('daily clamps to available data and stays ordered', () => {
  const short = { list: forecastPayload().list.slice(0, 3) };
  const current = buildDashboard(currentPayload(), short).current;
  const daily = buildDaily(current, short);
  assert.ok(daily.length >= 1 && daily.length <= 5);
});

function startServer(app) {
  const server = app.listen(0, '0.0.0.0');
  return once(server, 'listening').then(() => {
    const { port } = server.address();
    return { server, base: `http://0.0.0.0:${port}` };
  });
}

function baseConfig(overrides = {}) {
  return loadConfig({
    NODE_ENV: 'test',
    OPENWEATHERMAP_API_KEY: '',
    SUPABASE_URL: '',
    SUPABASE_ANON_KEY: '',
    ...overrides,
  });
}

test('GET /api/health reports provider configuration flags', async () => {
  const { server, base } = await startServer(createApp({ config: baseConfig() }));
  try {
    const response = await fetch(`${base}/api/health`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(body.weather.provider, 'openweathermap');
    assert.equal(body.weather.configured, false);
    assert.equal(body.weather.keySource, null);
    assert.equal(body.auth.configured, false);
  } finally {
    server.close();
  }
});

test('GET /api/weather without a key fails with a clear 503 code', async () => {
  const { server, base } = await startServer(createApp({ config: baseConfig() }));
  try {
    const response = await fetch(`${base}/api/weather?city=London`);
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.error.code, 'provider_not_configured');
  } finally {
    server.close();
  }
});

test('GET /api/weather validates coordinates and missing input', async () => {
  const { server, base } = await startServer(createApp({ config: baseConfig() }));
  try {
    const missing = await fetch(`${base}/api/weather`);
    assert.equal(missing.status, 400);
    assert.equal((await missing.json()).error.code, 'bad_request');

    const invalid = await fetch(`${base}/api/weather?lat=200&lon=10`);
    assert.equal(invalid.status, 400);
  } finally {
    server.close();
  }
});

test('GET /api/geo/search returns an empty list for short queries', async () => {
  const { server, base } = await startServer(createApp({ config: baseConfig() }));
  try {
    const response = await fetch(`${base}/api/geo/search?q=a`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { results: [] });
  } finally {
    server.close();
  }
});

test('protected endpoints require a session', async () => {
  const { server, base } = await startServer(createApp({ config: baseConfig() }));
  try {
    for (const path of ['/api/me', '/api/me/favorites', '/api/me/preferences', '/api/me/history']) {
      const response = await fetch(`${base}${path}`);
      assert.equal(response.status, 401, `${path} should require auth`);
      assert.equal((await response.json()).error.code, 'auth_required');
    }
  } finally {
    server.close();
  }
});

test('weather service proxies provider data, caches it, and never leaks the key', async () => {
  const seen = [];
  const fetchImpl = async (url) => {
    seen.push(String(url));
    const parsed = new URL(String(url));
    if (parsed.pathname === '/geo/1.0/direct') {
      return Response.json([{ name: 'London', country: 'GB', state: 'England', lat: 51.5072, lon: -0.1276 }]);
    }
    if (parsed.pathname === '/data/2.5/weather') return Response.json(currentPayload());
    if (parsed.pathname === '/data/2.5/forecast') return Response.json(forecastPayload());
    return new Response('not found', { status: 404 });
  };

  const config = baseConfig({ OPENWEATHERMAP_API_KEY: 'test-key-value' });
  const weather = createWeatherService(config, { fetchImpl });

  const first = await weather.getWeather({ city: 'London' });
  assert.equal(first.source, 'openweathermap');
  assert.equal(first.cached, false);
  assert.equal(first.current.temp, 12.3);
  assert.equal(first.daily.length, 5);

  const second = await weather.getWeather({ city: 'London' });
  assert.equal(second.cached, true, 'second call should be served from cache');
  assert.equal(seen.length, 3, 'geocode + 2 provider calls only once');

  assert.ok(seen.every((url) => url.includes('appid=test-key-value')), 'key sent to the provider');
  assert.ok(!JSON.stringify(first).includes('test-key-value'), 'key is never part of the payload');
});

test('weather service maps provider auth failures to an actionable error', async () => {
  const config = baseConfig({ OPENWEATHERMAP_API_KEY: 'bad-key' });
  const weather = createWeatherService(config, {
    fetchImpl: async () => new Response('{"cod":401}', { status: 401 }),
  });
  await assert.rejects(
    () => weather.getWeather({ city: 'London' }),
    (error) => {
      assert.equal(error.status, 502);
      assert.equal(error.code, 'provider_auth_failed');
      return true;
    },
  );
});

test('OPENWEATHERMAP_API_KEY is the canonical name and wins over legacy spellings', () => {
  const canonical = loadConfig({ OPENWEATHERMAP_API_KEY: 'canonical-key' });
  assert.equal(canonical.openWeather.apiKey, 'canonical-key');
  assert.equal(canonical.openWeather.configured, true);
  assert.equal(canonical.openWeather.keySource, 'OPENWEATHERMAP_API_KEY');

  const precedence = loadConfig({
    OPENWEATHERMAP_API_KEY: 'canonical',
    OPENWEATHER_API_KEY: 'legacy',
    OPENWEATHERAPI_KEY: 'legacy-nounderscore',
  });
  assert.equal(precedence.openWeather.apiKey, 'canonical', 'the canonical name wins');
  assert.equal(precedence.openWeather.keySource, 'OPENWEATHERMAP_API_KEY');

  for (const legacy of ['OPENWEATHER_API_KEY', 'OPENWEATHERAPI_KEY', 'OPENWEATHER_KEY']) {
    const alias = loadConfig({ [legacy]: 'legacy-key' });
    assert.equal(alias.openWeather.apiKey, 'legacy-key', `${legacy} still configures the provider`);
    assert.equal(alias.openWeather.keySource, legacy, 'the source variable is reported');
  }

  const blank = loadConfig({ OPENWEATHERMAP_API_KEY: '   ', OPENWEATHER_API_KEY: '' });
  assert.equal(blank.openWeather.configured, false, 'blank keys count as missing');
  assert.equal(blank.openWeather.keySource, null);
});

test('weather service reports unknown cities as 404', async () => {
  const config = baseConfig({ OPENWEATHERMAP_API_KEY: 'key' });
  const weather = createWeatherService(config, { fetchImpl: async () => Response.json([]) });
  await assert.rejects(
    () => weather.getWeather({ city: 'Atlantis' }),
    (error) => {
      assert.equal(error.status, 404);
      assert.equal(error.code, 'city_not_found');
      return true;
    },
  );
});
