import { useEffect, useMemo } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Segmented } from '@/components/ui/Segmented';
import { useOnchainStore } from '@/stores/useOnchainStore';
import { useScannerStore } from '@/stores/useScannerStore';
import { assetOf } from '@/lib/onchain/scanFilter';
import { fmtUsdShort } from '@/modules/onchain/common';
import { NetflowChart } from '@/modules/onchain/FlowMonitor';
import { Explorer } from '@/modules/onchain/Explorer';
import { ScannerFeed } from './ScannerFeed';
import { NotifySettings } from './NotifySettings';
import { FocusedTransfer } from './FocusedTransfer';
import { MarketShare } from './MarketShare';
import { ComparisonChart } from './ComparisonChart';
import './discovery.css';

type Tab = 'scanner' | 'explorer' | 'markets';
const TABS: Tab[] = ['scanner', 'explorer', 'markets'];

/**
 * Discovery: on-chain activity and the market in one place.
 * Scanner — large transfers as they happen, your filters, and what notifies you.
 * Explorer — look up any transaction, wallet, block or token; advanced alerts and fees.
 * Markets — dominance and relative performance.
 */
export function DiscoveryPage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab') as Tab | null;
  const tab: Tab = raw && TABS.includes(raw) ? raw : 'scanner';
  const transfer = params.get('transfer');
  const { hash } = useLocation();
  // Arriving from a notification: the transfer card is at the top of the page.
  useEffect(() => {
    if (transfer) document.querySelector('[data-testid="focused-transfer"]')?.scrollIntoView({ block: 'start' });
  }, [transfer]);
  // "What notifies you" links land on the notification settings.
  useEffect(() => {
    if (hash !== '#notify') return;
    const el = document.getElementById('notify');
    el?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    el?.classList.add('flash');
    const t = setTimeout(() => el?.classList.remove('flash'), 1400);
    return () => clearTimeout(t);
  }, [hash, tab]);
  return (
    <div className="disc" data-testid="discovery">
      <header className="disc-head">
        <h1>Discovery</h1>
        <Segmented<Tab>
          value={tab}
          onChange={(t) => setParams(t === 'scanner' ? {} : { tab: t })}
          ariaLabel="Discovery section"
          options={[
            { value: 'scanner', label: 'Scanner' },
            { value: 'explorer', label: 'Explorer' },
            { value: 'markets', label: 'Markets' },
          ]}
        />
      </header>
      {tab === 'scanner' && <ScannerTab transfer={transfer} onCloseTransfer={() => setParams({})} />}
      {tab === 'explorer' && <Explorer />}
      {tab === 'markets' && (
        <div className="disc-markets">
          <MarketShare />
          <ComparisonChart />
        </div>
      )}
    </div>
  );
}

function ScannerTab({ transfer, onCloseTransfer }: { transfer: string | null; onCloseTransfer: () => void }) {
  return (
    <div className="disc-scan">
      <div className="disc-main">
        {transfer && <FocusedTransfer id={transfer} onClose={onCloseTransfer} />}
        <FlowSummary />
        <section className="disc-card disc-feed">
          <ScannerFeed focusId={transfer} />
        </section>
      </div>
      <aside className="disc-side">
        <section className="disc-card" id="notify" data-testid="notify-card">
          <h2 className="disc-card-title">Notifications</h2>
          <NotifySettings />
        </section>
        <NetflowChart />
      </aside>
    </div>
  );
}

/** The last hour at a glance, for the assets and network the scanner shows. */
function FlowSummary() {
  const all = useOnchainStore((s) => s.transfers);
  const view = useScannerStore((s) => s.view);
  const h = useMemo(() => {
    const since = Date.now() - 3_600_000;
    let inflow = 0;
    let outflow = 0;
    let big = 0;
    for (const t of all) {
      if (t.time < since || (view.network !== '*' && t.network !== view.network) || (view.assets.length && !view.assets.includes(assetOf(t)))) continue;
      if (t.kind === 'exchange_inflow') inflow += t.usd;
      if (t.kind === 'exchange_outflow') outflow += t.usd;
      if (t.usd >= 10_000_000) big++;
    }
    return { inflow, outflow, net: inflow - outflow, big };
  }, [all, view.assets, view.network]);
  return (
    <div className="disc-stats" data-testid="flow-summary">
      <div>
        <span className="disc-stat-k">Deposited to exchanges · 1h</span>
        <span className="disc-stat-v">{fmtUsdShort(h.inflow)}</span>
      </div>
      <div>
        <span className="disc-stat-k">Withdrawn · 1h</span>
        <span className="disc-stat-v">{fmtUsdShort(h.outflow)}</span>
      </div>
      <div title="Deposits minus withdrawals. Positive means more moved onto exchanges.">
        <span className="disc-stat-k">Net to exchanges</span>
        <span className={`disc-stat-v ${h.net > 0 ? 'down' : 'up'}`}>{fmtUsdShort(h.net)}</span>
      </div>
      <div>
        <span className="disc-stat-k">Moves of $10M+</span>
        <span className="disc-stat-v">{h.big}</span>
      </div>
    </div>
  );
}
