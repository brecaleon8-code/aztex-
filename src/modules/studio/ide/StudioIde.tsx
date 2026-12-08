import { useEffect } from 'react';
import { PanelBottom, PanelLeft, PanelRight } from 'lucide-react';
import { focusTerminal } from '@/app/studioLauncher';
import { useStudioUi } from '@/stores/useStudioUi';
import { useStudioStore } from '@/stores/useStudioStore';
import { useFeeStore } from '@/stores/useFeeStore';
import { FEE_TIERS, fmtRate } from '@/lib/account/fees';
import { PixelMark } from '@/components/ui/PixelMark';
import { ActiveDocProvider, useDoc } from './ActiveDoc';
import { TitleBar } from './TitleBar';
import { Navigator } from './Navigator';
import { DocEditor, EditorTabs } from './Editor';
import { Inspector } from './Inspector';
import { Toolbox } from './Toolbox';
import './ide.css';

/**
 * Aztex Studio as an editor, laid out the way MetaEditor taught a generation of traders to expect —
 * Navigator on the left, documents in tabs, a Toolbox along the bottom — with Aztex's calm, flat
 * look, plain language, a live preview in Properties and the pixel X for state.
 */
export function StudioIde() {
  return (
    <ActiveDocProvider>
      <Ide />
    </ActiveDocProvider>
  );
}

function Ide() {
  const nav = useStudioUi((s) => s.nav);
  const inspector = useStudioUi((s) => s.inspector);
  const toolbox = useStudioUi((s) => s.toolbox);
  const d = useDoc();
  useShortcuts();
  useForgetDeleted();
  return (
    <div className="ide" data-testid="studio-ide">
      <TitleBar />
      <div className={`ide-body ${nav ? 'with-nav' : ''} ${inspector && d.doc ? 'with-inspector' : ''}`}>
        {nav && <Navigator />}
        <main className="ide-center">
          <EditorTabs />
          <div className="ide-editor">
            <DocEditor />
          </div>
          {toolbox && <Toolbox />}
        </main>
        {inspector && d.doc && <Inspector />}
      </div>
      <StatusBar />
    </div>
  );
}

/** Ctrl+S save · F7 / Ctrl+Enter run · Ctrl+F5 test · F4 back to the terminal (as in MetaEditor). */
function useShortcuts() {
  const d = useDoc();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        d.save();
      } else if (e.key === 'F7' || (mod && e.key === 'Enter')) {
        e.preventDefault();
        d.run();
      } else if (mod && e.key === 'F5') {
        e.preventDefault();
        d.test();
      } else if (e.key === 'F5') {
        // Plain F5 would reload the page and lose the caret: run instead, like a build key.
        e.preventDefault();
        d.run();
      } else if (e.key === 'F4') {
        e.preventDefault();
        focusTerminal();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [d]);
}

/** A document deleted in the other window (or the terminal) closes its tab here. */
function useForgetDeleted() {
  const indicators = useStudioStore((s) => s.indicators);
  const strategies = useStudioStore((s) => s.strategies);
  useEffect(() => {
    const ui = useStudioUi.getState();
    const ids = { indicator: new Set(indicators.map((i) => i.id)), strategy: new Set(strategies.map((s) => s.id)) };
    for (const t of ui.tabs) if (t.doc?.draft.id && !ids[t.doc.kind].has(t.doc.draft.id)) ui.forget(t.doc.kind, t.doc.draft.id);
  }, [indicators, strategies]);
}

/** Along the bottom: state, caret, language, market, fees, and the panel toggles. */
function StatusBar() {
  const d = useDoc();
  const ui = useStudioUi();
  const tier = useFeeStore((s) => s.tier);
  const errors = d.problems.filter((p) => p.severity === 'error').length;
  const running = d.ind?.lang === 'script' && d.script.running;
  const state = !d.doc ? 'Ready' : running ? 'Running…' : errors ? `${errors} error${errors === 1 ? '' : 's'}` : d.problems.some((p) => p.blocking) ? 'Not ready to save' : d.dirty ? 'Unsaved changes' : 'Saved';
  const lang = !d.doc ? null : d.strat ? 'Strategy rules' : d.ind?.lang === 'script' ? 'JavaScript' : 'Formula';
  return (
    <footer className="ide-status" data-testid="studio-status">
      <button className={`ide-status-state ${errors ? 'err' : running ? 'run' : ''}`} onClick={() => ui.show('problems')} data-testid="status-state">
        {running ? <PixelMark size={11} pulse /> : <span className="ide-status-dot" />}
        {state}
      </button>
      {d.cursor && d.doc && (
        <span className="num" data-testid="status-cursor">
          Ln {d.cursor.line}, Col {d.cursor.col}
        </span>
      )}
      {lang && <span>{lang}</span>}
      <span className="spacer" />
      <span>
        {d.symbol} · {d.tf} · {d.candles.length} bars
      </span>
      <span>Fees {fmtRate(FEE_TIERS[tier].taker)}</span>
      <span className="ide-status-sync">
        <span className="live-dot" /> Synced with terminal
      </span>
      <span className="ide-status-toggles">
        <button className={ui.nav ? 'on' : ''} onClick={() => ui.set({ nav: !ui.nav })} aria-pressed={ui.nav} aria-label="Navigator" title="Navigator" data-testid="toggle-nav">
          <PanelLeft size={14} />
        </button>
        <button className={ui.toolbox ? 'on' : ''} onClick={() => ui.set({ toolbox: !ui.toolbox })} aria-pressed={ui.toolbox} aria-label="Toolbox" title="Toolbox" data-testid="toggle-toolbox">
          <PanelBottom size={14} />
        </button>
        <button className={ui.inspector ? 'on' : ''} onClick={() => ui.set({ inspector: !ui.inspector })} aria-pressed={ui.inspector} aria-label="Properties" title="Properties" data-testid="toggle-inspector">
          <PanelRight size={14} />
        </button>
      </span>
    </footer>
  );
}
