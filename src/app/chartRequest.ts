import { activeWorkspace, useWorkspaceStore } from '@/workspace/useWorkspaceStore';
import { useChartStore } from '@/stores/useChartStore';
import type { IndicatorInstance } from '@/types';

/**
 * Studio adds indicators and strategies to "the chart". If the terminal's open tab has no chart
 * (a fresh drawing board, say), the request brings one into view: another tab with a chart, or a
 * new chart window when no tab has one. Studio runs in its own window, so the request travels
 * through storage.
 */
const KEY = 'aztex.chartRequest';

interface Pending {
  at: number;
  /** Indicators Studio just added: they stay on whichever chart comes into view. */
  indicators: IndicatorInstance[];
}

const read = (): Pending | null => {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<Pending>;
    return { at: p.at ?? Date.now(), indicators: Array.isArray(p.indicators) ? p.indicators : [] };
  } catch {
    return null;
  }
};

export function requestChart(indicators: IndicatorInstance[] = []) {
  try {
    const prev = read();
    localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), indicators: [...(prev?.indicators ?? []), ...indicators] }));
  } catch {
    /* storage blocked: the terminal simply stays as it is */
  }
}

/** Makes sure a chart is on screen in the terminal. */
export function showAChart() {
  const s = useWorkspaceStore.getState();
  const hasChart = (w: { windows: Record<string, { type: string }> } | undefined) => !!w && Object.values(w.windows).some((x) => x.type === 'chart');
  if (hasChart(activeWorkspace('terminal'))) return;
  const other = s.workspaces.find((w) => w.scope === 'terminal' && hasChart(w));
  if (other) s.setActive('terminal', other.id);
  else s.addWindow('chart', { scope: 'terminal' });
}

/** Handles requests made before this window opened and while it is open. */
export function startChartRequests(): () => void {
  const take = () => {
    const pending = read();
    if (!pending) return;
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
    showAChart();
    // Bringing a chart into view loads its own look; keep what Studio added on top of it.
    const have = new Set(useChartStore.getState().indicators.map((i) => i.id));
    const missing = pending.indicators.filter((i) => !have.has(i.id));
    if (missing.length) useChartStore.setState((s) => ({ indicators: [...s.indicators, ...missing] }));
  };
  take();
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY && e.newValue) take();
  };
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}
