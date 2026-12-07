/**
 * Deterministic sample-data generator for the bundled snapshot.
 * Produces ~120 realistic long-tail Solana tokens across four
 * archetypes (healthy / mid / risky / degen) with correlated fields,
 * so the scoring engine has something real to chew on. The snapshot
 * is sample data for the demo — live data comes from CoinGecko.
 * Run: node scripts/generate-sample.mjs
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// mulberry32 — deterministic PRNG, fixed seed so the snapshot is stable.
function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261207);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const range = (lo, hi) => lo + rand() * (hi - lo);
const logRange = (lo, hi) => Math.exp(range(Math.log(lo), Math.log(hi)));

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const mint = () =>
  Array.from({ length: 44 }, () => B58[Math.floor(rand() * B58.length)]).join("");

const PRE = ["Sol", "Moon", "Pepe", "Doge", "Cat", "Pump", "Turbo", "Quantum", "Neon", "Astro", "Banana", "Rocket", "Pixel", "Ghost", "Lucky", "Hyper", "Crypto", "Meme", "Star", "Turbo"];
const MID = ["coin", "inu", "cat", "dog", "pad", "swap", "labs", "fi", "verse", "punk", "bot", "chain", "moon", "gem", "hub", "ai", "dao", "pepe", "wif", "max"];
const SUF = ["", "2", "X", "Pro", "DAO", "AI", "SOL", ""];

const used = new Set();
function uniqueSymbol() {
  for (let i = 0; i < 50; i++) {
    const s = (pick(PRE).slice(0, 4) + pick(MID)).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
    if (s.length >= 3 && !used.has(s)) {
      used.add(s);
      return s;
    }
  }
  return "TOK" + used.size;
}

// archetype: [weight, top10 range, liquidity range, age range, holders range, growth range]
const ARCHETYPES = [
  { w: 0.25, top10: [8, 28], liq: [200_000, 4_000_000], age: [60, 400], holders: [3_000, 80_000], growth: [2, 45], vol: [50_000, 900_000], renounced: true },
  { w: 0.45, top10: [25, 55], liq: [20_000, 400_000], age: [14, 180], holders: [400, 12_000], growth: [-15, 25], vol: [5_000, 120_000], renounced: true },
  { w: 0.20, top10: [55, 78], liq: [3_000, 60_000], age: [3, 45], holders: [80, 2_500], growth: [-30, 60], vol: [500, 40_000], renounced: false },
  { w: 0.10, top10: [70, 92], liq: [500, 12_000], age: [1, 10], holders: [15, 400], growth: [-40, 180], vol: [100, 25_000], renounced: false },
];

function pickArchetype() {
  const r = rand();
  let acc = 0;
  for (const a of ARCHETYPES) {
    acc += a.w;
    if (r <= acc) return a;
  }
  return ARCHETYPES[1];
}

// Sector / narrative classification from the symbol. Keep in sync with
// classifySector() in src/scoring.ts (same rules, same order).
function classifySector(symbol) {
  const s = String(symbol ?? "").toUpperCase();
  if (/^(PEPE|DOGE|CAT|MEME|PUMP|MOON|BANANA)/.test(s) || /(INU|CAT|DOG|PEPE|WIF|MOON|MAX|COIN)$/.test(s)) return "Meme";
  if (/AI$/.test(s) || /(BOT|NEON|QUANT)/.test(s)) return "AI";
  if (/(FI|SWAP|PAD|DAO)$/.test(s) || /SWAP/.test(s)) return "DeFi";
  if (/(VERS|PUNK|GEM)/.test(s) || /(PIXEL|GHOST|ASTRO|ROCKET|STAR)/.test(s)) return "Gaming";
  if (/(CHAIN|HUB|LABS)$/.test(s) || /(CHAIN|TURBO|HYPER|CRYPTO)/.test(s) || /^SOL/.test(s)) return "Infrastructure";
  return "Other";
}

const tokens = [];
for (let i = 0; i < 120; i++) {
  const a = pickArchetype();
  const symbol = uniqueSymbol();
  const name = symbol.charAt(0) + symbol.slice(1).toLowerCase();
  const top10 = range(a.top10[0], a.top10[1]);
  const liq = logRange(a.liq[0], a.liq[1]);
  const age = Math.round(range(a.age[0], a.age[1]));
  const holders = Math.round(logRange(a.holders[0], a.holders[1]));
  const growth = range(a.growth[0], a.growth[1]);
  tokens.push({
    mint: mint(),
    symbol,
    name: `${name} Token`,
    sector: classifySector(symbol),
    priceUsd: Number(logRange(0.000001, 2.5).toPrecision(4)),
    liquidityUsd: Math.round(liq),
    poolAgeDays: age,
    holderCount: holders,
    top10SharePct: Math.round(top10 * 10) / 10,
    gini: Math.round((top10 / 100 + range(-0.08, 0.08)) * 100) / 100,
    volume24hUsd: Math.round(logRange(a.vol[0], a.vol[1])),
    holderGrowth7dPct: Math.round(growth * 10) / 10,
    volumeTrend7dPct: Math.round(range(-40, 80) * 10) / 10,
    mintAuthorityRenounced: a.renounced,
    freezeAuthorityRenounced: a.renounced,
  });
}

const out = {
  generatedAt: new Date().toISOString(),
  source: "bundled sample snapshot (deterministic generator, seed 20261207) — demo data, replace with live CoinGecko data via `npm run build -- --live`",
  network: "solana",
  tokens,
};
writeFileSync(join(root, "data", "sample-tokens.json"), JSON.stringify(out, null, 2) + "\n");
console.log(`Wrote data/sample-tokens.json: ${tokens.length} tokens.`);
