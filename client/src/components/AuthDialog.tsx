import { useEffect, useState } from 'react';
import Modal from './Modal';
import { api } from '../api';
import type { User } from '../types';

interface AuthDialogProps {
  open: boolean;
  initialMode: 'login' | 'signup';
  onClose: () => void;
  onAuthenticated: (user: User) => void;
}

export default function AuthDialog({ open, initialMode, onClose, onAuthenticated }: AuthDialogProps) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError(null);
      setNotice(null);
      setPassword('');
    }
  }, [open, initialMode]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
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

  return (
    <Modal
      open={open}
      title={mode === 'signup' ? 'Create your account' : 'Welcome back'}
      description={
        mode === 'signup'
          ? 'Save favourite cities, choose your units and keep a search history.'
          : 'Sign in to sync your favourite cities and preferences.'
      }
      onClose={onClose}
    >
      <form className="form" onSubmit={submit}>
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

        {error ? <p className="notice notice--error" role="alert">{error}</p> : null}
        {notice ? <p className="notice notice--info">{notice}</p> : null}

        <button type="submit" className="button button--primary button--block" disabled={submitting}>
          {submitting ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in'}
        </button>

        <p className="form__switch">
          {mode === 'signup' ? 'Already have an account?' : 'New here?'}{' '}
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setMode(mode === 'signup' ? 'login' : 'signup');
              setError(null);
              setNotice(null);
            }}
          >
            {mode === 'signup' ? 'Sign in' : 'Create an account'}
          </button>
        </p>
        <p className="form__legal">
          Passwords are handled by Supabase Auth. Your weather API key never leaves the server.
        </p>
      </form>
    </Modal>
  );
}
