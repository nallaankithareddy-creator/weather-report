/**
 * Central configuration loader.
 *
 * Every secret is read from the server environment only. Nothing in this file
 * is ever bundled into the browser build.
 */
// Canonical name for the provider key: OPENWEATHERMAP_API_KEY. Every file in this
// project refers to it by that name. The older spellings listed after it are a
// transition shim only, so a key already saved under another name keeps working
// until it is renamed in Settings -> Environment variables; delete them once the
// rename is complete.
const OPENWEATHER_KEY_NAMES = [
  'OPENWEATHERMAP_API_KEY',
  'OPENWEATHER_API_KEY',
  'OPENWEATHERAPI_KEY',
  'OPENWEATHER_KEY',
];

export function loadConfig(env = process.env) {
  // Which variable actually supplied the key (name only, never the value), so a
  // misnamed setting is visible in /api/health instead of failing silently.
  const openWeatherKeyName =
    OPENWEATHER_KEY_NAMES.find((name) => (env[name] ?? '').trim() !== '') ?? null;
  const openWeatherKey = openWeatherKeyName ? env[openWeatherKeyName].trim() : '';
  const supabaseUrl = (env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const supabaseKey = (env.SUPABASE_ANON_KEY ?? env.SUPABASE_PUBLISHABLE_KEY ?? '').trim();
  const nodeEnv = env.NODE_ENV ?? 'development';

  return {
    port: Number(env.PORT ?? 3000),
    nodeEnv,
    isProduction: nodeEnv === 'production',
    openWeather: {
      apiKey: openWeatherKey,
      configured: Boolean(openWeatherKey),
      keySource: openWeatherKeyName,
      baseUrl: (env.OPENWEATHER_BASE_URL ?? 'https://api.openweathermap.org').replace(/\/+$/, ''),
      timeoutMs: Number(env.OPENWEATHER_TIMEOUT_MS ?? 8000),
      cacheTtlMs: Number(env.OPENWEATHER_CACHE_TTL_MS ?? 10 * 60 * 1000),
    },
    supabase: {
      url: supabaseUrl,
      anonKey: supabaseKey,
      configured: Boolean(supabaseUrl && supabaseKey),
    },
    session: {
      accessCookie: 'wd_at',
      refreshCookie: 'wd_rt',
      secure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : nodeEnv === 'production',
      sameSite: 'lax',
    },
    authRateLimit: {
      windowMs: Number(env.AUTH_RATE_LIMIT_WINDOW_MS ?? 5 * 60 * 1000),
      max: Number(env.AUTH_RATE_LIMIT_MAX ?? 20),
    },
  };
}
