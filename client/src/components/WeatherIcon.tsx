import type { Condition } from '../types';
import { conditionGroup } from '../lib/theme';

interface WeatherIconProps {
  condition: Pick<Condition, 'id' | 'main' | 'icon'> | null | undefined;
  isDay?: boolean;
  size?: number;
  className?: string;
  title?: string;
}

const SUN = '#ffcf5c';
const SUN_DEEP = '#ff9f43';
const CLOUD = '#d7e3f4';
const CLOUD_DARK = '#9fb3cc';
const RAIN = '#5fb0ff';
const SNOW = '#e7f4ff';
const BOLT = '#ffd93d';

/**
 * Hand-drawn SVG icon set: no icon font, no external requests, scales cleanly.
 */
export default function WeatherIcon({ condition, isDay = true, size = 48, className, title }: WeatherIconProps) {
  const group = conditionGroup(condition);
  const iconCode = condition?.icon ?? '';
  const dayTime = iconCode ? iconCode.endsWith('d') : isDay;
  const label = title ?? (condition?.main ? `${condition.main} weather icon` : 'Weather icon');

  const common = {
    width: size,
    height: size,
    viewBox: '0 0 64 64',
    className,
    role: 'img' as const,
    'aria-label': label,
  };

  if (group === 'clear') {
    return dayTime ? (
      <svg {...common}>
        <defs>
          <radialGradient id="sunCore" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff3c4" />
            <stop offset="100%" stopColor={SUN} />
          </radialGradient>
        </defs>
        <circle cx="32" cy="32" r="13" fill="url(#sunCore)" />
        {Array.from({ length: 8 }).map((_, index) => {
          const angle = (index * Math.PI) / 4;
          const x1 = 32 + Math.cos(angle) * 18;
          const y1 = 32 + Math.sin(angle) * 18;
          const x2 = 32 + Math.cos(angle) * 25;
          const y2 = 32 + Math.sin(angle) * 25;
          return (
            <line
              key={index}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={SUN_DEEP}
              strokeWidth="3.2"
              strokeLinecap="round"
              opacity="0.85"
            />
          );
        })}
      </svg>
    ) : (
      <svg {...common}>
        <path d="M41 14a20 20 0 1 0 9 27A16 16 0 0 1 41 14z" fill="#dbe6ff" />
        <circle cx="46" cy="18" r="2" fill="#ffffff" opacity="0.9" />
        <circle cx="52" cy="27" r="1.4" fill="#ffffff" opacity="0.7" />
        <circle cx="36" cy="10" r="1.2" fill="#ffffff" opacity="0.6" />
      </svg>
    );
  }

  if (group === 'clouds' || group === 'mist') {
    return (
      <svg {...common}>
        {group === 'mist' ? (
          <>
            <circle cx="26" cy="24" r="9" fill={SUN} opacity="0.55" />
            <rect x="14" y="38" width="36" height="4" rx="2" fill={CLOUD_DARK} />
            <rect x="20" y="46" width="28" height="4" rx="2" fill={CLOUD_DARK} opacity="0.8" />
            <rect x="17" y="30" width="24" height="4" rx="2" fill={CLOUD} opacity="0.8" />
          </>
        ) : (
          <>
            <path d="M20 44a10 10 0 0 1 1-19.9 14 14 0 0 1 26.4 4.2A9 9 0 0 1 46 44z" fill={CLOUD} />
            <path d="M20 44a10 10 0 0 1 1-19.9 14 14 0 0 1 12-7.6 14 14 0 0 0-8.6 11.2A9 9 0 0 0 24 44z" fill="#ffffff" opacity="0.35" />
          </>
        )}
      </svg>
    );
  }

  if (group === 'snow') {
    return (
      <svg {...common}>
        <path d="M20 38a9 9 0 0 1 1-17.9 13 13 0 0 1 24.5 3.8A8 8 0 0 1 45 38z" fill={CLOUD} />
        {[20, 32, 44].map((x, index) => (
          <g key={x} stroke={SNOW} strokeWidth="2.4" strokeLinecap="round">
            <line x1={x - 4} y1={48 + (index % 2) * 3} x2={x + 4} y2={48 + (index % 2) * 3} />
            <line x1={x} y1={44 + (index % 2) * 3} x2={x} y2={52 + (index % 2) * 3} />
          </g>
        ))}
      </svg>
    );
  }

  if (group === 'thunder') {
    return (
      <svg {...common}>
        <path d="M20 36a9 9 0 0 1 1-17.9 13 13 0 0 1 24.5 3.8A8 8 0 0 1 45 36z" fill={CLOUD_DARK} />
        <path d="M33 32l-9 14h7l-3 12 12-17h-7l3-9z" fill={BOLT} />
      </svg>
    );
  }

  // rain / drizzle
  return (
    <svg {...common}>
      <path d="M20 36a9 9 0 0 1 1-17.9 13 13 0 0 1 24.5 3.8A8 8 0 0 1 45 36z" fill={CLOUD} />
      {group === 'drizzle' ? (
        <g stroke={RAIN} strokeWidth="2.6" strokeLinecap="round">
          <line x1="25" y1="43" x2="23" y2="50" />
          <line x1="34" y1="43" x2="32" y2="50" />
          <line x1="43" y1="43" x2="41" y2="50" />
        </g>
      ) : (
        <g stroke={RAIN} strokeWidth="2.8" strokeLinecap="round">
          <line x1="24" y1="42" x2="21" y2="53" />
          <line x1="33" y1="42" x2="30" y2="53" />
          <line x1="42" y1="42" x2="39" y2="53" />
        </g>
      )}
    </svg>
  );
}
