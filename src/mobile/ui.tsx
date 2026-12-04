import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { coinLook } from './pocket';

/** A coin's tile: its glyph on a soft square in one of the chart colours. */
export function CoinIcon({ symbol, size = 40 }: { symbol: string; size?: number }) {
  const { glyph, hue } = coinLook(symbol);
  return (
    <span className="m-coin" data-hue={hue} style={{ '--s': `${size}px` } as CSSProperties} aria-hidden>
      {glyph}
    </span>
  );
}

/** Tiny line of recent prices, tinted by direction. */
export function Sparkline({ values, width = 64, height = 28 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <span className="m-spark empty" style={{ width, height }} />;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const span = hi - lo || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * width).toFixed(1)},${(height - 2 - ((v - lo) / span) * (height - 4)).toFixed(1)}`).join(' ');
  const up = values[values.length - 1] >= values[0];
  return (
    <svg className={`m-spark ${up ? 'up' : 'down'}`} width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden>
      <polyline points={pts} fill="none" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** "▲ 2.31%" in the up colour, "▼ 0.80%" in the down colour; `pill` puts it on a soft chip. */
export function Change({ pct, abs, pill, testId }: { pct: number; abs?: string; pill?: boolean; testId?: string }) {
  const flat = Math.abs(pct) < 0.005;
  const up = pct >= 0;
  return (
    <span className={`m-chg ${flat ? 'flat' : up ? 'up' : 'down'} ${pill ? 'pill' : ''}`} data-testid={testId}>
      {!flat && <i aria-hidden>{up ? '▲' : '▼'}</i>}
      {abs && <span>{abs}</span>}
      <span>{abs ? `(${Math.abs(pct).toFixed(2)}%)` : `${Math.abs(pct).toFixed(2)}%`}</span>
    </span>
  );
}

/** The Aztex pixel X on its 5 × 5 grid. Animated, its cells land from the corners in. */
const X_CELLS = new Map<number, number>([
  [0, 0], [4, 0], [20, 0], [24, 0],
  [6, 1], [8, 1], [16, 1], [18, 1],
  [12, 2],
]);
export function PixelMark({ size = 72, animate = false, testId }: { size?: number; animate?: boolean; testId?: string }) {
  return (
    <span className={`m-pixel ${animate ? 'animate' : ''}`} style={{ '--s': `${size}px` } as CSSProperties} aria-hidden data-testid={testId}>
      {Array.from({ length: 25 }, (_, i) => {
        const ring = X_CELLS.get(i);
        return <i key={i} className={ring == null ? '' : ring === 2 ? 'on centre' : 'on'} style={ring == null ? undefined : ({ '--d': `${ring * 110}ms` } as CSSProperties)} />;
      })}
    </span>
  );
}

/**
 * Press and hold to confirm. The fill steps across in pixel blocks; letting go early cancels.
 * Keyboard users hold Enter or Space the same way.
 */
export function HoldButton({ label, onConfirm, tone = 'go', ms = 650, disabled, testId }: { label: string; onConfirm: () => void; tone?: 'go' | 'neutral'; ms?: number; disabled?: boolean; testId?: string }) {
  const [phase, setPhase] = useState<'idle' | 'holding' | 'early' | 'done'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const confirm = useRef(onConfirm);
  confirm.current = onConfirm;
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const start = () => {
    if (disabled || phase === 'done' || phase === 'holding') return;
    setPhase('holding');
    timer.current = setTimeout(() => {
      timer.current = null;
      setPhase('done');
      navigator.vibrate?.(14);
      confirm.current();
    }, ms);
  };
  const stop = () => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    setPhase('early');
  };
  return (
    <button
      type="button"
      className={`m-hold ${tone} ${phase}`}
      style={{ '--hold': `${ms}ms` } as CSSProperties}
      disabled={disabled}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        start();
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
          e.preventDefault();
          start();
        }
      }}
      onKeyUp={(e) => (e.key === 'Enter' || e.key === ' ') && stop()}
      aria-label={label}
      aria-describedby={testId ? `${testId}-hint` : undefined}
      data-testid={testId}
    >
      <span className="m-hold-fill" aria-hidden />
      <span className="m-hold-label">{phase === 'early' ? 'Keep holding to confirm' : label}</span>
      {testId && (
        <span id={`${testId}-hint`} hidden>
          Press and hold to confirm
        </span>
      )}
    </button>
  );
}
