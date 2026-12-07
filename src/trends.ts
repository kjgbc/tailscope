/**
 * Deterministic 7-day price-trend series for the dashboard sparklines.
 *
 * No live history is available from the free CoinGecko endpoints used by
 * this project, so the series is *derived* from the snapshot itself:
 * the 7-day holder-growth figure sets the drift, the 7-day volume trend
 * sets the volatility, and a per-token seeded PRNG (seeded from the mint)
 * supplies the day-to-day wobble. Same input always yields the same
 * series — the demo is reproducible and the series is honest about what
 * it is: a shape derived from the 7-day momentum already in the data,
 * not fetched price history. Live history can replace it when the
 * CoinGecko Analyst plan is wired in.
 */

export interface TrendInput {
  mint: string;
  priceUsd?: number;
  holderGrowth7dPct?: number;
  volumeTrend7dPct?: number;
}

/** FNV-1a 32-bit hash — deterministic seed from a mint address. */
export function hashSeed(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32 — same deterministic PRNG family as the sample generator. */
export function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return function () {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function num(v: number | undefined, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

/**
 * 7 daily closing prices, oldest first, newest (= current price) last.
 * Returns 7 zeros when there is no usable price.
 */
export function priceTrend7d(t: TrendInput): number[] {
  const price = num(t.priceUsd, 0);
  if (price <= 0) return [0, 0, 0, 0, 0, 0, 0];
  const rand = mulberry32(hashSeed(t.mint || "x"));
  // Drift: spread the 7-day holder growth evenly across the week.
  const growth = Math.max(-80, Math.min(200, num(t.holderGrowth7dPct, 0)));
  const drift = growth / 100 / 7;
  // Volatility: busier tokens wobble more (2%–8% daily).
  const vol =
    0.02 + (Math.min(Math.abs(num(t.volumeTrend7dPct, 0)), 100) / 100) * 0.06;
  const out = new Array<number>(7);
  out[6] = Number(price.toPrecision(4));
  let p = price;
  for (let i = 5; i >= 0; i--) {
    const r = drift + (rand() - 0.5) * 2 * vol;
    p = p / (1 + r);
    if (!Number.isFinite(p) || p <= 0) p = price;
    out[i] = Number(p.toPrecision(4));
  }
  return out;
}

/** % change from the first to the last point of a trend series. */
export function trendChangePct(series: number[]): number {
  if (!series || series.length < 2 || series[0] <= 0) return 0;
  const pct = ((series[series.length - 1] / series[0]) - 1) * 100;
  return Math.round(pct * 10) / 10;
}
