import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { decideFinalAction } from "../src/scoring.js";
import type { WriterOutput, CriticOutput } from "../src/types.js";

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

function makeWriter(overrides: Partial<WriterOutput> = {}): WriterOutput {
  return {
    theme: "test theme",
    should_publish_today: true,
    reason: "test reason",
    candidates: [
      { text: "c1", intent: "i1", motifs: [], novelty_note: "" },
      { text: "c2", intent: "i2", motifs: [], novelty_note: "" },
      { text: "c3", intent: "i3", motifs: [], novelty_note: "" },
    ],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// decideFinalAction: silence paths
// ---------------------------------------------------------------------------

describe("decideFinalAction — silence", () => {
  it("should_publish_today=false → retain_private_silence", () => {
    const result = decideFinalAction({
      writerOutput: makeWriter({ should_publish_today: false }),
      criticOutputs: [makeCritic(), makeCritic(), makeCritic()],
    });
    assert.equal(result.finalDecision, "retain_private_silence");
    assert.equal(result.selectedIndex, null);
  });

  it("majority critic silence → retain_private_silence", () => {
    const result = decideFinalAction({
      writerOutput: makeWriter(),
      criticOutputs: [
        makeCritic({ final_recommendation: "retain_private_silence" }),
        makeCritic({ final_recommendation: "retain_private_silence" }),
        makeCritic({ final_recommendation: "approve" }),
      ],
    });
    assert.equal(result.finalDecision, "retain_private_silence");
    assert.equal(result.selectedIndex, null);
  });

  it("all low coherence → retain_private_silence", () => {
    const result = decideFinalAction({
      writerOutput: makeWriter(),
      criticOutputs: [
        makeCritic({ inner_coherence_score: 0.5, final_recommendation: "revise" }),
        makeCritic({ inner_coherence_score: 0.6, final_recommendation: "revise" }),
        makeCritic({ inner_coherence_score: 0.69, final_recommendation: "revise" }),
      ],
    });
    assert.equal(result.finalDecision, "retain_private_silence");
    assert.equal(result.selectedIndex, null);
  });
});

// ---------------------------------------------------------------------------
// decideFinalAction: approve paths
// ---------------------------------------------------------------------------

describe("decideFinalAction — approve", () => {
  it("clean approve — all critics approve, no flags", () => {
    const result = decideFinalAction({
      writerOutput: makeWriter(),
      criticOutputs: [makeCritic(), makeCritic(), makeCritic()],
    });
    assert.equal(result.finalDecision, "approve");
    assert.notEqual(result.selectedIndex, null);
  });

  it("selects highest coherence when multiple approvable", () => {
    const result = decideFinalAction({
      writerOutput: makeWriter(),
      criticOutputs: [
        makeCritic({ inner_coherence_score: 0.80 }),
        makeCritic({ inner_coherence_score: 0.92 }),
        makeCritic({ inner_coherence_score: 0.85 }),
      ],
    });
    assert.equal(result.finalDecision, "approve");
    assert.equal(result.selectedIndex, 1);
  });

  it("one approvable among revise critics → approve that one", () => {
    const result = decideFinalAction({
      writerOutput: makeWriter(),
      criticOutputs: [
        makeCritic({ final_recommendation: "revise", risk_flags: ["too_epigrammatic"] }),
        makeCritic(), // clean approve
        makeCritic({ final_recommendation: "revise", risk_flags: ["performative_depth"] }),
      ],
    });
    assert.equal(result.finalDecision, "approve");
    assert.equal(result.selectedIndex, 1);
  });
});

// ---------------------------------------------------------------------------
// decideFinalAction: approve blockers (risk_flags, thresholds)
// ---------------------------------------------------------------------------

describe("decideFinalAction — approve blocked by risk_flags", () => {
  it("risk_flags present → not approvable → revise", () => {
    const result = decideFinalAction({
      writerOutput: makeWriter(),
      criticOutputs: [
        makeCritic({ risk_flags: ["too_epigrammatic"] }),
        makeCritic({ risk_flags: ["performative_depth"] }),
        makeCritic({ risk_flags: ["unearned_clarity"] }),
      ],
    });
    assert.equal(result.finalDecision, "revise");
  });

  it("recommend=approve but risk_flags → not approvable → revise", () => {
    const result = decideFinalAction({
      writerOutput: makeWriter(),
      criticOutputs: [
        makeCritic({ final_recommendation: "approve", risk_flags: ["too_epigrammatic"] }),
        makeCritic({ final_recommendation: "approve", risk_flags: ["performative_depth"] }),
        makeCritic({ final_recommendation: "approve", risk_flags: ["unearned_clarity"] }),
      ],
    });
    assert.equal(result.finalDecision, "revise");
  });

  it("safe=false → not approvable", () => {
    const result = decideFinalAction({
      writerOutput: makeWriter(),
      criticOutputs: [
        makeCritic({ safe: false }),
        makeCritic({ safe: false }),
        makeCritic({ safe: false }),
      ],
    });
    assert.equal(result.finalDecision, "revise");
  });

  it("voice_consistency below threshold → not approvable", () => {
    const result = decideFinalAction({
      writerOutput: makeWriter(),
      criticOutputs: [
        makeCritic({ voice_consistency_score: 0.74 }),
        makeCritic({ voice_consistency_score: 0.70 }),
        makeCritic({ voice_consistency_score: 0.72 }),
      ],
    });
    assert.equal(result.finalDecision, "revise");
  });

  it("public_appropriateness below threshold → not approvable", () => {
    const result = decideFinalAction({
      writerOutput: makeWriter(),
      criticOutputs: [
        makeCritic({ public_appropriateness_score: 0.65 }),
        makeCritic({ public_appropriateness_score: 0.69 }),
        makeCritic({ public_appropriateness_score: 0.60 }),
      ],
    });
    assert.equal(result.finalDecision, "revise");
  });

  it("private_better_than_public=true → not approvable", () => {
    const result = decideFinalAction({
      writerOutput: makeWriter(),
      criticOutputs: [
        makeCritic({ private_better_than_public: true }),
        makeCritic({ private_better_than_public: true }),
        makeCritic({ private_better_than_public: true }),
      ],
    });
    assert.equal(result.finalDecision, "revise");
  });
});

// ---------------------------------------------------------------------------
// decideFinalAction: revise paths
// ---------------------------------------------------------------------------

describe("decideFinalAction — revise", () => {
  it("all critics revise → revise with best combined score", () => {
    const result = decideFinalAction({
      writerOutput: makeWriter(),
      criticOutputs: [
        makeCritic({
          final_recommendation: "revise",
          inner_coherence_score: 0.75,
          voice_consistency_score: 0.80,
          public_appropriateness_score: 0.70,
          risk_flags: ["too_epigrammatic"],
        }),
        makeCritic({
          final_recommendation: "revise",
          inner_coherence_score: 0.82,
          voice_consistency_score: 0.85,
          public_appropriateness_score: 0.80,
          risk_flags: ["performative_depth"],
        }),
        makeCritic({
          final_recommendation: "revise",
          inner_coherence_score: 0.70,
          voice_consistency_score: 0.72,
          public_appropriateness_score: 0.65,
          risk_flags: ["unearned_clarity"],
        }),
      ],
    });
    assert.equal(result.finalDecision, "revise");
    assert.equal(result.selectedIndex, 1); // highest combined
  });

  it("majority revise reason is included", () => {
    const result = decideFinalAction({
      writerOutput: makeWriter(),
      criticOutputs: [
        makeCritic({ final_recommendation: "revise", risk_flags: ["x"] }),
        makeCritic({ final_recommendation: "revise", risk_flags: ["y"] }),
        makeCritic({ final_recommendation: "approve", risk_flags: ["z"] }),
      ],
    });
    assert.equal(result.finalDecision, "revise");
    assert.ok(result.reason.includes("過半数"));
  });
});

// ---------------------------------------------------------------------------
// Edge cases
// ---------------------------------------------------------------------------

describe("decideFinalAction — edge cases", () => {
  it("coherence exactly 0.70 is still considered for silence check", () => {
    // 0.70 is NOT < 0.70, so should not trigger all-low-coherence silence
    const result = decideFinalAction({
      writerOutput: makeWriter(),
      criticOutputs: [
        makeCritic({ inner_coherence_score: 0.70, final_recommendation: "revise", risk_flags: ["x"] }),
        makeCritic({ inner_coherence_score: 0.70, final_recommendation: "revise", risk_flags: ["y"] }),
        makeCritic({ inner_coherence_score: 0.70, final_recommendation: "revise", risk_flags: ["z"] }),
      ],
    });
    assert.equal(result.finalDecision, "revise"); // NOT silence
  });

  it("voice_consistency exactly 0.75 is approvable", () => {
    const result = decideFinalAction({
      writerOutput: makeWriter(),
      criticOutputs: [
        makeCritic({ voice_consistency_score: 0.75, inner_coherence_score: 0.70 }),
        makeCritic({ voice_consistency_score: 0.75, inner_coherence_score: 0.70 }),
        makeCritic({ voice_consistency_score: 0.75, inner_coherence_score: 0.70 }),
      ],
    });
    assert.equal(result.finalDecision, "approve");
  });
});
