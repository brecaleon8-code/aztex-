import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { CornerDownLeft, Search, SquareTerminal } from 'lucide-react';
import { ASSET_UNIVERSE } from '@/lib/mock/assets';
import { parseCli } from '@/lib/trading/cli';
import { fuzzyFilter } from '@/lib/fuzzy';
import { toast } from '@/stores/useToastStore';
import { execCli } from '@/modules/terminal/cliExec';
import { MOD_KEY, useSearchItems, type SearchGroup } from './searchCommands';

interface Result {
  id: string;
  group: SearchGroup;
  label: ReactNode;
  hint?: ReactNode;
  run: () => void;
}

const SYMBOLS = ASSET_UNIVERSE.map((a) => a.symbol);
export const SEARCH_FOCUS_EVENT = 'aztex:focus-search';
/** Per group, so one kind of result never crowds out the rest. */
const GROUP_CAP: Partial<Record<SearchGroup, number>> = { Symbols: 6, Windows: 6, Chart: 6, Actions: 6, Workspaces: 6 };

/**
 * The one search field: a symbol (loads it into the linked windows), a window, page or tab by name,
 * a chart setting or an action, or a command-line instruction ("buy 0.1 btc"), with results
 * underneath. "/" and Ctrl K (⌘K) jump into it from anywhere; before you type it suggests pages,
 * your tabs and common actions.
 */
export function UniversalSearch() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const items = useSearchItems(pathname);

  useEffect(() => {
    const focus = () => {
      input.current?.focus();
      input.current?.select();
      setOpen(true);
    };
    // Ctrl K / ⌘K: in and out of the field.
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'k') return;
      e.preventDefault();
      if (document.activeElement === input.current) {
        setOpen(false);
        input.current?.blur();
      } else focus();
    };
    window.addEventListener(SEARCH_FOCUS_EVENT, focus);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener(SEARCH_FOCUS_EVENT, focus);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const results = useMemo<Result[]>(() => {
    const text = q.trim();
    if (!text) return items.filter((i) => i.suggest);
    const out: Result[] = [];
    const parsed = parseCli(text, SYMBOLS);
    if (parsed.ok && parsed.cmd.kind !== 'jump')
      out.push({
        id: 'cmd',
        group: 'Command',
        label: (
          <>
            Run <span className="mono">{text}</span>
          </>
        ),
        hint: <CornerDownLeft size={12} />,
        run: () => {
          const r = execCli(text);
          toast({ kind: r.ok ? 'success' : 'error', title: r.ok ? 'Command run' : 'Command failed', detail: r.text });
        },
      });
    // Best match first; its group leads, then the other groups in the order their best match ranks.
    const ranked = fuzzyFilter(
      items.filter((i) => !i.when || i.when(text)),
      text,
      (i) => i.text,
      80,
    );
    const groups: SearchGroup[] = [];
    for (const r of ranked) if (!groups.includes(r.group)) groups.push(r.group);
    for (const g of groups) out.push(...ranked.filter((r) => r.group === g).slice(0, GROUP_CAP[g] ?? 5));
    if (out.length === 0)
      out.push({
        id: 'cmd-any',
        group: 'Command',
        label: (
          <>
            <SquareTerminal size={13} /> Run as command: <span className="mono">{text}</span>
          </>
        ),
        run: () => {
          const r = execCli(text);
          toast({ kind: r.ok ? 'success' : 'error', title: r.ok ? 'Command run' : 'Not a command', detail: r.text });
        },
      });
    return out;
  }, [q, items]);

  useEffect(() => {
    setHi(0);
  }, [q]);
  useEffect(() => {
    list.current?.querySelector(`[data-idx="${hi}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [hi]);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  const pick = (r: Result | undefined) => {
    if (!r) return;
    r.run();
    setQ('');
    setOpen(false);
    input.current?.blur();
  };

  let lastGroup = '';
  return (
    <div className="usearch" ref={box} data-testid="universal-search">
      <Search size={13} className="faint" />
      <input
        ref={input}
        value={q}
        placeholder="Search symbols, windows, pages or type a command"
        aria-label="Search symbols, windows and commands"
        title={`Search (/ or ${MOD_KEY})`}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls="usearch-list"
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setHi((h) => Math.min(results.length - 1, h + 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setHi((h) => Math.max(0, h - 1));
          } else if (e.key === 'Enter') pick(results[hi]);
          else if (e.key === 'Escape') {
            e.preventDefault();
            setQ('');
            setOpen(false);
            input.current?.blur();
          }
        }}
      />
      <kbd className="usearch-key" title={`Also ${MOD_KEY}`}>
        /
      </kbd>
      {open && results.length > 0 && (
        <div className="menu usearch-list" id="usearch-list" role="listbox" data-testid="search-results" data-empty-query={!q.trim() || undefined}>
          <div className="usearch-scroll" ref={list}>
            {results.map((r, i) => {
              const head = r.group !== lastGroup ? <div className="menu-group">{r.group}</div> : null;
              lastGroup = r.group;
              return (
                <div key={r.id}>
                  {head}
                  <button role="option" data-idx={i} aria-selected={i === hi} className={`menu-item ${i === hi ? 'hl' : ''}`} onPointerEnter={() => setHi(i)} onClick={() => pick(r)} data-testid={`search-${r.id}`}>
                    <span className="grow usearch-label">{r.label}</span>
                    {r.hint && <span className="faint usearch-hint">{r.hint}</span>}
                  </button>
                </div>
              );
            })}
          </div>
          <div className="usearch-foot">
            <span>
              <kbd>↑</kbd> <kbd>↓</kbd> move
            </span>
            <span>
              <kbd>↵</kbd> open
            </span>
            <span>
              <kbd>esc</kbd> close
            </span>
            <span className="grow" />
            <span>
              <kbd>/</kbd> or <kbd>{MOD_KEY}</kbd> to search
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
