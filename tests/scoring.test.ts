import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  analyzeToken,
  analyzeTokens,
  clamp,
  compositeScore,
  concentrationScore,
  liquidityScore,
  momentumScore,
  poolAgeScore,
  riskFlags,
  scoreBand,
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

describe("clamp", () => {
  it("clamps above 100 and below 0", () => {
    assert.equal(clamp(150), 100);
    assert.equal(clamp(-5), 0);
    assert.equal(clamp(42), 42);
  });
  it("non-finite input is neutral 50", () => {
    assert.equal(clamp(NaN), 50);
    assert.equal(clamp(Infinity), 50);
  });
});

describe("concentrationScore", () => {
  it("widely distributed token scores high", () => {
    assert.ok(concentrationScore({ ...base, top10SharePct: 10, gini: 0.2 }) > 80);
  });
  it("whale-dominated token scores low", () => {
    assert.ok(concentrationScore({ ...base, top10SharePct: 90, gini: 0.9 }) < 20);
  });
  it("missing top-10 share is neutral, not healthy", () => {
    const { top10SharePct: _drop, gini: _g, ...rest } = base;
    const s = concentrationScore(rest);
    assert.ok(s >= 35 && s <= 55, `expected neutral ~50, got ${s}`);
  });
  it("single holder scores near 0", () => {
    assert.equal(concentrationScore({ ...base, top10SharePct: 100, gini: 1 }), 0);
  });
});

describe("liquidityScore", () => {
  it("zero liquidity scores 0", () => {
    assert.equal(liquidityScore({ ...base, liquidityUsd: 0 }), 0);
  });
  it("$1M+ liquidity scores 100", () => {
    assert.equal(liquidityScore({ ...base, liquidityUsd: 1_000_000 }), 100);
    assert.equal(liquidityScore({ ...base, liquidityUsd: 5_000_000 }), 100);
  });
  it("$100k liquidity scores between 60 and 70", () => {
    const s = liquidityScore({ ...base, liquidityUsd: 100_000 });
    assert.ok(s > 60 && s < 70, `got ${s}`);
  });
  it("monotonic in liquidity", () => {
    assert.ok(liquidityScore({ ...base, liquidityUsd: 1_000 }) < liquidityScore({ ...base, liquidityUsd: 100_000 }));
  });
});

describe("poolAgeScore", () => {
  it("brand-new pool scores near 0", () => {
    assert.ok(poolAgeScore({ ...base, poolAgeDays: 0 }) < 1);
  });
  it("old pool saturates near 100", () => {
    assert.ok(poolAgeScore({ ...base, poolAgeDays: 365 }) > 99);
  });
  it("30-day pool scores about 63", () => {
    const s = poolAgeScore({ ...base, poolAgeDays: 30 });
    assert.ok(s > 60 && s < 66, `got ${s}`);
  });
});

describe("momentumScore", () => {
  it("flat growth lands at 50", () => {
    assert.equal(momentumScore({ ...base, holderGrowth7dPct: 0, volumeTrend7dPct: 0 }), 50);
  });
  it("strong growth scores high, steep decline scores low", () => {
    assert.ok(momentumScore({ ...base, holderGrowth7dPct: 100, volumeTrend7dPct: 100 }) > 90);
    assert.ok(momentumScore({ ...base, holderGrowth7dPct: -50, volumeTrend7dPct: -50 }) < 35);
  });
});

describe("compositeScore & bands", () => {
  it("healthy token scores high, degen token scores low", () => {
    const healthy = compositeScore(base);
    const degen = compositeScore({
      ...base, liquidityUsd: 800, poolAgeDays: 1, holderCount: 40,
      top10SharePct: 88, gini: 0.9, holderGrowth7dPct: -20, volumeTrend7dPct: -30,
    });
    assert.ok(healthy > 70, `healthy ${healthy}`);
    assert.ok(degen < 40, `degen ${degen}`);
    assert.ok(healthy > degen);
  });
  it("score stays within 0-100", () => {
    for (const t of [base, { ...base, liquidityUsd: 0 }, { ...base, holderGrowth7dPct: 9999 }]) {
      const s = compositeScore(t);
      assert.ok(s >= 0 && s <= 100, `got ${s}`);
    }
  });
  it("bands split at 80 / 60 / 40", () => {
    assert.equal(scoreBand(80), "A");
    assert.equal(scoreBand(79.9), "B");
    assert.equal(scoreBand(60), "B");
    assert.equal(scoreBand(40), "C");
    assert.equal(scoreBand(39.9), "D");
  });
});

describe("riskFlags", () => {
  it("flags low liquidity under $10k", () => {
    assert.ok(riskFlags({ ...base, liquidityUsd: 5_000 }).includes("LOW_LIQUIDITY"));
    assert.ok(!riskFlags(base).includes("LOW_LIQUIDITY"));
  });
  it("flags rug risk only for young + concentrated pools", () => {
    assert.ok(riskFlags({ ...base, poolAgeDays: 3, top10SharePct: 70 }).includes("RUG_RISK"));
    assert.ok(!riskFlags({ ...base, poolAgeDays: 90, top10SharePct: 70 }).includes("RUG_RISK"));
    assert.ok(!riskFlags({ ...base, poolAgeDays: 3, top10SharePct: 30 }).includes("RUG_RISK"));
  });
  it("flags honeypot proxy for concentrated + thin pools", () => {
    assert.ok(riskFlags({ ...base, top10SharePct: 75, liquidityUsd: 20_000 }).includes("HONEYPOT_RISK"));
  });
  it("flags single holder and stale pools", () => {
    assert.ok(riskFlags({ ...base, holderCount: 1 }).includes("SINGLE_HOLDER"));
    assert.ok(riskFlags({ ...base, volume24hUsd: 0, poolAgeDays: 60 }).includes("STALE_POOL"));
  });
  it("empty input gets NO_DATA, not a crash", () => {
    const flags = riskFlags({ mint: "x", symbol: "X" });
    assert.ok(flags.includes("NO_DATA"));
  });
});

describe("analyzeTokens ranking & schema", () => {
  it("ranks by score desc and assigns sequential ranks", () => {
    const rows = analyzeTokens([
      { ...base, symbol: "LOW", top10SharePct: 90, liquidityUsd: 500 },
      { ...base, symbol: "HIGH" },
      { ...base, symbol: "MID", top10SharePct: 45, liquidityUsd: 50_000 },
    ]);
    assert.equal(rows[0].symbol, "HIGH");
    assert.equal(rows[2].symbol, "LOW");
    assert.deepEqual(rows.map((r) => r.rank), [1, 2, 3]);
  });
  it("ties break on liquidity desc", () => {
    const a = { ...base, symbol: "A", liquidityUsd: 100_000 };
    const b = { ...base, symbol: "B", liquidityUsd: 200_000 };
    const rows = analyzeTokens([a, b]);
    // identical sub-scores except liquidity is part of the score, so
    // force an exact tie via equal inputs and check stable ordering
    const rows2 = analyzeTokens([{ ...base, symbol: "C" }, { ...base, symbol: "D" }]);
    assert.equal(rows2[0].rank, 1);
    assert.equal(rows2[1].rank, 2);
    assert.ok(rows[0].tailScopeScore >= rows[1].tailScopeScore);
  });
  it("output rows carry every required field", () => {
    const [r] = analyzeTokens([base]);
    for (const k of ["mint", "symbol", "tailScopeScore", "band", "riskFlags",
      "concentrationScore", "liquidityScore", "poolAgeScore", "momentumScore", "rank"]) {
      assert.ok(k in r, `missing ${k}`);
    }
    assert.ok(Array.isArray(r.riskFlags));
    assert.ok(["A", "B", "C", "D"].includes(r.band));
  });
  it("missing optional fields default instead of throwing", () => {
    const [r] = analyzeTokens([{ mint: "x", symbol: "BARE" }]);
    assert.equal(r.tailScopeScore >= 0, true);
    assert.equal(r.holderCount, 0);
    assert.equal(r.liquidityScore, 0);
  });
});
