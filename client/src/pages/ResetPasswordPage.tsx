import { useEffect, useMemo, useState } from 'react';
import WeatherIcon from '../components/WeatherIcon';
import { api } from '../api';

interface RecoveryParams {
  accessToken: string;
  refreshToken: string;
  tokenHash: string;
  errorCode: string;
  errorDescription: string;
}

/**
 * Supabase can deliver the recovery link in two shapes:
 *  - #access_token=…&refresh_token=…&type=recovery  (implicit flow)
 *  - ?token_hash=…&type=recovery                    (newer email templates)
 * Expired or already-used links come back as ?error=…&error_code=… instead.
 */
function readRecoveryParams(): RecoveryParams {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const query = new URLSearchParams(window.location.search);
  const pick = (key: string) => hash.get(key) ?? query.get(key) ?? '';
  const decode = (value: string) => {
    if (!value) return '';
    try {
      return decodeURIComponent(value.replace(/\+/g, ' '));
    } catch {
      return value;
    }
  };
  return {
    accessToken: pick('access_token'),
    refreshToken: pick('refresh_token'),
    tokenHash: pick('token_hash'),
    errorCode: pick('error_code') || pick('error'),
    errorDescription: decode(pick('error_description')),
  };
}

function validate(password: string, confirm: string): string | null {
  if (password.length < 8) return 'Use at least 8 characters for your new password.';
  if (password !== confirm) return 'Those passwords do not match. Re-enter your new password.';
  return null;
}

const MIN_PASSWORD_LENGTH = 8;

export default function ResetPasswordPage() {
  const [params] = useState<RecoveryParams>(() => readRecoveryParams());
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const hasToken = Boolean(params.accessToken || params.tokenHash || params.refreshToken);

  const linkError = useMemo(() => {
    if (params.errorCode) {
      if (/expired/i.test(params.errorCode) || /expired/i.test(params.errorDescription)) {
        return 'That password reset link has expired. Request a new link to continue.';
      }
      return 'That password reset link could not be used. Request a new link and try again.';
    }
    if (!hasToken) {
      return 'This page needs a valid reset link. Open the link from your reset email, or request a new one.';
    }
    return null;
  }, [hasToken, params]);

  useEffect(() => {
    document.title = 'Reset password · Weather Dashboard';
  }, []);

  const goToSignIn = (requestNewLink = false) => {
    window.location.assign(requestNewLink ? '/?forgot=1' : '/');
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const problem = validate(password, confirm);
    if (problem) {
      setError(problem);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await api.resetPassword({
        password,
        accessToken: params.accessToken || undefined,
        refreshToken: params.refreshToken || undefined,
        tokenHash: params.tokenHash || undefined,
      });
      setSuccess(true);
      setPassword('');
      setConfirm('');
      // Keep the one-time recovery tokens out of the address bar and history.
      try {
        window.history.replaceState(null, '', '/reset-password');
      } catch {
        /* history may be restricted in some embeds */
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not update your password. Check your connection and try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="app theme-clear-night auth-page">
      <div className="app__backdrop" aria-hidden="true">
        <span className="orb orb--one" />
        <span className="orb orb--two" />
      </div>

      <div className="app__inner auth-page__inner">
        <header className="auth-page__brand">
          <span className="brand__mark" aria-hidden="true">
            <WeatherIcon condition={{ id: 800, main: 'Clear', icon: '01d' }} size={30} />
          </span>
          <div>
            <h1 className="brand__title">Weather Dashboard</h1>
            <p className="brand__subtitle">Live conditions, hourly and 5-day outlook</p>
          </div>
        </header>

        {success ? (
          <section className="panel auth-page__card">
            <h2>Password updated</h2>
            <p className="auth-page__lead">
              Your password has been changed. Sign in with your new password to get back to your saved cities and
              preferences.
            </p>
            <button type="button" className="button button--primary button--block" onClick={() => goToSignIn()}>
              Return to Sign In
            </button>
          </section>
        ) : linkError ? (
          <section className="panel auth-page__card">
            <h2>Reset link problem</h2>
            <p className="notice notice--warning" role="alert">
              {linkError}
            </p>
            {params.errorDescription && params.errorCode ? (
              <p className="form__legal">{params.errorDescription}</p>
            ) : null}
            <button
              type="button"
              className="button button--primary button--block"
              onClick={() => goToSignIn(true)}
            >
              Request a new reset link
            </button>
            <p className="form__switch">
              <button type="button" className="link-button" onClick={() => goToSignIn()}>
                Back to Sign In
              </button>
            </p>
          </section>
        ) : (
          <section className="panel auth-page__card">
            <h2>Choose a new password</h2>
            <p className="auth-page__lead">
              Set a new password for your Weather Dashboard account. Your favourites and preferences stay exactly as
              they are.
            </p>

            <form className="form" onSubmit={submit} noValidate>
              <label className="field">
                <span>New password</span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={MIN_PASSWORD_LENGTH}
                  value={password}
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  onChange={(event) => setPassword(event.target.value)}
                />
              </label>

              <label className="field">
                <span>Confirm new password</span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={MIN_PASSWORD_LENGTH}
                  value={confirm}
                  autoComplete="new-password"
                  placeholder="Repeat your new password"
                  onChange={(event) => setConfirm(event.target.value)}
                />
              </label>

              <label className="field field--check">
                <input
                  type="checkbox"
                  checked={showPassword}
                  onChange={(event) => setShowPassword(event.target.checked)}
                />
                <span>Show passwords</span>
              </label>

              {error ? (
                <p className="notice notice--error" role="alert">
                  {error}
                </p>
              ) : null}

              <button type="submit" className="button button--primary button--block" disabled={submitting}>
                {submitting ? 'Updating…' : 'Update Password'}
              </button>

              <p className="form__switch">
                Changed your mind?{' '}
                <button type="button" className="link-button" onClick={() => goToSignIn()}>
                  Back to Sign In
                </button>
              </p>

              <p className="form__legal">
                Use at least {MIN_PASSWORD_LENGTH} characters and avoid reusing a password from another site.
              </p>
            </form>
          </section>
        )}
      </div>
    </div>
  );
}
