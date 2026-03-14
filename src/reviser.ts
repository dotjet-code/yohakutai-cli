import type {
  PersonaConfig,
  WriterCandidate,
  CriticOutput,
} from "./types.js";
import { generateJson } from "./llm.js";
import { readTextFile, fillTemplate, rootPath } from "./utils.js";

export async function runRevise(
  persona: PersonaConfig,
  original: WriterCandidate,
  criticOutput: CriticOutput
): Promise<WriterCandidate> {
  const template = readTextFile(rootPath("prompts", "revise_prompt.txt"));

  const prompt = fillTemplate(template, {
    persona: JSON.stringify(persona, null, 2),
    original_candidate: JSON.stringify(original, null, 2),
    risk_flags: criticOutput.risk_flags.length > 0
      ? criticOutput.risk_flags.map((f) => `- ${f}`).join("\n")
      : "なし",
    rewrite_suggestion: criticOutput.rewrite_suggestion || "特になし",
    critic_reason: criticOutput.reason,
  });

  const revised = await generateJson<WriterCandidate>({
    systemPrompt:
      "あなたは「余白体」です。批評を受けて投稿候補を1回だけ書き直してください。JSON形式で出力してください。",
    prompt,
    schemaName: "WriterCandidate",
  });

  return revised;
}
