import type {
  AuthResponse,
  CitySuggestion,
  Favorite,
  HistoryEntry,
  MeResponse,
  Preferences,
  User,
  WeatherDashboard,
  UnitSystem,
} from './types';

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      credentials: 'include',
      headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
      ...init,
    });
  } catch {
    throw new ApiError('Network error: could not reach the weather service.', 'network_error', 0);
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const error = (payload as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(
      error?.message ?? `Request failed with status ${response.status}.`,
      error?.code ?? 'http_error',
      response.status,
    );
  }

  return payload as T;
}

const coordsQuery = (lat: number, lon: number) => `lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`;

export const api = {
  me: () => request<MeResponse>('/api/auth/me'),

  signup: (email: string, password: string, displayName: string) =>
    request<AuthResponse>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, displayName }),
    }),

  login: (email: string, password: string) =>
    request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  logout: () => request<{ authenticated: boolean }>('/api/auth/logout', { method: 'POST' }),

  confirmEmail: (payload: { accessToken?: string; refreshToken?: string; tokenHash?: string }) =>
    request<{ confirmed: boolean; user: User | null }>('/api/auth/confirm', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  forgotPassword: (email: string) =>
    request<{ sent: boolean; delivered?: boolean; message: string; redirectTo?: string | null }>(
      '/api/auth/forgot-password',
      { method: 'POST', body: JSON.stringify({ email }) },
    ),

  resetPassword: (payload: {
    password: string;
    accessToken?: string;
    refreshToken?: string;
    tokenHash?: string;
  }) =>
    request<{ updated: boolean; user: User | null }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  searchCities: (query: string) =>
    request<{ results: CitySuggestion[] }>(`/api/geo/search?q=${encodeURIComponent(query)}`),

  weatherByCity: (city: string) => request<WeatherDashboard>(`/api/weather?city=${encodeURIComponent(city)}`),

  weatherByCoords: (lat: number, lon: number) => request<WeatherDashboard>(`/api/weather?${coordsQuery(lat, lon)}`),

  favorites: () => request<{ favorites: Favorite[] }>('/api/me/favorites'),

  addFavorite: (city: { name: string; country?: string; state?: string; lat: number; lon: number }) =>
    request<{ favorite: Favorite }>('/api/me/favorites', {
      method: 'POST',
      body: JSON.stringify(city),
    }),

  removeFavorite: (id: string) =>
    request<{ removed: boolean }>(`/api/me/favorites/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  preferences: () => request<{ preferences: Preferences }>('/api/me/preferences'),

  savePreferences: (payload: {
    unitSystem: UnitSystem;
    defaultCity: string | null;
    defaultLat: number | null;
    defaultLon: number | null;
  }) =>
    request<{ preferences: Preferences }>('/api/me/preferences', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  history: (limit = 8) => request<{ history: HistoryEntry[] }>(`/api/me/history?limit=${limit}`),

  clearHistory: () => request<{ cleared: boolean }>('/api/me/history', { method: 'DELETE' }),
};
