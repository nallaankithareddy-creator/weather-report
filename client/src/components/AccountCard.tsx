import type { User } from '../types';

interface AccountCardProps {
  user: User | null;
  authConfigured: boolean;
  databaseReady: boolean;
  onSignIn: () => void;
  onSignUp: () => void;
  onSignOut: () => void;
  onOpenSettings: () => void;
}

export default function AccountCard({
  user,
  authConfigured,
  databaseReady,
  onSignIn,
  onSignUp,
  onSignOut,
  onOpenSettings,
}: AccountCardProps) {
  return (
    <section className="panel panel--compact account" aria-label="Account">
      <header className="panel__header">
        <h2>Account</h2>
      </header>

      {!authConfigured ? (
        <div className="empty">
          <p>
            Accounts are not configured on this deployment yet. Add your Supabase project URL and anon key in the app
            settings to enable sign-up, favourites and history.
          </p>
          <p className="empty__hint">Weather data keeps working without an account.</p>
        </div>
      ) : user ? (
        <div className="account__signed-in">
          <div className="account__identity">
            <span className="account__avatar" aria-hidden="true">
              {(user.displayName ?? user.email ?? '?').slice(0, 1).toUpperCase()}
            </span>
            <div>
              <p className="account__name">{user.displayName ?? 'Weather fan'}</p>
              <p className="account__email">{user.email}</p>
            </div>
          </div>
          {!databaseReady ? (
            <p className="notice notice--warning">
              Your Supabase tables are missing, so favourites and history cannot be stored yet. Run
              <code> db/schema.sql </code>in your Supabase project.
            </p>
          ) : null}
          <div className="account__actions">
            <button type="button" className="button button--ghost" onClick={onOpenSettings}>
              Preferences
            </button>
            <button type="button" className="button button--ghost" onClick={onSignOut}>
              Sign out
            </button>
          </div>
        </div>
      ) : (
        <div className="empty">
          <p>Create a free account to sync favourite cities, units and search history.</p>
          <div className="account__actions">
            <button type="button" className="button" onClick={onSignUp}>
              Create account
            </button>
            <button type="button" className="button button--ghost" onClick={onSignIn}>
              Sign in
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
