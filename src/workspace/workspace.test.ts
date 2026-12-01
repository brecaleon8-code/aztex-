import { afterEach, beforeEach, describe, expect, it, onTestFinished } from 'vitest';
import { Model } from 'flexlayout-react';
import { useMarketStore } from '@/stores/useMarketStore';
import { addTab, boardSignature, makeWindow, reconcileWindows, remapIds, signature, stacks, tabIds, tabOf } from './layoutModel';
import { fitToArea, overlaps } from './boardGeometry';
import { boardAreas } from './boardAreas';
import { TEMPLATES } from './templates';
import { parsePersisted, PERSIST_VERSION } from './repository';
import { freshWorkspaceState, startChartViewSync, useWorkspaceStore, windowSymbol, workspaceStateFrom } from './useWorkspaceStore';
import { DEFAULT_CHART_INDICATORS, useChartStore } from '@/stores/useChartStore';
import { DEFAULT_GROUPS, useLinkStore } from './useLinkStore';
import { startLinkSync } from './linkSync';
import type { Workspace } from './types';

const terminal = () => {
  const s = useWorkspaceStore.getState();
  return s.workspaces.find((w) => w.id === s.active.terminal)!;
};
const winOf = (ws: Workspace, type: string) => Object.values(ws.windows).find((w) => w.type === type)!;

beforeEach(() => {
  localStorage.clear();
  useWorkspaceStore.setState(freshWorkspaceState());
  useLinkStore.setState({ groups: { ...DEFAULT_GROUPS }, active: { kind: 'group', color: 'red' } });
  useMarketStore.setState({ selected: 'BTC', timeframe: '1m' });
});

/** The terminal starts on Monitoring with Trading beside it; these tests work on the Trading tab. */
const toTrading = () => {
  const s = useWorkspaceStore.getState();
  s.setActive('terminal', s.workspaces.find((w) => w.scope === 'terminal' && w.name === 'Trading')!.id);
};

describe('layout model', () => {
  it('every template builds a valid tree whose tabs are exactly its windows', () => {
    for (const t of TEMPLATES) {
      const { dock, windows, kind, board } = t.build();
      if (kind === 'board') {
        // A board keeps positions, not a tree: one rect per window.
        expect(Object.keys(board ?? {}).sort()).toEqual(Object.keys(windows).sort());
        continue;
      }
      expect(tabIds(dock).sort()).toEqual(Object.keys(windows).sort());
      expect(reconcileWindows(dock, windows)).toEqual(windows);
      // flexlayout accepts it and serializes back to the same arrangement.
      expect(signature(Model.fromJson(dock).toJson(), windows)).toBe(signature(dock, windows));
    }
  });

  it('the Trading template links Monitor, Chart, Order book and Ticket in one group', () => {
    const { windows } = TEMPLATES.find((t) => t.id === 'tpl-trading')!.build();
    const groups = Object.values(windows).map((w) => [w.type, w.linkGroup]);
    expect(groups).toEqual(expect.arrayContaining([['monitor', 'red'], ['chart', 'red'], ['orderbook', 'red'], ['ticket', 'red'], ['blotter', null]]));
  });

  it('a fresh terminal opens on a blank board, with Monitoring and Trading beside it; Monitoring is all one red group', () => {
    const fresh = freshWorkspaceState();
    const tabs = fresh.workspaces.filter((w) => w.scope === 'terminal');
    expect(tabs.map((w) => w.name)).toEqual(['My board', 'Monitoring', 'Trading']);
    expect(fresh.active.terminal).toBe(tabs[0].id);
    expect(tabs[0]).toMatchObject({ kind: 'board', board: {}, windows: {} });
    const { windows } = TEMPLATES.find((t) => t.id === 'tpl-monitoring')!.build();
    const ws = Object.values(windows);
    expect(ws.map((w) => w.type).sort()).toEqual(['chart', 'monitor', 'news', 'news', 'quote']);
    expect(ws.every((w) => w.linkGroup === 'red')).toBe(true);
    expect(ws.find((w) => w.type === 'monitor' && w.settings.list === 'overview')).toBeTruthy();
    expect(ws.find((w) => w.type === 'chart')!.settings).toMatchObject({ tf: '1d', view: { mode: 'area' } });
  });

  it('tabs saved by version 1 keep their arrangement and gain Monitoring in front, once', () => {
    const v1 = freshWorkspaceState().workspaces.filter((w) => w.scope !== 'terminal' || w.name === 'Trading').map(({ kind: _k, board: _b, ...w }) => w);
    const trading = v1.find((w) => w.scope === 'terminal')!;
    const p = parsePersisted(JSON.parse(JSON.stringify({ version: 1, workspaces: v1, active: { terminal: trading.id }, layouts: [] })))!;
    expect(p.upgradedFrom).toBe(1);
    const st = workspaceStateFrom(p);
    const tabs = st.workspaces.filter((w) => w.scope === 'terminal');
    // Both later additions arrive once, in front: the board (v3) and Monitoring (v2).
    expect(tabs.map((w) => w.name)).toEqual(['My board', 'Monitoring', 'Trading']);
    expect(tabs[2].id).toBe(trading.id);
    expect(signature(tabs[2].dock, tabs[2].windows)).toBe(signature(trading.dock, trading.windows));
    expect(st.active.terminal).toBe(tabs[0].id);
    // Saved again (current version) and read back: nothing added a second time.
    const again = parsePersisted(JSON.parse(JSON.stringify({ version: PERSIST_VERSION, workspaces: st.workspaces, active: st.active, layouts: [] })))!;
    expect(again.upgradedFrom).toBeUndefined();
    expect(workspaceStateFrom(again).workspaces.filter((w) => w.scope === 'terminal')).toHaveLength(3);
  });

  it('each terminal tab brings its own chart look; a chart set up beforehand keeps its look', () => {
    const factory = () => useChartStore.setState({ mode: 'candles', indicators: DEFAULT_CHART_INDICATORS, profile: true, bookProfile: true, renkoBox: null });
    factory();
    let stop = startChartViewSync();
    expect(terminal().kind).toBe('board'); // the blank board has no chart: the look is untouched
    expect(useChartStore.getState().mode).toBe('candles');
    const monId = useWorkspaceStore.getState().workspaces.find((w) => w.name === 'Monitoring')!.id;
    useWorkspaceStore.getState().setActive('terminal', monId);
    const mon = terminal();
    expect(mon.name).toBe('Monitoring');
    expect(useChartStore.getState().mode).toBe('area');
    expect(useChartStore.getState().indicators).toEqual([]);
    toTrading();
    expect(useChartStore.getState().mode).toBe('candles');
    expect(useChartStore.getState().indicators.map((i) => i.id)).toEqual(['ema21', 'vwap', 'vol']);
    useWorkspaceStore.getState().setActive('terminal', mon.id);
    expect(useChartStore.getState().mode).toBe('area');
    stop();

    // A look someone already set (e.g. Studio's "Show on chart") wins over the template's.
    const st0 = freshWorkspaceState();
    useWorkspaceStore.setState({ ...st0, active: { ...st0.active, terminal: st0.workspaces.find((w) => w.name === 'Monitoring')!.id }, activeChart: Object.values(st0.workspaces.find((w) => w.name === 'Monitoring')!.windows).find((w) => w.type === 'chart')!.id });
    const custom = [{ id: 'z', kind: 'rsi', type: 'oscillator', color: '#fff', period: 14 }] as typeof DEFAULT_CHART_INDICATORS;
    useChartStore.setState({ mode: 'candles', indicators: custom });
    stop = startChartViewSync();
    expect(useChartStore.getState().indicators).toBe(custom);
    expect(winOf(terminal(), 'chart').settings.view).toMatchObject({ mode: 'candles', indicators: custom });
    stop();
    factory();
  });

  it('round-trips through JSON storage unchanged', () => {
    const s = useWorkspaceStore.getState();
    const raw = JSON.parse(JSON.stringify({ version: PERSIST_VERSION, workspaces: s.workspaces, active: s.active, layouts: s.layouts }));
    const back = parsePersisted(raw)!;
    expect(back.workspaces.map((w) => signature(w.dock, w.windows))).toEqual(s.workspaces.map((w) => signature(w.dock, w.windows)));
    expect(back.workspaces.map((w) => w.windows)).toEqual(s.workspaces.map((w) => w.windows));
    expect(back.active).toEqual(s.active);
  });

  it('rejects unreadable storage instead of crashing (the app falls back to templates)', () => {
    expect(parsePersisted(null)).toBeNull();
    expect(parsePersisted({ version: 99, workspaces: [] })).toBeNull();
    expect(parsePersisted({ version: PERSIST_VERSION, workspaces: [{ id: 1 }, { id: 'x', name: 'x', scope: 'terminal', dock: {}, windows: {} }] })!.workspaces).toEqual([]);
    localStorage.setItem('aztex.workspaces', '{not json');
    expect(freshWorkspaceState().workspaces.filter((w) => w.scope === 'terminal').map((w) => w.name)).toEqual(['My board', 'Monitoring', 'Trading']);
  });

  it('remaps window ids without changing the arrangement', () => {
    const { dock, windows } = TEMPLATES[0].build();
    const copy = remapIds(dock, windows);
    expect(Object.keys(copy.windows).some((id) => id in windows)).toBe(false);
    expect(signature(copy.dock, copy.windows)).toBe(signature(dock, windows));
  });

  it('adds a tab to the given, active or first stack', () => {
    const { dock } = TEMPLATES[0].build();
    const w = makeWindow('news');
    const next = addTab(dock, tabOf(w));
    expect(stacks(next)[0]).toContain(w.id);
    expect(tabIds(dock)).not.toContain(w.id);
  });
});

describe('saved layouts', () => {
  beforeEach(toTrading);
  it('Save as, rearrange, then restore: same arrangement, sizes, tabs and link groups', () => {
    const st = useWorkspaceStore.getState();
    const ws = terminal();
    const before = signature(ws.dock, ws.windows);
    useLinkStore.getState().setGroup('red', 'SOL');
    const id = st.saveLayoutAs('My desk');
    expect(useWorkspaceStore.getState().layouts.find((l) => l.id === id)!.links.red).toBe('SOL');
    expect(terminal().name).toBe('My desk');

    // Rearrange: change sizes and unlink the chart.
    const dock = structuredClone(terminal().dock);
    (dock.layout.children![0] as { weight: number }).weight = 40;
    st.setDock(terminal().id, dock);
    st.patchWindow(winOf(terminal(), 'chart').id, { linkGroup: null });
    useLinkStore.getState().setGroup('red', 'ETH');
    expect(signature(terminal().dock, terminal().windows)).not.toBe(before);

    st.loadLayout(id);
    expect(signature(terminal().dock, terminal().windows)).toBe(before);
    expect(useLinkStore.getState().groups.red).toBe('SOL');
  });

  it('Reset reverts to the layout, Delete drops it, closing the last tab reopens the template', () => {
    const st = useWorkspaceStore.getState();
    const before = signature(terminal().dock, terminal().windows);
    st.closeWindow(winOf(terminal(), 'blotter').id);
    expect(Object.values(terminal().windows).some((w) => w.type === 'blotter')).toBe(false);
    st.resetLayout();
    expect(signature(terminal().dock, terminal().windows)).toBe(before);

    st.saveLayoutAs('Temp');
    st.deleteLayout();
    expect(useWorkspaceStore.getState().layouts).toHaveLength(0);

    // Closing every tab leaves the default layout open.
    const ids = useWorkspaceStore.getState().workspaces.filter((w) => w.scope === 'terminal').map((w) => w.id);
    for (const id of ids) st.closeWorkspace(id);
    const left = useWorkspaceStore.getState().workspaces.filter((w) => w.scope === 'terminal');
    expect(left).toHaveLength(1);
    expect(ids).not.toContain(left[0].id);
    expect(left[0].name).toBe('My board');
  });

  it('opens new tabs from templates with unique names and reorders them', () => {
    const st = useWorkspaceStore.getState();
    const a = st.openWorkspace('terminal', 'tpl-research');
    const b = st.openWorkspace('terminal', 'tpl-research');
    const names = () => useWorkspaceStore.getState().workspaces.filter((w) => w.scope === 'terminal').map((w) => w.name);
    expect(names()).toEqual(['My board', 'Monitoring', 'Trading', 'Research', 'Research 2']);
    st.moveWorkspace(b, 0);
    expect(names()).toEqual(['Research 2', 'My board', 'Monitoring', 'Trading', 'Research']);
    expect(useWorkspaceStore.getState().active.terminal).toBe(b);
    st.setActive('terminal', a);
    expect(terminal().id).toBe(a);
  });
});

describe('link groups', () => {
  let stop: () => void;
  beforeEach(toTrading);
  beforeEach(() => {
    stop = startLinkSync();
  });
  afterEach(() => stop());

  it('a group symbol change reaches every linked window and the market, not unlinked windows', () => {
    const st = useWorkspaceStore.getState();
    const ws = terminal();
    const chart = winOf(ws, 'chart');
    const book = winOf(ws, 'orderbook');
    const extra = st.addWindow('chart', { linkGroup: null, settings: { symbol: 'DOGE', tf: '5m' } });
    st.focusWindow(winOf(ws, 'monitor').id);
    useLinkStore.getState().setGroup('red', 'ETH');
    const fresh = terminal();
    expect(windowSymbol(fresh.windows[chart.id])).toBe('ETH');
    expect(windowSymbol(fresh.windows[book.id])).toBe('ETH');
    expect(windowSymbol(fresh.windows[extra])).toBe('DOGE');
    expect(useMarketStore.getState().selected).toBe('ETH');
  });

  it('focusing an unlinked window streams its symbol; the group keeps its own', () => {
    const st = useWorkspaceStore.getState();
    const extra = st.addWindow('chart', { linkGroup: null, settings: { symbol: 'XRP', tf: '15m' } });
    st.focusWindow(extra);
    expect(useMarketStore.getState().selected).toBe('XRP');
    expect(useMarketStore.getState().timeframe).toBe('15m');
    expect(useWorkspaceStore.getState().activeChart).toBe(extra);
    expect(useLinkStore.getState().groups.red).toBe('BTC');
    // Back to the red chart: the market follows the group again.
    st.focusWindow(winOf(terminal(), 'chart').id);
    expect(useMarketStore.getState().selected).toBe('BTC');
  });

  it('a symbol picked elsewhere (command line, palette) lands in the active group', () => {
    useWorkspaceStore.getState().focusWindow(winOf(terminal(), 'monitor').id);
    useMarketStore.getState().select('SOL');
    expect(useLinkStore.getState().groups.red).toBe('SOL');
    useMarketStore.getState().setTimeframe('4h');
    expect(winOf(terminal(), 'chart').settings.tf).toBe('4h');
  });

  it('relinking a window joins the group; unlinking keeps the symbol it showed', () => {
    const st = useWorkspaceStore.getState();
    const book = winOf(terminal(), 'orderbook');
    st.patchWindow(book.id, { linkGroup: null });
    expect(windowSymbol(terminal().windows[book.id])).toBe('BTC');
    useLinkStore.getState().setGroup('red', 'ETH');
    expect(windowSymbol(terminal().windows[book.id])).toBe('BTC');
    st.patchWindow(book.id, { linkGroup: 'blue' });
    expect(windowSymbol(terminal().windows[book.id])).toBe(DEFAULT_GROUPS.blue);
  });
});

describe('drawing board', () => {
  it('adds windows in free spots or where dropped; moves, raises and closes them; positions survive storage', () => {
    const st = useWorkspaceStore.getState();
    expect(terminal().kind).toBe('board');
    const a = st.addWindow('chart');
    const b = st.addWindow('monitor');
    const r = terminal().board!;
    expect(overlaps(r[a], r[b])).toBe(false);
    const c = st.addWindow('news', { at: { x: 503, y: 301 } });
    expect(terminal().board![c]).toMatchObject({ x: 504, y: 304 }); // dropped, on the grid
    st.setBoardRect(a, { x: 40, y: 48, w: 600, h: 400 });
    expect(terminal().board![a]).toMatchObject({ x: 40, y: 48, w: 600, h: 400 });
    st.raiseWindow(a);
    const zs = Object.values(terminal().board!).map((x) => x.z);
    expect(terminal().board![a].z).toBe(Math.max(...zs));
    expect(zs.filter((z) => z === terminal().board![a].z)).toHaveLength(1);

    const s = useWorkspaceStore.getState();
    const back = parsePersisted(JSON.parse(JSON.stringify({ version: PERSIST_VERSION, workspaces: s.workspaces, active: s.active, layouts: s.layouts })))!;
    const ws = back.workspaces.find((w) => w.id === terminal().id)!;
    expect(ws.kind).toBe('board');
    expect(ws.board).toEqual(terminal().board);

    st.closeWindow(b);
    expect(terminal().board![b]).toBeUndefined();
    expect(terminal().windows[b]).toBeUndefined();
  });

  it('a board laid out on a bigger screen is edited as shown, so nothing jumps; new windows land on screen', () => {
    const st = useWorkspaceStore.getState();
    const a = st.addWindow('chart');
    st.setBoardRect(a, { x: 1200, y: 40, w: 700, h: 400 }); // laid out on a wide screen
    const b = st.addWindow('monitor');
    const id = terminal().id;
    const before = terminal().board!;
    // This screen is smaller: the layout shows scaled down, but is stored as it was.
    const area = { w: 900, h: 560 };
    boardAreas.set(id, area);
    onTestFinished(() => boardAreas.forget(id));
    const shown = fitToArea(before, area).rects;
    expect(shown[a].x + shown[a].w).toBeLessThanOrEqual(area.w);
    expect(terminal().board).toEqual(before);
    // Touching a window without moving it changes nothing.
    st.setBoardRect(a, shown[a]);
    expect(terminal().board).toEqual(before);
    // Moving one keeps the others where they are on screen.
    st.setBoardRect(b, { ...shown[b], x: shown[b].x + 16 });
    expect(terminal().board![a]).toEqual(shown[a]);
    expect(terminal().board![b]).toMatchObject({ x: shown[b].x + 16, y: shown[b].y });
    // A new window fits on this screen, even dropped at the far edge.
    const c = st.addWindow('news', { at: { x: 880, y: 540 } });
    const rc = terminal().board![c];
    expect(rc.x + rc.w).toBeLessThanOrEqual(area.w);
    expect(rc.y + rc.h).toBeLessThanOrEqual(area.h);
  });

  it('turns a tiled tab into a board, saves and reopens boards, and fills a blank board from a layout', () => {
    const st = useWorkspaceStore.getState();
    toTrading();
    const before = Object.keys(terminal().windows).sort();
    st.convertToBoard(terminal().id, { w: 1400, h: 800 });
    expect(terminal().kind).toBe('board');
    expect(Object.keys(terminal().board!).sort()).toEqual(before);

    st.saveLayoutAs('Desk board');
    const sig = boardSignature(terminal().windows, terminal().board);
    const saved = useWorkspaceStore.getState().layouts.find((l) => l.name === 'Desk board')!;
    expect(saved.kind).toBe('board');
    const id = st.openWorkspace('terminal', saved.id);
    expect(terminal().id).toBe(id);
    expect(boardSignature(terminal().windows, terminal().board)).toBe(sig);
    expect(Object.keys(terminal().windows).some((w) => before.includes(w))).toBe(false); // fresh ids

    const blank = useWorkspaceStore.getState().workspaces.find((w) => w.name === 'My board')!;
    st.setActive('terminal', blank.id);
    st.fillBoard(blank.id, 'tpl-monitoring', { w: 1400, h: 800 });
    expect(Object.values(terminal().windows).map((w) => w.type).sort()).toEqual(['chart', 'monitor', 'news', 'news', 'quote']);
    expect(useWorkspaceStore.getState().activeChart).toBe(Object.values(terminal().windows).find((w) => w.type === 'chart')!.id);
  });
});
