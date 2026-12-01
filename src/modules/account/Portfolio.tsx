import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRightLeft, CandlestickChart, Plus } from 'lucide-react';
import { useWalletStore } from '@/stores/useWalletStore';
import { usePositionStore } from '@/stores/usePositionStore';
import { useMarketStore } from '@/stores/useMarketStore';
import { useFeeStore } from '@/stores/useFeeStore';
import { useUiStore } from '@/stores/useUiStore';
import { STABLES } from '@/stores/useHoldingsValue';
import { toast } from '@/stores/useToastStore';
import { ASSET_UNIVERSE } from '@/lib/mock/assets';
import { FEE_TIERS, feeFor, fmtRate } from '@/lib/account/fees';
import { allocationParts, buildPortfolio, type Portfolio, type PortfolioRow } from '@/lib/account/portfolio';
import { fmtPct, fmtPrice, fmtQty, fmtSigned, fmtUsd } from '@/lib/format';
import './portfolio.css';

const NAMES: Record<string, string> = { ...Object.fromEntries(ASSET_UNIVERSE.map((a) => [a.symbol, a.name])), USDT: 'Tether · cash', USDC: 'USD Coin' };
const SLOTS = 5;

/** Everything you hold, valued live (see buildPortfolio). */
export function usePortfolio(): Portfolio {
  const cash = useWalletStore((s) => s.balance);
  const holdings = useWalletStore((s) => s.holdings);
  const basis = useWalletStore((s) => s.basis);
  const positions = usePositionStore((s) => s.positions);
  const assets = useMarketStore((s) => s.assets);
  return useMemo(() => buildPortfolio({ cash, holdings, basis: basis ?? {}, positions, marks: assets, stables: STABLES, now: Date.now() }), [cash, holdings, basis, positions, assets]);
}

/**
 * Colour follows the asset, not its rank: an asset keeps its colour while it stays in the bar, and
 * one that joins takes a free colour (prices moving never repaint the others).
 */
const slotOf = new Map<string, number>();
function useSlots(assets: string[]): Record<string, number> {
  return useMemo(() => {
    const out: Record<string, number> = {};
    const used = new Set<number>();
    for (const a of assets) {
      const s = slotOf.get(a);
      if (s != null && !used.has(s)) {
        out[a] = s;
        used.add(s);
      }
    }
    for (const a of assets) {
      if (out[a] != null) continue;
      let s = 0;
      while (used.has(s) && s < SLOTS) s++;
      if (s >= SLOTS) continue;
      out[a] = s;
      used.add(s);
      slotOf.set(a, s);
    }
    return out;
  }, [assets.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
}
const swatch = (asset: string, slots: Record<string, number>) => (slots[asset] != null ? `var(--alloc-${slots[asset] + 1})` : 'var(--alloc-other)');

/**
 * The portfolio: total value and today's change, a thin allocation bar (one part per asset, the
 * smallest folded into Other), and every asset with its holding, price, 24h move, value, share and
 * P/L. `compact` is the board / dock window: fewer columns, no account actions.
 */
export function PortfolioView({ compact = false }: { compact?: boolean }) {
  const p = usePortfolio();
  const navigate = useNavigate();
  const tier = useFeeStore((s) => s.tier);
  const assets = useMarketStore((s) => s.assets);
  const [hl, setHl] = useState<string | null>(null);
  const parts = useMemo(() => allocationParts(p.rows), [p.rows]);
  const named = parts.filter((x) => x.asset !== 'Other').map((x) => x.asset);
  const slots = useSlots(named);
  const inBar = new Set(named);
  const t = FEE_TIERS[tier];

  const convert = (r: PortfolioRow) => {
    const px = STABLES.has(r.asset) ? 1 : assets[r.asset].bid;
    const gross = r.wallet * px;
    const fee = feeFor(gross, tier, 'taker');
    if (useWalletStore.getState().convert(r.asset, r.wallet, gross - fee))
      toast({ kind: 'success', title: `Converted ${r.asset} → USDT`, detail: `${fmtQty(r.wallet)} ${r.asset} @ ${fmtPrice(px)} = ${fmtUsd(gross - fee)} USDT · fee ${fmtUsd(fee)}` });
  };
  const trade = (asset: string) => {
    useMarketStore.getState().select(asset);
    navigate('/terminal');
  };
  const up = p.dayChange >= 0;

  return (
    <div className={`pf ${compact ? 'compact' : ''}`} data-testid={compact ? 'portfolio-window' : 'portfolio'}>
      <header className="pf-head" data-testid={compact ? undefined : 'balances'}>
        <div className="pf-main">
          <span className="pf-label">Portfolio value</span>
          <span className="pf-total mono" data-testid="pf-total">
            ${fmtUsd(p.total)}
          </span>
          <span className={`pf-day ${up ? 'up' : 'down'}`} data-testid="pf-day" title="Change over the last 24 hours at today's prices">
            {fmtSigned(p.dayChange)} ({fmtPct(p.dayChangePct)}) <span className="faint">24h</span>
          </span>
        </div>
        {!compact && (
          <div className="pf-stats">
            <Stat label="Cash" value={`${fmtUsd(p.cash)} USDT`} />
            <Stat label="Crypto" value={fmtUsd(p.crypto)} />
            <Stat label="In positions" value={fmtUsd(p.inPositions)} />
            <Stat label="Unrealized P/L" value={fmtSigned(p.pnl)} cls={p.pnl > 0 ? 'up' : p.pnl < 0 ? 'down' : ''} title="Open positions, plus wallet crypto against what it cost on arrival" />
          </div>
        )}
        {!compact && (
          <div className="ao-side">
            <a href="#fees" className={`ao-tier ${tier}`} title="Your fee tier: maker / taker" data-testid="tier-chip">
              {t.label} · {fmtRate(t.maker)} / {fmtRate(t.taker)}
            </a>
            <button className="btn primary" onClick={() => useUiStore.getState().openDeposit()} data-testid="acct-add-crypto">
              <Plus size={14} /> Add crypto
            </button>
          </div>
        )}
      </header>

      {parts.length > 0 && (
        <div className="pf-bar" role="img" aria-label={`Allocation: ${parts.map((x) => `${x.asset} ${(x.share * 100).toFixed(1)}%`).join(', ')}`} data-testid="pf-bar">
          {parts.map((x) => (
            <span
              key={x.asset}
              className={`pf-seg ${hl && hl !== x.asset ? 'dim' : ''}`}
              style={{ flexGrow: x.share, background: x.asset === 'Other' ? 'var(--alloc-other)' : swatch(x.asset, slots) }}
              onPointerEnter={() => setHl(x.asset)}
              onPointerLeave={() => setHl(null)}
              data-asset={x.asset}
            >
              {hl === x.asset && (
                <span className="pf-tip" role="tooltip">
                  <b>{x.asset}</b> <span className="mono">${fmtUsd(x.value)}</span> <span className="faint mono">{(x.share * 100).toFixed(1)}%</span>
                </span>
              )}
            </span>
          ))}
        </div>
      )}

      {p.rows.length === 0 ? (
        <p className="pf-empty">Nothing here yet. Add crypto or open a position and it shows up here.</p>
      ) : (
        <div className="pf-table" role="table" aria-label="Assets" data-testid="holdings">
          <div className="pf-row pf-th" role="row">
            <span role="columnheader">Asset</span>
            <span role="columnheader">Holding</span>
            <span role="columnheader" className="r pf-c-price">
              Price
            </span>
            <span role="columnheader" className="r">
              24h
            </span>
            <span role="columnheader" className="r">
              Value
            </span>
            <span role="columnheader" className="r">
              Share
            </span>
            <span role="columnheader" className="r pf-c-pnl">
              P/L
            </span>
            {!compact && <span role="columnheader" />}
          </div>
          {p.rows.map((r) => {
            const cash = r.asset === 'USDT';
            return (
              <div
                key={r.asset}
                role="row"
                className={`pf-row ${hl === r.asset || (hl === 'Other' && !inBar.has(r.asset)) ? 'hl' : ''}`}
                onPointerEnter={() => setHl(inBar.has(r.asset) ? r.asset : 'Other')}
                onPointerLeave={() => setHl(null)}
                data-testid={`holding-${r.asset}`}
              >
                <span role="cell" className="pf-asset">
                  <i className="pf-sw" style={{ background: inBar.has(r.asset) ? swatch(r.asset, slots) : 'var(--alloc-other)' }} aria-hidden />
                  <b>{r.asset}</b>
                  <span className="faint pf-name">{NAMES[r.asset] ?? ''}</span>
                </span>
                <span role="cell" className="pf-hold">
                  {cash ? (
                    <span className="mono">{fmtUsd(r.value)}</span>
                  ) : (
                    <>
                      {r.wallet > 0 && <span className="mono">{fmtQty(r.wallet)}</span>}
                      {r.position !== 0 && (
                        <span className={`pf-tag ${r.position > 0 ? 'long' : 'short'}`} title="Open position">
                          {r.position > 0 ? 'Long' : 'Short'} {fmtQty(Math.abs(r.position))}
                        </span>
                      )}
                    </>
                  )}
                </span>
                <span role="cell" className="r mono pf-c-price">
                  {STABLES.has(r.asset) ? '1.00' : fmtPrice(r.price)}
                </span>
                <span role="cell" className={`r mono ${r.change24h > 0 ? 'up' : r.change24h < 0 ? 'down' : 'faint'}`}>
                  {STABLES.has(r.asset) ? '—' : fmtPct(r.change24h)}
                </span>
                <span role="cell" className="r mono pf-val">
                  {fmtUsd(r.value)}
                </span>
                <span role="cell" className="r mono faint pf-share">
                  {(r.share * 100).toFixed(1)}%
                </span>
                <span role="cell" className={`r mono pf-c-pnl ${r.pnl == null ? 'faint' : r.pnl > 0 ? 'up' : r.pnl < 0 ? 'down' : ''}`} title={r.pnl == null ? (cash ? '' : 'Cost unknown: deposited before costs were tracked') : 'Unrealized: positions, and wallet crypto against what it cost on arrival'}>
                  {r.pnl == null ? '—' : fmtSigned(r.pnl)}
                </span>
                {!compact && (
                  <span role="cell" className="pf-act">
                    {r.wallet > 0 && !cash && (
                      <button className="btn sm ghost" onClick={() => convert(r)} title={`Sell at the bid into USDT (taker ${fmtRate(FEE_TIERS[tier].taker)})`} data-testid={`pf-convert-${r.asset}`}>
                        <ArrowRightLeft size={12} /> Convert
                      </button>
                    )}
                    {!STABLES.has(r.asset) && (
                      <button className="btn sm ghost" onClick={() => trade(r.asset)} title={`Open ${r.asset} on the terminal`} data-testid={`pf-trade-${r.asset}`}>
                        <CandlestickChart size={12} /> Trade
                      </button>
                    )}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, cls = '', title }: { label: string; value: string; cls?: string; title?: string }) {
  return (
    <span className="pf-stat" title={title}>
      <span className="pf-label">{label}</span>
      <span className={`mono ${cls}`}>{value}</span>
    </span>
  );
}

/** The portfolio as a window for the board or a docked layout. */
export function PortfolioWindow() {
  return (
    <div className="pf-win">
      <PortfolioView compact />
    </div>
  );
}
