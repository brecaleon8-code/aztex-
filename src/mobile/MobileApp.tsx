import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, CircleUserRound, House, ChartNoAxesColumn, ReceiptText } from 'lucide-react';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { Toasts } from '@/components/ui/Toasts';
import { usePositionStore } from '@/stores/usePositionStore';
import { useNotificationStore } from '@/stores/useNotificationStore';
import { HomeScreen } from './screens/HomeScreen';
import { MarketsScreen } from './screens/MarketsScreen';
import { AssetScreen } from './screens/AssetScreen';
import { ActivityScreen } from './screens/ActivityScreen';
import { YouScreen } from './screens/YouScreen';
import { ChartScreen } from './screens/ChartScreen';
import { NewsScreen } from './screens/NewsScreen';
import { MobileSheets } from './sheets/MobileSheets';
import { useMobileStore } from './useMobileStore';
import { PixelMark } from './ui';
import './mobile.css';
import './pocket.css';

const DiscoveryPage = lazy(() => import('@/modules/discovery/DiscoveryPage').then((m) => ({ default: m.DiscoveryPage })));
const CommunityPage = lazy(() => import('@/modules/community/CommunityPage').then((m) => ({ default: m.CommunityPage })));
const OtcPage = lazy(() => import('@/modules/otc/OtcPage').then((m) => ({ default: m.OtcPage })));
const StudioDownloadPage = lazy(() => import('@/modules/studio/StudioDownloadPage').then((m) => ({ default: m.StudioDownloadPage })));
const AccountPage = lazy(() => import('@/modules/account/AccountPage').then((m) => ({ default: m.AccountPage })));

/**
 * The phone app: a simple companion to the desktop terminal. Home (your money and what's
 * moving), Markets, a centre Trade button, Activity and You. Coins open a clean page with a line
 * chart; the full candle chart with indicators and drawing tools is still there as the Pro chart.
 * Same stores, feeds and order engine as the desktop.
 */
export function MobileApp({ framed = false }: { framed?: boolean }) {
  const { pathname } = useLocation();
  // Coin pages and the pro chart are full screen, with their own back button and bottom bar.
  const fullScreen = pathname.startsWith('/asset/') || pathname === '/terminal';
  return (
    <div className={`m-app ${framed ? 'framed' : ''}`} data-testid="mobile-app">
      <div className="m-screen">
        <ErrorBoundary key={pathname} variant="inline" label="This screen">
          <Suspense fallback={<div className="m-loading"><PixelMark size={40} animate /></div>}>
            <Routes>
              <Route path="/" element={<Navigate to="/home" replace />} />
              <Route path="/home" element={<HomeScreen />} />
              <Route path="/markets" element={<MarketsScreen />} />
              <Route path="/asset/:symbol" element={<AssetScreen />} />
              <Route path="/activity" element={<ActivityScreen />} />
              <Route path="/you" element={<YouScreen />} />
              <Route path="/terminal" element={<ChartScreen />} />
              <Route path="/news" element={<NewsScreen />} />
              <Route path="/discovery" element={<SubPage title="Discovery"><DiscoveryPage /></SubPage>} />
              <Route path="/community" element={<SubPage title="Community"><CommunityPage /></SubPage>} />
              <Route path="/otc" element={<SubPage title="OTC Desk"><OtcPage /></SubPage>} />
              <Route path="/account" element={<SubPage title="Account"><AccountPage /></SubPage>} />
              <Route path="/get-studio" element={<SubPage title="Aztex Studio"><StudioDownloadPage /></SubPage>} />
              {/* Older and desktop paths. */}
              <Route path="/watchlist" element={<Navigate to="/markets" replace />} />
              <Route path="/trade" element={<Navigate to="/home" replace />} />
              <Route path="/history" element={<Navigate to="/activity" replace />} />
              <Route path="/menu" element={<Navigate to="/you" replace />} />
              <Route path="/onchain" element={<Navigate to="/discovery" replace />} />
              <Route path="/studio" element={<Navigate to="/get-studio" replace />} />
              <Route path="/appearance" element={<Navigate to="/you" replace />} />
              <Route path="*" element={<Navigate to="/home" replace />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </div>
      {!fullScreen && <TabBar />}
      <MobileSheets />
      <Toasts />
    </div>
  );
}

const TABS = [
  { to: '/home', label: 'Home', icon: House },
  { to: '/markets', label: 'Markets', icon: ChartNoAxesColumn },
  null,
  { to: '/activity', label: 'Activity', icon: ReceiptText },
  { to: '/you', label: 'You', icon: CircleUserRound },
] as const;

function TabBar() {
  const open = useMobileStore((s) => s.open);
  const working = usePositionStore((s) => s.workingOrders.length + s.stopOrders.length);
  const unread = useNotificationStore((s) => s.items.filter((n) => !n.read).length);
  return (
    <nav className="m-tabbar" aria-label="Main">
      {TABS.map((t) =>
        t ? (
          <NavLink key={t.to} to={t.to} className={({ isActive }) => `m-tab ${isActive ? 'active' : ''}`} data-testid={`m-tab-${t.label.toLowerCase()}`}>
            <span className="m-tab-icon">
              <t.icon size={22} strokeWidth={1.8} />
              {t.to === '/activity' && (working > 0 || unread > 0) && <span className="m-dot" />}
            </span>
            <span className="m-tab-label">{t.label}</span>
          </NavLink>
        ) : (
          <button key="trade" className="m-tab-trade" onClick={() => open({ kind: 'actions' })} aria-label="Trade" data-testid="m-tab-trade">
            <span className="m-tab-trade-btn">
              <PixelMark size={22} />
            </span>
          </button>
        ),
      )}
    </nav>
  );
}

/** Screen header: title (and subtitle) with optional back button and actions. */
export function MHeader({ title, sub, back, left, right }: { title: ReactNode; sub?: ReactNode; back?: boolean | string; left?: ReactNode; right?: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  // Step back to wherever the page was opened from; a page opened directly goes to `back` instead.
  const goBack = () => (location.key !== 'default' || typeof back !== 'string' ? navigate(-1) : navigate(back, { replace: true }));
  return (
    <header className="m-header">
      <div className="m-header-side">
        {back ? (
          <button className="m-icon-btn" onClick={goBack} aria-label="Back" data-testid="m-back">
            <ChevronLeft size={22} />
          </button>
        ) : (
          left
        )}
      </div>
      <div className="m-header-title">
        <div className="m-title">{title}</div>
        {sub && <div className="m-sub">{sub}</div>}
      </div>
      <div className="m-header-side right">{right}</div>
    </header>
  );
}

/** Desktop pages opened from You: a back header over the page, scrolling. */
function SubPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="m-page">
      <MHeader title={title} back="/you" />
      <div className="m-scroll m-sub-page">{children}</div>
    </div>
  );
}
