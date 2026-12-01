import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { create } from 'zustand';
import { LayoutGrid, LayoutTemplate, Maximize2, Minimize2, MoreHorizontal, Plus, X } from 'lucide-react';
import { DEFAULT_CHART_INDICATORS } from '@/stores/useChartStore';
import { REGISTRY, WINDOW_GROUPS } from './registry';
import { LinkDot, LinkItems, TabTitle, WindowFrame } from './WindowChrome';
import { useWorkspaceStore } from './useWorkspaceStore';
import { boardAreas } from './boardAreas';
import { DEFAULT_SIZE, GRID, clampMove, clampResize, fitToArea, snapMove, snapResize, type Area, type Box, type BoardRect, type Edge, type Guide } from './boardGeometry';
import { PopMenu } from './PopMenu';
import type { Scope, WindowType } from './types';
import './board.css';

/** Whether the window library is open (the tab strip has a button for it too). */
export const useBoardUi = create<{ library: boolean; setLibrary: (open: boolean) => void }>()((set) => ({
  library: false,
  setLibrary: (library) => set({ library }),
}));

/** A new chart on a board starts with the standard look, not whatever the last chart had. */
const FRESH_CHART = { view: { mode: 'candles', indicators: DEFAULT_CHART_INDICATORS, profile: true, bookProfile: true, renkoBox: null } };

/** One line on what each window is for (the library). */
const ABOUT: Record<WindowType, string> = {
  chart: 'Candles, indicators and drawings',
  monitor: 'Watchlist and grouped market overview',
  quote: 'Key numbers for one symbol',
  orderbook: 'Depth ladder with time & sales',
  ticket: 'Place market, limit and stop orders',
  blotter: 'Positions, orders and fills',
  tape: 'Every trade as it prints',
  flow: 'Buy vs sell pressure',
  pnl: 'Your P/L over time',
  portfolio: 'Your assets, value and allocation',
  otc: 'Request quotes from OTC desks',
  news: 'Headlines, listings and calendar',
  comparison: 'Relative performance of coins',
  marketShare: 'Dominance by market cap',
  scanner: 'Large on-chain transfers and flows',
  search: 'Find any coin',
  messages: 'Chat and share trades',
  forum: 'Trade ideas from the community',
};
const QUICK: WindowType[] = ['chart', 'monitor', 'ticket', 'scanner', 'news'];

const addToBoard = (type: WindowType, at?: { x: number; y: number }) =>
  useWorkspaceStore.getState().addWindow(type, { scope: 'terminal', at, settings: type === 'chart' ? FRESH_CHART : undefined });

/**
 * The drawing board: a plain canvas where windows sit exactly where you put them. Drag a window by
 * its header, resize it from any edge or corner; it snaps to an 8px grid and lines up with its
 * neighbours (hold Alt to place freely). Positions are saved with the tab. Windows come from the
 * library (drag one in, or click to drop it in the first free spot). The board is exactly the size of
 * the screen: windows stay inside it, and a board laid out on a bigger screen is shown scaled to fit.
 */
export function BoardHost({ scope }: { scope: Scope }) {
  const ws = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === s.active[scope]));
  const focused = useWorkspaceStore((s) => s.focused);
  const library = useBoardUi((s) => s.library);
  const viewport = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState({ w: 0, h: 0 });
  const [maxId, setMaxId] = useState<string | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [busy, setBusy] = useState(false);
  // Right-click on empty board: a menu of windows to add right there.
  const [ctx, setCtx] = useState<{ client: { x: number; y: number }; at: { x: number; y: number } } | null>(null);
  const wsId = ws?.id ?? '';

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el || !wsId) return;
    const measure = () => {
      const size = { w: el.clientWidth, h: el.clientHeight };
      setArea(size);
      boardAreas.set(wsId, size);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [wsId]);

  // Esc restores a maximized window (menus consume their own Esc first).
  useEffect(() => {
    if (!maxId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) setMaxId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [maxId]);

  // Where each window shows on this screen (scaled down if the layout is bigger than the screen).
  const stored = ws?.board;
  const shown = useMemo(() => fitToArea(stored ?? {}, area), [stored, area]);
  const rects = shown.rects;
  const ids = ws ? Object.keys(ws.windows).filter((id) => rects[id]) : [];
  const maxed = maxId && rects[maxId] ? maxId : null;

  if (!ws) return <div className="win-empty">Loading workspace…</div>;
  return (
    <div className="board-host" data-testid="board" data-workspace={ws.name}>
      {library && <BoardLibrary viewport={viewport} />}
      <div
        ref={viewport}
        className="board-viewport"
        data-testid="board-viewport"
        data-scaled={shown.scaled || undefined}
        onContextMenu={(e) => {
          // Windows keep their own right-click (the chart's quick actions, for one).
          if ((e.target as HTMLElement).closest('.bw, .be-card')) return;
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          setCtx({ client: { x: e.clientX, y: e.clientY }, at: { x: e.clientX - r.left, y: e.clientY - r.top } });
        }}
      >
        <div className={`board-canvas ${busy ? 'show-grid' : ''}`} style={{ backgroundSize: `${GRID * 2}px ${GRID * 2}px` }}>
          {ids.map((id) => (
            <BoardWindow
              key={id}
              wsId={ws.id}
              winId={id}
              rect={rects[id]}
              siblings={ids.filter((o) => o !== id).map((o) => rects[o])}
              area={area}
              focused={focused === id}
              maxBox={maxed === id ? { x: 0, y: 0, w: area.w, h: area.h } : null}
              onToggleMax={() => setMaxId(maxed === id ? null : id)}
              onGuides={setGuides}
              onBusy={setBusy}
            />
          ))}
          {guides.map((g, i) => (
            <div key={i} className={`board-guide ${g.axis}`} style={g.axis === 'x' ? { left: g.at } : { top: g.at }} />
          ))}
        </div>
        {ids.length === 0 && <EmptyBoard wsId={ws.id} area={area} />}
      </div>
      {ctx && <BoardMenu client={ctx.client} at={ctx.at} wsId={ws.id} empty={ids.length === 0} area={area} onClose={() => setCtx(null)} />}
    </div>
  );
}

/**
 * Right-click on the board: every window, grouped, to add where you clicked (its top-left corner
 * goes there, kept on the board), plus the library, and on an empty board the ready-made layouts.
 */
function BoardMenu({ client, at, wsId, empty, area, onClose }: { client: { x: number; y: number }; at: { x: number; y: number }; wsId: string; empty: boolean; area: Area; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  // Open at the cursor, flipped left / up when it would run off the screen.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const left = client.x + r.width + 8 > window.innerWidth ? Math.max(8, client.x - r.width) : client.x;
    const top = Math.max(8, Math.min(client.y, window.innerHeight - r.height - 8));
    setPos({ left, top });
    el.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
  }, [client.x, client.y]);
  useEffect(() => {
    const down = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key);
    window.addEventListener('resize', onClose);
    window.addEventListener('blur', onClose);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', key);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);
  const add = (type: WindowType) => {
    onClose();
    addToBoard(type, at);
  };
  // Arrow keys move through the items.
  const onKey = (e: ReactKeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  };
  return (
    <div
      ref={ref}
      className="menu board-menu"
      role="menu"
      aria-label="Add to board"
      style={pos ?? { left: client.x, top: client.y, visibility: 'hidden' }}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={onKey}
      data-testid="board-menu"
    >
      <div className="bm-title">Add a window here</div>
      <div className="bm-groups">
        {WINDOW_GROUPS.map((g) => (
          <section key={g} className="bm-group">
            <div className="menu-group">{g}</div>
            {Object.values(REGISTRY)
              .filter((d) => d.group === g)
              .map((d) => {
                const Icon = d.icon;
                return (
                  <button key={d.type} className="menu-item" role="menuitem" onClick={() => add(d.type)} title={ABOUT[d.type]} data-testid={`bm-add-${d.type}`}>
                    <Icon size={14} /> <span className="grow">{d.title}</span>
                  </button>
                );
              })}
          </section>
        ))}
      </div>
      <div className="divider" />
      <button
        className="menu-item"
        role="menuitem"
        onClick={() => {
          onClose();
          useBoardUi.getState().setLibrary(true);
        }}
        data-testid="bm-library"
      >
        <LayoutGrid size={14} /> <span className="grow">Window library…</span>
      </button>
      {empty &&
        [
          ['tpl-monitoring', 'Monitoring'],
          ['tpl-trading', 'Trading'],
        ].map(([id, name]) => (
          <button
            key={id}
            className="menu-item"
            role="menuitem"
            onClick={() => {
              onClose();
              useWorkspaceStore.getState().fillBoard(wsId, id, area);
            }}
            data-testid={`bm-start-${id}`}
          >
            <LayoutTemplate size={14} /> <span className="grow">Start from the {name} layout</span>
          </button>
        ))}
    </div>
  );
}

const EDGES: Edge[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];

function BoardWindow({
  wsId,
  winId,
  rect,
  siblings,
  area,
  focused,
  maxBox,
  onToggleMax,
  onGuides,
  onBusy,
}: {
  wsId: string;
  winId: string;
  rect: BoardRect;
  siblings: Box[];
  area: Area;
  focused: boolean;
  maxBox: Box | null;
  onToggleMax: () => void;
  onGuides: (g: Guide[]) => void;
  onBusy: (b: boolean) => void;
}) {
  const win = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === wsId)?.windows[winId]);
  const [live, setLive] = useState<Box | null>(null);
  const liveRef = useRef<Box | null>(null);
  const drag = useRef<{ edge: Edge | null; sx: number; sy: number; start: Box } | null>(null);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const box = maxBox ?? live ?? rect;

  const toFront = () => {
    const st = useWorkspaceStore.getState();
    st.raiseWindow(winId);
    st.focusWindow(winId);
  };
  const begin = (e: ReactPointerEvent, edge: Edge | null) => {
    if (e.button !== 0 || maxBox) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { edge, sx: e.clientX, sy: e.clientY, start: { x: rect.x, y: rect.y, w: rect.w, h: rect.h } };
    toFront();
    onBusy(true);
  };
  const move = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    const opts = { free: e.altKey };
    const res = d.edge ? snapResize(d.start, d.edge, dx, dy, siblings, opts) : snapMove({ ...d.start, x: d.start.x + dx, y: d.start.y + dy }, siblings, opts);
    // The board's edges are walls: the window stops there (and a guide that no longer applies goes).
    const b = d.edge ? clampResize(res.box, area) : clampMove(res.box, area);
    const movedX = b.x !== res.box.x || b.w !== res.box.w;
    const movedY = b.y !== res.box.y || b.h !== res.box.h;
    liveRef.current = b;
    setLive(b);
    onGuides(res.guides.filter((g) => (g.axis === 'x' ? !movedX : !movedY)));
  };
  const end = () => {
    if (!drag.current) return;
    drag.current = null;
    const b = liveRef.current;
    liveRef.current = null;
    if (b) useWorkspaceStore.getState().setBoardRect(winId, b);
    setLive(null);
    onGuides([]);
    onBusy(false);
  };
  // Arrow keys nudge the focused window's header by a grid step (Shift: four steps).
  const nudge = (e: ReactKeyboardEvent) => {
    const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!k || maxBox) return;
    e.preventDefault();
    const step = GRID * (e.shiftKey ? 4 : 1);
    useWorkspaceStore.getState().setBoardRect(winId, clampMove({ x: rect.x + k[0] * step, y: rect.y + k[1] * step, w: rect.w, h: rect.h }, area));
  };

  if (!win) return null;
  const title = REGISTRY[win.type].title;
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  return (
    <div
      className={`bw ${focused ? 'focused' : ''} ${live ? 'moving' : ''} ${maxBox ? 'max' : ''}`}
      style={{ left: box.x, top: box.y, width: box.w, height: box.h, zIndex: maxBox ? 10_000 : rect.z }}
      onPointerDownCapture={toFront}
      data-testid="board-window"
      data-type={win.type}
      data-window={winId}
    >
      <div
        className="bw-head"
        onPointerDown={(e) => begin(e, null)}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onDoubleClick={(e) => !(e.target as HTMLElement).closest('button') && onToggleMax()}
        onKeyDown={nudge}
        tabIndex={0}
        role="group"
        aria-label={`${title} window. Drag to move; arrow keys nudge it.`}
        data-testid="bw-head"
      >
        <LinkDot wsId={wsId} winId={winId} />
        <TabTitle wsId={wsId} winId={winId} />
        <span className="spacer" />
        <span className="bw-btns" onPointerDown={stop}>
          <button className="win-btn" onClick={onToggleMax} aria-label={maxBox ? 'Restore window (Esc)' : 'Maximize window'} title={maxBox ? 'Restore (Esc)' : 'Maximize'} aria-pressed={!!maxBox} data-testid="win-maximize">
            {maxBox ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>
          <button className="win-btn" onClick={(e) => setMenu(menu ? null : e.currentTarget)} aria-label="Window menu" title="Window menu" data-testid="win-menu">
            <MoreHorizontal size={14} />
          </button>
          <button className="win-btn" onClick={() => useWorkspaceStore.getState().closeWindow(winId)} aria-label={`Close ${title}`} title="Close" data-testid="bw-close">
            <X size={13} />
          </button>
        </span>
        {menu && (
          <PopMenu anchor={menu} onClose={() => setMenu(null)} width={210} align="right" testId="win-menu-panel">
            {REGISTRY[win.type].linkable && <LinkItems winId={winId} current={win.linkGroup} done={() => setMenu(null)} />}
            {REGISTRY[win.type].linkable && <div className="divider" />}
            <button
              className="menu-item"
              onClick={() => {
                setMenu(null);
                onToggleMax();
              }}
            >
              {maxBox ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              <span className="grow">{maxBox ? 'Restore' : 'Maximize'}</span>
            </button>
            <button
              className="menu-item danger"
              onClick={() => {
                setMenu(null);
                useWorkspaceStore.getState().closeWindow(winId);
              }}
              data-testid="win-close"
            >
              <X size={14} /> <span className="grow">Close window</span>
            </button>
          </PopMenu>
        )}
      </div>
      <div className="bw-body">
        <WindowFrame wsId={wsId} winId={winId} />
      </div>
      {!maxBox &&
        EDGES.map((edge) => (
          <span key={edge} className={`bw-rz ${edge}`} onPointerDown={(e) => begin(e, edge)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} data-testid={`bw-resize-${edge}`} aria-hidden />
        ))}
    </div>
  );
}

/** Every window, grouped; drag one onto the board, or click to drop it in the first free spot. */
function BoardLibrary({ viewport }: { viewport: RefObject<HTMLDivElement> }) {
  const [ghost, setGhost] = useState<{ type: WindowType; x: number; y: number } | null>(null);
  const press = useRef<{ type: WindowType; sx: number; sy: number; moved: boolean } | null>(null);
  const close = () => useBoardUi.getState().setLibrary(false);

  const down = (e: ReactPointerEvent, type: WindowType) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    press.current = { type, sx: e.clientX, sy: e.clientY, moved: false };
  };
  const move = (e: ReactPointerEvent) => {
    const p = press.current;
    if (!p) return;
    if (!p.moved && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 5) return;
    p.moved = true;
    setGhost({ type: p.type, x: e.clientX, y: e.clientY });
  };
  const up = (e: ReactPointerEvent) => {
    const p = press.current;
    press.current = null;
    setGhost(null);
    if (!p) return;
    if (!p.moved) {
      addToBoard(p.type);
      return;
    }
    const vp = viewport.current;
    const lib = e.currentTarget.closest('.board-lib');
    const over = document.elementFromPoint(e.clientX, e.clientY);
    if (!vp || (lib && over && lib.contains(over))) return;
    const r = vp.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return;
    const size = DEFAULT_SIZE[p.type];
    // The cursor holds the new window by the middle of its header.
    addToBoard(p.type, { x: e.clientX - r.left + vp.scrollLeft - size.w / 2, y: e.clientY - r.top + vp.scrollTop - 14 });
  };

  return (
    <aside className="board-lib" aria-label="Window library" data-testid="board-library">
      <div className="bl-head">
        <span className="bl-title">Add to your board</span>
        <button className="win-btn" onClick={close} aria-label="Close library" title="Close">
          <X size={13} />
        </button>
      </div>
      <p className="bl-hint">Drag a window onto the board, or click to place it.</p>
      <div className="bl-list">
        {WINDOW_GROUPS.map((g) => (
          <section key={g} className="bl-group">
            <div className="bl-group-title">{g}</div>
            {Object.values(REGISTRY)
              .filter((d) => d.group === g)
              .map((d) => {
                const Icon = d.icon;
                return (
                  <button key={d.type} className="bl-item" onPointerDown={(e) => down(e, d.type)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => (press.current = null)} data-testid={`lib-${d.type}`}>
                    <span className="bl-icon">
                      <Icon size={15} />
                    </span>
                    <span className="bl-text">
                      <span className="bl-name">{d.title}</span>
                      <span className="bl-about">{ABOUT[d.type]}</span>
                    </span>
                  </button>
                );
              })}
          </section>
        ))}
      </div>
      {ghost && (
        <div className="bl-ghost" style={{ left: ghost.x, top: ghost.y, width: DEFAULT_SIZE[ghost.type].w * 0.5, height: DEFAULT_SIZE[ghost.type].h * 0.5 }} data-testid="board-ghost">
          <span>{REGISTRY[ghost.type].title}</span>
        </div>
      )}
    </aside>
  );
}

/** An empty board: what it is, the windows most people start with, and the ready-made layouts. */
function EmptyBoard({ wsId, area }: { wsId: string; area: { w: number; h: number } }) {
  return (
    <div className="board-empty" data-testid="board-empty">
      <div className="be-card">
        <span className="be-icon">
          <LayoutGrid size={22} />
        </span>
        <h2>Your board is empty</h2>
        <p>Add the windows you want and put them anywhere: right-click the board to add one right there. Drag a window by its header to move it, pull an edge to resize it; it stays where you leave it.</p>
        <div className="be-quick">
          {QUICK.map((t) => {
            const Icon = REGISTRY[t].icon;
            return (
              <button key={t} className="btn" onClick={() => addToBoard(t)} data-testid={`be-add-${t}`}>
                <Icon size={14} /> {REGISTRY[t].title}
              </button>
            );
          })}
        </div>
        <button className="btn primary be-lib" onClick={() => useBoardUi.getState().setLibrary(true)} data-testid="be-library">
          <Plus size={14} /> All windows
        </button>
        <div className="be-start">
          <span className="faint">or start from a layout</span>
          {[
            ['tpl-monitoring', 'Monitoring'],
            ['tpl-trading', 'Trading'],
          ].map(([id, name]) => (
            <button key={id} className="be-link" onClick={() => useWorkspaceStore.getState().fillBoard(wsId, id, area)} data-testid={`be-start-${id}`}>
              {name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
