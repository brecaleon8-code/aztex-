import { useMemo, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Palette } from 'lucide-react';
import { ASSET_UNIVERSE } from '@/lib/mock/assets';
import { fmtPct, fmtPrice } from '@/lib/format';
import { useMarketStore } from '@/stores/useMarketStore';
import { useChartStore } from '@/stores/useChartStore';
import { useThemeStore } from '@/stores/useThemeStore';
import { usePositionStore } from '@/stores/usePositionStore';
import { flattenAll } from '@/stores/trading';
import { useNewsStore } from '@/stores/useNewsStore';
import { useUiStore } from '@/stores/useUiStore';
import { useWorkspaceStore } from '@/workspace/useWorkspaceStore';
import { REGISTRY } from '@/workspace/registry';
import { TEMPLATES } from '@/workspace/templates';
import type { ChartMode, Timeframe } from '@/types';
import { openStudio } from '../studioLauncher';
import { ACCOUNT_NAV, NAV, scopeForPath } from './nav';

export type SearchGroup = 'Command' | 'Symbols' | 'Windows' | 'Go to' | 'Workspaces' | 'Chart' | 'Actions';
export interface SearchItem {
  id: string;
  group: SearchGroup;
  label: ReactNode;
  /** What the query is matched against. */
  text: string;
  hint?: ReactNode;
  run: () => void;
  /** Only offered for queries that pass (e.g. "in a new chart window" needs "new", "window" or "tab"). */
  when?: (q: string) => boolean;
  /** Shown before anything is typed. */
  suggest?: boolean;
}

/** "⌘K" on Apple platforms, "Ctrl K" elsewhere. */
export const MOD_KEY = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent) ? '⌘K' : 'Ctrl K';
const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1d'];
const MODES: [ChartMode, string][] = [
  ['candles', 'Candles'],
  ['heikin', 'Heikin-Ashi'],
  ['bars', 'OHLC bars'],
  ['line', 'Line'],
  ['area', 'Area'],
  ['renko', 'Renko'],
  ['footprint', 'Footprint (bid × ask)'],
];
const NEW_WINDOW = /\b(new|window|tab)\b/i;

/**
 * Everything the top search can find besides typed commands: symbols, windows, pages, workspace
 * tabs and layouts, chart settings and actions. A symbol or window opens in the app you are on
 * (pages that have no windows open it on the terminal).
 */
export function useSearchItems(pathname: string): SearchItem[] {
  const navigate = useNavigate();
  const assets = useMarketStore((s) => s.assets);
  const allWs = useWorkspaceStore((s) => s.workspaces);
  const activeWs = useWorkspaceStore((s) => s.active.terminal);
  const theme = useThemeStore((s) => s.theme);
  const profile = useChartStore((s) => s.profile);
  const hasPositions = usePositionStore((s) => s.positions.length > 0);

  return useMemo(() => {
    const scope = scopeForPath(pathname);
    const toTerminal = () => {
      if (!pathname.startsWith('/terminal')) navigate('/terminal');
    };
    const items: SearchItem[] = [];
    for (const a of ASSET_UNIVERSE) {
      const live = assets[a.symbol];
      items.push({
        id: `sym-${a.symbol}`,
        group: 'Symbols',
        label: (
          <>
            <b className="mono">{a.symbol}</b> <span className="faint">{a.name}</span>
          </>
        ),
        text: `${a.symbol} ${a.name}`,
        hint: live && (
          <span className="mono">
            {fmtPrice(live.price)} <span className={live.change24h >= 0 ? 'up' : 'down'}>{fmtPct(live.change24h)}</span>
          </span>
        ),
        run: () => {
          useMarketStore.getState().select(a.symbol);
          if (!scope) navigate('/terminal');
        },
      });
      items.push({
        id: `tab-${a.symbol}`,
        group: 'Symbols',
        label: `${a.symbol} in a new chart window`,
        text: `${a.symbol} in a new chart window ${a.name} tab`,
        when: (q) => NEW_WINDOW.test(q),
        run: () => {
          toTerminal();
          requestAnimationFrame(() => useWorkspaceStore.getState().addWindow('chart', { linkGroup: null, settings: { symbol: a.symbol, tf: useMarketStore.getState().timeframe } }));
        },
      });
    }
    for (const d of Object.values(REGISTRY)) {
      const Icon = d.icon;
      items.push({
        id: `win-${d.type}`,
        group: 'Windows',
        label: (
          <>
            <Icon size={13} /> Open {d.title}
          </>
        ),
        text: `Add ${d.title} window · open ${d.title} ${d.type}`,
        hint: 'window',
        run: () => {
          // Docked apps take it into their active tab; plain pages open it on the terminal.
          if (!scope) navigate('/terminal');
          requestAnimationFrame(() => useWorkspaceStore.getState().addWindow(d.type, { scope: scope ?? 'terminal' }));
        },
      });
    }
    for (const n of [...NAV, ACCOUNT_NAV])
      items.push({ id: `nav-${n.to}`, group: 'Go to', label: n.label, text: n.label, hint: <kbd className="cm-kbd">{n.key}</kbd>, run: () => navigate(n.to), suggest: true });
    items.push({ id: 'nav-portfolio', group: 'Go to', label: 'Portfolio', text: 'Portfolio assets holdings allocation balances', run: () => navigate('/account#portfolio'), suggest: true });
    items.push({ id: 'studio', group: 'Go to', label: 'Aztex Studio (opens its own window)', text: 'Aztex Studio editor metaeditor indicator strategy backtest', hint: <kbd className="cm-kbd">F4</kbd>, run: () => void openStudio() });
    for (const w of allWs.filter((x) => x.scope === 'terminal'))
      items.push({
        id: `ws-${w.id}`,
        group: 'Workspaces',
        label: `${w.name} tab`,
        text: `${w.name} workspace tab`,
        hint: w.id === activeWs ? 'current' : undefined,
        suggest: true,
        run: () => {
          useWorkspaceStore.getState().setActive('terminal', w.id);
          toTerminal();
        },
      });
    for (const t of TEMPLATES.filter((x) => x.scope === 'terminal'))
      items.push({
        id: `tpl-${t.id}`,
        group: 'Workspaces',
        label: `New ${t.name} tab`,
        text: `New ${t.name} tab layout template ${t.hint}`,
        hint: t.hint,
        run: () => {
          useWorkspaceStore.getState().openWorkspace('terminal', t.id);
          toTerminal();
        },
      });
    for (const tf of TIMEFRAMES) items.push({ id: `tf-${tf}`, group: 'Chart', label: `Timeframe ${tf}`, text: `Timeframe ${tf} interval`, run: () => useMarketStore.getState().setTimeframe(tf) });
    for (const [m, label] of MODES) items.push({ id: `mode-${m}`, group: 'Chart', label: `Chart type: ${label}`, text: `Chart type style ${label}`, run: () => useChartStore.getState().setMode(m) });
    items.push({
      id: 'chart-settings',
      group: 'Chart',
      label: 'Chart settings: colours, theme, data feed',
      text: 'Chart settings colours appearance candle colour color properties bull bear palette',
      hint: <kbd className="cm-kbd">F8</kbd>,
      suggest: true,
      run: () => {
        toTerminal();
        requestAnimationFrame(() => useUiStore.getState().openChartMenu());
      },
    });
    items.push({ id: 'vp', group: 'Chart', label: `${profile ? 'Hide' : 'Show'} volume profile`, text: `${profile ? 'Hide' : 'Show'} volume profile vp poc value area`, run: () => useChartStore.getState().toggleProfile() });
    const act = (id: string, label: string, text: string, run: () => void, extra: Partial<SearchItem> = {}) => items.push({ id, group: 'Actions', label, text: `${label} ${text}`, run, ...extra });
    act('theme', `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`, 'appearance dark light mode', () => useThemeStore.getState().toggleTheme(), { hint: <Palette size={12} />, suggest: true });
    act('deposit', 'Add crypto (deposit)', 'deposit fund wallet address receive', () => useUiStore.getState().openDeposit(), { suggest: true });
    act('news-left', 'Pin news to the left of the screen', 'headlines calendar side panel dock', () => useNewsStore.getState().pinTo('left'), { suggest: true });
    act('news-right', 'Pin news to the right of the screen', 'headlines calendar side panel dock', () => useNewsStore.getState().pinTo('right'), { suggest: true });
    act('news', 'Show or hide the news panel', 'headlines economic calendar events cpi fomc toggle dock', () => useNewsStore.getState().toggleDock());
    act('news-cal', 'Open economic calendar', 'events cpi nfp fomc ecb unlocks', () => useNewsStore.setState({ pinned: true, collapsed: false, tab: 'calendar' }));
    act('reset', 'Reset workspace layout', 'tab arrangement default', () => useWorkspaceStore.getState().resetLayout());
    act('src-mock', 'Data source: simulated', 'feed mock', () => useMarketStore.getState().setProvider('mock'));
    act('src-live', 'Data source: Binance live', 'feed real', () => useMarketStore.getState().setProvider('live'));
    act('redeem', 'Redeem partner / LP code', 'referral fee tier discount', () => navigate('/account#fees'));
    act('get-studio', 'Install Aztex Studio (desktop app)', 'download studio editor install app', () => navigate('/get-studio'));
    act('new-strategy', 'Build a strategy / indicator in Studio', 'studio backtest custom', () => void openStudio());
    if (hasPositions) act('flatten', 'Flatten all positions', 'close all', () => void flattenAll());
    return items;
  }, [pathname, assets, navigate, allWs, activeWs, theme, profile, hasPositions]);
}
