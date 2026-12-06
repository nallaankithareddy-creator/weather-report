import type { Preferences } from '../types';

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
 * Dashboard preferences live in this browser only. There is no account system,
 * so nothing leaves the device.
 */
export const localStore = {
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
