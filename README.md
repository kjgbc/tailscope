# TailScope — Long-tail Solana Token Analytics

[![Node](https://img.shields.io/badge/node-%3E%3D22-brightgreen)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Track: Analytics, Data & Media](https://img.shields.io/badge/track-Analytics%20%2F%20Data%20%26%20Media-blue)](https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data/)

**Long Tail hackathon — Superteam × CoinGecko API · Analytics / Data & Media track**
Submissions close **2026-12-15 23:59 UTC** · results **2026-12-22** · prizes **$6,250 USDC** (1st $3,000 / 2nd $2,000 / 3rd $1,250, plus 1-year CoinGecko API plans for all 5 winners).

TailScope ranks the long tail of Solana tokens by what actually matters
before you ape in: **holder distribution, liquidity depth, pool maturity
and momentum** — then flags the shapes that deserve a second look
(rug-risk, honeypot-risk proxy, low liquidity, stale pools). The bar of
the track is insight: show what the numbers mean, not just the numbers.

> Sister project [TailWatch](https://github.com/kjgbc/tailwatch) covers
> the **Trading** track of the same hackathon. TailScope is a separate
> project built for the **Analytics** track (one project per track).

## How it works

```
data/sample-tokens.json ──▶ src/scoring.ts ──▶ dashboard/analytics.json ──▶ dashboard/index.html
        (snapshot)          (TailScope engine)      (ranked board)          (static board, no network)
```

**TailScope Score (0–100)** — higher is healthier:

| Dimension | Weight | What it measures |
|---|---|---|
| Holder concentration | 30% | Top-10 holder share (+ Gini when available); wide distribution scores high |
| Liquidity depth | 30% | Log-scale liquidity: $1k → 0, $100k → ~67, $1M+ → 100 |
| Pool age | 15% | Saturating curve: 30 days → ~63, 90 days → ~95 |
| Momentum | 25% | 7-day holder growth (65%) + 7-day volume trend (35%) |

**Bands:** A ≥ 80 · B 60–79 · C 40–59 · D < 40.
**Risk flags** (shape-based proxies, not verdicts): `LOW_LIQUIDITY`,
`HIGH_CONCENTRATION`, `RUG_RISK`, `HONEYPOT_RISK`, `SINGLE_HOLDER`,
`STALE_POOL`, `NO_DATA`.

**M2 dashboard features:** a sector / narrative view (Meme, DeFi, AI,
Gaming, Infrastructure, Other — classified from the symbol, with a
per-sector roll-up of count, average score and top token); 7-day trend
sparklines per token, derived deterministically from the 7-day momentum
already in the snapshot (not fetched price history — labelled as such
in the UI); and shareable per-token links — open
`#token=SYMBOL` to jump straight to a token, or use the "Copy share
link" button in the detail panel.

**M3 daily briefing:** `npm run briefing` turns the same snapshot into
a dated, deterministic markdown briefing (`data/briefing-YYYY-MM-DD.md`)
— headline, top-5 table, sector table, biggest 7-day movers, flagged
tokens, and a 2–4 sentence narrative written from the numbers (no LLM).
The briefing is derived from the bundled snapshot, not live prices, and
says so in its header.

## Quick start

```bash
# 1. Generate the bundled snapshot (deterministic, seed 20261207) — optional, already committed
npm run generate-data

# 2. Build the ranked board
npm run build

# 3. Run the tests
npm test            # 68 tests, node:test, no dependencies

# 4. Generate today's daily briefing (deterministic markdown)
npm run briefing    # data/briefing-YYYY-MM-DD.md

# 5. Serve the dashboard (static, no network needed)
npm run serve       # http://localhost:4173/
```

Node ≥ 22 required. **Zero npm dependencies** — TypeScript source runs
directly on Node's built-in type stripping; only the standard library is used.

## Live CoinGecko data

Set `COINGECKO_API_KEY` (free Analyst plan for registered hackathon
builders, via the access form due 12 Dec 23:59 UTC) and build with:

```bash
COINGECKO_API_KEY=... npm run build -- --live
```

This refreshes price / liquidity / 24h volume from the CoinGecko Onchain
API (`/onchain/networks/solana/tokens/multi/{addresses}`). Without a key
or network, the build falls back to the bundled snapshot, so the demo
always renders.

## Project layout

```
src/
  scoring.ts      TailScope analytics engine (original scoring model)
  trends.ts       Deterministic 7-day price-trend series for sparklines
  briefing.ts     Daily briefing generator (pure, deterministic, no LLM)
  coingecko.ts    CoinGecko Onchain API client, graceful fallback to snapshot
  build.ts        CLI: snapshot → ranked analytics.json
data/
  sample-tokens.json   120-token bundled snapshot (deterministic generator)
  briefing-YYYY-MM-DD.md   generated daily briefing (see M3)
scripts/
  generate-sample.mjs  sample-data generator (seed 20261207)
  generate-briefing.mjs  briefing CLI: snapshot → data/briefing-YYYY-MM-DD.md
  serve.mjs            zero-dependency static server for the dashboard
tests/
  scoring.test.ts      27 tests: scoring math, edge cases, ranking, schema
  trends.test.ts       10 tests: trend series determinism + edge cases
  sectors.test.ts      15 tests: sector classification + roll-up
  briefing.test.ts     16 tests: determinism, top-5, flagged, sectors, headline, movers, markdown
dashboard/
  index.html  app.js  analytics.json   static board (table, detail panel, filters, sector view, sparklines, share links)
screenshots/
  dashboard.png
```

## Status

- **M1 (2026-12-07):** engine + CoinGecko client + tests + dashboard skeleton + screenshot. See [M1-STATUS.md](M1-STATUS.md).
- **M2 (2026-12-07):** sector/narrative view (5 sectors, clickable cards + filter), deterministic 7-day trend sparklines, shareable per-token links (`#token=SYMBOL` + copy button); 52/52 tests pass; fresh dashboard screenshot. See [M2-STATUS.md](M2-STATUS.md).
- **M3 (2026-12-07):** daily briefing generator — deterministic markdown briefing from the bundled snapshot (headline, top 5, sector table, biggest 7-day movers, flagged tokens, 2–4 sentence narrative, no LLM); 68/68 tests pass (16 new). See [M3-STATUS.md](M3-STATUS.md).
- **Remaining (needs the boss):** public GitHub repo + Superteam submission, live demo deploy, ≤3-min demo video, CoinGecko Analyst form (due 12 Dec).

## Disclaimer

Sample data is synthetic demo data; flags are heuristics for research,
not investment advice and not accusations against any token. DYOR.
