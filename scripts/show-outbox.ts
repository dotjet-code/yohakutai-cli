import chalk from "chalk";
import { listOutbox } from "../src/publisher.js";

const posts = listOutbox();

if (posts.length === 0) {
  console.log(chalk.gray("\n  Outbox は空です。\n"));
  process.exit(0);
}

console.log(chalk.bold(`\n余白体 — Outbox (${posts.length} posts)\n`));

for (const [i, post] of posts.entries()) {
  const date = post.timestamp.slice(0, 10);
  const time = post.timestamp.slice(11, 16);
  const flags = post.risk_flags.length > 0
    ? post.risk_flags.map((f) => f.split(":")[0].trim()).join(", ")
    : chalk.green("clean");
  const pubLabel = post.published ? chalk.green("published") : chalk.gray("queued");
  const tierColor = post.tier === "green" ? chalk.green(post.tier) : chalk.yellow(post.tier);

  console.log(chalk.cyan(`  #${i + 1}`) + chalk.gray(` [${date} ${time}] ${tierColor} ${pubLabel}`));
  console.log(`  ${chalk.white(`"${post.text.slice(0, 120)}${post.text.length > 120 ? "…" : ""}"`)}`);
  console.log(`  ${chalk.gray(`flags: ${flags} | idx: ${post.selectedIndex} | refs: ${post.history_ref_count}`)}`);
  console.log();
}
