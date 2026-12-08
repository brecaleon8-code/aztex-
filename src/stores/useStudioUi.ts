import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { UserIndicator } from './useStudioStore';
import type { StrategyDef } from '@/lib/strategy/backtest';

/**
 * Aztex Studio's editor state: open tabs with their drafts (kept across reloads, so unsaved work
 * survives), which panels are showing, and the session's journal. The library itself (saved
 * indicators and strategies, shared with the terminal) stays in useStudioStore.
 */

export type IndDraft = Omit<UserIndicator, 'id'> & { id?: string };
export type StratDraft = Omit<StrategyDef, 'id'> & { id?: string };
export type Doc = { kind: 'indicator'; draft: IndDraft } | { kind: 'strategy'; draft: StratDraft };
export interface Tab {
  key: string;
  /** null: the Welcome tab. */
  doc: Doc | null;
}
export type ToolboxTab = 'problems' | 'output' | 'tester' | 'reference' | 'journal';
export interface JournalEntry {
  time: number;
  text: string;
  kind: 'info' | 'ok' | 'error';
}

export const WELCOME = 'welcome';
export const JOURNAL_MAX = 200;
export const TOOLBOX_MIN = 120;

/** A saved document's tab key; unsaved ones are `new:<n>`. */
export const keyOf = (doc: Doc) => (doc.draft.id ? `${doc.kind}:${doc.draft.id}` : null);

interface StudioUiState {
  tabs: Tab[];
  active: string;
  seq: number;
  nav: boolean;
  inspector: boolean;
  toolbox: boolean;
  toolboxTab: ToolboxTab;
  toolboxH: number;
  journal: JournalEntry[];
  /** Opens a document (or focuses its tab if it's open already). Returns the tab key. */
  open: (doc: Doc) => string;
  openWelcome: () => void;
  /** Merges `patch` into the tab's draft. */
  update: (key: string, patch: Partial<IndDraft> | Partial<StratDraft>) => void;
  /** After a save: the tab takes the saved document and its key. */
  saved: (key: string, doc: Doc) => void;
  close: (key: string) => void;
  /** Closes the tab showing saved document `kind:id` (it was deleted). */
  forget: (kind: Doc['kind'], id: string) => void;
  setActive: (key: string) => void;
  set: (p: Partial<Pick<StudioUiState, 'nav' | 'inspector' | 'toolbox' | 'toolboxTab' | 'toolboxH'>>) => void;
  /** Opens the toolbox on a tab. */
  show: (tab: ToolboxTab) => void;
  log: (text: string, kind?: JournalEntry['kind']) => void;
}

export const useStudioUi = create<StudioUiState>()(
  persist(
    (set, get) => ({
      tabs: [{ key: WELCOME, doc: null }],
      active: WELCOME,
      seq: 1,
      nav: true,
      inspector: true,
      toolbox: true,
      toolboxTab: 'problems',
      toolboxH: 230,
      journal: [],
      open: (doc) => {
        const key = keyOf(doc);
        if (key && get().tabs.some((t) => t.key === key)) {
          set({ active: key });
          return key;
        }
        const k = key ?? `new:${get().seq}`;
        set((s) => ({ tabs: [...s.tabs, { key: k, doc }], active: k, seq: key ? s.seq : s.seq + 1 }));
        return k;
      },
      openWelcome: () =>
        set((s) => (s.tabs.some((t) => t.key === WELCOME) ? { active: WELCOME } : { tabs: [{ key: WELCOME, doc: null }, ...s.tabs], active: WELCOME })),
      update: (key, patch) =>
        set((s) => ({
          tabs: s.tabs.map((t) => (t.key === key && t.doc ? { ...t, doc: { ...t.doc, draft: { ...t.doc.draft, ...patch } } as Doc } : t)),
        })),
      saved: (key, doc) =>
        set((s) => {
          const k = keyOf(doc) ?? key;
          // Saving a copy of a document that's open in another tab: that other tab stays as it was.
          const tabs = s.tabs.filter((t) => t.key !== k || t.key === key).map((t) => (t.key === key ? { key: k, doc } : t));
          return { tabs, active: s.active === key ? k : s.active };
        }),
      close: (key) =>
        set((s) => {
          const i = s.tabs.findIndex((t) => t.key === key);
          if (i < 0) return s;
          const tabs = s.tabs.filter((t) => t.key !== key);
          const active = s.active !== key ? s.active : (tabs[Math.min(i, tabs.length - 1)]?.key ?? WELCOME);
          return tabs.length ? { tabs, active } : { tabs: [{ key: WELCOME, doc: null }], active: WELCOME };
        }),
      forget: (kind, id) => get().close(`${kind}:${id}`),
      setActive: (active) => set({ active }),
      set: (p) => set(p),
      show: (toolboxTab) => set({ toolbox: true, toolboxTab }),
      log: (text, kind = 'info') => set((s) => ({ journal: [{ time: Date.now(), text, kind }, ...s.journal].slice(0, JOURNAL_MAX) })),
    }),
    {
      name: 'aztex.studio.ui',
      version: 1,
      partialize: (s) => ({ tabs: s.tabs, active: s.active, seq: s.seq, nav: s.nav, inspector: s.inspector, toolbox: s.toolbox, toolboxTab: s.toolboxTab, toolboxH: s.toolboxH }),
    },
  ),
);

/** Fields that make up a saved document, for telling whether a draft has unsaved changes. */
export function sameAsSaved(doc: Doc, saved: UserIndicator | StrategyDef | undefined): boolean {
  if (!saved) return false;
  const pick = (o: object, keys: string[]) => JSON.stringify(keys.map((k) => (o as Record<string, unknown>)[k] ?? null));
  const keys =
    doc.kind === 'indicator' ? ['name', 'lang', 'formula', 'script', 'inputs', 'type', 'color'] : ['name', 'side', 'entry', 'exit', 'tpPct', 'slPct', 'color'];
  const norm = (o: object) => (doc.kind === 'indicator' ? { lang: 'formula', inputs: {}, ...o } : { exit: '', tpPct: 0, slPct: 0, ...o });
  return pick(norm(doc.draft), keys) === pick(norm(saved), keys);
}
