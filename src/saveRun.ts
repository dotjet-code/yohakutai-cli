import * as fs from "fs";
import * as path from "path";
import type { CycleResult } from "./runCycle.js";
import { rootPath } from "./utils.js";
import { decideRoute, type PrepHints, type RouteResult } from "./router.js";
import { executePublish, loadPublishConfig, type PublishResult } from "./publisher.js";

export type SaveRunResult = {
  runPath: string;
  routeResult: RouteResult;
  publishResult: PublishResult;
};

export function saveRun(
  result: CycleResult,
  prepHints?: PrepHints | null,
): SaveRunResult {
  const dir = rootPath("runs");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const now = new Date();
  const ts = now.toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const label = result.caseName ?? "default";
  const fileName = `${ts}_${label}.json`;
  const filePath = path.join(dir, fileName);

  const expectedFirstPass: Record<string, string> = {
    approve: "approve",
    revise: "revise",
    silence: "retain_private_silence",
  };
  const expectedFinal: Record<string, string> = {
    approve: "approve",
    revise: "revise",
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

  // Route and publish
  const routeResult = decideRoute(result, prepHints);
  const config = loadPublishConfig();
  const publishResult = executePublish(result, routeResult, filePath, config, prepHints);

  return { runPath: filePath, routeResult, publishResult };
}
