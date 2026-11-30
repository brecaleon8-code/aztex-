import { Link } from 'react-router-dom';
import { ExternalLink, X } from 'lucide-react';
import { useOnchainStore } from '@/stores/useOnchainStore';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { snapNotice, snapTransfer } from '@/lib/onchain/notice';
import { short } from '@/lib/onchain/query';
import { fmtTime } from '@/lib/format';
import { NetBadge, ago, searchHref } from '@/modules/onchain/common';

/**
 * The transfer a notification pointed at, at the top of the scanner: what moved, between whom,
 * what the chain shows and what it is often taken to mean. Works from the notification's copy
 * when the transfer has already scrolled out of the live feed.
 */
export function FocusedTransfer({ id, onClose }: { id: string; onClose: () => void }) {
  const live = useOnchainStore((s) => s.transfers.find((t) => t.id === id));
  const saved = useNotificationStore((s) => s.items.find((n) => n.transfer?.id === id)?.transfer);
  const t = live ? snapTransfer(live) : saved;
  if (!t)
    return (
      <section className="ft missing" data-testid="focused-transfer">
        <span>That transfer is no longer available.</span>
        <button className="win-btn" onClick={onClose} aria-label="Close" data-testid="ft-close">
          <X size={13} />
        </button>
      </section>
    );
  const { title, detail } = snapNotice(t);
  const party = (name: string | null, a: string) => (
    <span className="ft-party">
      {name && <b>{name}</b>}
      <span className="mono faint">{short(a, 6, 4)}</span>
    </span>
  );
  return (
    <section className="ft" data-testid="focused-transfer" data-id={t.id}>
      <div className="ft-head">
        <span className="ft-tag">Notification</span>
        <NetBadge id={t.network} />
        <span className="faint">
          {ago(t.time)} · {fmtTime(t.time)} UTC
        </span>
        <span className="spacer" />
        <button className="win-btn" onClick={onClose} aria-label="Close" data-testid="ft-close">
          <X size={13} />
        </button>
      </div>
      <h2 className="ft-title" data-testid="ft-title">
        {title}
      </h2>
      <p className="ft-sub">{detail}</p>
      <div className="ft-grid">
        <span className="ft-k">From</span>
        {party(t.fromName, t.from)}
        <span className="ft-k">To</span>
        {party(t.toName, t.to)}
        <span className="ft-k">On-chain</span>
        <span>{t.observed}</span>
        {t.inferred && (
          <>
            <span className="ft-k">Often read as</span>
            <span className="ft-inferred">{t.inferred}</span>
          </>
        )}
      </div>
      <div className="ft-actions">
        <Link to={searchHref(t.hash, t.network)} className="btn sm" data-testid="ft-open-tx">
          <ExternalLink size={12} /> Open transaction
        </Link>
      </div>
    </section>
  );
}
