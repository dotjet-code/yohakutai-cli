import { loadPersona } from "./loadPersona.js";
import { loadInputs } from "./loadInputs.js";
import { runWriter } from "./writer.js";
import { runCritic } from "./critic.js";
import { runRevise } from "./reviser.js";
import { decideFinalAction } from "./scoring.js";
import { resetMockState } from "./llm.js";
import type {
  CycleInputs,
  WriterOutput,
  CriticOutput,
  FinalDecision,
  ReviseResult,
} from "./types.js";

export type CycleResult = {
  caseName: string | null;
  inputs: CycleInputs;
  writerOutput: WriterOutput;
  criticOutputs: CriticOutput[];
  firstPassDecision: FinalDecision;
  revise?: ReviseResult;
  finalDecision: FinalDecision;
};

export async function runCycle(caseName?: string, externalInputs?: CycleInputs): Promise<CycleResult> {
  resetMockState(caseName);

  // 1. Load persona
  const persona = loadPersona();

  // 2. Load inputs
  const inputs = externalInputs ?? loadInputs(caseName);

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

  // 5. First-pass decision
  const firstPassDecision = decideFinalAction({ writerOutput, criticOutputs });

  // 6. Single revise loop (only if first pass = revise)
  if (
    firstPassDecision.finalDecision === "revise" &&
    firstPassDecision.selectedIndex !== null
  ) {
    const idx = firstPassDecision.selectedIndex;
    const originalCandidate = writerOutput.candidates[idx];
    const originalCritic = criticOutputs[idx];

    // Revise
    const revisedCandidate = await runRevise(
      persona,
      originalCandidate,
      originalCritic
    );

    // Re-evaluate
    const revisedCritic = await runCritic(
      persona,
      revisedCandidate,
      inputs.recentPublicPosts
    );

    const reviseResult: ReviseResult = {
      originalCandidate,
      originalCritic,
      revisedCandidate,
      revisedCritic,
    };

    // Build a synthetic state for final scoring:
    // Replace the selected candidate's critic with the revised one
    const revisedCriticOutputs = [...criticOutputs];
    revisedCriticOutputs[idx] = revisedCritic;

    const revisedWriterOutput: WriterOutput = {
      ...writerOutput,
      candidates: writerOutput.candidates.map((c, i) =>
        i === idx ? revisedCandidate : c
      ),
    };

    const finalDecision = decideFinalAction({
      writerOutput: revisedWriterOutput,
      criticOutputs: revisedCriticOutputs,
    });

    return {
      caseName: caseName ?? null,
      inputs,
      writerOutput,
      criticOutputs,
      firstPassDecision,
      revise: reviseResult,
      finalDecision,
    };
  }

  // No revise needed
  return {
    caseName: caseName ?? null,
    inputs,
    writerOutput,
    criticOutputs,
    firstPassDecision,
    finalDecision: firstPassDecision,
  };
}
