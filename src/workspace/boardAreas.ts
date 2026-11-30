/**
 * The visible size of each mounted board, so a window added from a menu (not dropped) can take the
 * first free spot on screen. Falls back to a laptop-sized area before a board has been measured.
 */
const areas = new Map<string, { w: number; h: number }>();

export const boardAreas = {
  set: (workspaceId: string, size: { w: number; h: number }) => void areas.set(workspaceId, size),
  get: (workspaceId: string) => areas.get(workspaceId) ?? { w: 1280, h: 720 },
};
