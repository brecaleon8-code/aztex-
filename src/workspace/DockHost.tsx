import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Actions, Layout, Model, TabNode, TabSetNode, type Action, type BorderNode, type ITabRenderValues, type ITabSetRenderValues } from 'flexlayout-react';
import { ExternalLink, Maximize2, Minimize2, MoreHorizontal, X } from 'lucide-react';
import { REGISTRY } from './registry';
import { LinkDot, LinkItems, TabTitle, WindowFrame } from './WindowChrome';
import { useWorkspaceStore } from './useWorkspaceStore';
import { withDockGlobal } from './layoutModel';
import { dockModels } from './dockModels';
import { PopMenu } from './PopMenu';
import type { Scope } from './types';
import 'flexlayout-react/style/dark.css';
import './dock.css';

const ICONS = {
  close: <X size={11} />,
  closeTabset: <X size={13} />,
  more: <MoreHorizontal size={14} />,
};


/**
 * The docked workspace: windows tile edge to edge with 4px splitters; drag a window's tab to
 * another window's centre to stack it, or to an edge to split. Each stack's header carries the
 * window tabs, then maximize, pop-out and the window menu (link group, close).
 */
export function DockHost({ scope }: { scope: Scope }) {
  const ws = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === s.active[scope]));
  const wsId = ws?.id ?? '';
  const rev = ws?.rev ?? 0;
  // Rebuilt only when the tab changes or its tree is replaced from outside (load, reset).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const model = useMemo(() => (ws ? Model.fromJson(withDockGlobal(ws.dock)) : null), [wsId, rev]);
  useEffect(() => {
    if (!model) return;
    dockModels.set(wsId, model);
    return () => dockModels.delete(wsId, model);
  }, [wsId, model]);

  // Esc restores a maximized window (menus consume their own Esc first).
  useEffect(() => {
    if (!model) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const max = model.getMaximizedTabset();
      if (max) model.doAction(Actions.maximizeToggle(max.getId()));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [model]);

  const factory = useCallback((node: TabNode) => <WindowFrame wsId={wsId} winId={node.getId()} />, [wsId]);
  const onAction = useCallback((a: Action) => {
    // Selecting a tab focuses that window (and streams its symbol).
    if (a.type === Actions.SELECT_TAB) queueMicrotask(() => useWorkspaceStore.getState().focusWindow(a.data.tabNode as string));
    return a;
  }, []);

  if (!ws || !model) return <div className="win-empty">Loading workspace…</div>;
  return (
    <div className="dock-host" data-testid="dock" data-workspace={ws.name}>
      <Layout
        key={`${wsId}:${rev}`}
        model={model}
        factory={factory}
        realtimeResize
        popoutURL="/popout.html"
        icons={ICONS}
        onAction={onAction}
        onModelChange={(m) => useWorkspaceStore.getState().setDock(wsId, m.toJson())}
        onRenderTab={(node: TabNode, rv: ITabRenderValues) => {
          rv.leading = <LinkDot wsId={wsId} winId={node.getId()} />;
          rv.content = <TabTitle wsId={wsId} winId={node.getId()} />;
        }}
        onRenderTabSet={(node: TabSetNode | BorderNode, rv: ITabSetRenderValues) => {
          if (!(node instanceof TabSetNode)) return;
          const sel = node.getSelectedNode() as TabNode | undefined;
          rv.buttons.push(<HeaderButtons key="win-buttons" model={model} tabset={node} winId={sel?.getId() ?? null} />);
        }}
      />
    </div>
  );
}

function HeaderButtons({ model, tabset, winId }: { model: Model; tabset: TabSetNode; winId: string | null }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const win = useWorkspaceStore((s) => (winId ? s.workspaces.find((w) => w.windows[winId])?.windows[winId] : undefined));
  const max = tabset.isMaximized();
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  const btn = (label: string, icon: ReactNode, onClick: (el: HTMLElement) => void, testId: string, pressed?: boolean) => (
    <button className="win-btn" onPointerDown={stop} onMouseDown={stop} onClick={(e) => onClick(e.currentTarget)} aria-label={label} title={label} aria-pressed={pressed} data-testid={testId}>
      {icon}
    </button>
  );
  return (
    <span className="win-btns">
      {btn(max ? 'Restore window (Esc)' : 'Maximize window', max ? <Minimize2 size={13} /> : <Maximize2 size={13} />, () => model.doAction(Actions.maximizeToggle(tabset.getId())), 'win-maximize', max)}
      {winId && btn('Pop out to a new browser window', <ExternalLink size={13} />, () => model.doAction(Actions.popoutTab(winId)), 'win-popout')}
      {btn('Window menu', <MoreHorizontal size={14} />, (el) => setAnchor(anchor ? null : el), 'win-menu')}
      {anchor && win && (
        <PopMenu anchor={anchor} onClose={() => setAnchor(null)} width={210} align="right" testId="win-menu-panel">
          {REGISTRY[win.type].linkable && <LinkItems winId={win.id} current={win.linkGroup} done={() => setAnchor(null)} />}
          {REGISTRY[win.type].linkable && <div className="divider" />}
          <button
            className="menu-item"
            onClick={() => {
              setAnchor(null);
              model.doAction(Actions.maximizeToggle(tabset.getId()));
            }}
          >
            {max ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span className="grow">{max ? 'Restore' : 'Maximize'}</span>
            {max && <kbd className="cm-kbd">Esc</kbd>}
          </button>
          <button
            className="menu-item"
            onClick={() => {
              setAnchor(null);
              model.doAction(Actions.popoutTab(win.id));
            }}
          >
            <ExternalLink size={14} /> <span className="grow">Pop out</span>
          </button>
          <button
            className="menu-item danger"
            onClick={() => {
              setAnchor(null);
              model.doAction(Actions.deleteTab(win.id));
            }}
            data-testid="win-close"
          >
            <X size={14} /> <span className="grow">Close window</span>
          </button>
        </PopMenu>
      )}
    </span>
  );
}
