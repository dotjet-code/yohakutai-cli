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
import {
  loadPostingConfig,
  loadDailyLedger,
  saveDailyLedger,
  recordSlotResult,
  canRunSlot,
  isDuplicateText,
  textHash,
  todayDateString,
  resolveSlotId,
  type SlotLog,
} from "../src/cadence.js";

// ---------------------------------------------------------------------------
// Args
// ---------------------------------------------------------------------------

function parseArgs() {
  const args = process.argv.slice(2);
  let slotArg: string | undefined;
  let inputPath: string | null = null;
  let dryRun = false;
  let execute = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--slot" || arg === "-s") slotArg = args[++i];
    else if (arg === "--input" || arg === "-i") inputPath = args[++i] ?? null;
    else if (arg === "--dry-run") dryRun = true;
    else if (arg === "--execute") execute = true;
    else if (!arg.startsWith("-")) inputPath = arg;
  }

  return { slotArg, inputPath, dryRun, execute };
}

function pickInput(explicit: string | null): string {
  if (explicit) return path.resolve(explicit);
  const rawDir = rootPath("data", "raw");
  if (!fs.existsSync(rawDir)) throw new Error("data/raw/ が見つかりません");
  const files = fs
    .readdirSync(rawDir)
    .filter((f) => f.endsWith(".md") || f.endsWith(".txt"))
    .map((f) => ({ name: f, mtime: fs.statSync(path.join(rawDir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  if (files.length === 0) throw new Error("data/raw/ にメモがありません");
  return path.join(rawDir, files[0].name);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const { slotArg, inputPath: explicitInput, dryRun: dryRunArg, execute } = parseArgs();
  const config = loadPostingConfig();
  const isDryRun = dryRunArg || (!execute && config.test_mode.dry_run);

  const today = todayDateString();
  let ledger = loadDailyLedger(today);

  const slotId = resolveSlotId(config, slotArg);
  if (!slotId) {
    console.error(chalk.red(`Unknown slot: ${slotArg}`));
    console.error(`Available: ${config.slots.map((s) => s.id).join(", ")}`);
    process.exit(1);
  }

  const slotConfig = config.slots.find((s) => s.id === slotId)!;
  const historyCount = loadHistory().length;
  const publishedToday = ledger.slots.filter((s) => s.action === "published").length;

  console.log(chalk.bold(`\n余白体 — Slot Runner [${today} / ${slotConfig.label} ${slotConfig.time}]`));
  console.log(`  slot:     ${chalk.cyan(slotId)}`);
  console.log(`  history:  ${chalk.gray(`${historyCount} posts`)}`);
  console.log(`  today:    ${chalk.gray(`${publishedToday}/${config.limits.max_posts_per_day} published`)}`);
  console.log(`  mode:     ${isDryRun ? chalk.yellow("dry-run") : chalk.green("execute")}`);

  // Gate check
  const gate = canRunSlot(config, ledger, slotId);
  if (!gate.allowed) {
    console.log(chalk.yellow(`\n  ⏭  Skipped: ${gate.reason}`));
    const log: SlotLog = {
      slot_id: slotId,
      timestamp: new Date().toISOString(),
      action: "cooldown",
      tier: "-",
      text_hash: null,
      run_path: null,
    };
    ledger = recordSlotResult(ledger, log);
    saveDailyLedger(ledger);
    console.log();
    return;
  }

  // Pick input
  const inputPath = pickInput(explicitInput);
  const inputName = path.basename(inputPath);
  console.log(`  input:    ${chalk.white(inputName)}`);

  if (isDryRun) {
    console.log(chalk.cyan("\n  [1/1] Prep (dry-run)..."));
    const { prepOutput, outDir } = await runPrep({ inputPath });
    const ws = prepOutput.world_state;
    const as_ = prepOutput.assimilation;
    console.log(`    relevance:   ${ws.relevance_score.toFixed(2)}`);
    console.log(`    speakability: ${as_.speakability_score.toFixed(2)}`);
    console.log(`    publish:     ${as_.should_publish_today ? "yes" : "no"}`);
    console.log(`    generated:   ${chalk.gray(outDir)}`);

    const log: SlotLog = {
      slot_id: slotId,
      timestamp: new Date().toISOString(),
      action: "skipped",
      tier: "dry-run",
      text_hash: null,
      run_path: null,
    };
    ledger = recordSlotResult(ledger, log);
    saveDailyLedger(ledger);
    console.log(chalk.yellow("\n  Dry-run complete. Use --execute to publish.\n"));
    return;
  }

  // Full pipeline
  console.log(chalk.cyan("\n  [1/3] Prep..."));
  const { prepOutput, outDir, inputs } = await runPrep({ inputPath });
  const ws = prepOutput.world_state;
  const as_ = prepOutput.assimilation;
  console.log(`    relevance:   ${ws.relevance_score.toFixed(2)}`);
  console.log(`    speakability: ${as_.speakability_score.toFixed(2)}`);
  console.log(`    publish:     ${as_.should_publish_today ? "yes" : "no"}`);

  console.log(chalk.cyan("  [2/3] Triad..."));
  resetMockState();
  const result = await runCycle(undefined, inputs);

  console.log(chalk.cyan("  [3/3] Save..."));
  const prepHints = {
    speakability_score: as_.speakability_score,
    should_publish_today: as_.should_publish_today,
  };
  const { runPath, routeResult, publishResult } = saveRun(result, prepHints);

  const fd = result.finalDecision;
  const tier = routeResult.tier;
  let action = publishResult.action;

  // Duplicate check
  let text: string | null = null;
  if (fd.selectedIndex !== null) {
    text = result.revise
      ? result.revise.revisedCandidate.text
      : result.writerOutput.candidates[fd.selectedIndex]?.text ?? null;
  }

  if (text && (action === "published" || action === "queued_outbox") && isDuplicateText(text)) {
    action = "skipped";
    console.log(chalk.yellow("  ⚠ Duplicate text detected — skipping"));
  }

  // Record
  const log: SlotLog = {
    slot_id: slotId,
    timestamp: new Date().toISOString(),
    action: action === "published" || action === "queued_outbox" ? "published"
      : action === "queued_review" ? "queued_review"
      : "skipped",
    tier,
    text_hash: text ? textHash(text) : null,
    run_path: runPath,
  };
  ledger = recordSlotResult(ledger, log);
  saveDailyLedger(ledger);

  // Summary
  const newHistoryCount = loadHistory().length;
  console.log(chalk.gray("\n" + "─".repeat(50)));

  const emoji = fd.finalDecision === "approve" ? "✓"
    : fd.finalDecision === "revise" ? "△" : "—";
  const decColor = fd.finalDecision === "approve" ? chalk.green
    : fd.finalDecision === "revise" ? chalk.yellow : chalk.blue;
  console.log(chalk.bold(`  ${emoji} ${decColor(fd.finalDecision)}`));

  if (text) {
    console.log(`  text:     "${text.slice(0, 80)}${text.length > 80 ? "…" : ""}"`);
  }

  const tierColor = tier === "green" ? chalk.green : tier === "yellow" ? chalk.yellow : chalk.red;
  console.log(`  tier:     ${tierColor(tier)} → ${action}`);
  console.log(`  slot:     ${slotId} (${publishedToday + (log.action === "published" ? 1 : 0)}/${config.limits.max_posts_per_day} today)`);
  console.log(`  history:  ${newHistoryCount > historyCount ? chalk.green(`+1 (${newHistoryCount})`) : chalk.gray(`unchanged (${newHistoryCount})`)}`);
  console.log(chalk.gray("─".repeat(50)));
  console.log(`  run:      ${chalk.gray(runPath)}`);
  console.log(`  prep:     ${chalk.gray(outDir)}`);
  console.log(`  ledger:   ${chalk.gray(rootPath("data", "cadence", `${today}.json`))}`);
  console.log();
}

main().catch((err) => {
  console.error(chalk.red(`\nエラー: ${err instanceof Error ? err.message : String(err)}`));
  process.exit(1);
});
