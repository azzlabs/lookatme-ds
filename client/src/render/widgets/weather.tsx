import {
  weatherDescription,
  widgetDataSource,
  type WeatherData,
  type WidgetProps,
} from '@lookatme/shared';
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  Moon,
  Sun,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import type { WidgetComponentProps } from './basic.js';
import { WidgetBox, WidgetMessage } from './common.js';
import { fitFont } from './layout.js';
import { useBoxSize, useWidgetData } from './state.js';
import { locale, t } from '../../lib/i18n.js';

const ICONS: Record<ReturnType<typeof weatherDescription>['icon'], LucideIcon> = {
  sun: Sun,
  partly: CloudSun,
  cloud: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  snow: CloudSnow,
  storm: CloudLightning,
};

/** Weather icon (at night, the sun becomes the moon). */
function WeatherIcon({
  code,
  isDay = true,
  style,
}: {
  code: number;
  isDay?: boolean;
  style: React.CSSProperties;
}) {
  const d = weatherDescription(code);
  const Icon = !isDay && d.icon === 'sun' ? Moon : ICONS[d.icon];
  return <Icon style={style} strokeWidth={1.5} />;
}

const weekday = (date: string) => {
  const s = new Intl.DateTimeFormat(locale(), { weekday: 'short', timeZone: 'UTC' }).format(
    Date.parse(`${date}T12:00:00Z`),
  );
  return s.charAt(0).toUpperCase() + s.slice(1).replace('.', '');
};

export function WeatherWidget({ props }: WidgetComponentProps<WidgetProps<'weather'>>) {
  const [ref, { w, h }] = useBoxSize<HTMLDivElement>();
  const env = useWidgetData(widgetDataSource({ widget: 'weather', props }));
  const deg = props.units === 'imperial' ? '°F' : '°';
  const speed = props.units === 'imperial' ? 'mph' : 'km/h';

  if (!props.location) {
    return (
      <WidgetBox style={props} boxRef={ref}>
        <WidgetMessage text={t('widgetRender.chooseLocation')} size={h * 0.08} />
      </WidgetBox>
    );
  }
  const data = env?.data as WeatherData | null | undefined;
  if (!data) {
    return (
      <WidgetBox style={props} boxRef={ref}>
        <WidgetMessage
          text={
            env?.error ? t('widgetRender.weatherUnavailable') : t('widgetRender.weatherLoading')
          }
          size={h * 0.08}
        />
      </WidgetBox>
    );
  }
  const place = props.location.name.split(',')[0]!;

  if (props.view === 'forecast-3' || props.view === 'forecast-5') {
    const days = data.daily.slice(0, props.view === 'forecast-3' ? 3 : 5);
    const cell = Math.min(w / days.length, h * 0.9);
    const fs = cell * 0.16 * props.scale;
    return (
      <WidgetBox style={props} boxRef={ref}>
        <div style={{ fontSize: fs * 0.9, marginBottom: fs * 0.5, opacity: 0.85 }}>{place}</div>
        <div style={{ display: 'flex', width: '100%', justifyContent: 'space-around' }}>
          {days.map((d) => {
            return (
              <div key={d.date} style={{ textAlign: 'center', width: cell }}>
                <div style={{ fontSize: fs, fontWeight: 700 }}>{weekday(d.date)}</div>
                {props.showIcon && (
                  <WeatherIcon
                    code={d.weatherCode}
                    style={{ width: fs * 2.4, height: fs * 2.4, margin: `${fs * 0.3}px auto` }}
                  />
                )}
                <div style={{ fontSize: fs * 1.1 }}>
                  <strong>
                    {Math.round(d.max)}
                    {deg}
                  </strong>{' '}
                  <span style={{ opacity: 0.7 }}>
                    {Math.round(d.min)}
                    {deg}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </WidgetBox>
    );
  }

  const today = data.daily[0];
  const code = props.view === 'today' && today ? today.weatherCode : data.current.weatherCode;
  const label = t(weatherDescription(code).label);
  const big =
    props.view === 'today' && today
      ? `${Math.round(today.max)}${deg}`
      : `${Math.round(data.current.temperature)}${deg}`;
  const fs = fitFont(w, h, 0.5, big.length + (props.showIcon ? 3 : 0), props.scale);
  return (
    <WidgetBox style={props} boxRef={ref}>
      <div style={{ display: 'flex', alignItems: 'center', gap: fs * 0.25 }}>
        {props.showIcon && (
          <WeatherIcon
            code={code}
            isDay={props.view === 'today' || data.current.isDay}
            style={{ width: fs * 1.15, height: fs * 1.15 }}
          />
        )}
        <span style={{ fontSize: fs, fontWeight: 300 }}>{big}</span>
      </div>
      <div style={{ fontSize: fs * 0.24 }}>
        {place} · {label}
        {props.view === 'today' && today && ` · min ${Math.round(today.min)}${deg}`}
      </div>
      {props.view === 'current' && (
        <div
          style={{
            fontSize: fs * 0.18,
            opacity: 0.8,
            display: 'flex',
            gap: fs * 0.3,
            marginTop: fs * 0.08,
          }}
        >
          <span>
            <Wind
              style={{ width: '1em', height: '1em', display: 'inline', verticalAlign: '-0.1em' }}
            />{' '}
            {Math.round(data.current.windSpeed)} {speed}
          </span>
          <span>
            <Droplets
              style={{ width: '1em', height: '1em', display: 'inline', verticalAlign: '-0.1em' }}
            />{' '}
            {data.current.humidity}%
          </span>
        </div>
      )}
    </WidgetBox>
  );
}
