import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SearchBar from './components/SearchBar';
import CurrentWeather from './components/CurrentWeather';
import HourlyForecast from './components/HourlyForecast';
import DailyForecast from './components/DailyForecast';
import FavoritesPanel from './components/FavoritesPanel';
import HistoryPanel from './components/HistoryPanel';
import SettingsDialog from './components/SettingsDialog';
import WeatherIcon from './components/WeatherIcon';
import { api } from './api';
import { placeLabel } from './lib/format';
import { weatherTheme } from './lib/theme';
import { localStore } from './lib/storage';
import type {
  CitySuggestion,
  Favorite,
  HistoryEntry,
  Preferences,
  UnitSystem,
  WeatherDashboard,
  WeatherTarget,
} from './types';

const DEFAULT_CITY = 'London';
const HISTORY_LIMIT = 8;
const FAVORITES_LIMIT = 12;

const EMPTY_PREFERENCES: Preferences = {
  unit_system: 'metric',
  default_city: null,
  default_lat: null,
  default_lon: null,
};

function placeKey(name: string, country: string): string {
  return `${name.trim().toLowerCase()}|${(country ?? '').trim().toLowerCase()}`;
}

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function skeleton() {
  return (
    <div className="skeleton-stack" aria-hidden="true">
      <div className="panel skeleton skeleton--hero" />
      <div className="panel skeleton skeleton--strip" />
      <div className="panel skeleton skeleton--list" />
    </div>
  );
}

export default function App() {
  const [preferences, setPreferences] = useState<Preferences>(() => localStore.preferences() ?? EMPTY_PREFERENCES);
  const [data, setData] = useState<WeatherDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; code: string } | null>(null);
  const [favorites, setFavorites] = useState<Favorite[]>(() => localStore.favorites());
  const [history, setHistory] = useState<HistoryEntry[]>(() => localStore.history());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const lastTarget = useRef<WeatherTarget>({ city: DEFAULT_CITY });
  const bootstrapped = useRef(false);

  const units = preferences.unit_system;

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const recordHistory = useCallback((result: WeatherDashboard) => {
    const entry: HistoryEntry = {
      id: newId(),
      city_name: result.location.name,
      country_code: result.location.country ?? '',
      state: result.location.state ?? '',
      lat: result.location.lat,
      lon: result.location.lon,
      searched_at: new Date().toISOString(),
    };
    const key = placeKey(entry.city_name, entry.country_code);
    setHistory((prev) => {
      const next = [entry, ...prev.filter((item) => placeKey(item.city_name, item.country_code) !== key)].slice(
        0,
        HISTORY_LIMIT,
      );
      localStore.saveHistory(next);
      return next;
    });
  }, []);

  const loadWeather = useCallback(
    async (target: WeatherTarget, { quiet = false, remember = true } = {}) => {
      lastTarget.current = target;
      if (!quiet) setLoading(true);
      setError(null);
      try {
        const result =
          typeof target.lat === 'number' && typeof target.lon === 'number'
            ? await api.weatherByCoords(target.lat, target.lon)
            : await api.weatherByCity(target.city ?? DEFAULT_CITY);
        setData(result);
        if (remember) recordHistory(result);
        return result;
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Could not load weather data.';
        const code =
          typeof err === 'object' && err && 'code' in err ? String((err as { code: string }).code) : 'error';
        setError({ message, code });
        return null;
      } finally {
        setLoading(false);
      }
    },
    [recordHistory],
  );

  // Initial boot: restore saved preferences, then load the default city.
  useEffect(() => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;

    (async () => {
      const searchParams = new URLSearchParams(window.location.search);
      const urlCity = searchParams.get('city');
      const stored = localStore.preferences();
      const target: WeatherTarget = urlCity
        ? { city: urlCity }
        : typeof stored?.default_lat === 'number' && typeof stored?.default_lon === 'number'
          ? { lat: stored.default_lat, lon: stored.default_lon, label: stored.default_city ?? undefined }
          : stored?.default_city
            ? { city: stored.default_city }
            : { city: DEFAULT_CITY };

      await loadWeather(target, { remember: false });
    })();
  }, [loadWeather]);

  const selectCity = useCallback(
    async (city: CitySuggestion) => {
      await loadWeather({ city: city.name, lat: city.lat, lon: city.lon });
    },
    [loadWeather],
  );

  const submitSearchText = useCallback(
    async (query: string) => {
      await loadWeather({ city: query });
    },
    [loadWeather],
  );

  const useMyLocation = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setToast('This browser does not support location lookup. Search for a city instead.');
      return;
    }
    setToast('Requesting your location…');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        void loadWeather({ lat: position.coords.latitude, lon: position.coords.longitude });
      },
      () => setToast('Location permission was denied. Search for a city instead.'),
      { timeout: 10000, maximumAge: 60000 },
    );
  }, [loadWeather]);

  const applyUnits = useCallback((nextUnits: UnitSystem) => {
    setPreferences((prev) => {
      const next = { ...prev, unit_system: nextUnits };
      localStore.savePreferences(next);
      return next;
    });
  }, []);

  const saveSettings = useCallback((next: Preferences) => {
    setPreferences(next);
    localStore.savePreferences(next);
    setSettingsOpen(false);
    setToast('Preferences saved in this browser.');
  }, []);

  const currentFavorite = useMemo(() => {
    if (!data) return null;
    const key = placeKey(data.location.name, data.location.country);
    return favorites.find((item) => placeKey(item.city_name, item.country_code) === key) ?? null;
  }, [data, favorites]);

  const toggleFavorite = useCallback(() => {
    if (!data) return;
    const key = placeKey(data.location.name, data.location.country);
    const existing = favorites.find((item) => placeKey(item.city_name, item.country_code) === key);

    if (existing) {
      const next = favorites.filter((item) => item.id !== existing.id);
      setFavorites(next);
      localStore.saveFavorites(next);
      setToast(`${existing.city_name} removed from favourites.`);
      return;
    }

    if (favorites.length >= FAVORITES_LIMIT) {
      setToast(`You can save up to ${FAVORITES_LIMIT} cities. Remove one to add another.`);
      return;
    }

    const next = [
      ...favorites,
      {
        id: newId(),
        city_name: data.location.name,
        country_code: data.location.country ?? '',
        state: data.location.state ?? '',
        lat: data.location.lat,
        lon: data.location.lon,
        created_at: new Date().toISOString(),
      },
    ];
    setFavorites(next);
    localStore.saveFavorites(next);
    setToast(`${data.location.name} saved to favourites.`);
  }, [data, favorites]);

  const removeFavorite = useCallback((favorite: Favorite) => {
    setFavorites((prev) => {
      const next = prev.filter((item) => item.id !== favorite.id);
      localStore.saveFavorites(next);
      return next;
    });
    setToast(`${favorite.city_name} removed from favourites.`);
  }, []);

  const openFavorite = useCallback(
    (favorite: Favorite) => {
      void loadWeather({ lat: favorite.lat, lon: favorite.lon, label: favorite.city_name });
    },
    [loadWeather],
  );

  const openHistoryEntry = useCallback(
    (entry: HistoryEntry) => {
      if (typeof entry.lat === 'number' && typeof entry.lon === 'number') {
        void loadWeather({ lat: entry.lat, lon: entry.lon, label: entry.city_name });
      } else {
        void loadWeather({ city: entry.city_name });
      }
    },
    [loadWeather],
  );

  const clearHistory = useCallback(() => {
    setHistory([]);
    localStore.saveHistory([]);
    setToast('Search history cleared.');
  }, []);

  const theme = data ? weatherTheme(data.current.condition, data.current.isDay) : 'clear-day';
  const activeFavoriteKey = data ? placeKey(data.location.name, data.location.country) : null;
  const currentPlace = data
    ? { name: data.location.name, lat: data.location.lat, lon: data.location.lon }
    : null;

  return (
    <div className={`app theme-${theme}`}>
      <div className="app__backdrop" aria-hidden="true">
        <span className="orb orb--one" />
        <span className="orb orb--two" />
      </div>

      <div className="app__inner">
        <header className="topbar">
          <div className="brand">
            <span className="brand__mark" aria-hidden="true">
              <WeatherIcon condition={data?.current.condition ?? { id: 800, main: 'Clear', icon: '01d' }} size={30} />
            </span>
            <div>
              <h1 className="brand__title">Weather Dashboard</h1>
              <p className="brand__subtitle">Live conditions, hourly and 5-day outlook</p>
            </div>
          </div>

          <div className="topbar__actions">
            <div className="units" role="group" aria-label="Temperature units">
              <button
                type="button"
                className={units === 'metric' ? 'is-active' : ''}
                onClick={() => applyUnits('metric')}
                aria-pressed={units === 'metric'}
              >
                °C
              </button>
              <button
                type="button"
                className={units === 'imperial' ? 'is-active' : ''}
                onClick={() => applyUnits('imperial')}
                aria-pressed={units === 'imperial'}
              >
                °F
              </button>
            </div>
            <button type="button" className="button button--ghost" onClick={() => setSettingsOpen(true)}>
              Preferences
            </button>
          </div>
        </header>

        <div className="search-row">
          <SearchBar onSelect={selectCity} onSubmitText={submitSearchText} onUseMyLocation={useMyLocation} busy={loading} />
        </div>

        {error ? (
          <div className="banner banner--error" role="alert">
            <div>
              <strong>Could not load weather</strong>
              <p>{error.message}</p>
            </div>
            <button type="button" className="button button--ghost" onClick={() => void loadWeather(lastTarget.current)}>
              Try again
            </button>
          </div>
        ) : null}

        <div className="layout">
          <main className="layout__main">
            {loading && !data ? skeleton() : null}

            {data ? (
              <>
                <CurrentWeather
                  data={data}
                  units={units}
                  isFavorite={Boolean(currentFavorite)}
                  favoriteBusy={false}
                  onToggleFavorite={toggleFavorite}
                />
                <HourlyForecast data={data} units={units} />
                <DailyForecast data={data} units={units} />
              </>
            ) : null}

            {!data && !loading ? (
              <section className="panel panel--empty">
                <h2>No weather loaded yet</h2>
                <p>Search for a city above, or try your current location.</p>
                <button type="button" className="button button--primary" onClick={() => void loadWeather({ city: DEFAULT_CITY })}>
                  Load {DEFAULT_CITY}
                </button>
              </section>
            ) : null}
          </main>

          <aside className="layout__side">
            <FavoritesPanel
              favorites={favorites}
              activeKey={activeFavoriteKey}
              loading={false}
              onSelect={openFavorite}
              onRemove={removeFavorite}
            />
            <HistoryPanel
              history={history}
              loading={false}
              onSelect={openHistoryEntry}
              onClear={clearHistory}
            />
          </aside>
        </div>

        <footer className="footer">
          <p>
            Weather data from <strong>OpenWeatherMap</strong>, requested through this app&apos;s server so the API key is
            never exposed to the browser.
          </p>
          <p className="footer__meta">
            {data
              ? `Showing ${placeLabel({ name: data.location.name, state: data.location.state, country: data.location.country })}`
              : 'Ready'}
            {data?.cached ? ' · cached result' : ''}
            {' · favourites saved in this browser'}
          </p>
        </footer>
      </div>

      <SettingsDialog
        open={settingsOpen}
        preferences={preferences}
        currentPlace={currentPlace}
        saving={false}
        error={null}
        onClose={() => setSettingsOpen(false)}
        onSave={saveSettings}
      />

      {toast ? (
        <div className="toast" role="status">
          {toast}
        </div>
      ) : null}
    </div>
  );
}
