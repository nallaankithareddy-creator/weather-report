import type { UnitSystem } from '../types';

export function toDisplayTemp(celsius: number | null | undefined, units: UnitSystem): number | null {
  if (typeof celsius !== 'number' || !Number.isFinite(celsius)) return null;
  return units === 'imperial' ? (celsius * 9) / 5 + 32 : celsius;
}

export function formatTemp(celsius: number | null | undefined, units: UnitSystem, withUnit = false): string {
  const value = toDisplayTemp(celsius, units);
  if (value === null) return '--';
  const suffix = withUnit ? (units === 'imperial' ? 'F' : 'C') : '';
  return `${Math.round(value)}°${suffix}`;
}

export function formatWind(metersPerSecond: number | null | undefined, units: UnitSystem): string {
  if (typeof metersPerSecond !== 'number' || !Number.isFinite(metersPerSecond)) return '--';
  return units === 'imperial'
    ? `${Math.round(metersPerSecond * 2.23694)} mph`
    : `${Math.round(metersPerSecond * 3.6)} km/h`;
}

export function formatVisibility(meters: number | null | undefined, units: UnitSystem): string {
  if (typeof meters !== 'number' || !Number.isFinite(meters)) return '--';
  if (units === 'imperial') {
    const miles = meters / 1609.344;
    return `${miles >= 10 ? Math.round(miles) : miles.toFixed(1)} mi`;
  }
  const km = meters / 1000;
  return `${km >= 10 ? Math.round(km) : km.toFixed(1)} km`;
}

export function formatPressure(hPa: number | null | undefined): string {
  if (typeof hPa !== 'number' || !Number.isFinite(hPa)) return '--';
  return `${Math.round(hPa)} hPa`;
}

const COMPASS = [
  'N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
  'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW',
];

export function windDirection(degrees: number | null | undefined): string {
  if (typeof degrees !== 'number' || !Number.isFinite(degrees)) return '';
  const index = Math.round(((degrees % 360) / 22.5)) % 16;
  return COMPASS[index] ?? 'N';
}

export function formatLocalTime(timestamp: number | null, timezoneOffset: number, units: UnitSystem): string {
  if (typeof timestamp !== 'number' || !Number.isFinite(timestamp)) return '--';
  const date = new Date((timestamp + timezoneOffset) * 1000);
  const minutes = date.getUTCMinutes().toString().padStart(2, '0');
  const hours = date.getUTCHours();
  if (units === 'imperial') {
    const suffix = hours >= 12 ? 'PM' : 'AM';
    const hour12 = hours % 12 === 0 ? 12 : hours % 12;
    return `${hour12}:${minutes} ${suffix}`;
  }
  return `${hours.toString().padStart(2, '0')}:${minutes}`;
}

export function formatHourLabel(timestamp: number, timezoneOffset: number, units: UnitSystem): string {
  return formatLocalTime(timestamp, timezoneOffset, units);
}

export function dayLabel(dateString: string, index: number): string {
  if (index === 0) return 'Today';
  if (index === 1) return 'Tomorrow';
  const date = new Date(`${dateString}T12:00:00Z`);
  return new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(date);
}

export function shortDate(dateString: string): string {
  const date = new Date(`${dateString}T12:00:00Z`);
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(date);
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function placeLabel(parts: { name: string; state?: string; country?: string }): string {
  return [parts.name, parts.state, parts.country].filter(Boolean).join(', ');
}

export function titleCase(value: string): string {
  if (!value) return '';
  return value.charAt(0).toUpperCase() + value.slice(1);
}
