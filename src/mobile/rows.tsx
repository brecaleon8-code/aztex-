import { useNavigate } from 'react-router-dom';
import { useMarketStore } from '@/stores/useMarketStore';
import { useSpark } from '@/modules/terminal/useSpark';
import { CoinIcon, Sparkline, Change } from './ui';
import { priceUsd } from './pocket';

/** A coin in a list: tile, name, the day's line, price and change. Tap for its page. */
export function MarketRow({ symbol, onPick, testId }: { symbol: string; onPick?: (symbol: string) => void; testId?: string }) {
  const a = useMarketStore((s) => s.assets[symbol]);
  const spark = useSpark(symbol);
  const navigate = useNavigate();
  if (!a) return null;
  return (
    <li>
      <button className="m-coinrow" onClick={() => (onPick ? onPick(symbol) : navigate(`/asset/${symbol}`))} data-testid={testId ?? `m-market-${symbol}`}>
        <CoinIcon symbol={symbol} />
        <span className="m-coinrow-name">
          <b>{a.name}</b>
          <span>{symbol}</span>
        </span>
        <Sparkline values={spark.values} />
        <span className="m-coinrow-right">
          <b className="num">{priceUsd(a.price)}</b>
          <Change pct={a.change24h} pill />
        </span>
      </button>
    </li>
  );
}
