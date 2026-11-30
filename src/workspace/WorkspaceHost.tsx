import { BoardHost } from './BoardHost';
import { DockHost } from './DockHost';
import { useWorkspaceStore } from './useWorkspaceStore';
import type { Scope } from './types';

/** The active tab of a scope: a free-form drawing board or a tiled dock. */
export function WorkspaceHost({ scope }: { scope: Scope }) {
  const kind = useWorkspaceStore((s) => s.workspaces.find((w) => w.id === s.active[scope])?.kind);
  return kind === 'board' ? <BoardHost scope={scope} /> : <DockHost scope={scope} />;
}
