import type { Condition } from '../types';

export type ConditionGroup = 'thunder' | 'drizzle' | 'rain' | 'snow' | 'mist' | 'clear' | 'clouds';

export type WeatherTheme =
  | 'clear-day'
  | 'clear-night'
  | 'cloudy-day'
  | 'cloudy-night'
  | 'rain'
  | 'thunder'
  | 'snow'
  | 'mist';

export function conditionGroup(condition: Pick<Condition, 'id' | 'main'> | null | undefined): ConditionGroup {
  if (!condition) return 'clear';
  const id = condition.id;
  const main = (condition.main ?? '').toLowerCase();
  if (id >= 200 && id < 300) return 'thunder';
  if (id >= 300 && id < 400) return 'drizzle';
  if (id >= 500 && id < 600) return 'rain';
  if (id >= 600 && id < 700) return 'snow';
  if (id >= 700 && id < 800) return 'mist';
  if (id === 800) return 'clear';
  if (id > 800) return 'clouds';
  if (main.includes('thunder')) return 'thunder';
  if (main.includes('drizzle')) return 'drizzle';
  if (main.includes('rain')) return 'rain';
  if (main.includes('snow')) return 'snow';
  if (main.includes('mist') || main.includes('haze') || main.includes('fog')) return 'mist';
  if (main.includes('cloud')) return 'clouds';
  return 'clear';
}

export function weatherTheme(
  condition: Pick<Condition, 'id' | 'main'> | null | undefined,
  isDay: boolean,
): WeatherTheme {
  const group = conditionGroup(condition);
  switch (group) {
    case 'thunder':
      return 'thunder';
    case 'rain':
    case 'drizzle':
      return 'rain';
    case 'snow':
      return 'snow';
    case 'mist':
      return 'mist';
    case 'clouds':
      return isDay ? 'cloudy-day' : 'cloudy-night';
    case 'clear':
    default:
      return isDay ? 'clear-day' : 'clear-night';
  }
}

export function conditionSummary(condition: Pick<Condition, 'description' | 'main'> | null | undefined): string {
  if (!condition) return '—';
  const description = condition.description || condition.main || '';
  return description.charAt(0).toUpperCase() + description.slice(1);
}
