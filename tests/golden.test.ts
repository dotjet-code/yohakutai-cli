/**
 * Golden regression tests — end-to-end pipeline through runCycle + saveRun.
 *
 * Uses LLM_PROVIDER=mock for deterministic output.
 * All file I/O is isolated to tmpDir via setRootForTest().
 *
 * These tests lock down the full pipeline behavior:
 *   mock inputs → Writer → Critic → Scoring → Revise? → SaveRun → Routing
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { setRootForTest } from "../src/utils.js";
import { runCycle, type CycleResult } from "../src/runCycle.js";
import { saveRun, type SaveRunResult } from "../src/saveRun.js";
import { decideRoute, type PrepHints } from "../src/router.js";
import type { CycleInputs } from "../src/types.js";

// ---------------------------------------------------------------------------
// Isolation
// ---------------------------------------------------------------------------

let tmpDir: string;
let restoreRoot: () => void;

function setupTmpRoot() {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "yohakutai-golden-"));
  fs.mkdirSync(path.join(tmpDir, "runs"), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, "data", "history"), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, "data", "outbox"), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, "data", "review"), { recursive: true });
  fs.writeFileSync(
    path.join(tmpDir, "data", "history", "public_posts.json"),
    "[]",
    "utf-8",
  );
  // Copy persona + prompts files (needed by runCycle)
  const projectRoot = path.resolve(new URL("..", import.meta.url).pathname);
  copyDirRecursive(
    path.join(projectRoot, "persona"),
    path.join(tmpDir, "persona"),
  );
  copyDirRecursive(
    path.join(projectRoot, "prompts"),
    path.join(tmpDir, "prompts"),
  );
  restoreRoot = setRootForTest(tmpDir);
}

function teardownTmpRoot() {
  restoreRoot();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

function copyDirRecursive(src: string, dest: string) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDirRecursive(s, d);
    else fs.copyFileSync(s, d);
  }
}

// Minimal valid inputs — mock LLM ignores these, but runCycle requires them
const STUB_INPUTS: CycleInputs = {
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
    internal_reflections: ["test"],
    absorbed_concepts: ["test"],
  },
  privateNotebook: {
    entries: [{ timestamp: "2026-03-15", thought: "test", tags: [] }],
  },
  recentPublicPosts: { posts: [] },
};

// ---------------------------------------------------------------------------
// 1. approve case — full pipeline, deterministic mock
// ---------------------------------------------------------------------------

describe("golden — approve case (mock)", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("firstPass = approve, final = approve, no revise loop", async () => {
    const result = await runCycle("approve", STUB_INPUTS);

    assert.equal(result.firstPassDecision.finalDecision, "approve");
    assert.equal(result.firstPassDecision.selectedIndex, 0);
    assert.equal(result.finalDecision.finalDecision, "approve");
    assert.equal(result.finalDecision.selectedIndex, 0);
    assert.equal(result.revise, undefined);
  });

  it("writer produces 3 candidates", async () => {
    const result = await runCycle("approve", STUB_INPUTS);
    assert.equal(result.writerOutput.candidates.length, 3);
    assert.equal(result.writerOutput.should_publish_today, true);
  });

  it("critic outputs match candidate count", async () => {
    const result = await runCycle("approve", STUB_INPUTS);
    assert.equal(result.criticOutputs.length, 3);
  });

  it("selected candidate text is non-empty", async () => {
    const result = await runCycle("approve", STUB_INPUTS);
    const idx = result.finalDecision.selectedIndex!;
    assert.ok(result.writerOutput.candidates[idx].text.length > 0);
  });

  it("saveRun routes to yellow (mock critic 1 has risk_flags)", async () => {
    // The default mock has critic 1 with risk_flags=["やや説教的な印象を与える可能性"],
    // so even though final=approve, the router sees hadRiskFlags=true → yellow.
    const result = await runCycle("approve", STUB_INPUTS);
    const { runPath, routeResult, publishResult } = saveRun(result);

    assert.ok(fs.existsSync(runPath));
    assert.equal(routeResult.tier, "yellow");
    assert.equal(routeResult.route, "review");
    // Production default: yellow → review, no history
    assert.equal(publishResult.action, "queued_review");
    assert.equal(publishResult.historyAppended, false);

    // Verify run log JSON
    const log = JSON.parse(fs.readFileSync(runPath, "utf-8"));
    assert.equal(log.finalDecision.finalDecision, "approve");
    assert.equal(log.caseName, "approve");
    assert.equal(log.expectedFinalDecision, "approve");
  });
});

// ---------------------------------------------------------------------------
// 2. revise case — full pipeline, mock revise loop
// ---------------------------------------------------------------------------

describe("golden — revise case (mock)", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("firstPass = revise, final = approve after revise loop", async () => {
    const result = await runCycle("revise", STUB_INPUTS);

    assert.equal(result.firstPassDecision.finalDecision, "revise");
    assert.equal(result.finalDecision.finalDecision, "approve");
    assert.ok(result.revise, "revise loop should have run");
  });

  it("revise result contains original and revised candidates", async () => {
    const result = await runCycle("revise", STUB_INPUTS);
    assert.ok(result.revise!.originalCandidate.text.length > 0);
    assert.ok(result.revise!.revisedCandidate.text.length > 0);
    assert.notEqual(
      result.revise!.originalCandidate.text,
      result.revise!.revisedCandidate.text,
      "revised text should differ from original",
    );
  });

  it("revised critic has no risk_flags", async () => {
    const result = await runCycle("revise", STUB_INPUTS);
    assert.equal(result.revise!.revisedCritic.risk_flags.length, 0);
    assert.equal(result.revise!.revisedCritic.final_recommendation, "approve");
  });

  it("original critics all recommend revise", async () => {
    const result = await runCycle("revise", STUB_INPUTS);
    for (const c of result.criticOutputs) {
      assert.equal(c.final_recommendation, "revise");
    }
  });

  it("saveRun routes revise→approve as yellow (had risk_flags)", async () => {
    const result = await runCycle("revise", STUB_INPUTS);
    const { routeResult, publishResult } = saveRun(result);

    assert.equal(routeResult.tier, "yellow");
    assert.equal(routeResult.route, "review");
    // Production default: yellow → review, no history
    assert.equal(publishResult.action, "queued_review");
    assert.equal(publishResult.historyAppended, false);
  });
});

// ---------------------------------------------------------------------------
// 3. silence path — mock writer says publish=true, so we test via scoring
//    The mock doesn't have a silence-specific writer; silence detection is
//    tested through decideFinalAction in scoring.test.ts.
//    Here we verify that when runCycle produces approve, the pipeline
//    handles it correctly (i.e., no false silence).
// ---------------------------------------------------------------------------

describe("golden — silence case mock (produces approve)", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("silence mock actually produces approve (known mock limitation)", async () => {
    const result = await runCycle("silence", STUB_INPUTS);
    // Mock has no silence-specific writer, so it produces approve
    assert.equal(result.finalDecision.finalDecision, "approve");
    assert.equal(result.caseName, "silence");
  });
});

// ---------------------------------------------------------------------------
// 4. Routing golden: verify tier + destination for known CycleResult shapes
// ---------------------------------------------------------------------------

describe("golden — routing determinism", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("approve with mock critics → yellow (critic 1 has flags)", async () => {
    // Mock critic 1 has risk_flags, so route is yellow even for approve case
    const result = await runCycle("approve", STUB_INPUTS);
    const route = decideRoute(result);
    assert.equal(route.tier, "yellow");
    assert.equal(route.route, "review");
    assert.ok(route.reasons.some((r) => r.includes("risk_flags")));
  });

  it("revise→approve with flags → yellow → review", async () => {
    const result = await runCycle("revise", STUB_INPUTS);
    const route = decideRoute(result);
    assert.equal(route.tier, "yellow");
    assert.equal(route.route, "review");
    assert.ok(route.reasons.length > 0);
  });

  it("revise→approve with prep hints → yellow with multiple reasons", async () => {
    const result = await runCycle("revise", STUB_INPUTS);
    const hints: PrepHints = { speakability_score: 0.4, should_publish_today: false };
    const route = decideRoute(result, hints);
    assert.equal(route.tier, "yellow");
    assert.ok(route.reasons.some((r) => r.includes("speakability")));
    assert.ok(route.reasons.some((r) => r.includes("should_publish_today")));
  });
});

// ---------------------------------------------------------------------------
// 5. History accumulation — two approve runs in sequence
// ---------------------------------------------------------------------------

describe("golden — history accumulation", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("two approve runs → both yellow in prod, 0 history entries", async () => {
    // Mock approve routes to yellow (critic 1 has flags), so no history in prod mode
    const r1 = await runCycle("approve", STUB_INPUTS);
    saveRun(r1);

    const r2 = await runCycle("approve", STUB_INPUTS);
    saveRun(r2);

    const history = JSON.parse(
      fs.readFileSync(
        path.join(tmpDir, "data", "history", "public_posts.json"),
        "utf-8",
      ),
    );
    assert.equal(history.length, 0, "yellow in prod → no history");

    // Both should produce review entries (may share timestamp → 1 or 2 files)
    const review = fs.readdirSync(path.join(tmpDir, "data", "review"))
      .filter((f) => f.endsWith(".json"));
    assert.ok(review.length >= 1, "at least 1 review entry");
  });

  it("approve then revise → both yellow, 0 history entries", async () => {
    const r1 = await runCycle("approve", STUB_INPUTS);
    saveRun(r1);

    const r2 = await runCycle("revise", STUB_INPUTS);
    saveRun(r2);

    const history = JSON.parse(
      fs.readFileSync(
        path.join(tmpDir, "data", "history", "public_posts.json"),
        "utf-8",
      ),
    );
    assert.equal(history.length, 0, "both yellow → no history in prod");
  });
});

// ---------------------------------------------------------------------------
// 6. Isolation verification
// ---------------------------------------------------------------------------

describe("golden — isolation", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("all written files are under tmpDir", async () => {
    const result = await runCycle("approve", STUB_INPUTS);
    const { runPath } = saveRun(result);

    assert.ok(runPath.startsWith(tmpDir));

    // Mock approve → yellow → review (not outbox), so check review
    const review = fs.readdirSync(path.join(tmpDir, "data", "review"))
      .filter((f) => f.endsWith(".json"));
    assert.ok(review.length > 0, "review should have entries");
  });
});
