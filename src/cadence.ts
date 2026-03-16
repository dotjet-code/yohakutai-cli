import * as fs from "fs";
import * as crypto from "crypto";
import { parse as parseYaml } from "yaml";
import { rootPath } from "./utils.js";
import { loadHistory } from "./history.js";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type SlotConfig = {
  id: string;
  time: string; // HH:MM
  label: string;
};

export type PostingLimits = {
  max_posts_per_day: number;
  min_interval_minutes: number;
};

export type TestModeConfig = {
  enabled: boolean;
  dry_run: boolean;
  allow_yellow: boolean;
  production_enabled: boolean;
};

export type PostingConfig = {
  slots: SlotConfig[];
  limits: PostingLimits;
  test_mode: TestModeConfig;
};

export type SlotLog = {
  slot_id: string;
  timestamp: string;
  action: "published" | "queued_review" | "skipped" | "duplicate" | "cooldown";
  tier: string;
  text_hash: string | null;
  run_path: string | null;
};

export type DailyLedger = {
  date: string; // YYYY-MM-DD
  slots: SlotLog[];
};

export type GateResult = {
  allowed: boolean;
  reason?: string;
};

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

const DEFAULT_CONFIG: PostingConfig = {
  slots: [
    { id: "morning", time: "09:00", label: "朝" },
    { id: "midday", time: "12:00", label: "昼" },
    { id: "evening", time: "18:00", label: "夕" },
    { id: "night", time: "21:00", label: "夜" },
  ],
  limits: { max_posts_per_day: 4, min_interval_minutes: 120 },
  test_mode: {
    enabled: true,
    dry_run: true,
    allow_yellow: true,
    production_enabled: false,
  },
};

export function loadPostingConfig(): PostingConfig {
  const configPath = rootPath("config", "posting.yaml");
  if (!fs.existsSync(configPath)) return DEFAULT_CONFIG;

  const raw = fs.readFileSync(configPath, "utf-8");
  const parsed = parseYaml(raw);
  if (!parsed || typeof parsed !== "object") return DEFAULT_CONFIG;

  return {
    slots: Array.isArray(parsed.slots) ? parsed.slots : DEFAULT_CONFIG.slots,
    limits: { ...DEFAULT_CONFIG.limits, ...(parsed.limits ?? {}) },
    test_mode: { ...DEFAULT_CONFIG.test_mode, ...(parsed.test_mode ?? {}) },
  };
}

// ---------------------------------------------------------------------------
// Daily ledger
// ---------------------------------------------------------------------------

function ledgerDir() {
  return rootPath("data", "cadence");
}

function ledgerPath(date: string) {
  return `${ledgerDir()}/${date}.json`;
}

export function loadDailyLedger(date: string): DailyLedger {
  const p = ledgerPath(date);
  if (!fs.existsSync(p)) return { date, slots: [] };
  const raw = fs.readFileSync(p, "utf-8");
  return JSON.parse(raw) as DailyLedger;
}

export function saveDailyLedger(ledger: DailyLedger): void {
  const dir = ledgerDir();
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(ledgerPath(ledger.date), JSON.stringify(ledger, null, 2), "utf-8");
}

export function recordSlotResult(ledger: DailyLedger, log: SlotLog): DailyLedger {
  return { ...ledger, slots: [...ledger.slots, log] };
}

// ---------------------------------------------------------------------------
// Gate logic
// ---------------------------------------------------------------------------

export function canRunSlot(
  config: PostingConfig,
  ledger: DailyLedger,
  slotId: string,
): GateResult {
  // Already run this slot?
  if (ledger.slots.some((s) => s.slot_id === slotId)) {
    return { allowed: false, reason: `slot "${slotId}" already executed today` };
  }

  // Max posts reached?
  const published = ledger.slots.filter(
    (s) => s.action === "published",
  ).length;
  if (published >= config.limits.max_posts_per_day) {
    return { allowed: false, reason: `max_posts_per_day (${config.limits.max_posts_per_day}) reached` };
  }

  // Min interval check
  const lastPublish = [...ledger.slots]
    .reverse()
    .find((s) => s.action === "published");
  if (lastPublish) {
    const elapsed =
      (Date.now() - new Date(lastPublish.timestamp).getTime()) / 60_000;
    if (elapsed < config.limits.min_interval_minutes) {
      return {
        allowed: false,
        reason: `min_interval (${config.limits.min_interval_minutes}m) not elapsed (${Math.floor(elapsed)}m since last)`,
      };
    }
  }

  return { allowed: true };
}

// ---------------------------------------------------------------------------
// Duplicate detection
// ---------------------------------------------------------------------------

export function textHash(text: string): string {
  return crypto.createHash("sha256").update(text.slice(0, 200)).digest("hex").slice(0, 16);
}

export function isDuplicateText(text: string): boolean {
  const hash = textHash(text);
  const history = loadHistory();
  return history.some((h) => textHash(h.text) === hash);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function todayDateString(): string {
  return new Date().toISOString().slice(0, 10);
}

export function resolveSlotId(config: PostingConfig, slotArg?: string): string | null {
  if (slotArg) {
    return config.slots.find((s) => s.id === slotArg) ? slotArg : null;
  }
  // Auto-detect from current time
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  // Find the closest slot that hasn't passed by more than 60 minutes
  let best: SlotConfig | null = null;
  let bestDiff = Infinity;
  for (const slot of config.slots) {
    const [sh, sm] = slot.time.split(":").map(Number);
    const slotMin = sh * 60 + sm;
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const diff = Math.abs(nowMin - slotMin);
    if (diff < bestDiff && diff <= 60) {
      bestDiff = diff;
      best = slot;
    }
  }
  return best?.id ?? config.slots[0]?.id ?? null;
}
