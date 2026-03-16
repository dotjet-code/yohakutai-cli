import * as fs from "fs";
import * as path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(__dirname, "..");

let _rootOverride: string | null = null;

export function rootPath(...segments: string[]): string {
  return path.join(_rootOverride ?? DEFAULT_ROOT, ...segments);
}

/** Override root for testing. Returns a restore function. */
export function setRootForTest(tmpRoot: string): () => void {
  _rootOverride = tmpRoot;
  return () => { _rootOverride = null; };
}

export function readTextFile(filePath: string): string {
  try {
    return fs.readFileSync(filePath, "utf-8");
  } catch (err) {
    throw new Error(
      `ファイル読み込み失敗: ${filePath} — ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

export function fillTemplate(
  template: string,
  vars: Record<string, string>
): string {
  let result = template;
  for (const [key, value] of Object.entries(vars)) {
    result = result.replaceAll(`{{${key}}}`, value);
  }
  return result;
}
