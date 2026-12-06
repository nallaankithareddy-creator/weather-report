import { Router } from 'express';
import { ApiError, badRequest } from '../errors.js';
import { clearSessionCookies, setSessionCookies } from '../session.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Never reveal whether an address has an account: this text is identical for
// known and unknown emails (Supabase itself also returns 200 for both).
const RESET_SENT_MESSAGE =
  'If an account exists for that email address, a password reset link is on its way. Check your inbox and spam folder.';
const RECOVERY_INVALID_MESSAGE =
  'That password reset link is invalid or has expired. Request a new link and try again.';
const CONFIRM_INVALID_MESSAGE =
  'That confirmation link is invalid or has expired. Sign in to send yourself a new one.';

// GoTrue error codes that mean "mail could not be delivered" rather than
// "that address has no account" — these are safe and useful to surface.
const EMAIL_DELIVERY_CODES = new Set([
  'email_provider_disabled',
  'email_not_configured',
  'smtp_not_configured',
  'email_send_failed',
]);
const RATE_LIMIT_CODES = new Set(['over_email_send_rate_limit', 'over_request_rate_limit']);

function readEmail(body) {
  const email = String(body?.email ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw badRequest('Enter a valid email address.', { field: 'email' });
  return email;
}

function readPassword(body) {
  const password = String(body?.password ?? '');
  if (password.length < 8) throw badRequest('Passwords must be at least 8 characters long.', { field: 'password' });
  if (password.length > 200) throw badRequest('Use 200 characters or fewer for your password.', { field: 'password' });
  return password;
}

function readCredentials(body) {
  return { email: readEmail(body), password: readPassword(body) };
}

/** Public base URL used for the reset redirect; falls back to the request origin. */
function publicBaseUrl(req, config) {
  const configured = String(config.publicUrl ?? '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  const first = (value) => String(value ?? '').split(',')[0].trim();
  const proto = first(req.headers['x-forwarded-proto']) || req.protocol || 'http';
  const host = first(req.headers['x-forwarded-host']) || first(req.headers.host);
  return host ? `${proto}://${host}` : '';
}

export function createAuthRouter({ config, supabase }) {
  const router = Router();

  router.post('/signup', async (req, res, next) => {
    try {
      const { email, password } = readCredentials(req.body);
      const displayName = String(req.body?.displayName ?? '').trim().slice(0, 80) || null;
      const base = publicBaseUrl(req, config);
      // Point the confirmation email at this deployment instead of relying on the
      // Supabase project's Site URL, which may still be a localhost default.
      const emailRedirectTo = base ? `${base}/auth/confirm` : undefined;
      const { user, session } = await supabase.signUp({ email, password, displayName, emailRedirectTo });

      if (!session?.access_token) {
        return res.status(201).json({
          authenticated: false,
          requiresEmailConfirmation: true,
          user: { id: user?.id ?? null, email },
          message:
            'Account created. Check your email and open the confirmation link — it brings you straight back to this dashboard.',
        });
      }

      setSessionCookies(res, session, config);
      await supabase.ensureProfile(session.access_token, user, displayName).catch(() => {});
      return res.status(201).json({
        authenticated: true,
        requiresEmailConfirmation: false,
        user: { id: user?.id ?? null, email: user?.email ?? email, displayName },
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const { email, password } = readCredentials(req.body);
      const { user, session } = await supabase.signIn({ email, password });
      setSessionCookies(res, session, config);
      await supabase.ensureProfile(session.access_token, user).catch(() => {});
      return res.json({
        authenticated: true,
        user: {
          id: user?.id ?? null,
          email: user?.email ?? email,
          displayName: user?.user_metadata?.display_name ?? null,
        },
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/logout', async (req, res, next) => {
    try {
      if (req.auth?.accessToken) await supabase.signOut(req.auth.accessToken);
      clearSessionCookies(res, config);
      return res.json({ authenticated: false });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/me', async (req, res, next) => {
    try {
      if (!req.auth?.user) {
        return res.json({ user: null, preferences: null, authConfigured: supabase.configured, databaseReady: true });
      }
      let preferences = null;
      let databaseReady = true;
      try {
        preferences = await supabase.getPreferences(req.auth.accessToken, req.auth.user.id);
      } catch (error) {
        if (error instanceof ApiError && error.code === 'database_not_initialized') {
          databaseReady = false;
        } else {
          throw error;
        }
      }
      return res.json({ user: req.auth.user, preferences, authConfigured: true, databaseReady });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/confirm', async (req, res, next) => {
    try {
      const accessToken = String(req.body?.accessToken ?? '').trim();
      const refreshToken = String(req.body?.refreshToken ?? '').trim();
      const tokenHash = String(req.body?.tokenHash ?? '').trim();

      // Supabase returns the confirmation session either as a URL fragment
      // (#access_token=…&refresh_token=…&type=signup) or, with newer templates,
      // as ?token_hash=…&type=signup which has to be verified server-side.
      let session = null;
      if (accessToken) {
        session = { access_token: accessToken, refresh_token: refreshToken || null, expires_in: 3600 };
      } else if (tokenHash) {
        session = (await supabase.verifyEmailToken({ tokenHash })).session;
      }

      if (!session?.access_token) throw badRequest(CONFIRM_INVALID_MESSAGE, { field: 'token' });

      const user = await supabase.getUser(session.access_token);
      setSessionCookies(res, session, config);
      await supabase.ensureProfile(session.access_token, user).catch(() => {});

      return res.json({
        confirmed: true,
        user: {
          id: user?.id ?? null,
          email: user?.email ?? null,
          displayName: user?.user_metadata?.display_name ?? null,
        },
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/forgot-password', async (req, res, next) => {
    try {
      const email = readEmail(req.body);
      const base = publicBaseUrl(req, config);
      const redirectTo = base ? `${base}/reset-password` : undefined;
      const generic = { sent: true, message: RESET_SENT_MESSAGE, redirectTo: redirectTo ?? null };

      try {
        await supabase.requestPasswordReset({ email, redirectTo });
        return res.json({ ...generic, delivered: true });
      } catch (error) {
        // Accounts are not configured at all: that is a deployment problem, not
        // an account-existence signal, so it stays a 503 like the other routes.
        if (error instanceof ApiError && error.code === 'auth_not_configured') throw error;

        const code = String(error?.code ?? '');
        const status = Number(error?.status ?? 0);
        console.warn('[auth] password reset email not sent:', code || status, error?.message ?? '');

        if (status === 429 || RATE_LIMIT_CODES.has(code)) {
          throw new ApiError(
            429,
            'reset_rate_limited',
            'Too many password reset requests. Wait a few minutes and try again.',
          );
        }
        if (EMAIL_DELIVERY_CODES.has(code)) {
          throw new ApiError(
            503,
            'email_not_configured',
            'Password reset emails are not enabled for this Supabase project yet. Turn on the email provider or add custom SMTP in Supabase Authentication settings.',
          );
        }
        // Unknown address, unconfirmed account and provider hiccups all look the
        // same to the caller so the endpoint cannot be used to enumerate users.
        return res.status(202).json({ ...generic, delivered: false });
      }
    } catch (error) {
      return next(error);
    }
  });

  router.post('/reset-password', async (req, res, next) => {
    try {
      const password = readPassword(req.body);
      const accessToken = String(req.body?.accessToken ?? '').trim();
      const refreshToken = String(req.body?.refreshToken ?? '').trim();
      const tokenHash = String(req.body?.tokenHash ?? '').trim();

      // The recovery link can arrive as #access_token/#refresh_token (implicit
      // flow) or as ?token_hash=&type=recovery (newer templates). Both are
      // exchanged for a short-lived session before the password is changed.
      let session = null;
      if (!accessToken && tokenHash) {
        session = (await supabase.verifyRecoveryToken({ tokenHash })).session;
      } else if (!accessToken && refreshToken) {
        session = (await supabase.refreshSession(refreshToken))?.session ?? null;
      }

      const token = accessToken || session?.access_token || '';
      if (!token) throw badRequest(RECOVERY_INVALID_MESSAGE, { field: 'token' });

      const user = await supabase.updatePassword({
        accessToken: token,
        refreshToken: refreshToken || session?.refresh_token || '',
        password,
      });

      // Sign the user in with the fresh recovery session (same httpOnly cookie
      // scheme as login) so they land on the dashboard already authenticated.
      if (session?.access_token) {
        setSessionCookies(res, session, config);
      } else if (accessToken && refreshToken) {
        setSessionCookies(res, { access_token: accessToken, refresh_token: refreshToken, expires_in: 3600 }, config);
      }

      return res.json({
        updated: true,
        user: user
          ? {
              id: user.id,
              email: user.email ?? null,
              displayName: user.user_metadata?.display_name ?? null,
            }
          : null,
      });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
