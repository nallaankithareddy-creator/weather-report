import { useCallback, useEffect, useRef, useState } from 'react';
import SearchBar from './components/SearchBar';
import CurrentWeather from './components/CurrentWeather';
import HourlyForecast from './components/HourlyForecast';
import DailyForecast from './components/DailyForecast';
import InsightPanels from './components/InsightPanels';
import SettingsDialog from './components/SettingsDialog';
import WeatherIcon from './components/WeatherIcon';
import { api } from './api';
import { placeLabel } from './lib/format';
import { weatherTheme } from './lib/theme';
import { localStore } from './lib/storage';
import type { CitySuggestion, Preferences, UnitSystem, WeatherDashboard, WeatherTarget } from './types';

const DEFAULT_CITY = 'London';

const EMPTY_PREFERENCES: Preferences = {
  unit_system: 'metric',
  default_city: null,
  default_lat: null,
  default_lon: null,
};

function skeleton() {
  return (
    <div className="skeleton-stack" aria-hidden="true">
      <div className="panel skeleton skeleton--hero" />
      <div className="panel skeleton skeleton--strip" />
      <div className="panel skeleton skeleton--list" />
    </div>
  );
}

function sideSkeleton() {
  return (
    <div className="skeleton-stack skeleton-stack--side" aria-hidden="true">
      <div className="panel skeleton skeleton--card" />
      <div className="panel skeleton skeleton--card" />
      <div className="panel skeleton skeleton--card" />
    </div>
  );
}

export default function App() {
  const [preferences, setPreferences] = useState<Preferences>(() => localStore.preferences() ?? EMPTY_PREFERENCES);
  const [data, setData] = useState<WeatherDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; code: string } | null>(null);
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

  // Initial boot: restore saved preferences, then load the default city.
  useEffect(() => {
    if (bootstrapped.current) return;
    bootstrapped.current = true;

    void (async () => {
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

      await loadWeather(target);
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

  const theme = data ? weatherTheme(data.current.condition, data.current.isDay) : 'clear-day';
  const currentPlace = data ? { name: data.location.name, lat: data.location.lat, lon: data.location.lon } : null;

  return (
    <div className={`app theme-${theme}`}>
      <div className="app__backdrop" aria-hidden="true">
        <span className="orb orb--one" />
        <span className="orb orb--two" />
        <span className="orb orb--three" />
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
          <SearchBar
            onSelect={selectCity}
            onSubmitText={submitSearchText}
            onUseMyLocation={useMyLocation}
            busy={loading}
          />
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
                <CurrentWeather data={data} units={units} />
                <HourlyForecast data={data} units={units} />
                <DailyForecast data={data} units={units} />
              </>
            ) : null}

            {!data && !loading ? (
              <section className="panel panel--empty">
                <h2>No weather loaded yet</h2>
                <p>Search for a city above, or try your current location.</p>
                <button
                  type="button"
                  className="button button--primary"
                  onClick={() => void loadWeather({ city: DEFAULT_CITY })}
                >
                  Load {DEFAULT_CITY}
                </button>
              </section>
            ) : null}
          </main>

          <aside className="layout__side" aria-label="Weather insights">
            {data ? <InsightPanels data={data} units={units} /> : null}
            {!data && loading ? sideSkeleton() : null}
          </aside>
        </div>

        <footer className="footer">
          <p>
            Weather data from <strong>OpenWeatherMap</strong>, requested through this app&apos;s server so the API key is
            never exposed to the browser.
          </p>
          <p className="footer__meta">
            {data
              ? `Showing ${placeLabel({
                  name: data.location.name,
                  state: data.location.state,
                  country: data.location.country,
                })}`
              : 'Ready'}
            {data?.cached ? ' · cached result' : ''}
            {' · preferences saved in this browser'}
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
