# 02 — The product

This is the product as it exists today. Everything described here is built and working, on simulated market data unless it says otherwise. The section at the end lists exactly what’s real and what isn’t.

![The Aztex terminal](assets/screenshots/terminal.jpg)

## Terminal — the trader’s own screen

The terminal’s first tab is a **plain board**. Traders right-click it (or open the window library) and add the windows they want, then move and resize them anywhere. The board snaps windows into tidy lines, never scrolls, and remembers every layout. Ready-made layouts (Monitoring, Trading) sit in tabs beside it.

**18 windows:** Monitor (watchlists and market overview), Quote, Chart, Order book, Time & sales, Order flow, Order ticket, Blotter (positions and orders), P/L, Portfolio, OTC desk, News & events, Comparison, Market share, Scanner, Currency search, Messages and Forum.

Highlights:
- **Linked windows:** windows in the same colour group follow one symbol. Click a coin in the watchlist and the chart, order book and ticket all switch.
- **Professional charting:** candles, Heikin-Ashi, bars, line, area, Renko and footprint; indicators, drawing tools and volume profile. Chart settings change to suit the chart type.
- **Order tools:** market, limit and stop orders, bracket take-profit and stop-loss, risk-based sizing, TWAP (splitting a big order over time), one-click close and flatten.
- **One search bar:** symbols, windows, pages, settings and typed commands (for example `buy 0.1 btc`), from `/` or Ctrl K.
- **Fee tracker:** network fees on Ethereum, Bitcoin and Solana in the top bar, flagged when a network is busy, plus the trading fees you’ve paid today.
- **News:** a headline wire and an economic calendar, as a window or pinned to the left or right of the screen.

![Building a board](assets/screenshots/board.jpg)

## Discovery — on-chain activity, as it happens

- **Scanner:** large transfers across Ethereum, Bitcoin, Solana, Arbitrum, Base, Polygon, BNB Chain and Tron, one line each, filtered by coin, activity (exchange deposits, withdrawals, wallet transfers, mints and burns, bridges, DeFi) and size.
- **Notifications:** choose what you want to hear about, for example “BTC exchange deposits of $10M or more”. Matches ring the bell, and clicking one opens that exact transfer.
- **Explorer:** look up any transaction, wallet, block or token. Advanced alerts cover wallets, fees and unusual activity.
- **Markets:** market share by coin and relative performance.

![Discovery](assets/screenshots/discovery.jpg)

## Studio — strategies, tested

Studio is a separate app that installs on the desktop and stays in sync with the terminal.
- **Indicators:** write them as formulas or as sandboxed scripts, with a live preview.
- **Strategies:** set entry and exit rules, take-profit and stop-loss, then backtest. Results include return against buy-and-hold, win rate, profit factor, drawdown and every trade, with fees included and no peeking at future prices.
- **On the chart:** one click shows a strategy’s signals on the terminal’s chart.

![Studio](assets/screenshots/studio.jpg)

## Community and OTC

- **Community:** chat and a forum. Traders share setups as trade cards (entry, take-profit, stop-loss) that open on the ticket, ready to place.
- **OTC desk:** request quotes for large trades. Quotes count down and expire, and accepted trades land in a blotter.

## Account, portfolio and phone

- **Portfolio:** every asset at its live value, with a 24-hour change, an allocation bar, holdings, open positions and profit or loss. It’s on the Account page and also available as a window.
- **Account:** deposits by coin and network, fee tiers, and partner and liquidity-provider codes.
- **Phone app:** quotes, chart with one-tap trading, positions, history and menu. It installs to the home screen.

![Portfolio](assets/screenshots/portfolio.jpg)

## Real vs simulated today

| Area | Today | For launch (Stage 1) |
| --- | --- | --- |
| Prices and charts | Simulated; **live Binance prices built in**, switchable | Live data from the connected exchanges |
| Orders and positions | Simulated trading engine (paper trading) | Real orders on the trader’s own exchange account |
| Wallet and deposits | Demo wallet; deposit addresses are clearly marked as not real | Balances read from the exchange. Aztex holds no funds in Stage 1. |
| On-chain scanner and alerts | Simulated transfer stream | A real on-chain data provider |
| Accounts and saved layouts | Saved in the browser | User accounts with layouts, alerts and strategies saved on a server |
| OTC desk | Simulated quotes | Referrals to partner OTC desks |
| Community | Runs in the browser, no server | A real chat and forum backend |

## Quality

- **Tests:** 264 automated unit tests and 60 browser tests check the main flows, from placing an order to building a board. They run in dark and light themes.
- **Looks:** every screen has a dark and a light theme.
