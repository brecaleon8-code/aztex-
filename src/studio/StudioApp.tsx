import { useEffect } from 'react';
import { ThemeSync } from '@/app/ThemeSync';
import { startMarketFeed } from '@/app/marketFeed';
import { Toasts } from '@/components/ui/Toasts';
import { StudioIde } from '@/modules/studio/ide/StudioIde';
import { syncAcrossWindows } from '@/lib/sync/crossWindow';
import { useStudioStore } from '@/stores/useStudioStore';
import { useChartStore } from '@/stores/useChartStore';
import { useThemeStore } from '@/stores/useThemeStore';
import { useFeeStore } from '@/stores/useFeeStore';
import '@/app/app.css';
import './studio-app.css';

/**
 * Aztex Studio: the indicator and strategy editor as its own app (window, bundle and install
 * manifest), the way MetaEditor sits next to MT5. It shares the terminal's library through
 * storage, so whatever you save here appears in the terminal at once.
 */
export function StudioApp() {
  useEffect(() => startMarketFeed(), []);
  useEffect(() => {
    return syncAcrossWindows([useStudioStore, useChartStore, useThemeStore, useFeeStore]);
  }, []);
  useEffect(() => {
    document.title = 'Aztex Studio';
  }, []);
  return (
    <div className="studio-app">
      <ThemeSync />
      <h1 className="sr-only">Aztex Studio</h1>
      <StudioIde />
      <Toasts />
    </div>
  );
}
