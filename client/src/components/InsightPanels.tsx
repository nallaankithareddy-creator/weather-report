import type { ReactNode } from 'react';
import type { UnitSystem, WeatherDashboard } from '../types';
import { daylightDuration, formatLocalTime } from '../lib/format';
import {
  activityAdvice,
  aqiBand,
  clothingAdvice,
  factOfTheDay,
  healthMeters,
  sunProgress,
  umbrellaAdvice,
  type AdviceItem,
} from '../lib/insights';

interface InsightPanelsProps {
  data: WeatherDashboard;
  units: UnitSystem;
}

const svgProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

const ICONS: Record<string, ReactNode> = {
  advice: (
    <svg {...svgProps} aria-hidden="true">
      <path d="M9.5 18h5M10 21h4" />
      <path d="M12 3a6 6 0 0 0-3.6 10.8c.5.4.8 1 .8 1.6V17h5.6v-1.6c0-.6.3-1.2.8-1.6A6 6 0 0 0 12 3Z" />
    </svg>
  ),
  air: (
    <svg {...svgProps} aria-hidden="true">
      <path d="M3 8h10a3 3 0 1 0-3-3" />
      <path d="M3 12h14a3 3 0 1 1-3 3" />
      <path d="M3 16h7" />
    </svg>
  ),
  sun: (
    <svg {...svgProps} aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
    </svg>
  ),
  health: (
    <svg {...svgProps} aria-hidden="true">
      <path d="M3 12.5h4l2.2-5.5 3.4 10.5 2.1-5H21" />
    </svg>
  ),
  alert: (
    <svg {...svgProps} aria-hidden="true">
      <path d="M12 3.5 2.8 20h18.4L12 3.5Z" />
      <path d="M12 9.5v4.8" />
      <path d="M12 17.4v.1" />
    </svg>
  ),
  fact: (
    <svg {...svgProps} aria-hidden="true">
      <path d="M4 19V6a2 2 0 0 1 2-2h5v15H6a2 2 0 0 0-2 2Z" />
      <path d="M20 19V6a2 2 0 0 0-2-2h-5v15h5a2 2 0 0 1 2 2Z" />
    </svg>
  ),
};

const ADVICE_ICONS: Record<AdviceItem['id'], ReactNode> = {
  clothing: (
    <svg {...svgProps} aria-hidden="true">
      <path d="M9 4 12 6l3-2 3.5 2.5L17 11l-1.5-.8V20h-7v-9.8L7 11 5.5 6.5 9 4Z" />
    </svg>
  ),
  umbrella: (
    <svg {...svgProps} aria-hidden="true">
      <path d="M3 12a9 9 0 0 1 18 0Z" />
      <path d="M12 12v6.5a2.5 2.5 0 0 0 5 0" />
    </svg>
  ),
  activity: (
    <svg {...svgProps} aria-hidden="true">
      <circle cx="13.5" cy="4.5" r="1.8" />
      <path d="M12 9.5 8.5 12l1.5 3-2.5 5" />
      <path d="M12 9.5 16 11l1 3.5" />
      <path d="M10 15l4.5 1.5" />
    </svg>
  ),
};

function Card({
  accent,
  icon,
  title,
  subtitle,
  badge,
  children,
}: {
  accent: string;
  icon: ReactNode;
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={`insight insight--${accent}`} aria-label={title}>
      <header className="insight__head">
        <span className="insight__icon" aria-hidden="true">
          {icon}
        </span>
        <div className="insight__heading">
          <h2 className="insight__title">{title}</h2>
          {subtitle ? <p className="insight__sub">{subtitle}</p> : null}
        </div>
        {badge ? <span className="insight__badge">{badge}</span> : null}
      </header>
      <div className="insight__body">{children}</div>
    </section>
  );
}

function Unavailable({ note }: { note: string }) {
  return (
    <p className="insight__empty">
      <span className="insight__empty-dot" aria-hidden="true" />
      {note}
    </p>
  );
}

export default function InsightPanels({ data, units }: InsightPanelsProps) {
  const { current, location } = data;

  const advice = [
    clothingAdvice(current),
    umbrellaAdvice(data),
    activityAdvice(data, data.airQuality, data.uvIndex),
  ].filter((item): item is AdviceItem => item !== null);

  const air = data.airQuality ?? null;
  const airBand = air ? aqiBand(air.aqi) : null;
  const pollutantRows = air
    ? [
        { key: 'pm2_5', label: 'PM2.5', value: air.pollutants.pm2_5 },
        { key: 'pm10', label: 'PM10', value: air.pollutants.pm10 },
        { key: 'o3', label: 'O₃', value: air.pollutants.o3 },
        { key: 'no2', label: 'NO₂', value: air.pollutants.no2 },
        { key: 'so2', label: 'SO₂', value: air.pollutants.so2 },
        { key: 'co', label: 'CO', value: air.pollutants.co },
      ]
    : [];

  const daylight = daylightDuration(current.sunrise, current.sunset);
  const progress = sunProgress(current.sunrise, current.sunset, current.dt);

  const meters = healthMeters(data, units);
  const uvRow = meters.find((row) => row.id === 'uv');

  const alerts = data.alerts ?? null;
  const fact = factOfTheDay();

  return (
    <>
      <Card
        accent="advice"
        icon={ICONS.advice}
        title="Smart Weather Advice"
        subtitle="Based on the current reading"
        badge={advice.length ? `${advice.length}` : undefined}
      >
        {advice.length === 0 ? (
          <Unavailable note="Advice needs a current temperature reading, which is not available yet." />
        ) : (
          <ul className="advice">
            {advice.map((item) => (
              <li key={item.id} className={`advice__item advice__item--${item.tone}`}>
                <span className="advice__icon" aria-hidden="true">
                  {ADVICE_ICONS[item.id]}
                </span>
                <div className="advice__text">
                  <p className="advice__label">{item.label}</p>
                  <p className="advice__headline">{item.headline}</p>
                  <p className="advice__detail">{item.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card
        accent="air"
        icon={ICONS.air}
        title="Air Quality Monitor"
        subtitle="OpenWeatherMap air pollution"
        badge={air ? air.category : undefined}
      >
        {!air || !airBand ? (
          <Unavailable note="Live air quality is not available for this location right now." />
        ) : (
          <>
            <div className="aqi">
              <div className="aqi__score">
                <span className="aqi__value">{air.aqi}</span>
                <span className="aqi__scale">/ 5</span>
              </div>
              <p className="aqi__advice">{air.advice}</p>
            </div>
            <div
              className="aqi__bar"
              role="img"
              aria-label={`Air quality index ${air.aqi} of 5, ${air.category}`}
            >
              <span className={`aqi__fill aqi__fill--${airBand.tone}`} style={{ width: `${airBand.percent}%` }} />
            </div>
            <ul className="pollutants">
              {pollutantRows.map((row) => (
                <li key={row.key} className="pollutants__row">
                  <span className="pollutants__label">{row.label}</span>
                  <span className="pollutants__value">
                    {typeof row.value === 'number' ? row.value.toFixed(1) : '—'}
                  </span>
                </li>
              ))}
            </ul>
            <p className="insight__foot">Concentrations in µg/m³</p>
          </>
        )}
      </Card>

      <Card
        accent="sun"
        icon={ICONS.sun}
        title="Sunrise & Sunset"
        subtitle="Local time at this location"
        badge={current.isDay ? 'Daylight' : 'Night'}
      >
        {current.sunrise === null && current.sunset === null ? (
          <Unavailable note="Sunrise and sunset are not reported for this location." />
        ) : (
          <>
            <div
              className="sun"
              role="img"
              aria-label={
                progress === null
                  ? 'Daylight progress unavailable'
                  : `${Math.round(progress)} percent of daylight elapsed`
              }
            >
              <div className="sun__track">
                <span className="sun__fill" style={{ width: `${progress ?? 0}%` }} />
                {progress !== null ? (
                  <span className="sun__marker" style={{ left: `${progress}%` }} />
                ) : null}
              </div>
            </div>
            <div className="sun__times">
              <div className="sun__time">
                <span className="sun__label">Sunrise</span>
                <span className="sun__value">
                  {formatLocalTime(current.sunrise, location.timezone, units)}
                </span>
              </div>
              <div className="sun__time sun__time--mid">
                <span className="sun__label">Daylight</span>
                <span className="sun__value sun__value--accent">{daylight ?? '—'}</span>
              </div>
              <div className="sun__time">
                <span className="sun__label">Sunset</span>
                <span className="sun__value">
                  {formatLocalTime(current.sunset, location.timezone, units)}
                </span>
              </div>
            </div>
          </>
        )}
      </Card>

      <Card
        accent="health"
        icon={ICONS.health}
        title="Weather Health Index"
        subtitle="UV, wind, humidity, visibility, pressure"
        badge={uvRow?.available ? `UV ${uvRow.detail}` : undefined}
      >
        <ul className="meters">
          {meters.map((row) => (
            <li key={row.id} className="meter">
              <div className="meter__top">
                <span className="meter__label">{row.label}</span>
                <span className={`meter__value${row.available ? '' : ' meter__value--empty'}`}>
                  {row.available ? row.value : 'Unavailable'}
                </span>
              </div>
              <div className="meter__bar">
                <span
                  className={`meter__fill meter__fill--${row.tone}`}
                  style={{ width: `${row.available ? row.percent : 0}%` }}
                />
              </div>
              {row.detail ? <p className="meter__detail">{row.detail}</p> : null}
            </li>
          ))}
        </ul>
      </Card>

      <Card
        accent="alert"
        icon={ICONS.alert}
        title="Weather Alerts"
        subtitle="Official warnings for this area"
        badge={alerts === null ? 'Unavailable' : alerts.length ? `${alerts.length} active` : 'None'}
      >
        {alerts === null ? (
          <Unavailable note="The extended alert feed did not respond, so warnings cannot be shown right now." />
        ) : alerts.length === 0 ? (
          <p className="insight__ok">
            <span className="insight__ok-dot" aria-hidden="true" />
            No active weather warnings for this area.
          </p>
        ) : (
          <ul className="alerts">
            {alerts.map((alert, index) => (
              <li key={`${alert.event}-${index}`} className="alert">
                <p className="alert__event">{alert.event}</p>
                {alert.start ? (
                  <p className="alert__time">
                    From {formatLocalTime(alert.start, location.timezone, units)}
                    {alert.end ? ` · until ${formatLocalTime(alert.end, location.timezone, units)}` : ''}
                  </p>
                ) : null}
                <p className="alert__body">{alert.description || 'No further details were provided.'}</p>
                {alert.sender ? <p className="alert__sender">{alert.sender}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card accent="fact" icon={ICONS.fact} title="Weather Facts" subtitle="A new fact each day">
        <p className="fact">{fact.text}</p>
      </Card>
    </>
  );
}
