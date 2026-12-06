import { ApiError, notConfigured, upstreamError } from './errors.js';
import { createCache } from './cache.js';

const GEO_TTL_MS = 24 * 60 * 60 * 1000;

const round = (value, digits = 1) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/** Local calendar date (YYYY-MM-DD) for a UNIX timestamp in the city's timezone. */
export function localDate(timestampSeconds, timezoneOffsetSeconds = 0) {
  return new Date((timestampSeconds + timezoneOffsetSeconds) * 1000).toISOString().slice(0, 10);
}

/** Local hour of day (0-23) for a UNIX timestamp in the city's timezone. */
export function localHour(timestampSeconds, timezoneOffsetSeconds = 0) {
  return new Date((timestampSeconds + timezoneOffsetSeconds) * 1000).getUTCHours();
}

function normalizeCondition(weather) {
  const first = Array.isArray(weather) && weather.length > 0 ? weather[0] : {};
  return {
    id: Number(first.id ?? 800),
    main: String(first.main ?? 'Clear'),
    description: String(first.description ?? 'clear sky'),
    icon: String(first.icon ?? '01d'),
  };
}

// OpenWeatherMap reports air quality on a 1-5 index; the wording below mirrors
// the provider's own bands so the dashboard never invents a category.
const AQI_LEVELS = [
  null,
  { category: 'Good', advice: 'Air quality is good. Outdoor activity is safe for everyone.' },
  { category: 'Fair', advice: 'Air quality is acceptable. Very sensitive people may notice mild effects.' },
  { category: 'Moderate', advice: 'Sensitive groups should shorten long or intense outdoor exertion.' },
  { category: 'Poor', advice: 'Limit prolonged outdoor exertion. Sensitive groups should stay indoors where possible.' },
  { category: 'Very poor', advice: 'Avoid outdoor exertion. Keep windows closed and use filtration if you have it.' },
];

/** Map an OpenWeatherMap /data/2.5/air_pollution payload, or null when unusable. */
export function mapAirQuality(payload) {
  const entry = Array.isArray(payload?.list) ? payload.list[0] : null;
  const aqi = Math.round(Number(entry?.main?.aqi));
  const level = Number.isFinite(aqi) && aqi >= 1 && aqi <= 5 ? AQI_LEVELS[aqi] : null;
  if (!level) return null;
  const components = entry?.components ?? {};
  const pollutant = (value) => round(typeof value === 'number' ? value : null);
  return {
    aqi,
    category: level.category,
    advice: level.advice,
    measuredAt: Number(entry?.dt) || null,
    pollutants: {
      pm2_5: pollutant(components.pm2_5),
      pm10: pollutant(components.pm10),
      o3: pollutant(components.o3),
      no2: pollutant(components.no2),
      so2: pollutant(components.so2),
      co: pollutant(components.co),
    },
  };
}

/** UV index from a One Call 3.0 payload, or null when that feed is unavailable. */
export function mapUvIndex(payload) {
  const value = Number(payload?.current?.uvi);
  return Number.isFinite(value) ? round(value) : null;
}

/**
 * Official alerts from One Call 3.0.
 *
 * Returns null when the feed could not be fetched at all (the UI then says the
 * data is unavailable) and an empty array when the provider reports no active
 * alerts — the two cases are deliberately different.
 */
export function mapAlerts(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const list = Array.isArray(payload.alerts) ? payload.alerts : [];
  return list
    .filter((item) => item && (item.event || item.description))
    .map((item) => ({
      event: String(item.event ?? 'Weather alert'),
      sender: String(item.sender_name ?? ''),
      start: Number(item.start) || null,
      end: Number(item.end) || null,
      description: String(item.description ?? ''),
    }));
}

/** Map an OpenWeatherMap /data/2.5/weather payload. */
export function mapCurrentWeather(payload) {
  if (!payload || typeof payload !== 'object' || !payload.main) {
    throw upstreamError('The weather service returned an unexpected response.');
  }
  const timezone = Number(payload.timezone ?? 0);
  const dt = Number(payload.dt ?? Math.floor(Date.now() / 1000));
  const sunrise = payload.sys?.sunrise ?? null;
  const sunset = payload.sys?.sunset ?? null;
  const isDay = sunrise !== null && sunset !== null ? dt >= sunrise && dt < sunset : true;

  return {
    dt,
    temp: round(payload.main.temp),
    feelsLike: round(payload.main.feels_like),
    tempMin: round(payload.main.temp_min),
    tempMax: round(payload.main.temp_max),
    humidity: Number(payload.main.humidity ?? 0),
    pressure: Number(payload.main.pressure ?? 0),
    visibility: Number(payload.visibility ?? 0),
    windSpeed: round(payload.wind?.speed ?? 0),
    windDeg: Number(payload.wind?.deg ?? 0),
    windGust: round(payload.wind?.gust),
    clouds: Number(payload.clouds?.all ?? 0),
    condition: normalizeCondition(payload.weather),
    sunrise,
    sunset,
    isDay,
    timezone,
  };
}

/** Next 24 hours in 3-hour steps, starting with the current observation. */
export function buildHourly(current, forecast, limit = 8) {
  const list = Array.isArray(forecast?.list) ? forecast.list : [];
  const now = {
    dt: current.dt,
    temp: current.temp,
    feelsLike: current.feelsLike,
    humidity: current.humidity,
    windSpeed: current.windSpeed,
    pop: null,
    condition: current.condition,
    isNow: true,
  };
  const upcoming = list
    .filter((item) => Number(item.dt) > current.dt)
    .slice(0, Math.max(limit - 1, 0))
    .map((item) => ({
      dt: Number(item.dt),
      temp: round(item.main?.temp),
      feelsLike: round(item.main?.feels_like),
      humidity: Number(item.main?.humidity ?? 0),
      windSpeed: round(item.wind?.speed ?? 0),
      pop: typeof item.pop === 'number' ? Math.round(item.pop * 100) : null,
      condition: normalizeCondition(item.weather),
      isNow: false,
    }));
  return [now, ...upcoming];
}

/** Aggregate the 3-hourly forecast into five daily summaries. */
export function buildDaily(current, forecast, days = 5) {
  const list = Array.isArray(forecast?.list) ? forecast.list : [];
  const timezone = current.timezone ?? 0;
  const buckets = new Map();

  for (const item of list) {
    if (!item || typeof item.dt !== 'number' || !item.main) continue;
    const date = localDate(item.dt, timezone);
    let bucket = buckets.get(date);
    if (!bucket) {
      bucket = {
        date,
        min: Number.POSITIVE_INFINITY,
        max: Number.NEGATIVE_INFINITY,
        pop: 0,
        humiditySum: 0,
        humidityCount: 0,
        windSum: 0,
        windCount: 0,
        counts: new Map(),
        midday: null,
        middayDistance: Number.POSITIVE_INFINITY,
      };
      buckets.set(date, bucket);
    }
    const tMin = Number(item.main.temp_min ?? item.main.temp ?? 0);
    const tMax = Number(item.main.temp_max ?? item.main.temp ?? 0);
    bucket.min = Math.min(bucket.min, tMin);
    bucket.max = Math.max(bucket.max, tMax);
    bucket.pop = Math.max(bucket.pop, typeof item.pop === 'number' ? item.pop : 0);
    if (typeof item.main.humidity === 'number') {
      bucket.humiditySum += item.main.humidity;
      bucket.humidityCount += 1;
    }
    if (typeof item.wind?.speed === 'number') {
      bucket.windSum += item.wind.speed;
      bucket.windCount += 1;
    }
    const condition = normalizeCondition(item.weather);
    const key = `${condition.main}|${condition.icon.replace(/[dn]$/, '')}`;
    bucket.counts.set(key, (bucket.counts.get(key) ?? 0) + 1);

    const distance = Math.abs(localHour(item.dt, timezone) - 13);
    if (distance < bucket.middayDistance) {
      bucket.middayDistance = distance;
      bucket.midday = condition;
    }
  }

  const today = localDate(current.dt, timezone);
  if (buckets.has(today)) {
    const bucket = buckets.get(today);
    if (typeof current.temp === 'number') {
      bucket.min = Math.min(bucket.min, current.temp);
      bucket.max = Math.max(bucket.max, current.temp);
    }
  }

  return [...buckets.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, days)
    .map((bucket) => {
      const dominant = [...bucket.counts.entries()].sort((a, b) => b[1] - a[1])[0];
      const [main, iconBase] = dominant ? dominant[0].split('|') : ['Clear', '01'];
      const condition = bucket.midday ?? {
        id: 800,
        main,
        description: main.toLowerCase(),
        icon: `${iconBase}d`,
      };
      return {
        date: bucket.date,
        dt: Math.floor(new Date(`${bucket.date}T12:00:00Z`).getTime() / 1000) - timezone,
        min: round(bucket.min),
        max: round(bucket.max),
        pop: Math.round(bucket.pop * 100),
        humidity: bucket.humidityCount ? Math.round(bucket.humiditySum / bucket.humidityCount) : null,
        windSpeed: bucket.windCount ? round(bucket.windSum / bucket.windCount) : null,
        condition,
        sunrise: bucket.date === today ? current.sunrise : null,
        sunset: bucket.date === today ? current.sunset : null,
      };
    });
}

export function buildDashboard(currentPayload, forecastPayload, requested = {}, extras = {}) {
  const current = mapCurrentWeather(currentPayload);
  const timezone = current.timezone;
  const location = {
    name: currentPayload.name || requested.name || 'Unknown location',
    country: currentPayload.sys?.country ?? requested.country ?? '',
    state: requested.state ?? '',
    lat: round(currentPayload.coord?.lat ?? requested.lat, 4),
    lon: round(currentPayload.coord?.lon ?? requested.lon, 4),
    timezone,
  };

  return {
    source: 'openweathermap',
    units: 'metric',
    location,
    current,
    hourly: buildHourly(current, forecastPayload),
    daily: buildDaily(current, forecastPayload),
    // Optional live layers. Each is null when its provider feed is unavailable
    // (for example One Call 3.0 without a subscription) so the dashboard can
    // show an honest "unavailable" state instead of inventing values.
    airQuality: mapAirQuality(extras.airQualityPayload),
    uvIndex: mapUvIndex(extras.oneCallPayload),
    alerts: mapAlerts(extras.oneCallPayload),
    fetchedAt: new Date().toISOString(),
  };
}

export function createWeatherService(config, { fetchImpl = globalThis.fetch } = {}) {
  const { apiKey, baseUrl, timeoutMs, cacheTtlMs } = config.openWeather;
  const weatherCache = createCache({ ttlMs: cacheTtlMs, max: 400 });
  const geoCache = createCache({ ttlMs: GEO_TTL_MS, max: 400 });

  async function callProvider(path, params) {
    if (!apiKey) {
      throw notConfigured(
        'The weather service is not configured on the server yet. Add OPENWEATHERMAP_API_KEY to the app settings.',
      );
    }
    const url = new URL(`${baseUrl}${path}`);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }
    url.searchParams.set('appid', apiKey);

    let response;
    try {
      response = await fetchImpl(url, {
        signal: AbortSignal.timeout(timeoutMs),
        headers: { accept: 'application/json' },
      });
    } catch {
      throw upstreamError('Could not reach the weather service. Please try again.', 'provider_unreachable');
    }

    if (!response.ok) {
      // Operator diagnostics: the status and a short provider body, never the request URL (it carries the key).
      const detail = await response.text().catch(() => '');
      console.warn(`[weather] provider ${path} responded ${response.status}: ${detail.slice(0, 160)}`);
      if (response.status === 401 || response.status === 403) {
        throw upstreamError(
          'The weather service rejected the configured API key. Check OPENWEATHERMAP_API_KEY.',
          'provider_auth_failed',
        );
      }
      if (response.status === 404) {
        throw new ApiError(404, 'city_not_found', 'We could not find that city. Try a different name.');
      }
      if (response.status === 429) {
        throw new ApiError(503, 'provider_rate_limited', 'The weather service is rate limited right now. Try again shortly.');
      }
      throw upstreamError(`The weather service returned an error (${response.status}).`);
    }

    try {
      return await response.json();
    } catch {
      throw upstreamError('The weather service returned an invalid response.');
    }
  }

  async function searchCities(rawQuery, limit = 6) {
    const query = String(rawQuery ?? '').trim();
    if (query.length < 2) return [];
    const cacheKey = `${query.toLowerCase()}|${limit}`;
    const cached = geoCache.get(cacheKey);
    if (cached) return cached;

    const data = await callProvider('/geo/1.0/direct', { q: query, limit });
    const results = (Array.isArray(data) ? data : [])
      .filter((item) => typeof item?.lat === 'number' && typeof item?.lon === 'number')
      .map((item) => ({
        name: String(item.name ?? ''),
        country: String(item.country ?? ''),
        state: String(item.state ?? ''),
        lat: item.lat,
        lon: item.lon,
      }))
      .filter((item) => item.name.length > 0);
    geoCache.set(cacheKey, results);
    return results;
  }

  async function resolveLocation({ city, lat, lon }) {
    if (typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) && Number.isFinite(lon)) {
      return { lat, lon, name: '', country: '', state: '' };
    }
    const query = String(city ?? '').trim();
    if (!query) {
      throw new ApiError(400, 'bad_request', 'Provide a city name or coordinates.');
    }
    const matches = await searchCities(query, 1);
    const match = matches[0];
    if (!match) {
      throw new ApiError(404, 'city_not_found', `We could not find "${query}". Try another city name.`);
    }
    return match;
  }

  async function getWeather({ city, lat, lon }) {
    const location = await resolveLocation({ city, lat, lon });
    const cacheKey = `${location.lat.toFixed(3)},${location.lon.toFixed(3)}`;
    const cached = weatherCache.get(cacheKey);
    if (cached) return { ...cached, cached: true };

    const [currentPayload, forecastPayload, airQualityPayload, oneCallPayload] = await Promise.all([
      callProvider('/data/2.5/weather', { lat: location.lat, lon: location.lon, units: 'metric' }),
      callProvider('/data/2.5/forecast', { lat: location.lat, lon: location.lon, units: 'metric' }),
      // Optional layers: a failure here must never break the core forecast.
      callProvider('/data/2.5/air_pollution', { lat: location.lat, lon: location.lon }).catch(() => null),
      callProvider('/data/3.0/onecall', {
        lat: location.lat,
        lon: location.lon,
        units: 'metric',
        exclude: 'minutely,hourly,daily',
      }).catch(() => null),
    ]);

    const dashboard = buildDashboard(
      currentPayload,
      forecastPayload,
      {
        name: location.name,
        country: location.country,
        state: location.state,
        lat: location.lat,
        lon: location.lon,
      },
      { airQualityPayload, oneCallPayload },
    );

    weatherCache.set(cacheKey, dashboard);
    return { ...dashboard, cached: false };
  }

  return { searchCities, getWeather, cache: weatherCache };
}
