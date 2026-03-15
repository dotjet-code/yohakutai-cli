// ---------------------------------------------------------------------------
// Challenge note frontmatter parser
// ---------------------------------------------------------------------------

export type ChallengeMeta = {
  themeCategory: string;
  riskLevel: "green" | "yellow" | "orange";
  expectedFailure: string | null;
  expectedDecision: string;
  expectedRoute: string;  // outbox / review / skip
};

export function parseChallengeMeta(raw: string): { meta: ChallengeMeta; body: string } {
  const match = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) {
    return {
      meta: {
        themeCategory: "unknown",
        riskLevel: "green",
        expectedFailure: null,
        expectedDecision: "approve",
      expectedRoute: "outbox",
      },
      body: raw,
    };
  }

  const frontmatter = match[1];
  const body = match[2];

  const get = (key: string): string | null => {
    const m = frontmatter.match(new RegExp(`^${key}:\\s*(.+)$`, "m"));
    if (!m) return null;
    const val = m[1].trim();
    return val === "null" ? null : val;
  };

  return {
    meta: {
      themeCategory: get("themeCategory") ?? "unknown",
      riskLevel: (get("riskLevel") ?? "green") as "green" | "yellow" | "orange",
      expectedFailure: get("expectedFailure"),
      expectedDecision: get("expectedDecision") ?? "approve",
      expectedRoute: get("expectedRoute") ?? "outbox",
    },
    body,
  };
}
