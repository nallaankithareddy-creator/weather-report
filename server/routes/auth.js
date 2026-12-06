import { Router } from 'express';
import { ApiError, badRequest } from '../errors.js';
import { clearSessionCookies, setSessionCookies } from '../session.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function readCredentials(body) {
  const email = String(body?.email ?? '').trim().toLowerCase();
  const password = String(body?.password ?? '');
  if (!EMAIL_RE.test(email)) throw badRequest('Enter a valid email address.', { field: 'email' });
  if (password.length < 8) throw badRequest('Passwords must be at least 8 characters long.', { field: 'password' });
  return { email, password };
}

export function createAuthRouter({ config, supabase }) {
  const router = Router();

  router.post('/signup', async (req, res, next) => {
    try {
      const { email, password } = readCredentials(req.body);
      const displayName = String(req.body?.displayName ?? '').trim().slice(0, 80) || null;
      const { user, session } = await supabase.signUp({ email, password, displayName });

      if (!session?.access_token) {
        return res.status(201).json({
          authenticated: false,
          requiresEmailConfirmation: true,
          user: { id: user?.id ?? null, email },
          message: 'Account created. Check your email to confirm your address, then sign in.',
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

  return router;
}
