import { useMemo, useState } from 'react';
import { Panel } from '@/components/ui/Panel';
import { useOnchainStore } from '@/stores/useOnchainStore';
import { useThemeStore } from '@/stores/useThemeStore';
import { exchangeNetflow } from '@/lib/onchain/flows';
import { fmtTime } from '@/lib/format';
import { fmtUsdShort } from './common';

const ASSETS = ['*', 'BTC', 'ETH', 'USDT', 'USDC', 'SOL', 'LINK', 'PEPE'];

/** Exchange netflow per 5-minute bucket (last hour): inflow up, outflow down — two hues, one axis. */
export function NetflowChart() {
  const all = useOnchainStore((s) => s.transfers);
  const { bull, bear } = useThemeStore((s) => s.colors);
  const [asset, setAsset] = useState('*');
  const [hover, setHover] = useState<number | null>(null);
  const BUCKET = 300_000;
  const N = 12;
  const buckets = useMemo(() => exchangeNetflow(all, Date.now(), BUCKET, N, asset === '*' ? undefined : asset), [all, asset]);
  const W = 420;
  const H = 150;
  const PAD_T = 12;
  const PAD_B = 18;
  const mid = PAD_T + (H - PAD_T - PAD_B) / 2;
  const max = Math.max(1, ...buckets.map((b) => Math.max(b.inflow, b.outflow)));
  const half = (H - PAD_T - PAD_B) / 2 - 2;
  const slot = W / N;
  const bw = Math.max(4, slot - 6);
  const totIn = buckets.reduce((s, b) => s + b.inflow, 0);
  const totOut = buckets.reduce((s, b) => s + b.outflow, 0);
  const hb = hover != null ? buckets[hover] : null;
  return (
    <Panel
      title="Exchange netflow"
      sub="last hour · 5-min buckets"
      testId="oc-netflow"
      actions={
        <select className="input oc-select" value={asset} onChange={(e) => setAsset(e.target.value)} aria-label="Netflow asset">
          {ASSETS.map((a) => (
            <option key={a} value={a}>
              {a === '*' ? 'All assets' : a}
            </option>
          ))}
        </select>
      }
    >
      <div className="oc-legend">
        <span>
          <i style={{ background: bear }} /> Inflow to exchanges <b className="num">{fmtUsdShort(totIn)}</b>
        </span>
        <span>
          <i style={{ background: bull }} /> Outflow from exchanges <b className="num">{fmtUsdShort(totOut)}</b>
        </span>
        <span className="faint">
          Net <b className="num">{fmtUsdShort(totIn - totOut)}</b>
        </span>
      </div>
      <div className="oc-chart-wrap" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" role="img" aria-label="Exchange inflow and outflow per 5 minutes">
          <line x1={0} x2={W} y1={mid} y2={mid} className="oc-axis" />
          {buckets.map((b, i) => {
            const x = i * slot + (slot - bw) / 2;
            const hi = (b.inflow / max) * half;
            const ho = (b.outflow / max) * half;
            return (
              <g key={b.start} onMouseEnter={() => setHover(i)} className={hover === i ? 'oc-bar-hover' : undefined}>
                <rect x={i * slot} y={0} width={slot} height={H} fill="transparent" />
                {hi > 0 && <path d={roundTop(x, mid - 1, bw, hi)} fill={bear} />}
                {ho > 0 && <path d={roundBottom(x, mid + 1, bw, ho)} fill={bull} />}
              </g>
            );
          })}
          <text x={2} y={H - 4} className="oc-axis-text">
            {fmtTime(buckets[0].start, false)}
          </text>
          <text x={W - 2} y={H - 4} className="oc-axis-text" textAnchor="end">
            now
          </text>
          <text x={W - 2} y={PAD_T - 2} className="oc-axis-text" textAnchor="end">
            {fmtUsdShort(max)}
          </text>
        </svg>
        {hb && (
          <div className="oc-tip" style={{ left: `${((hover! + 0.5) / N) * 100}%` }} data-testid="oc-netflow-tip">
            <b>{fmtTime(hb.start, false)}</b>
            <span>In {fmtUsdShort(hb.inflow)}</span>
            <span>Out {fmtUsdShort(hb.outflow)}</span>
            <span>Net {fmtUsdShort(hb.net)}</span>
          </div>
        )}
      </div>
      <p className="faint oc-fineprint">Observed transfers to and from labelled exchange wallets. Exchange balances also move for internal reasons, so netflow is a signal, not a trade count.</p>
    </Panel>
  );
}

/** Bar rising from a baseline with a 4px rounded data-end. */
function roundTop(x: number, base: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${base}V${base - h + r}Q${x},${base - h} ${x + r},${base - h}H${x + w - r}Q${x + w},${base - h} ${x + w},${base - h + r}V${base}Z`;
}
function roundBottom(x: number, base: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${base}V${base + h - r}Q${x},${base + h} ${x + r},${base + h}H${x + w - r}Q${x + w},${base + h} ${x + w},${base + h - r}V${base}Z`;
}
