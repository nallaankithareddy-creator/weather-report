import { createClient } from '@supabase/supabase-js';
import { ApiError, notConfigured } from './errors.js';

const MISSING_TABLE_CODES = new Set(['42P01', 'PGRST205', 'PGRST204']);

export const DEFAULT_PREFERENCES = {
  unit_system: 'metric',
  default_city: null,
  default_lat: null,
  default_lon: null,
};

/**
 * Supabase access happens exclusively on the server:
 *  - auth endpoints use the anon key from the server environment
 *  - data endpoints use a client scoped to the signed-in user's access token,
 *    so every read/write is still enforced by row level security.
 */
export function createSupabaseService(config) {
  const { url, anonKey, configured } = config.supabase;
  const baseOptions = {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  };

  const anon = configured ? createClient(url, anonKey, baseOptions) : null;

  function requireConfigured() {
    if (!configured) {
      throw notConfigured(
        'User accounts are not configured yet. Add SUPABASE_URL and SUPABASE_ANON_KEY in the app settings.',
        'auth_not_configured',
      );
    }
  }

  function clientFor(accessToken) {
    requireConfigured();
    return createClient(url, anonKey, {
      ...baseOptions,
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
    });
  }

  function translate(error, fallbackMessage) {
    const code = String(error?.code ?? '');
    if (MISSING_TABLE_CODES.has(code)) {
      return new ApiError(
        503,
        'database_not_initialized',
        'The Supabase schema has not been created yet. Run db/schema.sql in your Supabase project and reload.',
      );
    }
    if (code === '42501') {
      return new ApiError(403, 'forbidden', 'Your account is not allowed to perform this action.');
    }
    const status = Number(error?.status);
    return new ApiError(
      Number.isFinite(status) && status >= 400 ? status : 400,
      code || 'supabase_error',
      error?.message || fallbackMessage,
    );
  }

  async function signUp({ email, password, displayName, emailRedirectTo }) {
    requireConfigured();
    const options = { data: { display_name: displayName || null } };
    // Without an explicit target Supabase sends the confirmation link to the
    // project's Site URL, which is often a localhost default that the user's
    // browser cannot reach.
    if (emailRedirectTo) options.emailRedirectTo = emailRedirectTo;
    const { data, error } = await anon.auth.signUp({ email, password, options });
    if (error) throw translate(error, 'Could not create your account.');
    return { user: data.user, session: data.session };
  }

  async function signIn({ email, password }) {
    requireConfigured();
    const { data, error } = await anon.auth.signInWithPassword({ email, password });
    if (error) {
      throw new ApiError(401, 'invalid_credentials', 'That email and password combination is not valid.');
    }
    return { user: data.user, session: data.session };
  }

  async function refreshSession(refreshToken) {
    if (!configured || !refreshToken) return null;
    try {
      const { data, error } = await anon.auth.refreshSession({ refresh_token: refreshToken });
      if (error || !data?.session) return null;
      return { user: data.user, session: data.session };
    } catch {
      return null;
    }
  }

  async function signOut(accessToken) {
    if (!configured || !accessToken) return;
    try {
      await clientFor(accessToken).auth.signOut();
    } catch {
      /* best effort: the httpOnly cookies are cleared regardless */
    }
  }

  async function ensureProfile(accessToken, user, displayName) {
    if (!user?.id) return;
    const client = clientFor(accessToken);
    const email = user.email ?? null;
    const name = displayName || user.user_metadata?.display_name || null;
    const { error } = await client
      .from('profiles')
      .upsert({ id: user.id, email, display_name: name }, { onConflict: 'id', ignoreDuplicates: false });
    if (error) throw translate(error, 'Could not save your profile.');
  }

  async function getPreferences(accessToken, userId) {
    const client = clientFor(accessToken);
    const { data, error } = await client
      .from('preferences')
      .select('unit_system, default_city, default_lat, default_lon')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw translate(error, 'Could not load your preferences.');
    return { ...DEFAULT_PREFERENCES, ...(data ?? {}) };
  }

  async function savePreferences(accessToken, userId, prefs) {
    const client = clientFor(accessToken);
    const payload = {
      user_id: userId,
      unit_system: prefs.unit_system === 'imperial' ? 'imperial' : 'metric',
      default_city: prefs.default_city ?? null,
      default_lat: typeof prefs.default_lat === 'number' ? prefs.default_lat : null,
      default_lon: typeof prefs.default_lon === 'number' ? prefs.default_lon : null,
      updated_at: new Date().toISOString(),
    };
    const { data, error } = await client
      .from('preferences')
      .upsert(payload, { onConflict: 'user_id' })
      .select('unit_system, default_city, default_lat, default_lon')
      .single();
    if (error) throw translate(error, 'Could not save your preferences.');
    return data;
  }

  async function listFavorites(accessToken) {
    const client = clientFor(accessToken);
    const { data, error } = await client
      .from('favorite_cities')
      .select('id, city_name, country_code, state, lat, lon, created_at')
      .order('created_at', { ascending: true });
    if (error) throw translate(error, 'Could not load your favourite cities.');
    return data ?? [];
  }

  async function addFavorite(accessToken, userId, city) {
    const client = clientFor(accessToken);
    const payload = {
      user_id: userId,
      city_name: city.name,
      country_code: city.country ?? '',
      state: city.state ?? '',
      lat: city.lat,
      lon: city.lon,
    };
    const { data, error } = await client.from('favorite_cities').insert(payload).select().single();
    if (error) {
      if (String(error.code) === '23505') {
        const { data: existing } = await client
          .from('favorite_cities')
          .select('id, city_name, country_code, state, lat, lon, created_at')
          .eq('city_name', payload.city_name)
          .eq('country_code', payload.country_code)
          .maybeSingle();
        return existing ?? null;
      }
      throw translate(error, 'Could not save that favourite city.');
    }
    return data;
  }

  async function removeFavorite(accessToken, id) {
    const client = clientFor(accessToken);
    const { error } = await client.from('favorite_cities').delete().eq('id', id);
    if (error) throw translate(error, 'Could not remove that favourite city.');
  }

  async function recordSearch(accessToken, userId, entry) {
    const client = clientFor(accessToken);
    const { error } = await client.from('search_history').insert({
      user_id: userId,
      city_name: entry.name,
      country_code: entry.country ?? '',
      state: entry.state ?? '',
      lat: entry.lat,
      lon: entry.lon,
    });
    if (error) throw translate(error, 'Could not save your search history.');
  }

  async function listHistory(accessToken, limit = 12) {
    const client = clientFor(accessToken);
    const { data, error } = await client
      .from('search_history')
      .select('id, city_name, country_code, state, lat, lon, searched_at')
      .order('searched_at', { ascending: false })
      .limit(limit);
    if (error) throw translate(error, 'Could not load your search history.');
    return data ?? [];
  }

  async function clearHistory(accessToken, userId) {
    const client = clientFor(accessToken);
    const { error } = await client.from('search_history').delete().eq('user_id', userId);
    if (error) throw translate(error, 'Could not clear your search history.');
  }

  /**
   * Sends the Supabase password-recovery email (resetPasswordForEmail).
   * The redirect URL must also be listed in Supabase Auth -> URL Configuration ->
   * Redirect URLs, otherwise Supabase ignores it and uses the project Site URL.
   */
  async function requestPasswordReset({ email, redirectTo }) {
    requireConfigured();
    const { error } = await anon.auth.resetPasswordForEmail(
      email,
      redirectTo ? { redirectTo } : undefined,
    );
    if (error) throw translate(error, 'Could not send the password reset email.');
    return { sent: true };
  }

  /** Exchanges a `token_hash` recovery link for a session (newer email templates). */
  async function verifyRecoveryToken({ tokenHash }) {
    requireConfigured();
    const { data, error } = await anon.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' });
    if (error || !data?.session?.access_token) {
      throw new ApiError(
        400,
        'invalid_recovery_token',
        'That password reset link is invalid or has expired. Request a new link and try again.',
      );
    }
    return { user: data.user, session: data.session };
  }

  /** Exchanges a signup confirmation link (`token_hash`) for a session. */
  async function verifyEmailToken({ tokenHash }) {
    requireConfigured();
    const { data, error } = await anon.auth.verifyOtp({ token_hash: tokenHash, type: 'signup' });
    if (error || !data?.session?.access_token) {
      throw new ApiError(
        400,
        'invalid_confirmation_token',
        'That confirmation link is invalid or has expired. Sign in to send yourself a new one.',
      );
    }
    return { user: data.user, session: data.session };
  }

  /** Resolves the account behind a recovery access token before touching it. */
  async function getUser(accessToken) {
    requireConfigured();
    const { data, error } = await clientFor(accessToken).auth.getUser();
    if (error || !data?.user) {
      throw new ApiError(
        401,
        'invalid_recovery_token',
        'That password reset link is invalid or has expired. Request a new link and try again.',
      );
    }
    return data.user;
  }

  /** Supabase Auth updateUser({ password }) — the supported password change path. */
  async function updatePassword({ accessToken, password }) {
    requireConfigured();
    // GoTrue's user endpoint accepts the recovery access token directly. Using
    // fetch avoids depending on client session state: auth.updateUser() fails
    // with "Auth session missing!" when no session is attached to the client.
    const response = await fetch(`${url}/auth/v1/user`, {
      method: 'PUT',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ password }),
    });
    const payload = await response.json().catch(() => null);
    const error = response.ok
      ? null
      : {
          status: response.status,
          code: payload?.error_code ?? payload?.code,
          message: payload?.msg ?? payload?.message ?? '',
        };
    const data = { user: payload };
    if (error) {
      const message = String(error.message ?? '');
      const code = String(error.code ?? '');
      const status = Number(error.status ?? 0);
      if (status === 401 || code === 'bad_jwt' || /expired|invalid jwt|invalid claim|jwt/i.test(message)) {
        throw new ApiError(
          400,
          'invalid_recovery_token',
          'That password reset link is invalid or has expired. Request a new link and try again.',
        );
      }
      if (code === 'weak_password' || /weak|at least \d+ characters|password should/i.test(message)) {
        throw new ApiError(400, 'weak_password', message || 'Choose a stronger password.');
      }
      if (code === 'same_password' || /different from the old password|same password/i.test(message)) {
        throw new ApiError(400, 'same_password', 'Choose a password you have not used before.');
      }
      throw translate(error, 'Could not update your password.');
    }
    return data.user;
  }

  return {
    configured,
    signUp,
    signIn,
    requestPasswordReset,
    verifyRecoveryToken,
    verifyEmailToken,
    getUser,
    updatePassword,
    refreshSession,
    signOut,
    ensureProfile,
    getPreferences,
    savePreferences,
    listFavorites,
    addFavorite,
    removeFavorite,
    recordSearch,
    listHistory,
    clearHistory,
    translate,
  };
}
