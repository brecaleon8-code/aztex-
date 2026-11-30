import type { ClassifiedTransfer, FlowKind } from './flows';
import { NETWORK } from './networks';
import type { TransferSnap } from '@/stores/useNotificationStore';

const amount = (v: number) => {
  const a = Math.abs(v);
  if (a >= 1e9) return `${+(v / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${+(v / 1e6).toFixed(2)}M`;
  if (a >= 1e3) return `${+(v / 1e3).toFixed(1)}K`;
  return v.toLocaleString('en-US', { maximumFractionDigits: a >= 1 ? 2 : 4 });
};
const usd = (v: number) => `$${v >= 1e9 ? `${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : `${(v / 1e3).toFixed(0)}K`}`;

const PHRASE: Record<FlowKind, (t: TransferSnap) => string> = {
  exchange_inflow: (t) => `deposited to ${t.toName ?? 'an exchange'}`,
  exchange_outflow: (t) => `withdrawn from ${t.fromName ?? 'an exchange'}`,
  exchange_internal: (t) => `moved within ${t.fromName ?? 'an exchange'}`,
  mint: () => 'minted',
  burn: () => 'burned',
  bridge: () => 'bridged to another chain',
  defi: () => 'moved through DeFi',
  wallet_transfer: () => 'moved between wallets',
};

/** A transfer in words: "212 BTC deposited to Binance Hot" · "$13.4M on Bitcoin". */
export function snapNotice(t: TransferSnap): { title: string; detail: string } {
  return { title: `${amount(t.amount)} ${t.symbol} ${PHRASE[t.kind](t)}`, detail: `${usd(t.usd)} on ${NETWORK[t.network].name}` };
}

export const transferNotice = (t: ClassifiedTransfer) => snapNotice(snapTransfer(t));

export function snapTransfer(t: ClassifiedTransfer): TransferSnap {
  return {
    id: t.id,
    network: t.network,
    hash: t.hash,
    time: t.time,
    symbol: t.token.symbol,
    amount: t.amount,
    usd: t.usd,
    from: t.from,
    to: t.to,
    fromName: t.fromLabel?.name ?? null,
    toName: t.toLabel?.name ?? null,
    kind: t.kind,
    observed: t.observed,
    inferred: t.inferred,
  };
}
