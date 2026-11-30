import { ACTIVITIES, activityOn, SCAN_ASSETS, SCAN_SIZES, toggleActivity, toggleAsset, type ScanFilter } from '@/lib/onchain/scanFilter';
import { NETWORKS } from '@/lib/onchain/networks';
import type { NetworkId } from '@/lib/onchain/types';
import { fmtUsdShort } from '@/modules/onchain/common';

/** Chips, size and network: the same controls for what you see and what notifies you. */
export function FilterControls({ f, set, idPrefix }: { f: ScanFilter; set: (p: Partial<ScanFilter>) => void; idPrefix: string }) {
  return (
    <div className="sc-controls">
      <div className="sc-row" role="group" aria-label="Assets">
        <span className="sc-label">Assets</span>
        <button className={`sc-chip ${f.assets.length === 0 ? 'on' : ''}`} aria-pressed={f.assets.length === 0} onClick={() => set({ assets: [] })} data-testid={`${idPrefix}-asset-all`}>
          All
        </button>
        {SCAN_ASSETS.map((a) => (
          <button key={a} className={`sc-chip ${f.assets.includes(a) ? 'on' : ''}`} aria-pressed={f.assets.includes(a)} onClick={() => set({ assets: toggleAsset(f, a) })} data-testid={`${idPrefix}-asset-${a}`}>
            {a}
          </button>
        ))}
      </div>
      <div className="sc-row" role="group" aria-label="Activity">
        <span className="sc-label">Activity</span>
        <button className={`sc-chip ${f.kinds.length === 0 ? 'on' : ''}`} aria-pressed={f.kinds.length === 0} onClick={() => set({ kinds: [] })} data-testid={`${idPrefix}-act-all`}>
          All
        </button>
        {ACTIVITIES.map((a) => (
          <button key={a.id} className={`sc-chip ${activityOn(f, a.id) ? 'on' : ''}`} aria-pressed={activityOn(f, a.id)} onClick={() => set({ kinds: toggleActivity(f, a.id) })} data-testid={`${idPrefix}-act-${a.id}`}>
            {a.label}
          </button>
        ))}
      </div>
      <div className="sc-row">
        <span className="sc-label">Size</span>
        <select className="input sc-select" value={f.minUsd} onChange={(e) => set({ minUsd: +e.target.value })} aria-label="Minimum size" data-testid={`${idPrefix}-size`}>
          {SCAN_SIZES.map((v) => (
            <option key={v} value={v}>
              {fmtUsdShort(v)} or more
            </option>
          ))}
        </select>
        <select className="input sc-select" value={f.network} onChange={(e) => set({ network: e.target.value as NetworkId | '*' })} aria-label="Network" data-testid={`${idPrefix}-network`}>
          <option value="*">Any network</option>
          {NETWORKS.map((n) => (
            <option key={n.id} value={n.id}>
              {n.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
