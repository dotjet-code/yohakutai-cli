import "dotenv/config";
import chalk from "chalk";
import { runPrep } from "../src/prep.js";
import { runCycle } from "../src/runCycle.js";
import { saveRun } from "../src/saveRun.js";
import { resetMockState } from "../src/llm.js";

// ---------------------------------------------------------------------------
// Args
// ---------------------------------------------------------------------------

function parseArgs(): { inputPath: string; postsPath: string | null } {
  const args = process.argv.slice(2);
  let inputPath = "";
  let postsPath: string | null = null;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--input" || arg === "-i") {
      inputPath = args[++i] ?? "";
    } else if (arg === "--posts") {
      postsPath = args[++i] ?? null;
    } else if (!arg.startsWith("-")) {
      inputPath = arg;
    }
  }

  if (!inputPath) {
    console.log(chalk.bold("run-from-raw") + " — 観測メモから prep → triad を一気通貫で実行\n");
    console.log("Usage:");
    console.log("  npm run from-raw -- --input <file>");
    console.log("  npm run from-raw -- --input <file> --posts <posts.json>\n");
    console.log("Examples:");
    console.log("  npm run from-raw -- --input data/raw/sample-note.md");
    console.log("  npm run from-raw -- -i data/raw/sample-note.md --posts data/recent_public_posts.json");
    process.exit(0);
  }

  return { inputPath, postsPath };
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

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const { inputPath, postsPath } = parseArgs();

  console.log(chalk.bold("\n余白体 — Full Pipeline (raw → prep → triad)\n"));

  // --- Phase 1: Prep ---
  console.log(chalk.cyan("Phase 1: Prep"));
  console.log(`  Input: ${chalk.gray(inputPath)}`);
  console.log(`  Generating structured inputs...`);

  const { prepOutput, outDir, inputs } = await runPrep({ inputPath, postsPath });

  const ws = prepOutput.world_state;
  const as_ = prepOutput.assimilation;

  console.log(`  Saved: ${chalk.gray(outDir)}`);
  console.log(`  Date:  ${ws.date} (${ws.season})`);
  console.log(`  Mood:  ${chalk.gray(ws.mood_of_the_times)}`);
  console.log(`  Relevance:    ${scoreColor(ws.relevance_score)}`);
  console.log(`  Speakability: ${scoreColor(as_.speakability_score)}`);
  console.log(`  Publish:      ${as_.should_publish_today ? chalk.green("yes") : chalk.blue("no")}`);

  // --- Phase 2: Triad ---
  console.log(chalk.cyan("\nPhase 2: Triad"));
  console.log(`  Running Writer → Critic → Decision...`);

  resetMockState();
  const result = await runCycle(undefined, inputs);
  const prepHints = {
    speakability_score: as_.speakability_score,
    should_publish_today: as_.should_publish_today,
  };
  const { runPath: logPath, routeResult } = saveRun(result, prepHints);

  // --- Summary ---
  console.log(chalk.gray("\n" + "─".repeat(60)));
  console.log(chalk.bold.cyan(" Result"));
  console.log(chalk.gray("─".repeat(60)));

  console.log(`  firstPass:  ${decisionColor(result.firstPassDecision.finalDecision)}`);
  if (result.revise) {
    console.log(`  revise:     ${chalk.yellow("yes")} (risk_flags resolved: ${
      result.revise.originalCritic.risk_flags.length - result.revise.revisedCritic.risk_flags.length
    })`);
  } else {
    console.log(`  revise:     ${chalk.gray("no")}`);
  }
  console.log(`  final:      ${decisionColor(result.finalDecision.finalDecision)}`);

  if (result.finalDecision.selectedIndex !== null) {
    const idx = result.finalDecision.selectedIndex;
    console.log(`  selected:   Candidate ${idx + 1}`);
    const selectedText = result.revise
      ? result.revise.revisedCandidate.text
      : result.writerOutput.candidates[idx]?.text;
    if (selectedText) {
      console.log(`  text:       ${chalk.white(`"${selectedText.slice(0, 100)}${selectedText.length > 100 ? "…" : ""}"`)} `);
    }
  }

  // Risk flags from final critic
  const finalCritic = result.revise
    ? result.revise.revisedCritic
    : result.criticOutputs[result.finalDecision.selectedIndex ?? 0];
  if (finalCritic && finalCritic.risk_flags.length > 0) {
    console.log(`  risk_flags:`);
    for (const f of finalCritic.risk_flags) {
      console.log(`    ${chalk.red("⚠")} ${f.split(":")[0].trim()}`);
    }
  } else {
    console.log(`  risk_flags: ${chalk.green("(none)")}`);
  }

  console.log(chalk.gray("─".repeat(60)));
  console.log(`  prep log:   ${chalk.gray(outDir)}`);
  console.log(`  run log:    ${chalk.gray(logPath)}`);
  console.log();
}

main().catch((err) => {
  console.error(chalk.red(`\nエラー: ${err instanceof Error ? err.message : String(err)}`));
  process.exit(1);
});
