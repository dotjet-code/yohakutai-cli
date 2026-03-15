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

export function loadInputsFromDir(dir: string): CycleInputs {
  return {
    worldState: loadJson(`${dir}/world_state.json`, WorldStateSchema),
    assimilation: loadJson(`${dir}/assimilation.json`, AssimilationSchema),
    privateNotebook: loadJson(`${dir}/private_notebook.json`, PrivateNotebookSchema),
    recentPublicPosts: loadJson(`${dir}/recent_public_posts.json`, RecentPublicPostsSchema),
  };
}

export function loadInputs(caseName?: string): CycleInputs {
  if (caseName) {
    const dir = rootPath("data", "cases", caseName);
    return {
      worldState: loadJson(`${dir}/world_state.json`, WorldStateSchema),
      assimilation: loadJson(`${dir}/assimilation.json`, AssimilationSchema),
      privateNotebook: loadJson(`${dir}/private_notebook.json`, PrivateNotebookSchema),
      recentPublicPosts: loadJson(`${dir}/recent_public_posts.json`, RecentPublicPostsSchema),
    };
  }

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
