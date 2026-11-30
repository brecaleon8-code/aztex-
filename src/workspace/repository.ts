import type { PersistedWorkspaces, SavedLayout, Scope, WindowState, Workspace } from './types';
import { emptyDock, reconcileWindows, tabIds, withDockGlobal } from './layoutModel';
import { MIN_H, MIN_W, type BoardRect } from './boardGeometry';

/**
 * 2: the terminal gained the Monitoring layout (version-1 tabs kept; Monitoring added in front once).
 * 3: the drawing board (older tabs kept; a blank "My board" added in front once).
 */
export const PERSIST_VERSION = 3;

/**
 * Where workspaces and saved layouts live. Local storage for now; an account-backed server
 * implementation can replace it (a Promise from `load` is fine: the app renders the default
 * layout first and never waits on the read).
 */
export interface LayoutRepository {
  load(): PersistedWorkspaces | null | Promise<PersistedWorkspaces | null>;
  save(state: PersistedWorkspaces): void | Promise<void>;
}

const SCOPES: Scope[] = ['terminal', 'community', 'otc'];
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function validDock(d: unknown): boolean {
  return isObj(d) && isObj(d.layout) && Array.isArray((d.layout as { children?: unknown }).children);
}

const num = (v: unknown, min = -Infinity) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, v) : null);

/** A board's positions, keeping only well-formed rects for windows that exist (and windows that have one). */
function cleanBoard(board: unknown, windows: Record<string, WindowState>): { board: Record<string, BoardRect>; windows: Record<string, WindowState> } {
  const outB: Record<string, BoardRect> = {};
  const outW: Record<string, WindowState> = {};
  if (isObj(board))
    for (const [id, r] of Object.entries(board)) {
      if (!isObj(r) || !isObj(windows[id])) continue;
      const x = num(r.x, 0);
      const y = num(r.y, 0);
      const w = num(r.w, MIN_W);
      const h = num(r.h, MIN_H);
      if (x == null || y == null || w == null || h == null) continue;
      outB[id] = { x, y, w, h, z: num(r.z) ?? 1 };
      outW[id] = windows[id];
    }
  return { board: outB, windows: outW };
}

function cleanWorkspace(w: unknown): Workspace | null {
  if (isObj(w) && w.kind === 'board') {
    if (typeof w.id !== 'string' || typeof w.name !== 'string' || !SCOPES.includes(w.scope as Scope) || !isObj(w.windows)) return null;
    const { board, windows } = cleanBoard(w.board, w.windows as Record<string, WindowState>);
    return { id: w.id, name: w.name, scope: w.scope as Scope, layoutId: typeof w.layoutId === 'string' ? w.layoutId : '', dock: emptyDock(), windows, rev: 0, kind: 'board', board };
  }
  if (!isObj(w) || typeof w.id !== 'string' || typeof w.name !== 'string' || !SCOPES.includes(w.scope as Scope) || !validDock(w.dock) || !isObj(w.windows)) return null;
  const dock = withDockGlobal(w.dock as Workspace['dock']);
  if (tabIds(dock).length === 0) return null;
  return { id: w.id, name: w.name, scope: w.scope as Scope, layoutId: typeof w.layoutId === 'string' ? w.layoutId : '', dock, windows: reconcileWindows(dock, w.windows as Workspace['windows']), rev: 0 };
}

function cleanLayout(l: unknown): SavedLayout | null {
  if (isObj(l) && l.kind === 'board') {
    if (typeof l.id !== 'string' || typeof l.name !== 'string' || !SCOPES.includes(l.scope as Scope) || !isObj(l.windows)) return null;
    const { board, windows } = cleanBoard(l.board, l.windows as Record<string, WindowState>);
    return { id: l.id, name: l.name, scope: l.scope as Scope, dock: emptyDock(), windows, links: (isObj(l.links) ? l.links : {}) as SavedLayout['links'], kind: 'board', board };
  }
  if (!isObj(l) || typeof l.id !== 'string' || typeof l.name !== 'string' || !SCOPES.includes(l.scope as Scope) || !validDock(l.dock) || !isObj(l.windows)) return null;
  const dock = withDockGlobal(l.dock as SavedLayout['dock']);
  return { id: l.id, name: l.name, scope: l.scope as Scope, dock, windows: reconcileWindows(dock, l.windows as SavedLayout['windows']), links: (isObj(l.links) ? l.links : {}) as SavedLayout['links'] };
}

/** Validates a stored blob; anything unreadable is dropped (and the caller falls back to templates). */
export function parsePersisted(raw: unknown): PersistedWorkspaces | null {
  if (!isObj(raw) || typeof raw.version !== 'number' || raw.version < 1 || raw.version > PERSIST_VERSION || !Array.isArray(raw.workspaces)) return null;
  const workspaces = raw.workspaces.map(cleanWorkspace).filter((w): w is Workspace => !!w);
  const layouts = Array.isArray(raw.layouts) ? raw.layouts.map(cleanLayout).filter((l): l is SavedLayout => !!l) : [];
  const active: PersistedWorkspaces['active'] = {};
  if (isObj(raw.active)) for (const s of SCOPES) if (typeof raw.active[s] === 'string') active[s] = raw.active[s] as string;
  return { version: PERSIST_VERSION, workspaces, active, layouts, ...(raw.version < PERSIST_VERSION ? { upgradedFrom: raw.version as number } : {}) };
}

export class LocalStorageLayoutRepository implements LayoutRepository {
  constructor(private key = 'aztex.workspaces') {}
  load(): PersistedWorkspaces | null {
    try {
      const raw = localStorage.getItem(this.key);
      return raw ? parsePersisted(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  }
  save(state: PersistedWorkspaces): void {
    try {
      localStorage.setItem(this.key, JSON.stringify(state));
    } catch {
      // Storage full or blocked: the layout simply isn't remembered.
    }
  }
}
