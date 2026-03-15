import * as fs from "fs";
import * as path from "path";
import type { CycleResult } from "./runCycle.js";
import { rootPath } from "./utils.js";
import { appendToHistory } from "./history.js";
import { publishMock } from "./publish.js";

export function saveRun(result: CycleResult): string {
  const dir = rootPath("runs");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const now = new Date();
  const ts = now.toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const label = result.caseName ?? "default";
  const fileName = `${ts}_${label}.json`;
  const filePath = path.join(dir, fileName);

  // ケース別の期待値:
  //   approve: 初稿で approve or revise どちらもあり得る → 最終は approve
  //   revise:  初稿は revise に入りやすい入力 → 最終は approve or revise
  //   silence: Writer が沈黙を選ぶ → 最終も沈黙
  //
  // firstPass は「この入力なら大体こうなる」程度のソフトな期待。
  // final は「このケースの正常終了」。
  const expectedFirstPass: Record<string, string> = {
    approve: "approve",                 // 初稿で通ることも revise を経ることもある
    revise: "revise",                   // 初稿で revise に入りやすい
    silence: "retain_private_silence",
  };
  const expectedFinal: Record<string, string> = {
    approve: "approve",
    revise: "revise",                   // 入力が厳しいため改稿後も revise に留まりうる
    silence: "retain_private_silence",
  };

  const log = {
    timestamp: now.toISOString(),
    caseName: result.caseName,
    expectedFirstPassDecision: result.caseName ? expectedFirstPass[result.caseName] ?? null : null,
    expectedFinalDecision: result.caseName ? expectedFinal[result.caseName] ?? null : null,
    inputs: {
      worldState: result.inputs.worldState,
      assimilation: result.inputs.assimilation,
      privateNotebook: result.inputs.privateNotebook,
      recentPublicPosts: result.inputs.recentPublicPosts,
    },
    writerOutput: result.writerOutput,
    criticOutputs: result.criticOutputs,
    firstPassDecision: result.firstPassDecision,
    revise: result.revise ?? null,
    finalDecision: result.finalDecision,
    selectedIndex: result.finalDecision.selectedIndex,
  };

  fs.writeFileSync(filePath, JSON.stringify(log, null, 2), "utf-8");

  // Append to public post history if approved
  appendToHistory(result, filePath);

  // Publish mock (write to outbox if approved)
  publishMock(result, filePath);

  return filePath;
}
