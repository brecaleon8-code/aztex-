import type { CSSProperties } from 'react';
import './pixel-mark.css';

/** Cells of the Aztex pixel X on its 5 × 5 grid, with the ring each sits on (corners 0 → centre 2). */
const X_CELLS = new Map<number, number>([
  [0, 0], [4, 0], [20, 0], [24, 0],
  [6, 1], [8, 1], [16, 1], [18, 1],
  [12, 2],
]);

/**
 * The Aztex pixel X: eight brand-green cells around a centre cell in the text colour. `animate`
 * lands the cells from the corners in over a faint grid (done screens, loading); `pulse` keeps them
 * cycling (work in progress).
 */
export function PixelMark({ size = 72, animate = false, pulse = false, testId }: { size?: number; animate?: boolean; pulse?: boolean; testId?: string }) {
  return (
    <span className={`pixel-mark ${animate ? 'animate' : ''} ${pulse ? 'pulse' : ''}`} style={{ '--s': `${size}px` } as CSSProperties} aria-hidden data-testid={testId}>
      {Array.from({ length: 25 }, (_, i) => {
        const ring = X_CELLS.get(i);
        return <i key={i} className={ring == null ? '' : ring === 2 ? 'on centre' : 'on'} style={ring == null ? undefined : ({ '--d': `${ring * 110}ms`, '--r': ring } as CSSProperties)} />;
      })}
    </span>
  );
}
