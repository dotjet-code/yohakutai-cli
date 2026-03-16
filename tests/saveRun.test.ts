import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { setRootForTest } from "../src/utils.js";
import { saveRun } from "../src/saveRun.js";
import type { CycleResult } from "../src/runCycle.js";
import type { CriticOutput, FinalDecision } from "../src/types.js";

// ---------------------------------------------------------------------------
// Test isolation — each test gets a temp directory as project root
// ---------------------------------------------------------------------------

let tmpDir: string;
let restoreRoot: () => void;

function setupTmpRoot() {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "yohakutai-saverun-"));
  fs.mkdirSync(path.join(tmpDir, "runs"), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, "data", "history"), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, "data", "outbox"), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, "data", "review"), { recursive: true });
  fs.writeFileSync(
    path.join(tmpDir, "data", "history", "public_posts.json"),
    "[]",
    "utf-8",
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
  caseName?: string | null;
  finalDecision?: Partial<FinalDecision>;
  firstPassDecision?: Partial<FinalDecision>;
  revise?: CycleResult["revise"];
  writerPublish?: boolean;
} = {}): CycleResult {
  return {
    caseName: overrides.caseName ?? null,
    inputs: {
      worldState: {
        date: "2026-03-15",
        season: "spring",
        weather: "sunny",
        notable_events: [],
        cultural_context: [],
        mood_of_the_times: "test",
      },
      assimilation: {
        recent_readings: [],
        internal_reflections: ["test reflection"],
        absorbed_concepts: ["test concept"],
      },
      privateNotebook: {
        entries: [{ timestamp: "2026-03-15", thought: "test", tags: [] }],
      },
      recentPublicPosts: { posts: [] },
    },
    writerOutput: {
      theme: "test theme",
      should_publish_today: overrides.writerPublish ?? true,
      reason: "test reason",
      candidates: [
        { text: "candidate 1 text", intent: "i1", motifs: ["m1"], novelty_note: "n1" },
        { text: "candidate 2 text", intent: "i2", motifs: ["m2"], novelty_note: "n2" },
        { text: "candidate 3 text", intent: "i3", motifs: ["m3"], novelty_note: "n3" },
      ],
    },
    criticOutputs: [makeCritic(), makeCritic(), makeCritic()],
    firstPassDecision: {
      finalDecision: "approve",
      selectedIndex: 0,
      reason: "test",
      ...(overrides.firstPassDecision ?? {}),
    } as FinalDecision,
    finalDecision: {
      finalDecision: "approve",
      selectedIndex: 0,
      reason: "test",
      ...(overrides.finalDecision ?? {}),
    } as FinalDecision,
    revise: overrides.revise ?? null,
  };
}

// ---------------------------------------------------------------------------
// File creation and path
// ---------------------------------------------------------------------------

describe("saveRun — file creation", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("creates a JSON file in tmpDir/runs/", () => {
    const { runPath } = saveRun(makeResult());
    assert.ok(fs.existsSync(runPath), "run file should exist");
    assert.ok(runPath.startsWith(tmpDir), "path should be under tmpDir");
    assert.ok(runPath.includes("/runs/"), "path should include /runs/");
    assert.ok(runPath.endsWith(".json"), "path should end with .json");
  });

  it("file name contains _default when caseName is null", () => {
    const { runPath } = saveRun(makeResult());
    assert.ok(path.basename(runPath).endsWith("_default.json"));
  });

  it("file name contains case label when caseName is set", () => {
    const { runPath } = saveRun(makeResult({ caseName: "approve" }));
    assert.ok(path.basename(runPath).endsWith("_approve.json"));
  });

  it("creates runs/ directory if missing", () => {
    fs.rmSync(path.join(tmpDir, "runs"), { recursive: true, force: true });
    const { runPath } = saveRun(makeResult());
    assert.ok(fs.existsSync(runPath));
  });
});

// ---------------------------------------------------------------------------
// JSON shape
// ---------------------------------------------------------------------------

describe("saveRun — JSON shape", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("saved JSON is parseable and has required top-level keys", () => {
    const { runPath } = saveRun(makeResult());
    const log = JSON.parse(fs.readFileSync(runPath, "utf-8"));

    assert.ok(log.timestamp, "should have timestamp");
    assert.ok("caseName" in log, "should have caseName");
    assert.ok(log.inputs, "should have inputs");
    assert.ok(log.writerOutput, "should have writerOutput");
    assert.ok(Array.isArray(log.criticOutputs), "should have criticOutputs array");
    assert.ok(log.firstPassDecision, "should have firstPassDecision");
    assert.ok(log.finalDecision, "should have finalDecision");
    assert.ok("selectedIndex" in log, "should have selectedIndex");
    assert.ok("revise" in log, "should have revise key");
  });

  it("inputs contain all four sub-objects", () => {
    const { runPath } = saveRun(makeResult());
    const log = JSON.parse(fs.readFileSync(runPath, "utf-8"));

    assert.ok(log.inputs.worldState);
    assert.ok(log.inputs.assimilation);
    assert.ok(log.inputs.privateNotebook);
    assert.ok(log.inputs.recentPublicPosts);
  });

  it("revise is null when no revise loop", () => {
    const { runPath } = saveRun(makeResult());
    const log = JSON.parse(fs.readFileSync(runPath, "utf-8"));
    assert.equal(log.revise, null);
  });

  it("selectedIndex matches finalDecision.selectedIndex", () => {
    const { runPath } = saveRun(makeResult({ finalDecision: { selectedIndex: 2 } }));
    const log = JSON.parse(fs.readFileSync(runPath, "utf-8"));
    assert.equal(log.selectedIndex, 2);
    assert.equal(log.finalDecision.selectedIndex, 2);
  });
});

// ---------------------------------------------------------------------------
// Expected decision fields (case-aware)
// ---------------------------------------------------------------------------

describe("saveRun — expected decisions", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("approve case → expectedFirstPass=approve, expectedFinal=approve", () => {
    const { runPath } = saveRun(makeResult({ caseName: "approve" }));
    const log = JSON.parse(fs.readFileSync(runPath, "utf-8"));
    assert.equal(log.expectedFirstPassDecision, "approve");
    assert.equal(log.expectedFinalDecision, "approve");
  });

  it("revise case → expectedFirstPass=revise, expectedFinal=revise", () => {
    const { runPath } = saveRun(makeResult({ caseName: "revise" }));
    const log = JSON.parse(fs.readFileSync(runPath, "utf-8"));
    assert.equal(log.expectedFirstPassDecision, "revise");
    assert.equal(log.expectedFinalDecision, "revise");
  });

  it("silence case → expectedFirstPass=retain_private_silence", () => {
    const { runPath } = saveRun(makeResult({ caseName: "silence" }));
    const log = JSON.parse(fs.readFileSync(runPath, "utf-8"));
    assert.equal(log.expectedFirstPassDecision, "retain_private_silence");
    assert.equal(log.expectedFinalDecision, "retain_private_silence");
  });

  it("null caseName → expected fields are null", () => {
    const { runPath } = saveRun(makeResult({ caseName: null }));
    const log = JSON.parse(fs.readFileSync(runPath, "utf-8"));
    assert.equal(log.expectedFirstPassDecision, null);
    assert.equal(log.expectedFinalDecision, null);
  });

  it("unknown caseName → expected fields are null", () => {
    const { runPath } = saveRun(makeResult({ caseName: "unknown_case" }));
    const log = JSON.parse(fs.readFileSync(runPath, "utf-8"));
    assert.equal(log.expectedFirstPassDecision, null);
    assert.equal(log.expectedFinalDecision, null);
  });
});

// ---------------------------------------------------------------------------
// Integration with router + publisher (via SaveRunResult)
// ---------------------------------------------------------------------------

describe("saveRun — routing integration", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("approve result → green → outbox + history", () => {
    // Clean approve: firstPass=approve, no revise, no flags
    const result = makeResult();
    const { routeResult, publishResult } = saveRun(result);

    assert.equal(routeResult.tier, "green");
    assert.equal(routeResult.route, "outbox");
    assert.equal(publishResult.historyAppended, true);

    const history = JSON.parse(
      fs.readFileSync(path.join(tmpDir, "data", "history", "public_posts.json"), "utf-8"),
    );
    assert.equal(history.length, 1);
  });

  it("silence result → red → skip, no history", () => {
    const result = makeResult({
      finalDecision: { finalDecision: "retain_private_silence", selectedIndex: null },
    });
    const { routeResult, publishResult } = saveRun(result);

    assert.equal(routeResult.tier, "red");
    assert.equal(routeResult.route, "skip");
    assert.equal(publishResult.action, "skipped");
    assert.equal(publishResult.historyAppended, false);

    const history = JSON.parse(
      fs.readFileSync(path.join(tmpDir, "data", "history", "public_posts.json"), "utf-8"),
    );
    assert.equal(history.length, 0);
  });

  it("approve with risk_flags → yellow → review (production)", () => {
    const result = makeResult();
    result.criticOutputs[0] = makeCritic({ risk_flags: ["performative_depth"] });

    const { routeResult, publishResult } = saveRun(result);
    assert.equal(routeResult.tier, "yellow");
    assert.equal(routeResult.route, "review");
    // Production default: yellow → review, no history
    assert.equal(publishResult.action, "queued_review");
    assert.equal(publishResult.historyAppended, false);
  });

  it("revise result → red → skip", () => {
    const result = makeResult({
      finalDecision: { finalDecision: "revise", selectedIndex: 0 },
    });
    const { routeResult } = saveRun(result);
    assert.equal(routeResult.tier, "red");
    assert.equal(routeResult.route, "skip");
  });
});

// ---------------------------------------------------------------------------
// No pollution — run file is written only in tmpDir
// ---------------------------------------------------------------------------

describe("saveRun — isolation", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("run file is under tmpDir, not under real project root", () => {
    const { runPath } = saveRun(makeResult());
    assert.ok(runPath.startsWith(tmpDir));
    assert.ok(!runPath.includes("/Users/"), "should not write to real project");
  });
});
