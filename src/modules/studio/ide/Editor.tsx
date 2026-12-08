import { useState } from 'react';
import { X } from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import { sameAsSaved, useStudioUi, type Doc } from '@/stores/useStudioUi';
import { SCRIPT_TEMPLATES } from '@/lib/script/templates';
import { STRATEGY_TEMPLATES } from '@/lib/strategy/backtest';
import { PixelMark } from '@/components/ui/PixelMark';
import { useDoc, type Field } from './ActiveDoc';
import { CodeArea } from './CodeArea';
import { DocIcon } from './Navigator';
import { exampleDoc, newDoc } from './newDoc';

/** Whether a tab's draft differs from what's saved (a never-saved draft always does). */
function useDirty(doc: Doc | null): boolean {
  const indicators = useStudioStore((s) => s.indicators);
  const strategies = useStudioStore((s) => s.strategies);
  if (!doc) return false;
  const saved = doc.draft.id ? (doc.kind === 'indicator' ? indicators.find((x) => x.id === doc.draft.id) : strategies.find((x) => x.id === doc.draft.id)) : undefined;
  return !sameAsSaved(doc, saved);
}

/** Open documents as tabs. A dot marks unsaved changes; closing one asks first. */
export function EditorTabs() {
  const tabs = useStudioUi((s) => s.tabs);
  const active = useStudioUi((s) => s.active);
  const [closing, setClosing] = useState<string | null>(null);
  const d = useDoc();
  const ui = useStudioUi.getState();
  const closingTab = tabs.find((t) => t.key === closing);
  return (
    <>
      <div className="ide-tabs" role="tablist" aria-label="Open documents">
        {tabs.map((t) => (
          <TabButton key={t.key} tabKey={t.key} doc={t.doc} active={t.key === active} onClose={(dirty) => (dirty ? (ui.setActive(t.key), setClosing(t.key)) : ui.close(t.key))} />
        ))}
      </div>
      {closingTab?.doc && (
        <div className="ide-confirm" role="alertdialog" aria-label="Unsaved changes" data-testid="close-confirm">
          <span className="grow">
            <b>{closingTab.doc.draft.name.trim() || 'Untitled'}</b> has changes that aren’t saved.
          </span>
          {closing === active && d.valid && (
            <button
              className="ide-btn primary"
              onClick={() => {
                d.save();
                ui.close(useStudioUi.getState().active);
                setClosing(null);
              }}
            >
              Save and close
            </button>
          )}
          <button
            className="ide-btn"
            onClick={() => {
              ui.close(closing!);
              ui.log(`Closed “${closingTab.doc!.draft.name}” without saving`);
              setClosing(null);
            }}
            data-testid="discard"
          >
            Close without saving
          </button>
          <button className="ide-btn ghost" onClick={() => setClosing(null)}>
            Cancel
          </button>
        </div>
      )}
    </>
  );
}

function TabButton({ tabKey, doc, active, onClose }: { tabKey: string; doc: Doc | null; active: boolean; onClose: (dirty: boolean) => void }) {
  const dirty = useDirty(doc);
  const ui = useStudioUi.getState();
  const name = doc ? doc.draft.name.trim() || 'Untitled' : 'Welcome';
  return (
    <div className={`ide-tab ${active ? 'on' : ''} ${dirty ? 'dirty' : ''}`} role="presentation" onAuxClick={(e) => e.button === 1 && onClose(dirty)}>
      <button role="tab" aria-selected={active} onClick={() => ui.setActive(tabKey)} data-testid="studio-tab" title={name}>
        {doc ? <DocIcon doc={doc} size={14} /> : <PixelMark size={13} />}
        <span className="ide-tab-name">{name}</span>
      </button>
      <button className="ide-tab-x" onClick={() => onClose(dirty)} aria-label={`Close ${name}`} data-testid="tab-close">
        <span className="dot" aria-hidden />
        <X size={13} />
      </button>
    </div>
  );
}

/** The active tab's editor: the code itself, nothing else (settings live in Properties). */
export function DocEditor() {
  const d = useDoc();
  if (!d.doc) return <Welcome />;
  const errLine = (f: Field) => d.problems.find((p) => p.field === f && p.severity === 'error' && p.line)?.line;
  const cursor = (f: Field) => (pos: { line: number; col: number }) => d.setCursor(f, pos);
  if (d.ind) {
    const script = d.ind.lang === 'script';
    return (
      <div className="ide-doc" key={d.key}>
        <div className="ide-doc-head">
          <span>{script ? 'JavaScript indicator' : 'Formula indicator'}</span>
          <span className="dim">{script ? 'Runs once over the whole history and draws with plot()' : 'One expression, worked out on every bar and drawn as a line'}</span>
        </div>
        {script ? (
          <CodeArea
            ref={d.register('script')}
            lang="script"
            value={d.ind.script ?? ''}
            onChange={(script) => d.update({ script })}
            errorLine={errLine('script')}
            onCursor={cursor('script')}
            label="Script"
            testId="ind-script"
          />
        ) : (
          <CodeArea
            ref={d.register('formula')}
            lang="formula"
            value={d.ind.formula}
            onChange={(formula) => d.update({ formula })}
            errorLine={errLine('formula')}
            onCursor={cursor('formula')}
            placeholder="ema(close, 9) - ema(close, 21)"
            label="Formula"
            testId="ind-formula"
          />
        )}
      </div>
    );
  }
  const s = d.strat!;
  return (
    <div className="ide-doc rules" key={d.key}>
      <section>
        <div className="ide-doc-head">
          <span>Enter when</span>
          <span className="dim">A {s.side === 'Long' ? 'long' : 'short'} trade opens at the next bar’s open when this is true</span>
        </div>
        <CodeArea
          ref={d.register('entry')}
          lang="formula"
          value={s.entry}
          onChange={(entry) => d.update({ entry })}
          errorLine={errLine('entry')}
          onCursor={cursor('entry')}
          placeholder="cross_over(ema(close, 9), ema(close, 21))"
          label="Entry rule"
          testId="strat-entry"
          compact
        />
      </section>
      <section>
        <div className="ide-doc-head">
          <span>Exit when</span>
          <span className="dim">Optional. The stop loss and take profit in Properties also close it</span>
        </div>
        <CodeArea
          ref={d.register('exit')}
          lang="formula"
          value={s.exit ?? ''}
          onChange={(exit) => d.update({ exit })}
          errorLine={errLine('exit')}
          onCursor={cursor('exit')}
          placeholder="cross_under(ema(close, 9), ema(close, 21))"
          label="Exit rule"
          testId="strat-exit"
          compact
        />
      </section>
    </div>
  );
}

const SHORTCUTS: [string, string][] = [
  ['Ctrl+S', 'Save'],
  ['F7', 'Run'],
  ['Ctrl+F5', 'Test a strategy'],
  ['Ctrl+/', 'Comment lines (scripts)'],
  ['Tab · Shift+Tab', 'Indent · outdent'],
  ['F4', 'Back to the terminal'],
];

/** Where Studio opens: start something new, pick up an example or your own work. */
function Welcome() {
  const ui = useStudioUi.getState();
  const indicators = useStudioStore((s) => s.indicators);
  const strategies = useStudioStore((s) => s.strategies);
  const recent: Doc[] = [...indicators.map((draft) => ({ kind: 'indicator' as const, draft })), ...strategies.map((draft) => ({ kind: 'strategy' as const, draft }))].slice(0, 6);
  return (
    <div className="ide-welcome" data-testid="studio-welcome">
      <div className="ide-welcome-hero">
        <PixelMark size={56} animate />
        <div>
          <h2>Aztex Studio</h2>
          <p>Write indicators and strategies, test them on real history with fees included, and send them to your charts.</p>
        </div>
      </div>
      <div className="ide-welcome-grid">
        <section>
          <h3>Start</h3>
          <button className="ide-start" onClick={() => ui.open(newDoc('formula'))} data-testid="welcome-new-formula">
            <DocIcon doc={{ kind: 'indicator', draft: { lang: 'formula' } }} size={18} />
            <span>
              <b>Formula indicator</b>
              <span>One line of maths, like ema(close, 9) - ema(close, 21)</span>
            </span>
          </button>
          <button className="ide-start" onClick={() => ui.open(newDoc('script'))} data-testid="welcome-new-script">
            <DocIcon doc={{ kind: 'indicator', draft: { lang: 'script' } }} size={18} />
            <span>
              <b>JavaScript indicator</b>
              <span>Inputs, several plots and levels, in a safe sandbox</span>
            </span>
          </button>
          <button className="ide-start" onClick={() => ui.open(newDoc('strategy'))} data-testid="welcome-new-strategy">
            <DocIcon doc={{ kind: 'strategy', draft: {} }} size={18} />
            <span>
              <b>Strategy</b>
              <span>Entry and exit rules, backtested with fees</span>
            </span>
          </button>
        </section>
        <section>
          <h3>Your library</h3>
          {recent.map((doc) => (
            <button key={`${doc.kind}:${doc.draft.id}`} className="ide-recent" onClick={() => ui.open(doc)}>
              <DocIcon doc={doc} />
              <span className="grow">{doc.draft.name}</span>
              <span className="dim">{doc.kind === 'strategy' ? 'Strategy' : doc.draft.lang === 'script' ? 'JavaScript' : 'Formula'}</span>
            </button>
          ))}
          {recent.length === 0 && <p className="dim">Nothing saved yet.</p>}
          <h3>Examples</h3>
          {SCRIPT_TEMPLATES.slice(0, 2).map((t, i) => (
            <button key={t.name} className="ide-recent" onClick={() => ui.open(exampleDoc('script', i))}>
              <DocIcon doc={{ kind: 'indicator', draft: { lang: 'script' } }} />
              <span className="grow">{t.name}</span>
              <span className="dim">JavaScript</span>
            </button>
          ))}
          {STRATEGY_TEMPLATES.slice(2, 4).map((t, i) => (
            <button key={t.name} className="ide-recent" onClick={() => ui.open(exampleDoc('strategy', i + 2))}>
              <DocIcon doc={{ kind: 'strategy', draft: {} }} />
              <span className="grow">{t.name}</span>
              <span className="dim">Strategy</span>
            </button>
          ))}
        </section>
        <section>
          <h3>Keyboard</h3>
          <dl className="ide-keys">
            {SHORTCUTS.map(([k, v]) => (
              <div key={k}>
                <dt>
                  <kbd>{k}</kbd>
                </dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <p className="dim ide-welcome-note">Everything you save is shared with the terminal straight away: indicators appear in its Indicators menu, strategies can draw their signals on its chart.</p>
        </section>
      </div>
    </div>
  );
}

