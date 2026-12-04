import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowDownUp, ChevronLeft, ChevronRight, Delete, Search, SlidersHorizontal, X } from 'lucide-react';
import { useMarketStore } from '@/stores/useMarketStore';
import { usePositionStore } from '@/stores/usePositionStore';
import { useWalletStore } from '@/stores/useWalletStore';
import { useFeeStore } from '@/stores/useFeeStore';
import { useToastStore } from '@/stores/useToastStore';
import { ASSET_UNIVERSE } from '@/lib/mock/assets';
import { tickSize } from '@/lib/mock/orderbook';
import { feeFor } from '@/lib/account/fees';
import { suggestedLevels } from '@/lib/trading/pnl';
import { fmtQty } from '@/lib/format';
import { Segmented } from '@/components/ui/Segmented';
import { KEYPAD, coinDecimals, money, pressKey, priceUsd, sellableQty, toKeypad, type KeypadKey } from '../pocket';
import { pocketBuy, pocketSell, pocketShort, type PocketResult } from '../pocketTrade';
import { MarketRow } from '../rows';
import { Change, CoinIcon, HoldButton, PixelMark } from '../ui';
import { Stepper, decimalsOf } from './Stepper';

type Step = 'pick' | 'amount' | 'options' | 'review' | 'done';
type Unit = 'usd' | 'coin';
/** Buy opens a long, sell sells what you hold, short opens a position that gains when the price falls. */
export type TradeMode = 'buy' | 'sell' | 'short';
const VERB: Record<TradeMode, { do: string; did: string; does: string }> = {
  buy: { do: 'Buy', did: 'Bought', does: 'Buys' },
  sell: { do: 'Sell', did: 'Sold', does: 'Sells' },
  short: { do: 'Short', did: 'Shorted', does: 'Shorts' },
};

/** The smallest order the phone takes, in dollars. */
export const MIN_ORDER_USD = 1;
/** Kept back from "Max" so price moves and fees between review and confirm don't reject the order. */
const MAX_BUFFER = 0.995;

/** "12500.5" → "12,500.5": thousands grouped, decimals as typed. */
function grouped(raw: string): string {
  const [i, d] = raw.split('.');
  const int = Number(i || '0').toLocaleString('en-US');
  return d != null ? `${int}.${d}` : int;
}

/**
 * Buy, sell or short in a few taps, like the consumer apps: pick a coin, type an amount on the big
 * pad (in dollars or coins), check the review, then hold to confirm. Set-price orders and an
 * automatic stop loss / take profit sit behind "Options" (on by default for shorts, whose losses
 * have no ceiling).
 */
export function TradeFlow({ side, symbol: symbol0, onClose }: { side: TradeMode; symbol?: string; onClose: () => void }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [mode, setMode] = useState<TradeMode>(side);
  const [symbol, setSymbol] = useState<string | undefined>(symbol0);
  const [step, setStep] = useState<Step>(symbol0 ? 'amount' : 'pick');
  const [unit, setUnit] = useState<Unit>('usd');
  const [raw, setRaw] = useState('0');
  const [kind, setKind] = useState<'market' | 'limit'>('market');
  const [limitPx, setLimitPx] = useState<number | null>(null);
  const [protect, setProtect] = useState(side === 'short');
  const [sl, setSl] = useState<number | null>(null);
  const [tp, setTp] = useState<number | null>(null);
  const [result, setResult] = useState<PocketResult | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className={`m-flow ${mode}`} role="dialog" aria-modal="true" aria-label={VERB[mode].do} data-testid="m-trade-flow" data-step={step} data-mode={mode}>
      {step === 'pick' || !symbol ? (
        <Pick
          mode={mode}
          onClose={onClose}
          onPick={(s) => {
            setSymbol(s);
            setStep('amount');
          }}
          onShortInstead={() => {
            setMode('short');
            setProtect(true);
          }}
        />
      ) : (
        <Ticket
          {...{ mode, symbol, step, setStep, unit, setUnit, raw, setRaw, kind, setKind, limitPx, setLimitPx, protect, setProtect, sl, setSl, tp, setTp, result, setResult }}
          onClose={onClose}
          onBack={() => (symbol0 ? onClose() : setStep('pick'))}
          onView={() => {
            onClose();
            // Already on the coin's page: closing is enough (a second copy would trap the back button).
            if (pathname !== `/asset/${symbol}`) navigate(`/asset/${symbol}`);
          }}
        />
      )}
    </div>
  );
}

/** Which coin: everything to buy or short, or what you hold to sell. */
function Pick({ mode, onPick, onClose, onShortInstead }: { mode: TradeMode; onPick: (s: string) => void; onClose: () => void; onShortInstead: () => void }) {
  const buy = mode !== 'sell';
  const [q, setQ] = useState('');
  const positions = usePositionStore((s) => s.positions);
  const holdings = useWalletStore((s) => s.holdings);
  const closing = usePositionStore((s) => s.closing);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return ASSET_UNIVERSE.filter((a) => (buy || sellableQty(a.symbol, positions, holdings, closing).total > 0) && (!s || a.symbol.toLowerCase().includes(s) || a.name.toLowerCase().includes(s))).map((a) => a.symbol);
  }, [q, buy, positions, holdings, closing]);
  return (
    <>
      <header className="m-flow-head">
        <button className="m-icon-btn" onClick={onClose} aria-label="Close" data-testid="m-flow-close">
          <X size={22} />
        </button>
        <h2>{VERB[mode].do}</h2>
        <span className="m-icon-btn" aria-hidden />
      </header>
      <div className="m-flow-body scroll">
        {mode === 'short' && <p className="m-flow-explain">Shorting means you gain if a coin’s price falls, and lose if it rises.</p>}
        <label className="m-searchbar">
          <Search size={17} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`What do you want to ${mode}?`} aria-label="Search coins" data-testid="m-pick-search" />
        </label>
        <ul className="m-coinlist">
          {list.map((s) => (
            <MarketRow key={s} symbol={s} onPick={onPick} testId={`m-pick-${s}`} />
          ))}
        </ul>
        {list.length === 0 &&
          (buy || q ? (
            <p className="m-empty">No coins match.</p>
          ) : (
            <div className="m-empty">
              <p>You don’t hold any crypto to sell yet.</p>
              <button className="m-pill-btn ghost" onClick={onShortInstead} data-testid="m-short-instead">
                Short a coin instead
              </button>
            </div>
          ))}
      </div>
    </>
  );
}

interface TicketProps {
  mode: TradeMode;
  symbol: string;
  step: Step;
  setStep: (s: Step) => void;
  unit: Unit;
  setUnit: (u: Unit) => void;
  raw: string;
  setRaw: (r: string) => void;
  kind: 'market' | 'limit';
  setKind: (k: 'market' | 'limit') => void;
  limitPx: number | null;
  setLimitPx: (v: number | null) => void;
  protect: boolean;
  setProtect: (v: boolean) => void;
  sl: number | null;
  setSl: (v: number | null) => void;
  tp: number | null;
  setTp: (v: number | null) => void;
  result: PocketResult | null;
  setResult: (r: PocketResult | null) => void;
  onClose: () => void;
  onBack: () => void;
  onView: () => void;
}

function Ticket(t: TicketProps) {
  const { mode, symbol, step, setStep, unit, raw, setRaw, kind } = t;
  const buy = mode === 'buy';
  const short = mode === 'short';
  // Buying and shorting both open a position paid for from cash; selling closes what you hold.
  const opens = mode !== 'sell';
  const a = useMarketStore((s) => s.assets[symbol]);
  const balance = useWalletStore((s) => s.balance);
  const holdings = useWalletStore((s) => s.holdings);
  const positions = usePositionStore((s) => s.positions);
  const closing = usePositionStore((s) => s.closing);
  const tier = useFeeStore((s) => s.tier);
  const have = sellableQty(symbol, positions, holdings, closing);
  const tick = tickSize(a.price);

  // Prices: the touch for market orders; for set-price orders the trader's price (default: the
  // near side of the book, so it rests rather than fills straight away).
  const defaultLimit = Math.round((buy ? a.bid : a.ask) / tick) * tick;
  const px = kind === 'limit' ? (t.limitPx ?? defaultLimit) : buy ? a.ask : a.bid;
  const amount = Number(raw) || 0;
  const qty = unit === 'usd' ? amount / px : amount;
  const usd = unit === 'usd' ? amount : amount * px;
  const fee = feeFor(usd, tier, kind === 'limit' ? 'maker' : 'taker');
  const rate = feeFor(1, tier, 'taker');
  const sellable = kind === 'limit' ? have.position : have.total;
  const maxUsd = opens ? (balance * MAX_BUFFER) / (1 + rate) : sellable * px;
  // Dollar amounts are rounded to the cent, so "all" in dollars falls a hair short of every coin:
  // within 0.1% of everything you hold counts as all of it, leaving no dust behind.
  const tradeQty = mode === 'sell' && qty >= sellable * 0.999 ? sellable : qty;
  const lv = suggestedLevels(short ? 'Short' : 'Long', px);
  const slV = t.sl ?? Math.round(lv.sl / tick) * tick;
  const tpV = t.tp ?? Math.round(lv.tp / tick) * tick;

  const problem =
    amount <= 0
      ? null
      : usd < MIN_ORDER_USD
        ? `The smallest order is ${money(MIN_ORDER_USD)}`
        : opens && usd + fee > balance
          ? `That’s more than your ${money(balance)} cash`
          : mode === 'sell' && qty > sellable * (1 + 1e-9)
            ? kind === 'limit' && have.wallet > 0
              ? `Set-price sells cover trading positions only (${fmtQty(have.position)} ${symbol})`
              : `You have ${fmtQty(sellable)} ${symbol}`
            : null;
  const ready = amount > 0 && !problem;

  const setUsd = (v: number) => setRaw(unit === 'usd' ? toKeypad(Math.floor(v * 100) / 100, 2) : toKeypad(v / px, coinDecimals(px)));
  const setCoins = (q: number) => setRaw(unit === 'coin' ? toKeypad(q, coinDecimals(px)) : toKeypad(Math.floor(q * px * 100) / 100, 2));
  const swap = () => {
    if (unit === 'usd') {
      t.setUnit('coin');
      setRaw(toKeypad(qty, coinDecimals(px)));
    } else {
      t.setUnit('usd');
      setRaw(toKeypad(Math.round(usd * 100) / 100, 2));
    }
  };

  const confirm = () => {
    // The done screen says what happened, so the engine's own notices for this trade are dropped.
    const before = new Set(useToastStore.getState().toasts.map((x) => x.id));
    const limit = kind === 'limit' ? px : null;
    const levels = t.protect ? { sl: slV, tp: tpV } : null;
    const r = buy ? pocketBuy(symbol, qty, limit, levels) : short ? pocketShort(symbol, qty, limit, levels) : pocketSell(symbol, tradeQty, limit);
    t.setResult(r);
    if (r.ok) {
      const toasts = useToastStore.getState();
      toasts.toasts.filter((x) => !before.has(x.id)).forEach((x) => toasts.dismiss(x.id));
      setStep('done');
    }
  };

  const verb = VERB[mode].do;
  const title = `${verb} ${a.name}`;
  const pct = (v: number) => `${v >= px ? '+' : '−'}${Math.abs(((v - px) / px) * 100).toFixed(1)}%`;
  const auto = short ? 'auto-close' : 'auto-sell';

  if (step === 'done' && t.result?.ok) return <Done mode={mode} symbol={symbol} qty={tradeQty} px={px} result={t.result} onClose={t.onClose} onView={t.onView} />;

  return (
    <>
      <header className="m-flow-head">
        {step === 'amount' ? (
          <button className="m-icon-btn" onClick={t.onBack} aria-label={t.onBack === t.onClose ? 'Close' : 'Back'} data-testid="m-flow-close">
            {t.onBack === t.onClose ? <X size={22} /> : <ChevronLeft size={24} />}
          </button>
        ) : (
          <button className="m-icon-btn" onClick={() => setStep('amount')} aria-label="Back" data-testid="m-flow-back">
            <ChevronLeft size={24} />
          </button>
        )}
        <h2>{step === 'review' ? 'Review' : step === 'options' ? 'Options' : title}</h2>
        {step === 'amount' ? (
          <button className="m-icon-btn" onClick={t.onClose} aria-label="Close">
            <X size={20} />
          </button>
        ) : (
          <span className="m-icon-btn" aria-hidden />
        )}
      </header>

      {step === 'amount' && (
        <>
          <div className="m-flow-body">
            <div className="m-flow-coin">
              <CoinIcon symbol={symbol} size={22} />
              <span>
                1 {symbol} = <b className="num">{priceUsd(kind === 'limit' ? px : a.price)}</b>
              </span>
              <Change pct={a.change24h} />
            </div>
            <div className="m-amount" data-testid="m-amount">
              <span className={`m-amount-val num ${raw.length > 9 ? 'sm' : raw.length > 6 ? 'md' : ''}`} data-testid="m-amount-value">
                {unit === 'usd' ? `$${grouped(raw)}` : grouped(raw)}
                {unit === 'coin' && <small> {symbol}</small>}
              </span>
              <button className="m-amount-swap" onClick={swap} aria-label={`Enter the amount in ${unit === 'usd' ? symbol : 'dollars'}`} data-testid="m-unit-swap">
                <ArrowDownUp size={14} />
                {unit === 'usd' ? `${fmtQty(qty)} ${symbol}` : money(usd)}
              </button>
            </div>
            <p className={`m-flow-note ${problem ? 'warn' : ''}`} role={problem ? 'alert' : undefined} data-testid="m-flow-note">
              {problem ?? (opens ? `${money(balance)} cash available` : `You have ${fmtQty(have.total)} ${symbol} · ${money(have.total * a.bid)}`)}
            </p>
            <div className="m-presets">
              {opens
                ? [50, 100, 500].map((v) => (
                    <button key={v} onClick={() => setUsd(v)} disabled={v > maxUsd} data-testid={`m-preset-${v}`}>
                      ${v}
                    </button>
                  ))
                : [0.25, 0.5].map((f) => (
                    <button key={f} onClick={() => setCoins(sellable * f)} disabled={!(sellable > 0)} data-testid={`m-preset-${f * 100}`}>
                      {f * 100}%
                    </button>
                  ))}
              <button onClick={() => (opens ? setUsd(maxUsd) : setCoins(sellable))} disabled={!(maxUsd > MIN_ORDER_USD)} data-testid="m-preset-max">
                {opens ? 'Max' : 'All'}
              </button>
            </div>
            <button className="m-flow-opts" onClick={() => setStep('options')} data-testid="m-flow-options">
              <SlidersHorizontal size={16} />
              <span>
                {kind === 'limit' ? `At ${priceUsd(px)}` : 'Market price'}
                {opens && <span className="dim"> · {t.protect ? `${auto} on` : `no ${auto}`}</span>}
              </span>
              <ChevronRight size={16} className="dim" />
            </button>
          </div>
          <div className="m-keypad" role="group" aria-label="Amount keypad">
            {KEYPAD.map((k) => (
              <button key={k} onClick={() => setRaw(pressKey(raw, k as KeypadKey, unit === 'usd' ? 2 : coinDecimals(px)))} aria-label={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k} data-testid={`m-key-${k}`}>
                {k === 'back' ? <Delete size={22} /> : k}
              </button>
            ))}
          </div>
          <footer className="m-flow-foot">
            <button className="m-cta" disabled={!ready} onClick={() => setStep('review')} data-testid="m-review">
              Review
            </button>
          </footer>
        </>
      )}

      {step === 'options' && (
        <>
          <div className="m-flow-body scroll m-options">
            <h3>Price</h3>
            <Segmented<'market' | 'limit'>
              full
              value={kind}
              onChange={(k) => {
                t.setKind(k);
                t.setLimitPx(null);
              }}
              ariaLabel="Price"
              options={[
                { value: 'market', label: 'Market price' },
                { value: 'limit', label: 'Set a price', disabled: mode === 'sell' && have.position <= 0 },
              ]}
            />
            {kind === 'limit' ? (
              <>
                <Stepper label={`${verb} price`} value={px} step={tick * 10} onChange={t.setLimitPx} decimals={decimalsOf(tick)} testId="m-limit-price" />
                <p className="m-hint">
                  {buy ? `Buys only at ${priceUsd(px)} or lower.` : `${VERB[mode].does} only at ${priceUsd(px)} or higher.`} It waits in Activity until the price gets there, and you can cancel it any time.
                </p>
              </>
            ) : (
              <p className="m-hint">{VERB[mode].does} straight away at the best price on offer.</p>
            )}
            {mode === 'sell' && have.position <= 0 && <p className="m-hint">Coins in your wallet sell at the market price.</p>}
            {opens && (
              <>
                <h3>{short ? 'Auto-close' : 'Auto-sell'}</h3>
                <label className="m-switch-row">
                  <span>
                    <b>Stop loss and take profit</b>
                    <span className="dim">{short ? 'Close automatically if the price rises to your stop or falls to your target.' : 'Sell automatically if the price falls to your stop or rises to your target.'}</span>
                  </span>
                  <input type="checkbox" role="switch" checked={t.protect} onChange={(e) => t.setProtect(e.target.checked)} data-testid="m-protect" />
                </label>
                {t.protect && (
                  <div className="m-field two">
                    <Stepper label={`Stop · ${pct(slV)}`} value={slV} step={tick * 10} onChange={t.setSl} decimals={decimalsOf(tick)} testId="m-sl" />
                    <Stepper label={`Target · ${pct(tpV)}`} value={tpV} step={tick * 10} onChange={t.setTp} decimals={decimalsOf(tick)} testId="m-tp" />
                  </div>
                )}
              </>
            )}
          </div>
          <footer className="m-flow-foot">
            <button className="m-cta" onClick={() => setStep('amount')} data-testid="m-options-done">
              Done
            </button>
          </footer>
        </>
      )}

      {step === 'review' && (
        <>
          <div className="m-flow-body scroll m-review" data-testid="m-review-sheet">
            <CoinIcon symbol={symbol} size={52} />
            <h3 className="num">
              {verb} {fmtQty(tradeQty)} {symbol}
            </h3>
            <dl className="m-receipt">
              <div>
                <dt>Price</dt>
                <dd className="num">{kind === 'limit' ? `${priceUsd(px)}, set by you` : `≈ ${priceUsd(px)}`}</dd>
              </div>
              <div>
                <dt>Amount</dt>
                <dd className="num">{money(usd)}</dd>
              </div>
              <div>
                <dt>Fee</dt>
                <dd className="num">{money(fee)}</dd>
              </div>
              {opens && t.protect && (
                <div>
                  <dt>{short ? 'Auto-close' : 'Auto-sell'}</dt>
                  <dd className="num">
                    stop {priceUsd(slV)} · target {priceUsd(tpV)}
                  </dd>
                </div>
              )}
              <div className="total">
                <dt>{buy ? 'You pay' : short ? 'Set aside from cash' : 'You get'}</dt>
                <dd className="num" data-testid="m-review-total">
                  {money(opens ? usd + fee : usd - fee)}
                </dd>
              </div>
            </dl>
            {short && (
              <p className="m-risk" data-testid="m-short-risk">
                You gain if {symbol} falls and lose if it rises. A rise has no ceiling, so {t.protect ? `your stop at ${priceUsd(slV)} closes it if the price gets there.` : 'think about a stop loss to cap what you can lose.'}
              </p>
            )}
            <p className="m-fine">{kind === 'market' ? 'Market orders fill at the best price available, which can move a little before yours lands.' : 'Set-price orders fill only at your price or better, and may not fill at all.'}</p>
            {t.result && !t.result.ok && (
              <p className="m-flow-note warn" role="alert" data-testid="m-trade-error">
                {t.result.error}
              </p>
            )}
          </div>
          <footer className="m-flow-foot">
            <HoldButton label={`Hold to ${mode}`} onConfirm={confirm} testId="m-hold-confirm" />
          </footer>
        </>
      )}
    </>
  );
}

/** The pixel X lands, then the plain-English result. */
function Done({ mode, symbol, qty, px, result, onClose, onView }: { mode: TradeMode; symbol: string; qty: number; px: number; result: Extract<PocketResult, { ok: true }>; onClose: () => void; onView: () => void }) {
  const filledAll = !result.pending;
  const heading = filledAll ? VERB[mode].did : result.filled > 0 ? 'Partly filled' : 'Order placed';
  return (
    <div className="m-done" data-testid="m-trade-done">
      <div className="m-done-main">
        <PixelMark size={92} animate />
        <h2>{heading}</h2>
        {filledAll ? (
          <p className="num">
            {fmtQty(result.filled)} {symbol} at {result.avgPx != null ? priceUsd(result.avgPx) : priceUsd(px)}
            <span className="dim"> · fee {money(result.fee)}</span>
          </p>
        ) : (
          <p>
            {VERB[mode].does} {fmtQty(qty - result.filled)} {symbol} when the price reaches {priceUsd(px)}. You’ll find it in Activity.
          </p>
        )}
      </div>
      <footer className="m-flow-foot two">
        <button className="m-cta ghost" onClick={onView} data-testid="m-done-view">
          View {symbol}
        </button>
        <button className="m-cta" onClick={onClose} data-testid="m-done">
          Done
        </button>
      </footer>
    </div>
  );
}
