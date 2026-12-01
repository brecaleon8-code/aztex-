import { describe, expect, it } from 'vitest';
import { feeLevel, feesWithin, fmtFeeRate, fmtFeeUsd, nativeUsd, transferCost } from './feeTracker';

describe('fee tracker', () => {
  it('prices an ordinary transaction from the fee rate', () => {
    // 20 gwei × 21,000 gas = 0.00042 ETH; at $3,000 that is $1.26.
    const eth = transferCost('ethereum', 20, 3000);
    expect(eth.native).toBeCloseTo(0.00042, 12);
    expect(eth.usd).toBeCloseTo(1.26, 9);
    // 10 sat/vB × 140 vB = 1,400 sats = 0.000014 BTC.
    expect(transferCost('bitcoin', 10, 60_000).usd).toBeCloseTo(0.84, 9);
    // Solana quotes the fee per transaction already.
    expect(transferCost('solana', 0.00002, 150).usd).toBeCloseTo(0.003, 9);
    // Tron: a USDT transfer burns about 65,000 energy at 420 sun each = 27.3 TRX.
    expect(transferCost('tron', 420, 0.12).native).toBeCloseTo(27.3, 9);
  });

  it('values native coins at the live price, or a nominal one where the feed has none', () => {
    const prices = { ETH: { price: 3100 }, MATIC: { price: 0.5 } };
    expect(nativeUsd('base', prices)).toBe(3100);
    expect(nativeUsd('polygon', prices)).toBe(0.5); // POL trades as MATIC here
    expect(nativeUsd('bnb', prices)).toBe(560);
    expect(nativeUsd('bitcoin', prices)).toBe(0); // no price, no guess
  });

  it('reads how busy a network is against its recent median', () => {
    const calm = Array(30).fill(10);
    expect(feeLevel([...calm, 10.5]).level).toBe('normal');
    expect(feeLevel([...calm, 7]).level).toBe('low');
    expect(feeLevel([...calm, 15]).level).toBe('busy');
    const spike = feeLevel([...calm, 25]);
    expect(spike.level).toBe('spike');
    expect(spike.median).toBe(10);
    expect(spike.change).toBeCloseTo(1.5, 9);
    // Not enough history: no verdict, just the number.
    expect(feeLevel([12])).toEqual({ last: 12, median: null, change: null, level: 'normal' });
    expect(feeLevel([]).last).toBeNull();
  });

  it('adds up your trading fees and rebates over a window', () => {
    const now = 10 * 86_400_000;
    const log = [
      { t: now - 3 * 86_400_000, fee: 5 },
      { t: now - 3_600_000, fee: 1.5 },
      { t: now - 60_000, fee: -0.25 },
      { t: now - 1000, fee: 2 },
    ];
    expect(feesWithin(log, now, 86_400_000)).toEqual({ paid: 3.5, rebates: 0.25 });
    expect(feesWithin(log, now, 7 * 86_400_000)).toEqual({ paid: 8.5, rebates: 0.25 });
    expect(feesWithin([], now, 86_400_000)).toEqual({ paid: 0, rebates: 0 });
  });

  it('formats rates and small dollar amounts readably', () => {
    expect(fmtFeeRate(14.237)).toBe('14.2');
    expect(fmtFeeRate(420)).toBe('420');
    expect(fmtFeeRate(0.0123)).toBe('0.012');
    expect(fmtFeeRate(0.000018)).toBe('0.000018');
    expect(fmtFeeRate(0.98)).toBe('0.98');
    expect(fmtFeeUsd(1.234)).toBe('$1.23');
    expect(fmtFeeUsd(0.0031)).toBe('$0.003');
    expect(fmtFeeUsd(250)).toBe('$250');
  });
});
