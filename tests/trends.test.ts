import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { hashSeed, mulberry32, priceTrend7d, trendChangePct } from "../src/trends.ts";

const base = {
  mint: "So11111111111111111111111111111111111111112",
  symbol: "TEST",
  priceUsd: 0.5,
  holderGrowth7dPct: 14,
  volumeTrend7dPct: 20,
};

describe("hashSeed / mulberry32", () => {
  it("same string always yields the same seed", () => {
    assert.equal(hashSeed("abc"), hashSeed("abc"));
    assert.notEqual(hashSeed("abc"), hashSeed("abd"));
  });
  it("mulberry32 is deterministic per seed", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
    assert.ok(mulberry32(42)() >= 0 && mulberry32(42)() < 1);
  });
});

describe("priceTrend7d", () => {
  it("returns 7 points, newest (= current price) last", () => {
    const s = priceTrend7d(base);
    assert.equal(s.length, 7);
    assert.equal(s[6], 0.5);
  });
  it("is deterministic: same mint, same series", () => {
    assert.deepEqual(priceTrend7d(base), priceTrend7d(base));
  });
  it("different mints give different series", () => {
    const a = priceTrend7d(base);
    const b = priceTrend7d({ ...base, mint: "So22222222222222222222222222222222222222222" });
    assert.notDeepEqual(a, b);
  });
  it("all points are positive finite numbers", () => {
    for (const s of [priceTrend7d(base), priceTrend7d({ ...base, holderGrowth7dPct: -60 })]) {
      assert.ok(s.every((v) => Number.isFinite(v) && v > 0), JSON.stringify(s));
    }
  });
  it("strong positive growth trends upward overall", () => {
    const s = priceTrend7d({ ...base, holderGrowth7dPct: 200, volumeTrend7dPct: 0 });
    assert.ok(s[6] > s[0], `expected upward trend, got ${JSON.stringify(s)}`);
    assert.ok(trendChangePct(s) > 0);
  });
  it("strong negative growth trends downward overall", () => {
    const s = priceTrend7d({ ...base, holderGrowth7dPct: -80, volumeTrend7dPct: 0 });
    assert.ok(s[6] < s[0], `expected downward trend, got ${JSON.stringify(s)}`);
    assert.ok(trendChangePct(s) < 0);
  });
  it("zero / missing price yields a flat zero series", () => {
    assert.deepEqual(priceTrend7d({ ...base, priceUsd: 0 }), [0, 0, 0, 0, 0, 0, 0]);
    assert.deepEqual(priceTrend7d({ mint: "x" }), [0, 0, 0, 0, 0, 0, 0]);
  });
  it("trendChangePct is 0 for a flat or empty series", () => {
    assert.equal(trendChangePct([1, 1, 1, 1, 1, 1, 1]), 0);
    assert.equal(trendChangePct([0, 0, 0, 0, 0, 0, 0]), 0);
    assert.equal(trendChangePct([]), 0);
    assert.equal(trendChangePct([1, 2]), 100);
  });
});
