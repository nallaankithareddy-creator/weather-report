import type { AirQuality, UnitSystem, WeatherDashboard } from '../types';
import { formatPressure, formatVisibility, formatWind } from './format';

export type Tone = 'good' | 'info' | 'warn' | 'alert';

const isNum = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/* ------------------------------------------------------------------ */
/* Smart weather advice                                                */
/* ------------------------------------------------------------------ */

export interface AdviceItem {
  id: 'clothing' | 'umbrella' | 'activity';
  label: string;
  headline: string;
  detail: string;
  tone: Tone;
}

/**
 * Clothing guidance derived from the provider's apparent temperature.
 * Returns null when the API did not report a usable temperature.
 */
export function clothingAdvice(current: WeatherDashboard['current']): AdviceItem | null {
  const feels = isNum(current.feelsLike) ? current.feelsLike : isNum(current.temp) ? current.temp : null;
  if (feels === null) return null;

  let headline: string;
  let detail: string;
  let tone: Tone = 'info';

  if (feels >= 32) {
    headline = 'Lightest layers';
    detail = 'Shorts and breathable cotton. A wide-brim hat helps and water is essential.';
    tone = 'warn';
  } else if (feels >= 26) {
    headline = 'Summer clothing';
    detail = 'A t-shirt and shorts are comfortable. Carry water if you are out at midday.';
  } else if (feels >= 20) {
    headline = 'T-shirt weather';
    detail = 'Light, breathable clothing is enough. A thin layer helps after sunset.';
    tone = 'good';
  } else if (feels >= 14) {
    headline = 'Light layers';
    detail = 'A long-sleeve top or light jacket works, and evenings feel cooler.';
  } else if (feels >= 8) {
    headline = 'Jacket needed';
    detail = 'A jacket or warm mid-layer with long trousers keeps you comfortable.';
  } else if (feels >= 2) {
    headline = 'Warm coat';
    detail = 'Coat, warm jumper and long trousers. Gloves help on longer trips.';
  } else if (feels >= -5) {
    headline = 'Winter layers';
    detail = 'Insulated coat over layers, plus a hat and gloves.';
    tone = 'warn';
  } else {
    headline = 'Full winter gear';
    detail = 'Heavy insulated coat, thermal base layers, hat, gloves and a scarf.';
    tone = 'alert';
  }

  const windNote =
    isNum(current.windSpeed) && current.windSpeed >= 8
      ? ' Wind is strong enough to make it feel colder than the thermometer.'
      : '';

  return { id: 'clothing', label: 'What to wear', headline, detail: `${detail}${windNote}`, tone };
}

/** Umbrella guidance from the live condition plus forecast precipitation chance. */
export function umbrellaAdvice(data: WeatherDashboard): AdviceItem | null {
  const main = data.current.condition?.main ?? '';
  const wetNow = /rain|drizzle|thunderstorm/i.test(main);
  const snowNow = /snow/i.test(main);

  // The server returns daily probability as 0-100 and hourly as 0-1, so both
  // are normalised to a 0-1 fraction before taking the peak.
  const asFraction = (value: number) => (value > 1 ? value / 100 : value);
  const pops = [
    ...(isNum(data.daily?.[0]?.pop) ? [asFraction(data.daily[0].pop)] : []),
    ...(data.hourly ?? []).map((hour) => hour.pop).filter(isNum).map(asFraction),
  ];
  const peak = pops.length ? Math.max(...pops) : null;

  if (snowNow) {
    return {
      id: 'umbrella',
      label: 'Umbrella',
      headline: 'Snow right now',
      detail: 'Waterproof boots and a warm layer matter more than an umbrella here.',
      tone: 'warn',
    };
  }

  if (wetNow) {
    return {
      id: 'umbrella',
      label: 'Umbrella',
      headline: 'Rain right now',
      detail: 'It is raining at this location — take an umbrella and a waterproof outer layer.',
      tone: 'alert',
    };
  }

  if (peak === null) return null;
  const percent = Math.round(peak * 100);

  if (percent >= 70) {
    return {
      id: 'umbrella',
      label: 'Umbrella',
      headline: 'Take an umbrella',
      detail: `${percent}% chance of precipitation in the coming hours.`,
      tone: 'alert',
    };
  }
  if (percent >= 45) {
    return {
      id: 'umbrella',
      label: 'Umbrella',
      headline: 'Pack a compact umbrella',
      detail: `${percent}% chance of precipitation today.`,
      tone: 'warn',
    };
  }
  if (percent >= 20) {
    return {
      id: 'umbrella',
      label: 'Umbrella',
      headline: 'Probably not needed',
      detail: `Only a ${percent}% chance of precipitation today.`,
      tone: 'info',
    };
  }
  return {
    id: 'umbrella',
    label: 'Umbrella',
    headline: 'No umbrella needed',
    detail: `Precipitation chance stays low at ${percent}%.`,
    tone: 'good',
  };
}

/** Outdoor activity guidance combining temperature, wind, rain, UV and air quality. */
export function activityAdvice(
  data: WeatherDashboard,
  air: AirQuality | null | undefined,
  uv: number | null | undefined,
): AdviceItem | null {
  const { temp, windSpeed } = data.current;
  const peakPop = Math.max(
    0,
    isNum(data.daily?.[0]?.pop) ? data.daily[0].pop : 0,
    ...(data.hourly ?? []).map((hour) => (isNum(hour.pop) ? hour.pop : 0)),
  );

  const reasons: string[] = [];
  let tone: Tone = 'good';
  const escalate = (next: Tone) => {
    if (next === 'alert' || tone === 'good') tone = next;
  };

  if (isNum(air?.aqi) && air.aqi >= 5) {
    reasons.push('air quality is very poor');
    tone = 'alert';
  } else if (isNum(air?.aqi) && air.aqi >= 4) {
    reasons.push('air quality is poor');
    escalate('warn');
  }

  if (isNum(uv) && uv >= 11) {
    reasons.push('UV is extreme');
    tone = 'alert';
  } else if (isNum(uv) && uv >= 8) {
    reasons.push('UV is very high');
    escalate('warn');
  }

  if (isNum(windSpeed) && windSpeed >= 14) {
    reasons.push('wind is very strong');
    tone = 'alert';
  } else if (isNum(windSpeed) && windSpeed >= 9) {
    reasons.push('it is windy');
    escalate('warn');
  }

  if (peakPop >= 0.8) {
    reasons.push('precipitation is likely');
    tone = 'alert';
  } else if (peakPop >= 0.5) {
    reasons.push('showers are possible');
    escalate('warn');
  }

  if (isNum(temp) && temp <= -5) {
    reasons.push('it is very cold');
    tone = 'alert';
  } else if (isNum(temp) && temp >= 36) {
    reasons.push('it is extremely hot');
    tone = 'alert';
  } else if (isNum(temp) && temp >= 32) {
    reasons.push('it is hot');
    escalate('warn');
  }

  if (reasons.length === 0) {
    return {
      id: 'activity',
      label: 'Outdoor activity',
      headline: 'Great for outdoors',
      detail: 'Comfortable conditions for a walk, run or cycle.',
      tone: 'good',
    };
  }

  const joined = reasons.slice(0, 2).join(' and ');
  if (tone === 'alert') {
    return {
      id: 'activity',
      label: 'Outdoor activity',
      headline: 'Better to stay indoors',
      detail: `Skip long outdoor sessions — ${joined}.`,
      tone: 'alert',
    };
  }
  return {
    id: 'activity',
    label: 'Outdoor activity',
    headline: 'Short outings are fine',
    detail: `Keep outdoor time brief — ${joined}.`,
    tone,
  };
}

/* ------------------------------------------------------------------ */
/* Bands and meters                                                    */
/* ------------------------------------------------------------------ */

export interface Band {
  label: string;
  tone: Tone;
  percent: number;
  detail: string;
}

export function uvBand(uv: number | null | undefined): Band | null {
  if (!isNum(uv)) return null;
  const percent = Math.min((uv / 12) * 100, 100);
  if (uv < 3) return { label: 'Low', tone: 'good', percent, detail: 'No protection needed for most people.' };
  if (uv < 6) return { label: 'Moderate', tone: 'info', percent, detail: 'Seek shade around midday and use sunscreen.' };
  if (uv < 8) return { label: 'High', tone: 'warn', percent, detail: 'Sunscreen, hat and sunglasses advised.' };
  if (uv < 11) return { label: 'Very high', tone: 'alert', percent, detail: 'Limit midday sun and cover up.' };
  return { label: 'Extreme', tone: 'alert', percent, detail: 'Avoid direct midday sun; skin can burn quickly.' };
}

export function aqiBand(aqi: number | null | undefined): Band | null {
  if (!isNum(aqi)) return null;
  const percent = (Math.round(aqi) / 5) * 100;
  switch (Math.round(aqi)) {
    case 1:
      return { label: 'Good', tone: 'good', percent, detail: 'Ideal for outdoor activity.' };
    case 2:
      return { label: 'Fair', tone: 'info', percent, detail: 'Acceptable for almost everyone.' };
    case 3:
      return { label: 'Moderate', tone: 'warn', percent, detail: 'Sensitive groups should take care.' };
    case 4:
      return { label: 'Poor', tone: 'alert', percent, detail: 'Reduce outdoor exertion.' };
    case 5:
      return { label: 'Very poor', tone: 'alert', percent, detail: 'Avoid outdoor exertion.' };
    default:
      return null;
  }
}

export interface HealthMeter {
  id: string;
  label: string;
  value: string;
  detail: string | null;
  percent: number;
  tone: Tone;
  available: boolean;
}

const clampPercent = (value: number) => Math.min(Math.max(value, 0), 100);

/** UV, wind, humidity, visibility and pressure as comparable meter rows. */
export function healthMeters(data: WeatherDashboard, units: UnitSystem): HealthMeter[] {
  const { current } = data;
  const rows: HealthMeter[] = [];

  const uv = uvBand(data.uvIndex);
  rows.push({
    id: 'uv',
    label: 'UV index',
    value: isNum(data.uvIndex) ? `${Math.round(data.uvIndex * 10) / 10}` : 'Unavailable',
    detail: uv ? uv.label : 'Extended feed unavailable',
    percent: uv?.percent ?? 0,
    tone: uv?.tone ?? 'info',
    available: Boolean(uv),
  });

  const windOk = isNum(current.windSpeed);
  const gustOk = isNum(current.windGust);
  rows.push({
    id: 'wind',
    label: 'Wind',
    value: formatWind(current.windSpeed, units),
    detail: gustOk ? `${formatWind(current.windGust, units)} gusts` : null,
    percent: windOk ? clampPercent((current.windSpeed / 20) * 100) : 0,
    tone: !windOk ? 'info' : current.windSpeed >= 14 ? 'alert' : current.windSpeed >= 9 ? 'warn' : 'good',
    available: windOk,
  });

  const humidityOk = isNum(current.humidity);
  rows.push({
    id: 'humidity',
    label: 'Humidity',
    value: humidityOk ? `${Math.round(current.humidity)}%` : 'Unavailable',
    detail: !humidityOk ? null : current.humidity >= 85 ? 'Muggy' : current.humidity <= 25 ? 'Very dry' : 'Comfortable',
    percent: humidityOk ? clampPercent(current.humidity) : 0,
    tone: !humidityOk ? 'info' : current.humidity >= 85 || current.humidity <= 25 ? 'warn' : 'good',
    available: humidityOk,
  });

  const visibilityOk = isNum(current.visibility);
  rows.push({
    id: 'visibility',
    label: 'Visibility',
    value: formatVisibility(current.visibility, units),
    detail: !visibilityOk
      ? null
      : current.visibility < 2000
        ? 'Poor'
        : current.visibility < 5000
          ? 'Reduced'
          : current.visibility < 10000
            ? 'Moderate'
            : 'Clear',
    percent: visibilityOk ? clampPercent((current.visibility / 20000) * 100) : 0,
    tone: !visibilityOk
      ? 'info'
      : current.visibility < 2000
        ? 'alert'
        : current.visibility < 5000
          ? 'warn'
          : current.visibility < 10000
            ? 'info'
            : 'good',
    available: visibilityOk,
  });

  const pressureOk = isNum(current.pressure);
  rows.push({
    id: 'pressure',
    label: 'Pressure',
    value: formatPressure(current.pressure),
    detail: !pressureOk ? null : current.pressure < 995 ? 'Low — unsettled' : current.pressure > 1035 ? 'High — settled' : 'Near normal',
    percent: pressureOk ? clampPercent(((current.pressure - 980) / 60) * 100) : 0,
    tone: !pressureOk ? 'info' : current.pressure < 995 || current.pressure > 1035 ? 'warn' : 'good',
    available: pressureOk,
  });

  return rows;
}

/* ------------------------------------------------------------------ */
/* Sun arc                                                             */
/* ------------------------------------------------------------------ */

/** How far through the daylight window the current observation sits (0-100). */
export function sunProgress(
  sunrise: number | null | undefined,
  sunset: number | null | undefined,
  now: number | null | undefined,
): number | null {
  if (!isNum(sunrise) || !isNum(sunset) || !isNum(now)) return null;
  if (sunset <= sunrise) return null;
  const ratio = (now - sunrise) / (sunset - sunrise);
  return clampPercent(ratio * 100);
}

/* ------------------------------------------------------------------ */
/* Weather facts                                                       */
/* ------------------------------------------------------------------ */

const WEATHER_FACTS = [
  'Lightning heats the air around it to about 30,000 °C — roughly five times hotter than the surface of the Sun.',
  'Snowflakes are six-sided because the hexagonal crystal lattice of ice decides how each arm grows.',
  'The coldest temperature ever recorded on Earth was −89.2 °C at Vostok Station in Antarctica.',
  'Raindrops are rarely teardrop-shaped; most are small spheres that flatten as they grow larger.',
  'Wind is named by the direction it blows from, not the direction it blows towards.',
  'Air pressure falls with height: at the summit of Mount Everest the air is about a third as dense as at sea level.',
  'A rainbow always appears opposite the Sun, which is why you need your back to it to see one.',
  'The highest air temperature reliably recorded was 56.7 °C at Furnace Creek in Death Valley.',
  'High humidity slows the evaporation of sweat, which is why muggy heat feels harder to bear.',
  'Sunlight takes about 8 minutes and 20 seconds to travel from the Sun to Earth.',
  'Fog is simply a cloud that forms at ground level.',
  'Thunder is the sound of air expanding explosively along a lightning channel.',
];

/**
 * A deterministic "fact of the day": the same calendar day always shows the
 * same fact, and it rotates daily. Facts are general meteorology, never
 * invented observations about the user's location.
 */
export function factOfTheDay(date: Date = new Date()): { text: string; index: number } {
  const startOfYear = Date.UTC(date.getUTCFullYear(), 0, 1);
  const dayOfYear = Math.floor((date.getTime() - startOfYear) / 86_400_000);
  const index = ((dayOfYear % WEATHER_FACTS.length) + WEATHER_FACTS.length) % WEATHER_FACTS.length;
  return { text: WEATHER_FACTS[index] ?? WEATHER_FACTS[0] ?? '', index };
}
