import {
  formatCounterNumber,
  widgetDataSource,
  type CounterData,
  type WidgetProps,
} from '@lookatme/shared';
import { useEffect, useRef } from 'react';
import type { WidgetComponentProps } from './basic.js';
import { playChime } from './chime.js';
import { WidgetBox, WidgetMessage } from './common.js';
import { fitFont } from './layout.js';
import { useBoxSize, useRenderEnv, useWidgetData } from './state.js';
import { locale, t } from '../../lib/i18n.js';

const FLASH_CSS =
  '@keyframes lamcounterflash{0%{transform:scale(1.18);filter:brightness(1.6)}35%{transform:scale(1)}50%{filter:brightness(1.35)}100%{filter:brightness(1)}}';

/**
 * "Call number" widget (see specs/14-counters.md): the counter's number, with the
 * label of whoever called it, and/or the call history. Updates in real time.
 */
export function CounterWidget({ props, active }: WidgetComponentProps<WidgetProps<'counter'>>) {
  const [ref, { w, h }] = useBoxSize<HTMLDivElement>();
  const env = useWidgetData(widgetDataSource({ widget: 'counter', props }));
  const { timezone } = useRenderEnv();
  const data = env?.data as CounterData | null | undefined;
  const value = data?.value ?? null;

  // New number: sound (if enabled) only when it goes up, not on first load.
  const previous = useRef<number | null>(null);
  useEffect(() => {
    const before = previous.current;
    previous.current = value;
    if (before !== null && value !== null && value > before && props.chime && active) playChime();
  }, [value, props.chime, active]);

  if (!props.counterId) {
    return (
      <WidgetBox style={props} boxRef={ref}>
        <WidgetMessage text={t('widgetRender.chooseCounter')} size={h * 0.08} />
      </WidgetBox>
    );
  }
  if (!data) {
    return (
      <WidgetBox style={props} boxRef={ref}>
        <WidgetMessage
          text={env?.error ? t('widgetRender.counterUnavailable') : t('common.loading')}
          size={h * 0.08}
        />
      </WidgetBox>
    );
  }

  const time = (at: number) =>
    new Intl.DateTimeFormat(locale(), {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
    }).format(at);
  const last = data.calls[0];
  // The label applies only if the last call is exactly the number shown.
  const label = props.showLabel && last && last.number === data.value ? last.label : null;
  const number = formatCounterNumber(data.value, props.digits);
  const horizontal = w >= h;

  const numberBlock = (bw: number, bh: number) => {
    const titleSize = props.title ? fitFont(bw, bh, 0.1, props.title.length, props.scale) : 0;
    const labelSize = label ? fitFont(bw, bh, 0.13, label.length, props.scale) : 0;
    const numberSize = fitFont(
      bw,
      bh - titleSize * 1.4 - labelSize * 1.4,
      0.9,
      Math.max(number.length, 2),
      props.scale,
    );
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          width: bw,
          height: bh,
          textAlign: 'center',
        }}
      >
        {props.title && (
          <div
            style={{
              fontSize: titleSize,
              opacity: 0.85,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
            }}
          >
            {props.title}
          </div>
        )}
        <div
          key={props.highlight ? data.value : undefined}
          style={{
            fontSize: numberSize,
            fontWeight: 800,
            lineHeight: 1,
            fontVariantNumeric: 'tabular-nums',
            animation: props.highlight && active ? 'lamcounterflash 2.4s ease-out' : undefined,
          }}
        >
          {number}
        </div>
        {label && (
          <div style={{ fontSize: labelSize, fontWeight: 700, marginTop: labelSize * 0.3 }}>
            {label}
          </div>
        )}
      </div>
    );
  };

  const historyBlock = (bw: number, bh: number) => {
    const rows = data.calls.slice(0, props.historyCount);
    const rowH = bh / (props.historyCount + (props.title && props.view === 'history' ? 1.2 : 0));
    const fs = Math.min(rowH * 0.5, bw / 12) * props.scale;
    return (
      <div
        style={{
          width: bw,
          height: bh,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-start',
          padding: `0 ${fs * 0.8}px`,
        }}
      >
        {props.title && props.view === 'history' && (
          <div
            style={{
              fontSize: fs * 0.9,
              opacity: 0.85,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              height: rowH * 1.2,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {props.title}
          </div>
        )}
        {rows.length === 0 && (
          <div
            style={{ fontSize: fs * 0.8, opacity: 0.6, textAlign: 'center', marginTop: rowH * 0.3 }}
          >
            {t('widgetRender.noCalls')}
          </div>
        )}
        {rows.map((c, i) => (
          <div
            key={`${c.at}-${c.number}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: fs * 0.6,
              height: rowH,
              fontSize: fs,
              borderTop: i ? '1px solid currentColor' : undefined,
              borderColor: 'rgba(255,255,255,0.18)',
              opacity: i === 0 ? 1 : 0.8,
              fontWeight: i === 0 ? 800 : 400,
            }}
          >
            <span
              style={{ minWidth: fs * 2.6, fontVariantNumeric: 'tabular-nums', fontWeight: 800 }}
            >
              {formatCounterNumber(c.number, props.digits)}
            </span>
            {props.showLabel && (
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  textAlign: 'left',
                }}
              >
                {c.label}
              </span>
            )}
            {props.showTime && (
              <span style={{ fontSize: fs * 0.7, opacity: 0.75 }}>{time(c.at)}</span>
            )}
          </div>
        ))}
      </div>
    );
  };

  return (
    <WidgetBox style={props} boxRef={ref} extra={{ flexDirection: horizontal ? 'row' : 'column' }}>
      <style>{FLASH_CSS}</style>
      {w > 0 &&
        h > 0 &&
        (props.view === 'number' ? (
          numberBlock(w, h)
        ) : props.view === 'history' ? (
          historyBlock(w, h * 0.96)
        ) : horizontal ? (
          <>
            {numberBlock(w * 0.55, h)}
            {historyBlock(w * 0.45, h * 0.9)}
          </>
        ) : (
          <>
            {numberBlock(w, h * 0.5)}
            {historyBlock(w, h * 0.48)}
          </>
        ))}
    </WidgetBox>
  );
}
