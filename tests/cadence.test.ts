import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import * as fs from "fs";
import * as path from "path";
import * as os from "os";
import { setRootForTest } from "../src/utils.js";
import {
  loadPostingConfig,
  loadDailyLedger,
  saveDailyLedger,
  recordSlotResult,
  canRunSlot,
  textHash,
  isDuplicateText,
  type PostingConfig,
  type DailyLedger,
  type SlotLog,
} from "../src/cadence.js";

// ---------------------------------------------------------------------------
// Isolation
// ---------------------------------------------------------------------------

let tmpDir: string;
let restoreRoot: () => void;

function setupTmpRoot() {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "yohakutai-cadence-"));
  fs.mkdirSync(path.join(tmpDir, "config"), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, "data", "cadence"), { recursive: true });
  fs.mkdirSync(path.join(tmpDir, "data", "history"), { recursive: true });
  fs.writeFileSync(
    path.join(tmpDir, "data", "history", "public_posts.json"),
    "[]",
    "utf-8",
  );
  restoreRoot = setRootForTest(tmpDir);
}

function teardownTmpRoot() {
  restoreRoot();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const DEFAULT_CONFIG: PostingConfig = {
  slots: [
    { id: "morning", time: "09:00", label: "朝" },
    { id: "midday", time: "12:00", label: "昼" },
    { id: "evening", time: "18:00", label: "夕" },
    { id: "night", time: "21:00", label: "夜" },
  ],
  limits: { max_posts_per_day: 4, min_interval_minutes: 120 },
  test_mode: { enabled: true, dry_run: true, allow_yellow: true, production_enabled: false },
};

function makeLog(overrides: Partial<SlotLog> = {}): SlotLog {
  return {
    slot_id: "morning",
    timestamp: new Date().toISOString(),
    action: "published",
    tier: "green",
    text_hash: null,
    run_path: null,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// canRunSlot
// ---------------------------------------------------------------------------

describe("canRunSlot", () => {
  it("allows first slot on empty ledger", () => {
    const ledger: DailyLedger = { date: "2026-03-15", slots: [] };
    const result = canRunSlot(DEFAULT_CONFIG, ledger, "morning");
    assert.equal(result.allowed, true);
  });

  it("blocks duplicate slot execution", () => {
    const ledger: DailyLedger = {
      date: "2026-03-15",
      slots: [makeLog({ slot_id: "morning" })],
    };
    const result = canRunSlot(DEFAULT_CONFIG, ledger, "morning");
    assert.equal(result.allowed, false);
    assert.ok(result.reason!.includes("already executed"));
  });

  it("allows different slot (with enough interval)", () => {
    const oldTime = new Date(Date.now() - 150 * 60_000).toISOString();
    const ledger: DailyLedger = {
      date: "2026-03-15",
      slots: [makeLog({ slot_id: "morning", timestamp: oldTime })],
    };
    const result = canRunSlot(DEFAULT_CONFIG, ledger, "midday");
    assert.equal(result.allowed, true);
  });

  it("blocks when max_posts_per_day reached", () => {
    const ledger: DailyLedger = {
      date: "2026-03-15",
      slots: [
        makeLog({ slot_id: "s1", action: "published" }),
        makeLog({ slot_id: "s2", action: "published" }),
        makeLog({ slot_id: "s3", action: "published" }),
        makeLog({ slot_id: "s4", action: "published" }),
      ],
    };
    const result = canRunSlot(DEFAULT_CONFIG, ledger, "extra");
    assert.equal(result.allowed, false);
    assert.ok(result.reason!.includes("max_posts_per_day"));
  });

  it("skipped slots do not count toward max", () => {
    const oldTime = new Date(Date.now() - 150 * 60_000).toISOString();
    const ledger: DailyLedger = {
      date: "2026-03-15",
      slots: [
        makeLog({ slot_id: "s1", action: "published", timestamp: oldTime }),
        makeLog({ slot_id: "s2", action: "skipped" }),
        makeLog({ slot_id: "s3", action: "skipped" }),
      ],
    };
    const result = canRunSlot(DEFAULT_CONFIG, ledger, "evening");
    assert.equal(result.allowed, true);
  });

  it("blocks when min_interval not elapsed", () => {
    const recentTime = new Date(Date.now() - 30 * 60_000).toISOString(); // 30 min ago
    const ledger: DailyLedger = {
      date: "2026-03-15",
      slots: [makeLog({ slot_id: "morning", timestamp: recentTime, action: "published" })],
    };
    const result = canRunSlot(DEFAULT_CONFIG, ledger, "midday");
    assert.equal(result.allowed, false);
    assert.ok(result.reason!.includes("min_interval"));
  });

  it("allows when min_interval has elapsed", () => {
    const oldTime = new Date(Date.now() - 150 * 60_000).toISOString(); // 150 min ago
    const ledger: DailyLedger = {
      date: "2026-03-15",
      slots: [makeLog({ slot_id: "morning", timestamp: oldTime, action: "published" })],
    };
    const result = canRunSlot(DEFAULT_CONFIG, ledger, "midday");
    assert.equal(result.allowed, true);
  });
});

// ---------------------------------------------------------------------------
// recordSlotResult
// ---------------------------------------------------------------------------

describe("recordSlotResult", () => {
  it("appends to empty ledger", () => {
    const ledger: DailyLedger = { date: "2026-03-15", slots: [] };
    const log = makeLog({ slot_id: "morning" });
    const result = recordSlotResult(ledger, log);
    assert.equal(result.slots.length, 1);
    assert.equal(result.slots[0].slot_id, "morning");
  });

  it("preserves existing entries", () => {
    const ledger: DailyLedger = {
      date: "2026-03-15",
      slots: [makeLog({ slot_id: "morning" })],
    };
    const result = recordSlotResult(ledger, makeLog({ slot_id: "midday" }));
    assert.equal(result.slots.length, 2);
    assert.equal(result.slots[0].slot_id, "morning");
    assert.equal(result.slots[1].slot_id, "midday");
  });

  it("does not mutate original", () => {
    const ledger: DailyLedger = { date: "2026-03-15", slots: [] };
    recordSlotResult(ledger, makeLog());
    assert.equal(ledger.slots.length, 0);
  });
});

// ---------------------------------------------------------------------------
// Daily ledger persistence
// ---------------------------------------------------------------------------

describe("dailyLedger persistence", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("missing file returns empty ledger", () => {
    const ledger = loadDailyLedger("2026-03-15");
    assert.equal(ledger.date, "2026-03-15");
    assert.equal(ledger.slots.length, 0);
  });

  it("round-trip: save then load", () => {
    const ledger: DailyLedger = {
      date: "2026-03-15",
      slots: [makeLog({ slot_id: "morning" })],
    };
    saveDailyLedger(ledger);
    const loaded = loadDailyLedger("2026-03-15");
    assert.equal(loaded.slots.length, 1);
    assert.equal(loaded.slots[0].slot_id, "morning");
  });

  it("saves to correct path", () => {
    saveDailyLedger({ date: "2026-03-15", slots: [] });
    const expected = path.join(tmpDir, "data", "cadence", "2026-03-15.json");
    assert.ok(fs.existsSync(expected));
  });
});

// ---------------------------------------------------------------------------
// Config loading
// ---------------------------------------------------------------------------

describe("loadPostingConfig", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("returns defaults when config file missing", () => {
    const config = loadPostingConfig();
    assert.equal(config.slots.length, 4);
    assert.equal(config.limits.max_posts_per_day, 4);
    assert.equal(config.test_mode.enabled, true);
  });

  it("reads YAML config from config/posting.yaml", () => {
    const yaml = `
slots:
  - id: single
    time: "10:00"
    label: "午前"
limits:
  max_posts_per_day: 2
  min_interval_minutes: 60
test_mode:
  enabled: false
  dry_run: false
  allow_yellow: false
  production_enabled: true
`;
    fs.writeFileSync(path.join(tmpDir, "config", "posting.yaml"), yaml, "utf-8");
    const config = loadPostingConfig();
    assert.equal(config.slots.length, 1);
    assert.equal(config.slots[0].id, "single");
    assert.equal(config.limits.max_posts_per_day, 2);
    assert.equal(config.test_mode.production_enabled, true);
  });
});

// ---------------------------------------------------------------------------
// Text hashing and duplicate detection
// ---------------------------------------------------------------------------

describe("textHash", () => {
  it("returns consistent hash for same text", () => {
    assert.equal(textHash("hello world"), textHash("hello world"));
  });

  it("returns different hash for different text", () => {
    assert.notEqual(textHash("hello"), textHash("world"));
  });

  it("is 16 chars hex", () => {
    const h = textHash("test");
    assert.equal(h.length, 16);
    assert.ok(/^[0-9a-f]+$/.test(h));
  });
});

describe("isDuplicateText", () => {
  beforeEach(() => setupTmpRoot());
  afterEach(() => teardownTmpRoot());

  it("returns false when history is empty", () => {
    assert.equal(isDuplicateText("any text"), false);
  });

  it("returns true when exact text exists in history", () => {
    const history = [
      {
        timestamp: "2026-03-15T10:00:00Z",
        text: "unique post text",
        source_case: "raw",
        source_run_path: "/tmp/test.json",
        selectedIndex: 0,
      },
    ];
    fs.writeFileSync(
      path.join(tmpDir, "data", "history", "public_posts.json"),
      JSON.stringify(history),
      "utf-8",
    );
    assert.equal(isDuplicateText("unique post text"), true);
  });

  it("returns false for different text", () => {
    const history = [
      {
        timestamp: "2026-03-15T10:00:00Z",
        text: "original post",
        source_case: "raw",
        source_run_path: "/tmp/test.json",
        selectedIndex: 0,
      },
    ];
    fs.writeFileSync(
      path.join(tmpDir, "data", "history", "public_posts.json"),
      JSON.stringify(history),
      "utf-8",
    );
    assert.equal(isDuplicateText("completely different text"), false);
  });
});
