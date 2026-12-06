import type { Favorite } from '../types';
import { formatTemp } from '../lib/format';
import type { UnitSystem } from '../types';

interface FavoritesPanelProps {
  favorites: Favorite[];
  units: UnitSystem;
  activeKey: string | null;
  loading: boolean;
  signedIn: boolean;
  onSelect: (favorite: Favorite) => void;
  onRemove: (favorite: Favorite) => void;
  onSignIn: () => void;
}

export default function FavoritesPanel({
  favorites,
  units,
  activeKey,
  loading,
  signedIn,
  onSelect,
  onRemove,
  onSignIn,
}: FavoritesPanelProps) {
  return (
    <section className="panel panel--compact" aria-label="Favourite cities">
      <header className="panel__header">
        <h2>Favourite cities</h2>
        <span className="panel__hint">{favorites.length}/12</span>
      </header>

      {!signedIn ? (
        <div className="empty">
          <p>Sign in to save cities and sync them across devices.</p>
          <button type="button" className="button button--ghost" onClick={onSignIn}>
            Sign in
          </button>
        </div>
      ) : loading ? (
        <div className="empty">
          <p>Loading favourites…</p>
        </div>
      ) : favorites.length === 0 ? (
        <div className="empty">
          <p>No favourites yet. Search a city and press “Save”.</p>
        </div>
      ) : (
        <ul className="favorites">
          {favorites.map((favorite) => {
            const key = `${favorite.city_name.toLowerCase()}|${favorite.country_code.toLowerCase()}`;
            return (
              <li key={favorite.id} className={key === activeKey ? 'is-active' : undefined}>
                <button type="button" className="favorites__main" onClick={() => onSelect(favorite)}>
                  <span className="favorites__name">{favorite.city_name}</span>
                  <span className="favorites__meta">
                    {[favorite.state_name, favorite.country_code].filter(Boolean).join(', ')}
                    {favorite.last_temp_c !== null ? ` · ${formatTemp(favorite.last_temp_c, units)}` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  className="favorites__remove"
                  onClick={() => onRemove(favorite)}
                  aria-label={`Remove ${favorite.city_name} from favourites`}
                  title="Remove"
                >
                  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
                  </svg>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
