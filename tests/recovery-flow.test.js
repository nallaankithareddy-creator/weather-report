import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { createApp } from '../server/index.js';
import { loadConfig } from '../server/config.js';

/**
 * End-to-end password recovery flow over real HTTP.
 *
 * The app talks to Supabase through @supabase/supabase-js, so this test stands a
 * mock GoTrue/PostgREST server in for the project URL. That exercises the real
 * SDK calls (resetPasswordForEmail, verifyOtp, updateUser), the real routes and
 * the real session cookies — the same wiring a live run uses. It does not prove
 * email delivery or the user's Supabase project settings, which need the real
 * project and SMTP.
 */

const USER_ID = '11111111-2222-3333-4444-555555555555';const EMAIL = 'rider@example.com';
const RATE_LIMITED_EMAIL = 'flood@example.com';

/**
 * This sandbox runs Node 20, where @supabase/realtime-js refuses to construct a
 * client unless a WebSocket global exists. The app only uses Auth and PostgREST,
 * so a placeholder that is never connected is enough to build the client here.
 * The deployed image runs a newer Node with native WebSocket support.
 */
if (typeof globalThis.WebSocket === 'undefined') {
  globalThis.WebSocket = class {
    constructor() {
      throw new Error('Realtime is not used by these tests');
    }
  };
}

function b64url(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function makeAccessToken() {
  const header = b64url({ alg: 'HS256', typ: 'JWT' });
  const payload = b64url({
    sub: USER_ID,
    email: EMAIL,
    role: 'authenticated',
    exp: Math.floor(Date.now() / 1000) + 3600,
    user_metadata: { display_name: 'Rider' },
  });
  return `${header}.${payload}.signature`;
}

const ACCESS_TOKEN = makeAccessToken();
const user = {
  id: USER_ID,
  email: EMAIL,
  aud: 'authenticated',
  role: 'authenticated',
  user_metadata: { display_name: 'Rider' },
  app_metadata: { provider: 'email' },
};

const session = {
  access_token: ACCESS_TOKEN,
  refresh_token: 'refresh-token-1',
  token_type: 'bearer',
  expires_in: 3600,
  user,
};

/** Records every request the app makes to the Supabase API. */
const calls = [];
let verifyOutcome = 'ok';
let recoverOutcome = 'ok';
let lastPasswordUpdate = null;

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function send(res, status, body) {
  const payload = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

const mockSupabase = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const body = await readBody(req);
  calls.push({ method: req.method, path: url.pathname, query: url.search, body });

  // Auth: request a recovery email
  if (url.pathname === '/auth/v1/recover' && req.method === 'POST') {
    if (body?.email === RATE_LIMITED_EMAIL || recoverOutcome === 'rate_limited') {
      return send(res, 429, {
        code: 429,
        error_code: 'over_email_send_rate_limit',
        msg: 'Email rate limit exceeded',
      });
    }
    return send(res, 200, {});
  }

  // Auth: exchange a token_hash (recovery or signup) for a session
  if (url.pathname === '/auth/v1/verify' && req.method === 'POST') {
    const verifyToken = body?.token_hash ?? url.searchParams.get('token_hash');
    // Success vs. expiry is controlled by the scenario; the token value itself is
    // passed through so the test can assert what the app forwarded to Supabase.
    const valid = verifyOutcome === 'ok' && Boolean(verifyToken);
    if (!valid) {
      return send(res, 403, {
        code: 403,
        error_code: 'otp_expired',
        msg: 'Token has expired or is invalid',
      });
    }
    return send(res, 200, session);
  }

  // Auth: sign up (session is null until the address is confirmed)
  if (url.pathname === '/auth/v1/signup' && req.method === 'POST') {
    return send(res, 200, { user, session: null });
  }

  // Auth: update the signed-in user's password
  if (url.pathname === '/auth/v1/user' && req.method === 'PUT') {
    lastPasswordUpdate = body?.password ?? null;
    return send(res, 200, user);
  }

  // Auth: resolve the current user from a bearer token
  if (url.pathname === '/auth/v1/user' && req.method === 'GET') {
    const auth = String(req.headers.authorization ?? '');
    if (!auth.includes(ACCESS_TOKEN)) return send(res, 401, { msg: 'Invalid token' });
    return send(res, 200, user);
  }

  // Auth: refresh / logout
  if (url.pathname === '/auth/v1/token' && req.method === 'POST') return send(res, 200, session);
  if (url.pathname === '/auth/v1/logout') return send(res, 204);

  // PostgREST: profiles upsert, preferences/favourites/history reads
  if (url.pathname.startsWith('/rest/v1/')) {
    if (req.method === 'GET') return send(res, 200, []);
    return send(res, 201, []);
  }

  return send(res, 404, { error: 'not_found', path: url.pathname });
});

let app;
let baseUrl;

test.before(async () => {
  mockSupabase.listen(0, '127.0.0.1');
  await once(mockSupabase, 'listening');
  const { port } = mockSupabase.address();

  const config = {
    ...loadConfig(),
    supabase: { url: `http://127.0.0.1:${port}`, anonKey: 'test-anon-key', configured: true },
  };
  app = createApp({ config });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  app.locals.testServer = server;
});

test.after(() => {
  app.locals.testServer?.close();
  mockSupabase.close();
});

test.beforeEach(() => {
  calls.length = 0;
  verifyOutcome = 'ok';
  recoverOutcome = 'ok';
  lastPasswordUpdate = null;
});

function post(path, body) {
  return fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('forgot-password sends a Supabase recovery email pointing at /reset-password', async () => {
  const res = await post('/api/auth/forgot-password', { email: EMAIL });
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.sent, true);
  assert.equal(body.delivered, true);
  assert.match(body.message, /if an account exists/i);
  assert.match(body.redirectTo, /\/reset-password$/);

  const recover = calls.find((call) => call.path === '/auth/v1/recover');
  assert.ok(recover, 'the app called Supabase resetPasswordForEmail');
  assert.equal(recover.body.email, EMAIL);
  // supabase-js sends the redirect target as the redirect_to query parameter.
  const redirectTo = new URLSearchParams(recover.query).get('redirect_to');
  assert.match(redirectTo, /^http:\/\/127\.0\.0\.1:\d+\/reset-password$/);
});

test('forgot-password answers identically when the provider declines the request', async () => {
  recoverOutcome = 'rate_limited';
  const res = await post('/api/auth/forgot-password', { email: EMAIL });
  const body = await res.json();

  // A provider-side rate limit is an operational signal, not an account signal.
  assert.equal(res.status, 429);
  assert.equal(body.error.code, 'reset_rate_limited');
  assert.doesNotMatch(JSON.stringify(body), new RegExp(EMAIL));
});

test('forgot-password rejects an invalid address before calling Supabase', async () => {
  const res = await post('/api/auth/forgot-password', { email: 'not-an-email' });
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.equal(body.error.details.field, 'email');
  assert.equal(calls.filter((call) => call.path === '/auth/v1/recover').length, 0);
});

test('reset-password exchanges the token, updates the password and signs the user in', async () => {
  const res = await post('/api/auth/reset-password', {
    tokenHash: 'good-recovery-hash',
    password: 'new-secret-1',
  });
  const body = await res.json();
  if (res.status !== 200) {
    console.error('DEBUG status', res.status, 'body', JSON.stringify(body));
    console.error('DEBUG calls', JSON.stringify(calls, null, 1));
  }

  assert.equal(res.status, 200);
  assert.equal(body.updated, true);

  // The token was verified as a recovery OTP...
  const verify = calls.find((call) => call.path === '/auth/v1/verify');
  assert.ok(verify, 'the app verified the recovery token with Supabase');
  assert.equal(new URLSearchParams(verify.query).get('type') ?? verify.body?.type, 'recovery');
  assert.equal(verify.body?.token_hash ?? new URLSearchParams(verify.query).get('token_hash'), 'good-recovery-hash');

  // ...then the password was changed through updateUser({ password }).
  assert.equal(lastPasswordUpdate, 'new-secret-1');

  // ...and the recovery session was stored in the usual httpOnly cookies.
  const cookies = res.headers.getSetCookie();
  const accessCookie = cookies.find((cookie) => cookie.startsWith('wd_at='));
  const refreshCookie = cookies.find((cookie) => cookie.startsWith('wd_rt='));
  assert.ok(accessCookie, 'access token cookie was set');
  assert.ok(refreshCookie, 'refresh token cookie was set');
  assert.match(accessCookie, /HttpOnly/i);
  assert.match(accessCookie, /SameSite=Lax/i);

  // The new session is immediately usable: the user is signed in on /api/me.
  const me = await fetch(`${baseUrl}/api/me`, {
    headers: {
      cookie: [accessCookie.split(';')[0], refreshCookie.split(';')[0]].join('; '),
    },
  });
  const meBody = await me.json();
  assert.equal(me.status, 200);
  assert.match(JSON.stringify(meBody), new RegExp(EMAIL));
});

test('reset-password rejects an expired link with a clear message and no password change', async () => {
  verifyOutcome = 'expired';
  const res = await post('/api/auth/reset-password', {
    tokenHash: 'expired-hash',
    password: 'new-secret-1',
  });
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.equal(body.error.code, 'invalid_recovery_token');
  assert.match(body.error.message, /invalid or has expired/i);
  assert.equal(lastPasswordUpdate, null, 'no password update was attempted');
  assert.equal(res.headers.getSetCookie().length, 0, 'no session was issued');
});

test('reset-password enforces the password rule before contacting Supabase', async () => {
  const res = await post('/api/auth/reset-password', {
    tokenHash: 'good-recovery-hash',
    password: 'short',
  });
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.equal(body.error.details.field, 'password');
  assert.equal(calls.filter((call) => call.path === '/auth/v1/verify').length, 0);
  assert.equal(lastPasswordUpdate, null);
});

test('reset-password without any recovery credential is rejected', async () => {
  const res = await post('/api/auth/reset-password', { password: 'new-secret-1' });
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.equal(body.error.details.field, 'token');
  assert.equal(lastPasswordUpdate, null);
});

test('signup points the confirmation email back at this deployment', async () => {
  const res = await post('/api/auth/signup', {
    email: EMAIL,
    password: 'new-secret-1',
    displayName: 'Rider',
  });
  const body = await res.json();

  assert.equal(res.status, 201);
  assert.equal(body.requiresEmailConfirmation, true);
  assert.equal(body.authenticated, false);

  // Without emailRedirectTo, Supabase sends the link to the project's Site URL,
  // which is often a localhost default the user's browser cannot reach.
  const signup = calls.find((call) => call.path === '/auth/v1/signup');
  assert.ok(signup, 'the app created the account with Supabase');
  const redirectTo = new URLSearchParams(signup.query).get('redirect_to');
  assert.match(redirectTo, /^http:\/\/127\.0\.0\.1:\d+\/auth\/confirm$/);
});

test('confirm exchanges the signup token and signs the new user in', async () => {
  const res = await post('/api/auth/confirm', { tokenHash: 'good-signup-hash' });
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.confirmed, true);
  assert.equal(body.user.email, EMAIL);

  const cookies = res.headers.getSetCookie();
  const accessCookie = cookies.find((cookie) => cookie.startsWith('wd_at='));
  assert.ok(accessCookie, 'confirmation signs the user in with the usual cookie');
  assert.match(accessCookie, /HttpOnly/i);
});

test('confirm accepts the implicit-flow session from the link fragment', async () => {
  const res = await post('/api/auth/confirm', {
    accessToken: ACCESS_TOKEN,
    refreshToken: 'refresh-token-1',
  });
  const body = await res.json();

  assert.equal(res.status, 200);
  assert.equal(body.confirmed, true);
  assert.ok(res.headers.getSetCookie().some((cookie) => cookie.startsWith('wd_at=')));
});

test('confirm rejects an expired confirmation link with a clear message', async () => {
  verifyOutcome = 'expired';
  const res = await post('/api/auth/confirm', { tokenHash: 'stale-signup-hash' });
  const body = await res.json();

  assert.equal(res.status, 400);
  assert.equal(body.error.code, 'invalid_confirmation_token');
  assert.match(body.error.message, /invalid or has expired/i);
  assert.equal(res.headers.getSetCookie().length, 0, 'no session is issued for a bad link');
});
