import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, ChevronDown, Fuel } from 'lucide-react';
import { useOnchainStore } from '@/stores/useOnchainStore';
import { useMarketStore } from '@/stores/useMarketStore';
import { useFeeStore } from '@/stores/useFeeStore';
import { toast } from '@/stores/useToastStore';
import { NETWORK } from '@/lib/onchain/networks';
import { FEE_NETWORKS } from '@/lib/onchain/sim';
import { feeLevel, feesWithin, fmtFeeRate, fmtFeeUsd, nativeUsd, transferCost, TRANSFER, type FeeLevel } from '@/lib/onchain/feeTracker';
import { FEE_TIERS, fmtRate } from '@/lib/account/fees';
import { fmtUsd } from '@/lib/format';
import type { NetworkId } from '@/lib/onchain/types';
import { useNow } from '../NewsDock';
import { useDismiss } from './useDismiss';

/** The networks the strip itself shows; the panel lists them all. Solana's rate is tiny, so the strip shows what a transaction costs. */
const STRIP: NetworkId[] = ['ethereum', 'bitcoin', 'solana'];
const STRIP_IN_USD = new Set<NetworkId>(['solana']);
const SHORT: Partial<Record<NetworkId, string>> = { ethereum: 'ETH', bitcoin: 'BTC', solana: 'SOL' };
const LEVEL_LABEL: Record<FeeLevel, string> = { low: 'Low', normal: 'Normal', busy: 'Busy', spike: 'Spike' };
const DAY = 86_400_000;

interface Row {
  id: NetworkId;
  values: number[];
  last: number | null;
  change: number | null;
  level: FeeLevel;
  usd: number | null;
}

function useFeeRows(): Row[] {
  const fees = useOnchainStore((s) => s.fees);
  const assets = useMarketStore((s) => s.assets);
  return useMemo(
    () =>
      FEE_NETWORKS.map((id) => {
        const values = (fees[id] ?? []).map((x) => x.value);
        const lv = feeLevel(values);
        const px = nativeUsd(id, assets);
        return { id, values, last: lv.last, change: lv.change, level: lv.level, usd: lv.last != null && px > 0 ? transferCost(id, lv.last, px).usd : null };
      }),
    [fees, assets],
  );
}

/**
 * Fee tracker in the top bar: what it costs to move coins right now (Ethereum, Bitcoin, Solana,
 * flagged when a network is busy or spiking) and what you have paid in trading fees today. Click
 * for every network (rate, cost of an ordinary transaction, vs the recent median, a trend line,
 * a one-click spike alert) and your fee tier and totals.
 */
export function FeeTracker() {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const rows = useFeeRows();
  const log = useFeeStore((s) => s.log);
  useNow(30_000); // re-reads the last 24h as fees age out
  const now = Date.now();
  const today = feesWithin(log ?? [], now, DAY);
  const strip = rows.filter((r) => STRIP.includes(r.id));
  // A network off the strip that is congested: named, so you know where to look (spikes before busy).
  const off = rows.filter((r) => !STRIP.includes(r.id));
  const elsewhere = off.find((r) => r.level === 'spike') ?? off.find((r) => r.level === 'busy');

  return (
    <div ref={ref} className="st-pop fee-tracker" data-testid="fee-tracker">
      <button className={`ft-strip ${open ? 'open' : ''}`} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="dialog" title="Network fees and your trading fees" data-testid="fee-tracker-toggle">
        <Fuel size={13} className="ft-icon" />
        {strip.map((r) => (
          <span key={r.id} className="ft-cell" data-network={r.id} data-testid={`fee-${r.id}`}>
            <span className="ft-net">{SHORT[r.id]}</span>
            {STRIP_IN_USD.has(r.id) ? (
              <>
                <span className="num">{r.usd == null ? '—' : fmtFeeUsd(r.usd)}</span>
                <span className="ft-unit">/ tx</span>
              </>
            ) : (
              <>
                <span className="num">{r.last == null ? '—' : fmtFeeRate(r.last)}</span>
                <span className="ft-unit">{NETWORK[r.id].feeUnit}</span>
              </>
            )}
            {(r.level === 'busy' || r.level === 'spike') && <span className={`ft-flag ${r.level}`}>{r.level}</span>}
          </span>
        ))}
        {elsewhere && (
          <span className={`ft-flag ${elsewhere.level} ft-elsewhere`} title={`${NETWORK[elsewhere.id].name} fees are ${elsewhere.level === 'spike' ? 'spiking' : 'busy'}: open the tracker for details`} data-testid="fee-elsewhere">
            {NETWORK[elsewhere.id].short} {elsewhere.level}
          </span>
        )}
        <span className="ft-sep" aria-hidden />
        <span className="ft-cell ft-mine" data-testid="fee-mine">
          <span className="ft-net">Paid</span>
          <span className="num">{fmtUsd(today.paid)}</span>
          <span className="ft-unit">today</span>
        </span>
        <ChevronDown size={12} className="faint" />
      </button>
      {open && <FeePanel rows={rows} now={now} onClose={() => setOpen(false)} />}
    </div>
  );
}

function FeePanel({ rows, now, onClose }: { rows: Row[]; now: number; onClose: () => void }) {
  const navigate = useNavigate();
  const { tier, log, feesPaid, rebatesEarned } = useFeeStore();
  const t = FEE_TIERS[tier];
  const day = feesWithin(log ?? [], now, DAY);
  const week = feesWithin(log ?? [], now, 7 * DAY);
  return (
    <div className="menu ft-panel" role="dialog" aria-label="Fee tracker" data-testid="fee-panel">
      <div className="ft-head">
        <span className="ft-title">Network fees</span>
        <span className="faint">updates every 5s · simulated</span>
      </div>
      <div className="ft-table" role="table" aria-label="Network fees">
        <div className="ft-row ft-th" role="row">
          <span role="columnheader">Network</span>
          <span role="columnheader" className="r">
            Fee
          </span>
          <span role="columnheader" className="r" title="One ordinary transaction at this rate">
            Tx cost
          </span>
          <span role="columnheader" className="r" title="Against the median of the last few minutes">
            vs avg
          </span>
          <span role="columnheader">Last 5 min</span>
          <span role="columnheader" />
        </div>
        {rows.map((r) => (
          <div key={r.id} className="ft-row" role="row" data-testid="fee-row" data-network={r.id}>
            <span role="cell" className="ft-name">
              <i style={{ background: NETWORK[r.id].color }} aria-hidden />
              {NETWORK[r.id].short}
              {r.level !== 'normal' && <span className={`ft-flag ${r.level}`}>{LEVEL_LABEL[r.level]}</span>}
            </span>
            <span role="cell" className="r">
              <span className="num">{r.last == null ? '—' : fmtFeeRate(r.last)}</span> <span className="ft-unit">{NETWORK[r.id].feeUnit}</span>
            </span>
            <span role="cell" className="r num" title={`Cost of ${TRANSFER[r.id].what}`}>
              {r.usd == null ? '—' : fmtFeeUsd(r.usd)}
            </span>
            <span role="cell" className={`r num ${r.change == null ? 'faint' : r.change > 0.3 ? 'ft-up' : 'faint'}`}>
              {r.change == null ? '—' : `${r.change >= 0 ? '+' : '−'}${Math.abs(r.change * 100).toFixed(0)}%`}
            </span>
            <span role="cell">
              <Spark values={r.values.slice(-60)} />
            </span>
            <span role="cell" className="r">
              <button
                className="win-btn"
                title={`Alert me when ${NETWORK[r.id].short} fees double their recent average`}
                aria-label={`Fee spike alert for ${NETWORK[r.id].name}`}
                onClick={() => {
                  useOnchainStore.getState().addRule({ kind: 'fee_spike', network: r.id, mode: 'pct', value: 100 });
                  toast({ kind: 'success', title: 'Fee alert added', detail: `${NETWORK[r.id].name}: when fees double their recent average. It rings the bell.` });
                }}
                data-testid={`fee-alert-${r.id}`}
              >
                <Bell size={12} />
              </button>
            </span>
          </div>
        ))}
      </div>
      <p className="ft-note">Tx cost: a plain transfer (Bitcoin: a typical 140 vB payment; Tron: a USDT transfer). Layer 2s show execution only.</p>

      <div className="divider" />
      <div className="ft-head">
        <span className="ft-title">Your trading fees</span>
        <span className="ft-tier">
          {t.label} · maker {fmtRate(t.maker)} · taker {fmtRate(t.taker)}
        </span>
      </div>
      <div className="ft-mine-grid" data-testid="fee-mine-panel">
        <Figure label="Last 24h" value={fmtUsd(day.paid)} />
        <Figure label="Last 7 days" value={fmtUsd(week.paid)} />
        <Figure label="All time" value={fmtUsd(feesPaid)} />
        <Figure label="Rebates earned" value={fmtUsd(rebatesEarned)} cls={rebatesEarned > 0 ? 'ft-rebate' : ''} />
      </div>
      <button
        className="menu-item ft-link"
        onClick={() => {
          onClose();
          navigate('/account#fees');
        }}
        data-testid="fee-panel-account"
      >
        <span className="grow">Fee tier and partner codes on Account</span> →
      </button>
    </div>
  );
}

function Figure({ label, value, cls = '' }: { label: string; value: string; cls?: string }) {
  return (
    <span className="ft-fig">
      <span className="ft-fig-k">{label}</span>
      <span className={`num ft-fig-v ${cls}`}>{value} USDT</span>
    </span>
  );
}

/** Fee rate over the last few minutes: one thin line, scaled to its own range. */
function Spark({ values }: { values: number[] }) {
  const W = 84;
  const H = 18;
  if (values.length < 2) return <svg width={W} height={H} aria-hidden />;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * W).toFixed(1)},${(H - 2 - ((v - lo) / (hi - lo || 1)) * (H - 4)).toFixed(1)}`).join('');
  return (
    <svg width={W} height={H} className="ft-spark" aria-hidden>
      <path d={d} fill="none" stroke="var(--series)" strokeWidth={1.5} strokeLinejoin="round" />
    </svg>
  );
}
