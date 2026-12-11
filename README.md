# Runway

A private personal finance app for your iPhone Home Screen. Once a week you enter what you earned, and Runway splits it across bills, savings goals, an emergency fund, cash savings and investing. It then suggests a simple, low-cost ETF mix for the investing money.

- **Private:** it never asks for bank logins or account numbers. Everything is stored **encrypted on your device** (AES-GCM with a key derived from your PIN). There's no server and no account. The only network calls are stock quotes (ticker symbols only) to Finnhub.
- **Works offline** after the first load, and installs like a native app.

## Install on your iPhone

1. Open the site's URL in **Safari**.
2. Tap **Share → Add to Home Screen → Add**.
3. Open **Runway from the Home Screen** and set it up there. The Home Screen app's data is separate from the Safari tab's.
4. Optional, for live prices: create a free key at https://finnhub.io and paste it into the **Invest** tab.
5. Every few weeks, go to **Settings → Export encrypted backup** and save the file to Files or iCloud Drive. Deleting the app erases its data.

## How the weekly split works

1. **Bills:** each recurring expense is converted to a weekly amount (monthly × 12 ÷ 52, and so on).
2. **Emergency fund:** while it's below your target (default: 3 months of bills), 40% of what's left goes here.
3. **Goals:** dated goals get what they need each week to finish on time, capped at 30% of what's left. If they need more than the cap, higher-priority goals get a bigger share. Goals without a date share any leftover.
4. **Savings / Investing:** the remainder is split by your style: Conservative 70/30, Balanced 40/60, Growth 20/80.

You can change every percentage in Settings. All amounts are integer cents, and the split always adds up exactly to your income.

## Develop

```bash
npm install
npm run dev        # http://localhost:5173 (also on your Wi-Fi so you can open it on your phone)
npm test           # unit tests (budget engine, crypto, weeks, backups)
npm run build      # production build in dist/
npm run icons      # regenerate icons (needs Playwright + Chromium)
```

Stack: Vite, React 18, TypeScript, Tailwind CSS v4, Recharts, vite-plugin-pwa (Workbox), Web Crypto and IndexedDB.

## Deploy for free

**Vercel (works with a private repo):** at vercel.com, sign in with GitHub → Add New → Project → import this repo → Deploy. It needs no settings, and every push to `main` redeploys.

**GitHub Pages (needs a public repo):** go to Settings → Pages → Source: **GitHub Actions**. The included workflow tests, builds and deploys on every push to `main`. The site is published at `https://<user>.github.io/<repo>/`.

## Not financial advice

The Invest tab is educational. It uses a fixed, transparent rule set and approximate expense ratios. Check fund details yourself before investing.
