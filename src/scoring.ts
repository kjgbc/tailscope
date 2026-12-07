/**
 * TailScope analytics engine — original scoring model for long-tail
 * Solana tokens. Scores are 0-100 where higher = healthier / more
 * attractive on that dimension. The composite TailScope Score blends
 * holder distribution, liquidity depth, pool maturity and momentum,
 * then attaches risk flags derived from onchain shape.
 *
 * Weights (deliberately different from trading-signal scorers):
 *   concentration 30 / liquidity 30 / pool age 15 / momentum 25
 */

import { priceTrend7d, trendChangePct } from "./trends.ts";

export type Sector = "Meme" | "DeFi" | "AI" | "Gaming" | "Infrastructure" | "Other";

export const SECTORS: Sector[] = ["Meme", "DeFi", "AI", "Gaming", "Infrastructure", "Other"];

/**
 * Sector / narrative classification from the symbol alone, so live
 * CoinGecko rows (which carry no sector) can still be grouped. Rules
 * are keyword-based and ordered: meme markers first (the long tail is
 * meme-dominated), then AI, DeFi, Gaming, Infrastructure. Symbols are
 * truncated to 8 chars upstream, so matches use substrings ("VERS"
 * catches a truncated "VERSE").
 */
export function classifySector(symbol: string): Sector {
  const s = String(symbol ?? "").toUpperCase();
  if (/^(PEPE|DOGE|CAT|MEME|PUMP|MOON|BANANA)/.test(s) || /(INU|CAT|DOG|PEPE|WIF|MOON|MAX|COIN)$/.test(s)) return "Meme";
  if (/AI$/.test(s) || /(BOT|NEON|QUANT)/.test(s)) return "AI";
  if (/(FI|SWAP|PAD|DAO)$/.test(s) || /SWAP/.test(s)) return "DeFi";
  if (/(VERS|PUNK|GEM)/.test(s) || /(PIXEL|GHOST|ASTRO|ROCKET|STAR)/.test(s)) return "Gaming";
  if (/(CHAIN|HUB|LABS)$/.test(s) || /(CHAIN|TURBO|HYPER|CRYPTO)/.test(s) || /^SOL/.test(s)) return "Infrastructure";
  return "Other";
}

export function normalizeSector(v: string | undefined, symbol: string): Sector {
  if (typeof v === "string" && (SECTORS as string[]).includes(v)) return v as Sector;
  return classifySector(symbol);
}

export interface TokenInput {
  mint: string;
  symbol: string;
  name?: string;
  /** Sector / narrative label when the source already provides one. */
  sector?: string;
  priceUsd?: number;
  liquidityUsd?: number;
  poolAgeDays?: number;
  holderCount?: number;
  /** Share of supply held by the top 10 holders, 0-100. */
  top10SharePct?: number;
  /** Gini coefficient of holder balances, 0-1. Optional. */
  gini?: number;
  volume24hUsd?: number;
  /** % change in holder count over the last 7 days. */
  holderGrowth7dPct?: number;
  /** % change in daily volume over the last 7 days. */
  volumeTrend7dPct?: number;
  mintAuthorityRenounced?: boolean;
  freezeAuthorityRenounced?: boolean;
}

export type RiskFlag =
  | "LOW_LIQUIDITY"
  | "HIGH_CONCENTRATION"
  | "RUG_RISK"
  | "HONEYPOT_RISK"
  | "SINGLE_HOLDER"
  | "STALE_POOL"
  | "NO_DATA";

export type ScoreBand = "A" | "B" | "C" | "D";

export interface TokenAnalytics {
  mint: string;
  symbol: string;
  name: string;
  sector: Sector;
  /** 7 daily prices, oldest first, newest (= current price) last. */
  priceTrend7d: number[];
  /** % change across the 7-day trend series. */
  trend7dPct: number;
  priceUsd: number;
  liquidityUsd: number;
  poolAgeDays: number;
  holderCount: number;
  top10SharePct: number;
  volume24hUsd: number;
  holderGrowth7dPct: number;
  concentrationScore: number;
  liquidityScore: number;
  poolAgeScore: number;
  momentumScore: number;
  tailScopeScore: number;
  band: ScoreBand;
  riskFlags: RiskFlag[];
  rank: number;
}

export const WEIGHTS = {
  concentration: 0.3,
  liquidity: 0.3,
  poolAge: 0.15,
  momentum: 0.25,
} as const;

export function clamp(v: number, lo = 0, hi = 100): number {
  if (!Number.isFinite(v)) return 50;
  return Math.min(hi, Math.max(lo, v));
}

function num(v: number | undefined, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

/**
 * Holder-concentration score. A token whose top 10 holders own almost
 * everything scores near 0; a widely distributed token scores near 100.
 * When a Gini coefficient is available it is blended in (40% weight).
 * Missing top-10 share is neutral (50) rather than assumed healthy.
 */
export function concentrationScore(t: TokenInput): number {
  const top10 = num(t.top10SharePct, 50);
  const fromTop10 = 100 - top10 * 1.2;
  if (typeof t.gini === "number" && Number.isFinite(t.gini)) {
    const g = clamp(t.gini, 0, 1);
    return Math.round(clamp(0.6 * fromTop10 + 0.4 * (100 - g * 100)) * 10) / 10;
  }
  return Math.round(clamp(fromTop10) * 10) / 10;
}

/**
 * Liquidity-depth score on a log10 scale: $1k -> 0, $10k -> ~33,
 * $100k -> ~67, $1M+ -> 100. Zero/negative liquidity scores 0.
 */
export function liquidityScore(t: TokenInput): number {
  const liq = num(t.liquidityUsd, 0);
  if (liq <= 0) return 0;
  const s = ((Math.log10(liq + 1) - 3) / (6 - 3)) * 100;
  return Math.round(clamp(s) * 10) / 10;
}

/**
 * Pool-age score: saturating curve, 30 days -> ~63, 90 days -> ~95.
 * A brand-new pool scores near 0 no matter how hyped it is.
 */
export function poolAgeScore(t: TokenInput): number {
  const age = Math.max(0, num(t.poolAgeDays, 0));
  return Math.round(clamp(100 * (1 - Math.exp(-age / 30))) * 10) / 10;
}

/**
 * Momentum score: 7-day holder growth (heavier weight) blended with
 * the 7-day volume trend. Flat growth lands at 50.
 */
export function momentumScore(t: TokenInput): number {
  const growth = num(t.holderGrowth7dPct, 0);
  const trend = num(t.volumeTrend7dPct, 0);
  const fromGrowth = clamp(50 + growth * 0.5);
  const fromTrend = clamp(50 + trend * 0.3);
  return Math.round(clamp(0.65 * fromGrowth + 0.35 * fromTrend) * 10) / 10;
}

export function compositeScore(t: TokenInput): number {
  const s =
    WEIGHTS.concentration * concentrationScore(t) +
    WEIGHTS.liquidity * liquidityScore(t) +
    WEIGHTS.poolAge * poolAgeScore(t) +
    WEIGHTS.momentum * momentumScore(t);
  return Math.round(clamp(s) * 10) / 10;
}

export function scoreBand(score: number): ScoreBand {
  if (score >= 80) return "A";
  if (score >= 60) return "B";
  if (score >= 40) return "C";
  return "D";
}

/**
 * Risk flags are shape-based proxies, not verdicts. A flag means
 * "look closer", never "this token is a scam".
 */
export function riskFlags(t: TokenInput): RiskFlag[] {
  const flags: RiskFlag[] = [];
  const liq = num(t.liquidityUsd, 0);
  const top10 = num(t.top10SharePct, 50);
  const age = Math.max(0, num(t.poolAgeDays, 0));
  const holders = num(t.holderCount, 0);
  const vol24 = num(t.volume24hUsd, 0);

  const hasAnyData =
    t.liquidityUsd !== undefined ||
    t.holderCount !== undefined ||
    t.top10SharePct !== undefined;
  if (!hasAnyData) flags.push("NO_DATA");
  if (liq < 10_000) flags.push("LOW_LIQUIDITY");
  if (top10 >= 60) flags.push("HIGH_CONCENTRATION");
  if (age < 7 && top10 >= 60) flags.push("RUG_RISK");
  if (holders <= 1) flags.push("SINGLE_HOLDER");
  if (vol24 === 0 && age > 30) flags.push("STALE_POOL");
  const honeypotProxy =
    (top10 >= 70 && liq < 50_000) ||
    (holders > 0 && holders <= 5 && vol24 > 10_000) ||
    (t.mintAuthorityRenounced === false && top10 >= 80);
  if (honeypotProxy) flags.push("HONEYPOT_RISK");
  return flags;
}

export function analyzeToken(t: TokenInput): Omit<TokenAnalytics, "rank"> {
  const score = compositeScore(t);
  const trend = priceTrend7d(t);
  return {
    mint: t.mint,
    symbol: t.symbol,
    name: t.name ?? t.symbol,
    sector: normalizeSector(t.sector, t.symbol),
    priceTrend7d: trend,
    trend7dPct: trendChangePct(trend),
    priceUsd: num(t.priceUsd, 0),
    liquidityUsd: num(t.liquidityUsd, 0),
    poolAgeDays: Math.max(0, num(t.poolAgeDays, 0)),
    holderCount: Math.max(0, Math.floor(num(t.holderCount, 0))),
    top10SharePct: clamp(num(t.top10SharePct, 50), 0, 100),
    volume24hUsd: num(t.volume24hUsd, 0),
    holderGrowth7dPct: num(t.holderGrowth7dPct, 0),
    concentrationScore: concentrationScore(t),
    liquidityScore: liquidityScore(t),
    poolAgeScore: poolAgeScore(t),
    momentumScore: momentumScore(t),
    tailScopeScore: score,
    band: scoreBand(score),
    riskFlags: riskFlags(t),
  };
}

/** Analyze a list and rank it: score desc, then liquidity desc. */
export function analyzeTokens(tokens: TokenInput[]): TokenAnalytics[] {
  const rows = tokens.map(analyzeToken);
  rows.sort((a, b) => {
    if (b.tailScopeScore !== a.tailScopeScore)
      return b.tailScopeScore - a.tailScopeScore;
    return b.liquidityUsd - a.liquidityUsd;
  });
  return rows.map((r, i) => ({ ...r, rank: i + 1 }));
}

export interface SectorSummary {
  sector: Sector;
  count: number;
  avgScore: number;
  medianScore: number;
  topSymbol: string;
  topScore: number;
  flaggedCount: number;
}

/**
 * Per-sector roll-up for the sector / narrative view: how many tokens,
 * how healthy they are on average, and the best token in the sector.
 * Sorted by average score desc — the narrative that holds up best
 * floats to the top.
 */
export function summarizeSectors(rows: TokenAnalytics[]): SectorSummary[] {
  const groups = new Map<Sector, TokenAnalytics[]>();
  for (const r of rows) {
    const g = groups.get(r.sector) ?? [];
    g.push(r);
    groups.set(r.sector, g);
  }
  const out: SectorSummary[] = [];
  for (const [sector, g] of groups) {
    const scores = g.map((r) => r.tailScopeScore).sort((a, b) => a - b);
    const avg = g.reduce((s, r) => s + r.tailScopeScore, 0) / g.length;
    const median = scores[Math.floor(scores.length / 2)];
    const top = g.reduce((a, b) => (b.tailScopeScore > a.tailScopeScore ? b : a), g[0]);
    out.push({
      sector,
      count: g.length,
      avgScore: Math.round(avg * 10) / 10,
      medianScore: median,
      topSymbol: top.symbol,
      topScore: top.tailScopeScore,
      flaggedCount: g.filter((r) => r.riskFlags.length > 0).length,
    });
  }
  out.sort((a, b) => b.avgScore - a.avgScore);
  return out;
}
