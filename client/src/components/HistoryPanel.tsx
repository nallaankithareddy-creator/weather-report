import type { HistoryEntry } from '../types';
import { formatTimestamp } from '../lib/format';

interface HistoryPanelProps {
  history: HistoryEntry[];
  loading: boolean;
  signedIn: boolean;
  onSelect: (entry: HistoryEntry) => void;
  onClear: () => void;
  onSignIn: () => void;
}

export default function HistoryPanel({ history, loading, signedIn, onSelect, onClear, onSignIn }: HistoryPanelProps) {
  return (
    <section className="panel panel--compact" aria-label="Search history">
      <header className="panel__header">
        <h2>Search history</h2>
        {signedIn && history.length > 0 ? (
          <button type="button" className="link-button" onClick={onClear}>
            Clear
          </button>
        ) : null}
      </header>

      {!signedIn ? (
        <div className="empty">
          <p>Sign in to keep a history of the places you check.</p>
          <button type="button" className="button button--ghost" onClick={onSignIn}>
            Sign in
          </button>
        </div>
      ) : loading ? (
        <div className="empty">
          <p>Loading history…</p>
        </div>
      ) : history.length === 0 ? (
        <div className="empty">
          <p>Searches you run while signed in will appear here.</p>
        </div>
      ) : (
        <ul className="history">
          {history.map((entry) => (
            <li key={entry.id}>
              <button type="button" className="history__item" onClick={() => onSelect(entry)}>
                <span className="history__name">{entry.city_name}</span>
                <span className="history__meta">
                  {[entry.country_code, formatTimestamp(entry.searched_at)].filter(Boolean).join(' · ')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
