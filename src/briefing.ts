/**
 * TailScope daily briefing generator (M3).
 *
 * Pure functions over the analysed snapshot rows: no network, no LLM,
 * no clock inside the pure path — the caller supplies the date, so the
 * same input always yields the same briefing object and the same
 * markdown, byte for byte. The briefing is derived from the bundled
 * snapshot (or the last `--live` build), not from live prices: the
 * 7-day trend figures come from the deterministic series in
 * src/trends.ts, and the markdown says so.
 */

import {
  analyzeTokens,
  summarizeSectors,
  type ScoreBand,
  type SectorSummary,
  type TokenAnalytics,
  type TokenInput,
} from "./scoring.ts";

export interface BriefingToken {
  rank: number;
  symbol: string;
  name: string;
  sector: string;
  tailScopeScore: number;
  band: ScoreBand;
  trend7dPct: number;
  riskFlags: string[];
}

export interface BriefingMover {
  symbol: string;
  trend7dPct: number;
  tailScopeScore: number;
}

export interface DailyBriefing {
  /** YYYY-MM-DD, supplied by the caller (CLI uses the UTC date). */
  date: string;
  tokenCount: number;
  headline: string;
  top5: BriefingToken[];
  /** Every token carrying at least one risk flag, worst score first. */
  flagged: BriefingToken[];
  flaggedCount: number;
  mostCommonFlag: string | null;
  mostCommonFlagCount: number;
  sectors: SectorSummary[];
  gainers: BriefingMover[];
  losers: BriefingMover[];
  bandCounts: Record<ScoreBand, number>;
  medianScore: number | null;
  /** 2–4 deterministic sentences; empty when there is no data. */
  narrative: string;
  source: string;
}

const MAX_HEADLINE_CHARS = 180;
const TOP_N = 5;
const MOVERS_N = 3;

function toBriefingToken(r: TokenAnalytics): BriefingToken {
  return {
    rank: r.rank,
    symbol: r.symbol,
    name: r.name,
    sector: r.sector,
    tailScopeScore: r.tailScopeScore,
    band: r.band,
    trend7dPct: r.trend7dPct,
    riskFlags: [...r.riskFlags],
  };
}

function fmtScore(v: number): string {
  return v.toFixed(1);
}

function fmtPct(v: number): string {
  return `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;
}

/** Deterministic tie-break: higher trend first, then higher score, then symbol. */
function byMomentumDesc(a: TokenAnalytics, b: TokenAnalytics): number {
  if (b.trend7dPct !== a.trend7dPct) return b.trend7dPct - a.trend7dPct;
  if (b.tailScopeScore !== a.tailScopeScore) return b.tailScopeScore - a.tailScopeScore;
  return a.symbol.localeCompare(b.symbol);
}

function toMover(r: TokenAnalytics): BriefingMover {
  return { symbol: r.symbol, trend7dPct: r.trend7dPct, tailScopeScore: r.tailScopeScore };
}

/**
 * Build the daily briefing for a snapshot. `date` is YYYY-MM-DD;
 * when omitted the current UTC date is used (the CLI always passes it
 * explicitly, and tests pin it, so output stays reproducible).
 */
export function buildBriefing(
  tokens: TokenInput[],
  opts: { date?: string; source?: string } = {},
): DailyBriefing {
  const date = opts.date ?? new Date().toISOString().slice(0, 10);
  const source = opts.source ?? "bundled snapshot (data/sample-tokens.json)";
  const ranked = analyzeTokens(tokens);
  const sectors = summarizeSectors(ranked);

  const bandCounts: Record<ScoreBand, number> = { A: 0, B: 0, C: 0, D: 0 };
  for (const r of ranked) bandCounts[r.band]++;

  const flaggedRows = ranked.filter((r) => r.riskFlags.length > 0);
  // Worst first: lowest score, then symbol for a stable order.
  const flagged = [...flaggedRows]
    .sort((a, b) => a.tailScopeScore - b.tailScopeScore || a.symbol.localeCompare(b.symbol))
    .map(toBriefingToken);

  const flagCounts = new Map<string, number>();
  for (const r of flaggedRows) {
    for (const f of r.riskFlags) flagCounts.set(f, (flagCounts.get(f) ?? 0) + 1);
  }
  let mostCommonFlag: string | null = null;
  let mostCommonFlagCount = 0;
  for (const [flag, n] of [...flagCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    if (n > mostCommonFlagCount) {
      mostCommonFlag = flag;
      mostCommonFlagCount = n;
    }
  }

  const byMomentum = [...ranked].sort(byMomentumDesc);
  const gainers = byMomentum.slice(0, MOVERS_N).map(toMover);
  const losers = byMomentum.slice(-MOVERS_N).reverse().map(toMover);

  const medianScore =
    ranked.length > 0 ? ranked[Math.floor(ranked.length / 2)].tailScopeScore : null;

  const headline = buildHeadline(ranked, sectors, flaggedRows.length, medianScore);
  const narrative = buildNarrative(ranked, sectors, flaggedRows.length, mostCommonFlag, mostCommonFlagCount, gainers, losers);

  return {
    date,
    tokenCount: ranked.length,
    headline,
    top5: ranked.slice(0, TOP_N).map(toBriefingToken),
    flagged,
    flaggedCount: flaggedRows.length,
    mostCommonFlag,
    mostCommonFlagCount,
    sectors,
    gainers,
    losers,
    bandCounts,
    medianScore,
    narrative,
    source,
  };
}

function buildHeadline(
  ranked: TokenAnalytics[],
  sectors: SectorSummary[],
  flaggedCount: number,
  _medianScore: number | null,
): string {
  if (ranked.length === 0) return "No tokens in the snapshot — no briefing today.";
  const top = ranked[0];
  const best = sectors[0];
  const parts = [
    `${top.symbol} tops the long tail at ${fmtScore(top.tailScopeScore)}`,
    best ? `${best.sector} leads sectors at ${fmtScore(best.avgScore)}` : null,
    `${flaggedCount} of ${ranked.length} tokens flagged`,
  ].filter((p): p is string => p !== null);
  const headline = `${parts.join("; ")}.`;
  // Guard the ≤180-char rule: the templated form is short, but never
  // emit a longer headline if a future input grows it.
  return headline.length <= MAX_HEADLINE_CHARS ? headline : headline.slice(0, MAX_HEADLINE_CHARS - 1).trimEnd() + "…";
}

function buildNarrative(
  ranked: TokenAnalytics[],
  sectors: SectorSummary[],
  flaggedCount: number,
  mostCommonFlag: string | null,
  mostCommonFlagCount: number,
  gainers: BriefingMover[],
  losers: BriefingMover[],
): string {
  if (ranked.length === 0) {
    return "No tokens were available in the snapshot, so no briefing could be generated.";
  }
  const sentences: string[] = [];
  const top = ranked[0];
  const second = ranked[1];
  sentences.push(
    second
      ? `${top.symbol} leads the long tail at ${fmtScore(top.tailScopeScore)} (band ${top.band}), ahead of ${second.symbol} at ${fmtScore(second.tailScopeScore)}.`
      : `${top.symbol} leads the long tail at ${fmtScore(top.tailScopeScore)} (band ${top.band}).`,
  );
  if (sectors.length > 0) {
    const best = sectors[0];
    const worst = sectors[sectors.length - 1];
    sentences.push(
      best.sector === worst.sector
        ? `${best.sector} is the only sector represented, averaging ${fmtScore(best.avgScore)} across ${best.count} tokens.`
        : `${best.sector} is the healthiest sector on average (${fmtScore(best.avgScore)} across ${best.count} tokens), while ${worst.sector} trails at ${fmtScore(worst.avgScore)}.`,
    );
  }
  if (flaggedCount > 0 && mostCommonFlag) {
    sentences.push(
      `${flaggedCount} of ${ranked.length} tokens carry at least one risk flag, most often ${mostCommonFlag} (${mostCommonFlagCount}).`,
    );
  } else {
    sentences.push(`No tokens carry a risk flag today.`);
  }
  const g = gainers[0];
  const l = losers[0];
  if (g && l && g.symbol !== l.symbol) {
    sentences.push(
      `The sharpest 7-day move is ${g.symbol} at ${fmtPct(g.trend7dPct)}, while ${l.symbol} fell the most at ${fmtPct(l.trend7dPct)}.`,
    );
  }
  return sentences.join(" ");
}

/**
 * Render the briefing as deterministic markdown: fixed section order,
 * fixed number formatting, no timestamps inside the body (the date is
 * the only variable, and it comes from the briefing itself).
 */
export function renderBriefingMarkdown(b: DailyBriefing): string {
  const lines: string[] = [];
  lines.push(`# TailScope Daily Briefing — ${b.date}`);
  lines.push("");
  lines.push(`**${b.headline}**`);
  lines.push("");
  const cleanSource = b.source.replace(/`/g, "");
  lines.push(
    `> Derived from the bundled snapshot (${cleanSource}), not live prices. ` +
      `7-day trend figures come from the deterministic series in \`src/trends.ts\`, ` +
      `not fetched price history. Scores and flags are heuristics for research, not investment advice.`,
  );
  lines.push("");
  lines.push(`- Tokens covered: **${b.tokenCount}** · median score: **${b.medianScore !== null ? fmtScore(b.medianScore) : "—"}** · bands A:${b.bandCounts.A} B:${b.bandCounts.B} C:${b.bandCounts.C} D:${b.bandCounts.D} · flagged: **${b.flaggedCount}**`);
  lines.push("");
  lines.push("## Top 5 by TailScope Score");
  lines.push("");
  if (b.top5.length === 0) {
    lines.push("_No tokens in the snapshot._");
  } else {
    lines.push("| Rank | Token | Sector | Score | Band | 7d trend |");
    lines.push("| ---: | --- | --- | ---: | :---: | ---: |");
    for (const t of b.top5) {
      lines.push(`| ${t.rank} | ${t.symbol} | ${t.sector} | ${fmtScore(t.tailScopeScore)} | ${t.band} | ${fmtPct(t.trend7dPct)} |`);
    }
  }
  lines.push("");
  lines.push("## Sectors");
  lines.push("");
  if (b.sectors.length === 0) {
    lines.push("_No sectors in the snapshot._");
  } else {
    lines.push("| Sector | Tokens | Avg score | Median | Top token | Flagged |");
    lines.push("| --- | ---: | ---: | ---: | --- | ---: |");
    for (const s of b.sectors) {
      lines.push(`| ${s.sector} | ${s.count} | ${fmtScore(s.avgScore)} | ${fmtScore(s.medianScore)} | ${s.topSymbol} (${fmtScore(s.topScore)}) | ${s.flaggedCount} |`);
    }
  }
  lines.push("");
  lines.push("## Biggest 7-day movers");
  lines.push("");
  if (b.gainers.length === 0) {
    lines.push("_No movers in the snapshot._");
  } else {
    lines.push("| Direction | Token | 7d change | Score |");
    lines.push("| --- | --- | ---: | ---: |");
    for (const m of b.gainers) lines.push(`| ▲ Up | ${m.symbol} | ${fmtPct(m.trend7dPct)} | ${fmtScore(m.tailScopeScore)} |`);
    for (const m of b.losers) lines.push(`| ▼ Down | ${m.symbol} | ${fmtPct(m.trend7dPct)} | ${fmtScore(m.tailScopeScore)} |`);
  }
  lines.push("");
  lines.push("## Flagged tokens");
  lines.push("");
  if (b.flagged.length === 0) {
    lines.push("_No tokens flagged today._");
  } else {
    for (const t of b.flagged) {
      lines.push(`- **${t.symbol}** — ${fmtScore(t.tailScopeScore)} (band ${t.band}, ${t.sector}): ${t.riskFlags.join(", ")}`);
    }
  }
  lines.push("");
  lines.push("## What it means");
  lines.push("");
  lines.push(b.narrative);
  lines.push("");
  return lines.join("\n");
}
