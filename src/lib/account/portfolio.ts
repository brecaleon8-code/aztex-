import type { Position } from '@/types';

/** What a quote needs to value a holding: price and 24h change in percent (2.5 = +2.5%). */
export interface Mark {
  price: number;
  change24h: number;
}

export interface PortfolioInput {
  /** Free USDT. */
  cash: number;
  /** Crypto in the wallet (deposits), by symbol. */
  holdings: Record<string, number>;
  /** What each holding cost in USD when it arrived (missing for holdings from before it was tracked). */
  basis: Record<string, number>;
  positions: Position[];
  marks: Record<string, Mark>;
  /** Symbols valued at $1 (stablecoins). */
  stables: Set<string>;
  now: number;
}

export interface PortfolioRow {
  asset: string;
  /** Wallet quantity (deposits). */
  wallet: number;
  /** Net open position quantity: positive long, negative short. */
  position: number;
  price: number;
  /** 24h price change in percent; 0 for cash and stablecoins. */
  change24h: number;
  /** USD value: wallet at the price, plus each position's margin and unrealized P/L. */
  value: number;
  /** USD change over the last 24h (positions opened since then count from their entry). */
  dayChange: number;
  /** Share of the total (0–1). */
  share: number;
  /** Unrealized P/L in USD: positions, plus wallet holdings against their cost when known. */
  pnl: number | null;
}

export interface Portfolio {
  rows: PortfolioRow[];
  total: number;
  cash: number;
  crypto: number;
  inPositions: number;
  /** Open positions' unrealized P/L. */
  unrealized: number;
  /** P/L across the rows: positions, plus wallet crypto against its cost where known. */
  pnl: number;
  dayChange: number;
  /** 24h change as a percent of the value 24h ago. */
  dayChangePct: number;
}

const DAY = 86_400_000;

/**
 * Everything you hold, by asset, valued at the live price: USDT cash, wallet crypto, and open
 * positions (their margin plus unrealized P/L, filed under their asset). Largest first, cash
 * included. Pure, so the Account page, the Portfolio window and the tests agree.
 */
export function buildPortfolio(input: PortfolioInput): Portfolio {
  const { cash, holdings, basis, positions, marks, stables, now } = input;
  const by = new Map<string, PortfolioRow>();
  const row = (asset: string): PortfolioRow => {
    let r = by.get(asset);
    if (!r) {
      const stable = stables.has(asset);
      const m = marks[asset];
      r = { asset, wallet: 0, position: 0, price: stable ? 1 : (m?.price ?? 0), change24h: stable ? 0 : (m?.change24h ?? 0), value: 0, dayChange: 0, share: 0, pnl: null };
      by.set(asset, r);
    }
    return r;
  };
  // What moving from 24h ago to now did to `value` held all day: value × c / (1 + c).
  const dayMove = (value: number, pct: number) => (pct === 0 ? 0 : (value * (pct / 100)) / (1 + pct / 100));

  if (cash > 0) row('USDT').value += cash;
  for (const [asset, qty] of Object.entries(holdings)) {
    if (!(qty > 0)) continue;
    const r = row(asset);
    const v = qty * r.price;
    r.wallet += qty;
    r.value += v;
    r.dayChange += dayMove(v, r.change24h);
    if (basis[asset] != null) r.pnl = (r.pnl ?? 0) + v - basis[asset];
  }
  let inPositions = 0;
  let unrealized = 0;
  for (const p of positions) {
    const r = row(p.symbol);
    const margin = p.size * p.entry;
    const v = margin + p.pnl;
    const long = p.side === 'Long';
    r.position += long ? p.size : -p.size;
    r.value += v;
    r.pnl = (r.pnl ?? 0) + p.pnl;
    // Held all day: the day's move on the exposure (a short gains when price falls). Opened since: its P/L so far.
    r.dayChange += now - p.openedAt >= DAY ? (long ? 1 : -1) * dayMove(p.size * p.current, r.change24h) : p.pnl;
    inPositions += v;
    unrealized += p.pnl;
  }
  const rows = [...by.values()].filter((r) => r.value > 1e-9);
  const total = rows.reduce((t, r) => t + r.value, 0);
  for (const r of rows) r.share = total > 0 ? r.value / total : 0;
  rows.sort((a, b) => b.value - a.value);
  const dayChange = rows.reduce((t, r) => t + r.dayChange, 0);
  const crypto = rows.reduce((t, r) => t + (r.asset === 'USDT' ? 0 : r.wallet * r.price), 0);
  const before = total - dayChange;
  const pnl = rows.reduce((t, r) => t + (r.pnl ?? 0), 0);
  return { rows, total, cash: Math.max(0, cash), crypto, inPositions, unrealized, pnl, dayChange, dayChangePct: before > 0 ? (dayChange / before) * 100 : 0 };
}

/**
 * The allocation bar's parts: the largest `max - 1` assets, then everything else as "Other"
 * (only when there is more than one left to fold).
 */
export function allocationParts(rows: PortfolioRow[], max = 6): { asset: string; value: number; share: number }[] {
  if (rows.length <= max) return rows.map((r) => ({ asset: r.asset, value: r.value, share: r.share }));
  const head = rows.slice(0, max - 1);
  const tail = rows.slice(max - 1);
  return [
    ...head.map((r) => ({ asset: r.asset, value: r.value, share: r.share })),
    { asset: 'Other', value: tail.reduce((t, r) => t + r.value, 0), share: tail.reduce((t, r) => t + r.share, 0) },
  ];
}
