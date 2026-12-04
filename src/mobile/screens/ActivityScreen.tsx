import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Bell, Radar, X } from 'lucide-react';
import { useExecutionStore } from '@/stores/useExecutionStore';
import { usePositionStore } from '@/stores/usePositionStore';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { useMarketStore } from '@/stores/useMarketStore';
import { usePriceAlertStore } from '@/stores/usePriceAlertStore';
import { cancelStopOrder, cancelWorkingOrder } from '@/stores/trading';
import { fmtQty, fmtTime } from '@/lib/format';
import { Segmented } from '@/components/ui/Segmented';
import { useNow } from '@/app/NewsDock';
import type { OrderRecord } from '@/types';
import { dayLabel, money, moneySigned, orderTitle, priceUsd, statusWord, timeAgo } from '../pocket';
import { CoinIcon } from '../ui';

type Tab = 'trades' | 'alerts';

/** Activity: open orders you can cancel, every trade by day, and your alerts. */
export function ActivityScreen() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'alerts' ? 'alerts' : 'trades';
  const unread = useNotificationStore((s) => s.items.filter((n) => !n.read).length);
  return (
    <div className="m-page" data-testid="m-activity">
      <header className="m-large">
        <h1>Activity</h1>
      </header>
      <div className="m-scroll">
        <div className="m-pad">
          <Segmented<Tab>
            full
            value={tab}
            onChange={(t) => setParams(t === 'alerts' ? { tab: 'alerts' } : {}, { replace: true })}
            ariaLabel="Show"
            options={[
              { value: 'trades', label: 'Trades' },
              { value: 'alerts', label: unread ? `Alerts · ${unread}` : 'Alerts' },
            ]}
          />
        </div>
        {tab === 'trades' ? <Trades /> : <Alerts />}
      </div>
    </div>
  );
}

function Trades() {
  const orders = useExecutionStore((s) => s.orders);
  const working = usePositionStore((s) => s.workingOrders);
  const stops = usePositionStore((s) => s.stopOrders);
  const now = useNow(60_000);
  // Finished orders only (open ones are listed above them); exit legs show once they've done something.
  const done = useMemo(() => orders.filter((o) => o.status !== 'new' && !(o.source === 'bracket' && o.filledQty === 0)).sort((a, b) => b.updatedAt - a.updatedAt), [orders]);
  const days = useMemo(() => {
    const out: { day: string; items: OrderRecord[] }[] = [];
    for (const o of done) {
      const day = dayLabel(o.updatedAt, now);
      const last = out[out.length - 1];
      if (last?.day === day) last.items.push(o);
      else out.push({ day, items: [o] });
    }
    return out;
  }, [done, now]);

  const open = [
    ...working.map((o) => ({ id: o.id, symbol: o.symbol, title: `Limit ${o.side === 'Long' ? (o.reduceOnly ? 'buy back' : 'buy') : o.reduceOnly ? 'sell' : 'short'} ${o.symbol}`, sub: `${fmtQty(o.size)} ${o.symbol} at ${priceUsd(o.limitPrice)}`, cancel: () => cancelWorkingOrder(o.id) })),
    ...stops.map((o) => ({ id: o.id, symbol: o.symbol, title: `${o.side === 'Long' ? 'Buy' : 'Short'} stop ${o.symbol}`, sub: `${fmtQty(o.size)} ${o.symbol} when it reaches ${priceUsd(o.triggerPrice)}`, cancel: () => cancelStopOrder(o.id) })),
  ];

  return (
    <>
      {open.length > 0 && (
        <section className="m-sec">
          <header className="m-sec-head">
            <h2>Open orders</h2>
          </header>
          <ul className="m-coinlist">
            {open.map((o) => (
              <li key={o.id} className="m-coinrow static" data-testid="m-open-order">
                <CoinIcon symbol={o.symbol} size={36} />
                <span className="m-coinrow-name">
                  <b>{o.title}</b>
                  <span>{o.sub}</span>
                </span>
                <button className="m-pill-btn ghost" onClick={o.cancel} aria-label={`Cancel ${o.title}`}>
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {days.map(({ day, items }) => (
        <section key={day} className="m-sec">
          <header className="m-sec-head">
            <h2>{day}</h2>
          </header>
          <ul className="m-coinlist" data-testid="m-history">
            {items.map((o) => {
              const status = statusWord(o.status);
              const px = o.avgPx ?? o.limitPrice ?? o.triggerPrice ?? 0;
              const qty = o.filledQty || o.qty;
              return (
                <li key={o.id} className="m-coinrow static" data-testid="m-deal">
                  <CoinIcon symbol={o.symbol} size={36} />
                  <span className="m-coinrow-name">
                    <b>
                      {orderTitle(o)}
                      {status && <span className={`m-tag s-${o.status}`}>{status}</span>}
                    </b>
                    <span>
                      {fmtQty(qty)} {o.symbol} at {priceUsd(px)} · {fmtTime(o.updatedAt, false)}
                    </span>
                  </span>
                  <span className="m-coinrow-right">
                    <b className="num">{o.filledQty > 0 ? money(o.filledQty * (o.avgPx ?? 0)) : '—'}</b>
                    {o.pnl != null && <span className={`num ${o.pnl >= 0 ? 'up' : 'down'}`}>{moneySigned(o.pnl)}</span>}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {open.length === 0 && days.length === 0 && <p className="m-empty big">No trades yet. When you buy or sell, it shows up here.</p>}
    </>
  );
}

function Alerts() {
  const items = useNotificationStore((s) => s.items);
  const alerts = usePriceAlertStore((s) => s.alerts);
  const assets = useMarketStore((s) => s.assets);
  const navigate = useNavigate();
  const now = useNow(30_000);
  const { markRead, markAllRead } = useNotificationStore.getState();
  return (
    <>
      {alerts.length > 0 && (
        <section className="m-sec">
          <header className="m-sec-head">
            <h2>Price alerts</h2>
          </header>
          <ul className="m-coinlist" data-testid="m-price-alerts">
            {alerts.map((a) => (
              <li key={a.id} className="m-coinrow static">
                <CoinIcon symbol={a.symbol} size={36} />
                <span className="m-coinrow-name">
                  <b className="num">
                    {a.symbol} {a.direction === 'above' ? 'rises to' : 'falls to'} {priceUsd(a.price)}
                  </b>
                  <span>Set {timeAgo(a.createdAt, now).toLowerCase()}</span>
                </span>
                <button className="m-icon-btn" onClick={() => usePriceAlertStore.getState().remove(a.id)} aria-label={`Remove ${a.symbol} alert`}>
                  <X size={17} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="m-sec">
        <header className="m-sec-head">
          <h2>On-chain alerts</h2>
          {items.some((n) => !n.read) && (
            <button className="m-link" onClick={markAllRead}>
              Mark all read
            </button>
          )}
        </header>
        <ul className="m-coinlist" data-testid="m-notifications">
          {items.slice(0, 40).map((n) => (
            <li key={n.id}>
              <button
                className={`m-coinrow ${n.read ? '' : 'unread'}`}
                onClick={() => {
                  markRead(n.id);
                  navigate(n.transfer && assets[n.transfer.symbol] ? `/asset/${n.transfer.symbol}` : n.href);
                }}
              >
                {n.transfer && assets[n.transfer.symbol] ? <CoinIcon symbol={n.transfer.symbol} size={36} /> : <span className="m-coin neutral">{n.kind === 'transfer' ? <Radar size={18} /> : <Bell size={18} />}</span>}
                <span className="m-coinrow-name">
                  <b>{n.title}</b>
                  <span>
                    {n.detail} · {timeAgo(n.time, now)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {items.length === 0 && <p className="m-empty">Nothing yet. Alerts you set in Discovery land here.</p>}
      </section>
    </>
  );
}
