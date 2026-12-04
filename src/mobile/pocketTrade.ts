import { useMarketStore } from '@/stores/useMarketStore';
import { usePositionStore } from '@/stores/usePositionStore';
import { useWalletStore } from '@/stores/useWalletStore';
import { useExecutionStore } from '@/stores/useExecutionStore';
import { useFeeStore } from '@/stores/useFeeStore';
import { useOrderStore } from '@/stores/useOrderStore';
import { placeOrder } from '@/stores/trading';
import { toast } from '@/stores/useToastStore';
import { suggestedLevels } from '@/lib/trading/pnl';
import { feeFor } from '@/lib/account/fees';
import { fmtPrice, fmtQty, fmtUsd } from '@/lib/format';
import type { Side } from '@/types';
import { sellableQty } from './pocket';

/** What a phone trade did, for the done screen. */
export type PocketResult =
  | {
      ok: true;
      /** Coins bought, sold or shorted so far. */
      filled: number;
      /** Average price of what filled (null when nothing has yet). */
      avgPx: number | null;
      /** Part (or all) of it rests as an order at the set price. */
      pending: boolean;
      fee: number;
    }
  | { ok: false; error: string };

export interface Protection {
  sl: number;
  tp: number;
}

/**
 * Runs `place` and returns the order record it created. (placeOrder answers with the position's
 * id when the order opened one, so the record is found as the one that wasn't there before.)
 */
function placing<T extends { ok: boolean }>(symbol: string, place: () => T) {
  const before = new Set(useExecutionStore.getState().orders.map((o) => o.id));
  const r = place();
  const rec = useExecutionStore.getState().orders.find((o) => !before.has(o.id) && o.symbol === symbol && o.source === 'ticket');
  return { r, rec };
}

/**
 * Open a position of `qty` coins at the market, or at `limitPrice` or better: long to gain from a
 * rise, short to gain from a fall. With `protect`, the stop loss and take profit go in as live exit
 * orders; without, the usual levels are kept as alerts only.
 */
function pocketOpen(side: Side, symbol: string, qty: number, limitPrice: number | null, protect: Protection | null): PocketResult {
  const a = useMarketStore.getState().assets[symbol];
  if (!a) return { ok: false, error: `Unknown coin ${symbol}` };
  const lv = suggestedLevels(side, limitPrice ?? (side === 'Long' ? a.ask : a.bid));
  const { r, rec } = placing(symbol, () =>
    placeOrder({
      symbol,
      side,
      orderType: limitPrice != null ? 'limit' : 'market',
      size: qty,
      limitPrice: limitPrice ?? undefined,
      tif: 'GTC',
      tp: protect?.tp ?? lv.tp,
      sl: protect?.sl ?? lv.sl,
      bracket: !!protect,
      maxSlippageBps: useOrderStore.getState().maxSlippageBps,
      source: 'ticket',
    }),
  );
  if (!r.ok) return r;
  const filled = rec?.filledQty ?? 0;
  return { ok: true, filled, avgPx: rec?.avgPx ?? null, pending: filled < qty * 0.999, fee: rec?.fees ?? r.fee ?? 0 };
}

/** Buy `qty` coins (a long position). */
export const pocketBuy = (symbol: string, qty: number, limitPrice: number | null, protect: Protection | null) => pocketOpen('Long', symbol, qty, limitPrice, protect);

/**
 * Short `qty` coins: a position that gains when the price falls, with cash set aside as for a buy.
 * A set price shorts only at that price or higher.
 */
export const pocketShort = (symbol: string, qty: number, limitPrice: number | null, protect: Protection | null) => pocketOpen('Short', symbol, qty, limitPrice, protect);

/**
 * Sell `qty` coins: trading positions first (closed through the order book, at the market or at
 * `limitPrice`), then wallet coins (converted to USDT at the bid, market only).
 */
export function pocketSell(symbol: string, qty: number, limitPrice: number | null): PocketResult {
  const a = useMarketStore.getState().assets[symbol];
  if (!a) return { ok: false, error: `Unknown coin ${symbol}` };
  const { positions, closing } = usePositionStore.getState();
  const have = sellableQty(symbol, positions, useWalletStore.getState().holdings, closing);
  let left = Math.min(qty, limitPrice != null ? have.position : have.total);
  if (!(left > 0)) return { ok: false, error: limitPrice != null ? 'Only trading positions can be sold at a set price' : `No ${symbol} to sell` };
  let filled = 0;
  let notional = 0;
  let fee = 0;
  let pending = false;

  if (have.position > 0) {
    const q = Math.min(left, have.position);
    const lv = suggestedLevels('Short', limitPrice ?? a.bid);
    const { r, rec } = placing(symbol, () =>
      placeOrder({
        symbol,
        side: 'Short',
        orderType: limitPrice != null ? 'limit' : 'market',
        size: q,
        limitPrice: limitPrice ?? undefined,
        tif: 'GTC',
        tp: lv.tp,
        sl: lv.sl,
        reduceOnly: true,
        maxSlippageBps: useOrderStore.getState().maxSlippageBps,
        source: 'ticket',
      }),
    );
    if (!r.ok) return r;
    const f = rec?.filledQty ?? 0;
    filled += f;
    notional += f * (rec?.avgPx ?? 0);
    fee += rec?.fees ?? 0;
    pending = f < q * 0.999;
    left -= q;
  }

  if (left > 1e-12 && limitPrice == null) {
    const px = a.bid;
    const gross = left * px;
    const f = feeFor(gross, useFeeStore.getState().tier, 'taker');
    if (!useWalletStore.getState().convert(symbol, left, gross - f)) return filled > 0 ? done() : { ok: false, error: 'Not enough in the wallet' };
    toast({ kind: 'success', title: `Sold ${symbol} from the wallet`, detail: `${fmtQty(left)} ${symbol} @ ${fmtPrice(px)} = ${fmtUsd(gross - f)} USDT · fee ${fmtUsd(f)}` });
    filled += left;
    notional += gross;
    fee += f;
  }
  return done();

  function done(): PocketResult {
    return { ok: true, filled, avgPx: filled > 0 ? notional / filled : null, pending, fee };
  }
}
