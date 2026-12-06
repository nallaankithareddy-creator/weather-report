import type { Favorite, HistoryEntry, Preferences } from '../types';

const FAVORITES_KEY = 'weather-dashboard:favorites';
const HISTORY_KEY = 'weather-dashboard:history';
const PREFERENCES_KEY = 'weather-dashboard:preferences';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as unknown;
    return (parsed ?? fallback) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage can be blocked or full: the session keeps working without persistence */
  }
}

/**
 * Saved cities, recent searches and preferences live in this browser only.
 * There is no account system, so nothing leaves the device.
 */
export const localStore = {
  favorites: (): Favorite[] => {
    const list = readJson<Favorite[]>(FAVORITES_KEY, []);
    return Array.isArray(list) ? list.filter((item) => item && typeof item.city_name === 'string') : [];
  },
  saveFavorites: (list: Favorite[]): void => writeJson(FAVORITES_KEY, list),

  history: (): HistoryEntry[] => {
    const list = readJson<HistoryEntry[]>(HISTORY_KEY, []);
    return Array.isArray(list) ? list.filter((item) => item && typeof item.city_name === 'string') : [];
  },
  saveHistory: (list: HistoryEntry[]): void => writeJson(HISTORY_KEY, list),

  preferences: (): Preferences | null => {
    const stored = readJson<Preferences | null>(PREFERENCES_KEY, null);
    if (!stored || typeof stored !== 'object') return null;
    return {
      unit_system: stored.unit_system === 'imperial' ? 'imperial' : 'metric',
      default_city: typeof stored.default_city === 'string' ? stored.default_city : null,
      default_lat: typeof stored.default_lat === 'number' ? stored.default_lat : null,
      default_lon: typeof stored.default_lon === 'number' ? stored.default_lon : null,
    };
  },
  savePreferences: (preferences: Preferences): void => writeJson(PREFERENCES_KEY, preferences),
};
