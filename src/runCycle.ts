import { loadPersona } from "./loadPersona.js";
import { loadInputs } from "./loadInputs.js";
import { runWriter } from "./writer.js";
import { runCritic } from "./critic.js";
import { decideFinalAction } from "./scoring.js";
import { resetMockState } from "./llm.js";
import type { WriterOutput, CriticOutput, FinalDecision } from "./types.js";

export type CycleResult = {
  writerOutput: WriterOutput;
  criticOutputs: CriticOutput[];
  finalDecision: FinalDecision;
};

export async function runCycle(): Promise<CycleResult> {
  resetMockState();

  // 1. Load persona
  const persona = loadPersona();

  // 2. Load inputs
  const inputs = loadInputs();

  // 3. Run Writer
  const writerOutput = await runWriter(persona, inputs);

  // 4. Run Critic for each candidate
  const criticOutputs: CriticOutput[] = [];
  for (const candidate of writerOutput.candidates) {
    const criticOutput = await runCritic(
      persona,
      candidate,
      inputs.recentPublicPosts
    );
    criticOutputs.push(criticOutput);
  }

  // 5. Final decision
  const finalDecision = decideFinalAction({ writerOutput, criticOutputs });

  return { writerOutput, criticOutputs, finalDecision };
}
