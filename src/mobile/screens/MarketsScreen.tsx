import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { useMarketStore } from '@/stores/useMarketStore';
import { ASSET_UNIVERSE } from '@/lib/mock/assets';
import { MarketRow } from '../rows';

type Filter = 'watchlist' | 'all' | 'gainers' | 'losers';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'watchlist', label: 'Watchlist' },
  { id: 'all', label: 'All coins' },
  { id: 'gainers', label: 'Gainers' },
  { id: 'losers', label: 'Losers' },
];

/** Markets: search every coin, or browse your watchlist, all coins, and the day's gainers and losers. */
export function MarketsScreen() {
  const [params] = useSearchParams();
  const watchlist = useMarketStore((s) => s.watchlist);
  const assets = useMarketStore((s) => s.assets);
  const [filter, setFilter] = useState<Filter>(watchlist.length ? 'watchlist' : 'all');
  const [q, setQ] = useState('');

  // Order by the day's move only when the filter asks; re-sorting on every tick would make rows jump.
  const changes = useMemo(() => Object.fromEntries(Object.entries(assets).map(([s, a]) => [s, Math.round(a.change24h * 10) / 10])), [assets]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s) return ASSET_UNIVERSE.filter((a) => a.symbol.toLowerCase().includes(s) || a.name.toLowerCase().includes(s)).map((a) => a.symbol);
    const all = ASSET_UNIVERSE.map((a) => a.symbol);
    switch (filter) {
      case 'watchlist':
        return watchlist;
      case 'all':
        return all;
      case 'gainers':
        return all.filter((x) => (changes[x] ?? 0) > 0).sort((a, b) => changes[b] - changes[a]);
      case 'losers':
        return all.filter((x) => (changes[x] ?? 0) < 0).sort((a, b) => changes[a] - changes[b]);
    }
  }, [q, filter, watchlist, changes]);

  return (
    <div className="m-page" data-testid="m-markets">
      <header className="m-large">
        <h1>Markets</h1>
      </header>
      <div className="m-scroll">
        <label className="m-searchbar">
          <Search size={17} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search coins" aria-label="Search coins" autoFocus={params.get('search') === '1'} data-testid="m-search" />
          {q && (
            <button onClick={() => setQ('')} aria-label="Clear search">
              <X size={16} />
            </button>
          )}
        </label>
        {!q && (
          <div className="m-chips" role="tablist" aria-label="Show">
            {FILTERS.map((f) => (
              <button key={f.id} role="tab" aria-selected={filter === f.id} className={filter === f.id ? 'on' : ''} onClick={() => setFilter(f.id)} data-testid={`m-filter-${f.id}`}>
                {f.label}
              </button>
            ))}
          </div>
        )}
        <ul className="m-coinlist" data-testid="m-market-list">
          {list.map((s) => (
            <MarketRow key={s} symbol={s} />
          ))}
        </ul>
        {list.length === 0 && (
          <p className="m-empty">{q ? `No coins match “${q}”.` : filter === 'watchlist' ? 'Your watchlist is empty. Open a coin and tap the star to follow it.' : 'Nothing here right now.'}</p>
        )}
      </div>
    </div>
  );
}
