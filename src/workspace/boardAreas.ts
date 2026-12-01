/**
 * The visible size of each mounted board, so a window added from a menu (not dropped) can take the
 * first free spot on screen, and edits on a board shown scaled down can be saved as seen. `get`
 * falls back to a laptop-sized area before a board has been measured; `measured` does not.
 */
const areas = new Map<string, { w: number; h: number }>();

export const boardAreas = {
  set: (workspaceId: string, size: { w: number; h: number }) => void areas.set(workspaceId, size),
  get: (workspaceId: string) => areas.get(workspaceId) ?? { w: 1280, h: 720 },
  measured: (workspaceId: string) => areas.get(workspaceId),
  forget: (workspaceId: string) => void areas.delete(workspaceId),
};
