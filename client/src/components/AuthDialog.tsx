import { useEffect, useState } from 'react';
import Modal from './Modal';
import { api } from '../api';
import type { User } from '../types';

type Mode = 'login' | 'signup' | 'forgot';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Shown for every address, registered or not, so the form cannot be used to
// discover which emails have accounts.
const RESET_CONFIRMATION =
  'If an account exists for that email address, a password reset link is on its way. Check your inbox and spam folder.';

interface AuthDialogProps {
  open: boolean;
  initialMode: 'login' | 'signup';
  onClose: () => void;
  onAuthenticated: (user: User) => void;
}

export default function AuthDialog({ open, initialMode, onClose, onAuthenticated }: AuthDialogProps) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError(null);
      setNotice(null);
      setPassword('');
      setResetSent(false);
    }
  }, [open, initialMode]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
    setNotice(null);
    setResetSent(false);
    setPassword('');
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (mode === 'forgot') {
      const trimmedEmail = email.trim();
      if (!EMAIL_RE.test(trimmedEmail)) {
        setError('Enter a valid email address, for example you@example.com.');
        return;
      }
      setSubmitting(true);
      try {
        const result = await api.forgotPassword(trimmedEmail);
        setNotice(result.message || RESET_CONFIRMATION);
        setResetSent(true);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not send the reset email. Check your connection and try again.',
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signup') {
        const result = await api.signup(email.trim(), password, displayName.trim());
        if (result.authenticated && result.user?.id) {
          onAuthenticated(result.user);
        } else {
          setNotice(result.message ?? 'Check your email to confirm your account, then sign in.');
          setMode('login');
        }
      } else {
        const result = await api.login(email.trim(), password);
        if (result.user?.id) onAuthenticated(result.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const title = mode === 'signup' ? 'Create your account' : mode === 'forgot' ? (resetSent ? 'Check your email' : 'Reset your password') : 'Welcome back';
  const description =
    mode === 'signup'
      ? 'Save favourite cities, choose your units and keep a search history.'
      : mode === 'forgot'
        ? resetSent
          ? undefined
          : 'Enter the email address for your account and we will send a secure reset link.'
        : 'Sign in to sync your favourite cities and preferences.';

  return (
    <Modal open={open} title={title} description={description} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate={mode === 'forgot'}>
        {mode === 'signup' ? (
          <label className="field">
            <span>Display name</span>
            <input
              type="text"
              value={displayName}
              autoComplete="name"
              maxLength={80}
              placeholder="Alex"
              onChange={(event) => setDisplayName(event.target.value)}
            />
          </label>
        ) : null}

        {mode === 'forgot' && resetSent ? null : (
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              required
              value={email}
              autoComplete="email"
              placeholder="you@example.com"
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
        )}

        {mode === 'forgot' ? null : (
          <>
            <label className="field">
              <span>Password</span>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                placeholder="At least 8 characters"
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>

            {mode === 'login' ? (
              <p className="form__hint">
                <button type="button" className="link-button" onClick={() => switchMode('forgot')}>
                  Forgot password?
                </button>
              </p>
            ) : null}
          </>
        )}

        {error ? <p className="notice notice--error" role="alert">{error}</p> : null}
        {notice ? <p className="notice notice--info">{notice}</p> : null}

        {mode === 'forgot' && resetSent ? (
          <button type="button" className="button button--primary button--block" onClick={() => switchMode('login')}>
            Back to Sign In
          </button>
        ) : (
          <button type="submit" className="button button--primary button--block" disabled={submitting}>
            {submitting
              ? 'Please wait…'
              : mode === 'signup'
                ? 'Create account'
                : mode === 'forgot'
                  ? 'Send Reset Link'
                  : 'Sign in'}
          </button>
        )}

        {mode === 'forgot' ? (
          <p className="form__switch">
            Remembered your password?{' '}
            <button type="button" className="link-button" onClick={() => switchMode('login')}>
              Back to Sign In
            </button>
          </p>
        ) : (
          <p className="form__switch">
            {mode === 'signup' ? 'Already have an account?' : 'New here?'}{' '}
            <button
              type="button"
              className="link-button"
              onClick={() => switchMode(mode === 'signup' ? 'login' : 'signup')}
            >
              {mode === 'signup' ? 'Sign in' : 'Create an account'}
            </button>
          </p>
        )}

        <p className="form__legal">
          Passwords are handled by Supabase Auth. Your weather API key never leaves the server.
        </p>
      </form>
    </Modal>
  );
}
