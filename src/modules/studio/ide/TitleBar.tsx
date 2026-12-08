import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, ChevronDown, Download, ExternalLink, FilePlus2, FlaskConical, FunctionSquare, LineChart, Moon, Play, Save, Sun, Eye, EyeOff, CheckCircle2 } from 'lucide-react';
import { Wordmark } from '@/app/Logo';
import { focusTerminal } from '@/app/studioLauncher';
import { useThemeStore } from '@/stores/useThemeStore';
import { useMarketStore } from '@/stores/useMarketStore';
import { useStudioUi, type ToolboxTab } from '@/stores/useStudioUi';
import { toast } from '@/stores/useToastStore';
import { ASSET_UNIVERSE } from '@/lib/mock/assets';
import type { Timeframe } from '@/types';
import { useInstallPrompt } from '@/studio/useInstallPrompt';
import { useDoc } from './ActiveDoc';
import { FUNCTION_LIST } from './reference';
import { newDoc, type NewKind } from './newDoc';

const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '1h', '4h', '1d'];

export interface MenuItem {
  label: string;
  hint?: string;
  run?: () => void;
  checked?: boolean;
  disabled?: boolean;
  testId?: string;
}
type MenuEntry = MenuItem | 'sep';

/** A drop-down list under a button: closes on a pick, outside click or Escape. */
export function Dropdown({ button, items, className, testId, align = 'left' }: { button: (open: boolean) => ReactNode; items: MenuEntry[]; className?: string; testId?: string; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', away);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', away);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div className={`ide-dd ${className ?? ''}`} ref={box}>
      <button className={`ide-dd-btn ${open ? 'on' : ''}`} onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} data-testid={testId}>
        {button(open)}
      </button>
      {open && (
        <div className={`ide-menu ${align}`} role="menu">
          {items.map((it, i) =>
            it === 'sep' ? (
              <div key={i} className="ide-menu-sep" role="separator" />
            ) : (
              <button
                key={i}
                role="menuitem"
                disabled={it.disabled}
                onClick={() => {
                  setOpen(false);
                  it.run?.();
                }}
                data-testid={it.testId}
              >
                <span className="ide-menu-check">{it.checked && <Check size={13} />}</span>
                <span className="grow">{it.label}</span>
                {it.hint && <kbd>{it.hint}</kbd>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Studio's top bar, MetaEditor's menu and toolbar in one calm row: the brand, File / Edit / View /
 * Run / Help, the everyday actions (New, Save, Run, Test, insert a function, send to the chart), the
 * market the previews and tests run on, and the way back to the terminal.
 */
export function TitleBar() {
  const d = useDoc();
  const ui = useStudioUi();
  const { theme, toggleTheme } = useThemeStore();
  const symbol = useMarketStore((s) => s.selected);
  const tf = useMarketStore((s) => s.timeframe);
  const { canPrompt, installed, install } = useInstallPrompt();
  const wantsInstall = typeof location !== 'undefined' && new URLSearchParams(location.search).has('install');
  const create = (k: NewKind) => ui.open(newDoc(k));
  const isInd = !!d.ind;
  const lang = d.ind ? (d.ind.lang === 'script' ? 'script' : 'formula') : 'formula';

  const onInstall = async () => {
    const r = await install();
    if (r === 'unavailable')
      toast({ kind: 'info', title: 'Install from your browser', detail: 'In Chrome or Edge use the Install icon in the address bar (or menu › Install Aztex Studio). Safari: File › Add to Dock.' });
  };
  const view = (tab: ToolboxTab): MenuItem => ({ label: tab[0].toUpperCase() + tab.slice(1), run: () => ui.show(tab), checked: ui.toolbox && ui.toolboxTab === tab });

  const menus: [string, MenuEntry[]][] = [
    [
      'File',
      [
        { label: 'New formula indicator', run: () => create('formula'), testId: 'menu-new-formula' },
        { label: 'New JavaScript indicator', run: () => create('script') },
        { label: 'New strategy', run: () => create('strategy') },
        'sep',
        { label: 'Save', hint: 'Ctrl+S', run: d.save, disabled: !d.doc || !d.valid },
        { label: 'Save as a copy', run: d.duplicate, disabled: !d.doc },
        { label: 'Close tab', run: () => ui.close(d.key) },
        'sep',
        { label: 'Delete from library', run: d.remove, disabled: !d.doc?.draft.id, testId: 'menu-delete' },
        'sep',
        { label: installed ? 'Installed as an app' : 'Install Studio as an app', run: onInstall, disabled: installed },
        { label: 'Back to the terminal', hint: 'F4', run: () => focusTerminal() },
      ],
    ],
    [
      'Edit',
      [
        { label: 'Insert function…', run: () => ui.show('reference') },
        'sep',
        { label: 'Find in library', run: () => document.querySelector<HTMLInputElement>('[data-testid="nav-search"]')?.focus() },
      ],
    ],
    [
      'View',
      [
        { label: 'Navigator', checked: ui.nav, run: () => ui.set({ nav: !ui.nav }), testId: 'menu-view-nav' },
        { label: 'Properties', checked: ui.inspector, run: () => ui.set({ inspector: !ui.inspector }) },
        { label: 'Toolbox', checked: ui.toolbox, run: () => ui.set({ toolbox: !ui.toolbox }) },
        'sep',
        view('problems'),
        view('output'),
        view('tester'),
        view('reference'),
        view('journal'),
        'sep',
        { label: 'Welcome', run: ui.openWelcome },
        { label: theme === 'dark' ? 'Light theme' : 'Dark theme', run: toggleTheme },
      ],
    ],
    [
      'Run',
      [
        { label: 'Run', hint: 'F7', run: d.run, disabled: !d.doc },
        { label: 'Test strategy', hint: 'Ctrl+F5', run: d.test, disabled: !d.strat },
        'sep',
        { label: 'Add to chart', run: d.addToChart, disabled: !isInd || !d.valid },
        { label: d.onChart ? 'Hide signals from chart' : 'Show signals on chart', run: d.toggleOnChart, disabled: !d.strat || !d.valid },
      ],
    ],
    [
      'Help',
      [
        { label: 'Formula reference', run: () => ui.show('reference') },
        { label: 'Script reference', run: () => ui.show('reference') },
        { label: 'Keyboard shortcuts', run: ui.openWelcome },
      ],
    ],
  ];

  return (
    <header className="ide-bar no-select">
      <div className="ide-brand">
        <Wordmark height={14} />
        <span className="ide-product">Studio</span>
      </div>
      <nav className="ide-menus" aria-label="Menu">
        {menus.map(([name, items]) => (
          <Dropdown key={name} button={() => name} items={items} className="is-menu" testId={`menu-${name.toLowerCase()}`} />
        ))}
      </nav>
      <span className="ide-sep" />
      <div className="ide-tools" role="toolbar" aria-label="Studio actions">
        <Dropdown
          button={() => (
            <>
              <FilePlus2 size={15} /> <span className="lbl">New</span> <ChevronDown size={12} />
            </>
          )}
          className="is-tool"
          testId="new-menu"
          items={[
            { label: 'Formula indicator', hint: 'one line of maths', run: () => create('formula'), testId: 'new-indicator' },
            { label: 'JavaScript indicator', hint: 'inputs, several plots', run: () => create('script'), testId: 'new-script' },
            { label: 'Strategy', hint: 'entry and exit rules', run: () => create('strategy'), testId: 'new-strategy' },
          ]}
        />
        <button className="ide-tool" onClick={d.save} disabled={!d.doc || !d.valid || !d.dirty} title={d.doc && !d.valid ? 'Fix the problems below to save' : 'Save (Ctrl+S)'} data-testid="studio-save">
          <Save size={15} /> <span className="lbl">Save</span>
        </button>
        <button className="ide-tool run" onClick={d.run} disabled={!d.doc} title="Run (F7)" data-testid="studio-run">
          <Play size={15} /> <span className="lbl">Run</span>
        </button>
        <button className="ide-tool" onClick={d.test} disabled={!d.strat} title="Test the strategy on history (Ctrl+F5)" data-testid="studio-test">
          <FlaskConical size={15} /> <span className="lbl">Test</span>
        </button>
        <Dropdown
          button={() => (
            <>
              <FunctionSquare size={15} /> <ChevronDown size={12} />
            </>
          )}
          className="is-tool is-fx"
          testId="insert-fn"
          items={FUNCTION_LIST.filter((f) => (d.doc ? f.lang === (d.strat ? 'formula' : lang) : false)).map((f) => ({ label: f.sig, run: () => d.insert(f.insert) }))}
        />
        <span className="ide-sep" />
        {d.strat ? (
          <button className={`ide-tool ${d.onChart ? 'on' : ''}`} onClick={d.toggleOnChart} disabled={!d.valid} data-testid="strat-chart">
            {d.onChart ? <EyeOff size={15} /> : <Eye size={15} />} <span className="lbl">{d.onChart ? 'Hide from chart' : 'Show on chart'}</span>
          </button>
        ) : (
          <button className="ide-tool" onClick={d.addToChart} disabled={!isInd || !d.valid} data-testid="ind-add-chart">
            <LineChart size={15} /> <span className="lbl">Add to chart</span>
          </button>
        )}
      </div>
      <span className="spacer" />
      <div className="ide-data" title="The market every preview and backtest runs on">
        <select value={symbol} onChange={(e) => useMarketStore.getState().select(e.target.value)} aria-label="Data symbol" data-testid="data-symbol">
          {ASSET_UNIVERSE.map((a) => (
            <option key={a.symbol}>{a.symbol}</option>
          ))}
        </select>
        <select value={tf} onChange={(e) => useMarketStore.getState().setTimeframe(e.target.value as Timeframe)} aria-label="Data timeframe" data-testid="data-timeframe">
          {TIMEFRAMES.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>
      {installed ? (
        <span className="ide-installed" data-testid="studio-installed">
          <CheckCircle2 size={13} /> Installed
        </span>
      ) : (
        <button className={`ide-tool ${wantsInstall || canPrompt ? 'primary' : ''}`} onClick={onInstall} data-testid="studio-install" title="Install Aztex Studio as a desktop app">
          <Download size={15} /> <span className="lbl">Install</span>
        </button>
      )}
      <button className="ide-tool" onClick={() => focusTerminal()} data-testid="studio-to-terminal" title="Back to the trading terminal (F4)">
        <ExternalLink size={15} /> <span className="lbl">Terminal</span>
      </button>
      <button className="ide-tool icon" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
        {theme === 'dark' ? <Moon size={15} /> : <Sun size={15} />}
      </button>
    </header>
  );
}
