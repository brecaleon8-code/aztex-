import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownToLine, ArrowRightLeft, ArrowUpFromLine, Bell, ChevronDown, ExternalLink, Pause, Play, SlidersHorizontal } from 'lucide-react';
import { useOnchainStore } from '@/stores/useOnchainStore';
import { useScannerStore } from '@/stores/useScannerStore';
import { toast } from '@/stores/useToastStore';
import { assetOf, describeFilter, matchesFilter } from '@/lib/onchain/scanFilter';
import { FLOW_LABEL, type ClassifiedTransfer, type FlowKind } from '@/lib/onchain/flows';
import { NETWORK } from '@/lib/onchain/networks';
import { short } from '@/lib/onchain/query';
import { fmtTime } from '@/lib/format';
import { PopMenu } from '@/workspace/PopMenu';
import { Addr, NetBadge, ago, fmtAmount, fmtUsdShort, searchHref, useLabels } from '@/modules/onchain/common';
import { NotifySettings } from './NotifySettings';
import { FilterControls } from './FilterControls';
import './scanner.css';

const KIND_ICON: Partial<Record<FlowKind, typeof ArrowDownToLine>> = { exchange_inflow: ArrowDownToLine, exchange_outflow: ArrowUpFromLine };
const KIND_SHORT: Record<FlowKind, string> = {
  exchange_inflow: 'Deposit',
  exchange_outflow: 'Withdrawal',
  exchange_internal: 'Internal',
  mint: 'Mint',
  burn: 'Burn',
  bridge: 'Bridge',
  defi: 'DeFi',
  wallet_transfer: 'Transfer',
};

/**
 * The scanner: large on-chain transfers as they happen, filtered by asset, activity, size and
 * network. Each row is one line; click it for the addresses, what the chain shows and what it is
 * often taken to mean. `focusId` opens and highlights a transfer (from a notification).
 */
export function ScannerFeed({ compact = false, focusId = null }: { compact?: boolean; focusId?: string | null }) {
  const all = useOnchainStore((s) => s.transfers);
  const view = useScannerStore((s) => s.view);
  const setView = useScannerStore((s) => s.setView);
  const [frozen, setFrozen] = useState<ClassifiedTransfer[] | null>(null);
  const [open, setOpen] = useState<string | null>(focusId);
  const [filters, setFilters] = useState<HTMLElement | null>(null);
  const [bell, setBell] = useState<HTMLElement | null>(null);
  const src = frozen ?? all;
  const rows = useMemo(() => src.filter((t) => matchesFilter(t, view) || t.id === focusId).slice(0, 120), [src, view, focusId]);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!focusId) return;
    setOpen(focusId);
    // In a window the list scrolls to it; on the page the transfer card above already shows it.
    if (compact) requestAnimationFrame(() => list.current?.querySelector(`[data-id="${CSS.escape(focusId)}"]`)?.scrollIntoView({ block: 'nearest' }));
  }, [focusId, compact]);

  const bar = (
    <div className="sc-bar">
      {compact ? (
        <>
          <button className="cw-btn txt" onClick={(e) => setFilters(filters ? null : e.currentTarget)} aria-expanded={!!filters} data-testid="scan-filters">
            <SlidersHorizontal size={12} /> Filters
          </button>
          <span className="sc-summary" title={describeFilter(view)}>
            {describeFilter(view)}
          </span>
        </>
      ) : (
        <span className="sc-summary">{describeFilter(view)}</span>
      )}
      <span className="spacer" />
      {compact && (
        <button className="cw-btn" onClick={(e) => setBell(bell ? null : e.currentTarget)} aria-label="Notification settings" title="What notifies you" data-testid="scan-notify">
          <Bell size={12} />
        </button>
      )}
      <button className={compact ? `cw-btn txt ${frozen ? 'on' : ''}` : `btn sm ghost ${frozen ? 'active' : ''}`} onClick={() => setFrozen(frozen ? null : all)} aria-pressed={!!frozen} data-testid="scan-pause" title={frozen ? 'Resume the live feed' : 'Pause the live feed'}>
        {frozen ? <Play size={12} /> : <Pause size={12} />} {frozen ? 'Resume' : 'Pause'}
      </button>
    </div>
  );

  return (
    <div className={`sc ${compact ? 'compact' : ''}`} data-testid="scanner">
      {!compact && <FilterControls f={view} set={setView} idPrefix="scan" />}
      {bar}
      {filters && (
        <PopMenu anchor={filters} onClose={() => setFilters(null)} width={420} testId="scan-filters-menu">
          <FilterControls f={view} set={setView} idPrefix="scan" />
        </PopMenu>
      )}
      {bell && (
        <PopMenu anchor={bell} onClose={() => setBell(null)} width={420} align="right" testId="scan-notify-menu">
          <NotifySettings />
        </PopMenu>
      )}
      <div className="sc-list" ref={list} data-testid="scan-list">
        {rows.map((t) => (
          <ScanRow key={t.id} t={t} open={open === t.id} focus={focusId === t.id} onToggle={() => setOpen(open === t.id ? null : t.id)} />
        ))}
        {rows.length === 0 && <div className="sc-empty">Nothing matches these filters yet. Try a smaller size or more assets.</div>}
      </div>
    </div>
  );
}

function ScanRow({ t, open, focus, onToggle }: { t: ClassifiedTransfer; open: boolean; focus: boolean; onToggle: () => void }) {
  const labels = useLabels();
  const Icon = KIND_ICON[t.kind] ?? ArrowRightLeft;
  const who = (name: string | undefined, a: string) => name ?? short(a, 5, 4);
  const watch = () => {
    useOnchainStore.getState().addRule({ kind: 'wallet', network: t.network, address: t.from, direction: 'any', minUsd: 100_000 });
    toast({ kind: 'success', title: 'Watching wallet', detail: `${t.fromLabel?.name ?? short(t.from)} on ${NETWORK[t.network].name}. You'll be notified when it moves funds.` });
  };
  return (
    <div className={`sc-item k-${t.kind} ${open ? 'open' : ''} ${focus ? 'focus' : ''}`} data-testid="scan-row" data-id={t.id} data-kind={t.kind} data-asset={assetOf(t)}>
      <button className="sc-line" onClick={onToggle} aria-expanded={open}>
        <span className="sc-time mono" title={fmtTime(t.time)}>
          {ago(t.time)}
        </span>
        <span className={`sc-kind k-${t.kind}`}>
          <Icon size={12} />
          {KIND_SHORT[t.kind]}
        </span>
        <span className="sc-amt">
          <b className="mono">{fmtAmount(t.amount)}</b> <span className="sc-sym">{t.token.symbol}</span>
        </span>
        <span className="sc-usd mono">{fmtUsdShort(t.usd)}</span>
        <span className="sc-path">
          {who(t.fromLabel?.name, t.from)} <span className="faint">→</span> {who(t.toLabel?.name, t.to)}
        </span>
        <NetBadge id={t.network} compact />
        <ChevronDown size={13} className="sc-caret" />
      </button>
      {open && (
        <div className="sc-detail" data-testid="scan-detail">
          <div className="sc-kv">
            <span className="sc-k">From</span>
            <Addr a={t.from} network={t.network} labels={labels} />
          </div>
          <div className="sc-kv">
            <span className="sc-k">To</span>
            <Addr a={t.to} network={t.network} labels={labels} />
          </div>
          <div className="sc-kv">
            <span className="sc-k">On-chain</span>
            <span>{t.observed}</span>
          </div>
          {t.inferred && (
            <div className="sc-kv">
              <span className="sc-k">Often read as</span>
              <span className="sc-inferred">{t.inferred}</span>
            </div>
          )}
          <div className="sc-kv">
            <span className="sc-k">Type</span>
            <span>
              {FLOW_LABEL[t.kind]} · {fmtTime(t.time)} UTC
            </span>
          </div>
          <div className="sc-actions">
            <Link to={searchHref(t.hash, t.network)} className="btn sm" data-testid="scan-open-tx">
              <ExternalLink size={12} /> Open transaction
            </Link>
            <button className="btn sm ghost" onClick={watch} data-testid="scan-watch">
              <Bell size={12} /> Notify me when this sender moves funds
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
