import * as fs from "fs";
import * as path from "path";
import { parse as parseYaml } from "yaml";
import type { PersonaConfig } from "./types.js";
import { rootPath } from "./utils.js";

const PERSONA_DIR = rootPath("persona");

const PERSONA_FILES = [
  "persona_core.yaml",
  "social_voice.yaml",
  "constitution_layer.yaml",
  "agency_envelope.yaml",
  "habit_layer.yaml",
];

export function loadPersona(): PersonaConfig {
  const config: PersonaConfig = {};

  for (const file of PERSONA_FILES) {
    const filePath = path.join(PERSONA_DIR, file);
    let raw: string;
    try {
      raw = fs.readFileSync(filePath, "utf-8");
    } catch {
      throw new Error(`Persona ファイルが見つかりません: ${filePath}`);
    }

    let parsed: unknown;
    try {
      parsed = parseYaml(raw);
    } catch (err) {
      throw new Error(
        `YAML パースエラー: ${filePath} — ${err instanceof Error ? err.message : String(err)}`
      );
    }

    if (parsed && typeof parsed === "object") {
      Object.assign(config, parsed);
    } else {
      throw new Error(`YAML の内容がオブジェクトではありません: ${filePath}`);
    }
  }

  return config;
}
