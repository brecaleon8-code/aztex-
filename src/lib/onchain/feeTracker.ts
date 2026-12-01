import type { NetworkId } from './types';

/**
 * What one ordinary transaction costs on each network, from its fee rate: `units` of the fee unit's
 * resource times `scale` gives the cost in the native coin. Ethereum-style chains: a plain 21,000-gas
 * transfer (fee in gwei). Bitcoin: a typical 1-in / 2-out payment of about 140 vbytes (fee in
 * sat/vB). Solana: the fee is already per transaction. Tron: a USDT transfer, about 65,000 energy
 * (fee in sun per unit). Layer 2s show execution only (their L1 data fee is extra).
 */
export const TRANSFER: Record<NetworkId, { units: number; scale: number; native: string; what: string }> = {
  ethereum: { units: 21_000, scale: 1e-9, native: 'ETH', what: 'an ETH transfer' },
  arbitrum: { units: 21_000, scale: 1e-9, native: 'ETH', what: 'an ETH transfer (L2 execution)' },
  base: { units: 21_000, scale: 1e-9, native: 'ETH', what: 'an ETH transfer (L2 execution)' },
  polygon: { units: 21_000, scale: 1e-9, native: 'POL', what: 'a POL transfer' },
  bnb: { units: 21_000, scale: 1e-9, native: 'BNB', what: 'a BNB transfer' },
  bitcoin: { units: 140, scale: 1e-8, native: 'BTC', what: 'a typical payment (140 vB)' },
  solana: { units: 1, scale: 1, native: 'SOL', what: 'a transfer' },
  tron: { units: 65_000, scale: 1e-6, native: 'TRX', what: 'a USDT transfer' },
};

/** Prices for native coins the market feed does not carry (only used to size fee estimates). */
const FALLBACK_USD: Record<string, number> = { BNB: 560, TRX: 0.12, POL: 0.55 };
/** The market symbol a native coin trades under here. */
const MARKET_SYMBOL: Record<string, string> = { POL: 'MATIC' };

/** USD price of a network's native coin: the live market where there is one, else a nominal price. */
export function nativeUsd(network: NetworkId, prices: Record<string, { price: number } | undefined>): number {
  const coin = TRANSFER[network].native;
  return prices[MARKET_SYMBOL[coin] ?? coin]?.price ?? FALLBACK_USD[coin] ?? 0;
}

/** The cost of one ordinary transaction at fee rate `value`, in the native coin and in USD. */
export function transferCost(network: NetworkId, value: number, usdPerCoin: number): { native: number; usd: number } {
  const t = TRANSFER[network];
  const native = value * t.units * t.scale;
  return { native, usd: native * usdPerCoin };
}

export type FeeLevel = 'low' | 'normal' | 'busy' | 'spike';

/**
 * Where the latest fee sits against the recent median (the samples before it): under 80% is low,
 * up to +30% normal, up to double busy, and double or more a spike (the same line the fee-spike
 * alert uses).
 */
export function feeLevel(values: number[]): { last: number | null; median: number | null; change: number | null; level: FeeLevel } {
  const last = values.length ? values[values.length - 1] : null;
  const prior = values.slice(-61, -1).filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const median = prior.length ? (prior.length % 2 ? prior[(prior.length - 1) / 2] : (prior[prior.length / 2 - 1] + prior[prior.length / 2]) / 2) : null;
  if (last == null || !median) return { last, median, change: null, level: 'normal' };
  const ratio = last / median;
  const level: FeeLevel = ratio >= 2 ? 'spike' : ratio >= 1.3 ? 'busy' : ratio < 0.8 ? 'low' : 'normal';
  return { last, median, change: ratio - 1, level };
}

/** A fee rate for display: enough digits to read, none wasted. */
export function fmtFeeRate(v: number): string {
  if (!Number.isFinite(v)) return '—';
  if (v === 0) return '0';
  // Two significant figures in plain decimals (0.000018, not 1.8e-5).
  if (v < 1) return v.toFixed(Math.min(10, Math.max(2, 1 - Math.floor(Math.log10(v)))));
  if (v < 10) return v.toFixed(2);
  if (v < 100) return v.toFixed(1);
  return v.toFixed(0);
}

/** A small USD amount: cents normally, more digits under a cent so it never reads "$0.00". */
export function fmtFeeUsd(v: number): string {
  if (!Number.isFinite(v)) return '—';
  if (v >= 100) return `$${v.toFixed(0)}`;
  if (v >= 0.01) return `$${v.toFixed(2)}`;
  if (v > 0) return `$${v.toPrecision(1)}`;
  return '$0';
}

/** Trading fees you paid (positive) and rebates you earned (negative) within `ms` before `now`. */
export function feesWithin(log: { t: number; fee: number }[], now: number, ms: number): { paid: number; rebates: number } {
  let paid = 0;
  let rebates = 0;
  for (const e of log) {
    if (now - e.t > ms) continue;
    if (e.fee > 0) paid += e.fee;
    else rebates -= e.fee;
  }
  return { paid, rebates };
}
