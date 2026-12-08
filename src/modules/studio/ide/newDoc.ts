import { useStudioStore } from '@/stores/useStudioStore';
import { useStudioUi, type Doc } from '@/stores/useStudioUi';
import { CATEGORICAL } from '@/stores/useThemeStore';
import { BLANK_SCRIPT, SCRIPT_TEMPLATES } from '@/lib/script/templates';
import { STRATEGY_TEMPLATES } from '@/lib/strategy/backtest';

export type NewKind = 'formula' | 'script' | 'strategy';

/** `base`, or `base 2`, `base 3`… whichever isn't taken. */
export function uniqueName(base: string, taken: string[]): string {
  const set = new Set(taken.map((t) => t.trim().toLowerCase()));
  if (!set.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) if (!set.has(`${base} ${n}`.toLowerCase())) return `${base} ${n}`;
}

/** Names already used by the library and by open tabs. */
function takenNames(): string[] {
  const lib = useStudioStore.getState();
  return [...lib.indicators.map((i) => i.name), ...lib.strategies.map((s) => s.name), ...useStudioUi.getState().tabs.flatMap((t) => (t.doc ? [t.doc.draft.name] : []))];
}

/** A fresh, unsaved document with a name you can keep or change. */
export function newDoc(kind: NewKind): Doc {
  const taken = takenNames();
  if (kind === 'strategy') return { kind: 'strategy', draft: { name: uniqueName('Untitled strategy', taken), side: 'Long', entry: '', exit: '', tpPct: 0, slPct: 1, color: CATEGORICAL[1] } };
  return {
    kind: 'indicator',
    draft:
      kind === 'script'
        ? { name: uniqueName('Untitled script', taken), lang: 'script', formula: '', script: BLANK_SCRIPT, inputs: {}, type: 'oscillator', color: CATEGORICAL[1] }
        : { name: uniqueName('Untitled indicator', taken), lang: 'formula', formula: '', type: 'oscillator', color: CATEGORICAL[1] },
  };
}

/** An example opened as a new, unsaved document you can change and save as your own. */
export function exampleDoc(kind: 'script' | 'strategy', index: number): Doc {
  const taken = takenNames();
  if (kind === 'strategy') {
    const t = STRATEGY_TEMPLATES[index];
    return { kind: 'strategy', draft: { ...t, name: uniqueName(t.name, taken), color: CATEGORICAL[(index + 1) % CATEGORICAL.length] } };
  }
  const t = SCRIPT_TEMPLATES[index];
  return { kind: 'indicator', draft: { name: uniqueName(t.name, taken), lang: 'script', formula: '', script: t.code, inputs: {}, type: t.type, color: CATEGORICAL[(index + 2) % CATEGORICAL.length] } };
}
