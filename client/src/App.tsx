import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SearchBar from './components/SearchBar';
import CurrentWeather from './components/CurrentWeather';
import HourlyForecast from './components/HourlyForecast';
import DailyForecast from './components/DailyForecast';
import FavoritesPanel from './components/FavoritesPanel';
import HistoryPanel from './components/HistoryPanel';
import AccountCard from './components/AccountCard';
import AuthDialog from './components/AuthDialog';
import SettingsDialog from './components/SettingsDialog';
import WeatherIcon from './components/WeatherIcon';
import { api } from './api';
import { placeLabel } from './lib/format';
import { weatherTheme } from './lib/theme';
import type {
  CitySuggestion,
  Favorite,
  HistoryEntry,
  MeResponse,
  Preferences,
  UnitSystem,
  User,
  WeatherDashboard,
  WeatherTarget,
} from './types';

const DEFAULT_CITY = 'London';
const UNITS_KEY = 'weather-dashboard:units';

function readStoredUnits(): UnitSystem {
  try {
    return localStorage.getItem(UNITS_KEY) === 'imperial' ? 'imperial' : 'metric';
  } catch {
    return 'metric';
  }
}

function placeKey(name: string, country: string): string {
  return `${name.trim().toLowerCase()}|${(country ?? '').trim().toLowerCase()}`;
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
  const [preferences, setPreferences] = useState<Preferences>(() => ({
    unit_system: readStoredUnits(),
    default_city: null,
    default_lat: null,
    default_lon: null,
  }));
  const [data, setData] = useState<WeatherDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; code: string } | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [authConfigured, setAuthConfigured] = useState(true);
  const [databaseReady, setDatabaseReady] = useState(true);
  const [favorites, setFavorites] = useState<Favorite[]>([]);
  const [favoritesLoading, setFavoritesLoading] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const lastTarget = useRef<WeatherTarget>({ city: DEFAULT_CITY });
  const bootstrapped = useRef(false);

  const units = preferences.unit_system;

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const loadWeather = useCallback(async (target: WeatherTarget, { quiet = false } = {}) => {
    lastTarget.current = target;
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const result =
        typeof target.lat === 'number' && typeof target.lon === 'number'
          ? await api.weatherByCoords(target.lat, target.lon)
          : await api.weatherByCity(target.city ?? DEFAULT_CITY);
      setData(result);
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not load weather data.';
      const code = typeof err === 'object' && err && 'code' in err ? String((err as { code: string }).code) : 'error';
      setError({ message, code });
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshFavorites = useCallback(async () => {
    setFavoritesLoading(true);
    try {
      const { favorites: list } = await api.favorites();
      setFavorites(list);
    } catch (err) {
      if (err instanceof Error && 'code' in err && (err as { code: string }).code === 'database_not_initialized') {
        setDatabaseReady(false);
      }
    } finally {
      setFavoritesLoading(false);
    }
  }, []);

  const refreshHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const { history: list } = await api.history(8);
      setHistory(list);
    } catch {
      /* history is non-critical */
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  // Initial boot: restore session, preferences, then load the default city.
  useEffect(() => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;

    (async () => {
      const searchParams = new URLSearchParams(window.location.search);
      const urlCity = searchParams.get('city');
      // The reset page sends people here with ?forgot=1 when their link expired.
      if (searchParams.get('forgot') === '1') {
        setAuthMode('forgot');
        setAuthOpen(true);
      }
      let me: MeResponse | null = null;
      try {
        me = await api.me();
      } catch {
        me = null;
      }

      if (me) {
        setAuthConfigured(me.authConfigured);
        setDatabaseReady(me.databaseReady);
        setUser(me.user);
        if (me.preferences) {
          setPreferences((prev) => ({
            ...prev,
            ...me.preferences,
            unit_system: me.preferences?.unit_system ?? prev.unit_system,
          }));
        }
        if (me.user) {
          void refreshFavorites();
          void refreshHistory();
        }
      }

      const serverPrefs = me?.preferences ?? null;
      const target: WeatherTarget = urlCity
        ? { city: urlCity }
        : typeof serverPrefs?.default_lat === 'number' && typeof serverPrefs?.default_lon === 'number'
          ? { lat: serverPrefs.default_lat, lon: serverPrefs.default_lon, label: serverPrefs.default_city ?? undefined }
          : serverPrefs?.default_city
            ? { city: serverPrefs.default_city }
            : { city: DEFAULT_CITY };

      await loadWeather(target);
    })();
  }, [loadWeather, refreshFavorites, refreshHistory]);

  const selectCity = useCallback(
    async (city: CitySuggestion) => {
      await loadWeather({ city: city.name, lat: city.lat, lon: city.lon });
      if (user) void refreshHistory();
    },
    [loadWeather, refreshHistory, user],
  );

  const submitSearchText = useCallback(
    async (query: string) => {
      await loadWeather({ city: query });
      if (user) void refreshHistory();
    },
    [loadWeather, refreshHistory, user],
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
        if (user) void refreshHistory();
      },
      () => setToast('Location permission was denied. Search for a city instead.'),
      { timeout: 10000, maximumAge: 60000 },
    );
  }, [loadWeather, refreshHistory, user]);

  const changeUnits = useCallback(
    async (nextUnits: UnitSystem) => {
      setPreferences((prev) => ({ ...prev, unit_system: nextUnits }));
      try {
        localStorage.setItem(UNITS_KEY, nextUnits);
      } catch {
        /* storage may be blocked: units still apply for this session */
      }
      if (!user) return;
      try {
        const { preferences: saved } = await api.savePreferences({
          unitSystem: nextUnits,
          defaultCity: preferences.default_city,
          defaultLat: preferences.default_lat,
          defaultLon: preferences.default_lon,
        });
        setPreferences((prev) => ({ ...prev, ...saved }));
      } catch {
        setToast('Units applied here, but could not be synced to your account.');
      }
    },
    [preferences, user],
  );

  const saveSettings = useCallback(
    async (next: Preferences) => {
      setSavingSettings(true);
      setSettingsError(null);
      setPreferences(next);
      try {
        localStorage.setItem(UNITS_KEY, next.unit_system);
      } catch {
        /* ignore */
      }
      if (user) {
        try {
          const { preferences: saved } = await api.savePreferences({
            unitSystem: next.unit_system,
            defaultCity: next.default_city,
            defaultLat: next.default_lat,
            defaultLon: next.default_lon,
          });
          setPreferences({ ...next, ...saved });
        } catch (err) {
          setSettingsError(err instanceof Error ? err.message : 'Could not save your preferences.');
          setSavingSettings(false);
          return;
        }
      }
      setSavingSettings(false);
      setSettingsOpen(false);
      setToast('Preferences saved.');
    },
    [user],
  );

  const currentFavorite = useMemo(() => {
    if (!data) return null;
    const key = placeKey(data.location.name, data.location.country);
    return favorites.find((item) => placeKey(item.city_name, item.country_code) === key) ?? null;
  }, [data, favorites]);

  const toggleFavorite = useCallback(async () => {
    if (!data) return;
    if (!user) {
      setAuthMode('login');
      setAuthOpen(true);
      setToast('Sign in to save favourite cities.');
      return;
    }
    setFavoriteBusy(true);
    try {
      if (currentFavorite) {
        await api.removeFavorite(currentFavorite.id);
        setFavorites((prev) => prev.filter((item) => item.id !== currentFavorite.id));
        setToast(`${currentFavorite.city_name} removed from favourites.`);
      } else {
        const { favorite } = await api.addFavorite({
          name: data.location.name,
          country: data.location.country,
          state: data.location.state,
          lat: data.location.lat,
          lon: data.location.lon,
        });
        if (favorite) {
          setFavorites((prev) => (prev.some((item) => item.id === favorite.id) ? prev : [...prev, favorite]));
        }
        setToast(`${data.location.name} saved to favourites.`);
      }
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Could not update favourites.');
    } finally {
      setFavoriteBusy(false);
    }
  }, [currentFavorite, data, user]);

  const removeFavorite = useCallback(async (favorite: Favorite) => {
    try {
      await api.removeFavorite(favorite.id);
      setFavorites((prev) => prev.filter((item) => item.id !== favorite.id));
      setToast(`${favorite.city_name} removed from favourites.`);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Could not remove that favourite.');
    }
  }, []);

  const openFavorite = useCallback(
    (favorite: Favorite) => {
      void loadWeather({ lat: favorite.lat, lon: favorite.lon, label: favorite.city_name });
      if (user) void refreshHistory();
    },
    [loadWeather, refreshHistory, user],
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

  const clearHistory = useCallback(async () => {
    try {
      await api.clearHistory();
      setHistory([]);
      setToast('Search history cleared.');
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Could not clear history.');
    }
  }, []);

  const handleAuthenticated = useCallback(
    async (nextUser: User) => {
      setUser(nextUser);
      setAuthOpen(false);
      setToast(`Signed in as ${nextUser.displayName ?? nextUser.email}.`);
      await Promise.all([refreshFavorites(), refreshHistory()]);
      try {
        const { preferences: saved } = await api.preferences();
        if (saved) {
          setPreferences((prev) => ({ ...prev, ...saved }));
          if (saved.unit_system) {
            try {
              localStorage.setItem(UNITS_KEY, saved.unit_system);
            } catch {
              /* ignore */
            }
          }
        }
      } catch {
        /* preferences are optional */
      }
      if (lastTarget.current) void loadWeather(lastTarget.current, { quiet: true });
    },
    [loadWeather, refreshFavorites, refreshHistory],
  );

  const signOut = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      /* clear the UI regardless */
    }
    setUser(null);
    setFavorites([]);
    setHistory([]);
    setToast('Signed out. Your saved cities stay in your account.');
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
                onClick={() => void changeUnits('metric')}
                aria-pressed={units === 'metric'}
              >
                °C
              </button>
              <button
                type="button"
                className={units === 'imperial' ? 'is-active' : ''}
                onClick={() => void changeUnits('imperial')}
                aria-pressed={units === 'imperial'}
              >
                °F
              </button>
            </div>
            <button type="button" className="button button--ghost" onClick={() => setSettingsOpen(true)}>
              Preferences
            </button>
            {user ? (
              <button type="button" className="button button--ghost" onClick={() => void signOut()}>
                Sign out
              </button>
            ) : (
              <button
                type="button"
                className="button button--primary"
                onClick={() => {
                  setAuthMode('login');
                  setAuthOpen(true);
                }}
              >
                Sign in
              </button>
            )}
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
                  favoriteBusy={favoriteBusy}
                  onToggleFavorite={() => void toggleFavorite()}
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
            <AccountCard
              user={user}
              authConfigured={authConfigured}
              databaseReady={databaseReady}
              onSignIn={() => {
                setAuthMode('login');
                setAuthOpen(true);
              }}
              onSignUp={() => {
                setAuthMode('signup');
                setAuthOpen(true);
              }}
              onSignOut={() => void signOut()}
              onOpenSettings={() => setSettingsOpen(true)}
            />
            <FavoritesPanel
              favorites={favorites}
              activeKey={activeFavoriteKey}
              loading={favoritesLoading}
              signedIn={Boolean(user)}
              onSelect={openFavorite}
              onRemove={(favorite) => void removeFavorite(favorite)}
              onSignIn={() => {
                setAuthMode('login');
                setAuthOpen(true);
              }}
            />
            <HistoryPanel
              history={history}
              loading={historyLoading}
              signedIn={Boolean(user)}
              onSelect={openHistoryEntry}
              onClear={() => void clearHistory()}
              onSignIn={() => {
                setAuthMode('login');
                setAuthOpen(true);
              }}
            />
          </aside>
        </div>

        <footer className="footer">
          <p>
            Weather data from <strong>OpenWeatherMap</strong>, requested through this app&apos;s server so the API key is
            never exposed to the browser.
          </p>
          <p className="footer__meta">
            {data ? `Showing ${placeLabel({ name: data.location.name, state: data.location.state, country: data.location.country })}` : 'Ready'}
            {data?.cached ? ' · cached result' : ''}
          </p>
        </footer>
      </div>

      <AuthDialog
        open={authOpen}
        initialMode={authMode}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={(nextUser) => void handleAuthenticated(nextUser)}
      />

      <SettingsDialog
        open={settingsOpen}
        signedIn={Boolean(user)}
        preferences={preferences}
        currentPlace={currentPlace}
        saving={savingSettings}
        error={settingsError}
        onClose={() => {
          setSettingsOpen(false);
          setSettingsError(null);
        }}
        onSave={(next) => void saveSettings(next)}
      />

      {toast ? (
        <div className="toast" role="status">
          {toast}
        </div>
      ) : null}
    </div>
  );
}
