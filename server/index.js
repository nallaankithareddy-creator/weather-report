import express from 'express';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadConfig } from './config.js';
import { ApiError } from './errors.js';
import { createWeatherService } from './openweather.js';
import { createSupabaseService } from './supabase.js';
import { createAuthMiddleware } from './session.js';
import { createAuthRouter } from './routes/auth.js';
import { createWeatherRouter } from './routes/weather.js';
import { createMeRouter } from './routes/me.js';

const moduleDir = dirname(fileURLToPath(import.meta.url));
const distDir = resolve(moduleDir, '..', 'dist');

const asyncHandler = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

function createRateLimiter({ windowMs, max }) {
  const hits = new Map();
  return (req, _res, next) => {
    const key = req.ip ?? 'unknown';
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.reset <= now) {
      if (hits.size > 5000) hits.clear();
      hits.set(key, { count: 1, reset: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      return next(new ApiError(429, 'rate_limited', 'Too many attempts. Please wait a few minutes and try again.'));
    }
    return next();
  };
}

export function createApp({ config = loadConfig(), weatherService, supabaseService } = {}) {
  const weather = weatherService ?? createWeatherService(config);
  const supabase = supabaseService ?? createSupabaseService(config);
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.locals.config = config;

  app.use(compression());
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'self'",
        "img-src 'self' data:",
        "style-src 'self' 'unsafe-inline'",
        "script-src 'self'",
        "connect-src 'self'",
        "font-src 'self'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join('; '),
    );
    next();
  });

  app.use('/api', createAuthMiddleware({ config, supabase }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'weather-dashboard',
      weather: {
        provider: 'openweathermap',
        configured: config.openWeather.configured,
        // Name of the environment variable that supplied the key (never the
        // value), so a misnamed setting shows up in one request.
        keySource: config.openWeather.keySource ?? null,
      },
      auth: { provider: 'supabase', configured: supabase.configured },
      time: new Date().toISOString(),
    });
  });

  const authLimiter = createRateLimiter(config.authRateLimit);
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/signup', authLimiter);

  app.use('/api/auth', createAuthRouter({ config, supabase }));
  app.use('/api/me', createMeRouter({ supabase }));
  app.use('/api', createWeatherRouter({ weather, supabase }));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: { code: 'not_found', message: 'That API endpoint does not exist.' } });
  });

  if (existsSync(distDir)) {
    app.use(express.static(distDir, { index: false, maxAge: '1h', setHeaders: (res, path) => {
      if (path.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
    } }));
  }

  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const indexFile = join(distDir, 'index.html');
    if (!existsSync(indexFile)) {
      return res
        .status(503)
        .type('text/plain')
        .send('The client bundle has not been built yet. Run "npm run build" and restart the server.');
    }
    return res.setHeader('Cache-Control', 'no-cache').sendFile(indexFile);
  });

  app.use((error, req, res, _next) => {
    if (error instanceof ApiError) {
      if (error.status >= 500) {
        console.warn(`[weather] ${req.method} ${req.originalUrl} failed: ${error.code} (${error.status}) ${error.message}`);
      }
      return res.status(error.status).json(error.toJSON());
    }
    if (error?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: { code: 'bad_request', message: 'The request body was not valid JSON.' } });
    }
    console.error('[weather] unhandled error:', error);
    return res.status(500).json({ error: { code: 'internal_error', message: 'Something went wrong on our side.' } });
  });

  app.locals.services = { weather, supabase };
  return app;
}

const isDirectRun = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const config = loadConfig();
  const app = createApp({ config });
  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`[weather] listening on http://0.0.0.0:${config.port}`);
    console.log(`[weather] OpenWeatherMap configured: ${config.openWeather.configured}`);
    console.log(`[weather] Supabase configured: ${config.supabase.configured}`);
  });
  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

export { asyncHandler };
