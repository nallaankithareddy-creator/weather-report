import { unauthorized } from './errors.js';

/** Decode a JWT payload without verifying it (tokens are issued to us by Supabase). */
export function decodeJwt(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

export function readTokens(req, config) {
  return {
    accessToken: req.cookies?.[config.session.accessCookie] ?? null,
    refreshToken: req.cookies?.[config.session.refreshCookie] ?? null,
  };
}

export function setSessionCookies(res, session, config) {
  const shared = {
    httpOnly: true,
    sameSite: config.session.sameSite,
    secure: config.session.secure,
    path: '/',
  };
  const accessMaxAge = session.expires_in ? Number(session.expires_in) * 1000 : 3600 * 1000;
  res.cookie(config.session.accessCookie, session.access_token, { ...shared, maxAge: accessMaxAge });
  if (session.refresh_token) {
    res.cookie(config.session.refreshCookie, session.refresh_token, { ...shared, maxAge: 30 * 24 * 3600 * 1000 });
  }
}

export function clearSessionCookies(res, config) {
  const shared = { httpOnly: true, sameSite: config.session.sameSite, secure: config.session.secure, path: '/' };
  res.clearCookie(config.session.accessCookie, shared);
  res.clearCookie(config.session.refreshCookie, shared);
}

/**
 * Attaches the current user (if any) to the request. Access tokens live in
 * httpOnly cookies and are refreshed transparently on the server.
 */
export function createAuthMiddleware({ config, supabase }) {
  return async function attachAuth(req, res, next) {
    req.auth = { user: null, accessToken: null };
    try {
      if (!supabase.configured) return next();
      let { accessToken, refreshToken } = readTokens(req, config);
      let claims = accessToken ? decodeJwt(accessToken) : null;
      const expiresSoon = !claims || (typeof claims.exp === 'number' && claims.exp * 1000 <= Date.now() + 15000);

      if (expiresSoon && refreshToken) {
        const refreshed = await supabase.refreshSession(refreshToken);
        if (refreshed?.session?.access_token) {
          setSessionCookies(res, refreshed.session, config);
          accessToken = refreshed.session.access_token;
          claims = decodeJwt(accessToken);
        } else {
          clearSessionCookies(res, config);
          accessToken = null;
          claims = null;
        }
      }

      if (accessToken && claims?.sub) {
        req.auth.user = {
          id: claims.sub,
          email: claims.email ?? null,
          displayName: claims.user_metadata?.display_name ?? null,
        };
        req.auth.accessToken = accessToken;
      }
    } catch {
      req.auth = { user: null, accessToken: null };
    }
    return next();
  };
}

export function requireAuth(req, _res, next) {
  if (!req.auth?.user) return next(unauthorized('Sign in to save favourite cities, preferences and search history.'));
  return next();
}
