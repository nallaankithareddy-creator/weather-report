import type { UnitSystem, WeatherDashboard } from '../types';
import { conditionSummary, weatherTheme } from '../lib/theme';
import {
  daylightDuration,
  dewPointCelsius,
  formatLocalTime,
  formatPressure,
  formatTemp,
  formatVisibility,
  formatWind,
  windDirection,
} from '../lib/format';
import WeatherIcon from './WeatherIcon';

interface CurrentWeatherProps {
  data: WeatherDashboard;
  units: UnitSystem;
  isFavorite: boolean;
  favoriteBusy: boolean;
  onToggleFavorite: () => void;
}

function Metric({ label, value, detail, icon }: { label: string; value: string; detail?: string; icon: JSX.Element }) {
  return (
    <div className="metric">
      <span className="metric__icon" aria-hidden="true">
        {icon}
      </span>
      <div>
        <p className="metric__label">{label}</p>
        <p className="metric__value">{value}</p>
        {detail ? <p className="metric__detail">{detail}</p> : null}
      </div>
    </div>
  );
}

const icons = {
  humidity: (
    <svg viewBox="0 0 24 24" width="20" height="20">
      <path d="M12 3.5c3.2 4 5.5 6.8 5.5 9.6A5.5 5.5 0 0 1 12 18.6a5.5 5.5 0 0 1-5.5-5.5C6.5 10.3 8.8 7.5 12 3.5z" fill="currentColor" opacity="0.85" />
    </svg>
  ),
  wind: (
    <svg viewBox="0 0 24 24" width="20" height="20">
      <path d="M3 8h9a3 3 0 1 0-3-3M3 12h13a3 3 0 1 1-3 3M3 16h7a2.5 2.5 0 1 1-2.5 2.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  ),
  pressure: (
    <svg viewBox="0 0 24 24" width="20" height="20">
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 12l4-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
    </svg>
  ),
  visibility: (
    <svg viewBox="0 0 24 24" width="20" height="20">
      <path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="12" cy="12" r="2.6" fill="currentColor" />
    </svg>
  ),
  clouds: (
    <svg viewBox="0 0 24 24" width="20" height="20">
      <path d="M7 18a4 4 0 0 1 .4-8 5.5 5.5 0 0 1 10.3 1.6A3.2 3.2 0 0 1 17 18z" fill="currentColor" opacity="0.85" />
    </svg>
  ),
  sunrise: (
    <svg viewBox="0 0 24 24" width="20" height="20">
      <path d="M4 17h16M8 17a4 4 0 0 1 8 0M12 3v3M5.5 7.5l2 2M18.5 7.5l-2 2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  ),
  sunset: (
    <svg viewBox="0 0 24 24" width="20" height="20">
      <path d="M4 17h16M8 17a4 4 0 0 1 8 0M12 3v3M12 6l-2.5 2.5M12 6l2.5 2.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  ),
  dew: (
    <svg viewBox="0 0 24 24" width="20" height="20">
      <path d="M10 4.5c2.4 3 4 5 4 7a4 4 0 0 1-8 0c0-2 1.6-4 4-7z" fill="currentColor" opacity="0.85" />
      <path d="M18 12.5c1.1 1.4 1.8 2.3 1.8 3.2a1.8 1.8 0 0 1-3.6 0c0-.9.7-1.8 1.8-3.2z" fill="currentColor" opacity="0.55" />
    </svg>
  ),
  rain: (
    <svg viewBox="0 0 24 24" width="20" height="20">
      <path d="M7 14a4 4 0 0 1 .4-8 5.5 5.5 0 0 1 10.3 1.6A3.2 3.2 0 0 1 17 14z" fill="currentColor" opacity="0.85" />
      <path d="M8.5 17l-1 2.5M12.5 17l-1 2.5M16.5 17l-1 2.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" />
    </svg>
  ),
  daylight: (
    <svg viewBox="0 0 24 24" width="20" height="20">
      <path d="M3 18h18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      <path d="M6.5 18a5.5 5.5 0 0 1 11 0" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 4.5v2M5.8 7.8l1.4 1.4M18.2 7.8l-1.4 1.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" />
    </svg>
  ),
};

export default function CurrentWeather({ data, units, isFavorite, favoriteBusy, onToggleFavorite }: CurrentWeatherProps) {
  const { location, current } = data;
  const { isDay } = current;
  const theme = weatherTheme(current.condition, isDay);
  const updated = new Date(data.fetchedAt);

  const dewPoint = dewPointCelsius(current.temp, current.humidity);
  const daylight = daylightDuration(current.sunrise, current.sunset);
  const rainChance = (() => {
    const today = data.daily[0] as { pop?: number } | undefined;
    const value = today?.pop;
    if (typeof value === 'number' && Number.isFinite(value)) return Math.round(value);
    const hourly = data.hourly
      .map((item) => (item as { pop?: number }).pop)
      .filter((pop): pop is number => typeof pop === 'number' && Number.isFinite(pop));
    return hourly.length ? Math.round(Math.max(...hourly)) : null;
  })();
  const comfort = dewPoint === null ? 'Dew point' : dewPoint < 10 ? 'Dry air' : dewPoint < 16 ? 'Comfortable' : dewPoint < 20 ? 'Humid' : 'Muggy';

  return (
    <section className={`panel current panel--${theme}`} aria-label="Current weather">
      <div className="current__top">
        <div className="current__place">
          <p className="current__eyebrow">Current weather</p>
          <h1 className="current__city">{location.name}</h1>
          <p className="current__region">
            {[location.state, location.country].filter(Boolean).join(', ') || '—'} · Local time{' '}
            {formatLocalTime(current.dt, location.timezone, units)}
          </p>
        </div>
        <button
          type="button"
          className={`favorite-toggle${isFavorite ? ' is-active' : ''}`}
          onClick={onToggleFavorite}
          disabled={favoriteBusy}
          aria-pressed={isFavorite}
          title={isFavorite ? 'Remove from favourites' : 'Save to favourites'}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path
              d="M12 3.5l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 10l6.1-.9z"
              fill={isFavorite ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
          </svg>
          <span>{isFavorite ? 'Saved' : 'Save'}</span>
        </button>
      </div>

      <div className="current__hero">
        <div className="current__icon">
          <WeatherIcon condition={current.condition} isDay={isDay} size={124} />
        </div>
        <div className="current__temp-block">
          <p className="current__temp">
            {formatTemp(current.temp, units)}
            <span className="current__unit">°{units === 'imperial' ? 'F' : 'C'}</span>
          </p>
          <p className="current__condition">{conditionSummary(current.condition)}</p>
          <p className="current__range">
            Feels like {formatTemp(current.feelsLike, units)} · H {formatTemp(current.tempMax, units)} · L{' '}
            {formatTemp(current.tempMin, units)}
          </p>
        </div>
      </div>

      <div className="current__metrics">
        <Metric label="Humidity" value={`${Math.round(current.humidity)}%`} detail="Relative" icon={icons.humidity} />
        <Metric
          label="Wind"
          value={formatWind(current.windSpeed, units)}
          detail={[windDirection(current.windDeg), current.windGust ? `gusts ${formatWind(current.windGust, units)}` : null]
            .filter(Boolean)
            .join(' · ')}
          icon={icons.wind}
        />
        <Metric label="Pressure" value={formatPressure(current.pressure)} detail="Sea level" icon={icons.pressure} />
        <Metric label="Visibility" value={formatVisibility(current.visibility, units)} detail="Horizontal" icon={icons.visibility} />
        <Metric label="Cloud cover" value={`${Math.round(current.clouds)}%`} detail="Sky" icon={icons.clouds} />
        <Metric
          label="Dew point"
          value={dewPoint === null ? '—' : formatTemp(dewPoint, units)}
          detail={comfort}
          icon={icons.dew}
        />
        <Metric
          label="Rain chance"
          value={rainChance === null ? '—' : `${rainChance}%`}
          detail="Next hours"
          icon={icons.rain}
        />
        <Metric
          label="Daylight"
          value={daylight ?? '—'}
          detail="Sunrise to sunset"
          icon={icons.daylight}
        />
        <Metric
          label="Sun"
          value={formatLocalTime(current.sunrise, location.timezone, units)}
          detail={`Sets ${formatLocalTime(current.sunset, location.timezone, units)}`}
          icon={icons.sunrise}
        />
      </div>

      <p className="current__updated">
        Updated {updated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · source {data.source}
      </p>
    </section>
  );
}
