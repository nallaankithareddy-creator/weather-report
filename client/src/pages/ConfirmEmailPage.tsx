import { useEffect, useRef, useState } from 'react';
import WeatherIcon from '../components/WeatherIcon';
import { api } from '../api';

interface ConfirmationParams {
  accessToken: string;
  refreshToken: string;
  tokenHash: string;
  errorCode: string;
  errorDescription: string;
}

/**
 * Supabase delivers the signup confirmation link in two shapes:
 *  - #access_token=…&refresh_token=…&type=signup  (implicit flow)
 *  - ?token_hash=…&type=signup                    (newer email templates)
 * Expired or already-used links arrive as ?error=…&error_code=… instead.
 */
function readConfirmationParams(): ConfirmationParams {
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

type Phase = 'working' | 'done' | 'error';

export default function ConfirmEmailPage() {
  const [params] = useState<ConfirmationParams>(() => readConfirmationParams());
  const [phase, setPhase] = useState<Phase>('working');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState<string | null>(null);
  const started = useRef(false);

  const hasCredential = Boolean(params.accessToken || params.tokenHash);

  useEffect(() => {
    document.title = 'Confirm your email · Weather Dashboard';
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    if (params.errorCode) {
      setPhase('error');
      setMessage(
        /expired/i.test(params.errorCode) || /expired/i.test(params.errorDescription)
          ? 'That confirmation link has expired. Sign in and send yourself a new confirmation email.'
          : 'That confirmation link could not be used. Sign in to send yourself a new one.',
      );
      return;
    }

    if (!hasCredential) {
      setPhase('error');
      setMessage(
        'This page needs a confirmation link. Open the link from your signup email, or sign in to request a new one.',
      );
      return;
    }

    api
      .confirmEmail({
        accessToken: params.accessToken || undefined,
        refreshToken: params.refreshToken || undefined,
        tokenHash: params.tokenHash || undefined,
      })
      .then((result) => {
        setPhase('done');
        setEmail(result.user?.email ?? null);
        // Keep the one-time confirmation tokens out of the address bar and history.
        try {
          window.history.replaceState(null, '', '/auth/confirm');
        } catch {
          /* history may be restricted in some embeds */
        }
      })
      .catch((error: unknown) => {
        setPhase('error');
        setMessage(
          error instanceof Error
            ? error.message
            : 'Could not confirm your email address. Check your connection and try again.',
        );
      });
  }, [hasCredential, params]);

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

        <section className="panel auth-page__card">
          {phase === 'working' ? (
            <>
              <h2>Confirming your email…</h2>
              <p className="auth-page__lead">Hang on while we confirm your address and sign you in.</p>
            </>
          ) : phase === 'done' ? (
            <>
              <h2>Email confirmed</h2>
              <p className="auth-page__lead">
                {email ? `${email} is confirmed and you are signed in.` : 'Your address is confirmed and you are signed in.'}{' '}
                Your favourites and preferences are ready.
              </p>
              <button
                type="button"
                className="button button--primary button--block"
                onClick={() => window.location.assign('/')}
              >
                Go to dashboard
              </button>
            </>
          ) : (
            <>
              <h2>Confirmation link problem</h2>
              <p className="notice notice--warning" role="alert">
                {message}
              </p>
              {params.errorDescription && params.errorCode ? (
                <p className="form__legal">{params.errorDescription}</p>
              ) : null}
              <button
                type="button"
                className="button button--primary button--block"
                onClick={() => window.location.assign('/')}
              >
                Back to Sign In
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
