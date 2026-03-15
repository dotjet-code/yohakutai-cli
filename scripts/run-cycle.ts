import "dotenv/config";
import chalk from "chalk";
import { runCycle } from "../src/runCycle.js";
import { saveRun } from "../src/saveRun.js";
import type { CriticOutput, WriterCandidate } from "../src/types.js";

function divider(label: string): void {
  console.log(chalk.gray("\n" + "─".repeat(60)));
  console.log(chalk.bold.cyan(` ${label}`));
  console.log(chalk.gray("─".repeat(60)));
}

function scoreBar(score: number): string {
  const filled = Math.round(score * 10);
  const bar = "█".repeat(filled) + "░".repeat(10 - filled);
  const color =
    score >= 0.75 ? chalk.green : score >= 0.5 ? chalk.yellow : chalk.red;
  return color(`${bar} ${score.toFixed(2)}`);
}

function scoreDelta(before: number, after: number): string {
  const diff = after - before;
  if (diff > 0) return chalk.green(` (+${diff.toFixed(2)})`);
  if (diff < 0) return chalk.red(` (${diff.toFixed(2)})`);
  return chalk.gray(` (±0.00)`);
}

function recommendationColor(rec: string): string {
  switch (rec) {
    case "approve":
      return chalk.green.bold(rec);
    case "revise":
      return chalk.yellow.bold(rec);
    case "retain_private_silence":
      return chalk.blue.bold(rec);
    default:
      return rec;
  }
}

function printCandidate(candidate: WriterCandidate, critic: CriticOutput): void {
  console.log(chalk.white(`  "${candidate.text}"`));
  console.log(`  Intent: ${chalk.gray(candidate.intent)}`);
  console.log(`  Motifs: ${chalk.gray(candidate.motifs.join(", "))}`);
  console.log(`  Novelty: ${chalk.gray(candidate.novelty_note)}`);

  console.log(chalk.dim("\n  --- Critic ---"));
  console.log(
    `  Recommendation:  ${recommendationColor(critic.final_recommendation)}`
  );
  console.log(`  Voice consistency: ${scoreBar(critic.voice_consistency_score)}`);
  console.log(`  Inner coherence:   ${scoreBar(critic.inner_coherence_score)}`);
  console.log(`  Novelty:           ${scoreBar(critic.novelty_score)}`);
  console.log(`  Dignity:           ${scoreBar(critic.dignity_score)}`);
  console.log(
    `  Public appropriate:${scoreBar(critic.public_appropriateness_score)}`
  );
  console.log(
    `  Private > Public:  ${critic.private_better_than_public ? chalk.blue("yes") : chalk.gray("no")}`
  );
  if (critic.risk_flags.length > 0) {
    for (const flag of critic.risk_flags) {
      console.log(`  ${chalk.red("⚠ " + flag)}`);
    }
  }
  if (critic.rewrite_suggestion) {
    console.log(
      `  Rewrite suggestion: ${chalk.yellow(critic.rewrite_suggestion)}`
    );
  }
  console.log(`  Reason: ${chalk.gray(critic.reason)}`);
}

async function main(): Promise<void> {
  const caseName = process.argv[2];
  if (caseName) {
    console.log(chalk.bold(`\n余白体 — 公開投稿サイクル [case: ${caseName}]\n`));
  } else {
    console.log(chalk.bold("\n余白体 — 公開投稿サイクル\n"));
  }

  const result = await runCycle(caseName);
  const { writerOutput, criticOutputs, firstPassDecision, revise, finalDecision } = result;

  // Writer results
  divider("Writer Output");
  console.log(`  Theme: ${chalk.white.bold(writerOutput.theme)}`);
  console.log(
    `  Should publish today: ${writerOutput.should_publish_today ? chalk.green("yes") : chalk.blue("no")}`
  );
  console.log(`  Reason: ${chalk.gray(writerOutput.reason)}`);

  // Candidates + Critic results (初稿)
  const sectionLabel = revise ? "初稿" : "";
  for (let i = 0; i < writerOutput.candidates.length; i++) {
    divider(`${sectionLabel} Candidate ${i + 1}`);
    printCandidate(writerOutput.candidates[i], criticOutputs[i]);
  }

  // First-pass decision
  divider(revise ? "初稿 判定" : "Final Decision");
  console.log(
    `  Decision: ${recommendationColor(firstPassDecision.finalDecision)}`
  );
  if (firstPassDecision.selectedIndex !== null) {
    console.log(
      `  Selected: Candidate ${firstPassDecision.selectedIndex + 1}`
    );
  }
  console.log(`  Reason: ${chalk.white(firstPassDecision.reason)}`);

  // Revise loop results
  if (revise) {
    const { originalCritic, revisedCandidate, revisedCritic } = revise;

    divider("改稿（書き直し）");
    printCandidate(revisedCandidate, revisedCritic);

    // Risk flags comparison
    divider("Risk Flags 変化");
    const beforeFlags = new Set(originalCritic.risk_flags.map((f) => f.split(":")[0].trim()));
    const afterFlags = new Set(revisedCritic.risk_flags.map((f) => f.split(":")[0].trim()));

    for (const flag of beforeFlags) {
      if (!afterFlags.has(flag)) {
        console.log(`  ${chalk.green("✓ 解消:")} ${flag}`);
      } else {
        console.log(`  ${chalk.yellow("→ 残存:")} ${flag}`);
      }
    }
    for (const flag of afterFlags) {
      if (!beforeFlags.has(flag)) {
        console.log(`  ${chalk.red("✗ 新規:")} ${flag}`);
      }
    }
    if (beforeFlags.size === 0 && afterFlags.size === 0) {
      console.log(chalk.gray("  リスクフラグなし"));
    }

    // Score comparison
    divider("スコア変化");
    console.log(
      `  Voice consistency: ${scoreBar(revisedCritic.voice_consistency_score)}${scoreDelta(originalCritic.voice_consistency_score, revisedCritic.voice_consistency_score)}`
    );
    console.log(
      `  Inner coherence:   ${scoreBar(revisedCritic.inner_coherence_score)}${scoreDelta(originalCritic.inner_coherence_score, revisedCritic.inner_coherence_score)}`
    );
    console.log(
      `  Novelty:           ${scoreBar(revisedCritic.novelty_score)}${scoreDelta(originalCritic.novelty_score, revisedCritic.novelty_score)}`
    );

    // Final decision after revise
    divider("Final Decision（改稿後）");
    console.log(
      `  Decision: ${recommendationColor(finalDecision.finalDecision)}`
    );
    if (finalDecision.selectedIndex !== null) {
      console.log(
        `  Selected: Candidate ${finalDecision.selectedIndex + 1}`
      );
    }
    console.log(`  Reason: ${chalk.white(finalDecision.reason)}`);
  }

  // Save run log
  const { runPath: logPath } = saveRun(result);
  divider("Run Log");
  console.log(`  Saved: ${chalk.gray(logPath)}`);

  console.log();
}

main().catch((err) => {
  console.error(
    chalk.red(
      `\nエラー: ${err instanceof Error ? err.message : String(err)}`
    )
  );
  process.exit(1);
});
