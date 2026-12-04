import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Position } from '@/types';
import type { ClassifiedTransfer } from '@/lib/onchain/flows';
import type { NewsStory } from '@/lib/news/types';
import { useMarketStore } from '@/stores/useMarketStore';
import { usePositionStore } from '@/stores/usePositionStore';
import { useWalletStore, STARTING_BALANCE } from '@/stores/useWalletStore';
import { useFeeStore } from '@/stores/useFeeStore';
import { useExecutionStore } from '@/stores/useExecutionStore';
import { onPrices } from '@/stores/trading';
import { FEE_TIERS } from '@/lib/account/fees';
import { coinDecimals, dayLabel, exposuresOf, money, moneySigned, orderTitle, pointLabel, pressKey, seriesChange, sellableQty, timeAgo, toKeypad, valueSeries } from './pocket';
import { buildSignals } from './signals';
import { pocketBuy, pocketSell, pocketShort } from './pocketTrade';

const pos = (p: Partial<Position>): Position => ({ id: 'p1', symbol: 'BTC', side: 'Long', size: 1, entry: 100, current: 100, tp: 120, sl: 90, pnl: 0, tpHit: false, slHit: false, orderType: 'market', openedAt: 0, ...p });

describe('amount keypad', () => {
  const type = (keys: string, decimals = 2) => [...keys].reduce((v, k) => pressKey(v, (k === '<' ? 'back' : k) as never, decimals), '0');
  it('replaces the leading zero, takes one point and no more decimals than allowed', () => {
    expect(type('250')).toBe('250');
    expect(type('0.5')).toBe('0.5');
    expect(type('.5')).toBe('0.5');
    expect(type('1.2.3')).toBe('1.23');
    expect(type('9.999')).toBe('9.99');
    expect(type('7.', 0)).toBe('7');
  });
  it('deletes back to zero and caps the length', () => {
    expect(type('12<')).toBe('1');
    expect(type('1<<')).toBe('0');
    expect(type('9999999999999999')).toBe('999999999999');
  });
  it('shows numbers the way they would have been typed', () => {
    expect(toKeypad(250, 2)).toBe('250');
    expect(toKeypad(12.5, 2)).toBe('12.5');
    expect(toKeypad(0.0040021, 6)).toBe('0.004002');
    expect(toKeypad(0, 2)).toBe('0');
    expect(coinDecimals(62_000)).toBe(6);
    expect(coinDecimals(0.12)).toBe(1);
  });
});

describe('money and labels', () => {
  it('formats dollars with the sign in front', () => {
    expect(money(25_000)).toBe('$25,000.00');
    expect(money(-12.3)).toBe('-$12.30');
    expect(moneySigned(4)).toBe('+$4.00');
    expect(moneySigned(-4)).toBe('-$4.00');
  });
  it('changes over a series, days and times read like people say them', () => {
    expect(seriesChange([100, 90, 110])).toEqual({ abs: 10, pct: 10 });
    expect(seriesChange([5])).toEqual({ abs: 0, pct: 0 });
    const now = Date.UTC(2026, 11, 4, 15, 0);
    expect(dayLabel(now - 3_600_000, now)).toBe('Today');
    expect(dayLabel(now - 86_400_000, now)).toBe('Yesterday');
    expect(dayLabel(Date.UTC(2026, 10, 28, 9), now)).toBe('28 Nov');
    expect(timeAgo(now - 10_000, now)).toBe('Just now');
    expect(timeAgo(now - 5 * 60_000, now)).toBe('5 min ago');
    expect(timeAgo(now - 3 * 3_600_000, now)).toBe('3 h ago');
    expect(pointLabel(now, '1D')).toBe('15:00');
    expect(pointLabel(now, '1M')).toBe('4 Dec, 15:00');
    expect(pointLabel(now, '1Y')).toBe('4 Dec 2026');
  });
  it('orders become plain sentences; a sell that opens a position is a short', () => {
    const o = (side: 'Long' | 'Short', kind: 'market' | 'limit', filledQty: number, reduceOnly = false) => orderTitle({ side, kind, symbol: 'BTC', status: filledQty ? 'filled' : 'new', filledQty, reduceOnly });
    expect(o('Long', 'market', 1)).toBe('Bought BTC');
    expect(o('Short', 'market', 1, true)).toBe('Sold BTC');
    expect(o('Short', 'market', 1)).toBe('Shorted BTC');
    expect(o('Long', 'market', 1, true)).toBe('Bought back BTC');
    expect(o('Long', 'limit', 0)).toBe('Limit buy BTC');
    expect(o('Short', 'limit', 0)).toBe('Limit short BTC');
    expect(o('Short', 'limit', 0, true)).toBe('Limit sell BTC');
    expect(o('Long', 'limit', 2)).toBe('Bought BTC at a set price');
    expect(orderTitle({ side: 'Long', kind: 'close', symbol: 'ETH', status: 'filled', filledQty: 1, reduceOnly: true })).toBe('Closed ETH');
  });
});

describe('portfolio maths', () => {
  it('what can be sold: longs not already closing, plus wallet coins', () => {
    const ps = [pos({ id: 'a', size: 1 }), pos({ id: 'b', size: 2 }), pos({ id: 'c', side: 'Short', size: 5 }), pos({ id: 'd', symbol: 'ETH', size: 9 })];
    expect(sellableQty('BTC', ps, { BTC: 0.5 }, { b: true })).toEqual({ position: 1, wallet: 0.5, total: 1.5 });
  });
  it('the 24h line ends at today’s value and only moves a position from when it opened', () => {
    const now = 10 * 900_000;
    const sparks = { BTC: [80, 90, 100, 110] };
    // Wallet BTC held all day: value follows the price.
    expect(valueSeries(1_000, exposuresOf([], { BTC: 2 }), sparks, { BTC: 110 }, now)).toEqual([940, 960, 980, 1_000, 1_000]);
    // A position opened at the third point (entry 100) is flat before it.
    const opened = now - 900_000;
    const line = valueSeries(1_000, exposuresOf([pos({ size: 1, entry: 100, openedAt: opened })], {}), sparks, { BTC: 110 }, now);
    expect(line).toEqual([990, 990, 990, 1_000, 1_000]);
    // A short gains as the price falls.
    expect(valueSeries(1_000, [{ symbol: 'BTC', qty: -1 }], sparks, { BTC: 110 }, now)[0]).toBe(1_030);
    // Cash only: no line at all.
    expect(valueSeries(1_000, [], sparks, { BTC: 110 }, now)).toEqual([]);
  });
});

describe('signals', () => {
  const now = 1_000_000_000;
  const transfer = (id: string, symbol: string, usd: number, kind: ClassifiedTransfer['kind'] = 'exchange_inflow', age = 60_000) =>
    ({ id, network: 'bitcoin', hash: id, time: now - age, token: { network: 'bitcoin', symbol, name: symbol, address: '', decimals: 8, priceSymbol: symbol }, amount: usd / 100, usd, from: 'a', to: 'b', kind, fromLabel: null, toLabel: { name: 'Binance Hot' }, observed: '', inferred: null }) as unknown as ClassifiedTransfer;
  const story = (id: string, symbols: string[], impact: 1 | 2 | 3, age = 60_000) => ({ id, time: now - age, source: 'Wire', category: 'markets', symbols, headline: `Story ${id}`, impact, sentiment: 0 }) as unknown as NewsStory;

  it('leads with the day’s biggest mover, then the newest big flows and headlines, yours first', () => {
    const s = buildSignals({
      transfers: [transfer('t1', 'BTC', 5e6), transfer('t2', 'ETH', 9e6), transfer('small', 'BTC', 5e5), transfer('old', 'BTC', 9e7, 'exchange_inflow', 2 * 3_600_000), transfer('dw', 'BTC', 9e7, 'wallet_transfer')],
      stories: [story('n1', ['SOL'], 3), story('low', ['SOL'], 1)],
      changes: { BTC: 1.2, ETH: -6.5, SOL: 0.4 },
      focus: ['BTC'],
      now,
    });
    expect(s[0]).toMatchObject({ kind: 'mover', symbol: 'ETH', title: 'ETH is down 6.5% today' });
    const ids = s.map((x) => x.id);
    expect(ids).toEqual(expect.arrayContaining(['tx-t1', 'tx-t2', 'news-n1']));
    expect(ids).not.toContain('tx-small');
    expect(ids).not.toContain('tx-old');
    expect(ids).not.toContain('tx-dw');
    expect(ids).not.toContain('news-low');
  });
  it('no mover card on a quiet day', () => {
    expect(buildSignals({ transfers: [], stories: [], changes: { BTC: 0.3 }, focus: [], now })).toEqual([]);
  });
});

describe('phone trades', () => {
  const setBtc = (price: number) => {
    const a = useMarketStore.getState().assets.BTC;
    useMarketStore.setState({ selected: 'ETH', book: null, assets: { ...useMarketStore.getState().assets, BTC: { ...a, price, bid: price - 0.5, ask: price + 0.5 } } });
    onPrices();
  };
  beforeEach(() => {
    vi.useFakeTimers();
    useWalletStore.setState({ balance: STARTING_BALANCE, holdings: {}, basis: {} });
    useFeeStore.setState({ tier: 'standard', appliedCode: null, feesPaid: 0, rebatesEarned: 0 });
    usePositionStore.setState({ positions: [], workingOrders: [], stopOrders: [], algos: [], closing: {}, highlight: {}, pnlHistory: [], realized: 0 });
    useExecutionStore.setState({ orders: [], fills: [] });
    setBtc(100);
  });
  afterEach(() => vi.useRealTimers());

  it('a market buy fills at the ask and reports what it bought', () => {
    const r = pocketBuy('BTC', 2, null, null);
    expect(r).toMatchObject({ ok: true, filled: 2, avgPx: 100.5, pending: false });
    expect(r.ok && r.fee).toBeCloseTo(201 * FEE_TIERS.standard.taker);
    expect(usePositionStore.getState().positions).toHaveLength(1);
    expect(usePositionStore.getState().positions[0].bracket).toBeFalsy();
  });
  it('a set-price buy below the market waits as an order; with auto-sell its exits are live', () => {
    const r = pocketBuy('BTC', 1, 95, { sl: 90, tp: 120 });
    expect(r).toMatchObject({ ok: true, filled: 0, pending: true });
    expect(usePositionStore.getState().workingOrders[0]).toMatchObject({ limitPrice: 95, bracket: true, sl: 90, tp: 120 });
  });
  it('selling takes positions first, then wallet coins at the bid', () => {
    pocketBuy('BTC', 1, null, null);
    useWalletStore.setState({ holdings: { BTC: 2 } });
    const r = pocketSell('BTC', 2, null);
    expect(r).toMatchObject({ ok: true, filled: 2, pending: false });
    expect(usePositionStore.getState().positions).toHaveLength(0);
    expect(useWalletStore.getState().holdings.BTC).toBeCloseTo(1);
  });
  it('a short opens a position that gains as the price falls, with cash set aside and live exits', () => {
    const r = pocketShort('BTC', 2, null, { sl: 110, tp: 80 });
    expect(r).toMatchObject({ ok: true, filled: 2, avgPx: 99.5, pending: false });
    const p = usePositionStore.getState().positions[0];
    expect(p).toMatchObject({ side: 'Short', size: 2, entry: 99.5, sl: 110, tp: 80, bracket: true });
    expect(useWalletStore.getState().balance).toBeLessThan(STARTING_BALANCE - 199);
    setBtc(90);
    expect(usePositionStore.getState().positions[0].pnl).toBeGreaterThan(0);
    // Selling isn't a way to close it: there are no coins to sell.
    expect(pocketSell('BTC', 1, null)).toEqual({ ok: false, error: 'No BTC to sell' });
  });
  it('a set-price short above the market waits as an order', () => {
    const r = pocketShort('BTC', 1, 105, null);
    expect(r).toMatchObject({ ok: true, filled: 0, pending: true });
    expect(usePositionStore.getState().workingOrders[0]).toMatchObject({ side: 'Short', limitPrice: 105, bracket: false });
  });
  it('set-price sells only cover positions; nothing to sell is an error', () => {
    useWalletStore.setState({ holdings: { BTC: 2 } });
    expect(pocketSell('BTC', 1, 105)).toEqual({ ok: false, error: 'Only trading positions can be sold at a set price' });
    useWalletStore.setState({ holdings: {} });
    expect(pocketSell('BTC', 1, null)).toEqual({ ok: false, error: 'No BTC to sell' });
  });
});
