import { useMemo, type ReactNode } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { Segmented } from '@/components/ui/Segmented';
import { NumericField } from '@/components/ui/NumericField';
import { useStudioUi } from '@/stores/useStudioUi';
import { CATEGORICAL } from '@/stores/useThemeStore';
import { fmtPct, fmtPrice } from '@/lib/format';
import type { Side } from '@/types';
import { BLANK_SCRIPT } from '@/lib/script/templates';
import { ScriptInputs, plotColor } from '../ScriptEditor';
import { useDoc } from './ActiveDoc';

/** A labelled property row. */
function Prop({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ide-prop">
      <span className="ide-prop-label">{label}</span>
      {children}
    </div>
  );
}

function Colours({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="ide-swatches" role="radiogroup" aria-label="Colour">
      {CATEGORICAL.map((c) => (
        <button key={c} role="radio" aria-checked={c === value} aria-label={`Colour ${c}`} onClick={() => onChange(c)} className={c === value ? 'on' : ''} style={{ background: c }} />
      ))}
    </div>
  );
}

/**
 * Properties: everything about the document that isn't code (name, language, how it plots,
 * colour, inputs, risk settings) plus a live preview on the chosen market. Keeping these out of
 * the editor is most of what makes Studio calmer than one big form.
 */
export function Inspector() {
  const d = useDoc();
  const ui = useStudioUi.getState();
  if (!d.doc) return null;
  return (
    <aside className="ide-inspector" data-testid="studio-inspector" aria-label="Properties">
      <header className="ide-pane-head">
        <span>Properties</span>
        <button className="ide-icon" onClick={() => ui.set({ inspector: false })} aria-label="Hide Properties">
          <X size={14} />
        </button>
      </header>
      <div className="ide-inspector-body">
        <Prop label="Name">
          <input
            ref={d.registerName}
            className="ide-input"
            value={d.doc.draft.name}
            onChange={(e) => d.update({ name: e.target.value })}
            placeholder="Name"
            data-testid={d.ind ? 'ind-name' : 'strat-name'}
          />
        </Prop>
        {d.ind ? <IndicatorProps /> : <StrategyProps />}
      </div>
    </aside>
  );
}

function IndicatorProps() {
  const d = useDoc();
  const ind = d.ind!;
  const script = ind.lang === 'script';
  return (
    <>
      <Prop label="Language">
        <Segmented<'formula' | 'script'>
          full
          value={script ? 'script' : 'formula'}
          onChange={(lang) => d.update({ lang, script: lang === 'script' && !ind.script?.trim() ? BLANK_SCRIPT : ind.script })}
          ariaLabel="Indicator language"
          options={[
            { value: 'formula', label: 'Formula' },
            { value: 'script', label: 'JavaScript' },
          ]}
        />
      </Prop>
      <Prop label="Draw">
        <Segmented
          full
          value={ind.type}
          onChange={(type) => d.update({ type })}
          ariaLabel="Plot as"
          options={[
            { value: 'overlay', label: 'On the price' },
            { value: 'oscillator', label: 'Own pane' },
          ]}
        />
      </Prop>
      <Prop label="Colour">
        <Colours value={ind.color} onChange={(color) => d.update({ color })} />
      </Prop>
      {script && d.script.result?.ok && d.script.result.inputs.length > 0 && (
        <Prop label="Inputs">
          <ScriptInputs result={d.script.result} values={ind.inputs ?? {}} onChange={(inputs) => d.update({ inputs })} />
        </Prop>
      )}
      <Preview />
    </>
  );
}

/** The last bars of price with the indicator drawn on them (overlay) or under them (own pane). */
function Preview() {
  const d = useDoc();
  const ind = d.ind!;
  const N = 160;
  const script = ind.lang === 'script';
  const r = d.script.result;
  const closes = d.candles.slice(-N).map((c) => c.close);
  const series = useMemo(() => {
    if (!script) return d.formulaValues.length ? [{ values: d.formulaValues.slice(-N), color: ind.color, dashed: false, bars: false, title: ind.name }] : [];
    if (!r?.ok) return [];
    // Histograms only make sense in their own pane, as bars from zero.
    return r.plots.filter((p) => p.style !== 'histogram' || ind.type !== 'overlay').map((p, k) => ({ values: p.values.slice(-N), color: plotColor(r, k, ind.color), dashed: p.style === 'dashed', bars: p.style === 'histogram', title: p.title }));
  }, [script, d.formulaValues, r, ind.color, ind.name]);
  const hlines = script && r?.ok ? r.hlines.map((h) => h.value) : [];
  const overlay = ind.type === 'overlay';
  const W = 280;
  const PH = overlay ? 150 : 84;
  const OH = 80;

  const path = (vals: (number | null)[], lo: number, hi: number, h: number, top: number) => {
    const span = hi - lo || 1;
    let p = '';
    let pen = false;
    vals.forEach((v, i) => {
      if (v == null || !Number.isFinite(v)) return void (pen = false);
      const x = (i / Math.max(1, vals.length - 1)) * W;
      const y = top + h - 4 - ((v - lo) / span) * (h - 8);
      p += `${pen ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
      pen = true;
    });
    return p;
  };
  const range = (arr: (number | null)[][]) => {
    const nums = arr.flat().filter((v): v is number => v != null && Number.isFinite(v));
    return nums.length ? [Math.min(...nums), Math.max(...nums)] : [0, 1];
  };

  let body: ReactNode;
  if (!closes.length) body = <div className="ide-preview-empty">Loading {d.symbol} history…</div>;
  else if (!series.length)
    body = <div className="ide-preview-empty">{script ? (r && !r.ok ? 'Fix the problem to see the preview.' : 'The preview appears once the script runs.') : 'The preview appears once the formula is valid.'}</div>;
  else {
    const [plo, phi] = overlay ? range([closes, ...series.map((s) => s.values)]) : range([closes]);
    const [olo, ohi] = range([...series.map((s) => s.values), hlines]);
    const H = overlay ? PH : PH + OH + 8;
    body = (
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" width="100%" height={H} data-testid={script ? 'script-preview' : 'formula-preview'}>
        <path d={path(closes, plo, phi, PH, 0)} className="ide-preview-price" />
        {overlay
          ? series.map((s, k) => <path key={k} d={path(s.values, plo, phi, PH, 0)} stroke={s.color} strokeDasharray={s.dashed ? '4 3' : undefined} className="ide-preview-series" />)
          : (
              <g>
                <line x1={0} x2={W} y1={PH + 4} y2={PH + 4} className="ide-preview-split" />
                {hlines.map((v, k) => {
                  const y = PH + 8 + OH - 4 - ((v - olo) / (ohi - olo || 1)) * (OH - 8);
                  return <line key={k} x1={0} x2={W} y1={y} y2={y} className="ide-preview-hline" />;
                })}
                {series.map((s, k) => {
                  if (!s.bars) return <path key={k} d={path(s.values, olo, ohi, OH, PH + 8)} stroke={s.color} strokeDasharray={s.dashed ? '4 3' : undefined} className="ide-preview-series" />;
                  const span = ohi - olo || 1;
                  const y = (v: number) => PH + 8 + OH - 4 - ((v - olo) / span) * (OH - 8);
                  const zero = y(Math.min(Math.max(0, olo), ohi));
                  const bw = Math.max(0.6, W / s.values.length - 0.4);
                  return (
                    <g key={k} className="ide-preview-bars">
                      {s.values.map((v, i) =>
                        v == null || !Number.isFinite(v) ? null : (
                          <rect key={i} x={(i / Math.max(1, s.values.length - 1)) * W - bw / 2} width={bw} y={Math.min(zero, y(v))} height={Math.max(0.5, Math.abs(zero - y(v)))} className={v >= 0 ? 'pos' : 'neg'} />
                        ),
                      )}
                    </g>
                  );
                })}
              </g>
            )}
      </svg>
    );
  }
  const last = series[0]?.values.filter((v): v is number => v != null).at(-1);
  return (
    <div className="ide-preview">
      <div className="ide-preview-head">
        <span>Preview</span>
        <span className="dim">
          {d.symbol} · {d.tf}
          {last != null ? ` · now ${fmtPrice(last)}` : ''}
        </span>
      </div>
      {body}
      {series.length > 1 && (
        <div className="ide-legend">
          {series.map((s, k) => (
            <span key={k}>
              <i style={{ background: s.color }} />
              {s.title}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function StrategyProps() {
  const d = useDoc();
  const s = d.strat!;
  const bt = d.bt?.ok ? d.bt : null;
  return (
    <>
      <Prop label="Direction">
        <Segmented<Side>
          full
          value={s.side}
          onChange={(side) => d.update({ side })}
          ariaLabel="Direction"
          options={[
            { value: 'Long', label: 'Long · gains on a rise' },
            { value: 'Short', label: 'Short · on a fall' },
          ]}
        />
      </Prop>
      <div className="ide-prop-pair">
        <NumericField label="Take profit %" value={s.tpPct ?? 0} min={0} onCommit={(tpPct) => d.update({ tpPct })} ariaLabel="Take profit percent" hint="0 = off" testId="strat-tp" />
        <NumericField label="Stop loss %" value={s.slPct ?? 0} min={0} onCommit={(slPct) => d.update({ slPct })} ariaLabel="Stop loss percent" hint="0 = off" testId="strat-sl" />
      </div>
      <Prop label="Colour on the chart">
        <Colours value={s.color} onChange={(color) => d.update({ color })} />
      </Prop>
      <button className="ide-summary" onClick={d.test} disabled={!bt} data-testid="strat-summary">
        <span className="ide-preview-head">
          <span>Backtest</span>
          <span className="dim">
            {d.symbol} · {d.tf}
          </span>
        </span>
        {bt ? (
          <span className="ide-summary-grid">
            <span>
              <small>Net return</small>
              <b className={bt.stats.netPct >= 0 ? 'up' : 'down'}>{fmtPct(bt.stats.netPct)}</b>
            </span>
            <span>
              <small>Trades</small>
              <b>{bt.stats.trades}</b>
            </span>
            <span>
              <small>Win rate</small>
              <b>{bt.stats.trades ? `${bt.stats.winRate.toFixed(0)}%` : '—'}</b>
            </span>
          </span>
        ) : (
          <span className="dim">{d.problems.some((p) => p.blocking && p.field !== 'name') ? 'Fix the rules to run the backtest.' : 'Loading history…'}</span>
        )}
        {bt && (
          <span className="ide-summary-more">
            Open the Tester <ChevronRight size={13} />
          </span>
        )}
      </button>
      <p className="ide-note">{d.onChart ? 'Its entries and exits are drawn on the terminal’s chart.' : '“Show on chart” in the toolbar draws its entries and exits on the terminal’s chart.'}</p>
    </>
  );
}
