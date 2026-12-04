import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Radar, Newspaper, Users, Handshake, Wallet, Settings2, SquareCode, Download, CheckCircle2, ArrowDownToLine, ArrowUpFromLine, MonitorSmartphone } from 'lucide-react';
import { useFeeStore } from '@/stores/useFeeStore';
import { useCommunityStore } from '@/stores/useCommunityStore';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { useMarketStore } from '@/stores/useMarketStore';
import { useThemeStore, type Theme } from '@/stores/useThemeStore';
import { useUiStore } from '@/stores/useUiStore';
import { toast } from '@/stores/useToastStore';
import { Segmented } from '@/components/ui/Segmented';
import { FEE_TIERS, fmtRate } from '@/lib/account/fees';
import type { ProviderId } from '@/lib/data';
import { useInstallPrompt } from '@/studio/useInstallPrompt';
import { useMobileStore } from '../useMobileStore';
import { usePortfolio } from '../hooks';
import { money } from '../pocket';
import { PixelMark } from '../ui';

/** You: the account, money in and out, the rest of Aztex, and settings. */
export function YouScreen() {
  const navigate = useNavigate();
  const p = usePortfolio();
  const tier = useFeeStore((s) => s.tier);
  const handle = useCommunityStore((s) => s.handle);
  const unseen = useNotificationStore((s) => s.items.filter((n) => !n.read).length);
  const providerId = useMarketStore((s) => s.providerId);
  const hide = useMobileStore((s) => s.hideAmounts);
  const { theme, followSystem, setTheme, followSystemTheme } = useThemeStore();
  const { canPrompt, installed, install } = useInstallPrompt();
  const themeSel: 'system' | Theme = followSystem ? 'system' : theme;
  const mask = (s: string) => (hide ? '••••' : s);
  const invested = p.total - p.cash;

  return (
    <div className="m-page" data-testid="m-you">
      <header className="m-large">
        <h1>You</h1>
      </header>
      <div className="m-scroll">
        <button className="m-profile" onClick={() => navigate('/account')} data-testid="m-profile">
          <span className="m-avatar-btn big">{(handle || 'D').slice(0, 1).toUpperCase()}</span>
          <span className="grow">
            <b>{handle ? `@${handle}` : 'Demo trader'}</b>
            <span className="dim">
              {FEE_TIERS[tier].label} account · {fmtRate(FEE_TIERS[tier].taker)} fee
            </span>
          </span>
          <ChevronRight size={18} className="dim" />
        </button>

        <div className="m-balances">
          <div>
            <span>Cash</span>
            <b className="num">{mask(money(p.cash))}</b>
          </div>
          <div>
            <span>Invested</span>
            <b className="num">{mask(money(invested))}</b>
          </div>
        </div>
        <div className="m-two-btns">
          <button className="m-cta" onClick={() => useUiStore.getState().openDeposit()} data-testid="m-deposit">
            <ArrowDownToLine size={18} /> Deposit
          </button>
          <button className="m-cta ghost" onClick={() => navigate('/account')}>
            <ArrowUpFromLine size={18} /> Withdraw
          </button>
        </div>

        <Group title="Explore">
          <Item icon={<Radar size={18} />} label="Discovery · scanner & on-chain" badge={unseen || undefined} onClick={() => navigate('/discovery')} />
          <Item icon={<Newspaper size={18} />} label="News & calendar" onClick={() => navigate('/news')} testId="m-menu-news" />
          <Item icon={<Users size={18} />} label="Community" onClick={() => navigate('/community')} />
          <Item icon={<Handshake size={18} />} label="OTC desk" onClick={() => navigate('/otc')} />
        </Group>
        <Group title="Account">
          <Item icon={<Wallet size={18} />} label="Account, fees & partner codes" onClick={() => navigate('/account')} />
          <Item icon={<SquareCode size={18} />} label="Aztex Studio (desktop app)" onClick={() => navigate('/get-studio')} />
        </Group>
        <Group title="Settings">
          <div className="m-item static">
            <span className="m-item-label">Theme</span>
            <Segmented<'system' | Theme>
              value={themeSel}
              onChange={(t) => (t === 'system' ? followSystemTheme() : setTheme(t))}
              ariaLabel="Theme"
              options={[
                { value: 'system', label: 'System' },
                { value: 'dark', label: 'Dark' },
                { value: 'light', label: 'Light' },
              ]}
            />
          </div>
          <div className="m-item static">
            <span className="m-item-label">Prices</span>
            <Segmented<ProviderId>
              value={providerId}
              onChange={(id) => useMarketStore.getState().setProvider(id)}
              ariaLabel="Market data source"
              options={[
                { value: 'mock', label: 'Simulated' },
                { value: 'live', label: 'Live' },
              ]}
            />
          </div>
          <Item icon={<Settings2 size={18} />} label="Pro chart settings & colours" onClick={() => useMobileStore.getState().open({ kind: 'chart-settings' })} testId="m-menu-chart-settings" />
          {installed ? (
            <div className="m-item static">
              <CheckCircle2 size={18} className="up" /> <span className="m-item-label">Installed on this device</span>
            </div>
          ) : (
            <Item
              icon={<Download size={18} />}
              label="Add Aztex to home screen"
              hint={canPrompt ? undefined : 'Share › Add to Home Screen'}
              onClick={async () => {
                if ((await install()) === 'unavailable') toast({ kind: 'info', title: 'Install from your browser', detail: 'Safari: Share › Add to Home Screen. Chrome: ⋮ › Install app / Add to Home screen.' });
              }}
              testId="m-install"
            />
          )}
        </Group>
        <div className="m-signoff">
          <PixelMark size={28} />
          <p>
            <MonitorSmartphone size={14} /> Open Aztex on a computer for the full terminal: tiled charts, order flow, Studio and more.
          </p>
          <p className="dim">Simulated trading environment. No real funds.</p>
        </div>
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="m-group">
      <div className="m-section-head">{title}</div>
      <div className="m-card">{children}</div>
    </section>
  );
}

function Item({ icon, label, hint, badge, onClick, testId }: { icon: ReactNode; label: string; hint?: string; badge?: number; onClick: () => void; testId?: string }) {
  return (
    <button className="m-item" onClick={onClick} data-testid={testId}>
      <span className="m-item-icon">{icon}</span>
      <span className="m-item-label">{label}</span>
      {hint && <span className="m-item-hint">{hint}</span>}
      {badge ? <span className="m-badge static">{badge > 99 ? '99+' : badge}</span> : null}
      <ChevronRight size={16} className="faint" />
    </button>
  );
}
