import type { ClassifiedTransfer } from '@/lib/onchain/flows';
import { transferNotice } from '@/lib/onchain/notice';
import type { NewsStory } from '@/lib/news/types';

/** A card in "What's moving": a big on-chain transfer, a headline, or the day's biggest mover. */
export interface Signal {
  id: string;
  kind: 'onchain' | 'news' | 'mover';
  symbol: string | null;
  title: string;
  detail: string;
  time: number;
}

/** Exchange flows worth a card: at least this much in dollars. */
export const SIGNAL_MIN_USD = 1_000_000;

/**
 * Up to `max` cards, newest first, for the coins the trader holds or watches (`focus`) before
 * any others: the biggest exchange flows of the last hour, important headlines, and the day's
 * biggest mover. Pure, so the home screen stays a thin view of it.
 */
export function buildSignals({
  transfers,
  stories,
  changes,
  focus,
  now,
  max = 6,
}: {
  transfers: ClassifiedTransfer[];
  stories: NewsStory[];
  /** 24h change in percent by coin. */
  changes: Record<string, number>;
  focus: string[];
  now: number;
  max?: number;
}): Signal[] {
  const known = (s: string | null | undefined): s is string => !!s && s in changes;
  const symOf = (t: ClassifiedTransfer) => t.token.priceSymbol ?? t.token.symbol;
  const rank = (s: string | null) => (s && focus.includes(s) ? 0 : 1);

  const flows: Signal[] = transfers
    .filter((t) => (t.kind === 'exchange_inflow' || t.kind === 'exchange_outflow') && t.usd >= SIGNAL_MIN_USD && now - t.time < 3_600_000 && known(symOf(t)))
    .sort((a, b) => rank(symOf(a)) - rank(symOf(b)) || b.usd - a.usd)
    .slice(0, 3)
    .map((t) => {
      const n = transferNotice(t);
      return { id: `tx-${t.id}`, kind: 'onchain', symbol: symOf(t), title: n.title, detail: n.detail, time: t.time };
    });

  const news: Signal[] = stories
    .filter((s) => s.impact >= 2 && now - s.time < 6 * 3_600_000)
    .sort((a, b) => rank(a.symbols.find(known) ?? null) - rank(b.symbols.find(known) ?? null) || b.time - a.time)
    .slice(0, 2)
    .map((s) => ({ id: `news-${s.id}`, kind: 'news', symbol: s.symbols.find(known) ?? null, title: s.headline, detail: s.source, time: s.time }));

  const mover = Object.entries(changes).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
  const movers: Signal[] =
    mover && Math.abs(mover[1]) >= 1
      ? [{ id: `mover-${mover[0]}`, kind: 'mover', symbol: mover[0], title: `${mover[0]} is ${mover[1] >= 0 ? 'up' : 'down'} ${Math.abs(mover[1]).toFixed(1)}% today`, detail: 'Biggest move of the day', time: now }]
      : [];

  return [...movers, ...[...flows, ...news].sort((a, b) => b.time - a.time)].slice(0, max);
}
