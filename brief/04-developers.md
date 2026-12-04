# 04 — For developers

The front end is built and tested. Stage 1 is about connecting it to real exchanges safely. This page tells you how the code is organised, how to run it, what needs building, and how we work.

## Tech stack

| Concern | Choice |
| --- | --- |
| Language | TypeScript (strict) |
| UI | React 18, React Router, plain CSS with theme variables (dark and light) |
| Build | Vite (two entry points: the terminal, `index.html`, and Studio, `studio.html`) |
| State | Zustand stores, one per domain (market, orders, positions, wallet, layout…) |
| Charts | A hand-built SVG price chart; `recharts` for simple charts |
| Docking | `flexlayout-react` for tiled layouts; a custom free-form board |
| Tests | Vitest + Testing Library (unit), Playwright (end-to-end, dark and light) |
| Market data | A `MarketDataProvider` interface with a simulated provider and a **live Binance provider** (public data, no keys) |

## Run it

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # unit tests (Vitest)
npm run test:e2e     # browser tests (Playwright): builds and previews the app
npm run build        # typecheck + production build
```

Start on live Binance prices with `VITE_MARKET_DATA=live npm run dev`, or switch in the app: right-click the chart › Settings › Data feed.

## How the code is organised

```
src/
  app/          app root, routing, feeds (market, on-chain, news), top bar and search (shell/)
  workspace/    tabs, tiled layouts and the free-form board, window registry, link groups
  modules/      features: terminal/ (chart, order book, ticket…), discovery/, studio/, community/, otc/, news/, account/
  mobile/       the phone app
  studio/       the Studio app shell
  lib/          pure logic: indicators, chart maths, trading maths, on-chain, fees, portfolio
                data/: the MarketDataProvider seam, mock and Binance providers
                mock/: every simulated data generator, kept separate
  stores/       Zustand stores and trading actions (place, close, flatten, fills)
  components/   shared UI pieces
```

The main `README.md` in the repository goes deeper on every feature.

**Principles already in the code:**
- **Seams around everything external.** Market data, on-chain data and news each sit behind an interface, with the simulated version kept in `lib/mock/` or `lib/onchain/sim.ts`. Swapping in real data must not touch UI code.
- **Logic is pure and tested.** Maths (indicators, P/L, fees, portfolio, board geometry) lives in `lib/` as plain functions with unit tests.
- **Stores are thin.** Cross-store actions live in `stores/trading.ts`.

## What needs building for Stage 1

In order of priority:

1. **Exchange connections** (`ExchangeAdapter` behind a seam, like `MarketDataProvider`)
   - Place, amend and cancel orders; read balances, positions, open orders and fills.
   - Live account updates over the exchange’s user-data streams.
   - Handle rate limits, reconnects, partial fills and orders whose outcome is unknown, and reconcile against the exchange after any disconnect.
   - Start with one exchange, then two more. The order ticket, blotter and portfolio switch from the simulated engine to the adapter.
2. **Key storage** (the most sensitive part)
   - Accept **trade-only API keys**. Reject any key with withdrawal permission, and show the user why.
   - Encrypt keys with a cloud key-management service. They are never logged, never sent to the browser after setup, and only decrypted by the service that signs requests.
   - Audit logging on every key use; easy revoke.
3. **Accounts and sync**
   - Sign-in (with two-factor authentication), and server-side saving of layouts, alerts, Studio scripts, watchlists and settings (today they live in the browser).
   - Billing for Aztex Pro.
4. **Real on-chain data**
   - Replace the simulated transfer stream (`lib/onchain/sim.ts`, `app/onchainFeed.ts`) with a provider, and keep exchange-wallet labels accurate.
5. **Operations**
   - Cloud hosting, monitoring and alerting, backups, CI/CD, error tracking.

Not in Stage 1: our own matching engine, custody and deposits. These are Stage 2.

## Security requirements

- **No secrets in code or in the browser.** Exchange keys, signing and webhooks stay server-side.
- **Least privilege:** trade-only keys, scoped cloud roles, and production access for named people only.
- **Independent penetration test before the private beta,** then yearly and after major changes.
- **Dependencies:** pinned versions and automated vulnerability scanning.
- **Incident plan:** know how to revoke all stored keys within minutes.

## How we work

- **Standards:** TypeScript strict with no `any`, and a clean `npm run typecheck`. New logic comes with unit tests; new flows with a Playwright test. Existing tests must stay green, and a test is never skipped or deleted to get there.
- **Definition of done:** tests pass, the feature works in both themes and on the phone layout where relevant, and the README section is updated.
- **Branches and reviews:** feature branches and pull requests, reviewed before merge. Small pull requests are preferred.
- **IP:** all work is assigned to Aztex. You sign an NDA and an IP-assignment agreement before getting repository access.
- **Talk to us** before adding a new dependency, service or vendor.

## Contact

Technical questions: [Founder name] · [email]
