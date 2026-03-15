import * as fs from "fs";
import * as path from "path";
import { loadPersona } from "./loadPersona.js";
import { generateJson } from "./llm.js";
import { readTextFile, fillTemplate, rootPath } from "./utils.js";
import { historyToRecentPosts } from "./history.js";
import type {
  WorldState,
  Assimilation,
  PrivateNotebook,
  RecentPublicPosts,
  CycleInputs,
} from "./types.js";

// ---------------------------------------------------------------------------
// Types — prep output (triad-compatible + enriched metadata)
// ---------------------------------------------------------------------------

export type PrepWorldState = WorldState & {
  topic_cluster: string[];
  relationship_summary: string;
  relevance_score: number;
  temporal_context: string;
};

export type PrepAssimilation = Assimilation & {
  meaning_summary: string;
  emotional_signal: string;
  linked_memories: string[];
  speakability_score: number;
  should_publish_today: boolean;
};

export type PrepOutput = {
  world_state: PrepWorldState;
  assimilation: PrepAssimilation;
  private_notebook: PrivateNotebook;
};

export type PrepResult = {
  prepOutput: PrepOutput;
  outDir: string;
  inputs: CycleInputs;
};

// ---------------------------------------------------------------------------
// Core
// ---------------------------------------------------------------------------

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

export async function runPrep(opts: {
  inputPath: string;
  postsPath?: string | null;
}): Promise<PrepResult> {
  const absInput = path.resolve(opts.inputPath);
  const rawInput = readTextFile(absInput);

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
  const prepOutput = await generateJson<PrepOutput>({
    systemPrompt:
      "あなたは「余白体」の内面構築アシスタントです。指示に従いJSON形式で出力してください。",
    prompt,
    schemaName: "PrepOutput",
  });

  // Save to data/generated/<timestamp>/
  const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const outDir = rootPath("data", "generated", ts);

  const triadWorldState = extractTriadWorldState(prepOutput.world_state);
  const triadAssimilation = extractTriadAssimilation(prepOutput.assimilation);
  const triadNotebook = prepOutput.private_notebook;

  saveJson(path.join(outDir, "world_state.json"), triadWorldState);
  saveJson(path.join(outDir, "assimilation.json"), triadAssimilation);
  saveJson(path.join(outDir, "private_notebook.json"), triadNotebook);

  // Recent public posts: explicit file > history > empty
  let recentPosts: RecentPublicPosts;
  if (opts.postsPath) {
    const raw = fs.readFileSync(path.resolve(opts.postsPath), "utf-8");
    recentPosts = JSON.parse(raw) as RecentPublicPosts;
  } else {
    recentPosts = historyToRecentPosts();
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

  const inputs: CycleInputs = {
    worldState: triadWorldState,
    assimilation: triadAssimilation,
    privateNotebook: triadNotebook,
    recentPublicPosts: recentPosts,
  };

  return { prepOutput, outDir, inputs };
}
