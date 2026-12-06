/**
 * Central configuration loader.
 *
 * Every secret is read from the server environment only. Nothing in this file
 * is ever bundled into the browser build.
 */
export function loadConfig(env = process.env) {
  // Accept the common dashboard spellings of the key so a variable saved as
  // OPENWEATHERAPI_KEY (no underscore) still configures the provider.
  const openWeatherKey = (
    env.OPENWEATHER_API_KEY ?? env.OPENWEATHERAPI_KEY ?? env.OPENWEATHER_KEY ?? ''
  ).trim();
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
