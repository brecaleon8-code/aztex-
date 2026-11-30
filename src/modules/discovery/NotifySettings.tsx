import { Link } from 'react-router-dom';
import { useScannerStore } from '@/stores/useScannerStore';
import { describeFilter } from '@/lib/onchain/scanFilter';
import { FilterControls } from './FilterControls';

/**
 * What raises a notification in the bell: on or off, then assets, activity, size and network —
 * independent of what the scanner list shows. The sentence on top says it plainly.
 */
export function NotifySettings() {
  const notify = useScannerStore((s) => s.notify);
  const view = useScannerStore((s) => s.view);
  const setNotify = useScannerStore((s) => s.setNotify);
  return (
    <div className={`ns ${notify.enabled ? '' : 'off'}`} data-testid="notify-settings">
      <label className="ns-toggle">
        <span className="ns-toggle-text">
          <b>Notify me</b>
          <span>when on-chain activity matches</span>
        </span>
        <span className="oc-switch">
          <input type="checkbox" checked={notify.enabled} onChange={(e) => setNotify({ enabled: e.target.checked })} aria-label="Notify me about matching on-chain activity" data-testid="notify-enabled" />
          <span />
        </span>
      </label>
      <p className="ns-sentence" data-testid="notify-summary">
        {notify.enabled ? describeFilter(notify) : 'Notifications are off.'}
      </p>
      <div className="ns-controls" aria-disabled={!notify.enabled}>
        <FilterControls f={notify} set={setNotify} idPrefix="notify" />
      </div>
      <div className="ns-foot">
        <button className="btn sm ghost" onClick={() => setNotify({ assets: view.assets, kinds: view.kinds, minUsd: view.minUsd, network: view.network })} data-testid="notify-copy-view">
          Same as the scanner
        </button>
        <span className="spacer" />
        <Link to="/discovery?tab=explorer" className="ns-more">
          Wallets, fees &amp; unusual activity →
        </Link>
      </div>
    </div>
  );
}
