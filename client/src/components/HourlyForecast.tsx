import type { UnitSystem, WeatherDashboard } from '../types';
import { formatHourLabel, formatTemp } from '../lib/format';
import WeatherIcon from './WeatherIcon';

interface HourlyForecastProps {
  data: WeatherDashboard;
  units: UnitSystem;
}

export default function HourlyForecast({ data, units }: HourlyForecastProps) {
  return (
    <section className="panel" aria-label="Hourly forecast">
      <header className="panel__header">
        <h2>Next 24 hours</h2>
        <span className="panel__hint">Local time · {data.hourly.length} intervals</span>
      </header>
      <div className="hourly" role="list">
        {data.hourly.map((hour) => {
          const pop = hour.pop ?? 0;
          const isDay = hour.condition.icon.endsWith('d');
          return (
            <div className="hourly__item" role="listitem" key={hour.dt}>
              <p className="hourly__time">{formatHourLabel(hour.dt, data.location.timezone, units)}</p>
              <WeatherIcon condition={hour.condition} isDay={isDay} size={36} />
              <p className="hourly__temp">{formatTemp(hour.temp, units)}</p>
              <p className={`hourly__pop${pop > 0 ? ' is-wet' : ''}`}>{pop > 0 ? `${pop}%` : '—'}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
