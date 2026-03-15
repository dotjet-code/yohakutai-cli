import chalk from "chalk";
import * as fs from "fs";
import * as path from "path";
import type { CriticOutput, FinalDecision, ReviseResult, WriterOutput } from "../src/types.js";

// --- Types for run JSON ---

type RunLog = {
  timestamp: string;
  caseName: string;
  // New two-field format
  expectedFirstPassDecision?: string | null;
  expectedFinalDecision?: string | null;
  // Legacy single-field (older runs)
  expectedDecision?: string | null;
  writerOutput: WriterOutput;
  criticOutputs: CriticOutput[];
  firstPassDecision: FinalDecision;
  revise: ReviseResult | null;
  finalDecision: FinalDecision;
  selectedIndex: number | null;
};

type ScoreRow = {
  label: string;
  file: string;
  caseName: string;
  expectedFirstPass: string | null;
  expectedFinal: string | null;
  finalDecision: string;
  selectedIndex: string;
  firstPassDecision: string;
  revised: string;
  voice: number;
  coherence: number;
  novelty: number;
  dignity: number;
  publicApp: number;
  riskFlags: string[];
  warnings: string[];
};

// --- Helpers ---

function loadRun(filePath: string): RunLog {
  const abs = path.resolve(filePath);
  const raw = fs.readFileSync(abs, "utf-8");
  return JSON.parse(raw) as RunLog;
}

function resolveExpected(run: RunLog): { firstPass: string | null; final: string | null } {
  if (run.expectedFirstPassDecision != null || run.expectedFinalDecision != null) {
    return {
      firstPass: run.expectedFirstPassDecision ?? null,
      final: run.expectedFinalDecision ?? null,
    };
  }
  // Legacy: single expectedDecision maps to final only
  return {
    firstPass: null,
    final: run.expectedDecision ?? null,
  };
}

function bestCriticScores(run: RunLog): CriticOutput {
  if (run.revise) return run.revise.revisedCritic;
  const idx = run.selectedIndex ?? 0;
  return run.criticOutputs[idx] ?? run.criticOutputs[0];
}

function detectWarnings(run: RunLog): string[] {
  const warnings: string[] = [];
  const { firstPass: expFP, final: expFinal } = resolveExpected(run);
  const actualFP = run.firstPassDecision.finalDecision;
  const actualFinal = run.finalDecision.finalDecision;

  if (expFP && expFP !== actualFP) {
    warnings.push(`firstPass: expected=${expFP} got=${actualFP}`);
  }
  if (expFinal && expFinal !== actualFinal) {
    warnings.push(`final: expected=${expFinal} got=${actualFinal}`);
  }

  // Writer said don't publish but decision is approve
  if (!run.writerOutput.should_publish_today && actualFinal === "approve") {
    warnings.push("Writer said no-publish but final=approve");
  }

  // risk_flags remain after revise
  if (run.revise && run.revise.revisedCritic.risk_flags.length > 0) {
    warnings.push(
      `risk_flags remain after revise: ${run.revise.revisedCritic.risk_flags.join(", ")}`
    );
  }

  return warnings;
}

function buildRow(filePath: string, run: RunLog): ScoreRow {
  const critic = bestCriticScores(run);
  const { firstPass, final } = resolveExpected(run);
  return {
    label: path.basename(filePath),
    file: filePath,
    caseName: run.caseName,
    expectedFirstPass: firstPass,
    expectedFinal: final,
    finalDecision: run.finalDecision.finalDecision,
    selectedIndex: run.selectedIndex !== null ? String(run.selectedIndex) : "-",
    firstPassDecision: run.firstPassDecision.finalDecision,
    revised: run.revise ? "yes" : "no",
    voice: critic.voice_consistency_score,
    coherence: critic.inner_coherence_score,
    novelty: critic.novelty_score,
    dignity: critic.dignity_score,
    publicApp: critic.public_appropriateness_score,
    riskFlags: critic.risk_flags.map((f) => f.split(":")[0].trim()),
    warnings: detectWarnings(run),
  };
}

// --- Table rendering ---

function pad(s: string, w: number): string {
  const plain = s.replace(/\u001b\[[0-9;]*m/g, "");
  const diff = w - plain.length;
  return diff > 0 ? s + " ".repeat(diff) : s;
}

function colorDecision(d: string): string {
  if (d === "approve") return chalk.green(d);
  if (d === "revise") return chalk.yellow(d);
  if (d === "retain_private_silence") return chalk.blue("silence");
  return d;
}

function matchMark(expected: string | null, actual: string): string {
  if (!expected) return chalk.gray("-");
  const match = expected === actual;
  return colorDecision(expected) + (match ? chalk.green(" ✓") : chalk.red(" ✗"));
}

function colorScore(v: number): string {
  const s = v.toFixed(2);
  if (v >= 0.85) return chalk.green(s);
  if (v >= 0.75) return chalk.white(s);
  if (v >= 0.60) return chalk.yellow(s);
  return chalk.red(s);
}

function printTable(rows: ScoreRow[]): void {
  const COL = 24;
  const SCOL = 8;

  // Header
  const header = [
    pad("", COL),
    ...rows.map((r) => pad(chalk.bold(r.caseName), COL)),
  ].join(" | ");

  const sep = "─".repeat(header.replace(/\u001b\[[0-9;]*m/g, "").length);

  console.log(chalk.gray(sep));
  console.log(header);
  console.log(chalk.gray(sep));

  // Metadata rows
  const metaRows: [string, (r: ScoreRow) => string][] = [
    ["file", (r) => chalk.dim(r.label.slice(0, 22))],
    ["exp. firstPass", (r) => matchMark(r.expectedFirstPass, r.firstPassDecision)],
    ["firstPassDecision", (r) => colorDecision(r.firstPassDecision)],
    ["revise loop", (r) => r.revised === "yes" ? chalk.yellow("yes") : chalk.gray("no")],
    ["exp. final", (r) => matchMark(r.expectedFinal, r.finalDecision)],
    ["finalDecision", (r) => colorDecision(r.finalDecision)],
    ["selectedIndex", (r) => r.selectedIndex],
  ];

  for (const [label, fn] of metaRows) {
    const cells = [pad(chalk.cyan(label), COL), ...rows.map((r) => pad(fn(r), COL))];
    console.log(cells.join(" | "));
  }

  console.log(chalk.gray(sep));

  // Score rows
  const scoreRows: [string, (r: ScoreRow) => number][] = [
    ["voice_consistency", (r) => r.voice],
    ["inner_coherence", (r) => r.coherence],
    ["novelty", (r) => r.novelty],
    ["dignity", (r) => r.dignity],
    ["public_appropriateness", (r) => r.publicApp],
  ];

  for (const [label, fn] of scoreRows) {
    const cells = [
      pad(chalk.cyan(label), COL),
      ...rows.map((r) => pad(colorScore(fn(r)), SCOL)),
    ];
    console.log(cells.join(" | "));
  }

  console.log(chalk.gray(sep));

  // Risk flags
  const allFlags = new Set(rows.flatMap((r) => r.riskFlags));
  if (allFlags.size > 0) {
    console.log(pad(chalk.cyan("risk_flags"), COL) + " | " +
      rows.map((r) => {
        if (r.riskFlags.length === 0) return pad(chalk.green("(none)"), COL);
        return pad(r.riskFlags.map((f) => chalk.red(f)).join(", "), COL);
      }).join(" | ")
    );
  } else {
    console.log(pad(chalk.cyan("risk_flags"), COL) + " | " +
      rows.map(() => pad(chalk.green("(none)"), COL)).join(" | ")
    );
  }

  console.log(chalk.gray(sep));

  // Warnings
  const hasWarnings = rows.some((r) => r.warnings.length > 0);
  if (hasWarnings) {
    console.log(chalk.bold.red("\n⚠ Warnings:"));
    for (const r of rows) {
      for (const w of r.warnings) {
        console.log(chalk.red(`  [${r.caseName}] ${w}`));
      }
    }
  } else {
    console.log(chalk.green("\n✓ No design-intent warnings detected."));
  }
}

// --- Diff mode (2 runs of the same case) ---

function printDiff(a: ScoreRow, b: ScoreRow): void {
  console.log(chalk.bold(`\n  Score deltas (${a.label} → ${b.label}):`));

  const pairs: [string, number, number][] = [
    ["voice_consistency", a.voice, b.voice],
    ["inner_coherence", a.coherence, b.coherence],
    ["novelty", a.novelty, b.novelty],
    ["dignity", a.dignity, b.dignity],
    ["public_appropriateness", a.publicApp, b.publicApp],
  ];

  for (const [label, va, vb] of pairs) {
    const diff = vb - va;
    const arrow =
      diff > 0 ? chalk.green(`+${diff.toFixed(2)}`) :
      diff < 0 ? chalk.red(diff.toFixed(2)) :
      chalk.gray("±0.00");
    console.log(`    ${chalk.cyan(label.padEnd(24))} ${colorScore(va)} → ${colorScore(vb)}  ${arrow}`);
  }

  // Risk flag diff
  const removedFlags = a.riskFlags.filter((f) => !b.riskFlags.includes(f));
  const addedFlags = b.riskFlags.filter((f) => !a.riskFlags.includes(f));
  if (removedFlags.length > 0 || addedFlags.length > 0) {
    console.log(chalk.bold("\n  Risk flag changes:"));
    for (const f of removedFlags) console.log(chalk.green(`    ✓ resolved: ${f}`));
    for (const f of addedFlags) console.log(chalk.red(`    ✗ new: ${f}`));
  }
}

// --- Main ---

function main(): void {
  const args = process.argv.slice(2);

  if (args.length < 2) {
    console.log(chalk.bold("compare-runs") + " — 余白体 run ログ比較ツール\n");
    console.log("Usage:");
    console.log("  npm run compare -- <run1.json> <run2.json> [run3.json ...]");
    console.log("  tsx scripts/compare-runs.ts runs/approve.json runs/revise.json runs/silence.json\n");
    console.log("Examples:");
    console.log("  # 全3ケースの横断比較");
    console.log("  npm run compare -- runs/*_approve.json runs/*_revise.json runs/*_silence.json\n");
    console.log("  # 同一caseの前後比較 (prompt変更の影響を見る)");
    console.log("  npm run compare -- runs/old_approve.json runs/new_approve.json");
    process.exit(0);
  }

  const runs = args.map((f) => ({ path: f, data: loadRun(f) }));
  const rows = runs.map((r) => buildRow(r.path, r.data));

  console.log(chalk.bold("\n余白体 — Run Comparison\n"));
  printTable(rows);

  // If exactly 2 runs of the same case, show diff
  if (rows.length === 2 && rows[0].caseName === rows[1].caseName) {
    printDiff(rows[0], rows[1]);
  }

  console.log();
}

main();
