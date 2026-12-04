import { useEffect, useMemo } from 'react';
import { useMarketStore, candlesKeyOf } from '@/stores/useMarketStore';
import { usePositionStore } from '@/stores/usePositionStore';
import { useWalletStore } from '@/stores/useWalletStore';
import { useDailyStore } from '@/stores/useDailyStore';
import { STABLES } from '@/stores/useHoldingsValue';
import { buildPortfolio, type Mark } from '@/lib/account/portfolio';
import { useSpark } from '@/modules/terminal/useSpark';
import { rangeSpec, type Range } from './pocket';

/** Everything the account holds, valued live (the same model as the desktop Portfolio). */
export function usePortfolio() {
  const balance = useWalletStore((s) => s.balance);
  const holdings = useWalletStore((s) => s.holdings);
  const basis = useWalletStore((s) => s.basis);
  const positions = usePositionStore((s) => s.positions);
  const assets = useMarketStore((s) => s.assets);
  return useMemo(() => {
    const marks: Record<string, Mark> = {};
    for (const [s, a] of Object.entries(assets)) marks[s] = { price: a.price, change24h: a.change24h };
    return buildPortfolio({ cash: balance, holdings, basis, positions, marks, stables: STABLES, now: Date.now() });
  }, [balance, holdings, basis, positions, assets]);
}

const STEP_15M = 15 * 60_000;

/**
 * Closing prices for a coin over a range, oldest first, ending at the live price, with each point's
 * time. The day comes from the 24h sparkline the feed already keeps; the year from daily history;
 * the rest from the chart feed (switched to this coin and the range's candle size).
 */
export function useRangeSeries(symbol: string, range: Range): { values: number[]; times: number[] } {
  const spec = rangeSpec(range);
  const spark = useSpark(symbol);
  const price = useMarketStore((s) => s.assets[symbol]?.price);
  const providerId = useMarketStore((s) => s.providerId);
  const key = candlesKeyOf(symbol, spec.tf, providerId);
  const candles = useMarketStore((s) => (s.candlesKey === key ? s.candles : null));
  const daily = useDailyStore((s) => s.bars[symbol]);

  useEffect(() => {
    if (range === '1D') return;
    if (range === '1Y') {
      useDailyStore.getState().want(symbol);
      return;
    }
    const m = useMarketStore.getState();
    m.select(symbol);
    if (m.timeframe !== spec.tf) m.setTimeframe(spec.tf);
  }, [symbol, range, spec.tf]);

  return useMemo(() => {
    if (range === '1D') {
      const now = Date.now();
      return { values: spark.values, times: spark.values.map((_, i) => now - (spark.values.length - 1 - i) * STEP_15M) };
    }
    const src = range === '1Y' ? daily : candles;
    if (!src?.length) return { values: [], times: [] };
    const tail = src.slice(-spec.bars);
    const values = tail.map((c) => c.close);
    const times = tail.map((c) => c.time);
    // The chart feed's last candle is the forming one; daily history isn't streamed, so the year
    // ends on the live price.
    if (range === '1Y' && price != null) {
      values.push(price);
      times.push(Date.now());
    }
    return { values, times };
  }, [range, spark.values, daily, candles, spec.bars, price]);
}
