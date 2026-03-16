import * as fs from "fs";
import { rootPath } from "./utils.js";
import type { RecentPublicPosts } from "./types.js";
import type { CycleResult } from "./runCycle.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type HistoryEntry = {
  timestamp: string;
  text: string;
  source_case: string | null;
  source_run_path: string;
  selectedIndex: number;
};

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

function historyPath() { return rootPath("data", "history", "public_posts.json"); }
const DEFAULT_RECENT_COUNT = 5;

// ---------------------------------------------------------------------------
// Read / Write
// ---------------------------------------------------------------------------

export function loadHistory(): HistoryEntry[] {
  try {
    const raw = fs.readFileSync(historyPath(), "utf-8");
    return JSON.parse(raw) as HistoryEntry[];
  } catch {
    return [];
  }
}

function saveHistory(entries: HistoryEntry[]): void {
  const dir = rootPath("data", "history");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(historyPath(), JSON.stringify(entries, null, 2), "utf-8");
}

// ---------------------------------------------------------------------------
// Append — called after a run that resulted in approve
// ---------------------------------------------------------------------------

export function appendToHistory(
  result: CycleResult,
  runPath: string
): HistoryEntry | null {
  if (result.finalDecision.finalDecision !== "approve") return null;
  if (result.finalDecision.selectedIndex === null) return null;

  const idx = result.finalDecision.selectedIndex;
  const text = result.revise
    ? result.revise.revisedCandidate.text
    : result.writerOutput.candidates[idx]?.text;

  if (!text) return null;

  const entry: HistoryEntry = {
    timestamp: new Date().toISOString(),
    text,
    source_case: result.caseName ?? null,
    source_run_path: runPath,
    selectedIndex: idx,
  };

  const history = loadHistory();
  history.push(entry);
  saveHistory(history);

  return entry;
}

// ---------------------------------------------------------------------------
// Convert to RecentPublicPosts (for triad input)
// ---------------------------------------------------------------------------

export function historyToRecentPosts(count?: number): RecentPublicPosts {
  const history = loadHistory();
  const n = count ?? DEFAULT_RECENT_COUNT;
  const recent = history.slice(-n);

  return {
    posts: recent.map((e) => ({
      date: e.timestamp.slice(0, 10),
      text: e.text,
      engagement: { likes: 0, reposts: 0 },
    })),
  };
}
