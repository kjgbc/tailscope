/**
 * Build step: read the token snapshot, run the TailScope analytics
 * engine, and write the ranked board the dashboard renders.
 *
 * Usage:  node src/build.ts [--live]
 *   --live  try CoinGecko first (needs COINGECKO_API_KEY for full
 *           access; without it the public endpoint is attempted and
 *           any failure falls back to the bundled snapshot).
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { analyzeTokens, summarizeSectors, type TokenInput } from "./scoring.ts";
import { fetchLiveOrNull } from "./coingecko.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const snapshotPath = join(root, "data", "sample-tokens.json");
const outDir = join(root, "dashboard");
const outPath = join(outDir, "analytics.json");

const live = process.argv.includes("--live");

async function main(): Promise<void> {
  const raw = JSON.parse(readFileSync(snapshotPath, "utf8")) as {
    tokens: TokenInput[];
    generatedAt?: string;
    source?: string;
  };
  let tokens: TokenInput[] = raw.tokens;

  if (live) {
    const mints = tokens.map((t) => t.mint);
    const liveRows = await fetchLiveOrNull(mints);
    if (liveRows && liveRows.length > 0) {
      const byMint = new Map(liveRows.map((r) => [r.mint, r]));
      tokens = tokens.map((t) => {
        const g = byMint.get(t.mint);
        if (!g) return t;
        return {
          ...t,
          priceUsd: g.priceUsd || t.priceUsd,
          liquidityUsd: g.liquidityUsd || t.liquidityUsd,
          volume24hUsd: g.volume24hUsd || t.volume24hUsd,
        };
      });
      console.log(`Live CoinGecko refresh: ${liveRows.length} tokens updated.`);
    } else {
      console.log("Live CoinGecko fetch unavailable — using bundled snapshot.");
    }
  }

  const ranked = analyzeTokens(tokens);
  const bands = { A: 0, B: 0, C: 0, D: 0 } as Record<string, number>;
  const flagCounts: Record<string, number> = {};
  for (const r of ranked) {
    bands[r.band]++;
    for (const f of r.riskFlags) flagCounts[f] = (flagCounts[f] ?? 0) + 1;
  }

  const payload = {
    generatedAt: new Date().toISOString(),
    source: live ? "coingecko+snapshot" : "bundled snapshot (data/sample-tokens.json)",
    tokenCount: ranked.length,
    summary: {
      bands,
      flagCounts,
      sectors: summarizeSectors(ranked),
      topScore: ranked[0]?.tailScopeScore ?? null,
      medianScore:
        ranked.length > 0
          ? ranked[Math.floor(ranked.length / 2)].tailScopeScore
          : null,
    },
    tokens: ranked,
  };

  mkdirSync(outDir, { recursive: true });
  writeFileSync(outPath, JSON.stringify(payload, null, 2) + "\n");
  console.log(
    `Wrote ${outPath}: ${ranked.length} tokens ranked ` +
      `(A:${bands.A} B:${bands.B} C:${bands.C} D:${bands.D}). ` +
      `Top: ${ranked[0]?.symbol ?? "-"} (${ranked[0]?.tailScopeScore ?? "-"})`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
