import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

/**
 * The phone's price line: an area chart that fills its width, a dotted line at the starting value
 * and a live dot at the end. Drag across it (or hover with a mouse) to read any point: the parent
 * gets the index through `onScrub` and shows that value up top. Vertical drags still scroll the page.
 */
export function LineChart({ values, height = 210, minSpan = 0, onScrub, testId }: { values: number[]; height?: number; /** Smallest vertical range drawn, so tiny moves aren't blown up to fill the chart. */ minSpan?: number; onScrub?: (i: number | null) => void; testId?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const pressed = useRef(false);
  const gid = useId().replace(/:/g, '');

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A scrub point past the end of a shorter series (range change) is dropped.
  useEffect(() => {
    if (at != null && at >= values.length) {
      setAt(null);
      onScrub?.(null);
    }
  }, [values.length, at, onScrub]);

  const n = values.length;
  const ok = n >= 2 && w > 0;
  const lo0 = ok ? Math.min(...values) : 0;
  const hi0 = ok ? Math.max(...values) : 1;
  const widen = Math.max(0, minSpan - (hi0 - lo0)) / 2;
  const lo = lo0 - widen;
  const hi = hi0 + widen;
  const pad = (hi - lo) * 0.12 || Math.abs(hi) * 0.002 || 1;
  const top = 14;
  const bottom = 14;
  // Room at the right for the live dot's pulse.
  const x = (i: number) => (i / (n - 1)) * (w - 10);
  const y = (v: number) => top + (1 - (v - (lo - pad)) / (hi + pad - (lo - pad))) * (height - top - bottom);
  const up = ok ? values[n - 1] >= values[0] : true;

  const line = ok ? values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('') : '';
  const area = ok ? `${line}L${x(n - 1)},${height}L0,${height}Z` : '';

  const pick = (clientX: number) => {
    const el = box.current;
    if (!el || !ok) return;
    const r = el.getBoundingClientRect();
    const i = Math.max(0, Math.min(n - 1, Math.round(((clientX - r.left) / r.width) * (n - 1))));
    if (i !== at) {
      setAt(i);
      onScrub?.(i);
    }
  };
  const clear = () => {
    pressed.current = false;
    if (at != null) {
      setAt(null);
      onScrub?.(null);
    }
  };

  return (
    <div
      ref={box}
      className={`m-line ${up ? 'up' : 'down'} ${at != null ? 'scrubbing' : ''}`}
      style={{ height }}
      data-testid={testId}
      onPointerDown={(e) => {
        pressed.current = true;
        pick(e.clientX);
      }}
      onPointerMove={(e) => {
        if (pressed.current || e.pointerType === 'mouse') pick(e.clientX);
      }}
      onPointerUp={clear}
      onPointerCancel={clear}
      onPointerLeave={clear}
      role="img"
      aria-label={ok ? `Price line, ${up ? 'up' : 'down'} over the period` : 'Loading prices'}
    >
      {ok ? (
        <svg width={w} height={height} viewBox={`0 0 ${w} ${height}`}>
          <defs>
            <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" className="m-line-stop0" />
              <stop offset="1" className="m-line-stop1" />
            </linearGradient>
          </defs>
          <line className="m-line-base" x1={0} x2={w} y1={y(values[0])} y2={y(values[0])} />
          <path d={area} fill={`url(#${gid})`} />
          <path className="m-line-path" d={line} />
          {at != null ? (
            <g className="m-line-scrub">
              <line x1={x(at)} x2={x(at)} y1={0} y2={height} />
              <circle cx={x(at)} cy={y(values[at])} r={5} />
            </g>
          ) : (
            <g className="m-line-live" transform={`translate(${x(n - 1)},${y(values[n - 1])})`}>
              <circle className="ring" r={4} />
              <circle r={4} />
            </g>
          )}
        </svg>
      ) : (
        <div className="m-line-loading" aria-hidden />
      )}
    </div>
  );
}
