export type UnitSystem = 'metric' | 'imperial';

export interface Condition {
  id: number;
  main: string;
  description: string;
  icon: string;
}

export interface CurrentWeather {
  dt: number;
  temp: number;
  feelsLike: number;
  tempMin: number;
  tempMax: number;
  humidity: number;
  pressure: number;
  visibility: number;
  windSpeed: number;
  windDeg: number;
  windGust: number | null;
  clouds: number;
  condition: Condition;
  sunrise: number | null;
  sunset: number | null;
  isDay: boolean;
  timezone: number;
}

export interface HourlyItem {
  dt: number;
  temp: number;
  feelsLike: number;
  humidity: number;
  windSpeed: number;
  pop: number | null;
  condition: Condition;
  isNow: boolean;
}

export interface DailyItem {
  date: string;
  dt: number;
  min: number;
  max: number;
  pop: number;
  humidity: number | null;
  windSpeed: number | null;
  condition: Condition;
  sunrise: number | null;
  sunset: number | null;
}

export interface WeatherLocation {
  name: string;
  country: string;
  state: string;
  lat: number;
  lon: number;
  timezone: number;
}

export interface AirQualityPollutants {
  pm2_5: number | null;
  pm10: number | null;
  o3: number | null;
  no2: number | null;
  so2: number | null;
  co: number | null;
}

/** Live air quality from OpenWeatherMap /data/2.5/air_pollution. */
export interface AirQuality {
  /** Provider index, 1 (good) to 5 (very poor). */
  aqi: number;
  category: string;
  advice: string;
  measuredAt: number | null;
  pollutants: AirQualityPollutants;
}

/** An official alert from OpenWeatherMap One Call 3.0. */
export interface WeatherAlert {
  event: string;
  sender: string;
  start: number | null;
  end: number | null;
  description: string;
}

export interface WeatherDashboard {
  source: string;
  units: 'metric';
  location: WeatherLocation;
  current: CurrentWeather;
  hourly: HourlyItem[];
  daily: DailyItem[];
  /** Null when the air pollution feed is unavailable for this location. */
  airQuality?: AirQuality | null;
  /** Null when the extended feed that carries UV does not respond. */
  uvIndex?: number | null;
  /** Null = alerts feed unavailable; empty array = no active alerts. */
  alerts?: WeatherAlert[] | null;
  fetchedAt: string;
  cached?: boolean;
}

export interface CitySuggestion {
  name: string;
  country: string;
  state: string;
  lat: number;
  lon: number;
}

export interface User {
  id: string;
  email: string | null;
  displayName: string | null;
}

export interface Preferences {
  unit_system: UnitSystem;
  default_city: string | null;
  default_lat: number | null;
  default_lon: number | null;
}

export interface MeResponse {
  user: User | null;
  preferences: Preferences | null;
  authConfigured: boolean;
  databaseReady: boolean;
}

export interface AuthResponse {
  authenticated: boolean;
  requiresEmailConfirmation?: boolean;
  message?: string;
  user?: User;
}

export interface WeatherTarget {
  city?: string;
  lat?: number;
  lon?: number;
  label?: string;
}
