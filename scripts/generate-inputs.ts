import "dotenv/config";
import chalk from "chalk";
import * as fs from "fs";
import * as path from "path";
import { loadPersona } from "../src/loadPersona.js";
import { generateJson } from "../src/llm.js";
import { readTextFile, fillTemplate, rootPath } from "../src/utils.js";
import type {
  WorldState,
  Assimilation,
  PrivateNotebook,
  RecentPublicPosts,
} from "../src/types.js";

// ---------------------------------------------------------------------------
// Types — prep output (triad-compatible + enriched metadata)
// ---------------------------------------------------------------------------

type PrepWorldState = WorldState & {
  topic_cluster: string[];
  relationship_summary: string;
  relevance_score: number;
  temporal_context: string;
};

type PrepAssimilation = Assimilation & {
  meaning_summary: string;
  emotional_signal: string;
  linked_memories: string[];
  speakability_score: number;
  should_publish_today: boolean;
};

type PrepOutput = {
  world_state: PrepWorldState;
  assimilation: PrepAssimilation;
  private_notebook: PrivateNotebook;
};

// ---------------------------------------------------------------------------
// Helpers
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

function saveJson(filePath: string, data: unknown): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf-8");
}

function extractTriadWorldState(prep: PrepWorldState): WorldState {
  return {
    date: prep.date,
    season: prep.season,
    weather: prep.weather,
    notable_events: prep.notable_events,
    cultural_context: prep.cultural_context,
    mood_of_the_times: prep.mood_of_the_times,
  };
}

function extractTriadAssimilation(prep: PrepAssimilation): Assimilation {
  return {
    recent_readings: prep.recent_readings,
    internal_reflections: prep.internal_reflections,
    absorbed_concepts: prep.absorbed_concepts,
  };
}

function defaultRecentPosts(): RecentPublicPosts {
  return { posts: [] };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const { inputPath, run, postsPath } = parseArgs();

  // Read raw input
  const absInput = path.resolve(inputPath);
  const rawInput = readTextFile(absInput);
  console.log(chalk.bold("\n余白体 — 入力生成 (prep)\n"));
  console.log(`  Input: ${chalk.gray(absInput)}`);

  // Load persona
  const persona = loadPersona();

  // Build prompt
  const template = readTextFile(rootPath("prompts", "prep_prompt.txt"));
  const today = new Date().toISOString().slice(0, 10);
  const prompt = fillTemplate(template, {
    persona: JSON.stringify(persona, null, 2),
    raw_input: rawInput,
    today,
  });

  // Generate
  console.log(`  Generating...`);
  const prepOutput = await generateJson<PrepOutput>({
    systemPrompt:
      "あなたは「余白体」の内面構築アシスタントです。指示に従いJSON形式で出力してください。",
    prompt,
    schemaName: "PrepOutput",
  });

  // Save to data/generated/<timestamp>/
  const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const outDir = rootPath("data", "generated", ts);

  // Triad-compatible files
  const triadWorldState = extractTriadWorldState(prepOutput.world_state);
  const triadAssimilation = extractTriadAssimilation(prepOutput.assimilation);
  const triadNotebook = prepOutput.private_notebook;

  saveJson(path.join(outDir, "world_state.json"), triadWorldState);
  saveJson(path.join(outDir, "assimilation.json"), triadAssimilation);
  saveJson(path.join(outDir, "private_notebook.json"), triadNotebook);

  // Recent public posts — use provided file or empty default
  let recentPosts: RecentPublicPosts;
  if (postsPath) {
    const raw = fs.readFileSync(path.resolve(postsPath), "utf-8");
    recentPosts = JSON.parse(raw) as RecentPublicPosts;
  } else {
    recentPosts = defaultRecentPosts();
  }
  saveJson(path.join(outDir, "recent_public_posts.json"), recentPosts);

  // Save enriched prep metadata
  saveJson(path.join(outDir, "prep_meta.json"), {
    timestamp: new Date().toISOString(),
    source: absInput,
    world_state: prepOutput.world_state,
    assimilation: prepOutput.assimilation,
    private_notebook: prepOutput.private_notebook,
  });

  // Print summary
  console.log(chalk.gray("\n" + "─".repeat(60)));
  console.log(chalk.bold.cyan(" Generated Inputs"));
  console.log(chalk.gray("─".repeat(60)));
  console.log(`  Dir: ${chalk.gray(outDir)}`);

  // World state summary
  const ws = prepOutput.world_state;
  console.log(`\n  ${chalk.cyan("world_state")}`);
  console.log(`    date:     ${ws.date}`);
  console.log(`    season:   ${ws.season}`);
  console.log(`    weather:  ${ws.weather}`);
  console.log(`    mood:     ${chalk.gray(ws.mood_of_the_times)}`);
  console.log(`    topics:   ${ws.topic_cluster.join(", ")}`);
  console.log(`    relevance: ${scoreColor(ws.relevance_score)}`);

  // Assimilation summary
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
  console.log(`    absorbed_concepts:`);
  for (const c of as_.absorbed_concepts) {
    console.log(`      - ${chalk.gray(c)}`);
  }

  // Notebook summary
  console.log(`\n  ${chalk.cyan("private_notebook")} (${triadNotebook.entries.length} entries)`);
  for (const entry of triadNotebook.entries) {
    console.log(`    [${chalk.dim(entry.tags.join(", "))}]`);
    console.log(`      ${chalk.gray(entry.thought.slice(0, 80))}${entry.thought.length > 80 ? "…" : ""}`);
  }

  console.log(chalk.gray("\n" + "─".repeat(60)));

  // Optionally run triad
  if (run) {
    console.log(chalk.bold.cyan("\n Triad 実行\n"));

    // Dynamic import to avoid circular dependency
    const { runCycle } = await import("../src/runCycle.js");
    const { saveRun } = await import("../src/saveRun.js");
    const { resetMockState } = await import("../src/llm.js");

    // Load the generated inputs directly
    const { loadInputsFromDir } = await import("../src/loadInputs.js");
    const inputs = loadInputsFromDir(outDir);

    resetMockState();
    const result = await runCycle(undefined, inputs);
    const logPath = saveRun(result);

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

main().catch((err) => {
  console.error(
    chalk.red(
      `\nエラー: ${err instanceof Error ? err.message : String(err)}`
    )
  );
  process.exit(1);
});
