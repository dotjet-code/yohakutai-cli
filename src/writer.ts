import type {
  PersonaConfig,
  CycleInputs,
  WriterOutput,
} from "./types.js";
import { WriterOutputSchema } from "./types.js";
import { generateJson } from "./llm.js";
import { readTextFile, fillTemplate, rootPath } from "./utils.js";

export async function runWriter(
  persona: PersonaConfig,
  inputs: CycleInputs
): Promise<WriterOutput> {
  const template = readTextFile(rootPath("prompts", "writer_prompt.txt"));

  const prompt = fillTemplate(template, {
    persona: JSON.stringify(persona, null, 2),
    world_state: JSON.stringify(inputs.worldState, null, 2),
    assimilation: JSON.stringify(inputs.assimilation, null, 2),
    private_notebook: JSON.stringify(inputs.privateNotebook, null, 2),
    recent_public_posts: JSON.stringify(inputs.recentPublicPosts, null, 2),
  });

  const raw = await generateJson<WriterOutput>({
    systemPrompt: "あなたは「余白体」です。指示に従いJSON形式で出力してください。",
    prompt,
    schemaName: "WriterOutput",
  });

  const result = WriterOutputSchema.safeParse(raw);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Writer 出力のバリデーションエラー:\n${issues}`);
  }

  return result.data;
}
