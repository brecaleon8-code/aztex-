import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, RotateCcw, Trash2, SquareCode, X } from 'lucide-react';
import { useUiStore } from '@/stores/useUiStore';
import { useThemeStore, DEFAULT_CHART_STYLE, DEFAULT_COLORS, THEME_LINE, type Theme } from '@/stores/useThemeStore';
import { useMarketStore } from '@/stores/useMarketStore';
import { useChartStore } from '@/stores/useChartStore';
import { Segmented } from '@/components/ui/Segmented';
import { openStudio } from '@/app/studioLauncher';
import { RenkoBoxControl } from './RenkoBoxControl';
import type { AppearanceColors, ChartMode } from '@/types';
import type { ProviderId } from '@/lib/data';

type Label = [label: string, hint: string];
/**
 * What the style section offers for each chart type: what the up / down colours are called on that
 * chart (they also colour volume bars), plus the line, fill and box settings where they apply.
 */
const STYLE: Record<ChartMode, { title: string; up: Label; down: Label; line?: boolean; fill?: boolean; box?: boolean }> = {
  candles: { title: 'Candles', up: ['Up candle', 'Body and wick when price closed higher; volume too'], down: ['Down candle', 'Body and wick when price closed lower; volume too'] },
  heikin: { title: 'Heikin-Ashi candles', up: ['Rising candle', 'Smoothed candles in an up move; volume too'], down: ['Falling candle', 'Smoothed candles in a down move; volume too'] },
  bars: { title: 'OHLC bars', up: ['Up bar', 'Bars that closed higher; volume too'], down: ['Down bar', 'Bars that closed lower; volume too'] },
  line: { title: 'Line', up: ['Rising volume', 'Volume bars when price closed higher'], down: ['Falling volume', 'Volume bars when price closed lower'], line: true },
  area: { title: 'Area', up: ['Rising volume', 'Volume bars when price closed higher'], down: ['Falling volume', 'Volume bars when price closed lower'], line: true, fill: true },
  renko: { title: 'Renko bricks', up: ['Up brick', 'A brick for each box-size move up'], down: ['Down brick', 'A brick for each box-size move down'], box: true },
  footprint: { title: 'Footprint', up: ['Buyers ahead', 'Cells and candles where buying led'], down: ['Sellers ahead', 'Cells and candles where selling led'] },
};
const WIDTHS = ['1', '1.5', '2', '3'];
const FILLS: { value: string; label: string; opacity: number }[] = [
  { value: 'none', label: 'None', opacity: 0 },
  { value: 'light', label: 'Light', opacity: 0.08 },
  { value: 'medium', label: 'Medium', opacity: 0.14 },
  { value: 'strong', label: 'Strong', opacity: 0.28 },
];
/** The named strength nearest a stored opacity. */
const fillName = (o: number) => FILLS.reduce((best, f) => (Math.abs(f.opacity - o) < Math.abs(best.opacity - o) ? f : best)).value;

/** One-click candle palettes; P/L follows the candle pair so the chart reads as one system. */
export const COLOR_PRESETS: { id: string; label: string; colors: AppearanceColors }[] = [
  { id: 'aztex', label: 'Aztex', colors: DEFAULT_COLORS },
  { id: 'classic', label: 'Classic', colors: { bull: '#26A69A', bear: '#EF5350', profit: '#26A69A', loss: '#EF5350' } },
  { id: 'cb', label: 'Colour-blind', colors: { bull: '#3B82F6', bear: '#F59E0B', profit: '#3B82F6', loss: '#F59E0B' } },
  { id: 'mono', label: 'Mono', colors: { bull: '#D4D6DA', bear: '#6B7079', profit: '#D4D6DA', loss: '#8A8F97' } },
];

const MODES: { value: ChartMode; label: string }[] = [
  { value: 'candles', label: 'Candles' },
  { value: 'heikin', label: 'Heikin-Ashi' },
  { value: 'bars', label: 'OHLC bars' },
  { value: 'line', label: 'Line' },
  { value: 'area', label: 'Area' },
  { value: 'renko', label: 'Renko' },
  { value: 'footprint', label: 'Footprint' },
];

const same = (a: AppearanceColors, b: AppearanceColors) => (Object.keys(a) as (keyof AppearanceColors)[]).every((k) => a[k].toLowerCase() === b[k].toLowerCase());
const eqHex = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** One colour: swatch (opens the picker), name, and its hex (or "Theme" while it follows the theme). */
function ColorRow({ label, hint, value, shown, onChange, testId }: { label: string; hint: string; value: string; shown?: string; onChange: (hex: string) => void; testId: string }) {
  return (
    <label className="cm-color" title={hint}>
      <span className="cm-swatch">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} data-testid={testId} />
      </span>
      <span className="grow">{label}</span>
      <span className="mono faint cm-hex">{shown ?? value.toUpperCase()}</span>
    </label>
  );
}

/**
 * Chart settings, MT5 "Properties" style: right-click any chart, use the chart's gear, or press F8.
 * Candle/P&L colours, chart type, overlays, theme and the market-data feed — all applied live.
 */
export function ChartSettingsMenu() {
  const at = useUiStore((s) => s.chartMenu);
  const close = useUiStore((s) => s.closeChartMenu);
  const { drawings, clearDrawings } = useChartStore();
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // Keep the whole menu on screen: flip left/up from the click point when it would overflow.
  useLayoutEffect(() => {
    if (!at || !ref.current) {
      setPos(null);
      return;
    }
    const r = ref.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = at.x + r.width + 8 > vw ? Math.max(8, at.x - r.width) : at.x;
    const top = Math.max(8, Math.min(at.y, vh - r.height - 8));
    setPos({ left, top });
  }, [at]);

  useEffect(() => {
    if (!at) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
    };
  }, [at, close]);

  if (!at) return null;
  return createPortal(
    <div
      ref={ref}
      className="chart-menu"
      role="dialog"
      aria-label="Chart settings"
      style={pos ? { left: pos.left, top: pos.top } : { left: at.x, top: at.y, visibility: 'hidden' }}
      onContextMenu={(e) => e.preventDefault()}
      data-testid="chart-settings-menu"
    >
      <div className="cm-head">
        <span className="cm-title">Chart settings</span>
        <kbd className="cm-kbd">F8</kbd>
        <span className="spacer" />
        <button className="btn sm icon ghost" onClick={close} aria-label="Close chart settings">
          <X size={13} />
        </button>
      </div>

      <ChartSettingsSections />

      <div className="cm-section cm-actions">
        <button className="menu-item" onClick={clearDrawings} disabled={drawings.length === 0}>
          <Trash2 size={13} /> <span className="grow">Clear drawings</span>
          <span className="mono faint">{drawings.length || ''}</span>
        </button>
        <button
          className="menu-item"
          onClick={() => {
            close();
            openStudio();
          }}
        >
          <SquareCode size={13} /> <span className="grow">Open Aztex Studio</span>
          <kbd className="cm-kbd">F4</kbd>
        </button>
      </div>
    </div>,
    document.body,
  );
}

/** The settings themselves — shared by the desktop popover and the phone's bottom sheet. */
export function ChartSettingsSections() {
  const { colors, setColor, setColors, theme, setTheme, chartStyle, setChartStyle } = useThemeStore();
  const providerId = useMarketStore((s) => s.providerId);
  const { mode, setMode, profile, toggleProfile, bookProfile, toggleBookProfile } = useChartStore();
  const spec = STYLE[mode] ?? STYLE.candles;
  // Reset puts back what this section shows: the up / down pair, and the line look on line charts.
  const pairIsDefault = eqHex(colors.bull, DEFAULT_COLORS.bull) && eqHex(colors.bear, DEFAULT_COLORS.bear);
  const lineIsDefault = chartStyle.line == null && chartStyle.lineWidth === DEFAULT_CHART_STYLE.lineWidth && chartStyle.areaFill === DEFAULT_CHART_STYLE.areaFill;
  const styleIsDefault = pairIsDefault && (!spec.line || lineIsDefault);
  const resetStyle = () => {
    setColors({ ...colors, bull: DEFAULT_COLORS.bull, bear: DEFAULT_COLORS.bear });
    if (spec.line) setChartStyle(DEFAULT_CHART_STYLE);
  };
  return (
    <>
      <div className="cm-section">
        <label className="cm-row">
          <span className="cm-label">Chart type</span>
          <select className="input cm-select" value={mode} onChange={(e) => setMode(e.target.value as ChartMode)} aria-label="Chart type" data-testid="ctx-chart-type">
            {MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="cm-section" data-testid="chart-style" data-mode={mode}>
        <div className="cm-group">
          {spec.title}
          <button className="cm-link" onClick={resetStyle} disabled={styleIsDefault} data-testid="reset-colors" title={`Back to the standard ${spec.title.toLowerCase()} look`}>
            <RotateCcw size={11} /> Reset
          </button>
        </div>
        {spec.line && (
          <>
            <ColorRow
              label="Line"
              hint={chartStyle.line ? 'Line colour' : 'Line colour: follows the theme until you pick one'}
              value={chartStyle.line ?? THEME_LINE[theme]}
              shown={chartStyle.line ? undefined : 'Theme'}
              onChange={(hex) => setChartStyle({ line: hex })}
              testId="color-line"
            />
            <div className="cm-row">
              <span className="cm-label">Line width</span>
              <Segmented<string> value={String(chartStyle.lineWidth)} onChange={(w) => setChartStyle({ lineWidth: Number(w) })} ariaLabel="Line width" options={WIDTHS.map((w) => ({ value: w, label: w }))} />
            </div>
          </>
        )}
        {spec.fill && (
          <div className="cm-row">
            <span className="cm-label">Fill</span>
            <Segmented<string>
              value={fillName(chartStyle.areaFill)}
              onChange={(f) => setChartStyle({ areaFill: FILLS.find((x) => x.value === f)!.opacity })}
              ariaLabel="Area fill"
              options={FILLS.map(({ value, label }) => ({ value, label }))}
            />
          </div>
        )}
        {spec.box && (
          <div className="cm-row">
            <span className="cm-label">Box size</span>
            <RenkoBoxControl label={false} testId="settings-renko-box" />
          </div>
        )}
        <ColorRow label={spec.up[0]} hint={spec.up[1]} value={colors.bull} onChange={(hex) => setColor('bull', hex)} testId="color-bull" />
        <ColorRow label={spec.down[0]} hint={spec.down[1]} value={colors.bear} onChange={(hex) => setColor('bear', hex)} testId="color-bear" />
        <div className="cm-presets" role="group" aria-label="Colour presets">
          {COLOR_PRESETS.map((pr) => {
            const on = same(colors, pr.colors);
            return (
              <button
                key={pr.id}
                className={`cm-preset ${on ? 'on' : ''}`}
                aria-pressed={on}
                onClick={() => useThemeStore.getState().setColors(pr.colors)}
                title={`${pr.label} palette`}
                data-testid={`preset-${pr.id}`}
              >
                <span className="cm-pair">
                  <i style={{ background: pr.colors.bull }} />
                  <i style={{ background: pr.colors.bear }} />
                </span>
                {pr.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="cm-section">
        <div className="cm-group">
          Trades & P/L
          <button
            className="cm-link"
            onClick={() => setColors({ ...colors, profit: DEFAULT_COLORS.profit, loss: DEFAULT_COLORS.loss })}
            disabled={eqHex(colors.profit, DEFAULT_COLORS.profit) && eqHex(colors.loss, DEFAULT_COLORS.loss)}
            data-testid="reset-pl-colors"
          >
            <RotateCcw size={11} /> Reset
          </button>
        </div>
        <ColorRow label="Take-profit & gains" hint="TP lines, positive P/L, buy imbalances" value={colors.profit} onChange={(hex) => setColor('profit', hex)} testId="color-profit" />
        <ColorRow label="Stop-loss & losses" hint="SL lines, negative P/L, sell imbalances" value={colors.loss} onChange={(hex) => setColor('loss', hex)} testId="color-loss" />
      </div>

      <div className="cm-section">
        <div className="cm-group">Display</div>
        <button className="cm-check" role="menuitemcheckbox" aria-checked={profile} onClick={toggleProfile}>
          <span className={`check ${profile ? 'on' : ''}`}>{profile && <Check size={11} />}</span> Volume profile
        </button>
        <button className="cm-check" role="menuitemcheckbox" aria-checked={bookProfile} onClick={toggleBookProfile}>
          <span className={`check ${bookProfile ? 'on' : ''}`}>{bookProfile && <Check size={11} />}</span> Order-book profile
        </button>
        <div className="cm-row">
          <span className="cm-label">Theme</span>
          <Segmented<Theme>
            value={theme}
            onChange={setTheme}
            ariaLabel="Theme"
            options={[
              { value: 'dark', label: 'Dark' },
              { value: 'light', label: 'Light' },
            ]}
          />
        </div>
        <div className="cm-row">
          <span className="cm-label">Data feed</span>
          <Segmented<ProviderId>
            value={providerId}
            onChange={(id) => useMarketStore.getState().setProvider(id)}
            ariaLabel="Market data source"
            options={[
              { value: 'mock', label: 'Simulated' },
              { value: 'live', label: 'Binance live' },
            ]}
          />
        </div>
      </div>
    </>
  );
}
