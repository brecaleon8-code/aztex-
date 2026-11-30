import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { FlowKind } from '@/lib/onchain/flows';
import type { NetworkId } from '@/lib/onchain/types';
import { uid } from '@/lib/format';

export const MAX_NOTIFICATIONS = 100;

/** Enough of an on-chain transfer to show it even after it has scrolled out of the live feed. */
export interface TransferSnap {
  id: string;
  network: NetworkId;
  hash: string;
  time: number;
  symbol: string;
  amount: number;
  usd: number;
  from: string;
  to: string;
  fromName: string | null;
  toName: string | null;
  kind: FlowKind;
  observed: string;
  inferred: string | null;
}

export interface AppNotification {
  id: string;
  /** A matching transfer, or another on-chain alert (fee spike, unusual activity, watched wallet). */
  kind: 'transfer' | 'onchain';
  title: string;
  detail: string;
  time: number;
  read: boolean;
  /** Where clicking it goes. */
  href: string;
  transfer?: TransferSnap;
}

interface NotificationState {
  items: AppNotification[];
  add: (n: Omit<AppNotification, 'id' | 'read'>) => void;
  markRead: (id: string) => void;
  markAllRead: () => void;
  clear: () => void;
}

/** The bell's inbox: newest first, kept across reloads. */
export const useNotificationStore = create<NotificationState>()(
  persist(
    (set) => ({
      items: [],
      add: (n) => set((s) => ({ items: [{ ...n, id: uid('ntf_'), read: false }, ...s.items].slice(0, MAX_NOTIFICATIONS) })),
      markRead: (id) => set((s) => ({ items: s.items.map((n) => (n.id === id && !n.read ? { ...n, read: true } : n)) })),
      markAllRead: () => set((s) => (s.items.some((n) => !n.read) ? { items: s.items.map((n) => (n.read ? n : { ...n, read: true })) } : s)),
      clear: () => set({ items: [] }),
    }),
    { name: 'aztex.notifications', version: 1 },
  ),
);

export const transferHref = (id: string) => `/discovery?transfer=${encodeURIComponent(id)}`;
