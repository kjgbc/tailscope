# TailScope — M1 Status (2026-12-07)

## Verified track requirements (Step 0)

Source: Superteam Earn listing "Long Tail: Analytics, Data & Media with
CoinGecko Data"
— https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data/
(cross-checked via search results, 2026-12-07).

- **Hackathon:** Long Tail (Superteam × CoinGecko API), 1–15 Dec 2026.
- **Track:** Analytics, Data & Media — "Turn market data into something
  people read, watch and share: dashboards, research tools, embeddable
  charts, newsletters, automated reports and data stories about Solana.
  The bar is insight. Show what the numbers mean, not just the numbers."
- **Prizes (this track, 5 winners):** 1st $3,000 USDC + 1-yr CoinGecko API
  Lite plan ($5,988 value); 2nd $2,000 USDC + Lite plan; 3rd $1,250 USDC +
  Lite plan; 4th/5th 1-yr Analyst plan ($1,548 value, no cash). **USDC
  total for the track: $6,250** (1st–3rd only).
- **Deadline:** submissions close **2026-12-15 23:59 UTC**; results 2026-12-22.
- **Deliverables required:** working product using Solana + CoinGecko data
  (CoinGecko API must be a core part); public GitHub repo; ≤3-min demo
  video; team names / X handles; description of the CoinGecko API role and
  how the project uses Solana. No native-mobile requirement for this
  track (the Seeker track is the native-Android one) — a web dashboard is
  eligible. **No blocker found; build proceeded.**
- **Free API access:** every registered builder gets complimentary
  CoinGecko Analyst plan until 31 Dec 2026 (claim via the access form by
  12 Dec 23:59 UTC). This build uses no key yet and falls back to the
  bundled snapshot.

## What was built (M1)

Original code, written in this session (Node 22+ TypeScript, stdlib only,
zero npm dependencies). No wallet was created; no keys/secrets involved.

| File | What it is |
|---|---|
| `LICENSE` | MIT |
| `README.md` | Project title, track, deadline, prize, how to run, badges |
| `.gitignore`, `package.json` | `npm run build/test/serve/generate-data` |
| `src/scoring.ts` | TailScope analytics engine: concentration (top-10 + Gini), liquidity-depth (log scale), pool-age (saturating curve), momentum (holder growth + volume trend), composite 0–100 (weights 30/30/15/25), bands A–D, 7 risk flags |
| `src/coingecko.ts` | CoinGecko Onchain API client (`/onchain/networks/solana/tokens/multi/...`); `COINGECKO_API_KEY` → Pro base URL, else public; returns `null` on any failure so the demo always falls back to the snapshot |
| `src/build.ts` | CLI: snapshot → ranked `dashboard/analytics.json` (supports `--live`) |
| `scripts/generate-sample.mjs` | Deterministic sample-data generator (seed 20261207) |
| `scripts/serve.mjs` | Zero-dependency static server for the dashboard |
| `data/sample-tokens.json` | 120-token bundled snapshot (4 archetypes: healthy/mid/risky/degen) |
| `tests/scoring.test.ts` | 27 tests (node:test) |
| `dashboard/index.html` + `app.js` | Static board: ranked table, per-token detail panel, filters by score band + risk flag, search, sortable columns; loads `analytics.json` relatively, renders with no network |
| `dashboard/analytics.json` | 120 tokens ranked — A:18 B:44 C:29 D:29; top LUCKFI 86.9; median 60.8; 37 tokens with risk flags |
| `screenshots/dashboard.png` | Real headless-Chromium screenshot of the live dashboard (1280×900) |

## Test results

```
npm test  →  27 tests, 8 suites, 27 pass, 0 fail
```

Coverage: scoring math (concentration / liquidity / pool-age / momentum /
composite), edge cases (zero liquidity, single holder, missing fields →
neutral defaults, no crash on bare input), band boundaries (80/60/40),
risk-flag conditions (incl. rug-risk only when young + concentrated),
ranking order + tie handling, output schema (all required fields present).

## Verified live behaviour

- `npm run build` → 120 tokens ranked, exit 0.
- `npm run build -- --live` (no key in this environment) → "Live CoinGecko
  fetch unavailable — using bundled snapshot." then builds normally, exit 0.
  Graceful fallback confirmed.
- Dashboard served on http://localhost:4173/ (200 for `/` and
  `/analytics.json`); screenshot taken with cached headless Chromium.

## What remains (M2)

- Dashboard polish: sector/narrative view, 7-day trend mini-charts,
  shareable per-token links.
- Live demo deploy (public URL, e.g. GitHub Pages) — needs the public repo.
- Demo script + ≤3-min demo video — **to be recorded by the boss**.
- Public GitHub repo (`kjgbc/tailscope`) + Superteam Earn submission —
  **needs the boss** (team X handle, Superteam account). Deliberately NOT
  done in M1 per task scope.
- Optional: claim free CoinGecko Analyst access (form due 12 Dec 23:59 UTC)
  and wire `--live` refresh into the demo.

## Constraints honoured

- No make.fun code, kit, SDK or submission pipeline touched.
- No wallet created; no seed phrase / private key requested or used.
- $0 cost: no paid APIs or accounts; only free/public data + bundled snapshot.
- Scoring engine is original to this session (weights and curves differ
  from TailWatch's trading scorer); TailWatch was not copied.
