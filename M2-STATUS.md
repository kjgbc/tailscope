# TailScope — M2 Status (2026-12-07)

M1 status: see [M1-STATUS.md](M1-STATUS.md) — engine, CoinGecko client,
snapshot, dashboard skeleton, 27 tests, screenshot. Everything in M1
still holds; M2 adds the dashboard polish listed below. Scoring weights
and the 120-token snapshot are unchanged (same mints/symbols, same
band split A:18 B:44 C:29 D:29, top LUCKFI 86.9).

## What M2 added

### 1. Sector / narrative view
- `src/scoring.ts`: `classifySector(symbol)` — deterministic keyword
  rules over the symbol (Meme / DeFi / AI / Gaming / Infrastructure /
  Other; ordered so meme markers win, and a truncated "VERS" still
  catches a truncated "VERSE"). `normalizeSector()` keeps an explicit
  sector when the source provides one and classifies otherwise, so
  live CoinGecko rows (no sector field) still group correctly.
- `summarizeSectors()` rolls each sector up to count / avg score /
  median / top token / flagged count, sorted by avg score desc.
- `scripts/generate-sample.mjs` now stamps a `sector` field on every
  snapshot token using the same rules. Verified: regeneration leaves
  all 120 mints/symbols byte-identical; only `sector` is new.
- Snapshot sector mix: Meme 72 · AI 17 · DeFi 16 · Gaming 9 ·
  Infrastructure 6. Sector health (avg score): Gaming 64.3 >
  Infrastructure 62.4 > AI 56.9 ≈ Meme 56.8 > DeFi 49.0 — the
  long tail is meme-dominated, but DeFi's long tail is the weakest
  on average. That is the narrative the board now tells.
- Dashboard: clickable sector cards above the table (count, avg,
  top token, flagged count) + a sector filter dropdown + a Sector
  column in the table. Clicking a card filters the board.

### 2. 7-day trend sparklines
- `src/trends.ts` (new, stdlib only): `priceTrend7d()` builds a
  deterministic 7-point price series per token — drift from the
  7-day holder-growth figure, volatility from the 7-day volume
  trend, day-to-day wobble from a per-mint seeded PRNG (FNV-1a +
  mulberry32). Same input → same series, always; last point is
  exactly the current price. The series is *derived* from the
  7-day momentum already in the snapshot, not fetched price
  history — the dashboard and README say so explicitly. Live
  history can replace it when the CoinGecko Analyst plan is
  wired in.
- Dashboard: inline-SVG sparkline + % change in a new "7d Trend"
  column (green up / red down), and a larger sparkline in the
  detail panel. Zero npm dependencies, no CDN, no build step.

### 3. Shareable per-token links
- URL hash `#token=SYMBOL` (e.g. `#token=BANACAT`) opens the board
  straight into that token: filters are cleared, the row is
  selected and the detail panel opens. A mint also works.
- Selecting any row updates the hash via `history.replaceState`;
  `hashchange` is handled, so back/forward and pasted links work.
- Detail panel has a "Copy share link" button (clipboard API with
  a textarea fallback) that copies the full deep link.

## Test results

```
npm test  →  52 tests, 14 suites, 52 pass, 0 fail  (was 27 in M1)
```

New coverage: `tests/trends.test.ts` (10 tests: determinism,
7 points with price last, positive values, up/down drift, zero
price → flat series, `trendChangePct` edge cases) and
`tests/sectors.test.ts` (15 tests: every sector's keyword rules
incl. the truncated-"VERSE" and CHAIN-inner-"AI" traps,
normalize fallback, sector + trend fields on `analyzeToken`,
`summarizeSectors` roll-up and ordering). All 27 M1 tests still
pass unchanged.

## Verified live behaviour

- `npm run build` → 120 tokens ranked, exit 0; `analytics.json`
  now carries `sector`, `priceTrend7d` (7 points), `trend7dPct`
  per token and `summary.sectors` (5 sectors).
- Dashboard served on http://localhost:4173/ (200 for `/` and
  `/analytics.json`); headless-Chromium DOM dump confirms 120
  rows, 121 sparklines (120 table + 1 detail), 5 sector cards,
  "Copy share link" button, and `Showing 120 of 120 tokens`.
- Deep link verified by DOM dump: `#token=BANACAT` opens the
  BANACAT detail panel with its row selected.
- `screenshots/dashboard.png` replaced with a fresh real
  headless-Chromium screenshot (1280×900) showing the M2 board:
  sector cards, Sector column, sparklines, detail panel with
  "Copy share link". Visually inspected.

## Honesty notes

- Trend sparklines are derived from snapshot momentum, not real
  7-day price history — labelled as such in the UI and README.
  They become real history only with the CoinGecko Analyst plan
  (form due 12 Dec 23:59 UTC).
- Sector labels come from symbol keywords, a heuristic for demo
  data; live CoinGecko categories would replace them.

## What remains (still needs the boss)

- Public GitHub repo (`kjgbc/tailscope`) — **needs the boss**
  (repo creation / push is out of scope for this local-only task).
- Superteam Earn submission — **needs the boss** (Superteam
  account, team names / X handles).
- Live demo deploy (public URL, e.g. GitHub Pages) — needs the
  public repo first.
- Demo script + ≤3-min demo video — **to be recorded by the boss**.
- Optional: claim free CoinGecko Analyst access (form due
  12 Dec 23:59 UTC) and wire real 7-day history into the
  sparklines + `--live` refresh for the demo.

## Constraints honoured

- Local files only: no git commands run, no repo created, no
  logins, no keys/seed phrases requested or used.
- No make.fun code, kit, SDK or submission pipeline touched.
- $0 cost: no paid APIs or accounts; only free/public data +
  bundled snapshot. Zero npm dependencies maintained
  (Node 22+ stdlib only; static dashboard, no build, no CDN).
