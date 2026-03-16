import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { executePublish, type PublishConfig } from "../src/publisher.js";
import type { CycleResult } from "../src/runCycle.js";
import type { CriticOutput, FinalDecision } from "../src/types.js";
import type { RouteResult } from "../src/router.js";

// ---------------------------------------------------------------------------
// Helpers — same pattern as router.test.ts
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
  it("red tier → skipped, no history", () => {
    const route: RouteResult = { route: "skip", tier: "red", reasons: [] };
    const result = executePublish(makeResult(), route, "/tmp/test.json", prodConfig);
    assert.equal(result.action, "skipped");
    assert.equal(result.historyAppended, false);
  });
});

// ---------------------------------------------------------------------------
// Yellow tier — test account vs production
// ---------------------------------------------------------------------------

describe("executePublish — yellow", () => {
  it("yellow + test account + autoPublish → published + history", () => {
    const route: RouteResult = { route: "review", tier: "yellow", reasons: ["test"] };
    const result = executePublish(makeResult(), route, "/tmp/test.json", testConfig);
    assert.equal(result.action, "published");
    assert.equal(result.tier, "yellow");
    assert.equal(result.historyAppended, true);
  });

  it("yellow + production account → queued_review, no history", () => {
    const route: RouteResult = { route: "review", tier: "yellow", reasons: ["test"] };
    const result = executePublish(makeResult(), route, "/tmp/test.json", prodConfig);
    assert.equal(result.action, "queued_review");
    assert.equal(result.historyAppended, false);
  });
});

// ---------------------------------------------------------------------------
// Green tier
// ---------------------------------------------------------------------------

describe("executePublish — green", () => {
  it("green + autoPublish → published + history", () => {
    const config: PublishConfig = { ...prodConfig, autoPublish: true };
    const route: RouteResult = { route: "outbox", tier: "green", reasons: [] };
    const result = executePublish(makeResult(), route, "/tmp/test.json", config);
    assert.equal(result.action, "published");
    assert.equal(result.historyAppended, true);
  });

  it("green + no autoPublish → queued_outbox + history", () => {
    const route: RouteResult = { route: "outbox", tier: "green", reasons: [] };
    const result = executePublish(makeResult(), route, "/tmp/test.json", prodConfig);
    assert.equal(result.action, "queued_outbox");
    assert.equal(result.historyAppended, true);
  });
});

// ---------------------------------------------------------------------------
// Null selectedIndex → skip
// ---------------------------------------------------------------------------

describe("executePublish — null index", () => {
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
