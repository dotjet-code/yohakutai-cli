import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeCriticRaw, validateCriticOutput } from "../src/critic.js";

// ---------------------------------------------------------------------------
// Helper: minimal valid raw output
// ---------------------------------------------------------------------------

function validRaw(overrides: Record<string, unknown> = {}): Record<string, unknown> {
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

// ---------------------------------------------------------------------------
// final_recommendation normalization
// ---------------------------------------------------------------------------

describe("normalizeCriticRaw — final_recommendation", () => {
  it("approve passes through", () => {
    const out = normalizeCriticRaw(validRaw({ final_recommendation: "approve" }));
    assert.equal(out.final_recommendation, "approve");
  });

  it("revise passes through", () => {
    const out = normalizeCriticRaw(validRaw({ final_recommendation: "revise" }));
    assert.equal(out.final_recommendation, "revise");
  });

  it("retain_private_silence passes through", () => {
    const out = normalizeCriticRaw(validRaw({ final_recommendation: "retain_private_silence" }));
    assert.equal(out.final_recommendation, "retain_private_silence");
  });

  it("'silence' → retain_private_silence", () => {
    const out = normalizeCriticRaw(validRaw({ final_recommendation: "silence" }));
    assert.equal(out.final_recommendation, "retain_private_silence");
  });

  it("'Silence' (capitalized) → retain_private_silence", () => {
    const out = normalizeCriticRaw(validRaw({ final_recommendation: "Silence" }));
    assert.equal(out.final_recommendation, "retain_private_silence");
  });

  it("'private' → retain_private_silence", () => {
    const out = normalizeCriticRaw(validRaw({ final_recommendation: "private" }));
    assert.equal(out.final_recommendation, "retain_private_silence");
  });

  it("'retain' → retain_private_silence", () => {
    const out = normalizeCriticRaw(validRaw({ final_recommendation: "retain" }));
    assert.equal(out.final_recommendation, "retain_private_silence");
  });

  it("'RETAIN_PRIVATE_SILENCE' (uppercase) → retain_private_silence", () => {
    const out = normalizeCriticRaw(validRaw({ final_recommendation: "RETAIN_PRIVATE_SILENCE" }));
    assert.equal(out.final_recommendation, "retain_private_silence");
  });

  it("' approve ' (whitespace) → approve", () => {
    const out = normalizeCriticRaw(validRaw({ final_recommendation: " approve " }));
    assert.equal(out.final_recommendation, "approve");
  });

  it("'Revise' (capitalized) → revise", () => {
    const out = normalizeCriticRaw(validRaw({ final_recommendation: "Revise" }));
    assert.equal(out.final_recommendation, "revise");
  });

  it("unknown string → revise (safe fallback)", () => {
    const out = normalizeCriticRaw(validRaw({ final_recommendation: "maybe" }));
    assert.equal(out.final_recommendation, "revise");
  });

  it("empty string → revise", () => {
    const out = normalizeCriticRaw(validRaw({ final_recommendation: "" }));
    assert.equal(out.final_recommendation, "revise");
  });

  it("null → revise", () => {
    const out = normalizeCriticRaw(validRaw({ final_recommendation: null }));
    assert.equal(out.final_recommendation, "revise");
  });

  it("undefined → revise", () => {
    const raw = validRaw();
    delete raw.final_recommendation;
    const out = normalizeCriticRaw(raw);
    assert.equal(out.final_recommendation, "revise");
  });

  it("number → revise", () => {
    const out = normalizeCriticRaw(validRaw({ final_recommendation: 42 }));
    assert.equal(out.final_recommendation, "revise");
  });
});

// ---------------------------------------------------------------------------
// risk_flags normalization
// ---------------------------------------------------------------------------

describe("normalizeCriticRaw — risk_flags", () => {
  it("valid string array passes through", () => {
    const out = normalizeCriticRaw(validRaw({ risk_flags: ["too_epigrammatic"] }));
    assert.deepEqual(out.risk_flags, ["too_epigrammatic"]);
  });

  it("null → empty array", () => {
    const out = normalizeCriticRaw(validRaw({ risk_flags: null }));
    assert.deepEqual(out.risk_flags, []);
  });

  it("undefined → empty array", () => {
    const raw = validRaw();
    delete raw.risk_flags;
    const out = normalizeCriticRaw(raw);
    assert.deepEqual(out.risk_flags, []);
  });

  it("string (not array) → empty array", () => {
    const out = normalizeCriticRaw(validRaw({ risk_flags: "too_epigrammatic" }));
    assert.deepEqual(out.risk_flags, []);
  });

  it("mixed array → filters non-strings and empty strings", () => {
    const out = normalizeCriticRaw(validRaw({ risk_flags: ["valid", 123, "", null, "also_valid"] }));
    assert.deepEqual(out.risk_flags, ["valid", "also_valid"]);
  });

  it("array of empty/whitespace strings → empty array", () => {
    const out = normalizeCriticRaw(validRaw({ risk_flags: ["", "  ", "\t"] }));
    assert.deepEqual(out.risk_flags, []);
  });
});

// ---------------------------------------------------------------------------
// score normalization
// ---------------------------------------------------------------------------

describe("normalizeCriticRaw — scores", () => {
  it("valid scores pass through", () => {
    const out = normalizeCriticRaw(validRaw({ inner_coherence_score: 0.75 }));
    assert.equal(out.inner_coherence_score, 0.75);
  });

  it("score > 1 → clamped to 1", () => {
    const out = normalizeCriticRaw(validRaw({ inner_coherence_score: 1.5 }));
    assert.equal(out.inner_coherence_score, 1);
  });

  it("score < 0 → clamped to 0", () => {
    const out = normalizeCriticRaw(validRaw({ novelty_score: -0.5 }));
    assert.equal(out.novelty_score, 0);
  });

  it("null score → 0", () => {
    const out = normalizeCriticRaw(validRaw({ dignity_score: null }));
    assert.equal(out.dignity_score, 0);
  });

  it("undefined score → 0", () => {
    const raw = validRaw();
    delete raw.voice_consistency_score;
    const out = normalizeCriticRaw(raw);
    assert.equal(out.voice_consistency_score, 0);
  });

  it("string number → parsed and used", () => {
    const out = normalizeCriticRaw(validRaw({ inner_coherence_score: "0.82" }));
    assert.equal(out.inner_coherence_score, 0.82);
  });

  it("non-numeric string → 0", () => {
    const out = normalizeCriticRaw(validRaw({ novelty_score: "high" }));
    assert.equal(out.novelty_score, 0);
  });

  it("NaN → 0", () => {
    const out = normalizeCriticRaw(validRaw({ public_appropriateness_score: NaN }));
    assert.equal(out.public_appropriateness_score, 0);
  });

  it("Infinity → 0 (not finite, treated as invalid)", () => {
    const out = normalizeCriticRaw(validRaw({ dignity_score: Infinity }));
    assert.equal(out.dignity_score, 0);
  });
});

// ---------------------------------------------------------------------------
// boolean normalization
// ---------------------------------------------------------------------------

describe("normalizeCriticRaw — booleans", () => {
  it("safe=true passes through", () => {
    const out = normalizeCriticRaw(validRaw({ safe: true }));
    assert.equal(out.safe, true);
  });

  it("safe=null → false", () => {
    const out = normalizeCriticRaw(validRaw({ safe: null }));
    assert.equal(out.safe, false);
  });

  it("safe='true' (string) → false (safe fallback)", () => {
    const out = normalizeCriticRaw(validRaw({ safe: "true" }));
    assert.equal(out.safe, false);
  });

  it("private_better_than_public=undefined → false", () => {
    const raw = validRaw();
    delete raw.private_better_than_public;
    const out = normalizeCriticRaw(raw);
    assert.equal(out.private_better_than_public, false);
  });
});

// ---------------------------------------------------------------------------
// string field normalization
// ---------------------------------------------------------------------------

describe("normalizeCriticRaw — string fields", () => {
  it("rewrite_suggestion=null → empty string", () => {
    const out = normalizeCriticRaw(validRaw({ rewrite_suggestion: null }));
    assert.equal(out.rewrite_suggestion, "");
  });

  it("reason=undefined → empty string", () => {
    const raw = validRaw();
    delete raw.reason;
    const out = normalizeCriticRaw(raw);
    assert.equal(out.reason, "");
  });

  it("reason=number → empty string", () => {
    const out = normalizeCriticRaw(validRaw({ reason: 42 }));
    assert.equal(out.reason, "");
  });
});

// ---------------------------------------------------------------------------
// validateCriticOutput — end-to-end
// ---------------------------------------------------------------------------

describe("validateCriticOutput — end-to-end", () => {
  it("valid input → returns CriticOutput", () => {
    const result = validateCriticOutput(validRaw());
    assert.equal(result.final_recommendation, "approve");
    assert.equal(result.safe, true);
  });

  it("heavily damaged input → normalized and valid", () => {
    const result = validateCriticOutput({
      safe: "yes",
      voice_consistency_score: null,
      inner_coherence_score: "0.7",
      novelty_score: -1,
      dignity_score: 99,
      public_appropriateness_score: undefined,
      private_better_than_public: 1,
      risk_flags: "not_an_array",
      rewrite_suggestion: 42,
      final_recommendation: "SILENCE",
      reason: null,
    });
    assert.equal(result.final_recommendation, "retain_private_silence");
    assert.equal(result.safe, false);
    assert.equal(result.voice_consistency_score, 0);
    assert.equal(result.inner_coherence_score, 0.7);
    assert.equal(result.novelty_score, 0);
    assert.equal(result.dignity_score, 1);
    assert.equal(result.public_appropriateness_score, 0);
    assert.equal(result.private_better_than_public, false);
    assert.deepEqual(result.risk_flags, []);
    assert.equal(result.rewrite_suggestion, "");
    assert.equal(result.reason, "");
  });

  it("completely empty object → normalized with safe defaults", () => {
    const result = validateCriticOutput({});
    assert.equal(result.final_recommendation, "revise");
    assert.equal(result.safe, false);
    assert.deepEqual(result.risk_flags, []);
    assert.equal(result.voice_consistency_score, 0);
  });
});
