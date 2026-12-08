import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Play, ShieldCheck, AlertTriangle, LoaderCircle } from 'lucide-react';
import type { Candle } from '@/types';
import { runScript } from '@/lib/script/sandbox';
import { DEFAULT_LIMITS, type ScriptResult } from '@/lib/script/engine';

const PALETTE = ['#7FA7CF', '#B39CDB', '#D2AE72', '#DDA1BC', '#93A8BF', '#CFD3D8'];
export const plotColor = (r: ScriptResult | null, k: number, base: string) => (r?.ok && r.plots[k]?.color) || (k === 0 ? base : PALETTE[(k - 1) % PALETTE.length]);

/** Debounced sandbox run for the editor preview. Re-runs on code/input edits, not on every tick. */
export function useScriptPreview(code: string, inputs: Record<string, number>, candles: Candle[], symbolKey: string) {
  const [result, setResult] = useState<ScriptResult | null>(null);
  const [running, setRunning] = useState(false);
  const [nonce, setNonce] = useState(0);
  const latest = useRef(candles);
  latest.current = candles;
  const inputsKey = JSON.stringify(inputs);
  const ready = candles.length > 0;

  useEffect(() => {
    if (!ready || !code.trim()) {
      setResult(null);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      setRunning(true);
      runScript(code, latest.current, JSON.parse(inputsKey)).then((r) => {
        if (!live) return;
        setResult(r);
        setRunning(false);
      });
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [code, inputsKey, symbolKey, ready, nonce]);

  return { result, running, rerun: () => setNonce((n) => n + 1) };
}

/** Plain-textarea code editor with a line gutter, soft tabs and an error-line marker. */
export function CodeEditor({ value, onChange, errorLine, testId }: { value: string; onChange: (v: string) => void; errorLine?: number; testId?: string }) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const lines = value.split('\n').length;

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    const { selectionStart: a, selectionEnd: b } = el;
    if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      const lineStart = value.lastIndexOf('\n', a - 1) + 1;
      if (e.shiftKey) {
        const strip = value.slice(lineStart, lineStart + 2).match(/^ {1,2}/)?.[0].length ?? 0;
        if (!strip) return;
        onChange(value.slice(0, lineStart) + value.slice(lineStart + strip));
        requestAnimationFrame(() => el.setSelectionRange(Math.max(lineStart, a - strip), Math.max(lineStart, b - strip)));
      } else {
        onChange(value.slice(0, a) + '  ' + value.slice(b));
        requestAnimationFrame(() => el.setSelectionRange(a + 2, a + 2));
      }
    } else if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) {
      // Keep the current line's indentation (+2 after an opening brace).
      e.preventDefault();
      const lineStart = value.lastIndexOf('\n', a - 1) + 1;
      const indent = value.slice(lineStart).match(/^ */)![0].length;
      const extra = /[{([]\s*$/.test(value.slice(lineStart, a)) ? 2 : 0;
      const ins = '\n' + ' '.repeat(indent + extra);
      onChange(value.slice(0, a) + ins + value.slice(b));
      requestAnimationFrame(() => el.setSelectionRange(a + ins.length, a + ins.length));
    }
  };

  return (
    <div className="code-editor">
      <div className="code-gutter mono" ref={gutter} aria-hidden>
        {Array.from({ length: lines }, (_, i) => (
          <div key={i} className={errorLine === i + 1 ? 'err' : undefined}>
            {i + 1}
          </div>
        ))}
      </div>
      <textarea
        ref={ta}
        className="code-area mono"
        value={value}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        wrap="off"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKey}
        onScroll={(e) => gutter.current && (gutter.current.scrollTop = e.currentTarget.scrollTop)}
        aria-label="Script source"
        data-testid={testId}
      />
    </div>
  );
}

export function ScriptStatus({ result, running, onRun }: { result: ScriptResult | null; running: boolean; onRun: () => void }) {
  return (
    <div className="script-status">
      <button className="btn sm" onClick={onRun} data-testid="script-run">
        {running ? <LoaderCircle size={12} className="spin" /> : <Play size={12} />} Run
      </button>
      {result?.ok && (
        <span className="ok-text" data-testid="script-ok">
          {result.plots.length} plot{result.plots.length === 1 ? '' : 's'}
          {result.hlines.length ? ` · ${result.hlines.length} level${result.hlines.length === 1 ? '' : 's'}` : ''} · {result.ms.toFixed(0)} ms
        </span>
      )}
      {result && !result.ok && (
        <span className="error-text" data-testid="script-error">
          <AlertTriangle size={12} /> {result.error}
          {result.line ? <span className="mono"> · line {result.line}</span> : null}
        </span>
      )}
      <span className="spacer" />
      <span className="faint sandbox-badge" title={`QuickJS (WebAssembly) in a Web Worker · no network, DOM or storage · ${DEFAULT_LIMITS.timeMs / 1000}s CPU · ${DEFAULT_LIMITS.memoryBytes / 1024 / 1024} MB heap`}>
        <ShieldCheck size={12} /> sandboxed
      </span>
    </div>
  );
}

export function ScriptInputs({ result, values, onChange }: { result: ScriptResult | null; values: Record<string, number>; onChange: (v: Record<string, number>) => void }) {
  if (!result?.ok || result.inputs.length === 0) return null;
  return (
    <div className="script-inputs" data-testid="script-inputs">
      {result.inputs.map((inp) => (
        <label key={inp.name} className="field">
          <span className="label">{inp.name}</span>
          <input
            className="input mono"
            type="number"
            value={values[inp.name] ?? inp.def}
            min={inp.min ?? undefined}
            max={inp.max ?? undefined}
            step={inp.step ?? (Number.isInteger(inp.def) ? 1 : 'any')}
            onChange={(e) => {
              const v = e.target.valueAsNumber;
              const next = { ...values };
              if (Number.isFinite(v) && v !== inp.def) next[inp.name] = v;
              else delete next[inp.name];
              onChange(next);
            }}
            aria-label={`Input ${inp.name}`}
          />
        </label>
      ))}
    </div>
  );
}
