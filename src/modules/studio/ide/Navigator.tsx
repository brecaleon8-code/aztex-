import { useState, type ReactNode } from 'react';
import { ChevronRight, Copy, FileCode2, FlaskConical, FolderOpen, Folder, Plus, Search, SquareFunction, Trash2, X } from 'lucide-react';
import { useStudioStore } from '@/stores/useStudioStore';
import { useStudioUi, keyOf, type Doc } from '@/stores/useStudioUi';
import { SCRIPT_TEMPLATES } from '@/lib/script/templates';
import { STRATEGY_TEMPLATES } from '@/lib/strategy/backtest';
import { exampleDoc, newDoc } from './newDoc';

/** The icon a document wears everywhere (Navigator, tabs, Welcome). */
export function DocIcon({ doc, size = 15 }: { doc: Doc | { kind: 'indicator' | 'strategy'; draft: { lang?: string } }; size?: number }) {
  if (doc.kind === 'strategy') return <FlaskConical size={size} className="doc-ic strat" aria-hidden />;
  return (doc.draft as { lang?: string }).lang === 'script' ? <FileCode2 size={size} className="doc-ic js" aria-hidden /> : <SquareFunction size={size} className="doc-ic fx" aria-hidden />;
}

/**
 * MetaEditor's Navigator, cut down to what Studio has: your indicators, your strategies, and the
 * examples to start from. Click to open; hover for copy and delete; the search narrows everything.
 */
export function Navigator() {
  const indicators = useStudioStore((s) => s.indicators);
  const strategies = useStudioStore((s) => s.strategies);
  const chartStrategyId = useStudioStore((s) => s.chartStrategyId);
  const active = useStudioUi((s) => s.active);
  const ui = useStudioUi.getState();
  const [q, setQ] = useState('');
  const match = (name: string) => !q.trim() || name.toLowerCase().includes(q.trim().toLowerCase());

  const openSaved = (doc: Doc) => ui.open(doc);
  const ind = indicators.filter((i) => match(i.name));
  const str = strategies.filter((s) => match(s.name));
  const exI = SCRIPT_TEMPLATES.map((t, i) => [t, i] as const).filter(([t]) => match(t.name));
  const exS = STRATEGY_TEMPLATES.map((t, i) => [t, i] as const).filter(([t]) => match(t.name));

  return (
    <aside className="ide-nav" data-testid="studio-navigator" aria-label="Navigator">
      <header className="ide-pane-head">
        <span>Navigator</span>
        <button className="ide-icon" onClick={() => ui.set({ nav: false })} aria-label="Hide the Navigator">
          <X size={14} />
        </button>
      </header>
      <label className="ide-search">
        <Search size={14} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find in library" aria-label="Find in library" data-testid="nav-search" />
      </label>
      <div className="ide-tree" role="tree">
        <TreeFolder title="Indicators" count={indicators.length} onAdd={() => ui.open(newDoc('formula'))} addLabel="New indicator" open>
          {ind.map((i) => {
            const doc: Doc = { kind: 'indicator', draft: i };
            return (
              <TreeItem key={i.id} doc={doc} active={active === keyOf(doc)} onOpen={() => openSaved(doc)} testId="indicator-item" tag={i.type === 'overlay' ? 'overlay' : 'pane'} />
            );
          })}
          {ind.length === 0 && <Empty q={q}>No indicators yet.</Empty>}
        </TreeFolder>
        <TreeFolder title="Strategies" count={strategies.length} onAdd={() => ui.open(newDoc('strategy'))} addLabel="New strategy" open>
          {str.map((s) => {
            const doc: Doc = { kind: 'strategy', draft: s };
            return <TreeItem key={s.id} doc={doc} active={active === keyOf(doc)} onOpen={() => openSaved(doc)} testId="strategy-item" tag={chartStrategyId === s.id ? 'on chart' : s.side === 'Long' ? 'long' : 'short'} />;
          })}
          {str.length === 0 && <Empty q={q}>No strategies yet.</Empty>}
        </TreeFolder>
        <TreeFolder title="Examples" force={!!q.trim()}>
          <TreeFolder title="Indicators" nested open>
            {exI.map(([t, i]) => (
              <button key={t.name} className="ide-leaf" role="treeitem" onClick={() => ui.open(exampleDoc('script', i))} data-testid={`example-${t.name}`} title={`Open “${t.name}” as a new script`}>
                <FileCode2 size={15} className="doc-ic js" aria-hidden />
                <span className="grow">{t.name}</span>
              </button>
            ))}
          </TreeFolder>
          <TreeFolder title="Strategies" nested open>
            {exS.map(([t, i]) => (
              <button key={t.name} className="ide-leaf" role="treeitem" onClick={() => ui.open(exampleDoc('strategy', i))} data-testid={`example-${t.name}`} title={`Open “${t.name}” as a new strategy`}>
                <FlaskConical size={15} className="doc-ic strat" aria-hidden />
                <span className="grow">{t.name}</span>
              </button>
            ))}
          </TreeFolder>
        </TreeFolder>
      </div>
      <footer className="ide-nav-foot">
        <span className="live-dot" /> Shared with the terminal
      </footer>
    </aside>
  );
}

function Empty({ q, children }: { q: string; children: ReactNode }) {
  return <div className="ide-tree-empty">{q.trim() ? 'Nothing matches.' : children}</div>;
}

/** A folder in the tree. `open` is how it starts; `force` holds it open (while searching). */
function TreeFolder({ title, count, open: open0 = false, force, nested, onAdd, addLabel, children }: { title: string; count?: number; open?: boolean; force?: boolean; nested?: boolean; onAdd?: () => void; addLabel?: string; children: ReactNode }) {
  const [open, setOpen] = useState(open0);
  const shown = open || !!force;
  return (
    <div className={`ide-folder ${nested ? 'nested' : ''}`} role="group">
      <div className="ide-folder-head">
        <button onClick={() => setOpen(!shown)} aria-expanded={shown} data-testid={`folder-${title}`}>
          <ChevronRight size={13} className={`chev ${shown ? 'open' : ''}`} />
          {shown ? <FolderOpen size={15} className="folder-ic" /> : <Folder size={15} className="folder-ic" />}
          <span className="grow">{title}</span>
          {count != null && <span className="ide-count">{count}</span>}
        </button>
        {onAdd && (
          <button className="ide-icon" onClick={onAdd} aria-label={addLabel} title={addLabel}>
            <Plus size={14} />
          </button>
        )}
      </div>
      {shown && <div className="ide-folder-body">{children}</div>}
    </div>
  );
}

function TreeItem({ doc, active, onOpen, testId, tag }: { doc: Doc; active: boolean; onOpen: () => void; testId: string; tag: string }) {
  const [confirm, setConfirm] = useState(false);
  const ui = useStudioUi.getState();
  const remove = () => {
    const lib = useStudioStore.getState();
    const id = doc.draft.id!;
    if (doc.kind === 'indicator') lib.deleteIndicator(id);
    else {
      if (lib.chartStrategyId === id) lib.setChartStrategy(null);
      lib.deleteStrategy(id);
    }
    ui.forget(doc.kind, id);
    ui.log(`Deleted “${doc.draft.name}”`);
  };
  return (
    <div className={`ide-leaf-row ${active ? 'on' : ''}`} role="treeitem" aria-selected={active}>
      <button className="ide-leaf" onClick={onOpen} data-testid={testId}>
        <DocIcon doc={doc} />
        <span className="grow">{doc.draft.name}</span>
        <span className={`ide-tag ${tag === 'on chart' ? 'live' : ''}`}>{tag}</span>
      </button>
      {confirm ? (
        <span className="ide-leaf-confirm">
          <button onClick={remove} data-testid="confirm-delete">
            Delete
          </button>
          <button onClick={() => setConfirm(false)}>Keep</button>
        </span>
      ) : (
        <span className="ide-leaf-acts">
          <button
            className="ide-icon"
            onClick={() => {
              ui.open({ kind: doc.kind, draft: { ...doc.draft, id: undefined, name: `${doc.draft.name} (copy)` } } as Doc);
              ui.log(`Opened a copy of “${doc.draft.name}”`);
            }}
            aria-label={`Copy ${doc.draft.name}`}
            title="Open a copy"
          >
            <Copy size={13} />
          </button>
          <button className="ide-icon" onClick={() => setConfirm(true)} aria-label={`Delete ${doc.draft.name}`} title="Delete">
            <Trash2 size={13} />
          </button>
        </span>
      )}
    </div>
  );
}
