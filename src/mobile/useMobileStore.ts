import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Side } from '@/types';

/** Sheets and overlays of the phone app. One at a time. */
export type MobileSheet =
  /** Buy, sell or short in a few taps: amount pad, review, hold to confirm. No symbol: pick one first. */
  | { kind: 'trade'; side: 'buy' | 'sell' | 'short'; symbol?: string }
  /** The centre tab button: buy, sell, short, deposit, withdraw. */
  | { kind: 'actions' }
  /** Price alert for a coin. */
  | { kind: 'alert'; symbol: string }
  /** The full order ticket (market / limit / stop, SL / TP), from the pro chart. */
  | { kind: 'order'; side?: Side; type?: 'market' | 'limit' | 'stop'; price?: number; symbol?: string }
  | { kind: 'position'; id: string }
  | { kind: 'symbol'; purpose: 'chart' }
  | { kind: 'indicators' }
  | { kind: 'tools' }
  | { kind: 'chart-settings' };

interface MobileState {
  sheet: MobileSheet | null;
  open: (s: MobileSheet) => void;
  close: () => void;
  /** Balances shown as •••• (for using the app in public). */
  hideAmounts: boolean;
  toggleHideAmounts: () => void;
}

export const useMobileStore = create<MobileState>()(
  persist(
    (set) => ({
      sheet: null,
      open: (sheet) => set({ sheet }),
      close: () => set({ sheet: null }),
      hideAmounts: false,
      toggleHideAmounts: () => set((s) => ({ hideAmounts: !s.hideAmounts })),
    }),
    {
      name: 'aztex.mobile',
      version: 3,
      partialize: (s) => ({ hideAmounts: s.hideAmounts }),
      // v1–2 kept the MT5 quotes layout, which the phone app no longer has.
      migrate: () => ({ hideAmounts: false }) as unknown as MobileState,
    },
  ),
);
