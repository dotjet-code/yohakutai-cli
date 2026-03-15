import chalk from "chalk";
import { listReview } from "../src/review.js";

const entries = listReview();

if (entries.length === 0) {
  console.log(chalk.gray("\n  Review queue は空です。\n"));
  process.exit(0);
}

console.log(chalk.bold(`\n余白体 — Review Queue (${entries.length} pending)\n`));

for (const [i, entry] of entries.entries()) {
  const date = entry.timestamp.slice(0, 10);
  const time = entry.timestamp.slice(11, 16);

  console.log(chalk.yellow(`  #${i + 1}`) + chalk.gray(` [${date} ${time}]`));
  console.log(`  ${chalk.white(`"${entry.text.slice(0, 120)}${entry.text.length > 120 ? "…" : ""}"`)}`);
  console.log(`  ${chalk.gray(`firstPass=${entry.firstPassDecision} → final=${entry.finalDecision} | idx=${entry.selectedIndex}`)}`);
  if (entry.speakability_score !== null) {
    console.log(`  ${chalk.gray(`speakability=${entry.speakability_score.toFixed(2)} | publish=${entry.should_publish_today}`)}`);
  }
  console.log(`  ${chalk.yellow("reasons:")}`);
  for (const reason of entry.review_reasons) {
    console.log(`    → ${chalk.gray(reason)}`);
  }
  console.log();
}
