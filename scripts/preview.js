/**
 * Local preview without live credentials.
 *
 * Boots a small stand-in for the OpenWeatherMap endpoints and then the real
 * Express app, so the whole dashboard (search, current conditions, hourly and
 * 5-day forecast, insight panels) can be exercised in a browser
 * before OPENWEATHERMAP_API_KEY / Supabase are configured.
 *
 *   node scripts/preview.js            # http://0.0.0.0:3000 (open the printed port)
 *   PORT=4000 node scripts/preview.js
 *
 * It is a development helper only; production uses the real provider through
 * OPENWEATHERMAP_API_KEY and never loads this file.
 */
import http from 'node:http';
import { createApp } from '../server/index.js';

const PORT = Number(process.env.PORT ?? 3000);
const PROVIDER_PORT = Number(process.env.MOCK_PROVIDER_PORT ?? 4011);

const CITIES = [
  { name: 'London', country: 'GB', state: 'England', lat: 51.5074, lon: -0.1278, timezone: 0 },
  { name: 'Hyderabad', country: 'IN', state: 'Telangana', lat: 17.385, lon: 78.4867, timezone: 19800 },
  { name: 'New York', country: 'US', state: 'New York', lat: 40.7128, lon: -74.006, timezone: -18000 },
  { name: 'Tokyo', country: 'JP', state: 'Tokyo', lat: 35.6762, lon: 139.6503, timezone: 32400 },
];

function currentPayload(city) {
  const now = Math.floor(Date.now() / 1000);
  return {
    coord: { lat: city.lat, lon: city.lon },
    weather: [{ id: 801, main: 'Clouds', description: 'few clouds', icon: '02d' }],
    main: { temp: 21.4, feels_like: 20.9, temp_min: 19.2, temp_max: 23.8, pressure: 1014, humidity: 63 },
    visibility: 10000,
    wind: { speed: 4.1, deg: 210, gust: 6.8 },
    clouds: { all: 20 },
    dt: now,
    sys: { country: city.country, sunrise: now - 5 * 3600, sunset: now + 4 * 3600 },
    timezone: city.timezone,
    name: city.name,
  };
}

function forecastPayload(city) {
  const start = Math.floor(Date.now() / 1000);
  const list = Array.from({ length: 40 }, (_, index) => ({
    dt: start + index * 3 * 3600,
    main: { temp: 20 + Math.sin(index / 2) * 4, feels_like: 19.5 + Math.sin(index / 2) * 4, humidity: 60 + (index % 7) },
    weather: [
      {
        id: index % 5 === 0 ? 500 : 801,
        main: index % 5 === 0 ? 'Rain' : 'Clouds',
        description: index % 5 === 0 ? 'light rain' : 'few clouds',
        icon: index % 5 === 0 ? '10d' : '02d',
      },
    ],
    wind: { speed: 3 + (index % 4) },
    pop: index % 5 === 0 ? 0.6 : 0.1,
  }));
  return { list, city: { name: city.name, timezone: city.timezone, country: city.country } };
}

function airPollutionPayload(city) {
  return {
    coord: { lat: city.lat, lon: city.lon },
    list: [
      {
        dt: Math.floor(Date.now() / 1000),
        main: { aqi: 2 },
        components: { co: 232.1, no: 0.4, no2: 9.8, o3: 68.4, so2: 3.2, pm2_5: 8.6, pm10: 14.2, nh3: 1.1 },
      },
    ],
  };
}

function oneCallPayload(city) {
  const now = Math.floor(Date.now() / 1000);
  return {
    lat: city.lat,
    lon: city.lon,
    timezone: 'UTC',
    current: { dt: now, uvi: 4.6, temp: 21.4, humidity: 63 },
    alerts: [
      {
        sender_name: 'Met Office',
        event: 'Yellow warning of wind',
        start: now + 3600,
        end: now + 8 * 3600,
        description:
          'A spell of strong winds may bring some disruption to travel and outdoor activities. Expect gusty conditions on exposed routes.',
      },
    ],
  };
}

const provider = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://0.0.0.0:${PROVIDER_PORT}`);
  const send = (status, body) => {
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };

  if (url.pathname === '/geo/1.0/direct') {
    const query = (url.searchParams.get('q') ?? '').toLowerCase();
    const matches = CITIES.filter((city) => city.name.toLowerCase().startsWith(query));
    return send(
      200,
      matches.map((city) => ({ name: city.name, country: city.country, state: city.state, lat: city.lat, lon: city.lon })),
    );
  }

  const city =
    CITIES.find(
      (entry) =>
        Math.abs(entry.lat - Number(url.searchParams.get('lat'))) < 0.05 &&
        Math.abs(entry.lon - Number(url.searchParams.get('lon'))) < 0.05,
    ) ?? CITIES[0];

  if (url.pathname === '/data/2.5/weather') return send(200, currentPayload(city));
  if (url.pathname === '/data/2.5/forecast') return send(200, forecastPayload(city));
  if (url.pathname === '/data/2.5/air_pollution') return send(200, airPollutionPayload(city));
  if (url.pathname === '/data/3.0/onecall') return send(200, oneCallPayload(city));
  return send(404, { cod: '404', message: 'not found' });
});

// Both listeners bind 0.0.0.0 so the same script also works inside a container.
await new Promise((resolve) => provider.listen(PROVIDER_PORT, '0.0.0.0', resolve));

const app = createApp({
  config: {
    port: PORT,
    nodeEnv: 'development',
    isProduction: false,
    openWeather: {
      apiKey: 'preview-placeholder',
      configured: true,
      baseUrl: `http://0.0.0.0:${PROVIDER_PORT}`,
      timeoutMs: 8000,
      cacheTtlMs: 60_000,
    },
    supabase: { url: '', anonKey: '', configured: false },
    session: { accessCookie: 'wd_at', refreshCookie: 'wd_rt', secure: false, sameSite: 'lax' },
    authRateLimit: { windowMs: 60_000, max: 50 },
  },
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Preview ready on port ${PORT} (mock weather provider on ${PROVIDER_PORT})`);
});
