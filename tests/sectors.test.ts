import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  analyzeToken,
  analyzeTokens,
  classifySector,
  normalizeSector,
  SECTORS,
  summarizeSectors,
} from "../src/scoring.ts";

const base = {
  mint: "So11111111111111111111111111111111111111112",
  symbol: "TEST",
  priceUsd: 0.01,
  liquidityUsd: 500_000,
  poolAgeDays: 120,
  holderCount: 10_000,
  top10SharePct: 20,
  gini: 0.3,
  volume24hUsd: 100_000,
  holderGrowth7dPct: 10,
  volumeTrend7dPct: 5,
  mintAuthorityRenounced: true,
  freezeAuthorityRenounced: true,
};

describe("classifySector", () => {
  it("meme markers classify as Meme", () => {
    for (const s of ["PEPEINU", "DOGE2", "MOONCAT", "SOLWIF", "PUMPMEME", "BANANAMAX", "TURBCOIN"]) {
      assert.equal(classifySector(s), "Meme", s);
    }
  });
  it("AI markers classify as AI", () => {
    for (const s of ["NEONAI", "QUANBOT", "TURBOAI", "GHOSTBOT"]) {
      assert.equal(classifySector(s), "AI", s);
    }
  });
  it("DeFi markers classify as DeFi", () => {
    for (const s of ["SOLSWAP", "CRYPDAO", "LUCKFI", "PIXELPAD"]) {
      assert.equal(classifySector(s), "DeFi", s);
    }
  });
  it("gaming markers classify as Gaming (incl. truncated VERSE)", () => {
    for (const s of ["ASTRVERS", "PIXELGEM", "STARPNK", "ROCKETX"]) {
      assert.equal(classifySector(s), "Gaming", s);
    }
  });
  it("infra markers classify as Infrastructure", () => {
    for (const s of ["SOLCHAIN", "SOLHUB", "ASTRLABS", "TURBOHUB"]) {
      assert.equal(classifySector(s), "Infrastructure", s);
    }
  });
  it("unmatched symbols fall back to Other, never crash", () => {
    assert.equal(classifySector("ZZZQQQ"), "Other");
    assert.equal(classifySector(""), "Other");
  });
  it("does not mistake CHAIN's inner AI for the AI sector", () => {
    assert.equal(classifySector("SOLCHAIN"), "Infrastructure");
  });
});

describe("normalizeSector", () => {
  it("keeps a valid provided sector", () => {
    assert.equal(normalizeSector("Gaming", "PEPEINU"), "Gaming");
  });
  it("falls back to classification for unknown / missing sectors", () => {
    assert.equal(normalizeSector("NotASector", "PEPEINU"), "Meme");
    assert.equal(normalizeSector(undefined, "SOLSWAP"), "DeFi");
  });
});

describe("analyzeToken sector + trend fields", () => {
  it("carries sector, a 7-point trend and its % change", () => {
    const r = analyzeToken({ ...base, symbol: "PEPEINU" });
    assert.equal(r.sector, "Meme");
    assert.equal(r.priceTrend7d.length, 7);
    assert.equal(r.priceTrend7d[6], 0.01);
    assert.equal(typeof r.trend7dPct, "number");
  });
  it("keeps an explicit sector from the input", () => {
    const r = analyzeToken({ ...base, sector: "AI" });
    assert.equal(r.sector, "AI");
  });
  it("trend series is deterministic per token", () => {
    const a = analyzeToken(base);
    const b = analyzeToken(base);
    assert.deepEqual(a.priceTrend7d, b.priceTrend7d);
  });
});

describe("summarizeSectors", () => {
  it("rolls up counts, averages and top token per sector, sorted by avg score", () => {
    const rows = analyzeTokens([
      { ...base, symbol: "PEPEINU", top10SharePct: 90, liquidityUsd: 500 },
      { ...base, symbol: "DOGE2", top10SharePct: 85, liquidityUsd: 800 },
      { ...base, symbol: "SOLSWAP" },
      { ...base, symbol: "NEONAI" },
    ]);
    const s = summarizeSectors(rows);
    assert.equal(s.length, 3, JSON.stringify(s));
    const meme = s.find((x) => x.sector === "Meme");
    assert.equal(meme.count, 2);
    assert.ok(meme.avgScore < 60, `meme avg ${meme.avgScore}`);
    assert.equal(meme.topSymbol, "DOGE2");
    assert.ok(s[0].avgScore >= s[s.length - 1].avgScore, "sorted by avg desc");
    assert.equal(s.find((x) => x.sector === "DeFi").count, 1);
  });
  it("handles an empty list", () => {
    assert.deepEqual(summarizeSectors([]), []);
  });
  it("every known sector label is in SECTORS", () => {
    assert.deepEqual([...SECTORS].sort(), ["AI", "DeFi", "Gaming", "Infrastructure", "Meme", "Other"]);
  });
});
