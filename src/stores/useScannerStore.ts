import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_NOTIFY, DEFAULT_VIEW, type ScanFilter } from '@/lib/onchain/scanFilter';

interface ScannerState {
  /** What the scanner list shows. */
  view: ScanFilter;
  /** What raises a notification (the bell), independent of what the list shows. */
  notify: ScanFilter & { enabled: boolean };
  setView: (p: Partial<ScanFilter>) => void;
  setNotify: (p: Partial<ScanFilter & { enabled: boolean }>) => void;
}

export const useScannerStore = create<ScannerState>()(
  persist(
    (set) => ({
      view: DEFAULT_VIEW,
      notify: { ...DEFAULT_NOTIFY, enabled: true },
      setView: (p) => set((s) => ({ view: { ...s.view, ...p } })),
      setNotify: (p) => set((s) => ({ notify: { ...s.notify, ...p } })),
    }),
    { name: 'aztex.scanner', version: 1 },
  ),
);
