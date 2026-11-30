import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity, ArrowDownToLine, ArrowRightLeft, ArrowUpFromLine, Bell, Settings2 } from 'lucide-react';
import { useNotificationStore, type AppNotification } from '@/stores/useNotificationStore';
import { useScannerStore } from '@/stores/useScannerStore';
import { describeFilter } from '@/lib/onchain/scanFilter';
import { useDismiss } from './useDismiss';

const ago = (t: number) => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`;
};

function Icon({ n }: { n: AppNotification }) {
  const k = n.transfer?.kind;
  const I = k === 'exchange_inflow' ? ArrowDownToLine : k === 'exchange_outflow' ? ArrowUpFromLine : n.transfer ? ArrowRightLeft : Activity;
  return <I size={14} />;
}

/**
 * The bell: on-chain activity you asked to hear about (set on Discovery › Scanner). The badge counts
 * what you haven't opened and pops when something new lands; click a notification to go straight
 * to that transfer.
 */
export function NotificationBell() {
  const items = useNotificationStore((s) => s.items);
  const notify = useScannerStore((s) => s.notify);
  const unread = useMemo(() => items.filter((n) => !n.read).length, [items]);
  const [open, setOpen] = useState(false);
  const [ring, setRing] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  const navigate = useNavigate();
  const prev = useRef(unread);

  // Something new arrived: the bell rings and the badge pops.
  useEffect(() => {
    const grew = unread > prev.current;
    prev.current = unread;
    if (!grew) return;
    setRing(true);
    const t = setTimeout(() => setRing(false), 1000);
    return () => clearTimeout(t);
  }, [unread]);

  const go = (n: AppNotification) => {
    useNotificationStore.getState().markRead(n.id);
    setOpen(false);
    navigate(n.href);
  };

  return (
    <div className="bell" ref={ref}>
      <button
        className={`tb-bell ${ring ? 'ring' : ''} ${open ? 'open' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-label={unread ? `Notifications: ${unread} unread` : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Notifications"
        data-testid="bell"
      >
        <Bell size={16} strokeWidth={1.8} />
        {unread > 0 && (
          <span className="bell-badge" key={unread} data-testid="bell-count">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="menu bell-menu" role="dialog" aria-label="Notifications" data-testid="bell-panel">
          <div className="bell-head">
            <span className="bell-heading">Notifications</span>
            <span className="spacer" />
            {unread > 0 && (
              <button className="btn sm ghost" onClick={() => useNotificationStore.getState().markAllRead()} data-testid="bell-read-all">
                Mark all read
              </button>
            )}
            <Link to="/discovery#notify" className="win-btn" onClick={() => setOpen(false)} aria-label="Notification settings" title="What notifies you" data-testid="bell-settings">
              <Settings2 size={14} />
            </Link>
          </div>
          <div className="bell-list">
            {items.slice(0, 40).map((n) => (
              <button key={n.id} className={`bell-item ${n.read ? '' : 'unread'}`} onClick={() => go(n)} data-testid="bell-item">
                <span className="bell-ico">
                  <Icon n={n} />
                </span>
                <span className="bell-text">
                  <span className="bell-title">{n.title}</span>
                  <span className="bell-detail">
                    {n.detail} · {ago(n.time)}
                  </span>
                </span>
                {!n.read && <span className="bell-dot" aria-label="Unread" />}
              </button>
            ))}
            {items.length === 0 && (
              <div className="bell-empty">
                <b>You're all caught up</b>
                <span>Matching on-chain activity shows up here.</span>
              </div>
            )}
          </div>
          <div className="bell-foot">
            <span className="bell-rule" title={describeFilter(notify)}>
              {notify.enabled ? describeFilter(notify) : 'Notifications are off'}
            </span>
            <Link to="/discovery#notify" onClick={() => setOpen(false)} data-testid="bell-change">
              Change
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
