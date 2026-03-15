import chalk from "chalk";
import { loadHistory } from "../src/history.js";

const history = loadHistory();

if (history.length === 0) {
  console.log(chalk.gray("\n  公開履歴はまだありません。\n"));
  process.exit(0);
}

console.log(chalk.bold(`\n余白体 — 公開履歴 (${history.length} 件)\n`));

for (const [i, entry] of history.entries()) {
  const date = entry.timestamp.slice(0, 10);
  const source = entry.source_case ?? "raw";
  console.log(chalk.cyan(`  #${i + 1}`) + chalk.gray(` [${date}] [${source}]`));
  console.log(`  ${chalk.white(`"${entry.text.slice(0, 120)}${entry.text.length > 120 ? "…" : ""}"`)}`);
  console.log();
}
