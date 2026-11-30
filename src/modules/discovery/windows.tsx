import { ScannerFeed } from './ScannerFeed';
import './discovery.css';

export { MarketShare as MarketShareWindow } from './MarketShare';
export { ComparisonChart as ComparisonWindow } from './ComparisonChart';
export { CurrencySearch as SearchWindow } from './CurrencySearch';

/** The scanner as a window: filters and notification settings tucked into the toolbar. */
export function ScannerWindow() {
  return <ScannerFeed compact />;
}
