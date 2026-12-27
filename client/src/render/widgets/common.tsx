import type { CSSProperties, ReactNode, Ref } from 'react';
import { FONTS } from './layout.js';

export interface StyleProps {
  fontFamily: 'Nunito' | 'system-ui' | 'Georgia' | 'monospace';
  color: string;
  background: string;
  align: 'left' | 'center' | 'right';
  scale: number;
}

/** A widget's container: fills the box and applies the common style properties. */
export function WidgetBox({
  style,
  boxRef,
  children,
  extra,
}: {
  style: StyleProps;
  boxRef: Ref<HTMLDivElement>;
  children: ReactNode;
  extra?: CSSProperties;
}) {
  return (
    <div
      ref={boxRef}
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        alignItems:
          style.align === 'left' ? 'flex-start' : style.align === 'right' ? 'flex-end' : 'center',
        textAlign: style.align,
        color: style.color,
        background: style.background,
        fontFamily: FONTS[style.fontFamily],
        lineHeight: 1.15,
        ...extra,
      }}
    >
      {children}
    </div>
  );
}

/** Discreet message when the widget is not configured or the data is not available. */
export function WidgetMessage({ text, size }: { text: string; size: number }) {
  return <div style={{ fontSize: Math.max(14, size), opacity: 0.6, padding: '0 5%' }}>{text}</div>;
}

/** Text scrolling horizontally at constant speed (px/s), continuously. */
export function Ticker({
  text,
  fontSize,
  speed,
  active,
}: {
  text: string;
  fontSize: number;
  speed: number;
  active: boolean;
}) {
  // The string is repeated twice: when the first one leaves, the second is in its place.
  const id = `t${Math.abs(hash(text))}`;
  const approxWidth = text.length * fontSize * 0.55 + fontSize * 2;
  const duration = Math.max(2, approxWidth / Math.max(speed, 1));
  return (
    <div style={{ width: '100%', overflow: 'hidden', whiteSpace: 'nowrap' }}>
      <style>{`@keyframes ${id}{from{transform:translateX(0)}to{transform:translateX(-50%)}}`}</style>
      <div
        style={{
          display: 'inline-block',
          fontSize,
          animation: `${id} ${duration}s linear infinite`,
          animationPlayState: active ? 'running' : 'paused',
          willChange: 'transform',
        }}
      >
        <span style={{ paddingRight: fontSize * 2 }}>{text}</span>
        <span style={{ paddingRight: fontSize * 2 }}>{text}</span>
      </div>
    </div>
  );
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h;
}
