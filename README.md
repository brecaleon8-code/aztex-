# Aztex

A professional, multi-module crypto trading terminal: **Terminal** (a free-form drawing board plus ready-made layouts), **Discovery** (on-chain scanner, explorer and markets), **Community** and **OTC Desk**, plus **Aztex Studio**, a separate indicator & strategy editor app. It is built from the *Aztex — Build Spec for Claude Code* as a production-structured React + TypeScript app. All market data is mocked by default, and a `MarketDataProvider` seam lets you swap in live data without touching UI code.

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # unit + component tests (Vitest)
npm run test:e2e     # Playwright acceptance tests (builds + previews the app)
npm run build        # typecheck + production build
```

Set `VITE_MARKET_DATA=live` (see `.env.example`) to start on Binance public market data. You can also switch at runtime from the chart's settings menu (right-click the chart, or press **F8**) → **Data feed**. Live mode needs no API keys. If your Chromium is preinstalled somewhere else, point Playwright at it with `PW_CHROMIUM_PATH=/path/to/chrome`.

**Briefing partners?** The `brief/` folder is the know-it-all pack for developers, designers and agencies: the goal and plan, the product, brand guidelines, a developer guide, a marketing guide and a glossary, with logo files, screenshots and PDFs (`npm run brief:pdf` rebuilds them).

## Stack

| Concern | Choice |
| --- | --- |
| Build / framework | Vite + React 18 + TypeScript (strict), React Router |
| State | Zustand domain stores: `useThemeStore`, `useMarketStore`, `useOrderStore`, `usePositionStore`, `useWalletStore`, `useLayoutStore`, plus `useChartStore`, `useDiscoveryStore`, `useCommunityStore`, `useOtcStore`, `useToastStore`. User preferences persist to `localStorage`. |
| Price chart | Hand-rolled SVG (see "Charting decision" below) |
| Simple charts | `recharts` (P/L mountain, dominance ring, comparison lines) |
| Docking | `flexlayout-react` (tiling, splitters, tab stacks, edge docking, maximize, pop-out). See "Docked workspace" below for why. |
| Icons | `lucide-react` |
| Styling | Plain CSS with custom-property theming (`[data-theme]` on `<html>`). "Graphite" visual language: a neutral grayish-black interface where royal green appears only as a deliberate hint (brand mark, active nav/workspace indicators, primary actions, focus rings, selected-row edge, chart entry flag and POC). Bright mint/red stay reserved for P/L direction, and one warm tone marks warnings. Modest 6–8px radii, quiet panel chrome. "Silver" is the separately tuned light theme. |
| Fonts | Inter for everything (variable, self-hosted via Fontsource). Numbers use Inter's tabular figures so prices and sizes line up in columns; `--font-mono` is kept as a token for figures and points at Inter. |
| Tests | Vitest + Testing Library (unit/component), Playwright (acceptance) |

## Fees, partner codes, deposits & Studio

**Fees.** Every fill is charged per tier (`lib/account/fees.ts`):

| Tier | Maker | Taker |
| --- | --- | --- |
| Standard | 0.020% | 0.060% |
| Partner | 0.010% | 0.040% |
| Liquidity Provider | −0.005% (rebate) | 0.030% |

Market and marketable orders, closes, flattens and TWAP slices pay taker; resting limit orders that later fill pay maker. The ticket shows the estimated fee, toasts show the fee or rebate charged, and the Account page tracks fees paid and rebates earned.

**Partner / LP codes** (`lib/account/partnerCodes.ts`, Account page).
- **Format:** `LP-XXXX-XXXX` or `PT-XXXX-XXXX`. An unambiguous alphabet plus a check character means typos are rejected before any lookup.
- **Rules:** each account can redeem a code once, and codes support max uses, expiry and revocation. Revoking the code an account is on returns it to Standard.
- **Issuing:** the "Partner codes" console issues codes.
- **Demo codes:** two codes are pre-seeded so the flow can be tried immediately.
- **⚠ Production:** issuance and redemption must move server-side (signed, permissioned, rate-limited, audited). In this build they run client-side against a mock registry for demonstration only — a client must never be able to grant itself a tier.

**Add crypto** (`app/DepositModal.tsx`, `lib/account/deposit.ts`). The flow goes coin → network → address:
- **Shown for each network:** a QR code, a required memo or destination tag where the network needs one (XRP, ATOM), the minimum deposit, confirmations needed and arrival time, and wrong-network warnings.
- **Supported coins:** USDT and USDC on several networks, plus every listed coin.
- **Crediting:** arrived USDT goes to the trading balance; other coins go to holdings, valued live and convertible to USDT on the Account page.
- **⚠ Addresses are simulated** (derived, not keys) and labelled as such in the UI. Production replaces `depositAddress()` with the custody provider's per-account address API.

**Studio** (`modules/studio`, shipped as its own app — see *Aztex Studio* below).
- **Indicators:** a formula or a JavaScript script, with a live preview, then add them to the chart (they also appear under "My indicators" in the chart's indicator menu).
- **Strategies:** entry and exit rules, direction, TP/SL %, and examples to start from.
- **Backtests:** run instantly on the chosen symbol and timeframe and report net return vs buy & hold, win rate, profit factor, max drawdown, time in market, an equity curve and a trade list.
- **Show on chart:** plots entry and exit markers on the Terminal chart.

## Aztex Studio (separate app)

Studio is its own app, like MetaEditor next to MT5:

- **Separate app.** It has its own HTML entry (`studio.html`, built as a second Vite input), its own bundle and window, and a web-app manifest (`public/studio.webmanifest`, icons in `public/brand/studio-*.png`).
- **Install.** Chrome and Edge can install it as a desktop app with its own icon and taskbar entry. The **Install** button in Studio's toolbar (or File › Install Studio as an app) uses the browser's install prompt.
- **Open from the terminal.** Press **F4**, use the code icon (`</>`) in the app rail, use **Aztex Studio** / **Install Studio as an app…** in the profile menu, use **Open Studio** in the Indicator menu, or use the chart's settings menu.
- **Download page.** `/get-studio` is the download page. Servers answer `/studio` with the app itself.
- **Live sync.** Terminal and Studio share one library through storage (`lib/sync/crossWindow.ts`). An indicator saved in Studio appears in the terminal's Indicator menu immediately, and **Show on chart** brings the terminal window forward.
- **Own backtest symbol.** Studio keeps its own symbol and timeframe for previews and tests (`aztex.studio.market`), so it never moves your chart.

**The editor** (`modules/studio/ide/`) follows MetaEditor's layout, in Aztex's look:

- **Menu and toolbar** in one row: File / Edit / View / Run / Help; **New** (formula indicator, JavaScript indicator, strategy), **Save**, **Run**, **Test**, **ƒx** (insert a function), **Add to chart** / **Show on chart**; the market that previews and tests run on; Install, Terminal and theme.
- **Navigator** (left): your indicators and strategies, and the examples (Keltner, Supertrend, Z-score, Stochastic RSI, Volume pressure, and four strategies). Search narrows everything; hover a document to copy or delete it (delete asks first).
- **Documents in tabs.** A dot marks unsaved changes; closing an unsaved tab offers Save and close / Close without saving / Cancel. Open tabs and their drafts survive a reload (`stores/useStudioUi.ts`), so unsaved work isn't lost.
- **Code editor** (`ide/CodeArea.tsx`): line numbers, colour-coded formulas and JavaScript (`lib/studio/highlight.ts`, unit-tested), the caret's line and any error line highlighted, Tab / Shift+Tab indent, Enter keeps indentation, Ctrl+/ comments script lines. Strategies show two editors: *Enter when* and *Exit when*.
- **Properties** (right): name, language, where it draws (on the price / own pane), colour and script inputs, with a **live preview** of the indicator on the last 160 bars; for strategies, direction, take profit / stop loss, colour and the backtest at a glance.
- **Toolbox** (bottom, resizable): **Problems** (click one to jump to its line and column), **Output** (run summary and `console.log`), **Tester** (stats, equity curve, trades), **Reference** (every function, searchable, with **Insert** at the caret) and **Journal** (saves, runs, tests, chart changes).
- **Status bar:** state (Saved / Unsaved changes / errors / Running, with the pixel X working), caret line and column, language, market, fees, and toggles for the three panes.
- **Welcome tab:** start a formula, a script or a strategy, open your library or an example, and the keyboard shortcuts: **Ctrl+S** save, **F7** (or F5, Ctrl+Enter) run, **Ctrl+F5** test, **Ctrl+/** comment, **F4** back to the terminal.

## Notifications (the bell)

The bell in the top bar collects on-chain activity you asked to hear about. Choose it on **Discovery › Scanner › Notifications**: assets (e.g. BTC only), activity (exchange deposits, withdrawals, wallet transfers, mints & burns, bridges, DeFi, exchange internal), a minimum size and a network, or switch it off. A sentence above the controls says what you'll get ("BTC exchange deposits of $10M or more"). This is separate from what the scanner list shows. The default is exchange deposits and withdrawals of $10M or more.

- A match rings the bell and pops its unread count, on any page. Open it for the list; click a notification to go straight to that transfer: Discovery opens it at the top (what moved, between whom, what the chain shows, what it's often read as) and highlights it in the scanner. It works even after the transfer has left the live feed.
- Mark all read, or open the settings from the bell. Advanced rules (watched wallets, fee spikes, unusual token activity) land in the same bell.
- Notifications are kept across reloads (the last 100). Code: `src/stores/useNotificationStore.ts`, `src/app/shell/NotificationBell.tsx`, matching in `src/app/onchainFeed.ts`.

## Account & profile menu

The Account page (F7) is one calm column: the **portfolio** first, then **fees** and **deposits** side by side (current tier with maker / taker, fees paid and rebates, the partner-code box, and a folded **Compare tiers**; deposit history, or a short empty state with Add crypto). The internal **partner-code console** is folded away at the bottom.

### Portfolio

Everything you hold, valued at the live price (profile menu › **Portfolio**, the search, or `/account#portfolio`):

- **Total value** and its **24h change**, with cash, crypto, money in positions and unrealized P/L. The total is the same number as the wallet in the top bar.
- An **allocation bar**: one part per asset, largest first, the smallest folded into "Other" past six. Hover a part (or a row) to pick it out. Colours follow the asset, not its rank, so prices moving never repaint the others; they are blue, orange, violet, yellow and magenta, never the green / red that mean P/L here, stepped separately for light and dark and checked for colour-blind separation.
- **Every asset**: holding (wallet quantity, and a Long / Short tag for open positions), price, 24h move, value, share and P/L. Cash (USDT) and stablecoins count at $1. P/L covers open positions, and wallet crypto against what it cost when it arrived (deposits now record their price; holdings from before show "—" rather than a guess). **Convert** sells a wallet holding into USDT at the bid; **Trade** opens the asset on the terminal.
- It is also a **window** (Window › Portfolio, the board library or right-click), a compact version for any layout.

Code: `src/lib/account/portfolio.ts` (valuation, 24h change, allocation parts; unit-tested), `src/modules/account/Portfolio.tsx`.

The round icon at the top right opens the profile menu:

- who you are and your equity
- Account & balances (F7) and Add crypto
- Chart settings (Ctrl+,)
- New window, Aztex Studio (F4), Install Studio as an app, Keyboard shortcuts (?)
- **Layout** density: Web / Mobile / Desktop. **Mobile** shows the phone app in a phone frame, with a QR code to open it on your phone.
- **Theme**: System / Dark / Light. System follows the OS setting live.

The wallet (balance, Deposit, Withdraw) is its own menu beside it.

## Phone app

On a phone-sized screen (≤ 760 px wide, or a landscape phone), Aztex becomes a phone app (`src/mobile/`). The phone is the simple side of Aztex: check your money, see what's moving, and buy or sell in a few taps. The data-heavy tools live on the web and desktop. Desktop shows the same app inside a phone frame when the layout is set to **Mobile**.

It borrows what works in consumer finance apps (a big balance with a line you can drag through, an amount pad, swipeable cards) and keeps its own look: calm graphite or paper, one green for actions, and the logo's **pixel X** as the signature. That X is the centre Trade button, the hold-to-confirm fill steps across in pixel blocks, and it assembles cell by cell when an order goes through.

- **Tabs:** Home · Markets · **Trade** (centre button: Buy, Sell, Short, Deposit, Withdraw) · Activity · You.
- **Home:**
  - The portfolio value. Its 24h line shows the account's value through the day; a position only moves it from when it was opened (`valueSeries` in `mobile/pocket.ts`, unit-tested). Drag along the line to read any point.
  - Buy, Sell, Short and Deposit.
  - Your assets with an allocation bar.
  - **What's moving:** swipeable cards for the day's biggest mover, big exchange flows on-chain and important headlines, your coins first (`mobile/signals.ts`).
  - Your watchlist.
  - The eye button hides every amount, for using the app in public. A cash-only account gets a welcome card instead of a flat line.
- **Markets:** search, then Watchlist / All coins / Gainers / Losers, each row with a 24h line and a change badge.
- **Coin page** (`/asset/BTC`):
  - Big price and a line chart with 1H / 1D / 1W / 1M / 1Y. Drag through it to read the price and time at any point.
  - What you hold (value, return, today's move, each position with its stop and target).
  - Key numbers, the coin's latest big on-chain moves, headlines and a short "About".
  - Star to add it to the watchlist; bell for price alerts (±5/10% or any price).
  - Sell / Buy stay at the bottom (Short / Buy when you don't hold the coin); the candle icon opens the **Pro chart**. Its back button steps back to the coin page (or puts the new coin's page in its place if you switched coin), so back buttons never loop.
- **Buying, selling and shorting** (`mobile/sheets/TradeFlow.tsx`):
  - Pick a coin (sell lists only what you hold; with nothing to sell it offers a short instead).
  - Type an amount on the big pad in dollars or coins (⇅ switches), or use $50 / $100 / $500 / Max (25% / 50% / All when selling). It stops you at your cash, at what you hold and at $1 minimum.
  - **Options:** market price or a set price, and for buys and shorts an automatic stop loss and take profit (on by default for shorts).
  - **Review** shows price, amount, fee and the total (for a short, the cash set aside and a plain risk note: you gain if it falls, lose if it rises, and a rise has no ceiling), then **hold to confirm**. Letting go early does nothing.
  - The done screen says what happened in plain words: bought, sold, shorted, part filled, or waiting at your price.
  - Sells close trading positions first, then sell wallet coins at the bid. A short opens a position that gains as the price falls; close it from its row on the coin page (`mobile/pocketTrade.ts`, unit-tested).
- **Activity:** open orders with Cancel, then every trade by day in plain words ("Bought ETH", "Shorted BTC", "Limit buy SOL · Cancelled") with realized P/L on closes. The Alerts tab lists price alerts and on-chain alerts.
- **You:** profile and fee tier, cash and invested, Deposit / Withdraw, Discovery, News, Community, OTC desk, Account and Studio (full screen with a back button), and settings: theme, prices (simulated or live), Pro chart colours and **Add to home screen**.
- **Pro chart** (`/terminal` on a phone), for traders who want it:
  - Candles, timeframe chips and indicator chips.
  - **Touch:** drag to pan, **pinch** to zoom, **long-press** for a crosshair (it stays until you tap).
  - Sheets for symbol search, indicators, drawing tools and chart settings.
  - **Sell | volume | Buy** opens the full order ticket: market / limit / stop, volume stepper, SL / TP, OCO bracket, and a cost / fee / risk / reward preview.
  - Tapping a position (from its coin page) opens its sheet: P/L, R multiple, move SL / TP, or close.
- **Installable.** `public/manifest.webmanifest` and Apple meta tags make it a home-screen app. It opens on Home, runs full screen, and respects notch and home-indicator safe areas.

## Chart tools (TradingView style)

**Drawing toolbar** down the left edge of the chart:

- **Drawing tools:**
  - cross (pan, select, move)
  - trend line (Alt+T)
  - horizontal line (Alt+H)
  - Fib retracement (Alt+F)
  - rectangle
  - brush
  - text
- **Measure.** Drag, or click then click, for Δprice, Δ%, bars and duration.
- **Zoom.** Drag across bars to zoom into them.
- **Magnet.** Snaps points to the candle's open, high, low or close.
- **Lock all drawings.** Locked drawings can't be selected, moved or deleted.
- **Hide all drawings.**
- **Undo** (Ctrl+Z).
- **Remove…** Drawings, indicators, or both.
- **Selecting and moving.** With the cross, click a drawing to select it (handles show). Drag it to move it, or press Del to remove it.
- **Saved per chart.** Drawings are kept per symbol/timeframe and anchored by time. Geometry is in `lib/chart/drawings.ts` (unit-tested).

**Right-click a chart** (`ChartContextMenu.tsx`) to act at the price under the pointer:

- **Copy price**
- **Add alert** (Alt+A). The alert shows as a line with a bell and an axis tag, and fires once with a toast on any page.
- **Buy / Sell at that price** (Alt+Shift+B / Alt+Shift+S). Sized like the ticket, with its TP/SL offsets and bracket setting. Below the market that's a buy **limit** / sell **stop**; above it, a buy **stop** / sell **limit**.
- **Add order** (Shift+T). Loads the ticket with a limit at that price.
- **Reset chart view** (Alt+R)
- **Object tree.** Indicators, drawings, alerts and resting orders, each with show/hide/remove.
- **Remove** indicators, drawings or alerts.
- **Settings…** (colours, theme, data feed).

**Stop entry orders** (`placeStopOrder` in `stores/trading.ts`) rest off-book. Once the price trades through the trigger they go in as market orders. They show on the chart and in Orders & fills, where they can be cancelled.

**Keyboard shortcuts.** Press **?** or use the ⌨ button on the workspace bar for the full sheet (`app/ShortcutsSheet.tsx`). The price-action keys work at the mouse position (`modules/terminal/chart/chartCursor.ts`).

## News & events window

Add it from **Window › News & events**, or open the **Research** template, which links it to the chart in red.

**Pin it to the side of the screen.** The window's ◧ / ◨ buttons move the news out of the layout and onto the left or right edge of the screen, where it stays on every page (Terminal, Discovery, Account…) and across reloads. The panel resizes from its inner edge, swaps sides or collapses to a slim rail from its header, and closes with ×. The profile menu has a **News panel: Off / Left / Right** switch, and the search finds "pin news left / right".

- **Headlines.** A live wire covering crypto, macro, regulation, on-chain and markets news: time, source, headline and symbol tags. Clicking a tag loads that symbol into every window of the link group. **{symbol} only** keeps stories tagged with the linked symbol (a window setting, saved with the layout).
- **Listings & funding strip.** Upcoming listings and funding prints, with countdowns.
- **Calendar.** The economic and crypto calendar, yesterday through the next six days, in UTC:
  - Economic events include CPI, NFP, Fed/ECB/BoE/BoJ decisions and PMIs. Crypto events include options expiries, token unlocks, upgrades and ETF deadlines.
  - Each event shows impact bars, actual, forecast and previous values, and a countdown for anything in the next 24 hours. A "now" line marks the current time.
  - When an event prints, the actual value is coloured **beat/miss** against the forecast (lower-is-better series such as CPI and unemployment are handled). The print also posts to the wire.
- **Alerts.** High-impact events raise a toast 5 minutes before release and again when they print.

**Data.** The wire, events and calendar are **simulated** (`src/lib/news/mockNews.ts`). A demo high-impact release is scheduled a few minutes after load so you can watch one print. The source sits behind a `NewsProvider` interface (`src/lib/news/types.ts`), so a production adapter can plug in a licensed headline socket and an economic-calendar API without UI changes. Feed wiring and alerts live in `src/app/newsFeed.ts`, the window in `src/modules/news/NewsWindow.tsx`; the calendar and feed components in `src/app/NewsDock.tsx` are shared with the phone app.

## Studio scripts (Level 2 indicators)

Power users can write indicators in plain **JavaScript**. In Studio choose **New › JavaScript indicator** (or switch *Language* in Properties), or open one of the examples (Keltner, Supertrend, Z‑score, Stochastic RSI, Volume pressure). A script runs once over the whole candle history and draws with `plot()`. For per-candle logic, use `each((i, prev) => …)`.

```js
const len  = input('Length', 20, { min: 2, max: 200 });   // editable number
const mult = input('ATR mult', 2, { step: 0.25 });
const basis = ta.ema(close, len);
plot(basis, { title: 'Basis', style: 'dashed' });
plot(zip((b, a) => b + mult * a, basis, ta.atr(len)), { title: 'Upper' });
hline(0);  log('bars', n);
```

The full API is listed under *Script reference* in the editor:

- price arrays: `open/high/low/close/volume/time/hl2/hlc3/ohlc4`
- `input`, `plot` (line, dashed or histogram), `hline`, `each`, `zip`, `nz`, `log`
- `ta.*`: sma, ema, rma, wma, stdev, highest, lowest, sum, change, roc, rsi, tr, atr, vwap, crossover, crossunder

**Security model.** No user code is ever evaluated by the page's JavaScript engine. The repo contains no `eval` or `new Function`, and a unit test enforces this.

- **Separate engine.** Scripts run in [QuickJS](https://bellard.org/quickjs/) compiled to **WebAssembly** (`quickjs-emscripten`), inside a dedicated **Web Worker** (`src/lib/script/script.worker.ts`).
- **Nothing to reach.** The VM has its own heap and no DOM, network, storage, timers or host objects. `fetch`, `XMLHttpRequest`, `window` and similar names are simply undefined there. The worker also removes its own network and storage globals as defence in depth.
- **Hard limits per run.** Each run gets a fresh runtime with:
  - a **32 MB memory cap**
  - a **192 KB stack cap**
  - a **1 s CPU interrupt**
  - at most 20k characters of source
  - at most 8 plots, 8 levels, 12 inputs and 50 log lines

  If the worker itself stops answering, the host **terminates and replaces it** (`sandbox.ts`).
- **Data only comes out.** The VM receives plain JSON and returns JSON. The host re-validates everything it gets back: plot shape, lengths, numeric values, colours and string lengths.
- **Scheduling.** On the chart, scripts re-run at most once per second per indicator as live candles stream in. They re-run immediately when the code, the inputs or the symbol change.

Code: `src/lib/script/` holds `engine.ts`, `prelude.ts` (the in-VM API), `templates.ts` and `useScriptRuns.ts`. The editor UI is in `src/modules/studio/ScriptEditor.tsx`. Tests: `engine.test.ts` covers limits, isolation, errors with line numbers and every template, and there is an e2e test.

## Brand

The Aztex logo (`public/brand/aztex-logo.png`) is rebuilt as vectors in `src/app/Logo.tsx`: the pixel-**X** mark in the top bar and the favicon, and the full **wordmark** in Studio and the phone preview. Colours sampled from the artwork:

| Role | Hex | Use |
| --- | --- | --- |
| Brand green | `#1F8A6E` | Outer X cells; the app's single accent (primary actions, active indicators, focus, key levels) |
| Ink | `#16130F` | Letters and X centre on light; light-theme text |
| Paper | `#F4F4F0` | Letters and X centre on dark; light-theme ground |

In the wordmark, the letters and the X's centre cell use `currentColor`, so they flip between ink and paper with the theme. The green cells stay fixed.

## Layout

```
src/
  app/            App root, routing, news panel, gas ticker, market / on-chain / news feed wiring, Studio chart requests
    shell/        top bar + the one search field (searchCommands.tsx), app rail, workspace tab strip, status row
  workspace/      docked workspace: model, templates, LayoutRepository, link groups, dock host, window registry
  mobile/         phone app: shell + tabs, Home/Markets/coin page/Activity/You, trade flow, Pro chart, sheets, phone preview
  modules/
    terminal/     chart/ (PriceChart, toolbar, indicator menu), order book, ticket, positions, P/L, command parser; windows/ (Monitor, Quote, Chart, Blotter, …)
    news/         News & events window
    discovery/    Discovery page (Scanner · Explorer · Markets), scanner feed, filters, notification settings, market share, comparison
    community/    identity (X handle, friend code), contacts, chat with trade chips, forum
    otc/          RFQ with countdown, desks, blotter
    studio/       Studio editor (ide/: Navigator, tabs, code editor, Properties, Toolbox) + the /get-studio download page
  studio/         Aztex Studio app shell (separate entry: studio.html), install prompt
  components/ui/  Panel, Segmented, NumericField, Toasts, DenseTable
  lib/
    indicators/   sma, ema, bollinger, rsi (Wilder), macd, formula tokenizer/parser/evaluator, compute
    chart/        heikin-ashi, viewport (zoom + pixel-accumulator pan), scales, fib, flag paths
    trading/      P/L math, TP/SL suggestions, position sizing, CLI grammar
    mock/         every mock generator, isolated (assets, candles, order book, OTC, gas, community)
    data/         MarketDataProvider interface, MockProvider, LiveProvider (Binance), reconnecting socket, batcher
  stores/         Zustand stores + cross-store trading actions (place/close/flatten/fills)
  types/          domain types (§9)
```

## How the spec maps to code

- **Theming (§3).** `styles/tokens.css` defines both palettes. The spec's original look was replaced by an institutional terminal design (see Styling above). Light mode has its own near-invisible `--shadow`. P/L colors are literal hex in the Appearance store and are mirrored to `--bull/--bear/--profit/--loss`. The categorical palette is fixed in `useThemeStore.CATEGORICAL`.
- **Terminal (§4).**
  - Panels can be dragged by their header and reflow via flexbox `order`. The order persists, and there's a "Reset layout" button.
  - Clicking an order-book row sets the ticket's limit price and switches the ticket to Limit.
  - TP/SL use `NumericField`, which only ever commits finite numbers. "Reset to suggested" applies ±3.2% / ±1.6%.
  - Placing an order goes through three stages: about 450 ms placing, 1.4 s placed, then a toast.
  - Closing a position fades and shrinks the row, then settles the result into the wallet.
  - Limit orders that can't fill immediately rest as working orders and fill when price crosses them.
  - Commands (`buy 0.1 btc`, `close all`, `theme light`, `help`…) run from the top search field; the old bottom command bar is gone.
- **Chart (§5).**
  - The SVG is sized to the measured pixel box with a `ResizeObserver`; there is no stretched `viewBox`.
  - Five render modes, including a proper Heikin-Ashi calculation.
  - Viewport is `{visibleCount, viewEnd}` over a history of 320 or more candles. Indicators are computed on the full real-OHLC series and then windowed.
  - Zoom works with the wheel or the +/− buttons (×0.83 / ×1.2, clamped). Pan uses a pixel accumulator. A "Jump to live" pill appears when you're viewing history. The chart height is resizable, and the chart can be maximized.
  - `user-select: none` is set on the chart and on draggable headers.
  - Other features:
    - crosshair with axis tags
    - OHLCV readout
    - flag-shaped Entry/TP/SL tags; a live position's levels take priority over the ticket's draft levels
    - oscillator panes
    - safe formula language
    - drawing tools anchored to (index, price), cleared when you switch symbols
- **Discovery (§6).** Market share and comparison live on Discovery › Markets (selection shared between the dominance ring and the table; up to 5 normalized % lines). The scanner is the on-chain engine's, with filters and notifications (see Discovery above).
- **Community (§7).**
  - You can link and unlink an X handle (with a verified badge). Each user gets a friend code with copy-to-clipboard, and contacts can only be added by code.
  - The chat can carry trade-chip messages, and the mock counterparties reply with their own setups.
  - The forum supports posts with live P/L trade chips, likes, comment counts and sharing.
- **OTC & Appearance (§8).** Quotes count down for 15 s, and Accept is disabled once a quote expires. Accepted quotes land in a blotter. Colours are set from the chart's right-click settings menu (four pickers, palettes and reset); the chart itself is the live preview.
- **Data seam (§9).** UI code depends only on `MarketDataProvider`. `MockProvider` drives the simulated market. `LiveProvider` implements the same interface against Binance's public market-data endpoints:
  - REST klines for history
  - combined WebSocket streams for `@ticker`, `@kline_<tf>` and `@depth20@100ms`
  - exponential-backoff reconnect
  - render-rate batching (tickers about 4 Hz, candles about 15 Hz, book about 10 Hz)

  Symbol mapping such as MATIC→POL is isolated in the provider.

## Order flow & execution (beyond the original spec)

| Feature | Where | Notes |
| --- | --- | --- |
| Time & Sales tape | `terminal/TimeSales.tsx` | Aggressor-side prints; prints above the 95th percentile of notional are flagged ◆. Live: Binance `@aggTrade`. |
| Order-flow stats | `terminal/OrderFlow.tsx` | Buy/sell volume, delta, buy %, trades/s, tape VWAP, largest print, book imbalance and spread (bp) over 30s/1m/5m, plus a session cumulative-delta trace. |
| CVD indicator | `lib/orderflow`, chart pane | Uses real tape delta for candles the session observed, otherwise a bar estimate (volume × body / range). |
| Volume profile (VP) | chart overlay | Volume-by-price for the visible window, with POC and a 70% value area (VAH/VAL). |
| Session VWAP | chart overlay | Resets each UTC day. |
| Depth chart / liquidity heatmap | DOM panel tabs | Cumulative bid/ask curves; Bookmap-style heatmap of resting size over time with the mid traced. The simulated book has persistent liquidity walls. |
| TWAP execution | ticket → Execution | Splits the parent order into equal child market orders over the chosen duration, averaging into one position. Progress, average price, cancel, and slippage vs arrival are reported on completion. |
| News wire | `terminal/News.tsx` | Simulated headlines; filter to the selected symbol. |

**Pro workflow.**
- **Search** (`/` or ⌘K / Ctrl K, the field in the top bar): fuzzy-jump to any symbol, page, workspace or panel, switch timeframe or chart style, toggle the volume profile or theme, change the data source, pin the news, or flatten positions.
- **Watchlist** rows carry a 24h sparkline (real 15m history from the active provider) and a 24h change pill, with bid/ask under the last price.
- **Chart**: symbol watermark, a countdown to the forming candle's close under the last-price tag, resting limit orders drawn as labelled lines, and 24h high/low/volume in the header on wide screens.
- **Order ticket** shows pre-trade risk: max loss at SL, target at TP, reward-to-risk ratio and risk as a % of equity (flagged above 2%).
- **Order book** de-emphasises leading digits so the moving ones stand out, and marks levels where you have a resting order.
- **Positions** show P/L in R multiples (relative to the entry→stop distance) and time in trade.

**Fits the screen.** On desktop widths the Terminal is sized to the window rather than being a long page:

- The panels share the visible height: a main row (watchlist, chart, ticket, book…) and a bottom row (positions, orders & fills). Each panel scrolls inside itself, so the page itself doesn't scroll.
- The chart fills its panel, and indicator panes shrink on short screens so the whole chart is always visible.
- The order book shows as many levels as fit.
- The ticket's Buy/Sell button stays pinned in view.
- Drag the chart's bottom edge to trade height between the chart row and the bottom row; double-click it to reset.
- **Maximize** makes the chart fill exactly one screen.
- If more panels are switched on than fit side by side, they continue in rows below.
- Narrow windows and the Mobile preview keep a normal scrolling stack.
- The layout logic is in `lib/layout/fit.ts` (unit-tested).

**Workspaces.** The Terminal shows a curated set of panels per workspace so it stays data-rich without being overwhelming: **Trade** (watchlist, chart, ticket, order book, positions, orders & fills), **Order flow** (chart, book/heatmap, tape, flow stats, ticket) and **Monitor** (watchlist, positions, P/L, news). Each workspace keeps its own layout, and panels can be added or removed with **Panels**.

Keyboard: **F1, F2, F5–F7** switch pages; **F4** opens Aztex Studio; **F8** or **Ctrl+,** opens chart settings; **/** or **Ctrl/⌘ K** focuses the search field (symbols, windows, pages, actions and commands); **?** lists every shortcut. Panel function codes (GP, DOM, T&S…) appear in the dense **Desktop** platform mode.

## Indicator quick edit (on the chart)

Edit any indicator on the chart without opening Studio:

- **Open the editor** by clicking an indicator's chip in the chart toolbar, or the ⚙ on an indicator pane's label. A popover opens.
- **Changes apply live:**
  - length, std-dev, fast/slow/signal
  - source (close, open, high, low, hl2, hlc3, ohlc4)
  - RSI overbought/oversold levels
  - colour and line width
  - on-price vs own-pane for custom indicators
- **Formulas** apply as soon as they parse. While you type, the chart keeps the last valid formula and shows the error inline.
- **Scripts** show their `input()` settings as steppers that update the chart live. **Edit code** opens the code editor with Run and **Apply to chart**.
- **Popover actions:** Hide/Show (also the 👁 on the chip), Duplicate, Reset to defaults, Remove. Custom and script indicators can also **Save / Update library**, which writes the chart's version back to Studio, or open the full Studio editor.
- **Closing:** Esc or clicking outside.

## Renko, footprint & order-book profile

Pick a style from the chart's mode menu (or the search):

- **Renko.** Bricks are built from closes in the classic way:
  - A brick prints when the close moves one full box beyond the last brick, so a reversal needs two boxes.
  - Bricks sit on a fixed price grid.
  - Wicks show how far price ran against a brick while it was forming.
  - The box size is **automatic (ATR 14, rounded to 1/2/2.5/5 × 10ⁿ)** or a fixed value typed in the **Box** field.
  - Dashed lines mark the price that prints the next brick up or down.
  - Indicators, strategy signals and the volume profile all run on the brick series.
- **Footprint.** Shows sell × buy (bid × ask aggressor) volume per price row inside each bar:
  - Cells are shaded by delta, the most-traded row (POC) is outlined, and diagonal 3:1 imbalances are bolded.
  - **Total vol** and **Delta vol** rows sit underneath.
  - Bars are built from the live trade tape (`useFootprintStore`, ~1 bp ticks re-binned to readable rows as you zoom).
  - Bars from before the session started have no tape, so they are **estimated from OHLCV and marked as such**. A “live tape →” marker shows where real data begins.
  - Zoom in to 90 bars or fewer to see cells.
- **OB profile** (toolbar **OB** button). Resting order-book size at each level is drawn against the price axis, and outsized levels (walls) are labelled.

## Advanced order execution

The ticket prices every order against the **visible order book** before you send it, using the same model the order router fills with (`lib/trading/execution.ts`):

- **Pre-trade box:**
  - estimated average price and worst price
  - number of book levels swept, with mini depth bars showing what the order consumes
  - slippage vs the touch and impact vs mid, in bp
  - spread
  - maker/taker fee for your tier (mixed when part rests)
  - warnings and rejects, explained in plain language
- **Time in force** on limits:
  - **GTC** — the unfilled part rests on the book.
  - **IOC** — fill what you can now and cancel the rest.
  - **FOK** — fill completely now or not at all (otherwise rejected before sending).
- **Post-only.** Maker-only: an order that would cross is rejected. It forces GTC, as on most venues.
- **Market slippage limit** (bp from the touch). The part beyond it is cancelled.
- **Reduce-only:**
  - Closes opposite exposure oldest-first and never opens or flips a position.
  - It is sized as **% of the open position** (25/50/75/100) and clamped to what's open.
- **Bracket TP/SL.** Take-profit (limit, maker) and stop-loss (stop-market, taker) go out as live **one-cancels-other** exit orders. With the bracket off, TP/SL are alert levels only.
- **Orders & fills blotter** (Trade workspace):
  - **Open** — working limits and armed bracket legs, each cancellable.
  - **Orders** — full lifecycle: working → partially filled → filled / cancelled / rejected, with reasons, TIF/PO/RO/OCO flags, average fill and slippage vs the mid at send time.
  - **Fills** — price, qty, maker (M) or taker (T), fee; prices modelled beyond the visible book are marked ~.
  - **Quality** — TCA: average slippage vs arrival, implementation shortfall (slippage + fees), net fees, maker share, fill rate.
- **Book views.** The depth chart marks where the ticket's order would sweep to, and ladder levels it would take are highlighted.

Large orders can exceed the visible book (14–20 levels). In that case the tail is priced by extending the book's average level size and spacing, and is clearly flagged as an estimate. Real venues match against far deeper books.

## Discovery (F2): scanner, explorer and markets

Data & Discovery and On-chain are one section with three tabs (old `/onchain` links still land in the right place):

- **Scanner** (default): large on-chain transfers as they happen, one line each (when, what kind, how much, from → to, network); click a row for the addresses, what the chain shows and what it's often read as, a link to the transaction, and "notify me when this sender moves funds". Filter by **assets**, **activity**, **size** and **network** with chips (remembered). Above it: the last hour's deposits, withdrawals, net flow and $10M+ moves; beside it: **Notifications** (see the bell) and the exchange-netflow chart.
- **Explorer**: look up any transaction, wallet, block, token or contract (details below), with the advanced alert rules and network fees.
- **Markets**: dominance (market share) and relative performance (comparison).

The scanner is one engine (`src/lib/onchain`, filters in `scanFilter.ts`, unit-tested); the old separate Discovery mock scanner is gone.

### Explorer and on-chain data

- **Networks:** Ethereum, Bitcoin, Solana, Arbitrum One, Base, Polygon PoS, BNB Smart Chain and Tron. Each declares what it supports; Bitcoin, for example, has no token contracts.
- **Search** recognises what you paste:
  - EVM / Bitcoin / Tron transaction hashes and Solana signatures
  - EVM, Bitcoin (bech32 and legacy), Solana and Tron addresses
  - block heights and Bitcoin block hashes
  - token symbols and names
- **Result views:**
  - **Transactions** — status, block, confirmations, value, fee, gas, decoded method and ERC-20 / SPL transfers, plus Bitcoin inputs and outputs.
  - **Wallets and contracts** — native and token balances, activity, contract standard and supported reads. EVM addresses also show **balances across every EVM chain**.
  - **Blocks** — with prev/next stepping.
  - **Tokens** — supply, holders, and **holder concentration**: top-10 share, HHI, holders needed for 50%, and share held on exchanges, shown *where the data source provides holder lists*.
  - Every view links to the chain's block explorer.
- **Whale & exchange flows.** Each large transfer is classified from labelled wallets as exchange inflow, exchange outflow, exchange-internal, mint, bridge, DeFi, or wallet → wallet.
  - What the chain shows (**observed**) is kept visibly separate from what it is often taken to mean (**inferred**). For example: *“a deposit is not a sale”*, *“a withdrawal is not a purchase”*.
  - The panel also shows last-hour inflow/outflow/net, stablecoin mints, an exchange-netflow chart, and network fees vs their rolling median.
- **Advanced alerts** fire on any page, into the bell and the alert log. There are four rule types:
  - **watched wallet moves funds** (direction, minimum size)
  - **large transfer** (asset, network, minimum size, exchange flows only)
  - **network fee spike** (an absolute level, or a % above the rolling median, with a cooldown)
  - **unusual token activity** (transfers or volume per minute, *n*σ above an EWMA baseline after warm-up)

  Bell icons on wallets, transfers, fees and tokens create rules in one click. You can label any address; your labels override the built-in ones.

**Data sources — read this.** There are two modes:

- **Simulated** (the default) is deterministic simulated chain data, and is labelled as such everywhere. Token metadata and contract addresses are real; balances, supplies, holder lists and flows are not.
- **Live RPC · beta** sends *searches* to public endpoints with no API keys: EVM JSON-RPC (publicnode), mempool.space for Bitcoin, and Solana mainnet RPC. You get real transactions, balances, blocks, ERC-20 metadata and supply, balances of well-known tokens, decoded transfers, Solana token supply and largest holder accounts.
  - Public RPC can't list a wallet's full history or EVM holder lists — the UI says so. Those need an indexer such as Etherscan, Covalent or a self-hosted one.
  - Tron needs an API key and stays simulated.
  - The whale/flow stream and alerts remain simulated in both modes. Production replaces `startOnchainFeed` with an indexer or mempool socket pushing the same `ChainTransfer` / `FeeSample` shapes.
  - The live adapters are unit-tested against the documented response formats, but **could not be exercised against the real endpoints from the build sandbox** (outbound network blocked). Expect to verify them on first run.
- The built-in label list is deliberately tiny: a few widely published exchange wallets. A maintained label provider is a production dependency.

## Charting decision

The spec suggests comparing a hand-rolled renderer with TradingView's `lightweight-charts`. This build keeps the **hand-rolled SVG**:

- The custom formula overlays, oscillator panes, data-anchored drawing tools, flag-shaped level tags and the accumulator pan are all first-class here.
- With `lightweight-charts`, most of those would need custom primitives bolted on.

The renderer is split so a swap stays contained. The pure math lives in `lib/chart` and is unit-tested, and the rendering is isolated in `modules/terminal/chart/PriceChart.tsx`. If profiling shows SVG node counts becoming a problem (very large `visibleCount`), the next step is to move candle bodies to a `<canvas>` layer and keep overlays in SVG.

## Status by phase

| Phase | Status |
| --- | --- |
| 1. Core Terminal (mock) | Done. Acceptance is covered by `e2e/acceptance.spec.ts`. |
| 2. Data & Discovery | Done; merged with On-chain into one Discovery section. Filters and notification settings persist to `localStorage`. |
| 3. Community | Done, client-side mock (no backend). |
| 4. OTC + Appearance | Done. Expiry is tested with Playwright's clock. Appearance now lives in the chart's right-click menu. |
| 5. Real data | `LiveProvider` (Binance) is implemented and unit-tested against a fake WebSocket and fetch. It has **not** been run against the live venue from the build environment, whose network policy blocks Binance. Verify it locally with `VITE_MARKET_DATA=live npm run dev`. |

### Known limitations / next steps

- **Order book depth.** The live order book uses Binance's partial-depth snapshots (top 20). A full L2 diff stream with local book maintenance is the next step if deeper books are needed. The UI contract (snapshots) stays the same either way.
- **Quote statistics under the mock feed.** 52-week range, period returns, volatility and volume come from simulated daily candles (a seeded random walk scaled to each coin's volatility), so they are illustrative until the live feed is on. Market cap uses a fixed circulating supply per coin.
- **Mock-only areas.** Wallet, OTC quotes, the on-chain stream behind the scanner and notifications, dominance and community are mocks behind clear seams (`lib/mock/*`, `lib/onchain/sim.ts`, `app/onchainFeed.ts`). Each needs its own backend, as §6–§9 describe. **Wallet and custody must get a dedicated security review. Nothing in the mock wallet is safe for real funds.**
- **Fills.** Positions are spot-like at 1×: opening a position reserves its full notional. The mock fills market orders at the bid or ask with no slippage model.
- **Phone app offline / push.** The phone app installs to the home screen but has no service worker yet, so it needs a connection and can't send push notifications while closed. Price and on-chain alerts fire while it's open.
