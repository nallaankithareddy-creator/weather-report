import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server/index.js';
import { loadConfig } from '../server/config.js';
import { buildDashboard, buildDaily, buildHourly, localDate } from '../server/openweather.js';
import { createWeatherService } from '../server/openweather.js';
import { ApiError } from '../server/errors.js';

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
    if (parsed.pathname === '/data/2.5/air_pollution') {
      return Response.json({
        list: [
          {
            dt: 1_700_000_000,
            main: { aqi: 3 },
            components: { pm2_5: 12.5, pm10: 20.1, o3: 60.2, no2: 8.4, so2: 2.1, co: 210.5 },
          },
        ],
      });
    }
    if (parsed.pathname === '/data/3.0/onecall') {
      return Response.json({
        current: { uvi: 6.2 },
        alerts: [
          {
            event: 'Yellow warning of wind',
            sender_name: 'Met Office',
            start: 1_700_000_000,
            end: 1_700_003_600,
            description: 'Strong winds may disrupt travel.',
          },
        ],
      });
    }
    return new Response('not found', { status: 404 });
  };

  const config = baseConfig({ OPENWEATHERMAP_API_KEY: 'test-key-value' });
  const weather = createWeatherService(config, { fetchImpl });

  const first = await weather.getWeather({ city: 'London' });
  assert.equal(first.source, 'openweathermap');
  assert.equal(first.cached, false);
  assert.equal(first.current.temp, 12.3);
  assert.equal(first.daily.length, 5);
  assert.equal(first.airQuality.category, 'Moderate', 'AQI 3 maps to the provider\'s Moderate band');
  assert.equal(first.airQuality.pollutants.pm2_5, 12.5);
  assert.equal(first.uvIndex, 6.2, 'UV index comes from the One Call feed');
  assert.equal(first.alerts.length, 1);
  assert.equal(first.alerts[0].event, 'Yellow warning of wind');

  const second = await weather.getWeather({ city: 'London' });
  assert.equal(second.cached, true, 'second call should be served from cache');
  assert.equal(seen.length, 5, 'geocode + 4 provider calls happen only once');

  assert.ok(seen.every((url) => url.includes('appid=test-key-value')), 'key sent to the provider');
  assert.ok(!JSON.stringify(first).includes('test-key-value'), 'key is never part of the payload');
});

test('optional air quality and alert feeds degrade honestly instead of breaking the forecast', async () => {
  const fetchImpl = async (url) => {
    const parsed = new URL(String(url));
    if (parsed.pathname === '/geo/1.0/direct') {
      return Response.json([{ name: 'London', country: 'GB', state: 'England', lat: 51.5072, lon: -0.1276 }]);
    }
    if (parsed.pathname === '/data/2.5/weather') return Response.json(currentPayload());
    if (parsed.pathname === '/data/2.5/forecast') return Response.json(forecastPayload());
    // Air quality and One Call unavailable (for example One Call 3.0 without a
    // subscription): the dashboard must still render with null, not invented data.
    return new Response('not found', { status: 404 });
  };

  const config = baseConfig({ OPENWEATHERMAP_API_KEY: 'test-key-value' });
  const weather = createWeatherService(config, { fetchImpl });
  const data = await weather.getWeather({ city: 'London' });

  assert.equal(data.current.temp, 12.3, 'core forecast still works');
  assert.equal(data.airQuality, null);
  assert.equal(data.uvIndex, null);
  assert.equal(data.alerts, null, 'null means the feed is unavailable');
});

test('an empty One Call response means no alerts, which differs from unavailable', async () => {
  const fetchImpl = async (url) => {
    const parsed = new URL(String(url));
    if (parsed.pathname === '/geo/1.0/direct') {
      return Response.json([{ name: 'London', country: 'GB', state: 'England', lat: 51.5072, lon: -0.1276 }]);
    }
    if (parsed.pathname === '/data/2.5/weather') return Response.json(currentPayload());
    if (parsed.pathname === '/data/2.5/forecast') return Response.json(forecastPayload());
    if (parsed.pathname === '/data/3.0/onecall') return Response.json({ current: { uvi: 0 }, alerts: [] });
    return new Response('not found', { status: 404 });
  };

  const config = baseConfig({ OPENWEATHERMAP_API_KEY: 'test-key-value' });
  const weather = createWeatherService(config, { fetchImpl });
  const data = await weather.getWeather({ city: 'London' });

  assert.deepEqual(data.alerts, [], 'no active alerts is an empty list');
  assert.equal(data.uvIndex, 0, 'a zero UV index is real data, not missing data');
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

test('only OPENWEATHERMAP_API_KEY configures the provider', () => {
  const canonical = loadConfig({ OPENWEATHERMAP_API_KEY: 'canonical-key' });
  assert.equal(canonical.openWeather.apiKey, 'canonical-key');
  assert.equal(canonical.openWeather.configured, true);
  assert.equal(canonical.openWeather.keySource, 'OPENWEATHERMAP_API_KEY');

  // The deprecated spellings are no longer read, so a stale variable cannot
  // silently keep the provider configured under a different name.
  for (const legacy of ['OPENWEATHER_API_KEY', 'OPENWEATHERAPI_KEY', 'OPENWEATHER_KEY']) {
    const ignored = loadConfig({ [legacy]: 'legacy-key' });
    assert.equal(ignored.openWeather.configured, false, `${legacy} is not read`);
    assert.equal(ignored.openWeather.keySource, null);
  }

  const blank = loadConfig({ OPENWEATHERMAP_API_KEY: '   ' });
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


// --- Password recovery -------------------------------------------------------
// Supabase Auth is replaced with a stub so these tests describe this app's
// contract (generic responses, token handling, cookies) without any network.

function stubSupabase(overrides = {}) {
  const calls = { reset: [], verify: [], update: [] };
  return {
    calls,
    configured: true,
    async requestPasswordReset(payload) {
      calls.reset.push(payload);
      if (overrides.resetError) throw overrides.resetError;
      return { sent: true };
    },
    async verifyRecoveryToken({ tokenHash }) {
      calls.verify.push(tokenHash);
      if (overrides.verifyError) throw overrides.verifyError;
      return {
        user: { id: 'user-1' },
        session: { access_token: 'recovered-access', refresh_token: 'recovered-refresh', expires_in: 3600 },
      };
    },
    async refreshSession() {
      return null;
    },
    async updatePassword(payload) {
      calls.update.push(payload);
      if (overrides.updateError) throw overrides.updateError;
      return { id: 'user-1', email: 'user@example.com', user_metadata: { display_name: 'Sam' } };
    },
    async signUp() {
      throw new Error('signUp is not used by these tests');
    },
    async signIn() {
      throw new Error('signIn is not used by these tests');
    },
    async signOut() {},
    async ensureProfile() {},
  };
}

function postJson(base, path, payload) {
  return fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

test('POST /api/auth/forgot-password validates the email before calling Supabase', async () => {
  const supabase = stubSupabase();
  const { server, base } = await startServer(createApp({ config: baseConfig(), supabaseService: supabase }));
  try {
    const response = await postJson(base, '/api/auth/forgot-password', { email: 'not-an-email' });
    assert.equal(response.status, 400);
    const body = await response.json();
    assert.equal(body.error.code, 'bad_request');
    assert.equal(body.error.details.field, 'email');
    assert.equal(supabase.calls.reset.length, 0);
  } finally {
    server.close();
  }
});

test('POST /api/auth/forgot-password requests a reset email that returns to /reset-password', async () => {
  const supabase = stubSupabase();
  const config = baseConfig({ PUBLIC_APP_URL: 'https://weather.example.com/' });
  const { server, base } = await startServer(createApp({ config, supabaseService: supabase }));
  try {
    const response = await postJson(base, '/api/auth/forgot-password', { email: ' User@Example.com ' });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.sent, true);
    assert.equal(body.delivered, true);
    assert.match(body.message, /If an account exists/);
    assert.equal(body.redirectTo, 'https://weather.example.com/reset-password');
    assert.deepEqual(supabase.calls.reset, [
      { email: 'user@example.com', redirectTo: 'https://weather.example.com/reset-password' },
    ]);
  } finally {
    server.close();
  }
});

test('POST /api/auth/forgot-password gives the same message for unknown addresses', async () => {
  const known = stubSupabase();
  const unknown = stubSupabase({ resetError: new ApiError(400, 'user_not_found', 'User not found') });
  const okServer = await startServer(createApp({ config: baseConfig(), supabaseService: known }));
  const unknownServer = await startServer(createApp({ config: baseConfig(), supabaseService: unknown }));
  try {
    const okResponse = await postJson(okServer.base, '/api/auth/forgot-password', { email: 'person@example.com' });
    const unknownResponse = await postJson(unknownServer.base, '/api/auth/forgot-password', {
      email: 'person@example.com',
    });
    assert.equal(okResponse.status, 200);
    assert.equal(unknownResponse.status, 202);
    const okBody = await okResponse.json();
    const unknownBody = await unknownResponse.json();
    assert.equal(okBody.message, unknownBody.message);
    assert.equal(unknownBody.sent, true);
    assert.equal(unknownBody.delivered, false);
  } finally {
    okServer.server.close();
    unknownServer.server.close();
  }
});

test('POST /api/auth/forgot-password reports email delivery problems without leaking accounts', async () => {
  const noEmail = stubSupabase({
    resetError: new ApiError(400, 'email_provider_disabled', 'Email logins are disabled'),
  });
  const limited = stubSupabase({
    resetError: new ApiError(429, 'over_email_send_rate_limit', 'Email rate limit exceeded'),
  });
  const emailServer = await startServer(createApp({ config: baseConfig(), supabaseService: noEmail }));
  const limitServer = await startServer(createApp({ config: baseConfig(), supabaseService: limited }));
  try {
    const emailResponse = await postJson(emailServer.base, '/api/auth/forgot-password', { email: 'a@example.com' });
    assert.equal(emailResponse.status, 503);
    const emailBody = await emailResponse.json();
    assert.equal(emailBody.error.code, 'email_not_configured');
    assert.match(emailBody.error.message, /Supabase/i);

    const limitResponse = await postJson(limitServer.base, '/api/auth/forgot-password', { email: 'a@example.com' });
    assert.equal(limitResponse.status, 429);
    assert.equal((await limitResponse.json()).error.code, 'reset_rate_limited');
  } finally {
    emailServer.server.close();
    limitServer.server.close();
  }
});

test('POST /api/auth/reset-password requires a valid password and a recovery token', async () => {
  const supabase = stubSupabase();
  const { server, base } = await startServer(createApp({ config: baseConfig(), supabaseService: supabase }));
  try {
    const short = await postJson(base, '/api/auth/reset-password', { password: 'short', tokenHash: 'hash' });
    assert.equal(short.status, 400);
    assert.equal((await short.json()).error.details.field, 'password');

    const noToken = await postJson(base, '/api/auth/reset-password', { password: 'long-enough-pass' });
    assert.equal(noToken.status, 400);
    const noTokenBody = await noToken.json();
    assert.equal(noTokenBody.error.details.field, 'token');
    assert.match(noTokenBody.error.message, /expired/i);
    assert.equal(supabase.calls.update.length, 0);
  } finally {
    server.close();
  }
});

test('POST /api/auth/reset-password verifies the link, updates the password and signs the user in', async () => {
  const supabase = stubSupabase();
  const { server, base } = await startServer(createApp({ config: baseConfig(), supabaseService: supabase }));
  try {
    const response = await postJson(base, '/api/auth/reset-password', {
      password: 'brand-new-pass',
      tokenHash: 'recovery-hash',
    });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.updated, true);
    assert.equal(body.user.email, 'user@example.com');
    assert.deepEqual(supabase.calls.verify, ['recovery-hash']);
    assert.deepEqual(supabase.calls.update, [{ accessToken: 'recovered-access', password: 'brand-new-pass' }]);
    const cookie = response.headers.get('set-cookie') ?? '';
    assert.match(cookie, /wd_at=/);
  } finally {
    server.close();
  }
});

test('POST /api/auth/reset-password surfaces expired links as a clear 400', async () => {
  const supabase = stubSupabase({
    verifyError: new ApiError(400, 'invalid_recovery_token', 'That password reset link is invalid or has expired. Request a new link and try again.'),
  });
  const { server, base } = await startServer(createApp({ config: baseConfig(), supabaseService: supabase }));
  try {
    const response = await postJson(base, '/api/auth/reset-password', {
      password: 'brand-new-pass',
      tokenHash: 'stale-hash',
    });
    assert.equal(response.status, 400);
    const body = await response.json();
    assert.equal(body.error.code, 'invalid_recovery_token');
    assert.match(body.error.message, /expired/i);
    assert.equal(supabase.calls.update.length, 0);
  } finally {
    server.close();
  }
});
