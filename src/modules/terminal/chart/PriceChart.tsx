import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus, ChevronsRight, Settings2 } from 'lucide-react';
import type { Candle, ChartMode, DataPoint, Drawing, IndicatorInstance, Timeframe } from '@/types';
import { useMarketStore } from '@/stores/useMarketStore';
import { useChartStore } from '@/stores/useChartStore';
import { useThemeStore } from '@/stores/useThemeStore';
import { useLayoutStore } from '@/stores/useLayoutStore';
import { heikinAshi } from '@/lib/chart/heikinAshi';
import { clampViewport, defaultBarsFor, onSeriesGrow, pan, pinchZoom, zoom, ZOOM_IN, ZOOM_OUT, type Viewport } from '@/lib/chart/viewport';
import { fibLevels, flagPath, linePath, makeXScale, makeYScale, niceTicks, type XScale, type YScale } from '@/lib/chart/scale';
import { computeIndicator, indicatorLabel, type ComputedIndicator } from '@/lib/indicators/compute';
import { extent } from '@/lib/indicators/series';
import { fmtCompact, fmtDate, fmtPct, fmtPrice, fmtStep, fmtTime, priceDecimals, textOn, clamp } from '@/lib/format';
import { useChartLevels } from './useChartLevels';
import { usePositionStore } from '@/stores/usePositionStore';
import { TIMEFRAME_MS } from '@/lib/mock/candles';
import { useStudioStore } from '@/stores/useStudioStore';
import { useScriptRuns } from '@/lib/script/useScriptRuns';
import { useFeeStore } from '@/stores/useFeeStore';
import { FEE_TIERS } from '@/lib/account/fees';
import { backtest, type BtTrade } from '@/lib/strategy/backtest';
import { volumeProfile, type VolumeProfile } from '@/lib/orderflow/orderflow';
import { atrBox, renko } from '@/lib/chart/renko';
import { rowSizeFor } from '@/lib/orderflow/footprint';
import { useFootprintStore } from '@/stores/useFootprintStore';
import { usePriceAlertStore } from '@/stores/usePriceAlertStore';
import { hitDrawing, measure, shiftDrawing, snapToOhlc } from '@/lib/chart/drawings';
import { chartCursor, CHART_RESET_EVENT, CHART_ZOOM_EVENT, type ChartZoomDetail } from './chartCursor';
import { useUiStore } from '@/stores/useUiStore';
import { barFootprint, BookProfileLayer, FootprintLayer, FootprintStats, type BarFootprint } from './FootprintLayer';

const AXIS_W = 78;
const TIME_H = 22;
const OSC_H = 90;
/** Fixed readout row height in fill mode, and the footprint Total/Delta strip. */
const READOUT_H = 26;
const FP_STATS_H = 38;
const DEFAULT_VISIBLE = 90;
/** Touch: hold this long (without moving more than TAP_SLOP px) for the crosshair. */
const LONG_PRESS_MS = 380;
const TAP_SLOP = 8;
const VISIBLE_BY_MODE: Partial<Record<string, number>> = { footprint: 12, renko: 60 };
/** Footprint cells get unreadable (and expensive) beyond this many bars; fall back to candles. */
const FOOTPRINT_MAX_BARS = 90;
const TAG_H = 18;

/** A chart that isn't the focused one (multi-chart layouts): its own symbol, timeframe and candles. */
export interface PaneSource {
  symbol: string;
  tf: Timeframe;
  candles: Candle[];
  candlesKey: string;
  error: string | null;
  /** The pane's own look (a docked chart window's mode and indicators); the chart store's otherwise. */
  view?: { mode: ChartMode; indicators: IndicatorInstance[]; profile: boolean; bookProfile: boolean; renkoBox: number | null };
}
const NO_DELTA: Record<number, number> = {};
const NO_DRAWINGS: Drawing[] = [];
const typingIn = (el: EventTarget | null) => {
  const t = el as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
};

/**
 * `fill`: size to the parent's height (fit-to-screen Terminal, multi-chart panes) instead of the
 * stored chart height. `pane`: draw that series instead of the selected one — candles, indicators,
 * strategy marks and that symbol's position levels; drawing tools, the book and the live tape stay
 * with the focused chart. `compact`: no OHLC readout row (the pane header shows the price).
 */
export function PriceChart({ fill = false, pane, compact = false, readoutSlot, controlId }: { fill?: boolean; pane?: PaneSource; compact?: boolean; readoutSlot?: HTMLElement | null; controlId?: string }) {
  const mCandles = useMarketStore((s) => s.candles);
  const mKey = useMarketStore((s) => s.candlesKey);
  const mError = useMarketStore((s) => s.candlesError);
  const mTf = useMarketStore((s) => s.timeframe);
  const candles = pane ? pane.candles : mCandles;
  const key = pane ? pane.candlesKey : mKey;
  const error = pane ? pane.error : mError;
  const tf = pane ? pane.tf : mTf;
  const store = useChartStore();
  const look = pane?.view ?? store;
  const { mode, indicators: allIndicators, profile: showProfile, bookProfile: showBook, renkoBox } = look;
  const { addDrawing } = store;
  // Unfocused panes only pan and zoom; they show (read-only) the drawings parked for their symbol/timeframe.
  const tool = pane ? 'cursor' : store.tool;
  const storedDrawings = pane ? (store.drawingStash[`${pane.symbol}:${pane.tf}`] ?? NO_DRAWINGS) : store.drawings;
  // Hidden indicators stay in the legend but aren't computed or drawn.
  const indicators = useMemo(() => allIndicators.filter((i) => !i.hidden), [allIndicators]);
  const mBook = useMarketStore((s) => s.book);
  const book = pane ? null : mBook;
  const colors = useThemeStore((s) => s.colors);
  const style = useThemeStore((s) => s.chartStyle);
  // Line and area charts: the chosen line colour, or the theme's own (light on dark, dark on light).
  const lineColor = style.line ?? 'var(--series)';
  const storeHeight = useLayoutStore((s) => s.chartHeight);
  const selected = useMarketStore((s) => s.selected);
  const symbol = pane ? pane.symbol : selected;
  const levels = useChartLevels(symbol);
  // Select the stable array, filter in render (a filtering selector would return a new array each call).
  const allWorking = usePositionStore((s) => s.workingOrders);
  const working = allWorking.filter((o) => o.symbol === symbol);
  // Drives the candle-close countdown even when the feed is quiet.
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const uidBase = useId().replace(/:/g, '');

  // Size the SVG to the measured pixel box (1 SVG unit = 1px) — never a stretched viewBox.
  const wrapRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<SVGSVGElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const width = box.w;
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const next = { w: Math.floor(e.contentRect.width), h: Math.floor(e.contentRect.height) };
      setBox((b) => (b.w === next.w && b.h === next.h ? b : next));
    });
    ro.observe(el);
    const r = el.getBoundingClientRect();
    setBox({ w: Math.floor(r.width), h: Math.floor(r.height) });
    return () => ro.disconnect();
  }, []);

  // Renko replaces the time axis with bricks; everything indexed below works on `series`.
  const renkoRes = useMemo(() => (mode === 'renko' ? renko(candles, renkoBox ?? atrBox(candles)) : null), [mode, candles, renkoBox]);
  const series = renkoRes ? renkoRes.bricks : candles;
  const realLast = candles[candles.length - 1];
  const vkey = `${key}|${renkoRes ? `renko:${renkoRes.box}` : mode === 'footprint' ? 'fp' : 'time'}`;
  const defaultVisible = defaultBarsFor(VISIBLE_BY_MODE[mode] ?? DEFAULT_VISIBLE, width - AXIS_W);

  // Viewport over the full series.
  const n = series.length;
  const [vpState, setVp] = useState<Viewport>({ visibleCount: DEFAULT_VISIBLE, viewEnd: 0 });
  const vp = clampViewport(vpState, n);
  const vpRef = useRef(vp);
  vpRef.current = vp;
  const nRef = useRef(n);
  nRef.current = n;
  const seen = useRef({ key: '', n: 0 });
  useEffect(() => {
    if (vkey !== seen.current.key) {
      // Wait for the first measure: the default bar count depends on the plot width.
      if (n > 0 && width > 0) {
        setVp(clampViewport({ visibleCount: defaultVisible, viewEnd: n }, n));
        seen.current = { key: vkey, n };
      }
      return;
    }
    if (n !== seen.current.n) {
      // Capture prev now: the updater runs later, after seen.current has moved on.
      const prev = seen.current.n;
      setVp((v) => onSeriesGrow(v, prev, n));
      seen.current.n = n;
    }
  }, [vkey, n, defaultVisible, width]);

  const display = useMemo(() => (mode === 'heikin' ? heikinAshi(series) : series), [series, mode]);
  // Drawings are stored by time on time-based charts and placed by index here, so they stay on the
  // same candles when history reloads or new bars arrive. (Renko bricks aren't evenly timed.)
  const tfMsAll = TIMEFRAME_MS[tf];
  const t0 = !renkoRes && series.length ? series[0].time : null;
  const stamp = (p: DataPoint): DataPoint => (t0 == null ? p : { ...p, time: t0 + p.index * tfMsAll });
  const drawings = useMemo(() => {
    if (t0 == null) return storedDrawings;
    const place = (p: DataPoint): DataPoint => (p.time == null ? p : { ...p, index: (p.time - t0) / tfMsAll });
    return storedDrawings.map((d) => ({ ...d, p1: place(d.p1), p2: d.p2 && place(d.p2), points: d.points?.map(place) }));
  }, [storedDrawings, t0, tfMsAll]);
  // Indicators: computed once on full real-OHLC history, then windowed at render.
  const mDelta = useMarketStore((s) => s.deltaByTime);
  const deltaByTime = pane ? NO_DELTA : mDelta;
  const scriptRuns = useScriptRuns(indicators, series);
  const computed = useMemo(() => indicators.map((i) => computeIndicator(i, series, colors, deltaByTime, scriptRuns[i.id])), [indicators, series, colors, deltaByTime, scriptRuns]);
  const overlays = computed.filter((c) => c.instance.type === 'overlay');
  // Small multi-chart panes keep the price plot readable: indicator panes only when there's room.
  const oscillators = compact && fill && box.h > 0 && box.h < 230 ? [] : computed.filter((c) => c.instance.type === 'oscillator');

  // Fill mode: split the measured height between the price pane, indicator panes and the
  // footprint strip so the whole chart is always on screen. Indicator panes shrink on short screens.
  const fpWanted = mode === 'footprint' && vp.visibleCount <= FOOTPRINT_MAX_BARS;
  let oscH = OSC_H;
  let height = storeHeight;
  if (fill && box.h > 0) {
    const avail = box.h - (compact || readoutSlot ? 0 : READOUT_H) - (fpWanted ? FP_STATS_H : 0);
    if (oscillators.length) oscH = Math.max(52, Math.min(OSC_H, Math.floor((avail * 0.24) / Math.max(1, oscillators.length * 0.75))));
    height = Math.max(150, avail - oscillators.length * oscH);
  }

  const plotW = Math.max(10, width - AXIS_W);
  const plotH = height - TIME_H;
  const start = vp.viewEnd - vp.visibleCount;
  const end = vp.viewEnd;
  const xs = makeXScale(start, vp.visibleCount, plotW);

  const ys = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = Math.max(0, start); i < end; i++) {
      const c = display[i];
      if (!c) continue;
      if (c.low < lo) lo = c.low;
      if (c.high > hi) hi = c.high;
    }
    const ov = extent(
      overlays.filter((o) => o.instance.kind !== 'custom' && o.instance.kind !== 'script' && o.instance.kind !== 'vwap').flatMap((o) => o.lines.map((l) => l.values)),
      start,
      end,
    );
    if (ov) {
      lo = Math.min(lo, ov[0]);
      hi = Math.max(hi, ov[1]);
    }
    // At the live edge keep the real price (and, for Renko, the next-brick thresholds) in view.
    if (end >= display.length && realLast) {
      const extra = renkoRes?.nextUp != null && renkoRes.nextDown != null ? [realLast.close, renkoRes.nextUp, renkoRes.nextDown] : [realLast.close];
      for (const p of extra) {
        lo = Math.min(lo, p);
        hi = Math.max(hi, p);
      }
    }
    return makeYScale(lo, hi, 10, plotH - 6);
  }, [display, overlays, start, end, plotH, realLast, renkoRes]);

  const profile = useMemo(
    () => (showProfile ? volumeProfile(series, start, end, Math.max(16, Math.min(64, Math.round(plotH / 9)))) : null),
    [showProfile, series, start, end, plotH],
  );

  // Strategy signals from Studio, computed on the full history like indicators.
  const chartStrategy = useStudioStore((s) => s.strategies.find((x) => x.id === s.chartStrategyId) ?? null);
  const tier = useFeeStore((s) => s.tier);
  const strategyTrades = useMemo(() => {
    if (!chartStrategy || series.length < 2) return null;
    const r = backtest(chartStrategy, series, FEE_TIERS[tier].taker);
    return r.ok ? r.trades : null;
  }, [chartStrategy, series, tier]);

  // Footprint: live tape for bars we fully observed, OHLCV estimate otherwise.
  const fp = useFootprintStore();
  const tfMs = TIMEFRAME_MS[tf];
  const fpActive = fpWanted;
  const rowSize = useMemo(() => (fpActive ? rowSizeFor(fp.tick, (13 * (ys.max - ys.min)) / Math.max(1, plotH)) : 0), [fpActive, fp.tick, ys, plotH]);
  const fpBars = useMemo(() => {
    const m = new Map<number, BarFootprint>();
    if (!fpActive || !(rowSize > 0)) return m;
    const raw = fp.key === key ? fp.bars : {};
    for (let i = Math.max(0, start); i < Math.min(end, display.length); i++) m.set(i, barFootprint(display[i], raw, fp.tick, rowSize, tfMs, fp.key === key ? fp.since : null));
    return m;
  }, [fpActive, rowSize, fp.key, fp.bars, fp.tick, fp.since, key, start, end, display, tfMs]);

  // Interaction state.
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const [pending, setPending] = useState<DataPoint | null>(null);
  const [textDraft, setTextDraft] = useState<{ p: DataPoint; value: string } | null>(null);
  const [panning, setPanning] = useState(false);
  const drag = useRef<{ lastX: number; acc: number } | null>(null);
  /** Brush stroke in progress, ruler, zoom-box selection, and a drawing being dragged. */
  const [brush, setBrush] = useState<DataPoint[] | null>(null);
  /** `clicks`: started with a plain click, so the next click ends it (drag also works). */
  const [ruler, setRuler] = useState<{ a: DataPoint; b: DataPoint; done: boolean; clicks?: boolean } | null>(null);
  const [zoomBox, setZoomBox] = useState<{ x0: number; x1: number } | null>(null);
  const moving = useRef<{ id: string; start: DataPoint; orig: Drawing; moved: boolean } | null>(null);
  const [hoverDrawing, setHoverDrawing] = useState<string | null>(null);
  // Touch: fingers on the chart, a two-finger pinch, the long-press timer, and the crosshair it
  // turns on (TradingView mobile: hold to inspect, drag to move it, tap to put it away).
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d0: number; vp0: Viewport; anchor: number } | null>(null);
  const longPress = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const [touchCross, setTouchCross] = useState(false);
  const crossRef = useRef(false);
  crossRef.current = touchCross;
  const crossDrag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const lastPointer = useRef('mouse');
  const cancelLongPress = () => {
    if (longPress.current) clearTimeout(longPress.current.timer);
    longPress.current = null;
  };
  useEffect(() => () => cancelLongPress(), []);
  const { magnet, drawingsLocked, drawingsHidden, selectedDrawing } = store;
  const alerts = usePriceAlertStore((s) => s.alerts);
  const symAlerts = alerts.filter((a) => a.symbol === symbol);
  const allStops = usePositionStore((s) => s.stopOrders);
  const stops = allStops.filter((o) => o.symbol === symbol);

  useEffect(() => {
    setPending(null);
    setTextDraft(null);
    setBrush(null);
    setZoomBox(null);
    setTouchCross(false);
  }, [tool, key]);

  // Focused chart only: Esc cancels, Delete removes the selected drawing, Ctrl+Z undoes, Alt+R resets the view.
  const focused = !pane;
  const resetRef = useRef<() => void>(() => {});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPending(null);
        setTextDraft(null);
        setBrush(null);
        setRuler(null);
        setZoomBox(null);
        if (!focused) return;
        const cs = useChartStore.getState();
        if (cs.selectedDrawing) cs.selectDrawing(null);
        else if (cs.tool !== 'cursor') cs.setTool('cursor');
        return;
      }
      if (!focused || typingIn(e.target)) return;
      const cs = useChartStore.getState();
      if ((e.key === 'Delete' || e.key === 'Backspace') && cs.selectedDrawing && !cs.drawingsLocked) {
        e.preventDefault();
        cs.removeDrawing(cs.selectedDrawing);
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === 'KeyZ') {
        if (cs.undoDrawings()) e.preventDefault();
      }
    };
    const onReset = () => resetRef.current();
    window.addEventListener('keydown', onKey);
    if (focused) window.addEventListener(CHART_RESET_EVENT, onReset);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener(CHART_RESET_EVENT, onReset);
    };
  }, [focused]);
  // A docked chart window's toolbar zooms its own chart (by window id).
  useEffect(() => {
    if (!controlId) return;
    const onZoom = (e: Event) => {
      const d = (e as CustomEvent<ChartZoomDetail>).detail;
      if (d?.id !== controlId) return;
      if (d.dir === 'reset') resetRef.current();
      else setVp((v) => zoom(v, d.dir === 'in' ? ZOOM_IN : ZOOM_OUT, nRef.current));
    };
    window.addEventListener(CHART_ZOOM_EVENT, onZoom);
    return () => window.removeEventListener(CHART_ZOOM_EVENT, onZoom);
  }, [controlId]);
  resetRef.current = () => {
    setRuler(null);
    setVp(clampViewport({ visibleCount: defaultVisible, viewEnd: nRef.current }, nRef.current));
  };

  const ready = n > 0 && !error;
  // Wheel zoom needs a non-passive listener to preventDefault page scroll.
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.deltaY === 0) return;
      setVp((v) => zoom(v, e.deltaY < 0 ? ZOOM_IN : ZOOM_OUT, nRef.current));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [ready]);

  const local = (e: RPointerEvent) => {
    const r = mainRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const toData = (x: number, y: number): DataPoint => ({ index: x / xs.candleWidth - 0.5 + start, price: ys.toPrice(y) });
  /** A drawing point under the pointer: magnet-snapped to OHLC when on, and time-stamped. */
  const pointAt = (x: number, y: number): DataPoint => stamp(magnet ? snapToOhlc(toData(x, y), y, display, ys) : toData(x, y));
  const canEdit = focused && !drawingsLocked && !drawingsHidden;

  const onPointerDown = (e: RPointerEvent<SVGSVGElement>) => {
    lastPointer.current = e.pointerType;
    if (e.button !== 0 || n === 0) return;
    const { x, y } = local(e);
    if (e.pointerType === 'touch') {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size >= 2) {
        // Second finger: drop whatever the first one started and pinch-zoom instead.
        cancelLongPress();
        drag.current = null;
        moving.current = null;
        crossDrag.current = null;
        setPanning(false);
        setBrush(null);
        setZoomBox(null);
        if (ruler && !ruler.done) setRuler(null);
        const [a, b] = [...touches.current.values()];
        const r = mainRef.current!.getBoundingClientRect();
        pinch.current = { d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), vp0: vpRef.current, anchor: ((a.x + b.x) / 2 - r.left) / plotW };
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
      if (crossRef.current && tool === 'cursor') {
        // Crosshair is up: drag moves it, a tap puts it away.
        crossDrag.current = { x: e.clientX, y: e.clientY, moved: false };
        setHover({ x, y });
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
    }
    if (x > plotW || y > plotH) return;
    if (ruler?.done) setRuler(null);
    if (ruler && !ruler.done && ruler.clicks) {
      setRuler({ ...ruler, b: pointAt(x, y), done: true });
      store.setTool('cursor');
      return;
    }
    if (tool === 'cursor') {
      // Grab a drawing to select / move it; otherwise pan.
      const hit = canEdit ? hitDrawing(drawings, x, y, xs, ys, plotW) : null;
      if (hit) {
        store.selectDrawing(hit.id);
        const orig = store.drawings.find((d) => d.id === hit.id);
        if (orig) moving.current = { id: hit.id, start: toData(x, y), orig, moved: false };
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
      if (focused && selectedDrawing) store.selectDrawing(null);
      drag.current = { lastX: e.clientX, acc: 0 };
      setPanning(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      if (e.pointerType === 'touch') {
        cancelLongPress();
        longPress.current = {
          x: e.clientX,
          y: e.clientY,
          timer: setTimeout(() => {
            longPress.current = null;
            drag.current = null;
            setPanning(false);
            setTouchCross(true);
            setHover({ x, y });
            navigator.vibrate?.(8);
          }, LONG_PRESS_MS),
        };
      }
      return;
    }
    const p = pointAt(x, y);
    if (tool === 'measure' || tool === 'zoom' || tool === 'brush') e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === 'measure') setRuler({ a: p, b: p, done: false });
    else if (tool === 'zoom') setZoomBox({ x0: x, x1: x });
    else if (tool === 'brush') setBrush([p]);
    else if (tool === 'ray') addDrawing({ tool: 'ray', p1: p });
    else if (tool === 'text') setTextDraft({ p, value: '' });
    else if (!pending) setPending(p);
    else {
      addDrawing({ tool, p1: pending, p2: p });
      setPending(null);
    }
  };

  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    const pt = local(e);
    if (e.pointerType === 'touch') {
      if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const pz = pinch.current;
      if (pz) {
        if (touches.current.size >= 2) {
          const [a, b] = [...touches.current.values()];
          const next = pinchZoom(pz.vp0, Math.hypot(a.x - b.x, a.y - b.y) / pz.d0, pz.anchor, nRef.current);
          if (next.visibleCount !== vpRef.current.visibleCount || next.viewEnd !== vpRef.current.viewEnd) {
            vpRef.current = next;
            setVp(next);
          }
        }
        return;
      }
      const lp = longPress.current;
      if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > TAP_SLOP) cancelLongPress();
      const cd = crossDrag.current;
      if (cd && !cd.moved && Math.hypot(e.clientX - cd.x, e.clientY - cd.y) > TAP_SLOP) cd.moved = true;
      // A panning finger shouldn't drag a crosshair along; drawing tools and the crosshair do follow it.
      if (crossRef.current || tool !== 'cursor') setHover(pt);
      if (crossRef.current) {
        const inPlot = pt.x >= 0 && pt.x <= plotW && pt.y >= 0 && pt.y <= plotH;
        chartCursor.symbol = inPlot ? symbol : null;
        chartCursor.price = inPlot ? ys.toPrice(pt.y) : null;
        return;
      }
    } else setHover(pt);
    const inPlot = pt.x >= 0 && pt.x <= plotW && pt.y >= 0 && pt.y <= plotH;
    chartCursor.symbol = inPlot ? symbol : null;
    chartCursor.price = inPlot ? ys.toPrice(pt.y) : null;
    const m = moving.current;
    if (m) {
      const cur = toData(pt.x, pt.y);
      const dI = Math.round(cur.index - m.start.index);
      const dP = cur.price - m.start.price;
      if (!m.moved && (dI !== 0 || Math.abs(ys.toY(cur.price) - ys.toY(m.start.price)) > 2)) {
        m.moved = true;
        store.snapshotDrawings();
      }
      if (m.moved) store.updateDrawing(m.id, shiftDrawing(m.orig, dI, dP, t0 == null ? null : tfMsAll));
      return;
    }
    if (ruler && !ruler.done) setRuler({ ...ruler, b: pointAt(pt.x, pt.y) });
    if (zoomBox) setZoomBox({ ...zoomBox, x1: Math.max(0, Math.min(plotW, pt.x)) });
    if (brush) {
      const last = brush[brush.length - 1];
      if (Math.hypot(xs.toX(last.index) - pt.x, ys.toY(last.price) - pt.y) > 3) setBrush([...brush, stamp(toData(pt.x, pt.y))]);
    }
    if (drag.current) {
      const dx = e.clientX - drag.current.lastX;
      drag.current.lastX = e.clientX;
      const r = pan({ vp: vpRef.current, acc: drag.current.acc }, dx, xs.candleWidth, nRef.current);
      drag.current.acc = r.acc;
      if (r.vp !== vpRef.current) {
        vpRef.current = r.vp;
        setVp(r.vp);
      }
    } else if (tool === 'cursor' && canEdit) {
      const h = hitDrawing(drawings, pt.x, pt.y, xs, ys, plotW)?.id ?? null;
      if (h !== hoverDrawing) setHoverDrawing(h);
    }
  };

  const endPan = (e?: RPointerEvent<SVGSVGElement>) => {
    if (e?.pointerType === 'touch') {
      touches.current.delete(e.pointerId);
      cancelLongPress();
      if (pinch.current) {
        // Lifting one finger ends the pinch; the other one does nothing until it lifts too.
        if (touches.current.size === 0) pinch.current = null;
        return;
      }
      const cd = crossDrag.current;
      crossDrag.current = null;
      if (cd) {
        if (!cd.moved) {
          setTouchCross(false);
          setHover(null);
        }
        return;
      }
    }
    moving.current = null;
    if (ruler && !ruler.done && !ruler.clicks) {
      const dragged = Math.hypot(xs.toX(ruler.b.index) - xs.toX(ruler.a.index), ys.toY(ruler.b.price) - ys.toY(ruler.a.price)) > 4;
      if (dragged) {
        setRuler({ ...ruler, done: true });
        store.setTool('cursor');
      } else setRuler({ ...ruler, clicks: true });
    }
    if (zoomBox) {
      const lo = Math.min(zoomBox.x0, zoomBox.x1);
      const hi = Math.max(zoomBox.x0, zoomBox.x1);
      if (hi - lo >= 6) {
        const i0 = Math.max(0, xs.toIndex(lo));
        const i1 = Math.min(n - 1, xs.toIndex(hi));
        setVp(clampViewport({ visibleCount: Math.max(5, i1 - i0 + 1), viewEnd: i1 + 1 }, n));
      } else setVp((v) => zoom(v, ZOOM_IN, n));
      setZoomBox(null);
      store.setTool('cursor');
    }
    if (brush) {
      if (brush.length >= 2) addDrawing({ tool: 'brush', p1: brush[0], points: brush });
      setBrush(null);
    }
    drag.current = null;
    setPanning(false);
  };

  const commitText = () => {
    if (textDraft && textDraft.value.trim()) addDrawing({ tool: 'text', p1: textDraft.p, text: textDraft.value.trim() });
    setTextDraft(null);
  };

  if (!ready)
    return (
      <div className={`chart no-select ${fill ? 'fill' : ''}`} ref={wrapRef}>
        {error ? (
          <div className="chart-msg" style={{ height: fill ? Math.max(200, box.h) : height + 26 }}>
            Could not load candles: {error}
          </div>
        ) : renkoRes && candles.length > 0 ? (
          <div className="chart-msg" style={{ height: fill ? Math.max(200, box.h) : height + 26 }} data-testid="renko-empty">
            No Renko bricks yet: price hasn't moved a full {fmtStep(renkoRes.box)} box. Choose a smaller box size.
          </div>
        ) : (
          <div className="chart-skeleton" style={{ height: fill ? Math.max(200, box.h) : height + 26 }} aria-label="Loading chart">
            {Array.from({ length: 36 }, (_, i) => (
              <span key={i} style={{ height: `${22 + ((i * 37) % 50)}%`, animationDelay: `${(i % 12) * 60}ms` }} />
            ))}
          </div>
        )}
      </div>
    );

  const hoverIdx = hover && hover.x <= plotW && hover.y <= plotH + TIME_H ? clamp(xs.toIndex(hover.x), Math.max(0, start), end - 1) : null;
  const readIdx = hoverIdx ?? n - 1;
  const dec = priceDecimals(series[n - 1].close);
  // The live price always comes from the real last candle (Renko / Heikin-Ashi closes aren't trade prices).
  const liveUp = realLast.close >= realLast.open;
  const liveCol = liveUp ? colors.bull : colors.bear;
  const fpOn = fpActive && fpBars.size > 0;
  const cw = xs.candleWidth;
  const bodyW = Math.max(1, Math.min(18, cw * 0.68));
  const clipId = `clip-${uidBase}`;
  const areaId = `area-${uidBase}`;
  const visible: number[] = [];
  for (let i = Math.max(0, start); i < end; i++) visible.push(i);
  const timeStep = Math.max(1, Math.ceil(96 / cw));
  const fmtT = (ms: number) => (tf === '1d' ? fmtDate(ms) : tf === '4h' || tf === '1h' ? `${fmtDate(ms).slice(5)} ${fmtTime(ms, false)}` : fmtTime(ms, false));

  return (
    <div className={`chart no-select ${fill ? 'fill' : ''}`} ref={wrapRef}>
      {readoutSlot
        ? createPortal(<Readout c={series[readIdx]} prev={series[readIdx - 1]} dec={dec} hovering={hoverIdx != null} unit={renkoRes ? `Brick · box ${fmtStep(renkoRes.box)}` : undefined} />, readoutSlot)
        : !compact && <Readout c={series[readIdx]} prev={series[readIdx - 1]} dec={dec} hovering={hoverIdx != null} unit={renkoRes ? `Brick · box ${fmtStep(renkoRes.box)}` : undefined} />}
      <div className="chart-main" style={{ height }}>
        {overlays.some((o) => o.error) && (
          <div className="chart-ind-errors" data-testid="overlay-error">
            {overlays
              .filter((o) => o.error)
              .map((o) => (
                <span key={o.instance.id}>
                  <b>{indicatorLabel(o.instance)}</b> {o.error}
                </span>
              ))}
          </div>
        )}
        <svg
          ref={mainRef}
          width={width}
          height={height}
          className={`chart-svg tool-${tool} ${panning ? 'panning' : ''} ${hoverDrawing ? 'over-drawing' : ''} ${moving.current ? 'moving' : ''}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endPan}
          onPointerCancel={endPan}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            // A long press on a touch screen is the crosshair, not the right-click menu.
            if (lastPointer.current === 'touch') return;
            const pt = local(e as unknown as RPointerEvent);
            const inPlot = pt.x >= 0 && pt.x <= plotW && pt.y >= 0 && pt.y <= plotH;
            // Right-click on a drawing selects it (Del removes it), as on TradingView.
            const hit = inPlot && canEdit ? hitDrawing(drawings, pt.x, pt.y, xs, ys, plotW) : null;
            if (hit) store.selectDrawing(hit.id);
            useUiStore.getState().openChartContext({ x: e.clientX, y: e.clientY, symbol, price: inPlot ? ys.toPrice(pt.y) : null });
          }}
          onPointerLeave={(e) => {
            // The touch crosshair stays up after the finger lifts (until a tap clears it).
            if (e.pointerType === 'touch' && crossRef.current) return;
            chartCursor.symbol = null;
            chartCursor.price = null;
            if (!drag.current) setHover(null);
            if (hoverDrawing) setHoverDrawing(null);
          }}
          data-testid="price-chart"
        >
          <defs>
            <clipPath id={clipId}>
              <rect x={0} y={0} width={plotW} height={plotH} />
            </clipPath>
            <linearGradient id={`line-${uidBase}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor={lineColor} />
              <stop offset="1" stopColor={lineColor} />
            </linearGradient>
            <linearGradient id={areaId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={lineColor} stopOpacity={style.areaFill} />
              <stop offset="1" stopColor={lineColor} stopOpacity={0} />
            </linearGradient>
          </defs>

          <text x={plotW / 2} y={plotH / 2} className="watermark" textAnchor="middle" dominantBaseline="middle">
            {symbol}/USDT · {tf}
          </text>

          {/* Grid + price axis */}
          {niceTicks(ys.min, ys.max, Math.max(3, Math.round(plotH / 60))).map((t) => (
            <g key={t}>
              <line x1={0} x2={plotW} y1={ys.toY(t)} y2={ys.toY(t)} className="grid" />
              <text x={plotW + 8} y={ys.toY(t) + 3.5} className="axis-text">
                {fmtPrice(t, dec)}
              </text>
            </g>
          ))}
          {visible
            .filter((i) => i % timeStep === 0)
            .map((i) => (
              <g key={i}>
                <line x1={xs.toX(i)} x2={xs.toX(i)} y1={0} y2={plotH} className="grid" />
                <text x={xs.toX(i)} y={plotH + 15} className="axis-text axis-time" textAnchor="middle">
                  {fmtT(series[i].time)}
                </text>
              </g>
            ))}
          <line x1={plotW} x2={plotW} y1={0} y2={height} className="axis-line" />
          <line x1={0} x2={width} y1={plotH} y2={plotH} className="axis-line" />

          <g clipPath={`url(#${clipId})`}>
            {hoverIdx != null && <rect x={xs.toX(hoverIdx) - cw / 2} y={0} width={cw} height={plotH} className="hover-col" />}
            {profile && <ProfileLayer p={profile} ys={ys} plotW={plotW} />}
            <g>
              {fpOn ? (
                <FootprintLayer display={display} bars={fpBars} visible={visible} xs={xs} ys={ys} rowSize={rowSize} bull={colors.bull} bear={colors.bear} profit={colors.profit} loss={colors.loss} />
              ) : (
                <Series display={display} visible={visible} xs={xs} ys={ys} mode={mode} bodyW={bodyW} bull={colors.bull} bear={colors.bear} areaId={areaId} lineId={`line-${uidBase}`} lineWidth={style.lineWidth} fill={style.areaFill > 0} plotH={plotH} start={start} end={end} />
              )}
            </g>
            {showBook && book && <BookProfileLayer book={book} ys={ys} plotW={plotW} plotH={plotH} bull={colors.bull} bear={colors.bear} />}
            {renkoRes && renkoRes.nextUp != null && renkoRes.nextDown != null && (
              <g className="renko-next" data-testid="renko-next">
                <line x1={0} x2={plotW} y1={ys.toY(renkoRes.nextUp)} y2={ys.toY(renkoRes.nextUp)} stroke={colors.bull} />
                <line x1={0} x2={plotW} y1={ys.toY(renkoRes.nextDown)} y2={ys.toY(renkoRes.nextDown)} stroke={colors.bear} />
                <text x={6} y={ys.toY(renkoRes.nextUp) - 4} fill={colors.bull}>
                  next brick ▲ {fmtPrice(renkoRes.nextUp, dec)}
                </text>
                <text x={6} y={ys.toY(renkoRes.nextDown) + 11} fill={colors.bear}>
                  next brick ▼ {fmtPrice(renkoRes.nextDown, dec)}
                </text>
              </g>
            )}
            {end >= n && (
              <g className="live-mark">
                <line x1={0} x2={plotW} y1={ys.toY(realLast.close)} y2={ys.toY(realLast.close)} stroke={liveCol} strokeDasharray="1 3" opacity={0.6} />
                {!renkoRes && (
                  <>
                    <circle className="last-ring" cx={xs.toX(n - 1)} cy={ys.toY(realLast.close)} r={3} fill="none" stroke={liveCol} strokeWidth={1.5} />
                    <circle cx={xs.toX(n - 1)} cy={ys.toY(realLast.close)} r={2.6} fill={liveCol} />
                  </>
                )}
              </g>
            )}
            {overlays.map((o) => (
              <Overlay key={o.instance.id} c={o} xs={xs} ys={ys} start={start} end={end} />
            ))}
            {strategyTrades && chartStrategy && (
              <StrategyMarks trades={strategyTrades} candles={candles} xs={xs} ys={ys} start={start} end={end} color={chartStrategy.color} profit={colors.profit} loss={colors.loss} />
            )}
            {levels.map((l) => (
              <line key={l.key} x1={0} x2={plotW} y1={ys.toY(l.price)} y2={ys.toY(l.price)} stroke={l.fill} strokeWidth={1} strokeDasharray={l.draft ? '2 4' : '5 4'} opacity={l.draft ? 0.7 : 0.9} />
            ))}
            {working.map((o) => (
              <g key={o.id} className="working-line" data-testid="chart-working-order">
                <line x1={0} x2={plotW} y1={ys.toY(o.limitPrice)} y2={ys.toY(o.limitPrice)} />
                <rect x={6} y={ys.toY(o.limitPrice) - 9} width={118} height={18} rx={3} />
                <text x={12} y={ys.toY(o.limitPrice) + 3.5} className="tag-text">
                  {o.side === 'Long' ? 'Buy' : 'Sell'} limit {o.size < 1 ? o.size.toFixed(4) : o.size.toFixed(2)}
                </text>
              </g>
            ))}
            {stops.map((o) => (
              <g key={o.id} className="working-line stop" data-testid="chart-stop-order">
                <line x1={0} x2={plotW} y1={ys.toY(o.triggerPrice)} y2={ys.toY(o.triggerPrice)} />
                <rect x={6} y={ys.toY(o.triggerPrice) - 9} width={118} height={18} rx={3} />
                <text x={12} y={ys.toY(o.triggerPrice) + 3.5} className="tag-text">
                  {o.side === 'Long' ? 'Buy' : 'Sell'} stop {o.size < 1 ? o.size.toFixed(4) : o.size.toFixed(2)}
                </text>
              </g>
            ))}
            {symAlerts.map((a) => (
              <g key={a.id} className="alert-line" data-testid="chart-alert">
                <line x1={0} x2={plotW} y1={ys.toY(a.price)} y2={ys.toY(a.price)} />
                <path d={bellPath(plotW - 20, ys.toY(a.price) - 13)} className="alert-bell" />
              </g>
            ))}
            {!drawingsHidden &&
              drawings.map((d) => <DrawingShape key={d.id} d={d} xs={xs} ys={ys} plotW={plotW} dec={dec} selected={focused && d.id === selectedDrawing} hovered={d.id === hoverDrawing} />)}
            {pending && hover && <DrawingShape d={{ id: 'preview', tool: tool as Drawing['tool'], p1: pending, p2: pointAt(hover.x, hover.y) }} xs={xs} ys={ys} plotW={plotW} dec={dec} preview />}
            {brush && brush.length > 1 && <DrawingShape d={{ id: 'brush-preview', tool: 'brush', p1: brush[0], points: brush }} xs={xs} ys={ys} plotW={plotW} dec={dec} preview />}
            {ruler && <Ruler a={ruler.a} b={ruler.b} xs={xs} ys={ys} tfMs={t0 == null ? null : tfMsAll} dec={dec} up={colors.profit} down={colors.loss} />}
            {zoomBox && <rect className="zoom-box" x={Math.min(zoomBox.x0, zoomBox.x1)} y={0} width={Math.abs(zoomBox.x1 - zoomBox.x0)} height={plotH} />}
            {hover && hover.x <= plotW && hover.y <= plotH && (
              <g className="crosshair">
                <line x1={hoverIdx != null ? xs.toX(hoverIdx) : hover.x} x2={hoverIdx != null ? xs.toX(hoverIdx) : hover.x} y1={0} y2={plotH} />
                <line x1={0} x2={plotW} y1={hover.y} y2={hover.y} />
              </g>
            )}
          </g>

          {/* Entry / TP / SL flags pinned to the right axis */}
          {levels.map((l) => (
            <PriceTag key={l.key} x={plotW} y={ys.toY(l.price)} text={fmtPrice(l.price, dec)} label={l.label} fill={l.fill} color={l.text} plotH={plotH} />
          ))}
          {symAlerts.map((a) => (
            <PriceTag key={a.id} x={plotW} y={ys.toY(a.price)} text={fmtPrice(a.price, dec)} fill="var(--warn)" color="#16130f" plotH={plotH} />
          ))}
          {/* Last price tag — drawn above the level flags */}
          <PriceTag x={plotW} y={ys.toY(realLast.close)} text={fmtPrice(realLast.close, dec)} fill={liveCol} color={textOn(liveCol)} plotH={plotH} />
          {!renkoRes && <CloseCountdown x={plotW} y={ys.toY(realLast.close)} plotH={plotH} msLeft={realLast.time + TIMEFRAME_MS[tf] - now} />}
          {hover && hover.x <= plotW && hover.y <= plotH && (
            <>
              <PriceTag x={plotW} y={hover.y} text={fmtPrice(ys.toPrice(hover.y), dec)} fill="var(--text)" color="var(--bg)" plotH={plotH} />
              {hoverIdx != null && (
                <g>
                  <rect x={xs.toX(hoverIdx) - 46} y={plotH + 2} width={92} height={TAG_H} rx={4} fill="var(--text)" />
                  <text x={xs.toX(hoverIdx)} y={plotH + 15} textAnchor="middle" className="tag-text axis-time" fill="var(--bg)">
                    {tf === '1d' ? fmtDate(series[hoverIdx].time) : `${fmtDate(series[hoverIdx].time).slice(5)} ${fmtTime(series[hoverIdx].time, false)}`}
                  </text>
                </g>
              )}
            </>
          )}
        </svg>

        {textDraft && (
          <input
            className="chart-text-input"
            autoFocus
            placeholder="Label…"
            style={{ left: xs.toX(textDraft.p.index), top: ys.toY(textDraft.p.price) - 14 }}
            value={textDraft.value}
            onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitText();
              if (e.key === 'Escape') setTextDraft(null);
            }}
            onBlur={commitText}
          />
        )}

        <div className={`chart-zoom ${controlId ? 'in-toolbar' : ''}`}>
          <button className="btn sm icon" aria-label="Zoom in" onClick={() => setVp((v) => zoom(v, ZOOM_IN, n))}>
            <Plus size={12} />
          </button>
          <button className="btn sm icon" aria-label="Zoom out" onClick={() => setVp((v) => zoom(v, ZOOM_OUT, n))}>
            <Minus size={12} />
          </button>
          <span className="label mono">{vp.visibleCount} bars</span>
        </div>
        {vp.viewEnd < n && (
          <button className="live-pill" onClick={() => setVp({ ...vp, viewEnd: n })} data-testid="jump-live">
            Viewing history · Jump to live <ChevronsRight size={13} />
          </button>
        )}
        {pending && <div className="chart-hint">Click to place second point · Esc to cancel</div>}
        {!pending && focused && TOOL_HINT[tool] && !ruler && !zoomBox && !brush && <div className="chart-hint">{TOOL_HINT[tool]}</div>}
        {mode === 'footprint' && (
          <div className="fp-legend" data-testid="footprint-legend">
            {fpOn ? (
              <>
                <span>
                  <b>sell | buy</b> per {fmtStep(rowSize)} row · {symbol}
                </span>
                <span>
                  <i className="sw live" /> live tape{fp.key === key && fp.since ? ` since ${fmtTime(fp.since, false)}` : ''}
                </span>
                <span>
                  <i className="sw est" /> estimated from OHLCV
                </span>
              </>
            ) : (
              <span>Zoom in to {FOOTPRINT_MAX_BARS} bars or fewer to see the footprint</span>
            )}
          </div>
        )}
      </div>
      {fpOn && <FootprintStats bars={fpBars} visible={visible} xs={xs} width={width} plotW={plotW} bull={colors.bull} bear={colors.bear} />}

      {oscillators.map((o) => (
        <OscillatorPane key={o.instance.id} c={o} h={oscH} width={width} plotW={plotW} xs={xs} start={start} end={end} hoverIdx={hoverIdx} />
      ))}
    </div>
  );
}

/** Volume-by-price histogram anchored to the right edge of the plot, with POC and value area. */
function ProfileLayer({ p, ys, plotW }: { p: VolumeProfile; ys: YScale; plotW: number }) {
  const maxW = plotW * 0.22;
  const poc = p.bins[p.poc];
  const pocY = ys.toY((poc.lo + poc.hi) / 2);
  return (
    <g className="vp" data-testid="volume-profile">
      {p.bins.map((b, i) => {
        const y1 = ys.toY(b.hi);
        const y2 = ys.toY(b.lo);
        const w = (b.volume / (p.max || 1)) * maxW;
        const inVa = i >= p.vaLo && i <= p.vaHi;
        return <rect key={i} x={plotW - w} y={y1 + 0.5} width={w} height={Math.max(1, y2 - y1 - 1)} className={i === p.poc ? 'vp-poc' : inVa ? 'vp-va' : 'vp-out'} />;
      })}
      <line x1={0} x2={plotW} y1={pocY} y2={pocY} className="vp-poc-line" />
      <text x={4} y={pocY - 3} className="vp-label">POC {fmtPrice((poc.lo + poc.hi) / 2)}</text>
      <line x1={0} x2={plotW} y1={ys.toY(p.bins[p.vaHi].hi)} y2={ys.toY(p.bins[p.vaHi].hi)} className="vp-va-line" />
      <line x1={0} x2={plotW} y1={ys.toY(p.bins[p.vaLo].lo)} y2={ys.toY(p.bins[p.vaLo].lo)} className="vp-va-line" />
      <text x={4} y={ys.toY(p.bins[p.vaHi].hi) - 3} className="vp-label dim">VAH</text>
      <text x={4} y={ys.toY(p.bins[p.vaLo].lo) + 10} className="vp-label dim">VAL</text>
    </g>
  );
}

/** Entry ▲/▼ under/over the fill bar, exit dot at the exit price, a thin line joining them. */
function StrategyMarks({ trades, candles, xs, ys, start, end, color, profit, loss }: { trades: BtTrade[]; candles: Candle[]; xs: XScale; ys: YScale; start: number; end: number; color: string; profit: string; loss: string }) {
  return (
    <g className="strategy-marks">
      {trades
        .filter((t) => t.exitIndex >= start && t.entryIndex < end)
        .map((t) => {
          const win = t.returnPct >= 0;
          const ex = xs.toX(t.entryIndex);
          const ec = candles[t.entryIndex];
          const long = t.side === 'Long';
          const ey = long ? ys.toY(ec.low) + 9 : ys.toY(ec.high) - 9;
          const tri = long ? `M${ex},${ey - 5}L${ex - 5},${ey + 4}L${ex + 5},${ey + 4}Z` : `M${ex},${ey + 5}L${ex - 5},${ey - 4}L${ex + 5},${ey - 4}Z`;
          const xx = xs.toX(t.exitIndex);
          const xy = ys.toY(t.exitPrice);
          return (
            <g key={t.entryIndex} data-testid="strategy-marker">
              <line x1={ex} y1={ys.toY(t.entryPrice)} x2={xx} y2={xy} stroke={win ? profit : loss} strokeWidth={1} strokeDasharray="3 3" opacity={0.7} />
              <path d={tri} fill={color} stroke="var(--panel)" strokeWidth={1} />
              {t.reason !== 'end' && <circle cx={xx} cy={xy} r={3.5} fill="var(--panel)" stroke={win ? profit : loss} strokeWidth={1.6} />}
            </g>
          );
        })}
    </g>
  );
}

/** Time remaining until the forming candle closes, tucked under the last-price tag. */
function CloseCountdown({ x, y, plotH, msLeft }: { x: number; y: number; plotH: number; msLeft: number }) {
  const s = Math.max(0, Math.floor(msLeft / 1000));
  const h = Math.floor(s / 3600);
  const text = h > 0 ? `${h}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  const cy = clamp(y, TAG_H / 2, plotH - TAG_H / 2) + TAG_H / 2 + 1;
  if (cy + 14 > plotH) return null;
  return (
    <g className="countdown-tag" data-testid="candle-countdown">
      <rect x={x + 6} y={cy} width={AXIS_W - 8} height={14} rx={3} />
      <text x={x + 12} y={cy + 10.5} className="tag-text">
        {text}
      </text>
    </g>
  );
}

function Readout({ c, prev, dec, hovering, unit }: { c: Candle; prev?: Candle; dec: number; hovering: boolean; unit?: string }) {
  const chg = prev ? ((c.close - prev.close) / prev.close) * 100 : ((c.close - c.open) / c.open) * 100;
  const cls = c.close >= c.open ? 'bull' : 'bear';
  return (
    <div className="readout mono" data-testid="ohlcv">
      <span className="faint">{hovering ? fmtTime(c.time, false) : 'Last'}</span>
      <span><span className="faint">O</span> <span className={cls}>{fmtPrice(c.open, dec)}</span></span>
      <span><span className="faint">H</span> <span className={cls}>{fmtPrice(c.high, dec)}</span></span>
      <span><span className="faint">L</span> <span className={cls}>{fmtPrice(c.low, dec)}</span></span>
      <span><span className="faint">C</span> <span className={cls}>{fmtPrice(c.close, dec)}</span></span>
      <span><span className="faint">Vol</span> {fmtCompact(c.volume)}</span>
      <span className={chg >= 0 ? 'bull' : 'bear'}>{fmtPct(chg)}</span>
      {unit && <span className="faint">{unit}</span>}
    </div>
  );
}

interface SeriesProps {
  display: Candle[];
  visible: number[];
  xs: XScale;
  ys: YScale;
  mode: string;
  bodyW: number;
  bull: string;
  bear: string;
  areaId: string;
  lineId: string;
  lineWidth: number;
  /** Area charts: draw the fill under the line (off when its strength is set to none). */
  fill: boolean;
  plotH: number;
  start: number;
  end: number;
}

function Series({ display, visible, xs, ys, mode, bodyW, bull, bear, areaId, lineId, lineWidth, fill, plotH, start, end }: SeriesProps) {
  if (mode === 'line' || mode === 'area') {
    const closes = display.map((c) => c.close);
    const d = linePath(closes, xs, ys, start, end);
    const first = Math.max(0, start);
    const last = Math.min(display.length, end) - 1;
    return (
      <g>
        {mode === 'area' && fill && <path d={`${d}L${xs.toX(last)},${plotH}L${xs.toX(first)},${plotH}Z`} fill={`url(#${areaId})`} data-testid="chart-area-fill" />}
        <path d={d} fill="none" stroke={`url(#${lineId})`} strokeWidth={lineWidth} strokeLinejoin="miter" data-testid="chart-line" />
      </g>
    );
  }
  return (
    <g>
      {visible.map((i) => {
        const c = display[i];
        const x = xs.toX(i);
        const col = c.close >= c.open ? bull : bear;
        if (mode === 'bars') {
          const tick = Math.max(2, bodyW / 2);
          return (
            <g key={i} stroke={col} strokeWidth={1.2}>
              <line x1={x} x2={x} y1={ys.toY(c.high)} y2={ys.toY(c.low)} />
              <line x1={x - tick} x2={x} y1={ys.toY(c.open)} y2={ys.toY(c.open)} />
              <line x1={x} x2={x + tick} y1={ys.toY(c.close)} y2={ys.toY(c.close)} />
            </g>
          );
        }
        const yo = ys.toY(c.open);
        const yc = ys.toY(c.close);
        return (
          <g key={i}>
            <line x1={x} x2={x} y1={ys.toY(c.high)} y2={ys.toY(c.low)} stroke={col} strokeWidth={1} />
            <rect x={x - bodyW / 2} y={Math.min(yo, yc)} width={bodyW} height={Math.max(1, Math.abs(yc - yo))} fill={col} />
          </g>
        );
      })}
    </g>
  );
}

function Overlay({ c, xs, ys, start, end }: { c: ComputedIndicator; xs: XScale; ys: YScale; start: number; end: number }) {
  if (c.error) return null;
  let band: string | null = null;
  if (c.band) {
    const up: string[] = [];
    const lo: string[] = [];
    for (let i = Math.max(0, start); i < end; i++) {
      const u = c.band.upper[i];
      const l = c.band.lower[i];
      if (u == null || l == null) continue;
      up.push(`${xs.toX(i)},${ys.toY(u)}`);
      lo.unshift(`${xs.toX(i)},${ys.toY(l)}`);
    }
    if (up.length) band = `M${up.join('L')}L${lo.join('L')}Z`;
  }
  return (
    <g>
      {band && <path d={band} fill={c.instance.color} opacity={0.07} />}
      {c.lines.map((l) => (
        <path key={l.key} d={linePath(l.values, xs, ys, start, end)} fill="none" stroke={l.color} strokeWidth={l.width ?? 1.3} strokeDasharray={l.dashed ? '4 3' : undefined} opacity={l.opacity ?? 1} />
      ))}
    </g>
  );
}

function PriceTag({ x, y, text, label, fill, color, plotH }: { x: number; y: number; text: string; label?: string; fill: string; color: string; plotH: number }) {
  const cy = clamp(y, TAG_H / 2, plotH - TAG_H / 2);
  const w = AXIS_W - 2;
  return (
    <g className="price-tag">
      {label && (
        <g>
          <rect x={x - 6 - label.length * 6.2 - 10} y={cy - 8} width={label.length * 6.2 + 10} height={16} rx={4} fill={fill} opacity={0.92} />
          <text x={x - 6 - (label.length * 6.2 + 10) / 2} y={cy + 3.5} textAnchor="middle" className="tag-text" fill={color}>
            {label}
          </text>
        </g>
      )}
      <path d={flagPath(x, cy, w, TAG_H)} fill={fill} />
      <text x={x + 12} y={cy + 3.5} className="tag-text" fill={color}>
        {text}
      </text>
    </g>
  );
}

const TOOL_HINT: Partial<Record<string, string>> = {
  measure: 'Drag to measure price, % and time · Esc to cancel',
  zoom: 'Drag across the bars to zoom into them',
  brush: 'Hold the mouse button and draw',
};

/** Small bell glyph for price-alert lines. */
function bellPath(x: number, y: number) {
  return `M${x + 5},${y + 1}c-2.2,0-3.6,1.7-3.6,3.9v2.6l-1.2,1.6h9.6l-1.2-1.6v-2.6c0-2.2-1.4-3.9-3.6-3.9zM${x + 3.8},${y + 10.2}a1.3,1.3 0 0 0 2.4,0z`;
}

/** Ruler: shaded box from A to B with Δprice, Δ%, bars and duration. */
function Ruler({ a, b, xs, ys, tfMs, dec, up, down }: { a: DataPoint; b: DataPoint; xs: XScale; ys: YScale; tfMs: number | null; dec: number; up: string; down: string }) {
  const m = measure(a, b, tfMs);
  const col = m.dPrice >= 0 ? up : down;
  const x1 = xs.toX(a.index);
  const x2 = xs.toX(b.index);
  const y1 = ys.toY(a.price);
  const y2 = ys.toY(b.price);
  const label = `${m.dPrice >= 0 ? '+' : '−'}${fmtPrice(Math.abs(m.dPrice), dec)} (${m.pct >= 0 ? '+' : '−'}${Math.abs(m.pct).toFixed(2)}%) · ${Math.abs(m.bars)} bars${m.span ? `, ${m.span}` : ''}`;
  const w = label.length * 6.4 + 16;
  const lx = (x1 + x2) / 2 - w / 2;
  const ly = m.dPrice >= 0 ? Math.min(y1, y2) - 26 : Math.max(y1, y2) + 6;
  return (
    <g className="ruler" data-testid="ruler">
      <rect x={Math.min(x1, x2)} y={Math.min(y1, y2)} width={Math.abs(x2 - x1)} height={Math.abs(y2 - y1)} fill={col} opacity={0.12} />
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={col} strokeDasharray="4 3" />
      <rect x={lx} y={ly} width={w} height={20} rx={4} fill={col} />
      <text x={lx + w / 2} y={ly + 13.5} textAnchor="middle" className="tag-text" fill={textOn(col)} data-testid="ruler-label">
        {label}
      </text>
    </g>
  );
}

function DrawingShape({ d, xs, ys, plotW, dec, preview, selected, hovered }: { d: Drawing; xs: XScale; ys: YScale; plotW: number; dec: number; preview?: boolean; selected?: boolean; hovered?: boolean }) {
  const shape = <DrawingBody d={d} xs={xs} ys={ys} plotW={plotW} dec={dec} cls={`drawing ${preview ? 'preview' : ''} ${selected ? 'selected' : ''} ${hovered ? 'hovered' : ''}`} />;
  if (!selected) return shape;
  const pts = d.tool === 'brush' && d.points?.length ? [d.points[0], d.points[d.points.length - 1]] : [d.p1, ...(d.p2 ? [d.p2] : [])];
  return (
    <g data-testid="drawing-selected">
      {shape}
      {pts.map((p, i) => (
        <circle key={i} cx={xs.toX(p.index)} cy={ys.toY(p.price)} r={4.5} className="drawing-handle" />
      ))}
    </g>
  );
}

function DrawingBody({ d, xs, ys, plotW, dec, cls }: { d: Drawing; xs: XScale; ys: YScale; plotW: number; dec: number; cls: string }) {
  const x1 = xs.toX(d.p1.index);
  const y1 = ys.toY(d.p1.price);
  const x2 = d.p2 ? xs.toX(d.p2.index) : x1;
  const y2 = d.p2 ? ys.toY(d.p2.price) : y1;
  switch (d.tool) {
    case 'brush':
      return <path className={`${cls} drawing-brush`} d={(d.points ?? []).map((p, i) => `${i ? 'L' : 'M'}${xs.toX(p.index)},${ys.toY(p.price)}`).join('')} />;
    case 'trend':
      return (
        <g className={cls}>
          <line x1={x1} y1={y1} x2={x2} y2={y2} />
          <circle cx={x1} cy={y1} r={3} />
          <circle cx={x2} cy={y2} r={3} />
        </g>
      );
    case 'ray':
      return (
        <g className={cls}>
          <line x1={x1} y1={y1} x2={plotW} y2={y1} />
          <circle cx={x1} cy={y1} r={3} />
          <text x={plotW - 6} y={y1 - 5} textAnchor="end" className="drawing-label">
            {fmtPrice(d.p1.price, dec)}
          </text>
        </g>
      );
    case 'rect':
      return (
        <g className={cls}>
          <rect x={Math.min(x1, x2)} y={Math.min(y1, y2)} width={Math.abs(x2 - x1)} height={Math.abs(y2 - y1)} className="drawing-fill" />
        </g>
      );
    case 'fib': {
      if (!d.p2) return null;
      const left = Math.min(x1, x2);
      return (
        <g className={cls}>
          <line x1={x1} y1={y1} x2={x2} y2={y2} strokeDasharray="3 3" opacity={0.5} />
          {fibLevels(d.p1.price, d.p2.price).map(({ level, price }) => (
            <g key={level}>
              <line x1={left} x2={plotW} y1={ys.toY(price)} y2={ys.toY(price)} opacity={level === 0.5 || level === 0.618 ? 0.95 : 0.6} />
              <text x={left + 4} y={ys.toY(price) - 4} className="drawing-label">
                {(level * 100).toFixed(1).replace(/\.0$/, '')}% · {fmtPrice(price, dec)}
              </text>
            </g>
          ))}
        </g>
      );
    }
    case 'text':
      return (
        <text x={x1} y={y1} className={`drawing-text ${cls}`}>
          {d.text}
        </text>
      );
  }
}

function OscillatorPane({ c, h: OSC_H, width, plotW, xs, start, end, hoverIdx }: { c: ComputedIndicator; h: number; width: number; plotW: number; xs: XScale; start: number; end: number; hoverIdx: number | null }) {
  const all = [...c.lines.map((l) => l.values), ...(c.bars ? [c.bars.values] : [])];
  let dom = c.domain ?? extent(all, start, end) ?? [0, 1];
  if (c.bars) dom = [Math.min(0, dom[0]), Math.max(0, dom[1])];
  const ys = makeYScale(dom[0], dom[1], 16, OSC_H - 4, c.domain ? 0 : 0.06);
  const idx = hoverIdx ?? Math.min(end, (c.lines[0]?.values ?? c.bars?.values ?? []).length) - 1;
  const val = (c.lines[0]?.values ?? c.bars?.values)?.[idx];
  const bw = Math.max(1, Math.min(14, xs.candleWidth * 0.62));
  const zeroY = ys.toY(0);

  return (
    <div className="osc" data-testid={`osc-${c.instance.kind}`}>
      <svg width={width} height={OSC_H}>
        <line x1={0} x2={width} y1={0.5} y2={0.5} className="axis-line" />
        <line x1={plotW} x2={plotW} y1={0} y2={OSC_H} className="axis-line" />
        {c.guides?.map((g) => (
          <g key={g}>
            <line x1={0} x2={plotW} y1={ys.toY(g)} y2={ys.toY(g)} className="grid" strokeDasharray="3 3" />
            <text x={plotW + 8} y={ys.toY(g) + 3.5} className="axis-text">
              {g}
            </text>
          </g>
        ))}
        {!c.guides && (
          <text x={plotW + 8} y={ys.toY(dom[1]) + 10} className="axis-text">
            {fmtCompact(dom[1])}
          </text>
        )}
        {c.bars &&
          Array.from({ length: Math.max(0, end - Math.max(0, start)) }, (_, k) => Math.max(0, start) + k).map((i) => {
            const v = c.bars!.values[i];
            if (v == null) return null;
            const y = ys.toY(v);
            return <rect key={i} x={xs.toX(i) - bw / 2} y={Math.min(y, zeroY)} width={bw} height={Math.max(1, Math.abs(zeroY - y))} fill={c.bars!.colors[i] ?? c.instance.color} opacity={c.instance.kind === 'volume' ? 0.55 : 0.7} />;
          })}
        {c.lines.map((l) => (
          <path key={l.key} d={linePath(l.values, xs, ys, start, end)} fill="none" stroke={l.color} strokeWidth={1.3} opacity={l.opacity ?? 1} />
        ))}
        {hoverIdx != null && <line x1={xs.toX(hoverIdx)} x2={xs.toX(hoverIdx)} y1={0} y2={OSC_H} className="crosshair-line" />}
      </svg>
      <div className="osc-label">
        <span className="swatch" style={{ background: c.instance.color }} />
        <span>{indicatorLabel(c.instance)}</span>
        <button className="osc-gear" data-qe-anchor aria-label={`Edit ${indicatorLabel(c.instance)}`} title="Edit settings" onClick={(e) => useChartStore.getState().openEditor(c.instance.id, e.currentTarget)} data-testid="osc-edit">
          <Settings2 size={11} />
        </button>
        {c.error ? <span className="error-text" data-testid="osc-error">{c.error}</span> : c.pending ? <span className="faint">running…</span> : <span className="mono" data-testid="osc-value">{val == null ? '—' : c.instance.kind === 'volume' ? fmtCompact(val) : val.toFixed(2)}</span>}
      </div>
    </div>
  );
}
