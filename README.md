# Weather Report — full-stack Weather Dashboard

A production-ready weather dashboard: a React/TypeScript client, an Express API that
proxies OpenWeatherMap (the API key never reaches the browser) and Supabase for
authentication, profiles, favourite cities, preferences and search history.

```
client/        React 18 + TypeScript (Vite) single-page app
server/        Express API + static hosting for the built client
  config.js      server-only configuration (secrets read from the environment)
  openweather.js OpenWeatherMap client, aggregation (hourly / 5-day), TTL cache
  supabase.js    server-side Supabase auth + data access
  session.js     httpOnly cookie sessions, auth middleware
  routes/        auth, weather, me (favourites / preferences / history)
db/schema.sql  tables, triggers and row level security policies
tests/         node:test suite for aggregation, API and provider behaviour
```

## Features

- **Current conditions** — temperature, feels-like, humidity, wind speed/direction/gust,
  pressure, visibility and cloud cover, with local sunrise/sunset and update time.
- **Hourly forecast** — next 24 hours in 3-hour steps including precipitation chance.
- **5-day forecast** — daily min/max with a temperature range bar and dominant condition.
- **City search** — debounced OpenWeatherMap geocoding suggestions plus "use my location".
- **Weather icons & dynamic backgrounds** — inline SVG icon set; the page and hero panel
  recolour per condition (clear day/night, cloudy, rain, thunder, snow, mist).
- **Favourite cities** — add/remove, persisted per user in Supabase.
- **Preferences** — °C/°F unit system and a default city used on sign-in.
- **Search history** — recent cities per user, de-duplicated, with clear-all.
- **Loading & error states** — skeleton loaders, typed error messages, retry actions.
- **Responsive** — two-column desktop layout collapsing to a single column on mobile.
- **Security** — all secrets server-side, httpOnly SameSite cookies, CSP and security
  headers, auth rate limiting, RLS on every table.

## Environment variables

Set these in **Settings → Environment variables** (they are read by the server only):

| Variable | Required | Purpose |
| --- | --- | --- |
| `OPENWEATHERMAP_API_KEY` | yes | OpenWeatherMap API key used by the backend proxy. This is the only spelling the project reads; set it in Settings → Environment variables. |
| `SUPABASE_URL` | yes | Supabase project URL (auth + database) |
| `SUPABASE_ANON_KEY` | yes | Supabase anon key, used on the server only |
| `PORT` | no | Server port (default `3000`) |

Optional tuning: `OPENWEATHER_CACHE_TTL_MS`, `OPENWEATHER_TIMEOUT_MS`,
`OPENWEATHER_BASE_URL`, `AUTH_RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_WINDOW_MS`,
`COOKIE_SECURE`.

`GET /api/health` returns `weather.keySource`, the name of the variable that actually
supplied the key (never the value), so a misnamed setting is visible in one request.

## Database setup

Run [`db/schema.sql`](db/schema.sql) once in the Supabase SQL editor. It creates:

- `profiles` — one row per auth user (`display_name`, `avatar_url`), auto-created by trigger.
- `preferences` — unit system + default city, auto-created by trigger.
- `favorite_cities` — unique per `(user_id, lat, lon)`.
- `search_history` — one row per `(user_id, city)`, updated with a timestamp.

Every table has row level security enabled with `select/insert/update/delete` policies
restricted to `auth.uid() = user_id`. Supabase auth settings apply (email confirmation
may be enabled in your project — if it is, sign-in is possible after confirming the email).

## Local development

```bash
npm install
npm run build      # builds the client into dist/
npm test           # server + aggregation test suite
npm start          # http://localhost:3000
```

For UI development with hot reload, run `npm run dev` in one terminal and
`npm run build -- --watch` in another; the API and the client are served from the same port.

`npm run preview:mock` starts the app with a local stub weather provider so the UI can be
exercised without an OpenWeatherMap key (it is a development helper only — never used in
production, and the UI still reports the real provider when a key is configured).

## API

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | – | Service + provider configuration status |
| `GET` | `/api/weather?city=London` | optional | Dashboard payload (current, hourly, daily) |
| `GET` | `/api/weather?lat=51.5&lon=-0.12` | optional | Same payload by coordinates |
| `GET` | `/api/geo/search?q=lon` | – | City suggestions |
| `POST` | `/api/auth/signup` | – | Register (sets httpOnly session cookies) |
| `POST` | `/api/auth/login` | – | Sign in (sets httpOnly session cookies) |
| `POST` | `/api/auth/logout` | – | Clear the session |
| `GET` | `/api/me` | session | User, favourites, preferences, history |
| `GET/POST` | `/api/me/favorites` | session | List / add a favourite |
| `DELETE` | `/api/me/favorites/:id` | session | Remove a favourite |
| `PUT` | `/api/me/preferences` | session | Update unit system / default city |
| `GET` | `/api/me/history` | session | Recent searches |
| `DELETE` | `/api/me/history` | session | Clear history |

Errors use a stable shape: `{ "error": { "code": "...", "message": "..." } }` with codes such
as `provider_not_configured`, `provider_auth_failed`, `city_not_found`, `auth_required`.

## Deployment

The app builds to `dist/` and is served by the Express server on `0.0.0.0:$PORT`
(see `Dockerfile`). Weather and Supabase credentials are provided as environment
variables at runtime, never baked into the image.

Data provided by [OpenWeatherMap](https://openweathermap.org/). Weather data is cached
server-side for 10 minutes by default to stay within provider quotas.

## Password recovery (Forgot / Reset password)

Sign-in has a **Forgot password?** link that opens a reset request form. The
request is validated server-side and forwarded to Supabase Auth
(`resetPasswordForEmail`), so the browser never holds a provider key.

- `POST /api/auth/forgot-password` `{ email }` → always the same generic
  confirmation, whether or not the address has an account (`202` + `delivered: false`
  when Supabase declines to send).
- The email link returns to `<app origin>/reset-password`, which asks for a new
  password (min 8 chars, must match) and calls
  `POST /api/auth/reset-password`, which verifies the recovery token and applies
  `updateUser({ password })` server-side before signing the user in with the
  usual httpOnly session cookies.
- Expired or already-used links, missing tokens, rate limits and network errors
  each get their own clear message on the page.

### Supabase dashboard configuration (required for real emails)

1. **Authentication → URL Configuration**
   - *Site URL*: your deployed app origin, e.g. `https://<your-app>.dev.ap-jt.com`
   - *Redirect URLs*: add `https://<your-app>.dev.ap-jt.com/reset-password`
     (and `http://localhost:3000/reset-password` for local work). Supabase
     ignores a `redirectTo` that is not on this allow list and falls back to the
     Site URL.
2. **Authentication → Emails**
   - Supabase's built-in email service is rate limited and meant for testing; for
     production password-reset delivery configure **custom SMTP** (host, port,
     465/587, user, password, sender address). Without working SMTP the request
     endpoint still answers with the generic confirmation but no email arrives.
   - Keep the **Reset Password** template containing
     `{{ .ConfirmationURL }}` so the link includes the recovery token. If you use
     the newer template style with `{{ .TokenHash }}`, build the link as
     `<app origin>/reset-password?token_hash={{ .TokenHash }}&type=recovery` —
     the page supports both shapes.
3. Set `PUBLIC_APP_URL` (Settings → Environment variables) to the deployed origin
   so the reset link points at the right host behind any proxy.

No secret values are needed in the browser: `SUPABASE_URL`, `SUPABASE_ANON_KEY`
and `OPENWEATHERMAP_API_KEY` stay in server-side Settings only.
