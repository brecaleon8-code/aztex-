import { useEffect, useMemo, useState } from 'react';
import { useMarketStore } from '@/stores/useMarketStore';
import { useChartStore } from '@/stores/useChartStore';
import { atrBox } from '@/lib/chart/renko';
import { fmtStep } from '@/lib/format';

/**
 * Renko box size: automatic (ATR 14 of the loaded history) or a fixed price step. Shown on the
 * chart's toolbar and in the chart settings while the chart is Renko.
 */
export function RenkoBoxControl({ label = true, testId = 'renko-box' }: { label?: boolean; testId?: string }) {
  const candles = useMarketStore((s) => s.candles);
  const renkoBox = useChartStore((s) => s.renkoBox);
  const setRenkoBox = useChartStore((s) => s.setRenkoBox);
  const auto = useMemo(() => atrBox(candles), [candles]);
  const [draft, setDraft] = useState('');
  useEffect(() => {
    setDraft(renkoBox == null ? '' : String(renkoBox));
  }, [renkoBox]);
  const commit = () => {
    const v = parseFloat(draft);
    setRenkoBox(Number.isFinite(v) && v > 0 ? v : null);
  };
  return (
    <label className="renko-box" title="Renko box size. Leave empty for automatic (ATR 14).">
      {label && <span className="faint">Box</span>}
      <input
        className="input mono"
        inputMode="decimal"
        value={draft}
        placeholder={auto ? `auto ${fmtStep(auto)}` : 'auto'}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
        aria-label="Renko box size"
        data-testid={testId}
      />
      {renkoBox != null && (
        <button className="cw-btn" onClick={() => setRenkoBox(null)} title="Back to automatic (ATR)">
          Auto
        </button>
      )}
    </label>
  );
}
