import * as fs from "fs";
import * as path from "path";
import { rootPath } from "./utils.js";
import { loadHistory } from "./history.js";
import type { CycleResult } from "./runCycle.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type PublishedPost = {
  timestamp: string;
  text: string;
  source_input: string | null;
  source_run_path: string;
  selectedIndex: number;
  risk_flags: string[];
  history_ref_count: number;
};

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const OUTBOX_DIR = rootPath("data", "outbox");

// ---------------------------------------------------------------------------
// Publish (mock)
// ---------------------------------------------------------------------------

export function publishMock(
  result: CycleResult,
  runPath: string,
  sourceInput?: string | null,
): PublishedPost | null {
  if (result.finalDecision.finalDecision !== "approve") return null;
  if (result.finalDecision.selectedIndex === null) return null;

  const idx = result.finalDecision.selectedIndex;
  const text = result.revise
    ? result.revise.revisedCandidate.text
    : result.writerOutput.candidates[idx]?.text;

  if (!text) return null;

  const finalCritic = result.revise
    ? result.revise.revisedCritic
    : result.criticOutputs[idx];

  const post: PublishedPost = {
    timestamp: new Date().toISOString(),
    text,
    source_input: sourceInput ?? null,
    source_run_path: runPath,
    selectedIndex: idx,
    risk_flags: finalCritic?.risk_flags ?? [],
    history_ref_count: loadHistory().length,
  };

  // Save to outbox
  if (!fs.existsSync(OUTBOX_DIR)) {
    fs.mkdirSync(OUTBOX_DIR, { recursive: true });
  }

  const ts = post.timestamp.replace(/[:.]/g, "-").slice(0, 19);
  const filePath = path.join(OUTBOX_DIR, `${ts}.json`);
  fs.writeFileSync(filePath, JSON.stringify(post, null, 2), "utf-8");

  return post;
}

// ---------------------------------------------------------------------------
// List outbox
// ---------------------------------------------------------------------------

export function listOutbox(): PublishedPost[] {
  if (!fs.existsSync(OUTBOX_DIR)) return [];

  return fs.readdirSync(OUTBOX_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => {
      const raw = fs.readFileSync(path.join(OUTBOX_DIR, f), "utf-8");
      return JSON.parse(raw) as PublishedPost;
    });
}
