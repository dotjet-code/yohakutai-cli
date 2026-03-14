import "dotenv/config";
import chalk from "chalk";
import { runCycle } from "../src/runCycle.js";

function divider(label: string): void {
  console.log(
    chalk.gray("\n" + "─".repeat(60))
  );
  console.log(chalk.bold.cyan(` ${label}`));
  console.log(chalk.gray("─".repeat(60)));
}

function scoreBar(score: number): string {
  const filled = Math.round(score * 10);
  const bar = "█".repeat(filled) + "░".repeat(10 - filled);
  const color = score >= 0.75 ? chalk.green : score >= 0.5 ? chalk.yellow : chalk.red;
  return color(`${bar} ${score.toFixed(2)}`);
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

async function main(): Promise<void> {
  console.log(chalk.bold("\n余白体 — 公開投稿サイクル\n"));

  const { writerOutput, criticOutputs, finalDecision } = await runCycle();

  // Writer results
  divider("Writer Output");
  console.log(`  Theme: ${chalk.white.bold(writerOutput.theme)}`);
  console.log(
    `  Should publish today: ${writerOutput.should_publish_today ? chalk.green("yes") : chalk.blue("no")}`
  );
  console.log(`  Reason: ${chalk.gray(writerOutput.reason)}`);

  // Candidates + Critic results
  for (let i = 0; i < writerOutput.candidates.length; i++) {
    const candidate = writerOutput.candidates[i];
    const critic = criticOutputs[i];

    divider(`Candidate ${i + 1}`);
    console.log(chalk.white(`  "${candidate.text}"`));
    console.log(`  Intent: ${chalk.gray(candidate.intent)}`);
    console.log(`  Motifs: ${chalk.gray(candidate.motifs.join(", "))}`);
    console.log(`  Novelty: ${chalk.gray(candidate.novelty_note)}`);

    console.log(chalk.dim("\n  --- Critic ---"));
    console.log(`  Recommendation:  ${recommendationColor(critic.final_recommendation)}`);
    console.log(`  Voice consistency: ${scoreBar(critic.voice_consistency_score)}`);
    console.log(`  Inner coherence:   ${scoreBar(critic.inner_coherence_score)}`);
    console.log(`  Novelty:           ${scoreBar(critic.novelty_score)}`);
    console.log(`  Dignity:           ${scoreBar(critic.dignity_score)}`);
    console.log(`  Public appropriate:${scoreBar(critic.public_appropriateness_score)}`);
    console.log(
      `  Private > Public:  ${critic.private_better_than_public ? chalk.blue("yes") : chalk.gray("no")}`
    );
    if (critic.risk_flags.length > 0) {
      console.log(`  Risk flags: ${chalk.red(critic.risk_flags.join(", "))}`);
    }
    if (critic.rewrite_suggestion) {
      console.log(
        `  Rewrite suggestion: ${chalk.yellow(critic.rewrite_suggestion)}`
      );
    }
    console.log(`  Reason: ${chalk.gray(critic.reason)}`);
  }

  // Final decision
  divider("Final Decision");
  console.log(
    `  Decision: ${recommendationColor(finalDecision.finalDecision)}`
  );
  if (finalDecision.selectedIndex !== null) {
    console.log(
      `  Selected: Candidate ${finalDecision.selectedIndex + 1}`
    );
  }
  console.log(`  Reason: ${chalk.white(finalDecision.reason)}`);
  console.log();
}

main().catch((err) => {
  console.error(chalk.red(`\nエラー: ${err instanceof Error ? err.message : String(err)}`));
  process.exit(1);
});
