import { useMemo, useRef, useState } from 'react';
import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, YAxis } from 'recharts';
import { AlertTriangle, ChevronDown, CircleCheck, CircleX, Plus, Search, ShieldCheck, Terminal } from 'lucide-react';
import { useStudioUi, TOOLBOX_MIN, type ToolboxTab } from '@/stores/useStudioUi';
import { useFeeStore } from '@/stores/useFeeStore';
import { FEE_TIERS, fmtRate } from '@/lib/account/fees';
import { DEFAULT_LIMITS } from '@/lib/script/engine';
import { fmtPct, fmtPrice, fmtTime } from '@/lib/format';
import type { backtest } from '@/lib/strategy/backtest';
import { useDoc } from './ActiveDoc';
import { FUNCTION_LIST } from './reference';

const TABS: { id: ToolboxTab; label: string }[] = [
  { id: 'problems', label: 'Problems' },
  { id: 'output', label: 'Output' },
  { id: 'tester', label: 'Tester' },
  { id: 'reference', label: 'Reference' },
  { id: 'journal', label: 'Journal' },
];

/** MetaEditor's Toolbox, Studio-sized: what's wrong, what ran, how a strategy tests, the reference and a log. */
export function Toolbox() {
  const tab = useStudioUi((s) => s.toolboxTab);
  const h = useStudioUi((s) => s.toolboxH);
  const ui = useStudioUi.getState();
  const d = useDoc();
  const drag = useRef<{ y: number; h: number } | null>(null);
  const errors = d.problems.filter((p) => p.severity === 'error').length;
  const warnings = d.problems.length - errors;
  return (
    <section className="ide-toolbox" style={{ height: h }} data-testid="studio-toolbox" aria-label="Toolbox">
      <div
        className="ide-resize"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize the toolbox"
        onPointerDown={(e) => {
          drag.current = { y: e.clientY, h };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const max = Math.round(window.innerHeight * 0.6);
          ui.set({ toolboxH: Math.max(TOOLBOX_MIN, Math.min(max, drag.current.h - (e.clientY - drag.current.y))) });
        }}
        onPointerUp={() => (drag.current = null)}
      />
      <div className="ide-toolbox-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => ui.show(t.id)} data-testid={`toolbox-${t.id}`}>
            {t.label}
            {t.id === 'problems' && d.problems.length > 0 && <span className={`ide-badge ${errors ? 'err' : 'warn'}`}>{errors || warnings}</span>}
          </button>
        ))}
        <span className="spacer" />
        <button className="ide-icon" onClick={() => ui.set({ toolbox: false })} aria-label="Hide the toolbox">
          <ChevronDown size={15} />
        </button>
      </div>
      <div className="ide-toolbox-body">
        {tab === 'problems' && <Problems />}
        {tab === 'output' && <Output />}
        {tab === 'tester' && <Tester />}
        {tab === 'reference' && <Reference key={d.key} />}
        {tab === 'journal' && <Journal />}
      </div>
    </section>
  );
}

const FIELD_NAME = { name: 'Name', formula: 'Formula', script: 'Script', entry: 'Entry rule', exit: 'Exit rule' } as const;

function Problems() {
  const d = useDoc();
  if (!d.doc) return <p className="ide-empty">Open a document to check it.</p>;
  if (!d.problems.length)
    return (
      <p className="ide-empty ok" data-testid="no-problems">
        <CircleCheck size={15} /> No problems.
      </p>
    );
  return (
    <ul className="ide-problems">
      {d.problems.map((p, i) => (
        <li key={i}>
          <button onClick={() => d.jump(p)} data-testid={p.field === 'script' ? 'script-error' : 'problem'}>
            {p.severity === 'error' ? <CircleX size={15} className="sev err" /> : <AlertTriangle size={15} className="sev warn" />}
            <span className="grow">{p.message}</span>
            <span className="dim">
              {FIELD_NAME[p.field]}
              {p.line ? ` · line ${p.line}${p.col ? `, col ${p.col}` : ''}` : ''}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Output() {
  const d = useDoc();
  if (!d.doc) return <p className="ide-empty">Run a document to see its output here.</p>;
  if (d.strat) {
    const bt = d.bt?.ok ? d.bt : null;
    return (
      <div className="ide-output">
        <p>{bt ? `Rules compiled. ${bt.stats.trades} trades on ${d.symbol} ${d.tf} — see the Tester for the details.` : 'Fix the rules to compile them.'}</p>
      </div>
    );
  }
  if (d.ind?.lang !== 'script') {
    const last = d.formulaValues.filter((v): v is number => v != null).at(-1);
    return (
      <div className="ide-output">
        <p>{last != null ? `Compiled. Latest value on ${d.symbol} ${d.tf}: ${fmtPrice(last)}` : 'Nothing to show until the formula is valid.'}</p>
      </div>
    );
  }
  const r = d.script.result;
  return (
    <div className="ide-output">
      <p className="ide-output-head">
        {d.script.running ? (
          'Running…'
        ) : r?.ok ? (
          <span className="ok" data-testid="script-ok">
            {r.plots.length} plot{r.plots.length === 1 ? '' : 's'}
            {r.hlines.length ? ` · ${r.hlines.length} level${r.hlines.length === 1 ? '' : 's'}` : ''} · {r.ms.toFixed(0)} ms on {d.symbol} {d.tf}
          </span>
        ) : r ? (
          <span className="err">Stopped: {r.error}</span>
        ) : (
          'Waiting to run.'
        )}
        <span className="spacer" />
        <span className="dim" title={`QuickJS (WebAssembly) in a Web Worker · no network, page or storage · ${DEFAULT_LIMITS.timeMs / 1000}s CPU · ${DEFAULT_LIMITS.memoryBytes / 1024 / 1024} MB memory`}>
          <ShieldCheck size={13} /> Sandboxed
        </span>
      </p>
      {r?.logs?.length ? (
        <pre className="ide-console" data-testid="script-console">
          {r.logs.join('\n')}
        </pre>
      ) : (
        <p className="dim">
          <Terminal size={13} /> console.log() output shows here.
        </p>
      )}
    </div>
  );
}

function Tester() {
  const d = useDoc();
  const tier = useFeeStore((s) => s.tier);
  if (!d.strat) return <p className="ide-empty">The Tester runs strategies. Open one from the Navigator, or start from an example.</p>;
  return (
    <div className="ide-tester" data-testid="backtest-results">
      <p className="ide-tester-head dim">
        {d.symbol} · {d.tf} · {d.candles.length} bars · fees {fmtRate(FEE_TIERS[tier].taker)} a side · fills at the next bar’s open. Change the market in the toolbar.
      </p>
      {!d.bt ? <p className="ide-empty">{d.candles.length < 30 ? 'Loading history…' : 'Fix the rules to run the backtest.'}</p> : !d.bt.ok ? <p className="ide-empty err">Fix the {d.bt.field} rule to run the backtest.</p> : <BacktestView result={d.bt} candles={d.candles} color={d.strat.color} />}
    </div>
  );
}

function BacktestView({ result, candles, color }: { result: Extract<ReturnType<typeof backtest>, { ok: true }>; candles: { time: number }[]; color: string }) {
  const { stats, trades, equity } = result;
  const data = equity.map((v, i) => ({ t: candles[i]?.time ?? i, eq: (v - 1) * 100 }));
  const cells: [string, string, string?][] = [
    ['Net return', fmtPct(stats.netPct), stats.netPct >= 0 ? 'up' : 'down'],
    ['Buy & hold', fmtPct(stats.buyHoldPct), stats.buyHoldPct >= 0 ? 'up' : 'down'],
    ['Trades', String(stats.trades)],
    ['Win rate', stats.trades ? `${stats.winRate.toFixed(0)}%` : '—'],
    ['Profit factor', stats.profitFactor != null ? stats.profitFactor.toFixed(2) : stats.trades > 0 && stats.winRate === 100 ? '∞' : '—'],
    ['Max drawdown', `−${stats.maxDrawdownPct.toFixed(2)}%`, 'down'],
    ['Avg trade', fmtPct(stats.avgTradePct), stats.avgTradePct >= 0 ? 'up' : 'down'],
    ['Time in market', `${stats.exposurePct.toFixed(0)}%`],
  ];
  return (
    <div className="ide-bt">
      <dl className="ide-bt-stats">
        {cells.map(([k, v, cls]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd className={`num ${cls ?? ''}`} data-testid={k === 'Trades' ? 'bt-trades' : undefined}>
              {v}
            </dd>
          </div>
        ))}
      </dl>
      <div className="ide-bt-equity" aria-label="Equity curve">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 10, bottom: 4, left: 0 }}>
            <defs>
              <linearGradient id="ide-bt-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={color} stopOpacity={0.3} />
                <stop offset="1" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <YAxis width={46} tick={{ fontSize: 10, fill: 'var(--text-faint)' }} axisLine={false} tickLine={false} tickFormatter={(v: number) => `${v.toFixed(1)}%`} />
            <ReferenceLine y={0} stroke="var(--border)" />
            <Tooltip
              contentStyle={{ background: 'var(--panel-solid)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 11 }}
              labelFormatter={(_, p) => (p?.[0] ? fmtTime((p[0].payload as { t: number }).t, false) : '')}
              formatter={(v) => [fmtPct(Number(v)), 'Equity']}
            />
            <Area type="linear" dataKey="eq" stroke={color} strokeWidth={1.5} fill="url(#ide-bt-fill)" isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="ide-bt-trades">
        <table className="table">
          <thead>
            <tr>
              <th>#</th>
              <th>Entry</th>
              <th>Exit</th>
              <th>Why</th>
              <th className="r">Return</th>
            </tr>
          </thead>
          <tbody>
            {trades
              .slice()
              .reverse()
              .slice(0, 60)
              .map((t, k) => (
                <tr key={t.entryIndex}>
                  <td className="num faint">{trades.length - k}</td>
                  <td className="num">
                    {fmtTime(candles[t.entryIndex].time, false)} <span className="faint">@</span> {fmtPrice(t.entryPrice)}
                  </td>
                  <td className="num">
                    {fmtTime(candles[t.exitIndex].time, false)} <span className="faint">@</span> {fmtPrice(t.exitPrice)}
                  </td>
                  <td>
                    <span className="badge neutral">{t.reason === 'tp' ? 'take profit' : t.reason === 'sl' ? 'stop' : t.reason === 'end' ? 'still open' : 'exit rule'}</span>
                  </td>
                  <td className={`r num ${t.returnPct >= 0 ? 'up' : 'down'}`}>{fmtPct(t.returnPct)}</td>
                </tr>
              ))}
          </tbody>
        </table>
        {trades.length === 0 && <p className="ide-empty">No entries fired on this history. Loosen the entry rule or try another timeframe.</p>}
      </div>
    </div>
  );
}

function Reference() {
  const d = useDoc();
  const own: 'formula' | 'script' = d.ind?.lang === 'script' ? 'script' : 'formula';
  const [lang, setLang] = useState<'formula' | 'script'>(own);
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return FUNCTION_LIST.filter((f) => f.lang === lang && (!s || f.sig.toLowerCase().includes(s) || f.doc.toLowerCase().includes(s) || f.group.toLowerCase().includes(s)));
  }, [q, lang]);
  const canInsert = !!d.doc && lang === own;
  return (
    <div className="ide-ref">
      <div className="ide-ref-head">
        <label className="ide-search">
          <Search size={14} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search functions" aria-label="Search functions" data-testid="ref-search" />
        </label>
        <div className="ide-ref-langs" role="tablist" aria-label="Language">
          {(['formula', 'script'] as const).map((l) => (
            <button key={l} role="tab" aria-selected={lang === l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>
              {l === 'formula' ? 'Formula' : 'JavaScript'}
            </button>
          ))}
        </div>
      </div>
      <table className="ide-ref-table">
        <tbody>
          {shown.map((f) => (
            <tr key={f.sig}>
              <td className="dim">{f.group}</td>
              <td>
                <code>{f.sig}</code>
              </td>
              <td>{f.doc}</td>
              <td className="r">
                {canInsert && (
                  <button className="ide-btn sm" onClick={() => d.insert(f.insert)} data-testid={`insert-${f.sig}`}>
                    <Plus size={12} /> Insert
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {lang === 'formula' && <p className="dim ide-ref-note">Rules are worked out on closed candles; a strategy enters and exits at the next bar’s open.</p>}
    </div>
  );
}

function Journal() {
  const journal = useStudioUi((s) => s.journal);
  if (!journal.length) return <p className="ide-empty">Saves, runs, tests and chart changes are logged here.</p>;
  return (
    <ol className="ide-journal" data-testid="journal">
      {journal.map((j, i) => (
        <li key={i} className={j.kind}>
          <time className="num dim">{fmtTime(j.time)}</time>
          <span>{j.text}</span>
        </li>
      ))}
    </ol>
  );
}
