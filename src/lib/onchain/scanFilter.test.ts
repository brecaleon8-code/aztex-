import { describe, expect, it } from 'vitest';
import { classifyTransfer } from './flows';
import { activityOn, describeFilter, DEFAULT_NOTIFY, matchesFilter, toggleActivity, type ScanFilter } from './scanFilter';
import { nativeToken, TOKENS } from './tokens';
import type { ChainTransfer } from './types';

const tx = (over: Partial<ChainTransfer> = {}): ChainTransfer => ({ id: 't1', network: 'bitcoin', hash: 'h', time: 0, token: nativeToken('bitcoin'), amount: 200, usd: 12_000_000, from: 'a', to: 'b', ...over });
const f = (over: Partial<ScanFilter> = {}): ScanFilter => ({ assets: [], kinds: [], minUsd: 1_000_000, network: '*', ...over });

describe('scanner filters', () => {
  it('match on asset, activity, size and network (empty lists mean any)', () => {
    const t = { ...classifyTransfer(tx()), kind: 'exchange_inflow' as const };
    expect(matchesFilter(t, f())).toBe(true);
    expect(matchesFilter(t, f({ assets: ['BTC'] }))).toBe(true);
    expect(matchesFilter(t, f({ assets: ['ETH'] }))).toBe(false);
    expect(matchesFilter(t, f({ kinds: ['exchange_inflow'] }))).toBe(true);
    expect(matchesFilter(t, f({ kinds: ['exchange_outflow'] }))).toBe(false);
    expect(matchesFilter(t, f({ minUsd: 25_000_000 }))).toBe(false);
    expect(matchesFilter(t, f({ network: 'ethereum' }))).toBe(false);
  });

  it('counts wrapped tokens as their underlying asset', () => {
    const wbtc = TOKENS.find((x) => x.symbol === 'WBTC')!;
    const t = classifyTransfer(tx({ network: wbtc.network, token: wbtc }));
    expect(matchesFilter(t, f({ assets: ['BTC'] }))).toBe(true);
  });

  it('toggles activity chips and says the filter in a sentence', () => {
    const k = toggleActivity(f(), 'mints');
    expect(k).toEqual(['mint', 'burn']);
    expect(activityOn(f({ kinds: k }), 'mints')).toBe(true);
    expect(toggleActivity(f({ kinds: k }), 'mints')).toEqual([]);
    expect(describeFilter(DEFAULT_NOTIFY)).toBe('Any asset exchange deposits and exchange withdrawals of $10M or more');
    expect(describeFilter(f({ assets: ['BTC'], kinds: ['exchange_inflow'], minUsd: 250_000, network: 'bitcoin' }))).toBe('BTC exchange deposits of $250K or more on Bitcoin');
  });
});
