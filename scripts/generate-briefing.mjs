/**
 * Generate the TailScope daily briefing from the bundled snapshot.
 *
 * Usage:  node scripts/generate-briefing.mjs [--date YYYY-MM-DD]
 * Writes data/briefing-YYYY-MM-DD.md and prints a one-line summary.
 * Offline by design: reads only data/sample-tokens.json, makes no
 * network calls, and the briefing says so in its header.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { buildBriefing, renderBriefingMarkdown } from "../src/briefing.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const snapshotPath = join(root, "data", "sample-tokens.json");
const outDir = join(root, "data");

function parseDateArg(argv) {
  const idx = argv.indexOf("--date");
  if (idx >= 0 && argv[idx + 1] && /^\d{4}-\d{2}-\d{2}$/.test(argv[idx + 1])) {
    return argv[idx + 1];
  }
  return new Date().toISOString().slice(0, 10);
}

function main() {
  const date = parseDateArg(process.argv.slice(2));
  const raw = JSON.parse(readFileSync(snapshotPath, "utf8"));
  const tokens = raw.tokens;
  const source = raw.source ?? "bundled snapshot (data/sample-tokens.json)";

  const briefing = buildBriefing(tokens, { date, source });
  const md = renderBriefingMarkdown(briefing);

  mkdirSync(outDir, { recursive: true });
  const outPath = join(outDir, `briefing-${date}.md`);
  writeFileSync(outPath, md);
  console.log(
    `Briefing ${date}: ${briefing.headline} Wrote ${outPath} (${briefing.tokenCount} tokens, ${briefing.flaggedCount} flagged).`,
  );
}

main();
