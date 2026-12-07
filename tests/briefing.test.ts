import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { analyzeTokens, summarizeSectors, type TokenInput } from "../src/scoring.ts";
import { buildBriefing, renderBriefingMarkdown } from "../src/briefing.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const snapshot = JSON.parse(readFileSync(join(root, "data", "sample-tokens.json"), "utf8")) as {
  tokens: TokenInput[];
  source?: string;
};
const tokens = snapshot.tokens;
const DATE = "2026-12-07";

function sentenceCount(s: string): number {
  return s.split(/(?<=[.!?])\s+/).filter((x) => x.trim().length > 0).length;
}

describe("buildBriefing — determinism", () => {
  it("same input yields byte-identical markdown", () => {
    const a = renderBriefingMarkdown(buildBriefing(tokens, { date: DATE, source: snapshot.source }));
    const b = renderBriefingMarkdown(buildBriefing(tokens, { date: DATE, source: snapshot.source }));
    assert.equal(a, b);
  });
  it("same input yields deep-equal briefing objects", () => {
    assert.deepEqual(
      buildBriefing(tokens, { date: DATE }),
      buildBriefing(tokens, { date: DATE }),
    );
  });
  it("a different date changes only the date line", () => {
    const a = renderBriefingMarkdown(buildBriefing(tokens, { date: "2026-12-07" }));
    const b = renderBriefingMarkdown(buildBriefing(tokens, { date: "2026-12-08" }));
    assert.notEqual(a, b);
    assert.equal(a.replace("2026-12-07", "2026-12-08"), b);
  });
});

describe("buildBriefing — top 5", () => {
  it("top 5 are the 5 highest-ranked tokens, in score order", () => {
    const b = buildBriefing(tokens, { date: DATE });
    const ranked = analyzeTokens(tokens);
    assert.equal(b.top5.length, 5);
    assert.deepEqual(
      b.top5.map((t) => t.symbol),
      ranked.slice(0, 5).map((r) => r.symbol),
    );
    for (let i = 1; i < b.top5.length; i++) {
      assert.ok(b.top5[i - 1].tailScopeScore >= b.top5[i].tailScopeScore);
    }
  });
  it("top token is LUCKFI at 86.9 (snapshot ground truth)", () => {
    const b = buildBriefing(tokens, { date: DATE });
    assert.equal(b.top5[0].symbol, "LUCKFI");
    assert.equal(b.top5[0].tailScopeScore, 86.9);
    assert.equal(b.top5[0].band, "A");
  });
});

describe("buildBriefing — flagged tokens", () => {
  it("includes every token that carries a risk flag, worst score first", () => {
    const b = buildBriefing(tokens, { date: DATE });
    const ranked = analyzeTokens(tokens);
    const expected = ranked.filter((r) => r.riskFlags.length > 0);
    assert.equal(b.flaggedCount, expected.length);
    assert.equal(b.flagged.length, expected.length);
    assert.deepEqual(
      b.flagged.map((t) => t.symbol).sort(),
      expected.map((r) => r.symbol).sort(),
    );
    for (let i = 1; i < b.flagged.length; i++) {
      assert.ok(b.flagged[i - 1].tailScopeScore <= b.flagged[i].tailScopeScore);
    }
    // Ground truth from M1: 37 of 120 tokens carry a flag.
    assert.equal(b.flaggedCount, 37);
  });
  it("every flagged entry lists at least one flag", () => {
    const b = buildBriefing(tokens, { date: DATE });
    assert.ok(b.flagged.every((t) => t.riskFlags.length > 0));
  });
});

describe("buildBriefing — sector rollup (M2 consistency)", () => {
  it("sectors match summarizeSectors over the same ranked rows", () => {
    const b = buildBriefing(tokens, { date: DATE });
    assert.deepEqual(b.sectors, summarizeSectors(analyzeTokens(tokens)));
  });
  it("sector counts sum to the token count", () => {
    const b = buildBriefing(tokens, { date: DATE });
    assert.equal(
      b.sectors.reduce((s, x) => s + x.count, 0),
      b.tokenCount,
    );
    assert.equal(b.tokenCount, 120);
  });
});

describe("buildBriefing — headline and narrative", () => {
  it("headline is at most 180 chars and names the top token", () => {
    const b = buildBriefing(tokens, { date: DATE });
    assert.ok(b.headline.length <= 180, `headline ${b.headline.length} chars: ${b.headline}`);
    assert.ok(b.headline.includes("LUCKFI"));
  });
  it("narrative is 2–4 sentences", () => {
    const b = buildBriefing(tokens, { date: DATE });
    const n = sentenceCount(b.narrative);
    assert.ok(n >= 2 && n <= 4, `expected 2–4 sentences, got ${n}: ${b.narrative}`);
  });
  it("narrative mentions the strongest and weakest sectors", () => {
    const b = buildBriefing(tokens, { date: DATE });
    assert.ok(b.narrative.includes("Gaming"));
    assert.ok(b.narrative.includes("DeFi"));
  });
});

describe("buildBriefing — momentum movers", () => {
  it("gainers are the 3 largest 7d gains, losers the 3 largest falls", () => {
    const b = buildBriefing(tokens, { date: DATE });
    const ranked = analyzeTokens(tokens);
    const sorted = [...ranked].sort((x, y) => y.trend7dPct - x.trend7dPct);
    assert.deepEqual(
      b.gainers.map((m) => m.symbol),
      sorted.slice(0, 3).map((r) => r.symbol),
    );
    assert.deepEqual(
      b.losers.map((m) => m.symbol),
      sorted.slice(-3).reverse().map((r) => r.symbol),
    );
    assert.ok(b.gainers[0].trend7dPct >= b.gainers[2].trend7dPct);
    assert.ok(b.losers[0].trend7dPct <= b.losers[2].trend7dPct);
  });
});

describe("renderBriefingMarkdown", () => {
  it("contains headline, top-5 table, sector table, flagged list and narrative", () => {
    const b = buildBriefing(tokens, { date: DATE, source: snapshot.source });
    const md = renderBriefingMarkdown(b);
    assert.ok(md.startsWith(`# TailScope Daily Briefing — ${DATE}`));
    assert.ok(md.includes(b.headline));
    assert.ok(md.includes("## Top 5 by TailScope Score"));
    assert.ok(md.includes("| 1 | LUCKFI |"));
    assert.ok(md.includes("## Sectors"));
    assert.ok(md.includes("| Meme | 72 |"));
    assert.ok(md.includes("## Biggest 7-day movers"));
    assert.ok(md.includes("## Flagged tokens"));
    assert.ok(md.includes("## What it means"));
    assert.ok(md.includes(b.narrative));
    // Honesty note: derived from the snapshot, not live prices.
    assert.ok(md.includes("not live prices"));
  });
  it("flagged section lists a known flagged token with its flags", () => {
    const b = buildBriefing(tokens, { date: DATE });
    const md = renderBriefingMarkdown(b);
    const worst = b.flagged[0];
    assert.ok(md.includes(`**${worst.symbol}**`));
    assert.ok(md.includes(worst.riskFlags[0]));
  });
});

describe("buildBriefing — empty input", () => {
  it("degrades gracefully with no tokens", () => {
    const b = buildBriefing([], { date: DATE });
    assert.equal(b.tokenCount, 0);
    assert.deepEqual(b.top5, []);
    assert.deepEqual(b.flagged, []);
    assert.deepEqual(b.sectors, []);
    assert.deepEqual(b.gainers, []);
    assert.deepEqual(b.losers, []);
    assert.equal(b.medianScore, null);
    assert.ok(b.headline.length <= 180);
    const md = renderBriefingMarkdown(b);
    assert.ok(md.includes("No tokens in the snapshot"));
  });
});
