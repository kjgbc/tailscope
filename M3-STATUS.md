# TailScope — M3 Status (2026-12-07)

M1 status: see [M1-STATUS.md](M1-STATUS.md) — engine, CoinGecko client,
snapshot, dashboard skeleton, 27 tests. M2 status: see
[M2-STATUS.md](M2-STATUS.md) — sector view, 7-day trend sparklines,
shareable per-token links, 52 tests. Everything in M1/M2 still holds;
M3 adds the daily briefing generator below. Scoring weights, the
120-token snapshot (same mints/symbols) and M1/M2 behaviour are
unchanged — verified by the full suite passing with zero changes to
`src/scoring.ts`, `src/trends.ts`, `src/build.ts` or the snapshot
(band split still A:18 B:44 C:29 D:29, top LUCKFI 86.9, median 60.8).

## What M3 added

### 1. Daily briefing generator (`src/briefing.ts`, stdlib only)
- `buildBriefing(tokens, { date, source })` — pure function: takes the
  snapshot rows and returns a `DailyBriefing` object. No network, no
  LLM, no clock inside the pure path (the caller supplies the date),
  so the same input always yields the same briefing.
  - **Top 5** by TailScope Score (rank order from `analyzeTokens`).
  - **Flagged tokens**: all 37 tokens carrying ≥1 risk flag, worst
    score first, with their flags; most-common flag counted
    (`HIGH_CONCENTRATION`, 36 of the 37).
  - **Sector summary**: reuses M2's `summarizeSectors()` over the
    same ranked rows — the briefing's sector table is identical to
    the dashboard's sector roll-up by construction (test asserts
    `deepEqual`).
  - **Biggest 7-day movers**: top 3 gainers and top 3 losers by
    `trend7dPct`, deterministic tie-break (score desc, then symbol).
    Today: PUMPHUB +192.7% up, ASTRCHAI −25.4% down.
  - **Narrative**: 2–4 templated sentences built from the numbers —
    leader, healthiest vs weakest sector, flagged share, sharpest
    mover. No LLM involved.
  - **Headline**: templated, capped at 180 chars (today 101 chars).
- `renderBriefingMarkdown(briefing)` — deterministic markdown:
  headline, top-5 table, sector table, movers table, flagged list,
  narrative. Fixed section order and number formatting; the date is
  the only variable, and it comes from the briefing itself.

### 2. Briefing CLI (`scripts/generate-briefing.mjs`)
- `npm run briefing` (or `node scripts/generate-briefing.mjs
  [--date YYYY-MM-DD]`) reads `data/sample-tokens.json`, writes
  `data/briefing-YYYY-MM-DD.md`, prints a one-line summary.
  Works fully offline on the bundled snapshot; no network calls.

### 3. Today's briefing (`data/briefing-2026-12-07.md`)
- Headline: **"LUCKFI tops the long tail at 86.9; Gaming leads sectors
  at 64.3; 37 of 120 tokens flagged."**
- Top 5: LUCKFI 86.9 · BANACAT 86.6 · MOONPUNK 86.3 · BANACHAI 86.1 ·
  DOGEHUB 86.1 (all band A).
- Narrative: "LUCKFI leads the long tail at 86.9 (band A), ahead of
  BANACAT at 86.6. Gaming is the healthiest sector on average (64.3
  across 9 tokens), while DeFi trails at 49.0. 37 of 120 tokens carry
  at least one risk flag, most often HIGH_CONCENTRATION (36). The
  sharpest 7-day move is PUMPHUB at +192.7%, while ASTRCHAI fell the
  most at -25.4%."
- Regenerating the file twice gives the same md5
  (`f244456b51bc5757387e61ebcad244ec`), confirming byte-identical output.

## Test results

```
npm test  →  68 tests, 22 suites, 68 pass, 0 fail  (was 52 in M2)
```

New coverage: `tests/briefing.test.ts` (16 tests) — determinism
(same input → byte-identical markdown; different date changes only
the date line), top-5 ordering + snapshot ground truth (LUCKFI 86.9),
flagged-token inclusion (all 37, worst first), sector roll-up
`deepEqual` with M2's `summarizeSectors`, headline ≤180 chars,
gainers/losers ordering, narrative 2–4 sentences, markdown section
contents + honesty note, empty-input graceful degradation. All 52
M1+M2 tests still pass unchanged — no regressions.

## Verified live behaviour

- `npm run briefing` → exit 0, writes `data/briefing-2026-12-07.md`
  (82 lines), one-line summary printed.
- `npm run build` → still 120 tokens ranked, exit 0; dashboard
  `analytics.json` unchanged in shape.

## Honesty notes

- The briefing is derived from the bundled snapshot, **not live
  prices** — the markdown header says so explicitly. 7-day trend
  figures come from the deterministic series in `src/trends.ts`,
  not fetched price history.
- Narrative sentences are templates filled from the numbers, not
  LLM-generated prose; they can only say what the data supports.
- Scores and flags remain heuristics for research, not investment
  advice.

## What remains (still needs the boss)

- Public GitHub repo (`kjgbc/tailscope`) — **needs the boss**
  (repo creation / push is out of scope for this local-only task;
  no git commands were run, no repo was created).
- Superteam Earn submission — **needs the boss** (Superteam
  account, team names / X handles).
- Live demo deploy (public URL, e.g. GitHub Pages) — needs the
  public repo first.
- Demo script + ≤3-min demo video — **to be recorded by the boss**.
- Optional: claim free CoinGecko Analyst access (form due
  12 Dec 23:59 UTC) and wire real 7-day history + `--live` refresh
  into the briefing, so a future briefing can be built from live
  data instead of the snapshot.

## Constraints honoured

- Local files only: no git commands run, no repo created, no
  logins, no keys/seed phrases requested or used.
- No make.fun code, kit, SDK or submission pipeline touched.
- $0 cost: no paid APIs or accounts; only free/public data +
  bundled snapshot. Zero npm dependencies maintained
  (Node 22+ stdlib only; no network calls at build/test time).
