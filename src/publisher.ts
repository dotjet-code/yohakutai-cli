import * as fs from "fs";
import * as path from "path";
import { rootPath } from "./utils.js";
import { loadHistory, appendToHistory } from "./history.js";
import { saveToReview } from "./review.js";
import type { CycleResult } from "./runCycle.js";
import type { RouteResult, PrepHints } from "./router.js";

// ---------------------------------------------------------------------------
// Config (from env)
// ---------------------------------------------------------------------------

export type PublishConfig = {
  autoPublish: boolean;       // AUTO_PUBLISH: actually publish green posts
  useTestAccount: boolean;    // USE_TEST_ACCOUNT
  maxPostsPerDay: number;     // MAX_POSTS_PER_DAY
  delayMinutes: number;       // DELAY_MINUTES: wait before publishing
};

export function loadPublishConfig(): PublishConfig {
  return {
    autoPublish: process.env["AUTO_PUBLISH"] === "true",
    useTestAccount: process.env["USE_TEST_ACCOUNT"] === "true",
    maxPostsPerDay: parseInt(process.env["MAX_POSTS_PER_DAY"] ?? "10", 10),
    delayMinutes: parseInt(process.env["DELAY_MINUTES"] ?? "2", 10),
  };
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type PublishAction = "published" | "queued_outbox" | "queued_review" | "skipped";

export type PublishResult = {
  action: PublishAction;
  tier: string;
  historyAppended: boolean;
  outboxPath?: string;
  reviewPath?: string;
};

export type PublishedPost = {
  timestamp: string;
  text: string;
  tier: string;
  source_run_path: string;
  selectedIndex: number;
  risk_flags: string[];
  history_ref_count: number;
  published: boolean;         // true = actually published (or mock-published)
};

// ---------------------------------------------------------------------------
// Outbox
// ---------------------------------------------------------------------------

function outboxDir() { return rootPath("data", "outbox"); }

function writeToOutbox(post: PublishedPost): string {
  if (!fs.existsSync(outboxDir())) {
    fs.mkdirSync(outboxDir(), { recursive: true });
  }
  const ts = post.timestamp.replace(/[:.]/g, "-").slice(0, 19);
  const filePath = path.join(outboxDir(), `${ts}.json`);
  fs.writeFileSync(filePath, JSON.stringify(post, null, 2), "utf-8");
  return filePath;
}

export function listOutbox(): PublishedPost[] {
  if (!fs.existsSync(outboxDir())) return [];
  return fs.readdirSync(outboxDir())
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => {
      const raw = fs.readFileSync(path.join(outboxDir(), f), "utf-8");
      return JSON.parse(raw) as PublishedPost;
    });
}

// ---------------------------------------------------------------------------
// Core: execute publish action based on tier
// ---------------------------------------------------------------------------

export function executePublish(
  result: CycleResult,
  routeResult: RouteResult,
  runPath: string,
  config: PublishConfig,
  prepHints?: PrepHints | null,
): PublishResult {
  const { tier } = routeResult;

  // --- Red: skip ---
  if (tier === "red") {
    return { action: "skipped", tier, historyAppended: false };
  }

  // Extract text
  const idx = result.finalDecision.selectedIndex;
  if (idx === null) {
    return { action: "skipped", tier, historyAppended: false };
  }

  const text = result.revise
    ? result.revise.revisedCandidate.text
    : result.writerOutput.candidates[idx]?.text;

  if (!text) {
    return { action: "skipped", tier, historyAppended: false };
  }

  const finalCritic = result.revise
    ? result.revise.revisedCritic
    : result.criticOutputs[idx];

  const post: PublishedPost = {
    timestamp: new Date().toISOString(),
    text,
    tier,
    source_run_path: runPath,
    selectedIndex: idx,
    risk_flags: finalCritic?.risk_flags ?? [],
    history_ref_count: loadHistory().length,
    published: false,
  };

  // --- Yellow: test account → auto-publish, main account → review ---
  if (tier === "yellow") {
    if (config.useTestAccount && config.autoPublish) {
      post.published = true;
      const outboxPath = writeToOutbox(post);
      appendToHistory(result, runPath);
      return { action: "published", tier, historyAppended: true, outboxPath };
    }
    saveToReview(result, runPath, routeResult.reasons, prepHints);
    return { action: "queued_review", tier, historyAppended: false };
  }

  // --- Green: auto-publish or queue to outbox ---
  if (config.autoPublish) {
    // In production mode with AUTO_PUBLISH=true:
    // Here is where a real SNS API call would go.
    // For now, write to outbox and mark as published.
    post.published = true;
    const outboxPath = writeToOutbox(post);
    appendToHistory(result, runPath);
    return { action: "published", tier, historyAppended: true, outboxPath };
  }

  // AUTO_PUBLISH=false: write to outbox but don't "publish"
  post.published = false;
  const outboxPath = writeToOutbox(post);
  appendToHistory(result, runPath);
  return { action: "queued_outbox", tier, historyAppended: true, outboxPath };
}
