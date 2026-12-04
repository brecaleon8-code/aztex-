import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowDownToLine, Bell, Eye, EyeOff, Minus, Newspaper, Radar, Search, TrendingDown, TrendingUp } from 'lucide-react';
import { useMarketStore } from '@/stores/useMarketStore';
import { usePositionStore } from '@/stores/usePositionStore';
import { useWalletStore } from '@/stores/useWalletStore';
import { useOnchainStore } from '@/stores/useOnchainStore';
import { useNewsStore } from '@/stores/useNewsStore';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { useCommunityStore } from '@/stores/useCommunityStore';
import { useUiStore } from '@/stores/useUiStore';
import { allocationParts } from '@/lib/account/portfolio';
import { fmtQty } from '@/lib/format';
import { useNow } from '@/app/NewsDock';
import { useMobileStore } from '../useMobileStore';
import { usePortfolio } from '../hooks';
import { coinLook, exposuresOf, money, moneySigned, pointLabel, timeAgo, valueSeries } from '../pocket';
import { buildSignals, type Signal } from '../signals';
import { LineChart } from '../LineChart';
import { MarketRow } from '../rows';
import { Change, CoinIcon, PixelMark } from '../ui';

const STEP_15M = 15 * 60_000;

/**
 * Home: what you have and what's moving. The portfolio value (drag the line to look back over the
 * day), four actions, your coins, signals from the chain and the news, and your watchlist.
 */
export function HomeScreen() {
  const navigate = useNavigate();
  const p = usePortfolio();
  const positions = usePositionStore((s) => s.positions);
  const holdings = useWalletStore((s) => s.holdings);
  const sparks = useMarketStore((s) => s.sparks);
  const assets = useMarketStore((s) => s.assets);
  const watchlist = useMarketStore((s) => s.watchlist);
  const handle = useCommunityStore((s) => s.handle);
  const unread = useNotificationStore((s) => s.items.filter((n) => !n.read).length);
  const hide = useMobileStore((s) => s.hideAmounts);
  const { open, toggleHideAmounts } = useMobileStore.getState();
  const [at, setAt] = useState<number | null>(null);

  const prices = useMemo(() => Object.fromEntries(Object.entries(assets).map(([s, a]) => [s, a.price])), [assets]);
  const exposures = useMemo(() => exposuresOf(positions, holdings), [positions, holdings]);
  const series = useMemo(() => valueSeries(p.total, exposures, sparks, prices, Date.now()), [p.total, exposures, sparks, prices]);
  const invested = p.rows.some((r) => r.asset !== 'USDT');
  // Positions opened in the last few minutes have no history yet: a flat line says nothing.
  const hasHistory = useMemo(() => new Set(series.slice(0, -2).map((v) => v.toFixed(2))).size > 1, [series]);

  const value = at != null && series[at] != null ? series[at] : p.total;
  const diff = at != null && series.length ? series[at] - series[0] : p.dayChange;
  const base = at != null && series.length ? series[0] : p.total - p.dayChange;
  const pct = base > 0 ? (diff / base) * 100 : 0;
  const when = at != null ? pointLabel(Date.now() - (series.length - 1 - at) * STEP_15M, '1D') : 'Today';
  const mask = (s: string) => (hide ? '••••' : s);

  return (
    <div className="m-page" data-testid="m-home">
      <header className="m-top">
        <button className="m-avatar-btn" onClick={() => navigate('/you')} aria-label="You" data-testid="m-avatar">
          {(handle || 'D').slice(0, 1).toUpperCase()}
        </button>
        <span className="spacer" />
        <button className="m-icon-btn" onClick={toggleHideAmounts} aria-label={hide ? 'Show amounts' : 'Hide amounts'} aria-pressed={hide} data-testid="m-hide-amounts">
          {hide ? <EyeOff size={20} /> : <Eye size={20} />}
        </button>
        <button className="m-icon-btn" onClick={() => navigate('/markets?search=1')} aria-label="Search coins">
          <Search size={20} />
        </button>
        <button className="m-icon-btn" onClick={() => navigate('/activity?tab=alerts')} aria-label={`Alerts${unread ? `, ${unread} new` : ''}`}>
          <Bell size={20} />
          {unread > 0 && <span className="m-dot" />}
        </button>
      </header>

      <div className="m-scroll">
        <section className="m-hero" aria-live="off">
          <span className="m-hero-label">Portfolio</span>
          <b className="m-hero-value num" data-testid="m-home-value">
            {mask(money(value))}
          </b>
          <span className="m-hero-sub">
            {hide ? <span className="dim">••••</span> : <Change pct={pct} abs={moneySigned(diff)} />}
            <span className="dim">{when}</span>
          </span>
        </section>

        {hasHistory && <LineChart values={series} onScrub={setAt} height={168} minSpan={p.total * 0.004} testId="m-home-chart" />}

        <nav className="m-quick-actions" aria-label="Quick actions">
          <QuickAction icon={<TrendingUp size={22} />} label="Buy" onClick={() => open({ kind: 'trade', side: 'buy' })} testId="m-qa-buy" primary />
          <QuickAction icon={<Minus size={22} />} label="Sell" onClick={() => open({ kind: 'trade', side: 'sell' })} testId="m-qa-sell" />
          <QuickAction icon={<TrendingDown size={22} />} label="Short" onClick={() => open({ kind: 'trade', side: 'short' })} testId="m-qa-short" />
          <QuickAction icon={<ArrowDownToLine size={21} />} label="Deposit" onClick={() => useUiStore.getState().openDeposit()} testId="m-qa-deposit" />
        </nav>

        {!invested && (
          <section className="m-welcome" data-testid="m-welcome">
            <PixelMark size={44} />
            <div>
              <b>Make your first trade</b>
              <p>
                {mask(money(p.cash))} is ready to use. Pick a coin and buy in a few taps.
              </p>
              <button className="m-pill-btn" onClick={() => open({ kind: 'trade', side: 'buy' })} data-testid="m-first-buy">
                Buy crypto
              </button>
            </div>
          </section>
        )}

        {invested && <Assets hide={hide} />}

        <Signals />

        <section className="m-sec">
          <header className="m-sec-head">
            <h2>Watchlist</h2>
            <Link to="/markets">See all</Link>
          </header>
          <ul className="m-coinlist" data-testid="m-home-watchlist">
            {watchlist.map((s) => (
              <MarketRow key={s} symbol={s} />
            ))}
            {watchlist.length === 0 && <li className="m-empty">Star coins in Markets to follow them here.</li>}
          </ul>
        </section>
        <p className="m-foot">Simulated trading. No real money moves.</p>
      </div>
    </div>
  );
}

function QuickAction({ icon, label, onClick, primary, testId }: { icon: React.ReactNode; label: string; onClick: () => void; primary?: boolean; testId?: string }) {
  return (
    <button className={`m-qa ${primary ? 'primary' : ''}`} onClick={onClick} data-testid={testId}>
      <span className="m-qa-icon">{icon}</span>
      {label}
    </button>
  );
}

/** Your coins and cash: a thin allocation bar, then each holding with its value and today's move. */
function Assets({ hide }: { hide: boolean }) {
  const p = usePortfolio();
  const assets = useMarketStore((s) => s.assets);
  const navigate = useNavigate();
  const parts = allocationParts(p.rows, 6);
  const mask = (s: string) => (hide ? '••••' : s);
  return (
    <section className="m-sec">
      <header className="m-sec-head">
        <h2>Your assets</h2>
      </header>
      <div className="m-alloc" aria-hidden>
        {parts.map((x) => (
          <i key={x.asset} style={{ flexGrow: x.share }} data-hue={x.asset === 'USDT' ? 'cash' : x.asset === 'Other' ? 'other' : coinLook(x.asset).hue} />
        ))}
      </div>
      <ul className="m-coinlist" data-testid="m-assets">
        {p.rows.map((r) => {
          const cash = r.asset === 'USDT';
          const qty = r.wallet + r.position;
          return (
            <li key={r.asset}>
              <button className="m-coinrow" onClick={() => !cash && navigate(`/asset/${r.asset}`)} disabled={cash} data-testid={`m-asset-row-${r.asset}`}>
                {cash ? <span className="m-coin cash">$</span> : <CoinIcon symbol={r.asset} />}
                <span className="m-coinrow-name">
                  <b>{cash ? 'Cash' : (assets[r.asset]?.name ?? r.asset)}</b>
                  <span>{cash ? 'USDT' : `${r.position < 0 ? 'Short ' : ''}${mask(fmtQty(Math.abs(qty)))} ${r.asset}`}</span>
                </span>
                <span className="m-coinrow-right">
                  <b className="num">{mask(money(r.value))}</b>
                  {/* A short gains as the price falls: its move is shown from your side. */}
                  {cash ? <span className="dim">{Math.round(r.share * 100)}%</span> : <Change pct={qty < 0 ? -r.change24h : r.change24h} />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const SIGNAL_ICON = { onchain: Radar, news: Newspaper, mover: TrendingUp } as const;
const SIGNAL_LABEL = { onchain: 'On-chain', news: 'News', mover: 'Mover' } as const;

/** "What's moving": swipeable cards from the chain, the news and the market. */
function Signals() {
  const transfers = useOnchainStore((s) => s.transfers);
  const stories = useNewsStore((s) => s.stories);
  const assets = useMarketStore((s) => s.assets);
  const watchlist = useMarketStore((s) => s.watchlist);
  const p = usePortfolio();
  const navigate = useNavigate();
  const now = useNow(30_000);
  const signals = useMemo(() => {
    const changes = Object.fromEntries(Object.entries(assets).map(([s, a]) => [s, a.change24h]));
    const focus = [...p.rows.map((r) => r.asset), ...watchlist];
    return buildSignals({ transfers, stories, changes, focus, now });
    // Prices tick many times a second; the cards only need refreshing with the clock and the feeds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transfers, stories, now, watchlist]);
  if (!signals.length) return null;
  const go = (s: Signal) => navigate(s.symbol ? `/asset/${s.symbol}` : s.kind === 'news' ? '/news' : '/discovery');
  return (
    <section className="m-sec">
      <header className="m-sec-head">
        <h2>What’s moving</h2>
      </header>
      <ul className="m-signals" data-testid="m-signals">
        {signals.map((s) => {
          const Icon = SIGNAL_ICON[s.kind];
          return (
            <li key={s.id}>
              <button className={`m-signal ${s.kind}`} onClick={() => go(s)} data-testid="m-signal">
                <span className="m-signal-top">
                  <Icon size={14} />
                  {SIGNAL_LABEL[s.kind]}
                  <span className="dim">{s.kind === 'mover' ? '24h' : timeAgo(s.time, now)}</span>
                </span>
                <b>{s.title}</b>
                <span className="m-signal-foot">
                  {s.symbol && <CoinIcon symbol={s.symbol} size={20} />}
                  <span className="dim">{s.detail}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
