import { useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Bell, CandlestickChart, ChevronLeft, ChevronRight, Star, TrendingDown, TrendingUp } from 'lucide-react';
import { useMarketStore } from '@/stores/useMarketStore';
import { usePositionStore } from '@/stores/usePositionStore';
import { useWalletStore } from '@/stores/useWalletStore';
import { useOnchainStore } from '@/stores/useOnchainStore';
import { useNewsStore } from '@/stores/useNewsStore';
import { usePriceAlertStore } from '@/stores/usePriceAlertStore';
import { assetMeta } from '@/lib/mock/assets';
import { transferNotice } from '@/lib/onchain/notice';
import { fmtCompact, fmtQty } from '@/lib/format';
import { useSpark } from '@/modules/terminal/useSpark';
import { useNow } from '@/app/NewsDock';
import { useMobileStore } from '../useMobileStore';
import { usePortfolio, useRangeSeries } from '../hooks';
import { ABOUT, RANGES, money, moneySigned, pointLabel, priceUsd, rangeSpec, seriesChange, sellableQty, timeAgo, type Range } from '../pocket';
import { LineChart } from '../LineChart';
import { Change, CoinIcon } from '../ui';

/**
 * A coin's page: price and a line you can drag through, five ranges, what you hold, the key
 * numbers, recent big moves on-chain and headlines. Buy and Sell stay at the bottom; the full
 * candle chart with indicators and drawing tools is one tap away.
 */
export function AssetScreen() {
  const { symbol: raw = '' } = useParams();
  const symbol = raw.toUpperCase();
  const a = useMarketStore((s) => s.assets[symbol]);
  if (!a) return <Navigate to="/markets" replace />;
  return <Asset symbol={symbol} />;
}

function Asset({ symbol }: { symbol: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const a = useMarketStore((s) => s.assets[symbol]);
  const watching = useMarketStore((s) => s.watchlist.includes(symbol));
  const alerts = usePriceAlertStore((s) => s.alerts.filter((x) => x.symbol === symbol).length);
  const positions = usePositionStore((s) => s.positions);
  const closing = usePositionStore((s) => s.closing);
  const holdings = useWalletStore((s) => s.holdings);
  const hide = useMobileStore((s) => s.hideAmounts);
  const { open } = useMobileStore.getState();
  const meta = assetMeta(symbol);
  const [range, setRange] = useState<Range>('1D');
  const [at, setAt] = useState<number | null>(null);
  const { values, times } = useRangeSeries(symbol, range);
  const spec = rangeSpec(range);

  const scrubbing = at != null && values[at] != null;
  const shown = scrubbing ? values[at] : a.price;
  const ch = scrubbing ? seriesChange(values.slice(0, at + 1)) : seriesChange(values);
  const label = scrubbing ? pointLabel(times[at], range) : spec.label;
  const have = sellableQty(symbol, positions, holdings, closing);
  const owns = have.total > 0;
  const back = () => (location.key === 'default' ? navigate('/markets') : navigate(-1));

  return (
    <div className="m-page m-asset" data-testid="m-asset-page" data-symbol={symbol}>
      <header className="m-top">
        <button className="m-icon-btn" onClick={back} aria-label="Back" data-testid="m-back">
          <ChevronLeft size={24} />
        </button>
        <span className="m-top-title">{symbol}</span>
        <button className={`m-icon-btn ${watching ? 'on' : ''}`} onClick={() => useMarketStore.getState().toggleWatch(symbol)} aria-label={watching ? `Remove ${symbol} from watchlist` : `Add ${symbol} to watchlist`} aria-pressed={watching} data-testid="m-watch">
          <Star size={20} fill={watching ? 'currentColor' : 'none'} />
        </button>
        <button className={`m-icon-btn ${alerts ? 'on' : ''}`} onClick={() => open({ kind: 'alert', symbol })} aria-label="Price alert" data-testid="m-alert">
          <Bell size={20} />
        </button>
      </header>

      <div className="m-scroll">
        <section className="m-hero">
          <span className="m-hero-coin">
            <CoinIcon symbol={symbol} size={26} />
            {a.name}
          </span>
          <b className="m-hero-value num" data-testid="m-asset-price">
            {priceUsd(shown)}
          </b>
          <span className="m-hero-sub">
            <Change pct={ch.pct} abs={moneySigned(ch.abs, ch.abs !== 0 && Math.abs(ch.abs) < 1 ? 4 : 2)} />
            <span className="dim">{label}</span>
          </span>
        </section>

        <LineChart values={values} onScrub={setAt} height={220} testId="m-asset-chart" />

        <div className="m-ranges">
          <div role="tablist" aria-label="Range">
            {RANGES.map((r) => (
              <button key={r.id} role="tab" aria-selected={range === r.id} className={range === r.id ? 'on' : ''} onClick={() => setRange(r.id)} data-testid={`m-range-${r.id}`}>
                {r.id}
              </button>
            ))}
          </div>
          <button
            className="m-pro-btn"
            onClick={() => {
              useMarketStore.getState().select(symbol);
              // The Pro chart's back button steps back here rather than opening this page again.
              navigate('/terminal', { state: { from: `/asset/${symbol}` } });
            }}
            aria-label="Pro chart"
            data-testid="m-pro-chart"
          >
            <CandlestickChart size={17} />
          </button>
        </div>

        {(owns || positions.some((p) => p.symbol === symbol)) && <Holding symbol={symbol} hide={hide} />}

        <Stats symbol={symbol} />
        <OnChain symbol={symbol} />
        <Headlines symbol={symbol} />

        <section className="m-sec">
          <header className="m-sec-head">
            <h2>About {a.name}</h2>
          </header>
          <p className="m-about">{ABOUT[symbol] ?? `${a.name} (${symbol}).`}</p>
          {meta && <p className="m-about dim">Networks: {meta.networks.join(', ')}</p>}
        </section>
      </div>

      <footer className="m-buybar" data-testid="m-buybar">
        {owns ? (
          <button className="m-cta ghost" onClick={() => open({ kind: 'trade', side: 'sell', symbol })} data-testid="m-asset-sell">
            Sell
          </button>
        ) : (
          <button className="m-cta ghost" onClick={() => open({ kind: 'trade', side: 'short', symbol })} data-testid="m-asset-short">
            <TrendingDown size={18} /> Short
          </button>
        )}
        <button className="m-cta" onClick={() => open({ kind: 'trade', side: 'buy', symbol })} data-testid="m-asset-buy">
          <TrendingUp size={18} /> Buy
        </button>
      </footer>
    </div>
  );
}

/** What you hold of the coin: value, amount, return and today's move; open positions to manage. */
function Holding({ symbol, hide }: { symbol: string; hide: boolean }) {
  const p = usePortfolio();
  const all = usePositionStore((s) => s.positions);
  const positions = all.filter((x) => x.symbol === symbol);
  const row = p.rows.find((r) => r.asset === symbol);
  const { open } = useMobileStore.getState();
  const mask = (s: string) => (hide ? '••••' : s);
  if (!row) return null;
  const qty = row.wallet + row.position;
  const cost = row.pnl != null ? row.value - row.pnl : null;
  return (
    <section className="m-sec">
      <header className="m-sec-head">
        <h2>Your {symbol}</h2>
      </header>
      <div className="m-holding" data-testid="m-holding">
        <div className="m-holding-main">
          <b className="num">{mask(money(row.value))}</b>
          <span className="dim">
            {row.position < 0 ? 'Short ' : ''}
            {mask(fmtQty(Math.abs(qty)))} {symbol}
          </span>
        </div>
        <dl className="m-kv">
          <div>
            <dt>Return</dt>
            <dd className={row.pnl == null ? '' : row.pnl >= 0 ? 'up' : 'down'}>{row.pnl == null ? '—' : mask(`${moneySigned(row.pnl)}${cost ? ` (${((row.pnl / cost) * 100).toFixed(2)}%)` : ''}`)}</dd>
          </div>
          <div>
            <dt>Today</dt>
            <dd className={row.dayChange >= 0 ? 'up' : 'down'}>{mask(moneySigned(row.dayChange))}</dd>
          </div>
        </dl>
        {positions.map((x) => (
          <button key={x.id} className="m-holding-pos" onClick={() => open({ kind: 'position', id: x.id })} data-testid="m-position">
            <span>
              <b>
                {x.side === 'Long' ? 'Bought' : 'Shorted'} {fmtQty(x.size)} at {priceUsd(x.entry)}
              </b>
              <span className="dim">{x.bracket ? `${x.side === 'Long' ? 'Auto-sell' : 'Auto-close'}: stop ${priceUsd(x.sl)} · target ${priceUsd(x.tp)}` : `Alerts at ${priceUsd(x.sl)} and ${priceUsd(x.tp)}`}</span>
            </span>
            <span className={x.pnl >= 0 ? 'up' : 'down'}>{mask(moneySigned(x.pnl))}</span>
            <ChevronRight size={16} className="dim" />
          </button>
        ))}
      </div>
    </section>
  );
}

function Stats({ symbol }: { symbol: string }) {
  const a = useMarketStore((s) => s.assets[symbol]);
  const spark = useSpark(symbol);
  const meta = assetMeta(symbol);
  const cap = meta ? a.price * meta.supply : null;
  const items: [string, string][] = [
    ['Market cap', cap ? `$${fmtCompact(cap)}` : '—'],
    ['Volume (24h)', a.volume24h ? `$${fmtCompact(a.volume24h)}` : '—'],
    ['High (24h)', spark.high != null ? priceUsd(spark.high) : '—'],
    ['Low (24h)', spark.low != null ? priceUsd(spark.low) : '—'],
    ['Supply', meta ? `${fmtCompact(meta.supply)} ${symbol}` : '—'],
    ['Spread', `${(((a.ask - a.bid) / a.price) * 100).toFixed(3)}%`],
  ];
  return (
    <section className="m-sec">
      <header className="m-sec-head">
        <h2>Key numbers</h2>
      </header>
      <dl className="m-stats" data-testid="m-stats">
        {items.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className="num">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The coin's latest big transfers, in words. */
function OnChain({ symbol }: { symbol: string }) {
  const transfers = useOnchainStore((s) => s.transfers);
  const navigate = useNavigate();
  const now = useNow(30_000);
  const list = useMemo(() => transfers.filter((t) => (t.token.priceSymbol ?? t.token.symbol) === symbol).slice(0, 3), [transfers, symbol]);
  if (!list.length) return null;
  return (
    <section className="m-sec">
      <header className="m-sec-head">
        <h2>On-chain</h2>
        <button className="m-link" onClick={() => navigate('/discovery')}>
          Discovery
        </button>
      </header>
      <ul className="m-feed" data-testid="m-asset-onchain">
        {list.map((t) => {
          const n = transferNotice(t);
          return (
            <li key={t.id}>
              <b>{n.title}</b>
              <span className="dim">
                {n.detail} · {timeAgo(t.time, now)}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Headlines({ symbol }: { symbol: string }) {
  const stories = useNewsStore((s) => s.stories);
  const navigate = useNavigate();
  const now = useNow(30_000);
  const list = useMemo(() => stories.filter((s) => s.symbols.includes(symbol)).slice(0, 3), [stories, symbol]);
  if (!list.length) return null;
  return (
    <section className="m-sec">
      <header className="m-sec-head">
        <h2>News</h2>
        <button className="m-link" onClick={() => navigate('/news')}>
          All news
        </button>
      </header>
      <ul className="m-feed">
        {list.map((s) => (
          <li key={s.id}>
            <b>{s.headline}</b>
            <span className="dim">
              {s.source} · {timeAgo(s.time, now)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
