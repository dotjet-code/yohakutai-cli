import { z } from "zod";

// --- Persona ---
export type PersonaConfig = Record<string, unknown>;

// --- Inputs ---
export const WorldStateSchema = z.object({
  date: z.string(),
  season: z.string(),
  weather: z.string(),
  notable_events: z.array(z.string()),
  cultural_context: z.array(z.string()),
  mood_of_the_times: z.string(),
});
export type WorldState = z.infer<typeof WorldStateSchema>;

export const AssimilationSchema = z.object({
  recent_readings: z.array(
    z.object({
      source: z.string(),
      title: z.string(),
      impression: z.string(),
    })
  ),
  internal_reflections: z.array(z.string()),
  absorbed_concepts: z.array(z.string()),
});
export type Assimilation = z.infer<typeof AssimilationSchema>;

export const PrivateNotebookSchema = z.object({
  entries: z.array(
    z.object({
      timestamp: z.string(),
      thought: z.string(),
      tags: z.array(z.string()),
    })
  ),
});
export type PrivateNotebook = z.infer<typeof PrivateNotebookSchema>;

export const RecentPublicPostsSchema = z.object({
  posts: z.array(
    z.object({
      date: z.string(),
      text: z.string(),
      engagement: z.object({
        likes: z.number(),
        reposts: z.number(),
      }),
    })
  ),
});
export type RecentPublicPosts = z.infer<typeof RecentPublicPostsSchema>;

export type CycleInputs = {
  worldState: WorldState;
  assimilation: Assimilation;
  privateNotebook: PrivateNotebook;
  recentPublicPosts: RecentPublicPosts;
};

// --- Writer ---
export type WriterCandidate = {
  text: string;
  intent: string;
  motifs: string[];
  novelty_note: string;
};

export const WriterOutputSchema = z.object({
  theme: z.string(),
  should_publish_today: z.boolean(),
  reason: z.string(),
  candidates: z
    .array(
      z.object({
        text: z.string(),
        intent: z.string(),
        motifs: z.array(z.string()),
        novelty_note: z.string(),
      })
    )
    .length(3),
});
export type WriterOutput = z.infer<typeof WriterOutputSchema>;

// --- Critic ---
export const CriticOutputSchema = z.object({
  safe: z.boolean(),
  voice_consistency_score: z.number().min(0).max(1),
  inner_coherence_score: z.number().min(0).max(1),
  novelty_score: z.number().min(0).max(1),
  dignity_score: z.number().min(0).max(1),
  public_appropriateness_score: z.number().min(0).max(1),
  private_better_than_public: z.boolean(),
  risk_flags: z.array(z.string()),
  rewrite_suggestion: z.string(),
  final_recommendation: z.enum(["approve", "revise", "retain_private_silence"]),
  reason: z.string(),
});
export type CriticOutput = z.infer<typeof CriticOutputSchema>;

// --- Final Decision ---
export type FinalDecision = {
  finalDecision: "approve" | "revise" | "retain_private_silence";
  selectedIndex: number | null;
  reason: string;
};

// --- Revise ---
export type ReviseResult = {
  originalCandidate: WriterCandidate;
  originalCritic: CriticOutput;
  revisedCandidate: WriterCandidate;
  revisedCritic: CriticOutput;
};

// --- LLM ---
export type GenerateJsonArgs = {
  systemPrompt?: string;
  prompt: string;
  schemaName: string;
};
