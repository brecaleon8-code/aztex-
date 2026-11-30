import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { CATEGORICAL } from './useThemeStore';

export const MAX_COMPARE = 5;

interface DiscoveryState {
  /** Shared selection across the dominance ring, breakdown table and search. */
  highlighted: string | null;
  comparison: { symbol: string; color: string }[];
  highlight: (s: string | null) => void;
  toggleCompare: (s: string) => void;
}

/**
 * Discovery's market views: which coin is highlighted in market share, and which are compared.
 * (On-chain activity, its filters and notifications live in the on-chain and scanner stores.)
 */
export const useDiscoveryStore = create<DiscoveryState>()(
  persist(
    (set) => ({
      highlighted: null,
      comparison: [
        { symbol: 'BTC', color: CATEGORICAL[0] },
        { symbol: 'ETH', color: CATEGORICAL[1] },
        { symbol: 'SOL', color: CATEGORICAL[2] },
      ],
      highlight: (highlighted) => set({ highlighted }),
      toggleCompare: (symbol) =>
        set((s) => {
          if (s.comparison.some((c) => c.symbol === symbol)) return { comparison: s.comparison.filter((c) => c.symbol !== symbol) };
          if (s.comparison.length >= MAX_COMPARE) return s;
          const used = new Set(s.comparison.map((c) => c.color));
          const color = CATEGORICAL.find((c) => !used.has(c)) ?? CATEGORICAL[0];
          return { comparison: [...s.comparison, { symbol, color }] };
        }),
    }),
    { name: 'aztex.discovery', version: 2, migrate: (s) => ({ comparison: (s as { comparison?: DiscoveryState['comparison'] }).comparison }) as DiscoveryState, partialize: (s) => ({ comparison: s.comparison }) },
  ),
);
