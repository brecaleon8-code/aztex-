import type { OrderRecord, Position, Timeframe } from '@/types';
import { priceDecimals } from '@/lib/format';

/**
 * Pure helpers for the phone app: chart ranges, the amount keypad, the portfolio's 24h line, coin
 * looks and plain-English order lines. No stores here, so the tests can pin the behaviour down.
 */

// ── Money ─────────────────────────────────────────────────────────────────────────────────────
/** "$25,000.00", "-$12.30". */
export function money(v: number, decimals = 2): string {
  if (!Number.isFinite(v)) return '—';
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return `${v < 0 ? '-' : ''}$${s}`;
}
/** "+$12.30", "-$4.00". */
export const moneySigned = (v: number, decimals = 2) => (v >= 0 ? '+' : '') + money(v, decimals);
/** A coin price in dollars at the precision its size needs: "$62,505.97", "$0.12431". */
export const priceUsd = (v: number) => money(v, priceDecimals(v));

// ── Chart ranges ──────────────────────────────────────────────────────────────────────────────
export type Range = '1H' | '1D' | '1W' | '1M' | '1Y';
export interface RangeSpec {
  id: Range;
  /** Candle size the range is drawn from. */
  tf: Timeframe;
  /** How many candles make up the range. */
  bars: number;
  /** What the change beside the price covers. */
  label: string;
}
export const RANGES: RangeSpec[] = [
  { id: '1H', tf: '1m', bars: 60, label: 'Past hour' },
  { id: '1D', tf: '15m', bars: 96, label: 'Past day' },
  { id: '1W', tf: '1h', bars: 168, label: 'Past week' },
  { id: '1M', tf: '4h', bars: 180, label: 'Past month' },
  { id: '1Y', tf: '1d', bars: 365, label: 'Past year' },
];
export const rangeSpec = (id: Range) => RANGES.find((r) => r.id === id) ?? RANGES[1];

/** First-to-last change of a series, in units and percent; zero for fewer than two points. */
export function seriesChange(values: number[]): { abs: number; pct: number } {
  if (values.length < 2) return { abs: 0, pct: 0 };
  const first = values[0];
  const last = values[values.length - 1];
  return { abs: last - first, pct: first !== 0 ? ((last - first) / first) * 100 : 0 };
}

// ── Amount keypad ─────────────────────────────────────────────────────────────────────────────
export type KeypadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | 'back';
export const KEYPAD: KeypadKey[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'];
const MAX_DIGITS = 12;

/**
 * One key press on the amount pad. The amount is kept as typed ("12.50" stays "12.50"); a leading
 * zero is replaced, a second point is ignored and no more than `decimals` places are taken.
 */
export function pressKey(value: string, key: KeypadKey, decimals: number): string {
  const v = value || '0';
  if (key === 'back') return v.length <= 1 ? '0' : v.slice(0, -1);
  if (key === '.') return decimals === 0 || v.includes('.') ? v : `${v}.`;
  const dot = v.indexOf('.');
  if (dot >= 0 && v.length - dot - 1 >= decimals) return v;
  if (v.replace('.', '').length >= MAX_DIGITS) return v;
  return v === '0' ? key : v + key;
}

/** A number as the keypad would show it: no trailing zeros beyond what `decimals` allows. */
export function toKeypad(n: number, decimals: number): string {
  if (!(n > 0)) return '0';
  const s = n.toFixed(decimals);
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

/** Decimals worth typing for a coin amount: more for expensive coins (0.00012 BTC), fewer for cheap ones. */
export function coinDecimals(price: number): number {
  if (price >= 10_000) return 6;
  if (price >= 100) return 4;
  if (price >= 1) return 3;
  return 1;
}

// ── Portfolio ─────────────────────────────────────────────────────────────────────────────────
/** What can be sold of `symbol`: long positions (not already closing) and coins in the wallet. */
export function sellableQty(symbol: string, positions: Position[], holdings: Record<string, number>, closing: Record<string, boolean> = {}) {
  const position = positions.filter((p) => p.symbol === symbol && p.side === 'Long' && !closing[p.id]).reduce((s, p) => s + p.size, 0);
  const wallet = Math.max(0, holdings[symbol] ?? 0);
  return { position, wallet, total: position + wallet };
}

/** One thing whose value moves with a coin's price: wallet coins, or a position (from when it opened). */
export interface Exposure {
  symbol: string;
  /** Coins held: positive long, negative short. */
  qty: number;
  /** Opened at (positions); before then it didn't move with the price. */
  since?: number;
  /** Price it was opened at (positions). */
  entry?: number;
}

/** Wallet coins (held all day, as far as the app knows) and each open position. */
export function exposuresOf(positions: Position[], holdings: Record<string, number>): Exposure[] {
  const out: Exposure[] = Object.entries(holdings)
    .filter(([, q]) => q > 0)
    .map(([symbol, qty]) => ({ symbol, qty }));
  for (const p of positions) out.push({ symbol: p.symbol, qty: p.side === 'Long' ? p.size : -p.size, since: p.openedAt, entry: p.entry });
  return out;
}

/**
 * The home screen's 24h line: the account's value through the last day, from today's value and
 * each coin's price history (`sparks`: closes `step` apart, the last one now). A position only
 * moves the line from when it was opened, so the line ends where "Today" says. Empty when
 * nothing moves with prices, so a cash-only account shows its welcome card instead of a flat line.
 */
export function valueSeries(total: number, exposures: Exposure[], sparks: Record<string, number[] | undefined>, prices: Record<string, number | undefined>, now: number, step = 15 * 60_000): number[] {
  const live = exposures.filter((e) => Math.abs(e.qty) > 1e-12 && (sparks[e.symbol]?.length ?? 0) > 1 && prices[e.symbol] != null);
  if (!live.length) return [];
  const n = Math.min(...live.map((e) => sparks[e.symbol]!.length));
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = now - (n - 1 - i) * step;
    let v = total;
    for (const e of live) {
      const series = sparks[e.symbol]!;
      const then = e.since != null && t < e.since ? (e.entry ?? prices[e.symbol]!) : series[series.length - n + i];
      v -= e.qty * (prices[e.symbol]! - then);
    }
    out.push(v);
  }
  out.push(total);
  return out;
}

// ── Coins ─────────────────────────────────────────────────────────────────────────────────────
/** Each coin's tile: a glyph and one of the five chart colours (never the up / down green and red). */
const LOOK: Record<string, { glyph: string; hue: 1 | 2 | 3 | 4 | 5 }> = {
  BTC: { glyph: '₿', hue: 2 },
  ETH: { glyph: 'Ξ', hue: 3 },
  SOL: { glyph: 'S', hue: 5 },
  XRP: { glyph: 'X', hue: 1 },
  DOGE: { glyph: 'Ð', hue: 4 },
  AVAX: { glyph: 'A', hue: 1 },
  LINK: { glyph: 'L', hue: 1 },
  ADA: { glyph: '₳', hue: 3 },
  MATIC: { glyph: 'M', hue: 3 },
  DOT: { glyph: 'D', hue: 5 },
  LTC: { glyph: 'Ł', hue: 4 },
  ATOM: { glyph: 'A', hue: 2 },
};
export function coinLook(symbol: string): { glyph: string; hue: number } {
  return LOOK[symbol] ?? { glyph: symbol.slice(0, 1), hue: 1 };
}

/** One or two plain sentences per coin for its page. */
export const ABOUT: Record<string, string> = {
  BTC: 'The first cryptocurrency, launched in 2009. Supply is capped at 21 million coins, and new ones are issued to miners on a fixed, halving schedule.',
  ETH: 'The network most smart contracts and DeFi apps run on. ETH pays for transactions and is staked to secure the chain.',
  SOL: 'A fast, low-fee blockchain built for high throughput, popular for trading apps, payments and NFTs.',
  XRP: 'The native coin of the XRP Ledger, designed for quick, cheap cross-border payments.',
  DOGE: 'Started as a joke in 2013 and became one of the most traded coins. There is no cap on its supply.',
  AVAX: 'The coin of Avalanche, a smart-contract platform that lets projects run their own connected chains.',
  LINK: 'Chainlink feeds real-world data, such as prices, to smart contracts. LINK pays the node operators who supply it.',
  ADA: 'The coin of Cardano, a proof-of-stake blockchain developed through peer-reviewed research.',
  MATIC: 'Polygon runs faster, cheaper networks alongside Ethereum. MATIC pays fees and secures them.',
  DOT: 'Polkadot connects many specialised chains, called parachains, that share its security.',
  LTC: 'One of the oldest coins, created in 2011 as a lighter, faster version of Bitcoin.',
  ATOM: 'The coin of the Cosmos Hub, the centre of a network of independent chains that can talk to each other.',
};

// ── Activity ──────────────────────────────────────────────────────────────────────────────────
const DAY = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Today", "Yesterday" or "3 Dec" (UTC, like the rest of the app's times). */
export function dayLabel(ms: number, now: number): string {
  const d = Math.floor(ms / DAY);
  const today = Math.floor(now / DAY);
  if (d === today) return 'Today';
  if (d === today - 1) return 'Yesterday';
  const date = new Date(ms);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}

/** A chart point's time, as precise as the range needs: "14:32", "3 Dec, 14:00", "3 Dec 2026". */
export function pointLabel(ms: number, range: Range): string {
  const d = new Date(ms);
  const hm = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  const day = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  if (range === '1H' || range === '1D') return hm;
  if (range === '1Y') return `${day} ${d.getUTCFullYear()}`;
  return `${day}, ${hm}`;
}

/** "Just now", "5 min ago", "2 h ago", "3 d ago". */
export function timeAgo(ms: number, now: number): string {
  const s = Math.max(0, now - ms) / 1000;
  if (s < 45) return 'Just now';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < DAY / 1000) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / (DAY / 1000))} d ago`;
}

/**
 * An order as a line people read: "Bought BTC", "Shorted ETH", "Bought back SOL", "Limit short BTC".
 * A sell that opens a position is a short; a buy that only reduces a short is buying it back.
 */
export function orderTitle(o: Pick<OrderRecord, 'side' | 'kind' | 'symbol' | 'status' | 'filledQty' | 'reduceOnly'>): string {
  const buy = o.side === 'Long';
  const done = o.filledQty > 0;
  const past = buy ? (o.reduceOnly ? 'Bought back' : 'Bought') : o.reduceOnly ? 'Sold' : 'Shorted';
  const verb = buy ? (o.reduceOnly ? 'buy back' : 'buy') : o.reduceOnly ? 'sell' : 'short';
  switch (o.kind) {
    case 'market':
      return done ? `${past} ${o.symbol}` : `${verb[0].toUpperCase()}${verb.slice(1)} ${o.symbol}`;
    case 'close':
      return `Closed ${o.symbol}`;
    case 'limit':
      return done ? `${past} ${o.symbol} at a set price` : `Limit ${verb} ${o.symbol}`;
    case 'stop':
      return `${buy ? 'Buy' : 'Short'} stop ${o.symbol}`;
    case 'take_profit':
      return `Take profit ${o.symbol}`;
    case 'stop_loss':
      return `Stop loss ${o.symbol}`;
    case 'twap':
      return `TWAP ${verb} ${o.symbol}`;
  }
}

/** Status words for orders that didn't simply fill. */
export function statusWord(status: OrderRecord['status']): string | null {
  switch (status) {
    case 'cancelled':
      return 'Cancelled';
    case 'rejected':
      return 'Rejected';
    case 'new':
      return 'Open';
    case 'partially_filled':
      return 'Part filled';
    default:
      return null;
  }
}
