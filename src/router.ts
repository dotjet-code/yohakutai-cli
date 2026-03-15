import type { CycleResult } from "./runCycle.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type Route = "outbox" | "review" | "skip";
export type ProductionTier = "green" | "yellow" | "red";

export type PrepHints = {
  speakability_score: number;
  should_publish_today: boolean;
};

export type RouteResult = {
  route: Route;
  tier: ProductionTier;
  reasons: string[];
};

// ---------------------------------------------------------------------------
// Production tier logic
// ---------------------------------------------------------------------------

export function decideRoute(
  result: CycleResult,
  prepHints?: PrepHints | null,
): RouteResult {
  // --- Red: not approved or should not publish ---
  if (result.finalDecision.finalDecision !== "approve") {
    return {
      route: "skip",
      tier: "red",
      reasons: [`final=${result.finalDecision.finalDecision}`],
    };
  }

  // --- Collect yellow reasons ---
  const yellowReasons: string[] = [];

  // Prep said should_publish_today=false (advisory, not blocking)
  if (prepHints && !prepHints.should_publish_today) {
    yellowReasons.push("prep: should_publish_today=false");
  }

  // firstPass was not approve
  if (result.firstPassDecision.finalDecision !== "approve") {
    yellowReasons.push(`firstPass=${result.firstPassDecision.finalDecision}`);
  }

  // Revise loop was used
  if (result.revise) {
    yellowReasons.push("revise loop was executed");
  }

  // Low speakability
  if (prepHints && prepHints.speakability_score < 0.6) {
    yellowReasons.push(`prep: speakability=${prepHints.speakability_score.toFixed(2)} (<0.60)`);
  }

  // Any risk_flags existed at any point
  const hadRiskFlags = result.criticOutputs.some((c) => c.risk_flags.length > 0);
  if (hadRiskFlags) {
    yellowReasons.push("risk_flags were raised during evaluation");
  }

  // Risk flags remain on final critic
  const idx = result.finalDecision.selectedIndex;
  const finalCritic = result.revise
    ? result.revise.revisedCritic
    : idx !== null ? result.criticOutputs[idx] : null;
  if (finalCritic && finalCritic.risk_flags.length > 0) {
    yellowReasons.push("risk_flags remain on final candidate");
  }

  // --- Yellow: boundary case ---
  if (yellowReasons.length > 0) {
    return {
      route: "review",
      tier: "yellow",
      reasons: yellowReasons,
    };
  }

  // --- Green: clean approve ---
  return {
    route: "outbox",
    tier: "green",
    reasons: [],
  };
}
