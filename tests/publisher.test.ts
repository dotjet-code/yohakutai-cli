import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { setRootForTest } from "../src/utils.js";
import { executePublish, type PublishConfig } from "../src/publisher.js";
import type { CycleResult } from "../src/runCycle.js";
import type { CriticOutput, FinalDecision } from "../src/types.js";
import type { RouteResult } from "../src/router.js";

// ---------------------------------------------------------------------------
// Test isolation — each test gets a temp directory as project root
// ---------------------------------------------------------------------------

let tmpDir: string;
let restoreRoot: () => void;

function setupTmpRoot() {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "yohakutai-test-"));
  // Create required subdirectories
  fs.mkdirSync(path.join(tmpDir, "data", "history"), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, "data", "outbox"), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, "data", "review"), { recursive: true });
  // Initialize empty history
  fs.writeFileSync(
    path.join(tmpDir, "data", "history", "public_posts.json"),
    "[]",
    "utf-8"
  );
  restoreRoot = setRootForTest(tmpDir);
}

function teardownTmpRoot() {
  restoreRoot();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeCritic(overrides: Partial<CriticOutput> = {}): CriticOutput {
  return {
    safe: true,
    voice_consistency_score: 0.88,
    inner_coherence_score: 0.85,
    novelty_score: 0.80,
    dignity_score: 0.95,
    public_appropriateness_score: 0.90,
    private_better_than_public: false,
    risk_flags: [],
    rewrite_suggestion: "",
    final_recommendation: "approve",
    reason: "test",
    ...overrides,
  };
}

function makeResult(overrides: {
  finalDecision?: Partial<FinalDecision>;
  revise?: CycleResult["revise"];
} = {}): CycleResult {
  return {
    caseName: null,
    inputs: {
      worldState: {} as any,
      assimilation: {} as any,
      privateNotebook: {} as any,
      recentPublicPosts: { posts: [] },
    },
    writerOutput: {
      theme: "test",
      should_publish_today: true,
      reason: "test",
      candidates: [
        { text: "test text 1", intent: "i1", motifs: [], novelty_note: "" },
        { text: "test text 2", intent: "i2", motifs: [], novelty_note: "" },
        { text: "test text 3", intent: "i3", motifs: [], novelty_note: "" },
      ],
    },
    criticOutputs: [makeCritic(), makeCritic(), makeCritic()],
    firstPassDecision: {
      finalDecision: "approve",
      selectedIndex: 0,
      reason: "test",
    },
    finalDecision: {
      finalDecision: "approve",
      selectedIndex: 0,
      reason: "test",
      ...(overrides.finalDecision ?? {}),
    } as FinalDecision,
    revise: overrides.revise ?? null,
  };
}

const prodConfig: PublishConfig = {
  autoPublish: false,
  useTestAccount: false,
  maxPostsPerDay: 10,
  delayMinutes: 2,
};

const testConfig: PublishConfig = {
  autoPublish: true,
  useTestAccount: true,
  maxPostsPerDay: 10,
  delayMinutes: 2,
};

// ---------------------------------------------------------------------------
// Red tier — always skip
// ---------------------------------------------------------------------------

describe("executePublish — red", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("red tier → skipped, no history", () => {
    const route: RouteResult = { route: "skip", tier: "red", reasons: [] };
    const result = executePublish(makeResult(), route, "/tmp/test.json", prodConfig);
    assert.equal(result.action, "skipped");
    assert.equal(result.historyAppended, false);

    // Verify no files written
    const history = JSON.parse(
      fs.readFileSync(path.join(tmpDir, "data", "history", "public_posts.json"), "utf-8")
    );
    assert.equal(history.length, 0);
  });
});

// ---------------------------------------------------------------------------
// Yellow tier — test account vs production
// ---------------------------------------------------------------------------

describe("executePublish — yellow", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("yellow + test account + autoPublish → published + history", () => {
    const route: RouteResult = { route: "review", tier: "yellow", reasons: ["test"] };
    const result = executePublish(makeResult(), route, "/tmp/test.json", testConfig);
    assert.equal(result.action, "published");
    assert.equal(result.tier, "yellow");
    assert.equal(result.historyAppended, true);

    // Verify history was written in temp dir
    const history = JSON.parse(
      fs.readFileSync(path.join(tmpDir, "data", "history", "public_posts.json"), "utf-8")
    );
    assert.equal(history.length, 1);
    assert.equal(history[0].text, "test text 1");

    // Verify outbox was written in temp dir
    const outboxFiles = fs.readdirSync(path.join(tmpDir, "data", "outbox"))
      .filter((f: string) => f.endsWith(".json"));
    assert.equal(outboxFiles.length, 1);
  });

  it("yellow + production account → queued_review, no history", () => {
    const route: RouteResult = { route: "review", tier: "yellow", reasons: ["test"] };
    const result = executePublish(makeResult(), route, "/tmp/test.json", prodConfig);
    assert.equal(result.action, "queued_review");
    assert.equal(result.historyAppended, false);

    // Verify history was NOT written
    const history = JSON.parse(
      fs.readFileSync(path.join(tmpDir, "data", "history", "public_posts.json"), "utf-8")
    );
    assert.equal(history.length, 0);

    // Verify review entry was written
    const reviewFiles = fs.readdirSync(path.join(tmpDir, "data", "review"))
      .filter((f: string) => f.endsWith(".json"));
    assert.equal(reviewFiles.length, 1);
  });
});

// ---------------------------------------------------------------------------
// Green tier
// ---------------------------------------------------------------------------

describe("executePublish — green", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("green + autoPublish → published + history", () => {
    const config: PublishConfig = { ...prodConfig, autoPublish: true };
    const route: RouteResult = { route: "outbox", tier: "green", reasons: [] };
    const result = executePublish(makeResult(), route, "/tmp/test.json", config);
    assert.equal(result.action, "published");
    assert.equal(result.historyAppended, true);

    // Verify file-system state
    const history = JSON.parse(
      fs.readFileSync(path.join(tmpDir, "data", "history", "public_posts.json"), "utf-8")
    );
    assert.equal(history.length, 1);
  });

  it("green + no autoPublish → queued_outbox + history", () => {
    const route: RouteResult = { route: "outbox", tier: "green", reasons: [] };
    const result = executePublish(makeResult(), route, "/tmp/test.json", prodConfig);
    assert.equal(result.action, "queued_outbox");
    assert.equal(result.historyAppended, true);

    const outboxFiles = fs.readdirSync(path.join(tmpDir, "data", "outbox"))
      .filter((f: string) => f.endsWith(".json"));
    assert.equal(outboxFiles.length, 1);
  });
});

// ---------------------------------------------------------------------------
// Null selectedIndex → skip
// ---------------------------------------------------------------------------

describe("executePublish — null index", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("selectedIndex=null → skipped even if green", () => {
    const route: RouteResult = { route: "outbox", tier: "green", reasons: [] };
    const result = executePublish(
      makeResult({ finalDecision: { finalDecision: "approve", selectedIndex: null } }),
      route,
      "/tmp/test.json",
      prodConfig,
    );
    assert.equal(result.action, "skipped");
    assert.equal(result.historyAppended, false);
  });
});

// ---------------------------------------------------------------------------
// History edge case: missing file
// ---------------------------------------------------------------------------

describe("executePublish — history edge cases", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("history file missing → creates it and appends", () => {
    // Delete the history file
    fs.unlinkSync(path.join(tmpDir, "data", "history", "public_posts.json"));

    const config: PublishConfig = { ...prodConfig, autoPublish: true };
    const route: RouteResult = { route: "outbox", tier: "green", reasons: [] };
    const result = executePublish(makeResult(), route, "/tmp/test.json", config);
    assert.equal(result.action, "published");
    assert.equal(result.historyAppended, true);

    // History file should now exist with 1 entry
    const history = JSON.parse(
      fs.readFileSync(path.join(tmpDir, "data", "history", "public_posts.json"), "utf-8")
    );
    assert.equal(history.length, 1);
  });

  it("history accumulates across multiple publishes", () => {
    const config: PublishConfig = { ...prodConfig, autoPublish: true };
    const route: RouteResult = { route: "outbox", tier: "green", reasons: [] };

    executePublish(makeResult(), route, "/tmp/test1.json", config);
    executePublish(makeResult(), route, "/tmp/test2.json", config);

    const history = JSON.parse(
      fs.readFileSync(path.join(tmpDir, "data", "history", "public_posts.json"), "utf-8")
    );
    assert.equal(history.length, 2);
  });
});
