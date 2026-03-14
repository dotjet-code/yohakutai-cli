import type {
  PersonaConfig,
  WriterCandidate,
  RecentPublicPosts,
  CriticOutput,
} from "./types.js";
import { CriticOutputSchema } from "./types.js";
import { generateJson } from "./llm.js";
import { readTextFile, fillTemplate, rootPath } from "./utils.js";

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

  const raw = await generateJson<CriticOutput>({
    systemPrompt:
      "あなたは「余白体」の内部批評家です。指示に従いJSON形式で評価を出力してください。",
    prompt,
    schemaName: "CriticOutput",
  });

  const result = CriticOutputSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Critic 出力のバリデーションエラー:\n${issues}`);
  }

  return result.data;
}
