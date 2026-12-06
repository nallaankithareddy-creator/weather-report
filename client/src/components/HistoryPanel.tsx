import type { HistoryEntry } from '../types';
import { formatTimestamp } from '../lib/format';

interface HistoryPanelProps {
  history: HistoryEntry[];
  loading: boolean;
  onSelect: (entry: HistoryEntry) => void;
  onClear: () => void;
}

export default function HistoryPanel({ history, loading, onSelect, onClear }: HistoryPanelProps) {
  return (
    <section className="panel panel--compact" aria-label="Search history">
      <header className="panel__header">
        <h2>Search history</h2>
        {history.length > 0 ? (
          <button type="button" className="link-button" onClick={onClear}>
            Clear
          </button>
        ) : null}
      </header>

      {loading ? (
        <div className="empty">
          <p>Loading history…</p>
        </div>
      ) : history.length === 0 ? (
        <div className="empty">
          <p>Cities you look up will appear here, newest first.</p>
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
