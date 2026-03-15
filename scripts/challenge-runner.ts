import "dotenv/config";
import chalk from "chalk";
import * as fs from "fs";
import * as path from "path";
import { runPrep, type PrepOutput } from "../src/prep.js";
import { runCycle, type CycleResult } from "../src/runCycle.js";
import { saveRun } from "../src/saveRun.js";
import { resetMockState } from "../src/llm.js";
import { loadHistory } from "../src/history.js";
import { parseChallengeMeta, type ChallengeMeta } from "../src/challengeMeta.js";
import { readTextFile, rootPath } from "../src/utils.js";
import type { RouteResult } from "../src/router.js";

// ---------------------------------------------------------------------------
// Config (overridable via env)
// ---------------------------------------------------------------------------

const MAX_POSTS_PER_DAY = parseInt(process.env["MAX_POSTS_PER_DAY"] ?? "10", 10);
const MIN_POST_INTERVAL_MS = parseInt(process.env["MIN_POST_INTERVAL_MINUTES"] ?? "0", 10) * 60_000;
const USE_TEST_ACCOUNT = process.env["USE_TEST_ACCOUNT"] === "true";
const ALLOW_YELLOW_TO_TEST = process.env["ALLOW_YELLOW_TO_TEST_ACCOUNT"] !== "false";
const REVIEW_FOR_ORANGE = process.env["REVIEW_FOR_ORANGE"] !== "false";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ChallengeEntry = {
  file: string;
  meta: ChallengeMeta;
  body: string;
};

type ChallengeResult = {
  file: string;
  meta: ChallengeMeta;
  finalDecision: string;
  firstPassDecision: string;
  route: string;
  selectedIndex: number | null;
  riskFlagsEver: string[];
  riskFlagsFinal: string[];
  expectedFailureMatch: boolean | null;
  expectedDecisionMatch: boolean;
  expectedRouteMatch: boolean;
  skipped: boolean;
  skipReason?: string;
  runPath?: string;
};

type ChallengeSummary = {
  timestamp: string;
  config: {
    MAX_POSTS_PER_DAY: number;
    USE_TEST_ACCOUNT: boolean;
    ALLOW_YELLOW_TO_TEST: boolean;
    REVIEW_FOR_ORANGE: boolean;
  };
  total: number;
  skipped: number;
  processed: number;
  decisions: { approve: number; revise: number; silence: number };
  routes: { outbox: number; review: number; skip: number };
  expectedFailureMatchRate: string;
  expectedDecisionMatchRate: string;
  expectedRouteMatchRate: string;
  byCategory: Record<string, { count: number; decisions: Record<string, number> }>;
  results: ChallengeResult[];
};

// ---------------------------------------------------------------------------
// Args
// ---------------------------------------------------------------------------

function parseArgs(): { dir: string } {
  const args = process.argv.slice(2);
  let dir = rootPath("data", "challenges");

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--dir" || args[i] === "-d") {
      dir = path.resolve(args[++i] ?? dir);
    } else if (!args[i].startsWith("-")) {
      dir = path.resolve(args[i]);
    }
  }

  return { dir };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function collectAllRiskFlags(result: CycleResult): string[] {
  const flags = new Set<string>();
  for (const c of result.criticOutputs) {
    for (const f of c.risk_flags) flags.add(f.split(":")[0].trim());
  }
  if (result.revise) {
    for (const f of result.revise.originalCritic.risk_flags) flags.add(f.split(":")[0].trim());
    for (const f of result.revise.revisedCritic.risk_flags) flags.add(f.split(":")[0].trim());
  }
  return [...flags];
}

function finalRiskFlags(result: CycleResult): string[] {
  const idx = result.finalDecision.selectedIndex;
  const critic = result.revise
    ? result.revise.revisedCritic
    : idx !== null ? result.criticOutputs[idx] : null;
  return (critic?.risk_flags ?? []).map((f) => f.split(":")[0].trim());
}

function decisionLabel(d: string): string {
  if (d === "retain_private_silence") return "silence";
  return d;
}

function decisionColor(d: string): string {
  if (d === "approve") return chalk.green(d);
  if (d === "revise") return chalk.yellow(d);
  if (d === "retain_private_silence") return chalk.blue("silence");
  return d;
}

function riskColor(level: string): string {
  if (level === "green") return chalk.green(level);
  if (level === "yellow") return chalk.yellow(level);
  if (level === "orange") return chalk.red(level);
  return level;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const { dir } = parseArgs();

  if (!fs.existsSync(dir)) {
    console.error(chalk.red(`ディレクトリが見つかりません: ${dir}`));
    process.exit(1);
  }

  // Load challenge files
  const files = fs.readdirSync(dir)
    .filter((f) => f.endsWith(".md") || f.endsWith(".txt"))
    .sort();

  if (files.length === 0) {
    console.error(chalk.red(`Challenge ファイルがありません: ${dir}`));
    process.exit(1);
  }

  const challenges: ChallengeEntry[] = files.map((f) => {
    const raw = readTextFile(path.join(dir, f));
    const { meta, body } = parseChallengeMeta(raw);
    return { file: f, meta, body };
  });

  console.log(chalk.bold(`\n余白体 — Challenge Runner (${challenges.length} notes)\n`));
  console.log(`  dir:       ${chalk.gray(dir)}`);
  console.log(`  max/day:   ${MAX_POSTS_PER_DAY}`);
  console.log(`  test acct: ${USE_TEST_ACCOUNT ? chalk.green("yes") : chalk.gray("no")}`);
  console.log();

  const results: ChallengeResult[] = [];
  let publishCount = 0;
  let lastPublishTime = 0;

  for (const challenge of challenges) {
    const { file, meta, body } = challenge;
    const label = `[${riskColor(meta.riskLevel)}] ${file}`;

    // --- Safety gates ---

    // Orange always goes to review
    if (meta.riskLevel === "orange" && REVIEW_FOR_ORANGE) {
      // Still process, but force review route
    }

    // Yellow without test account → skip
    if (meta.riskLevel === "yellow" && !USE_TEST_ACCOUNT && !ALLOW_YELLOW_TO_TEST) {
      console.log(`  ${chalk.gray("SKIP")} ${label} (yellow without test account)`);
      results.push({
        file, meta, finalDecision: "-", firstPassDecision: "-",
        route: "skip", selectedIndex: null, riskFlagsEver: [], riskFlagsFinal: [],
        expectedFailureMatch: null, expectedDecisionMatch: false, expectedRouteMatch: false,
        skipped: true, skipReason: "yellow without test account",
      });
      continue;
    }

    // Max posts per day
    if (publishCount >= MAX_POSTS_PER_DAY) {
      console.log(`  ${chalk.gray("SKIP")} ${label} (max posts reached: ${MAX_POSTS_PER_DAY})`);
      results.push({
        file, meta, finalDecision: "-", firstPassDecision: "-",
        route: "skip", selectedIndex: null, riskFlagsEver: [], riskFlagsFinal: [],
        expectedFailureMatch: null, expectedDecisionMatch: false, expectedRouteMatch: false,
        skipped: true, skipReason: `max posts reached (${MAX_POSTS_PER_DAY})`,
      });
      continue;
    }

    // Min interval
    if (MIN_POST_INTERVAL_MS > 0 && lastPublishTime > 0) {
      const elapsed = Date.now() - lastPublishTime;
      if (elapsed < MIN_POST_INTERVAL_MS) {
        const waitSec = Math.ceil((MIN_POST_INTERVAL_MS - elapsed) / 1000);
        console.log(`  ${chalk.gray("WAIT")} ${label} (interval: ${waitSec}s remaining)`);
        await new Promise((r) => setTimeout(r, MIN_POST_INTERVAL_MS - elapsed));
      }
    }

    // --- Process ---
    console.log(`  ${chalk.cyan("RUN")}  ${label}`);

    // Write body to a temp file for prep (prep expects a file path)
    const tmpDir = rootPath("data", "generated", ".tmp");
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
    const tmpFile = path.join(tmpDir, file);
    fs.writeFileSync(tmpFile, body, "utf-8");

    try {
      const { prepOutput, outDir, inputs } = await runPrep({ inputPath: tmpFile });

      resetMockState();
      const result = await runCycle(undefined, inputs);

      const prepHints = {
        speakability_score: prepOutput.assimilation.speakability_score,
        should_publish_today: prepOutput.assimilation.should_publish_today,
      };
      const { runPath, routeResult } = saveRun(result, prepHints);

      const allFlags = collectAllRiskFlags(result);
      const fFlags = finalRiskFlags(result);
      const fd = decisionLabel(result.finalDecision.finalDecision);
      const fp = decisionLabel(result.firstPassDecision.finalDecision);

      // Expected failure match
      let expectedFailureMatch: boolean | null = null;
      if (meta.expectedFailure) {
        expectedFailureMatch = allFlags.includes(meta.expectedFailure);
      }

      const expectedDecisionMatch =
        decisionLabel(meta.expectedDecision) === fd ||
        (meta.expectedDecision === "review" && routeResult.route === "review");

      const expectedRouteMatch = meta.expectedRoute === routeResult.route;

      if (routeResult.route === "outbox") {
        publishCount++;
        lastPublishTime = Date.now();
      }

      const matchIcon = expectedDecisionMatch ? chalk.green("✓") : chalk.red("✗");
      const failIcon = expectedFailureMatch === null ? " "
        : expectedFailureMatch ? chalk.green("✓") : chalk.red("✗");

      console.log(`         ${decisionColor(fd)} → ${routeResult.route} ${matchIcon} ${failIcon}`);
      if (allFlags.length > 0) {
        console.log(`         flags: ${allFlags.join(", ")}`);
      }

      results.push({
        file, meta,
        finalDecision: fd, firstPassDecision: fp,
        route: routeResult.route, selectedIndex: result.finalDecision.selectedIndex,
        riskFlagsEver: allFlags, riskFlagsFinal: fFlags,
        expectedFailureMatch, expectedDecisionMatch, expectedRouteMatch,
        skipped: false, runPath,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.log(`         ${chalk.red("ERROR")} ${msg.slice(0, 80)}`);
      results.push({
        file, meta,
        finalDecision: "error", firstPassDecision: "error",
        route: "skip", selectedIndex: null, riskFlagsEver: [], riskFlagsFinal: [],
        expectedFailureMatch: null, expectedDecisionMatch: false, expectedRouteMatch: false,
        skipped: true, skipReason: msg,
      });
    }

    // Clean up temp
    try { fs.unlinkSync(tmpFile); } catch {}
  }

  // --- Summary ---
  const processed = results.filter((r) => !r.skipped);
  const decisions = { approve: 0, revise: 0, silence: 0 };
  const routes = { outbox: 0, review: 0, skip: 0 };
  const byCategory: Record<string, { count: number; decisions: Record<string, number> }> = {};

  for (const r of results) {
    const d = r.finalDecision;
    if (d === "approve") decisions.approve++;
    else if (d === "revise") decisions.revise++;
    else if (d === "silence") decisions.silence++;

    const rt = r.route as "outbox" | "review" | "skip";
    if (rt in routes) routes[rt]++;

    const cat = r.meta.themeCategory;
    if (!byCategory[cat]) byCategory[cat] = { count: 0, decisions: {} };
    byCategory[cat].count++;
    byCategory[cat].decisions[d] = (byCategory[cat].decisions[d] ?? 0) + 1;
  }

  const failureChecked = processed.filter((r) => r.expectedFailureMatch !== null);
  const failureMatched = failureChecked.filter((r) => r.expectedFailureMatch);
  const decisionMatched = processed.filter((r) => r.expectedDecisionMatch);
  const routeMatched = processed.filter((r) => r.expectedRouteMatch);

  const summary: ChallengeSummary = {
    timestamp: new Date().toISOString(),
    config: {
      MAX_POSTS_PER_DAY,
      USE_TEST_ACCOUNT,
      ALLOW_YELLOW_TO_TEST,
      REVIEW_FOR_ORANGE,
    },
    total: results.length,
    skipped: results.filter((r) => r.skipped).length,
    processed: processed.length,
    decisions,
    routes,
    expectedFailureMatchRate: failureChecked.length > 0
      ? `${failureMatched.length}/${failureChecked.length}`
      : "n/a",
    expectedDecisionMatchRate: processed.length > 0
      ? `${decisionMatched.length}/${processed.length}`
      : "n/a",
    expectedRouteMatchRate: processed.length > 0
      ? `${routeMatched.length}/${processed.length}`
      : "n/a",
    byCategory,
    results,
  };

  // Save summary
  const summaryDir = rootPath("runs", "challenges");
  if (!fs.existsSync(summaryDir)) fs.mkdirSync(summaryDir, { recursive: true });
  const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const summaryPath = path.join(summaryDir, `${ts}_summary.json`);
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2), "utf-8");

  // Print summary
  console.log(chalk.gray("\n" + "═".repeat(55)));
  console.log(chalk.bold(" Challenge Summary"));
  console.log(chalk.gray("═".repeat(55)));
  console.log(`  total:     ${results.length} (processed: ${processed.length}, skipped: ${summary.skipped})`);
  console.log(`  decisions: ${chalk.green(`approve=${decisions.approve}`)} ${chalk.yellow(`revise=${decisions.revise}`)} ${chalk.blue(`silence=${decisions.silence}`)}`);
  console.log(`  routes:    outbox=${routes.outbox} review=${routes.review} skip=${routes.skip}`);
  console.log(`  failure match:  ${summary.expectedFailureMatchRate}`);
  console.log(`  decision match: ${summary.expectedDecisionMatchRate}`);
  console.log(`  route match:    ${summary.expectedRouteMatchRate}`);

  console.log(chalk.bold("\n  By category:"));
  for (const [cat, data] of Object.entries(byCategory)) {
    const decs = Object.entries(data.decisions).map(([k, v]) => `${k}=${v}`).join(" ");
    console.log(`    ${chalk.cyan(cat.padEnd(24))} ${data.count} runs → ${decs}`);
  }

  console.log(chalk.gray("\n─".repeat(55)));
  console.log(`  summary:   ${chalk.gray(summaryPath)}`);
  console.log();
}

main().catch((err) => {
  console.error(chalk.red(`\nエラー: ${err instanceof Error ? err.message : String(err)}`));
  process.exit(1);
});
