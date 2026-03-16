import type {
  PersonaConfig,
  WriterCandidate,
  RecentPublicPosts,
  CriticOutput,
} from "./types.js";
import { CriticOutputSchema } from "./types.js";
import { generateJson } from "./llm.js";
import { readTextFile, fillTemplate, rootPath } from "./utils.js";

// ---------------------------------------------------------------------------
// Normalize raw LLM output into a shape that passes CriticOutputSchema
// ---------------------------------------------------------------------------

export function normalizeCriticRaw(raw: Record<string, unknown>): Record<string, unknown> {
  const out = { ...raw };

  // --- final_recommendation ---
  const rec = String(out.final_recommendation ?? "").toLowerCase().trim();
  if (rec === "approve" || rec === "revise" || rec === "retain_private_silence") {
    out.final_recommendation = rec;
  } else if (rec.includes("silence") || rec.includes("private") || rec.includes("retain")) {
    out.final_recommendation = "retain_private_silence";
  } else {
    out.final_recommendation = "revise";
  }

  // --- risk_flags: ensure string[] ---
  if (!Array.isArray(out.risk_flags)) {
    out.risk_flags = [];
  } else {
    out.risk_flags = (out.risk_flags as unknown[]).filter(
      (f) => typeof f === "string" && f.trim().length > 0
    );
  }

  // --- boolean fields ---
  if (typeof out.safe !== "boolean") out.safe = false;
  if (typeof out.private_better_than_public !== "boolean") out.private_better_than_public = false;

  // --- score fields: clamp to [0, 1], default to 0 ---
  const scoreKeys = [
    "voice_consistency_score",
    "inner_coherence_score",
    "novelty_score",
    "dignity_score",
    "public_appropriateness_score",
  ];
  for (const key of scoreKeys) {
    const v = Number(out[key]);
    if (Number.isFinite(v)) {
      out[key] = Math.max(0, Math.min(1, v));
    } else {
      out[key] = 0;
    }
  }

  // --- string fields ---
  if (typeof out.rewrite_suggestion !== "string") out.rewrite_suggestion = "";
  if (typeof out.reason !== "string") out.reason = "";

  return out;
}

// ---------------------------------------------------------------------------
// Validate normalized output against Zod schema
// ---------------------------------------------------------------------------

export function validateCriticOutput(raw: Record<string, unknown>): CriticOutput {
  const normalized = normalizeCriticRaw(raw);
  const result = CriticOutputSchema.safeParse(normalized);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Critic 出力のバリデーションエラー:\n${issues}`);
  }
  return result.data;
}

// ---------------------------------------------------------------------------
// Run critic via LLM
// ---------------------------------------------------------------------------

export async function runCritic(
  persona: PersonaConfig,
  candidate: WriterCandidate,
  recentPublicPosts: RecentPublicPosts
): Promise<CriticOutput> {
  const template = readTextFile(rootPath("prompts", "critic_prompt.txt"));

  const prompt = fillTemplate(template, {
    persona: JSON.stringify(persona, null, 2),
    candidate: JSON.stringify(candidate, null, 2),
    recent_public_posts: JSON.stringify(recentPublicPosts, null, 2),
  });

  const raw = await generateJson<Record<string, unknown>>({
    systemPrompt:
      "あなたは「余白体」の内部批評家です。指示に従いJSON形式で評価を出力してください。",
    prompt,
    schemaName: "CriticOutput",
  });

  return validateCriticOutput(raw);
}
