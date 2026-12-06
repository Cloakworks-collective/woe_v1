// The log table and the outbox (lib/server/logs.ts): what a write files, when
// it reaches the table, and that a write which loses the race leaves nothing.

import { describe, expect, it } from "vitest";
import { COVERT_LOG_DAYS, TURNS_PER_DAY } from "../constants";
import type { CovertRecord } from "../engine";
import { fileLog, flushOutbox, readLogs, readLogsNow, settleOutbox, withPreloaded, type LogRow } from "./logs";
import {
  WorldConflictError,
  activeWorldId,
  adoptLegacyLogs,
  pushChronicle,
  pushCovert,
  readChronicle,
  readCovert,
  type World,
} from "./store";
import { commitWithRetry, seedWorld } from "./world";

const ID = () => activeWorldId();
const rows = (w: World) => readLogsNow(w, ID(), { kind: "chronicle" });
const table = (q = { kind: "chronicle" as const }) => readLogs({ meta: { tickNumber: 0 } }, ID(), q);

describe("the outbox", () => {
  it("a filed entry is readable at once, from the outbox", async () => {
    const w = seedWorld();
    w.outbox = [];
    pushChronicle(w, "info", "first");
    expect(w.outbox).toHaveLength(1);
    expect((await readChronicle(w)).map((e) => e.text)).toEqual(["first"]);
    expect(await table()).toHaveLength(0); // not in the table yet
  });

  it("after a write lands, it is copied to the table; the next write drops it from the outbox", async () => {
    const w = seedWorld();
    w.outbox = [];
    pushChronicle(w, "info", "landed");
    await flushOutbox(w, ID());
    expect(await table()).toHaveLength(1);
    expect(w.outbox).toHaveLength(1); // still there until a write removes it

    await settleOutbox(w, ID());
    expect(w.outbox).toHaveLength(0);
    // Read once, never twice, at every stage.
    expect((await readChronicle(w)).map((e) => e.text)).toEqual(["landed"]);
  });

  it("copying twice is harmless: the table keeps one of each entry", async () => {
    const w = seedWorld();
    w.outbox = [];
    pushChronicle(w, "info", "once");
    await flushOutbox(w, ID());
    await flushOutbox(w, ID());
    expect(await table()).toHaveLength(1);
  });

  it("an entry another process filed and never copied is copied by the next writer once it is stale", async () => {
    const w = seedWorld();
    w.outbox = [];
    pushChronicle(w, "info", "orphaned");
    const now = Date.now();
    // Fresh: this writer cannot vouch for it, so it stays (its own writer will copy it).
    await settleOutbox(w, ID(), now);
    expect(w.outbox).toHaveLength(1);
    expect(await table()).toHaveLength(0);
    // A minute on, it is stale: copied, then dropped. Nothing is lost.
    await settleOutbox(w, ID(), now + 61_000);
    expect(w.outbox).toHaveLength(0);
    expect((await table()).map((e) => (e as { text: string }).text)).toEqual(["orphaned"]);
  });

  it("entries keep their filing order", async () => {
    const w = seedWorld();
    w.outbox = [];
    for (const t of ["a", "b", "c"]) pushChronicle(w, "info", t);
    await flushOutbox(w, ID());
    await settleOutbox(w, ID());
    pushChronicle(w, "info", "d"); // one in the outbox, three in the table
    expect((await readChronicle(w)).map((e) => e.text)).toEqual(["d", "c", "b", "a"]);
  });
});

describe("a write that loses the race leaves nothing behind", () => {
  it("only the winning attempt's entry is filed", async () => {
    const stored = seedWorld();
    stored.outbox = [];
    let attempt = 0;
    const saved: World[] = [];
    await commitWithRetry(
      (w) => {
        attempt++;
        pushChronicle(w, "war", `attempt ${attempt}`);
        return { result: null, dirty: true };
      },
      {
        load: async () => stored,
        clone: (w) => structuredClone(w),
        sleep: async () => {},
        save: async (w) => {
          if (attempt === 1) throw new WorldConflictError("overtaken");
          saved.push(w);
        },
      },
    );
    expect(attempt).toBe(2);
    expect(saved).toHaveLength(1);
    expect(rows(saved[0]).map((e) => (e as { text: string }).text)).toEqual(["attempt 2"]);
    expect(await table()).toHaveLength(0); // nothing reached the table from the loser
  });
});

describe("spy and scout reports", () => {
  const rec = (id: string, tick: number): CovertRecord => ({
    id, tick, arm: "scout", opId: "survey_gold", targetId: "t", targetName: "Victim",
    sent: 1, intercepted: 0, exposed: false, outcome: "report", tale: 0, turnsSpent: 1, data: { held: 1000, reach: 400 },
  });

  it("are read newest first, and only inside COVERT_LOG_DAYS", async () => {
    const w = seedWorld();
    const now = 10 * TURNS_PER_DAY;
    w.meta.tickNumber = now;
    pushCovert(w, "me", rec("old", now - COVERT_LOG_DAYS * TURNS_PER_DAY - 1)); // one tick too old
    pushCovert(w, "me", rec("day", now - TURNS_PER_DAY));
    pushCovert(w, "me", rec("now", now));
    pushCovert(w, "someone else", rec("theirs", now));
    expect((await readCovert(w, "me")).map((r) => r.id)).toEqual(["now", "day"]);
  });

  it("age out on reading, so a log nobody writes to still expires", async () => {
    const w = seedWorld();
    w.meta.tickNumber = 100;
    pushCovert(w, "me", rec("r", 100));
    expect(await readCovert(w, "me")).toHaveLength(1);
    w.meta.tickNumber = 100 + COVERT_LOG_DAYS * TURNS_PER_DAY + 1;
    expect(await readCovert(w, "me")).toHaveLength(0);
  });

  it("are kept as they were filed; the world moving on does not change them", async () => {
    const w = seedWorld();
    w.meta.tickNumber = 50;
    pushCovert(w, "me", rec("r", 50));
    expect((await readCovert(w, "me"))[0].data).toEqual({ held: 1000, reach: 400 });
  });
});

describe("a command's synchronous step sees what was fetched for it", () => {
  it("withPreloaded makes rows readable, and only for the step", () => {
    const w = seedWorld();
    w.outbox = [];
    const row: LogRow = { id: "chronicle:x", kind: "chronicle", keys: [], tick: 0, n: 1, at: new Date().toISOString(), doc: { text: "fetched" } };
    expect(rows(w)).toHaveLength(0);
    expect(withPreloaded([row], () => rows(w))).toHaveLength(1);
    expect(rows(w)).toHaveLength(0);
  });
});

describe("a world saved before the log table", () => {
  it("moves its history into the outbox once, oldest first, and keeps none of it in the world", async () => {
    const w = seedWorld();
    w.outbox = [];
    const legacy = w as World & Record<string, unknown>;
    legacy.chronicle = [
      { tick: 2, at: "b", tone: "info", text: "newer" },
      { tick: 1, at: "a", tone: "info", text: "older" },
    ];
    legacy.messages = [{ id: "m1", channel: "dm:a:b", authorId: "a", authorName: "A", body: "hi", tick: 1 }];
    legacy.inbox = { a: [{ tick: 1, event: { type: "crownClock" } }] };
    legacy.battles = [];
    w.players.p = { id: "p", covertLog: [{ id: "c1", tick: 1 }] } as never;

    adoptLegacyLogs(w);
    adoptLegacyLogs(w); // idempotent
    expect("chronicle" in w || "messages" in w || "inbox" in w || "battles" in w).toBe(false);
    expect("covertLog" in w.players.p).toBe(false);
    expect((await readChronicle(w)).map((e) => e.text)).toEqual(["newer", "older"]);
    expect(readLogsNow(w, ID(), { kind: "message", key: "to:b" })).toHaveLength(1);
    expect(readLogsNow(w, ID(), { kind: "inbox", key: "a" })).toHaveLength(1);
    expect(readLogsNow(w, ID(), { kind: "covert", key: "p" })).toHaveLength(1);
  });
});

describe("filing ids", () => {
  it("an entry without an id of its own is named by its filing number, never a random draw", () => {
    const w = seedWorld();
    w.outbox = [];
    fileLog(w, "chronicle", null, [], {});
    fileLog(w, "chronicle", null, [], {});
    const [a, b] = w.outbox!;
    expect(a.id).not.toBe(b.id);
    expect(a.id).toMatch(/^chronicle:n\d+$/);
  });
});
