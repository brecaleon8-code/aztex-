/**
 * The functions and data both Studio languages offer: one list for the ƒx insert menu and the
 * Reference tab. `insert` is what lands at the caret (a working example, ready to tweak).
 */
export interface RefEntry {
  lang: 'formula' | 'script';
  group: string;
  sig: string;
  doc: string;
  insert: string;
}

const F = (group: string, sig: string, doc: string, insert: string): RefEntry => ({ lang: 'formula', group, sig, doc, insert });
const S = (group: string, sig: string, doc: string, insert: string): RefEntry => ({ lang: 'script', group, sig, doc, insert });

export const FUNCTION_LIST: RefEntry[] = [
  F('Averages', 'sma(series, n)', 'Simple moving average over the last n bars.', 'sma(close, 20)'),
  F('Averages', 'ema(series, n)', 'Exponential moving average: recent bars count more.', 'ema(close, 20)'),
  F('Momentum', 'rsi(series, n)', 'Relative strength index, 0 to 100.', 'rsi(close, 14)'),
  F('Range', 'highest(series, n)', 'Highest value of the last n bars.', 'highest(high, 20)'),
  F('Range', 'lowest(series, n)', 'Lowest value of the last n bars.', 'lowest(low, 20)'),
  F('History', 'prev(series, n)', 'The value n bars ago.', 'prev(close, 1)'),
  F('Signals', 'cross_over(a, b)', 'True on the bar where a crosses above b.', 'cross_over(ema(close, 9), ema(close, 21))'),
  F('Signals', 'cross_under(a, b)', 'True on the bar where a crosses below b.', 'cross_under(ema(close, 9), ema(close, 21))'),
  F('Maths', 'min(a, b) · max(a, b)', 'The smaller or larger of two values, bar by bar.', 'max(close, open)'),
  F('Maths', 'abs(x)', 'Size without the sign.', 'abs(close - open)'),
  F('Data', 'open high low close volume', 'Each bar’s prices and traded volume.', 'close'),
  F('Logic', 'and · or · not · > < >= <= == !=', 'Combine and compare. A rule fires when it’s true (non-zero).', ' and '),

  S('Data', 'open high low close volume time', 'Arrays, one value per candle, oldest first.', 'close'),
  S('Data', 'hl2 hlc3 ohlc4 · n', 'Typical prices, and the number of candles.', 'hlc3'),
  S('Drawing', 'input(name, default, {min, max, step})', 'A number you can tune here and on each chart.', 'input("Length", 20, { min: 1 })'),
  S('Drawing', 'plot(series, {title, color, style})', "Draw a series. style: 'line', 'dashed' or 'histogram'. Up to 8.", 'plot()'),
  S('Drawing', 'hline(value, {title})', 'A horizontal level, like 70 and 30. Up to 8.', 'hline(0)'),
  S('Building', 'each((i, prev) => value)', 'Work out a value per candle, oldest to newest.', 'each((i) => close[i] - open[i])'),
  S('Building', 'zip((a, b, …) => value, s1, s2, …)', 'Combine series bar by bar; a null input gives null.', 'zip((a, b) => a - b, close, open)'),
  S('Averages', 'ta.sma / ema / rma / wma(series, n)', 'Moving averages. The first n − 1 bars are null.', 'ta.ema(close, 20)'),
  S('Statistics', 'ta.stdev / highest / lowest / sum(series, n)', 'Rolling statistics over n bars.', 'ta.stdev(close, 20)'),
  S('Momentum', 'ta.rsi(series, n) · ta.change / ta.roc(series, n)', 'Momentum: RSI, change and rate of change.', 'ta.rsi(close, 14)'),
  S('Range', 'ta.atr(n) · ta.tr() · ta.vwap()', 'True range, its average, and volume-weighted price.', 'ta.atr(14)'),
  S('Signals', 'ta.crossover / ta.crossunder(a, b)', 'True on the bar a crosses b (plots as 1 or 0).', 'ta.crossover(ta.ema(close, 9), ta.ema(close, 21))'),
  S('Helpers', 'nz(x, d) · na', 'Swap a missing value for d (0 by default) · the missing value.', 'nz()'),
  S('Helpers', 'console.log(…)', 'Print to the Output tab (up to 50 lines).', 'console.log()'),
];
