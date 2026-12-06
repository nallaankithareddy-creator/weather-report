/**
 * Central configuration loader.
 *
 * Every secret is read from the server environment only. Nothing in this file
 * is ever bundled into the browser build.
 */
// Canonical name for the provider key. This is the only spelling the project
// reads; Settings -> Environment variables must define OPENWEATHERMAP_API_KEY.
const OPENWEATHER_KEY_NAME = 'OPENWEATHERMAP_API_KEY';

export function loadConfig(env = process.env) {
  // Reported by /api/health as keySource (name only, never the value) so a missing
  // setting is visible in one request instead of surfacing as a provider error.
  const openWeatherKey = (env[OPENWEATHER_KEY_NAME] ?? '').trim();
  const openWeatherKeyName = openWeatherKey ? OPENWEATHER_KEY_NAME : null;
  const supabaseUrl = (env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const supabaseKey = (env.SUPABASE_ANON_KEY ?? env.SUPABASE_PUBLISHABLE_KEY ?? '').trim();
  const nodeEnv = env.NODE_ENV ?? 'development';

  return {
    port: Number(env.PORT ?? 3000),
    nodeEnv,
    isProduction: nodeEnv === 'production',
    // Public origin used to build the password-reset redirect. When unset the
    // server derives the origin from the incoming request.
    publicUrl: (env.PUBLIC_APP_URL ?? '').trim().replace(/\/+$/, ''),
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
