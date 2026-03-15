import "dotenv/config";
import chalk from "chalk";
import { runPrep } from "../src/prep.js";

// ---------------------------------------------------------------------------
// Args
// ---------------------------------------------------------------------------

function parseArgs(): { inputPath: string; run: boolean; postsPath: string | null } {
  const args = process.argv.slice(2);
  let inputPath = "";
  let run = false;
  let postsPath: string | null = null;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--input" || arg === "-i") {
      inputPath = args[++i] ?? "";
    } else if (arg === "--run") {
      run = true;
    } else if (arg === "--posts") {
      postsPath = args[++i] ?? null;
    } else if (!arg.startsWith("-")) {
      inputPath = arg;
    }
  }

  if (!inputPath) {
    console.log(chalk.bold("generate-inputs") + " — 観測メモから triad 入力を生成\n");
    console.log("Usage:");
    console.log("  npm run prep -- --input <file>     メモから入力JSONを生成");
    console.log("  npm run prep -- --input <file> --run  生成後に triad を実行");
    console.log("  npm run prep -- --input <file> --posts <posts.json>\n");
    console.log("Examples:");
    console.log("  npm run prep -- --input data/raw/sample-note.md");
    console.log("  npm run prep -- -i data/raw/sample-note.md --run");
    process.exit(0);
  }

  return { inputPath, run, postsPath };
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
  const { inputPath, run, postsPath } = parseArgs();

  console.log(chalk.bold("\n余白体 — 入力生成 (prep)\n"));
  console.log(`  Input: ${chalk.gray(inputPath)}`);
  console.log(`  Generating...`);

  const { prepOutput, outDir, inputs } = await runPrep({ inputPath, postsPath });

  // Print summary
  console.log(chalk.gray("\n" + "─".repeat(60)));
  console.log(chalk.bold.cyan(" Generated Inputs"));
  console.log(chalk.gray("─".repeat(60)));
  console.log(`  Dir: ${chalk.gray(outDir)}`);

  const ws = prepOutput.world_state;
  console.log(`\n  ${chalk.cyan("world_state")}`);
  console.log(`    date:     ${ws.date}`);
  console.log(`    season:   ${ws.season}`);
  console.log(`    weather:  ${ws.weather}`);
  console.log(`    mood:     ${chalk.gray(ws.mood_of_the_times)}`);
  console.log(`    topics:   ${ws.topic_cluster.join(", ")}`);
  console.log(`    relevance: ${scoreColor(ws.relevance_score)}`);

  const as_ = prepOutput.assimilation;
  console.log(`\n  ${chalk.cyan("assimilation")}`);
  console.log(`    emotional_signal:  ${chalk.gray(as_.emotional_signal)}`);
  console.log(`    meaning_summary:   ${chalk.gray(as_.meaning_summary)}`);
  console.log(`    speakability:      ${scoreColor(as_.speakability_score)}`);
  console.log(`    should_publish:    ${as_.should_publish_today ? chalk.green("yes") : chalk.blue("no")}`);
  console.log(`    reflections:`);
  for (const r of as_.internal_reflections) {
    console.log(`      - ${chalk.gray(r)}`);
  }

  const nb = prepOutput.private_notebook;
  console.log(`\n  ${chalk.cyan("private_notebook")} (${nb.entries.length} entries)`);
  for (const entry of nb.entries) {
    console.log(`    [${chalk.dim(entry.tags.join(", "))}]`);
    console.log(`      ${chalk.gray(entry.thought.slice(0, 80))}${entry.thought.length > 80 ? "…" : ""}`);
  }

  console.log(chalk.gray("\n" + "─".repeat(60)));

  // Optionally run triad
  if (run) {
    console.log(chalk.bold.cyan("\n Triad 実行\n"));

    const { runCycle } = await import("../src/runCycle.js");
    const { saveRun } = await import("../src/saveRun.js");
    const { resetMockState } = await import("../src/llm.js");

    resetMockState();
    const result = await runCycle(undefined, inputs);
    const { runPath: logPath } = saveRun(result);

    console.log(chalk.gray("─".repeat(60)));
    console.log(chalk.bold.cyan(" Triad Result"));
    console.log(chalk.gray("─".repeat(60)));
    console.log(`  firstPass: ${decisionColor(result.firstPassDecision.finalDecision)}`);
    console.log(`  final:     ${decisionColor(result.finalDecision.finalDecision)}`);
    if (result.finalDecision.selectedIndex !== null) {
      console.log(`  selected:  Candidate ${result.finalDecision.selectedIndex + 1}`);
    }
    console.log(`  revise:    ${result.revise ? chalk.yellow("yes") : chalk.gray("no")}`);
    console.log(`  log:       ${chalk.gray(logPath)}`);
    console.log();
  }
}

main().catch((err) => {
  console.error(chalk.red(`\nエラー: ${err instanceof Error ? err.message : String(err)}`));
  process.exit(1);
});
