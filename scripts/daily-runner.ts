import "dotenv/config";
import chalk from "chalk";
import * as fs from "fs";
import * as path from "path";
import { runPrep } from "../src/prep.js";
import { runCycle } from "../src/runCycle.js";
import { saveRun } from "../src/saveRun.js";
import { resetMockState } from "../src/llm.js";
import { loadHistory } from "../src/history.js";
import { rootPath } from "../src/utils.js";

// ---------------------------------------------------------------------------
// Args
// ---------------------------------------------------------------------------

function parseArgs(): { inputPath: string | null; postsPath: string | null; dryRun: boolean } {
  const args = process.argv.slice(2);
  let inputPath: string | null = null;
  let postsPath: string | null = null;
  let dryRun = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--input" || arg === "-i") {
      inputPath = args[++i] ?? null;
    } else if (arg === "--posts") {
      postsPath = args[++i] ?? null;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (!arg.startsWith("-")) {
      inputPath = arg;
    }
  }

  return { inputPath, postsPath, dryRun };
}

// ---------------------------------------------------------------------------
// Pick input file
// ---------------------------------------------------------------------------

function pickInput(explicit: string | null): string {
  if (explicit) return path.resolve(explicit);

  const rawDir = rootPath("data", "raw");
  if (!fs.existsSync(rawDir)) {
    throw new Error(`data/raw/ が見つかりません`);
  }

  const files = fs.readdirSync(rawDir)
    .filter((f) => f.endsWith(".md") || f.endsWith(".txt"))
    .map((f) => ({
      name: f,
      mtime: fs.statSync(path.join(rawDir, f)).mtimeMs,
    }))
    .sort((a, b) => b.mtime - a.mtime);

  if (files.length === 0) {
    throw new Error(`data/raw/ にメモファイルがありません (.md / .txt)`);
  }

  return path.join(rawDir, files[0].name);
}

// ---------------------------------------------------------------------------
// Display helpers
// ---------------------------------------------------------------------------

function scoreColor(v: number): string {
  const s = v.toFixed(2);
  if (v >= 0.6) return chalk.green(s);
  if (v >= 0.3) return chalk.yellow(s);
  return chalk.red(s);
}

function decisionColor(d: string): string {
  if (d === "approve") return chalk.green(d);
  if (d === "revise") return chalk.yellow(d);
  if (d === "retain_private_silence") return chalk.blue("silence");
  return d;
}

function decisionEmoji(d: string): string {
  if (d === "approve") return "✓";
  if (d === "revise") return "△";
  if (d === "retain_private_silence") return "—";
  return "?";
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const { inputPath: explicitInput, postsPath, dryRun } = parseArgs();

  const inputPath = pickInput(explicitInput);
  const inputName = path.basename(inputPath);
  const today = new Date().toISOString().slice(0, 10);
  const historyCount = loadHistory().length;

  console.log(chalk.bold(`\n余白体 — Daily Runner [${today}]\n`));
  console.log(`  input:   ${chalk.white(inputName)}`);
  console.log(`  history: ${chalk.gray(`${historyCount} posts`)}`);
  if (dryRun) {
    console.log(`  mode:    ${chalk.yellow("dry-run (prep only, no triad)")}`);
  }

  // --- Phase 1: Prep ---
  console.log(chalk.cyan("\n  [1/3] Prep..."));
  const { prepOutput, outDir, inputs } = await runPrep({ inputPath, postsPath });

  const ws = prepOutput.world_state;
  const as_ = prepOutput.assimilation;

  console.log(`    date:        ${ws.date} (${ws.season})`);
  console.log(`    relevance:   ${scoreColor(ws.relevance_score)}`);
  console.log(`    speakability: ${scoreColor(as_.speakability_score)}`);
  console.log(`    publish:     ${as_.should_publish_today ? chalk.green("yes") : chalk.blue("no")}`);
  console.log(`    generated:   ${chalk.gray(outDir)}`);

  if (dryRun) {
    console.log(chalk.gray("\n" + "─".repeat(50)));
    console.log(chalk.yellow("  Dry-run: triad skipped."));
    console.log(`  Prep output saved to: ${chalk.gray(outDir)}`);
    console.log();
    return;
  }

  // --- Phase 2: Triad ---
  console.log(chalk.cyan("  [2/3] Triad..."));
  resetMockState();
  const result = await runCycle(undefined, inputs);

  // --- Phase 3: Save ---
  console.log(chalk.cyan("  [3/3] Save..."));
  const prepHints = {
    speakability_score: as_.speakability_score,
    should_publish_today: as_.should_publish_today,
  };
  const { runPath: logPath, routeResult, publishResult } = saveRun(result, prepHints);

  const fd = result.finalDecision;
  const newHistoryCount = loadHistory().length;
  const historyAdded = newHistoryCount > historyCount;

  // --- Summary ---
  console.log(chalk.gray("\n" + "─".repeat(50)));
  console.log(chalk.bold(`  ${decisionEmoji(fd.finalDecision)} ${decisionColor(fd.finalDecision)}`));

  if (fd.selectedIndex !== null) {
    const text = result.revise
      ? result.revise.revisedCandidate.text
      : result.writerOutput.candidates[fd.selectedIndex]?.text ?? "";
    console.log(`  selected:  Candidate ${fd.selectedIndex + 1}`);
    console.log(`  text:      ${chalk.white(`"${text.slice(0, 100)}${text.length > 100 ? "…" : ""}"`)}`);
  }

  // Risk flags
  const finalCritic = result.revise
    ? result.revise.revisedCritic
    : fd.selectedIndex !== null
      ? result.criticOutputs[fd.selectedIndex]
      : null;

  if (finalCritic && finalCritic.risk_flags.length > 0) {
    for (const f of finalCritic.risk_flags) {
      console.log(`  ${chalk.red("⚠")} ${f.split(":")[0].trim()}`);
    }
  }

  if (result.revise) {
    console.log(`  revise:    ${chalk.yellow("yes")} → ${decisionColor(fd.finalDecision)}`);
  }

  // Tier + action
  const tierColor = routeResult.tier === "green" ? chalk.green
    : routeResult.tier === "yellow" ? chalk.yellow
    : chalk.red;
  console.log(`  tier:      ${tierColor(routeResult.tier)} → ${publishResult.action}`);
  if (routeResult.reasons.length > 0) {
    for (const reason of routeResult.reasons) {
      console.log(`    → ${chalk.gray(reason)}`);
    }
  }

  console.log(`  history:   ${historyAdded ? chalk.green(`+1 (${newHistoryCount} total)`) : chalk.gray(`unchanged (${newHistoryCount})`)}`);
  console.log(chalk.gray("─".repeat(50)));
  console.log(`  run:       ${chalk.gray(logPath)}`);
  console.log(`  prep:      ${chalk.gray(outDir)}`);

  // Save daily summary entry
  const summaryDir = rootPath("runs", "daily");
  if (!fs.existsSync(summaryDir)) fs.mkdirSync(summaryDir, { recursive: true });

  const allFlags = new Set<string>();
  for (const c of result.criticOutputs) {
    for (const f of c.risk_flags) allFlags.add(f.split(":")[0].trim());
  }
  if (result.revise) {
    for (const f of result.revise.originalCritic.risk_flags) allFlags.add(f.split(":")[0].trim());
    for (const f of result.revise.revisedCritic.risk_flags) allFlags.add(f.split(":")[0].trim());
  }

  const summaryEntry = {
    timestamp: new Date().toISOString(),
    input: inputName,
    tier: routeResult.tier,
    action: publishResult.action,
    finalDecision: fd.finalDecision,
    firstPassDecision: result.firstPassDecision.finalDecision,
    selectedIndex: fd.selectedIndex,
    revise: !!result.revise,
    riskFlags: [...allFlags],
    historyAppended: publishResult.historyAppended,
    runPath: logPath,
  };

  const summaryTs = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const summaryPath = path.join(summaryDir, `${summaryTs}.json`);
  fs.writeFileSync(summaryPath, JSON.stringify(summaryEntry, null, 2), "utf-8");
  console.log(`  summary:   ${chalk.gray(summaryPath)}`);
  console.log();
}

main().catch((err) => {
  console.error(chalk.red(`\nエラー: ${err instanceof Error ? err.message : String(err)}`));
  process.exit(1);
});
