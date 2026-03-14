import * as fs from "fs";
import * as path from "path";
import type { CycleResult } from "./runCycle.js";
import { rootPath } from "./utils.js";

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

  const log = {
    timestamp: now.toISOString(),
    caseName: result.caseName,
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
  return filePath;
}
