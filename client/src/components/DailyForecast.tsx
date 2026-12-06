import type { UnitSystem, WeatherDashboard } from '../types';
import { dayLabel, formatTemp, shortDate } from '../lib/format';
import { conditionSummary } from '../lib/theme';
import WeatherIcon from './WeatherIcon';

interface DailyForecastProps {
  data: WeatherDashboard;
  units: UnitSystem;
}

export default function DailyForecast({ data, units }: DailyForecastProps) {
  const lows = data.daily.map((day) => day.tempMin);
  const highs = data.daily.map((day) => day.tempMax);
  const overallMin = Math.min(...lows);
  const overallMax = Math.max(...highs);
  const span = Math.max(overallMax - overallMin, 1);

  return (
    <section className="panel" aria-label="5-day forecast">
      <header className="panel__header">
        <h2>5-day forecast</h2>
        <span className="panel__hint">Daily highs and lows</span>
      </header>
      <div className="daily" role="list">
        {data.daily.map((day, index) => {
          const left = ((day.tempMin - overallMin) / span) * 100;
          const width = Math.max(((day.tempMax - day.tempMin) / span) * 100, 6);
          return (
            <div className="daily__row" role="listitem" key={day.date}>
              <div className="daily__day">
                <span className="daily__name">{dayLabel(day.date, index)}</span>
                <span className="daily__date">{shortDate(day.date)}</span>
              </div>
              <div className="daily__icon">
                <WeatherIcon condition={day.condition} size={34} />
              </div>
              <p className="daily__condition">
                {conditionSummary(day.condition)}
                {day.pop > 0 ? <span className="daily__pop"> · {day.pop}% rain</span> : null}
              </p>
              <div className="daily__bar" aria-hidden="true">
                <span className="daily__bar-fill" style={{ left: `${left}%`, width: `${width}%` }} />
              </div>
              <div className="daily__temps">
                <span className="daily__low">{formatTemp(day.tempMin, units)}</span>
                <span className="daily__high">{formatTemp(day.tempMax, units)}</span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
