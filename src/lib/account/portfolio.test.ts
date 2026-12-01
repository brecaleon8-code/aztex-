import { describe, expect, it } from 'vitest';
import type { Position } from '@/types';
import { useWalletStore } from '@/stores/useWalletStore';
import { allocationParts, buildPortfolio, type PortfolioInput } from './portfolio';

const NOW = Date.UTC(2026, 11, 1, 12);
const pos = (p: Partial<Position>): Position => ({
  id: 'p1',
  symbol: 'ETH',
  side: 'Long',
  size: 1,
  entry: 3000,
  current: 3100,
  tp: 0,
  sl: 0,
  pnl: 100,
  tpHit: false,
  slHit: false,
  orderType: 'market',
  openedAt: NOW - 3_600_000,
  ...p,
});
const base = (over: Partial<PortfolioInput> = {}): PortfolioInput => ({
  cash: 10_000,
  holdings: {},
  basis: {},
  positions: [],
  marks: { BTC: { price: 60_000, change24h: 5 }, ETH: { price: 3100, change24h: -2 }, SOL: { price: 150, change24h: 0 } },
  stables: new Set(['USDT', 'USDC']),
  now: NOW,
  ...over,
});

describe('portfolio', () => {
  it('values cash, wallet crypto and positions by asset, largest first, shares adding up to 1', () => {
    const p = buildPortfolio(base({ holdings: { BTC: 0.5, USDC: 2000 }, basis: { BTC: 25_000 }, positions: [pos({})] }));
    expect(p.rows.map((r) => r.asset)).toEqual(['BTC', 'USDT', 'ETH', 'USDC']);
    const btc = p.rows[0];
    expect(btc.value).toBe(30_000);
    expect(btc.pnl).toBe(5000); // against what it cost on arrival
    const eth = p.rows.find((r) => r.asset === 'ETH')!;
    expect(eth.value).toBe(3100); // margin 3000 + unrealized 100
    expect(eth.position).toBe(1);
    expect(p.rows.find((r) => r.asset === 'USDC')!.price).toBe(1);
    expect(p.total).toBe(10_000 + 30_000 + 2000 + 3100);
    expect(p.rows.reduce((t, r) => t + r.share, 0)).toBeCloseTo(1, 10);
    expect(p.crypto).toBe(32_000);
    expect(p.inPositions).toBe(3100);
    expect(p.unrealized).toBe(100);
    expect(p.pnl).toBe(5000 + 100); // the rows' P/L: BTC against its cost, plus the ETH position
  });

  it('24h change: holdings move with the price; a position opened today counts from its entry; shorts gain when price falls', () => {
    // BTC +5% today: 0.5 BTC worth 30,000 now was worth 30,000 / 1.05 a day ago.
    const held = buildPortfolio(base({ cash: 0, holdings: { BTC: 0.5 } }));
    expect(held.dayChange).toBeCloseTo(30_000 - 30_000 / 1.05, 6);
    expect(held.dayChangePct).toBeCloseTo(5, 6);
    // Opened an hour ago: today's change is just its P/L.
    expect(buildPortfolio(base({ cash: 0, positions: [pos({})] })).dayChange).toBe(100);
    // A short held for two days while ETH fell 2%: it made money today.
    const short = buildPortfolio(base({ cash: 0, positions: [pos({ side: 'Short', pnl: -100, current: 3100, openedAt: NOW - 2 * 86_400_000 })] }));
    expect(short.dayChange).toBeGreaterThan(0);
    expect(short.rows[0].position).toBe(-1);
  });

  it('an unknown cost leaves P/L blank rather than guessing; an empty account has no rows', () => {
    expect(buildPortfolio(base({ holdings: { SOL: 10 } })).rows.find((r) => r.asset === 'SOL')!.pnl).toBeNull();
    const empty = buildPortfolio(base({ cash: 0 }));
    expect(empty.rows).toEqual([]);
    expect(empty.total).toBe(0);
    expect(empty.dayChangePct).toBe(0);
  });

  it('allocation bar: up to six parts, the tail folded into Other', () => {
    const rows = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((asset, i) => ({ asset, wallet: 0, position: 0, price: 1, change24h: 0, value: 70 - i * 10, dayChange: 0, share: (70 - i * 10) / 280, pnl: null }));
    expect(allocationParts(rows.slice(0, 6)).map((p) => p.asset)).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    const parts = allocationParts(rows);
    expect(parts.map((p) => p.asset)).toEqual(['A', 'B', 'C', 'D', 'E', 'Other']);
    expect(parts[5].value).toBe(20 + 10);
    expect(parts.reduce((t, p) => t + p.share, 0)).toBeCloseTo(1, 10);
  });

  it('the wallet keeps what each deposit cost, and selling part of a holding takes that part of its cost', () => {
    useWalletStore.setState({ holdings: {}, basis: {}, balance: 0 });
    const w = useWalletStore.getState();
    w.credit('SOL', 10, 100);
    w.credit('SOL', 10, 200);
    expect(useWalletStore.getState().basis.SOL).toBe(3000);
    useWalletStore.getState().convert('SOL', 5, 700);
    expect(useWalletStore.getState().basis.SOL).toBeCloseTo(3000 * 0.75, 6);
    useWalletStore.getState().convert('SOL', 15, 2100);
    expect(useWalletStore.getState().basis.SOL).toBeUndefined();
    // A deposit without a price makes the cost unknown, not wrong.
    useWalletStore.getState().credit('ADA', 100, 0.5);
    useWalletStore.getState().credit('ADA', 100);
    expect(useWalletStore.getState().basis.ADA).toBeUndefined();
    const cash = useWalletStore.getState().balance; // the two conversions' proceeds
    expect(cash).toBe(700 + 2100);
    useWalletStore.getState().credit('USDT', 50, 1);
    expect(useWalletStore.getState().balance).toBe(cash + 50);
    expect(useWalletStore.getState().basis.USDT).toBeUndefined();
  });
});
