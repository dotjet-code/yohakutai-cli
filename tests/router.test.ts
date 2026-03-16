import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { decideRoute } from "../src/router.js";
import type { CycleResult } from "../src/runCycle.js";
import type { PrepHints } from "../src/router.js";
import type { CriticOutput, WriterOutput, FinalDecision } from "../src/types.js";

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
  firstPassDecision?: Partial<FinalDecision>;
  criticOutputs?: CriticOutput[];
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
        { text: "c1", intent: "i1", motifs: [], novelty_note: "" },
        { text: "c2", intent: "i2", motifs: [], novelty_note: "" },
        { text: "c3", intent: "i3", motifs: [], novelty_note: "" },
      ],
    },
    criticOutputs: overrides.criticOutputs ?? [makeCritic(), makeCritic(), makeCritic()],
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
// Green tier
// ---------------------------------------------------------------------------

describe("decideRoute — green", () => {
  it("clean approve, no flags, firstPass=approve → green + outbox", () => {
    const result = decideRoute(makeResult());
    assert.equal(result.tier, "green");
    assert.equal(result.route, "outbox");
    assert.equal(result.reasons.length, 0);
  });

  it("clean approve without prepHints → green", () => {
    const result = decideRoute(makeResult(), null);
    assert.equal(result.tier, "green");
    assert.equal(result.route, "outbox");
  });
});

// ---------------------------------------------------------------------------
// Yellow tier
// ---------------------------------------------------------------------------

describe("decideRoute — yellow", () => {
  it("prep should_publish_today=false → yellow + review", () => {
    const hints: PrepHints = { speakability_score: 0.8, should_publish_today: false };
    const result = decideRoute(makeResult(), hints);
    assert.equal(result.tier, "yellow");
    assert.equal(result.route, "review");
    assert.ok(result.reasons.some((r) => r.includes("should_publish_today")));
  });

  it("firstPass=revise → yellow", () => {
    const result = decideRoute(
      makeResult({ firstPassDecision: { finalDecision: "revise" } })
    );
    assert.equal(result.tier, "yellow");
    assert.equal(result.route, "review");
    assert.ok(result.reasons.some((r) => r.includes("firstPass")));
  });

  it("revise loop executed → yellow", () => {
    const result = decideRoute(
      makeResult({
        revise: {
          originalCandidate: { text: "a", intent: "", motifs: [], novelty_note: "" },
          originalCritic: makeCritic({ risk_flags: ["x"] }),
          revisedCandidate: { text: "b", intent: "", motifs: [], novelty_note: "" },
          revisedCritic: makeCritic(),
        },
      })
    );
    assert.equal(result.tier, "yellow");
    assert.ok(result.reasons.some((r) => r.includes("revise loop")));
  });

  it("low speakability → yellow", () => {
    const hints: PrepHints = { speakability_score: 0.45, should_publish_today: true };
    const result = decideRoute(makeResult(), hints);
    assert.equal(result.tier, "yellow");
    assert.ok(result.reasons.some((r) => r.includes("speakability")));
  });

  it("any critic had risk_flags → yellow", () => {
    const result = decideRoute(
      makeResult({
        criticOutputs: [
          makeCritic({ risk_flags: ["too_epigrammatic"] }),
          makeCritic(),
          makeCritic(),
        ],
      })
    );
    assert.equal(result.tier, "yellow");
    assert.ok(result.reasons.some((r) => r.includes("risk_flags")));
  });

  it("multiple yellow reasons accumulate", () => {
    const hints: PrepHints = { speakability_score: 0.4, should_publish_today: false };
    const result = decideRoute(
      makeResult({
        firstPassDecision: { finalDecision: "revise" },
        criticOutputs: [makeCritic({ risk_flags: ["x"] }), makeCritic(), makeCritic()],
      }),
      hints
    );
    assert.equal(result.tier, "yellow");
    assert.ok(result.reasons.length >= 3);
  });
});

// ---------------------------------------------------------------------------
// Red tier
// ---------------------------------------------------------------------------

describe("decideRoute — red", () => {
  it("finalDecision=retain_private_silence → red + skip", () => {
    const result = decideRoute(
      makeResult({ finalDecision: { finalDecision: "retain_private_silence", selectedIndex: null } })
    );
    assert.equal(result.tier, "red");
    assert.equal(result.route, "skip");
  });

  it("finalDecision=revise → red + skip", () => {
    const result = decideRoute(
      makeResult({ finalDecision: { finalDecision: "revise", selectedIndex: 0 } })
    );
    assert.equal(result.tier, "red");
    assert.equal(result.route, "skip");
  });
});
