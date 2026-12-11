# Runway

A private wealth app for your iPhone Home Screen, plus tablet and desktop: weekly budgeting, net worth, debt payoff, high-yield savings, Roth IRA and retirement planning, portfolios, markets, a financial independence plan, a learning library, and an AI assistant.

- **Private:** it never asks for bank logins or account numbers. Everything you enter is stored **encrypted on your device** (AES-GCM with a key derived from your PIN). There's no server and no account.
- **Your own keys:** market data and the AI assistant use free or pay-as-you-go keys that you paste into Settings. They're stored encrypted with the rest of your data and are never included in readable exports.
- **Honest data:** every price or rate shows where it came from and how fresh it is (live, may be delayed, cached, manual, simulated, estimate, reference). Projections are labelled as projections, and simulated portfolios are badged and kept out of net worth.
- **Works offline** after the first load, and installs like a native app.

## What's inside

| Area | What it does |
|---|---|
| **Home** | This week's split, your next money step, net worth, FI progress, emergency fund and a market snapshot |
| **Budget** | The original weekly check-in, recurring bills and savings goals (unchanged rules) |
| **Invest → Portfolios** | Multiple real or simulated portfolios holding stocks, ETFs, funds, bonds, crypto and cash. Shows gain/loss, allocation by class, sector or holding, target vs current with rebalancing amounts, risk score, diversification warnings, fee drag, tracked history, and a hypothetical 1-year backtest vs a benchmark |
| **Invest → Markets** | Market status, index ETFs, sectors, top movers among large caps, a SPY chart, watchlist, crypto top 10 and news |
| **Invest → Ideas** | The original ready-to-invest card and suggested low-cost ETF mix |
| **Stock / crypto detail** | Price chart (1M–1Y), key stats, 52-week range, company or fund info, news, "add to portfolio" |
| **Plan** | Money checkup, milestones, and these tools: |
| · FI calculator | FI number, years to FI, Coast FI, withdrawal-rate slider, savings-rate table |
| · Net worth | Accounts and debts, daily snapshots, 30-day change |
| · Debt | Avalanche/snowball payoff plan with interest saved |
| · Savings & HYSA | Live Treasury bill benchmark, FDIC national average, an APY/APR interest calculator, emergency fund status |
| · Roth & retirement | IRS limits for 2026 and 2027, a Roth eligibility checker, a contribution tracker, projections, Roth vs Traditional |
| · Learn | 15 lessons and a glossary |
| **Assistant** | Claude with live tools (quotes, news, crypto, IRS rules, the lesson library, optional access to your numbers, web search). Without a key, an offline guide answers from the built-in lessons |

## Install on your iPhone

1. Open the site's URL in **Safari**.
2. Tap **Share → Add to Home Screen → Add**.
3. Open **Runway from the Home Screen** and set it up there. The Home Screen app's data is separate from the Safari tab's.
4. Optional: add keys in **Settings → Data connections / AI assistant** (see below).
5. Every few weeks, go to **Settings → Export encrypted backup** and save the file to Files or iCloud Drive. Deleting the app erases its data.

## Keys (all optional)

| Service | Used for | Cost |
|---|---|---|
| [Finnhub](https://finnhub.io/register) | Stock/ETF quotes, profiles, search, sectors, movers, news, market status | Free tier (60 calls/min) |
| [Twelve Data](https://twelvedata.com/register) | Daily price history (charts, backtests) | Free tier (8 calls/min, 800/day) |
| [CoinGecko](https://www.coingecko.com/en/api) | Crypto prices and charts. Works without a key; a free demo key raises limits | Free |
| [Anthropic](https://console.anthropic.com/settings/keys) | AI assistant (Claude Opus 5.5 by default; Sonnet 5.5 and Haiku 5.5 selectable) | Pay as you go, billed to your Anthropic account |

The Treasury rate (Fiscal Data API) needs no key. Server-side refusal fallback is enabled for Opus and Sonnet: if the chosen model declines a request for safety reasons, Anthropic may retry it on another Claude model.

## Data sources and accuracy

- **IRS limits:** IR-2025-111 (2026) and IR-2026-136 (2027). 2026: IRA $7,500 (+$1,100 at 50+), 401(k) $24,500; Roth phase-out $153k–$168k single, $242k–$252k joint. 2027: IRA $7,500, 401(k) $25,500; $158k–$173k single, $250k–$260k joint.
- **Savings benchmarks:** U.S. Treasury Fiscal Data (average interest rate on marketable Treasury bills, monthly) and the FDIC national average savings rate (0.38%, July 2026, via FRED SNDR). Bank-specific APYs have no reliable free API, so you enter your own.
- **Market data:** free tiers can be delayed. Index levels use ETF proxies (SPY, QQQ, DIA, IWM). Movers are ranked within a fixed list of 20 large caps, not the whole market.
- Results are estimates for education, not financial, tax or legal advice.

## Develop

```bash
npm install
npm run dev        # http://localhost:5173 (also on your Wi-Fi so you can open it on your phone)
npm test           # unit tests (budget engine, finance engines, crypto, weeks, backups)
npm run build      # production build in dist/
npm run icons      # regenerate icons (needs Playwright + Chromium)
```

Stack: Vite, React 18, TypeScript, Tailwind CSS v4, Recharts, vite-plugin-pwa (Workbox), Web Crypto and IndexedDB, `@anthropic-ai/sdk`, `zod`, Inter (self-hosted). Screens load on demand. The production build sets a strict Content-Security-Policy that only allows the data providers above.

## Deploy for free

**Vercel (works with a private repo):** at vercel.com, sign in with GitHub → Add New → Project → import this repo → Deploy. It needs no settings, and every push to `main` redeploys.

**GitHub Pages (needs a public repo):** go to Settings → Pages → Source: **GitHub Actions**. The included workflow tests, builds and deploys on every push to `main`. The site is published at `https://<user>.github.io/<repo>/`.
