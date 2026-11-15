import type { CSSProperties, ReactNode, Ref } from 'react';

export interface StyleProps {
  fontFamily: 'Nunito' | 'system-ui' | 'Georgia' | 'monospace';
  color: string;
  background: string;
  align: 'left' | 'center' | 'right';
  scale: number;
}

const FONTS: Record<StyleProps['fontFamily'], string> = {
  Nunito: 'Nunito, system-ui, sans-serif',
  'system-ui': 'system-ui, -apple-system, "Segoe UI", sans-serif',
  Georgia: 'Georgia, "Times New Roman", serif',
  monospace: 'ui-monospace, "SF Mono", Menlo, monospace',
};

/** Contenitore di un widget: riempie il riquadro e applica le proprietà di stile comuni. */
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

/** Messaggio discreto quando il widget non è configurato o i dati non sono disponibili. */
export function WidgetMessage({ text, size }: { text: string; size: number }) {
  return <div style={{ fontSize: Math.max(14, size), opacity: 0.6, padding: '0 5%' }}>{text}</div>;
}

/** Testo che scorre orizzontalmente a velocità costante (px/s), in continuo. */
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
  // La stringa è ripetuta due volte: quando la prima esce, la seconda è al suo posto.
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
