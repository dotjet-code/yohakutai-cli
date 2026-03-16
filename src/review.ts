import * as fs from "fs";
import * as path from "path";
import { rootPath } from "./utils.js";
import { loadHistory } from "./history.js";
import type { CycleResult } from "./runCycle.js";
import type { PrepHints } from "./router.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ReviewEntry = {
  timestamp: string;
  text: string;
  source_input: string | null;
  source_run_path: string;
  selectedIndex: number;
  firstPassDecision: string;
  finalDecision: string;
  risk_flags: string[];
  speakability_score: number | null;
  should_publish_today: boolean | null;
  route: "review";
  review_reasons: string[];
  history_ref_count: number;
};

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

function reviewDir() { return rootPath("data", "review"); }

// ---------------------------------------------------------------------------
// Save to review queue
// ---------------------------------------------------------------------------

export function saveToReview(
  result: CycleResult,
  runPath: string,
  reviewReasons: string[],
  prepHints?: PrepHints | null,
): ReviewEntry | null {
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

  const entry: ReviewEntry = {
    timestamp: new Date().toISOString(),
    text,
    source_input: null,
    source_run_path: runPath,
    selectedIndex: idx,
    firstPassDecision: result.firstPassDecision.finalDecision,
    finalDecision: result.finalDecision.finalDecision,
    risk_flags: finalCritic?.risk_flags ?? [],
    speakability_score: prepHints?.speakability_score ?? null,
    should_publish_today: prepHints?.should_publish_today ?? null,
    route: "review",
    review_reasons: reviewReasons,
    history_ref_count: loadHistory().length,
  };

  if (!fs.existsSync(reviewDir())) {
    fs.mkdirSync(reviewDir(), { recursive: true });
  }

  const ts = entry.timestamp.replace(/[:.]/g, "-").slice(0, 19);
  const filePath = path.join(reviewDir(), `${ts}.json`);
  fs.writeFileSync(filePath, JSON.stringify(entry, null, 2), "utf-8");

  return entry;
}

// ---------------------------------------------------------------------------
// List review queue
// ---------------------------------------------------------------------------

export function listReview(): ReviewEntry[] {
  if (!fs.existsSync(reviewDir())) return [];

  return fs.readdirSync(reviewDir())
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => {
      const raw = fs.readFileSync(path.join(reviewDir(), f), "utf-8");
      return JSON.parse(raw) as ReviewEntry;
    });
}
