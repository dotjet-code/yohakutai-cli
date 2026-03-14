import * as fs from "fs";
import type { ZodSchema } from "zod";
import {
  WorldStateSchema,
  AssimilationSchema,
  PrivateNotebookSchema,
  RecentPublicPostsSchema,
} from "./types.js";
import type { CycleInputs } from "./types.js";
import { rootPath } from "./utils.js";

function loadJson<T>(filePath: string, schema: ZodSchema<T>): T {
  let raw: string;
  try {
    raw = fs.readFileSync(filePath, "utf-8");
  } catch {
    throw new Error(`入力ファイルが見つかりません: ${filePath}`);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `JSON パースエラー: ${filePath} — ${err instanceof Error ? err.message : String(err)}`
    );
  }

  const result = schema.safeParse(parsed);
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `  ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`入力バリデーションエラー: ${filePath}\n${issues}`);
  }

  return result.data;
}

export function loadInputs(): CycleInputs {
  return {
    worldState: loadJson(
      rootPath("data", "sample_world_state.json"),
      WorldStateSchema
    ),
    assimilation: loadJson(
      rootPath("data", "sample_assimilation.json"),
      AssimilationSchema
    ),
    privateNotebook: loadJson(
      rootPath("data", "sample_private_notebook.json"),
      PrivateNotebookSchema
    ),
    recentPublicPosts: loadJson(
      rootPath("data", "recent_public_posts.json"),
      RecentPublicPostsSchema
    ),
  };
}
