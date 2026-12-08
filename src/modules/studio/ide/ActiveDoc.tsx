import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMarketStore } from '@/stores/useMarketStore';
import { useFeeStore } from '@/stores/useFeeStore';
import { useChartStore } from '@/stores/useChartStore';
import { toChartIndicator, useStudioStore } from '@/stores/useStudioStore';
import { sameAsSaved, useStudioUi, WELCOME, type Doc, type IndDraft, type StratDraft } from '@/stores/useStudioUi';
import { toast } from '@/stores/useToastStore';
import { compile, evaluate, isCondition } from '@/lib/indicators/formula';
import { backtest, type BtResult, type StrategyDef } from '@/lib/strategy/backtest';
import { FEE_TIERS } from '@/lib/account/fees';
import { lineCol } from '@/lib/studio/highlight';
import { fmtPct } from '@/lib/format';
import type { ScriptResult } from '@/lib/script/engine';
import type { Candle } from '@/types';
import { requestChart } from '@/app/chartRequest';
import { focusTerminal } from '@/app/studioLauncher';
import { useScriptPreview } from '../ScriptEditor';
import type { CodeAreaApi } from './CodeArea';

export type Field = 'name' | 'formula' | 'script' | 'entry' | 'exit';
export interface Problem {
  severity: 'error' | 'warning';
  message: string;
  field: Field;
  line?: number;
  col?: number;
  /** Stops the document being saved or used. */
  blocking: boolean;
}

const NOT_A_TEST = 'Rules fire when the value is non-zero, so they’re usually a comparison, like close > ema(close, 50).';

/** Problems in a formula field: empty, a syntax error (with its line and column), or not a true/false test. */
function formulaProblems(src: string, field: Field, what: string, opts: { required: boolean; condition: boolean }): Problem[] {
  if (!src.trim()) return opts.required ? [{ severity: 'warning', message: `Write ${what}`, field, blocking: true }] : [];
  const r = compile(src);
  if (!r.ok) return [{ severity: 'error', message: r.error, field, ...lineCol(src, r.pos), blocking: true }];
  if (opts.condition && !isCondition(r.ast)) return [{ severity: 'warning', message: NOT_A_TEST, field, blocking: false }];
  return [];
}

export interface DocState {
  key: string;
  doc: Doc | null;
  ind: IndDraft | null;
  strat: StratDraft | null;
  update: (patch: Partial<IndDraft> | Partial<StratDraft>) => void;
  problems: Problem[];
  valid: boolean;
  dirty: boolean;
  candles: Candle[];
  symbol: string;
  tf: string;
  /** Formula indicator: its values over the loaded candles. */
  formulaValues: (number | null)[];
  script: { result: ScriptResult | null; running: boolean; rerun: () => void };
  bt: BtResult | null;
  onChart: boolean;
  save: () => void;
  duplicate: () => void;
  remove: () => void;
  addToChart: () => void;
  toggleOnChart: () => void;
  run: () => void;
  test: () => void;
  /** Editors register here so problems can jump to their line and functions can be inserted. */
  register: (field: Field) => (api: CodeAreaApi | null) => void;
  registerName: (el: HTMLInputElement | null) => void;
  jump: (p: Pick<Problem, 'field' | 'line' | 'col'>) => void;
  insert: (text: string) => void;
  cursor: { line: number; col: number } | null;
  setCursor: (field: Field, pos: { line: number; col: number }) => void;
}

const Ctx = createContext<DocState | null>(null);

export function useDoc(): DocState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useDoc outside ActiveDocProvider');
  return v;
}

/** Everything about the document in the active tab, computed once for every panel that shows it. */
export function ActiveDocProvider({ children }: { children: ReactNode }) {
  const tabs = useStudioUi((s) => s.tabs);
  const key = useStudioUi((s) => s.active);
  const doc = tabs.find((t) => t.key === key)?.doc ?? null;
  const ind = doc?.kind === 'indicator' ? doc.draft : null;
  const strat = doc?.kind === 'strategy' ? doc.draft : null;
  const candles = useMarketStore((s) => s.candles);
  const symbol = useMarketStore((s) => s.selected);
  const tf = useMarketStore((s) => s.timeframe);
  const tier = useFeeStore((s) => s.tier);
  const indicators = useStudioStore((s) => s.indicators);
  const strategies = useStudioStore((s) => s.strategies);
  const chartStrategyId = useStudioStore((s) => s.chartStrategyId);

  const isScript = ind?.lang === 'script';
  const formula = ind && !isScript ? ind.formula : '';
  const compiled = useMemo(() => (formula.trim() ? compile(formula) : null), [formula]);
  const formulaValues = useMemo(() => (compiled?.ok ? evaluate(compiled.ast, candles) : []), [compiled, candles]);
  const script = useScriptPreview(isScript ? (ind?.script ?? '') : '', ind?.inputs ?? {}, candles, `${symbol}:${tf}`);

  const rulesOk = !!strat && !!strat.entry.trim() && compile(strat.entry).ok && (!strat.exit?.trim() || compile(strat.exit).ok);
  const bt = useMemo(() => (strat && rulesOk && candles.length >= 30 ? backtest(strat as StrategyDef, candles, FEE_TIERS[tier].taker) : null), [strat, rulesOk, candles, tier]);

  const problems = useMemo<Problem[]>(() => {
    const out: Problem[] = [];
    if (doc && !doc.draft.name.trim()) out.push({ severity: 'warning', message: 'Give it a name to save it', field: 'name', blocking: true });
    if (ind && !isScript) out.push(...formulaProblems(ind.formula, 'formula', 'a formula, for example ema(close, 9) - ema(close, 21)', { required: true, condition: false }));
    if (ind && isScript) {
      if (!ind.script?.trim()) out.push({ severity: 'warning', message: 'Write a script', field: 'script', blocking: true });
      else if (script.result && !script.result.ok) out.push({ severity: 'error', message: script.result.error, field: 'script', line: script.result.line, blocking: true });
    }
    if (strat) {
      out.push(...formulaProblems(strat.entry, 'entry', 'an entry rule', { required: true, condition: true }));
      out.push(...formulaProblems(strat.exit ?? '', 'exit', 'an exit rule', { required: false, condition: true }));
    }
    return out;
  }, [doc, ind, isScript, strat, script.result]);

  const valid = !!doc && !problems.some((p) => p.blocking) && (!isScript || !!script.result?.ok);
  const savedItem = doc?.draft.id ? (doc.kind === 'indicator' ? indicators.find((x) => x.id === doc.draft.id) : strategies.find((x) => x.id === doc.draft.id)) : undefined;
  const dirty = !!doc && !sameAsSaved(doc, savedItem);
  const onChart = !!strat?.id && chartStrategyId === strat.id;

  const editors = useRef(new Map<Field, CodeAreaApi>());
  const nameEl = useRef<HTMLInputElement | null>(null);
  const lastField = useRef<Field | null>(null);
  const [cursor, setCursorState] = useState<{ line: number; col: number } | null>(null);

  const ui = useStudioUi.getState;
  const name = doc?.draft.name.trim() || 'Untitled';

  const save = useCallback(() => {
    if (!doc || !valid) return;
    const lib = useStudioStore.getState();
    const savedDoc: Doc = doc.kind === 'indicator' ? { kind: 'indicator', draft: lib.saveIndicator(doc.draft) } : { kind: 'strategy', draft: lib.saveStrategy(doc.draft) };
    ui().saved(key, savedDoc);
    ui().log(`Saved “${savedDoc.draft.name}”`, 'ok');
    toast({ kind: 'success', title: `${doc.kind === 'indicator' ? 'Indicator' : 'Strategy'} saved`, detail: savedDoc.draft.name });
  }, [doc, valid, key, ui]);

  const value: DocState = {
    key,
    doc,
    ind,
    strat,
    update: (patch) => key !== WELCOME && ui().update(key, patch),
    problems,
    valid,
    dirty,
    candles,
    symbol,
    tf,
    formulaValues,
    script,
    bt,
    onChart,
    save,
    duplicate: () => {
      if (!doc) return;
      const draft = { ...doc.draft, id: undefined, name: `${doc.draft.name.trim() || 'Untitled'} (copy)` };
      ui().open({ kind: doc.kind, draft } as Doc);
      ui().log(`Opened a copy of “${name}”`);
    },
    remove: () => {
      if (!doc?.draft.id) return;
      const lib = useStudioStore.getState();
      if (doc.kind === 'indicator') lib.deleteIndicator(doc.draft.id);
      else {
        if (lib.chartStrategyId === doc.draft.id) lib.setChartStrategy(null);
        lib.deleteStrategy(doc.draft.id);
      }
      ui().close(key);
      ui().log(`Deleted “${name}”`);
    },
    addToChart: () => {
      if (!ind || !valid) return;
      const had = new Set(useChartStore.getState().indicators.map((x) => x.id));
      useChartStore.getState().addIndicator(toChartIndicator(ind));
      requestChart(useChartStore.getState().indicators.filter((x) => !had.has(x.id)));
      ui().log(`Added “${name}” to the chart`, 'ok');
      toast({ kind: 'success', title: 'Added to chart', detail: name });
    },
    toggleOnChart: () => {
      if (!strat || !valid) return;
      const lib = useStudioStore.getState();
      if (onChart) {
        lib.setChartStrategy(null);
        ui().log(`Took “${name}” off the chart`);
        return;
      }
      let id = strat.id;
      if (!id || dirty) {
        const saved = lib.saveStrategy(strat);
        ui().saved(key, { kind: 'strategy', draft: saved });
        id = saved.id;
      }
      lib.setChartStrategy(id);
      requestChart();
      focusTerminal();
      ui().log(`Showing “${name}” signals on the chart`, 'ok');
    },
    run: () => {
      if (!doc) return;
      if (isScript) {
        script.rerun();
        ui().show('output');
        ui().log(`Ran “${name}” on ${symbol} ${tf}`);
        return;
      }
      const errors = problems.filter((p) => p.severity === 'error').length;
      ui().show(errors ? 'problems' : 'output');
      ui().log(errors ? `“${name}”: ${errors} error${errors === 1 ? '' : 's'}` : `Compiled “${name}”`, errors ? 'error' : 'ok');
    },
    test: () => {
      ui().show('tester');
      // The Tester needs room for its stats, curve and trades.
      if (ui().toolboxH < 300) ui().set({ toolboxH: 300 });
      if (bt?.ok) ui().log(`Tested “${name}” on ${symbol} ${tf}: ${bt.stats.trades} trades, ${fmtPct(bt.stats.netPct)}`, 'ok');
    },
    register: (field) => (api) => {
      if (api) editors.current.set(field, api);
      else editors.current.delete(field);
    },
    registerName: (el) => {
      nameEl.current = el;
    },
    jump: (p) => {
      if (p.field === 'name') {
        ui().set({ inspector: true });
        requestAnimationFrame(() => nameEl.current?.focus());
        return;
      }
      editors.current.get(p.field)?.focusAt(p.line ?? 1, p.col ?? 1);
    },
    insert: (text) => {
      const f = lastField.current && editors.current.has(lastField.current) ? lastField.current : ([...editors.current.keys()][0] ?? null);
      if (f) editors.current.get(f)!.insert(text);
    },
    cursor,
    setCursor: (field, pos) => {
      lastField.current = field;
      setCursorState(pos);
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
