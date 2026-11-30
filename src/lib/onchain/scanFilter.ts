import type { ClassifiedTransfer, FlowKind } from './flows';
import type { NetworkId } from './types';
import { NETWORK } from './networks';

/**
 * What the scanner shows, and (separately) what you get notified about: which assets, which kinds
 * of activity, how large, on which network. Empty lists mean "any".
 */
export interface ScanFilter {
  assets: string[];
  kinds: FlowKind[];
  minUsd: number;
  network: NetworkId | '*';
}

/** Activity as people talk about it; each covers one or more flow kinds. */
export const ACTIVITIES: { id: string; label: string; kinds: FlowKind[] }[] = [
  { id: 'deposits', label: 'Exchange deposits', kinds: ['exchange_inflow'] },
  { id: 'withdrawals', label: 'Exchange withdrawals', kinds: ['exchange_outflow'] },
  { id: 'transfers', label: 'Wallet transfers', kinds: ['wallet_transfer'] },
  { id: 'mints', label: 'Mints & burns', kinds: ['mint', 'burn'] },
  { id: 'bridges', label: 'Bridges', kinds: ['bridge'] },
  { id: 'defi', label: 'DeFi', kinds: ['defi'] },
  { id: 'internal', label: 'Exchange internal', kinds: ['exchange_internal'] },
];

/** Assets that move on the monitored chains (wrapped tokens count as their underlying). */
export const SCAN_ASSETS = ['BTC', 'ETH', 'SOL', 'USDT', 'USDC', 'LINK', 'PEPE'];
export const SCAN_SIZES = [100_000, 250_000, 1_000_000, 5_000_000, 10_000_000, 25_000_000, 50_000_000];

export const DEFAULT_VIEW: ScanFilter = { assets: [], kinds: [], minUsd: 1_000_000, network: '*' };
export const DEFAULT_NOTIFY: ScanFilter = { assets: [], kinds: ['exchange_inflow', 'exchange_outflow'], minUsd: 10_000_000, network: '*' };

/** The asset a transfer counts as (WBTC → BTC, WETH → ETH). */
export const assetOf = (t: Pick<ClassifiedTransfer, 'token'>) => (t.token.priceSymbol && SCAN_ASSETS.includes(t.token.priceSymbol) ? t.token.priceSymbol : t.token.symbol);

export function matchesFilter(t: ClassifiedTransfer, f: ScanFilter): boolean {
  if (t.usd < f.minUsd) return false;
  if (f.network !== '*' && t.network !== f.network) return false;
  if (f.assets.length && !f.assets.includes(assetOf(t)) && !f.assets.includes(t.token.symbol)) return false;
  if (f.kinds.length && !f.kinds.includes(t.kind)) return false;
  return true;
}

/** An activity chip is on when all its kinds are selected. */
export const activityOn = (f: ScanFilter, id: string) => {
  const a = ACTIVITIES.find((x) => x.id === id);
  return !!a && a.kinds.every((k) => f.kinds.includes(k));
};

/** Toggles an activity chip's kinds in or out of the filter. */
export function toggleActivity(f: ScanFilter, id: string): FlowKind[] {
  const a = ACTIVITIES.find((x) => x.id === id);
  if (!a) return f.kinds;
  return activityOn(f, id) ? f.kinds.filter((k) => !a.kinds.includes(k)) : [...new Set([...f.kinds, ...a.kinds])];
}

export const toggleAsset = (f: ScanFilter, a: string) => (f.assets.includes(a) ? f.assets.filter((x) => x !== a) : [...f.assets, a]);

const usd = (v: number) => `$${v >= 1e6 ? `${+(v / 1e6).toFixed(1)}M` : `${+(v / 1e3).toFixed(0)}K`}`;
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** The filter in a sentence: "BTC exchange deposits of $10M or more on Bitcoin". */
export function describeFilter(f: ScanFilter): string {
  const assets = f.assets.length ? list(f.assets) : 'Any asset';
  const acts = ACTIVITIES.filter((a) => activityOn(f, a.id)).map((a) => a.label.toLowerCase());
  const what = f.kinds.length ? list(acts) || 'selected activity' : 'activity';
  const net = f.network === '*' ? '' : ` on ${NETWORK[f.network].name}`;
  return `${assets} ${what} of ${usd(f.minUsd)} or more${net}`;
}
