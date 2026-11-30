import { Suspense, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Actions, TabSetNode } from 'flexlayout-react';
import { Check } from 'lucide-react';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { PanelChromeContext } from '@/components/ui/Panel';
import { useMarketStore } from '@/stores/useMarketStore';
import { useThemeStore } from '@/stores/useThemeStore';
import { REGISTRY } from './registry';
import { WindowContext } from './WindowContext';
import { useWorkspaceStore } from './useWorkspaceStore';
import { symbolOf, useLinkStore } from './useLinkStore';
import { WINDOW_TITLES } from './layoutModel';
import { dockModels } from './dockModels';
import { PopMenu } from './PopMenu';
import { LINK_COLORS, type LinkColor } from './types';

/**
 * What every window shares, docked or on a board: the frame that hosts its content (with its
 * link context), its title with the symbol it shows, and the link-group dot and menu.
 */
export const LINK_LABEL: Record<LinkColor, string> = { red: 'Red', blue: 'Blue', green: 'Green', amber: 'Amber' };

export function WindowFrame({ wsId, winId }: { wsId: string; winId: string }) {
  const win = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === wsId)?.windows[winId]);
  const ctx = useMemo(() => ({ wsId, winId }), [wsId, winId]);
  const ref = useRef<HTMLDivElement>(null);
  const theme = useThemeStore((s) => s.theme);
  const colors = useThemeStore((s) => s.colors);
  // A popped-out window is its own document: give it the theme and the chart colours too.
  useLayoutEffect(() => {
    const doc = ref.current?.ownerDocument;
    if (!doc || doc === document) return;
    doc.documentElement.dataset.theme = theme;
    for (const k of ['--bull', '--bear', '--profit', '--loss']) doc.documentElement.style.setProperty(k, document.documentElement.style.getPropertyValue(k));
    doc.body.style.background = 'var(--bg)';
  }, [theme, colors]);
  if (!win) return <div className="win-empty">This window is no longer available.</div>;
  const def = REGISTRY[win.type];
  const Body = def.component;
  return (
    <WindowContext.Provider value={ctx}>
      <PanelChromeContext.Provider value="window">
        <div
          ref={ref}
          className={`win win-${win.type}`}
          data-testid={`win-${win.type}`}
          data-window={winId}
          data-link={win.linkGroup ?? 'none'}
          onPointerDownCapture={() => focusFrame(wsId, winId)}
        >
          <ErrorBoundary variant="inline" label={def.title}>
            <Suspense fallback={<div className="win-empty">Loading…</div>}>
              <Body />
            </Suspense>
          </ErrorBoundary>
        </div>
      </PanelChromeContext.Provider>
    </WindowContext.Provider>
  );
}

/** Click into a window: it becomes the focused window and its stack the active one. */
function focusFrame(wsId: string, winId: string) {
  useWorkspaceStore.getState().focusWindow(winId);
  const m = dockModels.get(wsId);
  const ts = m?.getNodeById(winId)?.getParent();
  if (m && ts instanceof TabSetNode && m.getActiveTabset() !== ts) m.doAction(Actions.setActiveTabset(ts.getId()));
}

export function TabTitle({ wsId, winId }: { wsId: string; winId: string }) {
  const win = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === wsId)?.windows[winId]);
  const groups = useLinkStore((s) => s.groups);
  const selected = useMarketStore((s) => s.selected);
  if (!win) return <span className="win-tab-title">{WINDOW_TITLES.monitor}</span>;
  const linkable = REGISTRY[win.type].linkable;
  return (
    <span className="win-tab-title" data-testid="win-tab" data-type={win.type} data-link={win.linkGroup ?? 'none'}>
      {WINDOW_TITLES[win.type]}
      {/* The symbol it shows; the whole-wire News window and the Monitor show many, so no symbol. */}
      {linkable && win.type !== 'monitor' && !(win.type === 'news' && !win.settings.linkedOnly) && <span className="win-tab-sym mono">{symbolOf(win, groups, selected)}</span>}
    </span>
  );
}

/** The link group dot; click it for the group menu. */
export function LinkDot({ wsId, winId }: { wsId: string; winId: string }) {
  const win = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === wsId)?.windows[winId]);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  if (!win || !REGISTRY[win.type].linkable) return null;
  const g = win.linkGroup;
  return (
    <>
      <button
        className={`link-dot ${g ?? 'none'}`}
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          setAnchor(anchor ? null : e.currentTarget);
        }}
        aria-label={g ? `Linked: ${LINK_LABEL[g]} group` : 'Not linked'}
        title={g ? `Linked to the ${LINK_LABEL[g].toLowerCase()} group: shares its symbol` : 'Not linked: keeps its own symbol'}
        data-testid="link-dot"
      />
      {anchor && (
        <PopMenu anchor={anchor} onClose={() => setAnchor(null)} width={190} testId="link-menu">
          <LinkItems winId={winId} current={g} done={() => setAnchor(null)} />
        </PopMenu>
      )}
    </>
  );
}

export function LinkItems({ winId, current, done }: { winId: string; current: LinkColor | null; done: () => void }) {
  const groups = useLinkStore((s) => s.groups);
  const pick = (g: LinkColor | null) => {
    useWorkspaceStore.getState().patchWindow(winId, { linkGroup: g });
    done();
  };
  return (
    <>
      <div className="menu-group">Link group</div>
      <button className={`menu-item ${current == null ? 'hl' : ''}`} role="menuitemradio" aria-checked={current == null} onClick={() => pick(null)} data-testid="link-none">
        <span className="link-dot none static" />
        <span className="grow">Not linked</span>
        {current == null && <Check size={12} />}
      </button>
      {LINK_COLORS.map((c) => (
        <button key={c} className={`menu-item ${current === c ? 'hl' : ''}`} role="menuitemradio" aria-checked={current === c} onClick={() => pick(c)} data-testid={`link-${c}`}>
          <span className={`link-dot ${c} static`} />
          <span className="grow">{LINK_LABEL[c]}</span>
          <span className="mono faint">{groups[c]}</span>
          {current === c && <Check size={12} />}
        </button>
      ))}
    </>
  );
}
