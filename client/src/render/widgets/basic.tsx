import type { WidgetProps } from '@lookatme/shared';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { Ticker, WidgetBox, WidgetMessage } from './common.js';
import { fitFont, formatWidgetDate } from './layout.js';
import { useBoxSize, useRenderEnv, useTicker } from './state.js';
import { t } from '../../lib/i18n.js';

export interface WidgetComponentProps<P> {
  props: P;
  active: boolean;
}

// ── Clock ───────────────────────────────────────────────────────────────────

function timeParts(ms: number, tz: string) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(ms);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { h: get('hour'), m: get('minute'), s: get('second') };
}

function formatTime(ms: number, tz: string, format: WidgetProps<'clock'>['format']): string {
  const { h, m, s } = timeParts(ms, tz);
  const pad = (n: number) => String(n).padStart(2, '0');
  if (format === 'h:mm a') return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
  return format === 'HH:mm:ss' ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(h)}:${pad(m)}`;
}

export function ClockWidget({ props, active }: WidgetComponentProps<WidgetProps<'clock'>>) {
  const env = useRenderEnv();
  const tz = props.timezone || env.timezone;
  const needsSeconds = props.style === 'analog' || props.format === 'HH:mm:ss';
  const now = useTicker(needsSeconds ? 1000 : 60_000, active);
  const [ref, { w, h }] = useBoxSize<HTMLDivElement>();
  const date = props.showDate ? formatWidgetDate(now, tz, props.dateFormat) : null;

  if (props.style === 'analog') {
    const { h: hh, m, s } = timeParts(now, tz);
    const size = Math.min(w, h * (date ? 0.78 : 0.95)) * props.scale;
    const hand = (deg: number, len: number, width: number, color: string) => (
      <line
        x1="50"
        y1="50"
        x2="50"
        y2={50 - len}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
        transform={`rotate(${deg} 50 50)`}
      />
    );
    return (
      <WidgetBox style={props} boxRef={ref}>
        <svg
          viewBox="0 0 100 100"
          width={size}
          height={size}
          aria-label={formatTime(now, tz, 'HH:mm')}
        >
          <circle
            cx="50"
            cy="50"
            r="47"
            fill="none"
            stroke={props.color}
            strokeOpacity="0.85"
            strokeWidth="2.5"
          />
          {Array.from({ length: 12 }, (_, i) => (
            <line
              key={i}
              x1="50"
              y1="7"
              x2="50"
              y2={i % 3 === 0 ? 14 : 11}
              stroke={props.color}
              strokeWidth={i % 3 === 0 ? 2.5 : 1.2}
              transform={`rotate(${i * 30} 50 50)`}
            />
          ))}
          {hand((hh % 12) * 30 + m * 0.5, 24, 4, props.color)}
          {hand(m * 6 + s * 0.1, 35, 2.8, props.color)}
          {hand(s * 6, 38, 1, '#e74a3b')}
          <circle cx="50" cy="50" r="2.5" fill={props.color} />
        </svg>
        {date && (
          <div
            style={{ fontSize: fitFont(w, h, 0.09, date.length, props.scale), marginTop: h * 0.02 }}
          >
            {date}
          </div>
        )}
      </WidgetBox>
    );
  }

  const time = formatTime(now, tz, props.format);
  const timeSize = fitFont(w, h, date ? 0.55 : 0.8, time.length, props.scale);
  return (
    <WidgetBox style={props} boxRef={ref}>
      <div
        style={{
          fontSize: timeSize,
          fontWeight: 300,
          fontVariantNumeric: 'tabular-nums',
          letterSpacing: '-0.02em',
        }}
      >
        {time}
      </div>
      {date && (
        <div
          style={{
            fontSize: Math.min(timeSize * 0.32, fitFont(w, h, 0.2, date.length, props.scale)),
          }}
        >
          {date}
        </div>
      )}
    </WidgetBox>
  );
}

// ── Date ────────────────────────────────────────────────────────────────────

export function DateWidget({ props, active }: WidgetComponentProps<WidgetProps<'date'>>) {
  const env = useRenderEnv();
  const now = useTicker(60_000, active);
  const [ref, { w, h }] = useBoxSize<HTMLDivElement>();
  const text = formatWidgetDate(now, props.timezone || env.timezone, props.dateFormat);
  return (
    <WidgetBox style={props} boxRef={ref}>
      <div style={{ fontSize: fitFont(w, h, 0.6, text.length, props.scale) }}>{text}</div>
    </WidgetBox>
  );
}

// ── Text ────────────────────────────────────────────────────────────────────

export function TextWidget({ props, active }: WidgetComponentProps<WidgetProps<'text'>>) {
  const [ref, { w, h }] = useBoxSize<HTMLDivElement>();
  const lines = props.text.split('\n');
  const justify =
    props.verticalAlign === 'top'
      ? 'flex-start'
      : props.verticalAlign === 'bottom'
        ? 'flex-end'
        : 'center';

  if (props.ticker) {
    const line = lines.join('   •   ');
    return (
      <WidgetBox style={props} boxRef={ref}>
        <div style={{ fontWeight: props.bold ? 800 : 400, width: '100%' }}>
          <Ticker
            text={line}
            fontSize={h * 0.6 * props.scale}
            speed={props.tickerSpeed}
            active={active}
          />
        </div>
      </WidgetBox>
    );
  }

  const longest = Math.max(...lines.map((l) => l.length), 1);
  // Long lines wrap: estimate how many lines they will actually take.
  const size = (() => {
    if (!w || !h) return 0;
    for (let fs = Math.min(h, w) * 0.5; fs > 8; fs *= 0.92) {
      const perLine = Math.max(1, Math.floor((w * 0.94) / (fs * 0.55)));
      const rows = lines.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / perLine)), 0);
      if (rows * fs * 1.25 <= h * 0.94) return fs;
    }
    return 8;
  })();
  return (
    <WidgetBox style={props} boxRef={ref} extra={{ justifyContent: justify, padding: '3%' }}>
      <div
        style={{
          fontSize: Math.min(size, fitFont(w, h, 1, longest)) > 0 ? size * props.scale : 0,
          fontWeight: props.bold ? 800 : 400,
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
          lineHeight: 1.25,
        }}
      >
        {props.text}
      </div>
    </WidgetBox>
  );
}

// ── Countdown ───────────────────────────────────────────────────────────────

const UNIT_LABELS = {
  days: t('widgetRender.days'),
  hours: t('widgetRender.hours'),
  minutes: t('widgetRender.minutes'),
  seconds: t('widgetRender.seconds'),
} as const;
const UNIT_MS = { days: 86_400_000, hours: 3_600_000, minutes: 60_000, seconds: 1000 } as const;

export function CountdownWidget({ props, active }: WidgetComponentProps<WidgetProps<'countdown'>>) {
  const now = useTicker(props.units.includes('seconds') ? 1000 : 60_000, active);
  const [ref, { w, h }] = useBoxSize<HTMLDivElement>();
  if (!props.target) {
    return (
      <WidgetBox style={props} boxRef={ref}>
        <WidgetMessage text={t('widgetRender.setTarget')} size={h * 0.08} />
      </WidgetBox>
    );
  }
  let left = Date.parse(props.target) - now;
  const done = left <= 0;
  const order = (['days', 'hours', 'minutes', 'seconds'] as const).filter((u) =>
    props.units.includes(u),
  );
  const values = order.map((u) => {
    const v = Math.floor(Math.max(left, 0) / UNIT_MS[u]);
    left -= v * UNIT_MS[u];
    return { unit: u, value: v };
  });
  const numSize = fitFont(w, h, props.label ? 0.42 : 0.55, order.length * 3.2, props.scale);
  return (
    <WidgetBox style={props} boxRef={ref}>
      {props.label && (
        <div style={{ fontSize: numSize * 0.32, marginBottom: numSize * 0.15 }}>{props.label}</div>
      )}
      {done ? (
        <div style={{ fontSize: numSize * 0.6 }}>
          {props.afterText || t('widgetRender.itsTime')}
        </div>
      ) : (
        <div style={{ display: 'flex', gap: numSize * 0.35, justifyContent: 'center' }}>
          {values.map(({ unit, value }) => (
            <div key={unit} style={{ textAlign: 'center' }}>
              <div
                style={{ fontSize: numSize, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
              >
                {unit === 'days' ? value : String(value).padStart(2, '0')}
              </div>
              <div
                style={{
                  fontSize: numSize * 0.22,
                  opacity: 0.8,
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                }}
              >
                {UNIT_LABELS[unit]}
              </div>
            </div>
          ))}
        </div>
      )}
    </WidgetBox>
  );
}

// ── QR code ─────────────────────────────────────────────────────────────────

export function QrCodeSvg({
  value,
  dark,
  light,
  size,
}: {
  value: string;
  dark: string;
  light: string;
  size: number;
}) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    QRCode.toString(value, {
      type: 'svg',
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark, light },
    }).then(
      (s) => !cancelled && setSvg(s),
      () => !cancelled && setSvg(null),
    );
    return () => {
      cancelled = true;
    };
  }, [value, dark, light]);
  if (!svg || size <= 0) return null;
  return (
    <div
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: svg.replace('<svg', '<svg width="100%" height="100%"') }}
    />
  );
}

export function QrCodeWidget({ props }: WidgetComponentProps<WidgetProps<'qrcode'>>) {
  const [ref, { w, h }] = useBoxSize<HTMLDivElement>();
  if (!props.value) {
    return (
      <WidgetBox style={props} boxRef={ref}>
        <WidgetMessage text={t('widgetRender.enterQr')} size={h * 0.08} />
      </WidgetBox>
    );
  }
  const captionSize = props.caption ? fitFont(w, h, 0.09, props.caption.length, props.scale) : 0;
  const size = Math.min(w * 0.9, (h - captionSize * 1.6) * 0.92);
  return (
    <WidgetBox style={props} boxRef={ref}>
      <QrCodeSvg
        value={props.value}
        dark={props.foreground}
        light={props.qrBackground}
        size={size}
      />
      {props.caption && (
        <div style={{ fontSize: captionSize, marginTop: captionSize * 0.4 }}>{props.caption}</div>
      )}
    </WidgetBox>
  );
}
