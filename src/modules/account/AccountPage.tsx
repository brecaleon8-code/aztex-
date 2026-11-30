import { useState } from 'react';
import { ArrowRightLeft, Ban, Check, ChevronDown, Copy, KeyRound, Plus, ShieldCheck } from 'lucide-react';
import { Segmented } from '@/components/ui/Segmented';
import { NumericField } from '@/components/ui/NumericField';
import { useWalletStore } from '@/stores/useWalletStore';
import { usePositionStore, committedNotional } from '@/stores/usePositionStore';
import { useMarketStore } from '@/stores/useMarketStore';
import { useFeeStore } from '@/stores/useFeeStore';
import { useUiStore } from '@/stores/useUiStore';
import { priceOf, STABLES, useHoldingsValue } from '@/stores/useHoldingsValue';
import { toast } from '@/stores/useToastStore';
import { FEE_TIERS, feeFor, fmtRate, takerDiscountPct, type TierId } from '@/lib/account/fees';
import { checkFormat, codeStatus, type PartnerTier } from '@/lib/account/partnerCodes';
import { fmtDate, fmtPrice, fmtQty, fmtTime, fmtUsd } from '@/lib/format';
import './account.css';

/**
 * Account: what you hold and what you pay, without the noise. The overview says your total and
 * your fee tier; holdings and fees sit side by side; deposit history appears once there is some;
 * the internal partner-code console is folded away at the bottom.
 */
export function AccountPage() {
  return (
    <div className="acct-page">
      <Overview />
      <div className="acct-cols">
        <Holdings />
        <Fees />
      </div>
      <Deposits />
      <PartnerConsole />
    </div>
  );
}

function Overview() {
  const balance = useWalletStore((s) => s.balance);
  const positions = usePositionStore((s) => s.positions);
  const holdingsValue = useHoldingsValue();
  const tier = useFeeStore((s) => s.tier);
  const committed = committedNotional(positions);
  const t = FEE_TIERS[tier];
  return (
    <section className="acct-card acct-overview" data-testid="balances">
      <div className="ao-main">
        <span className="ao-label">Total value</span>
        <span className="ao-total mono">${fmtUsd(balance + committed + holdingsValue)}</span>
        <div className="ao-split">
          <span>
            <span className="ao-label">Available</span> <span className="mono">{fmtUsd(balance)} USDT</span>
          </span>
          <span>
            <span className="ao-label">In positions</span> <span className="mono">{fmtUsd(committed)}</span>
          </span>
          <span>
            <span className="ao-label">Crypto</span> <span className="mono">{fmtUsd(holdingsValue)}</span>
          </span>
        </div>
      </div>
      <div className="ao-side">
        <a href="#fees" className={`ao-tier ${tier}`} title="Your fee tier: maker / taker" data-testid="tier-chip">
          {t.label} · {fmtRate(t.maker)} / {fmtRate(t.taker)}
        </a>
        <button className="btn primary" onClick={() => useUiStore.getState().openDeposit()} data-testid="acct-add-crypto">
          <Plus size={14} /> Add crypto
        </button>
      </div>
    </section>
  );
}

function Holdings() {
  const balance = useWalletStore((s) => s.balance);
  const holdings = useWalletStore((s) => s.holdings);
  const assets = useMarketStore((s) => s.assets);
  const tier = useFeeStore((s) => s.tier);
  const rows = Object.entries(holdings).filter(([, q]) => q > 0);

  const convert = (sym: string, qty: number) => {
    const px = STABLES.has(sym) ? 1 : assets[sym].bid;
    const gross = qty * px;
    const fee = feeFor(gross, tier, 'taker');
    if (useWalletStore.getState().convert(sym, qty, gross - fee)) {
      toast({ kind: 'success', title: `Converted ${sym} → USDT`, detail: `${fmtQty(qty)} ${sym} @ ${fmtPrice(px)} = ${fmtUsd(gross - fee)} USDT · fee ${fmtUsd(fee)}` });
    }
  };

  return (
    <section className="acct-card" data-testid="holdings">
      <h2 className="acct-title">Holdings</h2>
      <div className="acct-list">
        <div className="al-row">
          <span className="al-sym">USDT</span>
          <span className="al-sub">Trading balance</span>
          <span className="al-val mono">{fmtUsd(balance)}</span>
          <span className="al-act" />
        </div>
        {rows.map(([sym, qty]) => (
          <div key={sym} className="al-row" data-testid={`holding-${sym}`}>
            <span className="al-sym">{sym}</span>
            <span className="al-sub mono">
              {fmtQty(qty)} @ {fmtPrice(priceOf(sym, assets))}
            </span>
            <span className="al-val mono">{fmtUsd(qty * priceOf(sym, assets))}</span>
            <span className="al-act">
              <button className="btn sm ghost" onClick={() => convert(sym, qty)} title={`Sell at the bid into USDT (taker ${fmtRate(FEE_TIERS[tier].taker)})`}>
                <ArrowRightLeft size={12} /> Convert
              </button>
            </span>
          </div>
        ))}
      </div>
      {rows.length === 0 && <p className="acct-empty">No crypto yet. Use Add crypto to deposit some.</p>}
    </section>
  );
}

function Fees() {
  const { tier, appliedCode, feesPaid, rebatesEarned, redeem, removeCode } = useFeeStore();
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fmt = code.trim() ? checkFormat(code) : null;
  const t = FEE_TIERS[tier];

  const submit = () => {
    const r = redeem(code);
    if (r.ok) {
      setMsg({ ok: true, text: `Applied — ${FEE_TIERS[r.tier].label} tier via ${r.partner}` });
      toast({ kind: 'success', title: 'Partner code applied', detail: `${FEE_TIERS[r.tier].label} fees: taker ${fmtRate(FEE_TIERS[r.tier].taker)}` });
      setCode('');
    } else setMsg({ ok: false, text: r.error });
  };

  return (
    <section className="acct-card" id="fees" data-testid="fee-tier">
      <h2 className="acct-title">Fees</h2>
      <div className="af-tier">
        <div>
          <div className="af-name" data-testid="current-tier">
            {t.label}
          </div>
          <div className="af-blurb">{t.blurb}</div>
        </div>
        <div className="af-rates">
          <span>
            <span className="ao-label">Maker</span>
            <b className={`mono ${t.maker < 0 ? 'up' : ''}`}>{fmtRate(t.maker)}</b>
          </span>
          <span>
            <span className="ao-label">Taker</span>
            <b className="mono">{fmtRate(t.taker)}</b>
          </span>
        </div>
      </div>
      <div className="af-stats">
        <span>
          <span className="ao-label">Fees paid</span> <span className="mono">{fmtUsd(feesPaid)} USDT</span>
        </span>
        <span>
          <span className="ao-label">Rebates earned</span> <span className="mono up">{fmtUsd(rebatesEarned)} USDT</span>
        </span>
      </div>

      {appliedCode ? (
        <div className="applied">
          <ShieldCheck size={14} className="up" />
          <span className="grow">
            Code <span className="mono">{appliedCode.code}</span> from <b>{appliedCode.partner}</b> · applied {fmtDate(appliedCode.at)}
          </span>
          <button className="btn sm ghost" onClick={removeCode}>
            Remove
          </button>
        </div>
      ) : (
        <form
          className="redeem"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <span className="ao-label">Have a partner or liquidity-provider code?</span>
          <div className="row">
            <span className={`input-wrap grow ${fmt && !fmt.ok ? 'invalid' : ''}`}>
              <KeyRound size={13} className="faint" />
              <input
                placeholder="LP-XXXX-XXXX or PT-XXXX-XXXX"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  setMsg(null);
                }}
                aria-label="Partner code"
                spellCheck={false}
                autoComplete="off"
                data-testid="partner-code-input"
              />
              {fmt?.ok && <span className="suffix">{fmt.tier === 'lp' ? 'LP code' : 'Partner code'}</span>}
            </span>
            <button className="btn primary" type="submit" disabled={!fmt?.ok} data-testid="redeem-code">
              Apply
            </button>
          </div>
          {fmt && !fmt.ok && <span className="error-text">{fmt.error}</span>}
          {msg && (
            <span className={msg.ok ? 'up' : 'error-text'} data-testid="redeem-msg">
              {msg.text}
            </span>
          )}
        </form>
      )}

      <details className="acct-more">
        <summary>
          <ChevronDown size={13} /> Compare tiers
        </summary>
        <div className="af-tiers">
          {(Object.keys(FEE_TIERS) as TierId[]).map((id) => (
            <div key={id} className={`af-tier-row ${id === tier ? 'current' : ''}`}>
              <span>{FEE_TIERS[id].label}</span>
              <span className={`mono ${FEE_TIERS[id].maker < 0 ? 'up' : ''}`}>{fmtRate(FEE_TIERS[id].maker)}</span>
              <span className="mono">{fmtRate(FEE_TIERS[id].taker)}</span>
              <span className="faint">{id === 'standard' ? '' : `−${takerDiscountPct(id).toFixed(0)}% taker`}</span>
            </div>
          ))}
          <p className="af-note">Market orders pay taker. Resting limit orders that fill pay maker (a rebate on the Liquidity Provider tier).</p>
        </div>
      </details>
    </section>
  );
}

function Deposits() {
  const deposits = useWalletStore((s) => s.deposits);
  if (deposits.length === 0) return null;
  return (
    <section className="acct-card" data-testid="deposit-history">
      <h2 className="acct-title">Deposits</h2>
      <div className="acct-list">
        {deposits.map((d) => (
          <div key={d.id} className="al-row dep">
            <span className="al-sym">{d.asset}</span>
            <span className="al-sub">
              {d.network} · {fmtDate(d.createdAt).slice(5)} {fmtTime(d.createdAt, false)}
            </span>
            <span className="al-val mono">{fmtQty(d.amount)}</span>
            <span className="al-act">{d.status === 'credited' ? <span className="badge accent">Credited</span> : <span className="badge neutral">{d.confirmations}/{d.required} confirmations</span>}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Operator view for issuing codes to partners/LPs. Server-side + permissioned in production. */
function PartnerConsole() {
  const { registry, issue, revoke } = useFeeStore();
  const [partner, setPartner] = useState('');
  const [tier, setTier] = useState<PartnerTier>('lp');
  const [maxUses, setMaxUses] = useState(25);
  const [days, setDays] = useState(90);
  const [fresh, setFresh] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const copy = async (c: string) => {
    try {
      await navigator.clipboard.writeText(c);
    } catch {
      /* ignore */
    }
    setCopied(c);
    setTimeout(() => setCopied(null), 1200);
  };

  return (
    <details className="acct-card acct-console" data-testid="partner-console">
      <summary data-testid="partner-console-toggle">
        <ChevronDown size={13} />
        <span className="acct-title">Partner codes</span>
        <span className="faint">internal · issue codes to liquidity providers and partners</span>
      </summary>
      <p className="af-note">
        Each account can redeem a code once; codes can be capped, time-limited and revoked. In production this console is permissioned and codes are issued and
        validated server-side.
      </p>
      <form
        className="issue-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!partner.trim()) return;
          const c = issue({ tier, partner, maxUses: Math.max(1, Math.round(maxUses)), expiresInDays: days > 0 ? Math.round(days) : null });
          setFresh(c.code);
          setPartner('');
          toast({ kind: 'success', title: 'Code issued', detail: `${c.code} → ${c.partner}` });
        }}
      >
        <label className="field grow">
          <span className="label">Partner / organisation</span>
          <input className="input" value={partner} onChange={(e) => setPartner(e.target.value)} placeholder="e.g. Meridian Liquidity" data-testid="issue-partner" />
        </label>
        <div className="field">
          <span className="label">Programme</span>
          <Segmented<PartnerTier>
            value={tier}
            onChange={setTier}
            ariaLabel="Programme"
            options={[
              { value: 'lp', label: 'Liquidity provider' },
              { value: 'partner', label: 'Partner' },
            ]}
          />
        </div>
        <div style={{ width: 96 }}>
          <NumericField label="Max uses" value={maxUses} min={1} onCommit={setMaxUses} ariaLabel="Max uses" />
        </div>
        <div style={{ width: 110 }}>
          <NumericField label="Expires (days)" value={days} min={0} onCommit={setDays} ariaLabel="Expiry days" hint="0 = never" />
        </div>
        <button className="btn primary" type="submit" disabled={!partner.trim()} data-testid="issue-code">
          Issue code
        </button>
      </form>
      {fresh && (
        <div className="fresh-code" data-testid="fresh-code">
          <span className="label">New code</span>
          <span className="mono">{fresh}</span>
          <button className="btn sm" onClick={() => copy(fresh)}>
            {copied === fresh ? <Check size={12} /> : <Copy size={12} />} Copy
          </button>
        </div>
      )}
      <table className="table" style={{ marginTop: 10 }}>
        <thead>
          <tr>
            <th>Code</th>
            <th>Partner</th>
            <th>Programme</th>
            <th className="r">Uses</th>
            <th>Expires</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {registry.map((c) => {
            const st = codeStatus(c);
            return (
              <tr key={c.code} data-testid="registry-row">
                <td>
                  <button className="code-btn mono" onClick={() => copy(c.code)} title="Copy">
                    {c.code} {copied === c.code ? <Check size={11} /> : <Copy size={11} className="faint" />}
                  </button>
                </td>
                <td>{c.partner}</td>
                <td>{c.tier === 'lp' ? 'Liquidity provider' : 'Partner'}</td>
                <td className="r num">
                  {c.uses}/{c.maxUses}
                </td>
                <td className="num faint">{c.expiresAt ? fmtDate(c.expiresAt) : 'never'}</td>
                <td>
                  <span className={`badge ${st === 'active' ? 'accent' : 'neutral'}`}>{st}</span>
                </td>
                <td className="r">
                  {!c.revoked && (
                    <button className="btn sm ghost danger" onClick={() => revoke(c.code)}>
                      <Ban size={11} /> Revoke
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </details>
  );
}
