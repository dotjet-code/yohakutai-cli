import type { CycleResult } from "./runCycle.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Route = "outbox" | "review" | "skip";

export type PrepHints = {
  speakability_score: number;
  should_publish_today: boolean;
};

export type RouteResult = {
  route: Route;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// Routing logic
// ---------------------------------------------------------------------------

export function decideRoute(
  result: CycleResult,
  prepHints?: PrepHints | null,
): RouteResult {
  // Not approved → skip publishing entirely
  if (result.finalDecision.finalDecision !== "approve") {
    return { route: "skip", reasons: [`final=${result.finalDecision.finalDecision}`] };
  }

  const reasons: string[] = [];

  // 1. firstPass was revise (approve came only after revision)
  if (result.firstPassDecision.finalDecision === "revise") {
    reasons.push("firstPass=revise (approved only after revision)");
  }

  // 2. Revise loop was used
  if (result.revise) {
    reasons.push("revise loop was executed");
  }

  // 3. Prep said should_publish_today=false
  if (prepHints && !prepHints.should_publish_today) {
    reasons.push("prep: should_publish_today=false");
  }

  // 4. Prep speakability is low
  if (prepHints && prepHints.speakability_score < 0.6) {
    reasons.push(`prep: speakability=${prepHints.speakability_score.toFixed(2)} (<0.60)`);
  }

  // 5. Any risk_flags existed at any point (even if resolved)
  const hadRiskFlags = result.criticOutputs.some((c) => c.risk_flags.length > 0);
  if (hadRiskFlags) {
    reasons.push("risk_flags were raised during evaluation");
  }

  // Route: any reason → review, otherwise outbox
  if (reasons.length > 0) {
    return { route: "review", reasons };
  }

  return { route: "outbox", reasons: [] };
}
