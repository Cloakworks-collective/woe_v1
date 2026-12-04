// The runtime around the bots: configuration, the scheduler's loop, the admin
// API, shadow mode and the sandbox run. Everything here plays against the
// in-memory game; the only sockets opened are to this process's own admin API
// on a port the system picks.

import type http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { startAdmin } from "./admin";
import { ConfigError, PLACEHOLDER_PRIMARY_MODEL, describeConfig, loadConfig } from "./config";
import { Store } from "./db";
import { foundMissing } from "./founder";
import type { CommandReply } from "./game/client";
import { SandboxGame } from "./game/sandbox";
import { ShadowGame } from "./game/shadow";
import { idle, loopOnce, makeRuntime } from "./main";
import { runSession } from "./session";
import { formatSim, parseArgs, runSim } from "./sim";
import type { Briefing } from "./types";

function rngOf(seed: number) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

/** A sandbox with `bots` founded, and a clock at which every one of them is due. */
async function world<G extends SandboxGame>(bots: number, game: G) {
  game.plan = { bots, botClans: 0, botClanSize: 4 };
  const db = new Store();
  const founded = Date.parse(game.world.meta.lastTickAt);
  await foundMissing(game, db, { guideShare: 0, rng: rngOf(7), now: () => founded });
  // First logins are spread over twenty minutes; half an hour on, all are due.
  const now = founded + 30 * 60_000;
  return { game, db, now: () => now };
}

// ── Configuration ───────────────────────────────────────────────────────────

describe("configuration", () => {
  const base = { WOE_OPERATOR_KEY: "woe_op_abc123" };

  it("fills in the defaults", () => {
    const cfg = loadConfig(base);
    expect(cfg).toMatchObject({
      gameUrl: "http://localhost:3000",
      openRouterKey: null,
      primaryModel: PLACEHOLDER_PRIMARY_MODEL,
      guideShare: 0.2,
      dbPath: "./data/bots.sqlite",
      concurrency: 4,
      adminPort: 8790,
      adminSecret: null,
      shadow: false,
    });
    expect(cfg.perBotDailyTokens).toBeGreaterThan(0);
    expect(cfg.globalDailyTokens).toBeGreaterThan(cfg.perBotDailyTokens);
  });

  it("reads what is set", () => {
    const cfg = loadConfig({
      ...base,
      WOE_GAME_URL: "https://woe.example/",
      OPENROUTER_API_KEY: "sk-or-secret",
      BOT_PRIMARY_MODEL: "a/b",
      BOT_CHEAP_MODEL: "c/d",
      BOT_GUIDE_SHARE: "0.5",
      BOT_DB_PATH: "/data/bots.sqlite",
      BOT_CONCURRENCY: "8",
      BOT_PER_BOT_DAILY_TOKENS: "1000",
      BOT_GLOBAL_DAILY_TOKENS: "5000",
      BOT_ADMIN_PORT: "9000",
      BOT_ADMIN_SECRET: "0123456789abcdef0123",
      BOT_SHADOW: "1",
    });
    expect(cfg).toMatchObject({
      gameUrl: "https://woe.example",
      openRouterKey: "sk-or-secret",
      primaryModel: "a/b",
      cheapModel: "c/d",
      guideShare: 0.5,
      dbPath: "/data/bots.sqlite",
      concurrency: 8,
      perBotDailyTokens: 1000,
      globalDailyTokens: 5000,
      adminPort: 9000,
      adminSecret: "0123456789abcdef0123",
      shadow: true,
    });
  });

  it("refuses bad values, naming every one", () => {
    let error: ConfigError | null = null;
    try {
      loadConfig({ WOE_GAME_URL: "not a url", BOT_GUIDE_SHARE: "2", BOT_CONCURRENCY: "0", BOT_ADMIN_SECRET: "short", BOT_SHADOW: "yes" });
    } catch (e) {
      error = e as ConfigError;
    }
    expect(error).toBeInstanceOf(ConfigError);
    const all = error!.problems.join("\n");
    for (const key of ["WOE_GAME_URL", "WOE_OPERATOR_KEY", "BOT_GUIDE_SHARE", "BOT_CONCURRENCY", "BOT_ADMIN_SECRET", "BOT_SHADOW"]) {
      expect(all).toContain(key);
    }
    expect(() => loadConfig({ WOE_OPERATOR_KEY: "woe_agent_notanoperator" })).toThrow(/operator key/);
  });

  it("never prints a secret", () => {
    const secrets = { WOE_OPERATOR_KEY: "woe_op_verysecret", OPENROUTER_API_KEY: "sk-or-verysecret", BOT_ADMIN_SECRET: "adminverysecret12345" };
    const printed = JSON.stringify(describeConfig(loadConfig(secrets)));
    expect(printed).not.toContain("verysecret");
    // A refused configuration must not echo what it was given either.
    try {
      loadConfig({ WOE_OPERATOR_KEY: "verysecret-but-not-an-operator-key", BOT_ADMIN_SECRET: "verysecret" });
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).not.toContain("verysecret");
    }
  });
});

// ── The loop ────────────────────────────────────────────────────────────────

/** A sandbox whose every answer takes a moment, so sessions really overlap. */
class SlowGame extends SandboxGame {
  onBriefing: () => void = () => {};
  async briefing(token: string, since?: number): Promise<Briefing | null> {
    this.onBriefing();
    await new Promise((r) => setTimeout(r, 2));
    return super.briefing(token, since);
  }
}

describe("the loop", () => {
  it("never runs one bot twice at once, however often it is called", async () => {
    const w = await world(6, new SlowGame());
    const started = new Map<string, number>();
    const rt = makeRuntime({
      db: w.db,
      game: w.game,
      concurrency: 6,
      now: w.now,
      log: () => {},
      // Asked once per session, at its start.
      brains: {
        brainFor: (bot) => {
          started.set(bot.botId, (started.get(bot.botId) ?? 0) + 1);
          return null;
        },
      },
    });
    // Three calls in the same instant: every bot is due for all three, and
    // stays due until its session ends.
    const [a, b, c] = await Promise.all([loopOnce(rt), loopOnce(rt), loopOnce(rt)]);
    expect(a).toHaveLength(6);
    expect(b).toHaveLength(0);
    expect(c).toHaveLength(0);
    expect([...started.values()]).toEqual([1, 1, 1, 1, 1, 1]);
    expect(a.every((l) => l.report?.end === "done")).toBe(true);
    expect(a[0].line).toMatch(/ · normal · rules · \d+ actions/);
    expect(rt.running.size).toBe(0);
    expect(rt.lastLoopAt).toBe(w.now());
    // Each has set its own next login, so nothing is due any more.
    expect(await loopOnce(rt)).toHaveLength(0);
  });

  it("runs at most BOT_CONCURRENCY sessions at once, across overlapping calls", async () => {
    const w = await world(6, new SlowGame());
    const rt = makeRuntime({ db: w.db, game: w.game, concurrency: 2, now: w.now, log: () => {}, brains: { brainFor: () => null } });
    let most = 0;
    w.game.onBriefing = () => (most = Math.max(most, rt.running.size));
    const first = loopOnce(rt);
    await new Promise((r) => setTimeout(r, 5));
    const second = loopOnce(rt); // while the first is mid-flight
    const lines = [...(await first), ...(await second)];
    expect(lines).toHaveLength(6);
    expect(new Set(lines.map((l) => l.botId)).size).toBe(6);
    expect(most).toBe(2);
  });

  it("survives a session that throws, and puts that bot off", async () => {
    const w = await world(3, new SandboxGame());
    const doomed = w.db.bots()[1];
    // A brain that cannot be built only costs the bot its LLM; what must not
    // stop the loop is a fault nothing expects, here in reading the briefing.
    const read = w.game.briefing.bind(w.game);
    w.game.briefing = async (token, since) => {
      if (token === doomed.token) throw new Error("boom");
      return read(token, since);
    };
    const rt = makeRuntime({ db: w.db, game: w.game, concurrency: 2, now: w.now, log: () => {}, brains: { brainFor: () => null } });
    const lines = await loopOnce(rt);
    expect(lines).toHaveLength(3);
    expect(lines.find((l) => l.botId === doomed.botId)).toMatchObject({ report: null, line: expect.stringContaining("boom") });
    expect(lines.filter((l) => l.report?.end === "done")).toHaveLength(2);
    expect(w.db.bot(doomed.botId)!.nextLoginMs).toBeGreaterThan(w.now());
    expect(rt.running.size).toBe(0);
  });

  it("lets an admin's write wait for the bot's running session", async () => {
    const w = await world(1, new SlowGame());
    const rt = makeRuntime({ db: w.db, game: w.game, concurrency: 1, now: w.now, log: () => {}, brains: { brainFor: () => null } });
    const bot = w.db.bots()[0];
    const playing = loopOnce(rt);
    expect(rt.running.has(bot.botId)).toBe(true);
    await idle(rt, bot.botId);
    expect(rt.running.has(bot.botId)).toBe(false);
    await playing;
  });
});

// ── The admin API ───────────────────────────────────────────────────────────

describe("the admin API", () => {
  const SECRET = "test-secret-0123456789";
  let server: http.Server | null = null;
  afterEach(() => {
    server?.close();
    server = null;
  });

  async function api() {
    const w = await world(3, new SandboxGame());
    let lastLoopAt: number | null = null;
    server = await startAdmin({ db: w.db, game: w.game, secret: SECRET, now: w.now, lastLoopAt: () => lastLoopAt }, 0);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const call = async (method: string, path: string, body?: unknown, secret: string | null = SECRET) => {
      const res = await fetch(`${base}${path}`, {
        method,
        headers: { ...(secret ? { authorization: `Bearer ${secret}` } : {}), "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return { status: res.status, body: (await res.json()) as any };
    };
    return { ...w, call, looked: (ms: number) => (lastLoopAt = ms) };
  }

  it("refuses every route without the secret", async () => {
    const a = await api();
    const id = a.db.bots()[0].botId;
    for (const [method, path] of [
      ["GET", "/health"],
      ["GET", "/bots"],
      ["GET", `/bots/${id}`],
      ["PUT", `/bots/${id}/character`],
      ["PUT", `/bots/${id}/kind`],
      ["POST", `/bots/${id}/login`],
      ["POST", `/bots/${id}/retire`],
      ["GET", "/lessons"],
      ["DELETE", "/lessons/1"],
    ] as const) {
      expect((await a.call(method, path, undefined, null)).status, `${method} ${path}`).toBe(401);
      expect((await a.call(method, path, undefined, "wrong-secret")).status, `${method} ${path}`).toBe(401);
    }
    expect(a.db.bots().some((b) => b.retired)).toBe(false);
  });

  it("reports health and lists the bots without their keys", async () => {
    const a = await api();
    expect((await a.call("GET", "/health")).body).toEqual({ ok: true, bots: 3, due: 3, lastLoopAt: null });
    a.looked(1234);
    expect((await a.call("GET", "/health")).body.lastLoopAt).toBe(1234);

    const bot = a.db.bots()[0];
    await runSession({ game: a.game, db: a.db, brainFor: () => null, now: a.now }, bot);
    const list = await a.call("GET", "/bots");
    expect(list.status).toBe(200);
    expect(list.body.bots).toHaveLength(3);
    const row = list.body.bots.find((b: { botId: string }) => b.botId === bot.botId);
    expect(row).toMatchObject({ name: bot.name, race: bot.race, kind: "playbook", temper: bot.character.temper, retired: false });
    expect(row.latest).toMatchObject({ brain: "rules" });
    expect(row.latest.summary.length).toBeGreaterThan(0);
    expect(list.body.bots.filter((b: { latest: unknown }) => b.latest === null)).toHaveLength(2);

    const one = await a.call("GET", `/bots/${bot.botId}`);
    expect(one.body.character).toEqual(bot.character);
    expect(one.body.sessions).toHaveLength(1);
    expect(one.body).toMatchObject({ digests: [], lessons: [], grudges: [], appointments: [] });
    expect(one.body.spendToday).toMatchObject({ tokensIn: 0, tokensOut: 0, calls: 0 });
    // No route may hand out a bot's agent key.
    for (const text of [JSON.stringify(list.body), JSON.stringify(one.body)]) {
      expect(text).not.toContain("woe_agent_");
      expect(text).not.toContain('"token"');
    }
    expect((await a.call("GET", "/bots/nobody")).status).toBe(404);
    expect((await a.call("GET", "/nowhere")).status).toBe(404);
  });

  it("edits a character, clamped, and the edit persists", async () => {
    const a = await api();
    const bot = a.db.bots()[0];
    const r = await a.call("PUT", `/bots/${bot.botId}/character`, {
      voice: "  Gruff, and fond of lists.  ",
      grudgeHelpAt: 99_999,
      giftShare: 5,
      grudgeForgiveDays: "not a number",
    });
    expect(r.status).toBe(200);
    const stored = a.db.bot(bot.botId)!.character;
    expect(stored).toMatchObject({
      voice: "Gruff, and fond of lists.",
      grudgeHelpAt: 1000,
      giftShare: 1,
      grudgeForgiveDays: bot.character.grudgeForgiveDays, // untouched: not a number
      allyOneIn: bot.character.allyOneIn, // untouched: not sent
    });
    expect(r.body.character).toEqual(stored);
    expect((await a.call("GET", `/bots/${bot.botId}`)).body.character).toEqual(stored);
    // The rest of the row is as it was: an edit is not a login and not a new key.
    expect(a.db.bot(bot.botId)).toMatchObject({ token: bot.token, nextLoginMs: bot.nextLoginMs, kind: bot.kind });

    const raw = await fetch(`http://127.0.0.1:${(server!.address() as AddressInfo).port}/bots/${bot.botId}/character`, {
      method: "PUT",
      headers: { authorization: `Bearer ${SECRET}` },
      body: "{not json",
    });
    expect(raw.status).toBe(400);
    expect(a.db.bot(bot.botId)!.character).toEqual(stored);
  });

  it("switches a bot's kind", async () => {
    const a = await api();
    const bot = a.db.bots()[0];
    expect((await a.call("PUT", `/bots/${bot.botId}/kind`, { kind: "wizard" })).status).toBe(400);
    expect(a.db.bot(bot.botId)!.kind).toBe("playbook");
    expect((await a.call("PUT", `/bots/${bot.botId}/kind`, { kind: "guide" })).status).toBe(200);
    expect(a.db.bot(bot.botId)!.kind).toBe("guide");
  });

  it("makes a bot due now, and retires one", async () => {
    const a = await api();
    const [first, second] = a.db.bots();
    first.nextLoginMs = a.now() + 5 * 3_600_000;
    a.db.saveBot(first);
    expect(a.db.dueBots(a.now()).map((b) => b.botId)).not.toContain(first.botId);
    expect((await a.call("POST", `/bots/${first.botId}/login`)).status).toBe(200);
    expect(a.db.bot(first.botId)!.nextLoginMs).toBe(a.now());
    expect(a.db.dueBots(a.now()).map((b) => b.botId)).toContain(first.botId);

    const retired = await a.call("POST", `/bots/${second.botId}/retire`);
    expect(retired.body).toMatchObject({ retired: true, gameRetired: true });
    expect(a.db.bot(second.botId)!.retired).toBe(true);
    expect(a.db.dueBots(a.now()).map((b) => b.botId)).not.toContain(second.botId);
    // Its key is dead in the game, and it cannot be woken.
    expect(await a.game.briefing(second.token)).toBeNull();
    expect((await a.call("POST", `/bots/${second.botId}/login`)).status).toBe(409);

    // The game being away is reported, and the bot is left as it was.
    const third = a.db.bots()[2];
    a.game.retire = async () => {
      const { GameDown } = await import("./game/client");
      throw new GameDown("sandbox is down");
    };
    expect((await a.call("POST", `/bots/${third.botId}/retire`)).status).toBe(502);
    expect(a.db.bot(third.botId)!.retired).toBe(false);
  });

  it("lists the shared lessons and strikes one", async () => {
    const a = await api();
    const bot = a.db.bots()[0];
    a.db.addLesson(null, "Walls before swords.", 1);
    a.db.addLesson(bot.botId, "Mine alone.", 1);
    const list = await a.call("GET", "/lessons");
    expect(list.body.lessons.map((l: { text: string }) => l.text)).toEqual(["Walls before swords."]);
    const personal = a.db.lessons(bot.botId)[0].id;
    expect((await a.call("DELETE", `/lessons/${personal}`)).status).toBe(404); // not in the shared pool
    expect((await a.call("DELETE", `/lessons/${list.body.lessons[0].id}`)).status).toBe(200);
    expect(a.db.lessons(null)).toHaveLength(0);
    expect(a.db.lessons(bot.botId)).toHaveLength(1);
    expect((await a.call("DELETE", `/lessons/${list.body.lessons[0].id}`)).status).toBe(404);
  });
});

// ── Shadow mode ─────────────────────────────────────────────────────────────

describe("shadow mode", () => {
  it("plans a whole session and sends nothing", async () => {
    class Counting extends SandboxGame {
      sent = 0;
      async cmd(token: string, name: string, args: Record<string, unknown>, idem: string): Promise<CommandReply> {
        this.sent++;
        return super.cmd(token, name, args, idem);
      }
    }
    const w = await world(1, new Counting());
    const bot = w.db.bots()[0];
    const empire = () => JSON.stringify({ ...w.game.world.players[bot.playerId!], lastSeenAtMs: 0 });
    const before = empire();

    const logged: string[] = [];
    const shadow = new ShadowGame(w.game, (line) => logged.push(line));
    const report = await runSession({ game: shadow, db: w.db, brainFor: () => null, now: w.now }, bot);

    expect(report.end).toBe("done");
    expect(report.actions).toBeGreaterThan(0);
    expect(shadow.held).toBe(report.actions);
    expect(logged).toHaveLength(report.actions);
    expect(logged[0]).toMatch(/^shadow: would send \w+ \{/);
    expect(logged.join("\n")).not.toContain(bot.token);
    expect(w.game.sent).toBe(0);
    expect(empire()).toBe(before);
    expect(await shadow.cmd(bot.token, "attack", { targetId: "x" }, "k")).toEqual({ ok: true, message: "shadow" });

    // The same bot, unshadowed, does reach the game.
    const again = w.db.bot(bot.botId)!;
    await runSession({ game: w.game, db: w.db, brainFor: () => null, now: w.now }, again);
    expect(w.game.sent).toBeGreaterThan(0);
  });
});

// ── The sandbox run ─────────────────────────────────────────────────────────

describe("the sandbox run", () => {
  it("plays a short run on the rules, the same way twice, and puts the clock back", async () => {
    const realRandom = Math.random;
    const RealDate = Date;
    const opts = { bots: 6, clans: 1, clanSize: 3, days: 2, seed: 3, guideShare: 0.5 };
    const r = await runSim(opts);

    expect(r.ticks).toBe(288);
    expect(r.perBot).toHaveLength(6);
    expect(r.sessionErrors).toEqual([]);
    expect(r.sessions).toBeGreaterThanOrEqual(6 * 2 * 3); // at least three logins a day each
    expect(r.brains).toEqual({ rules: r.sessions });
    expect(r.byTemper.map((g) => g.group)).toEqual(["friendly", "neutral", "angry"]);
    expect(r.byTemper.reduce((n, g) => n + g.bots, 0)).toBe(6);
    expect(r.byKind.reduce((n, g) => n + g.bots, 0)).toBe(6);
    expect(r.top).toHaveLength(6);
    expect(r.top[0].score).toBeGreaterThanOrEqual(r.top[5].score);
    expect(r.top[0].score).toBeGreaterThan(0);
    expect(r.commands.accepted).toBeGreaterThan(0);
    expect(r.commands.sent).toBe(r.commands.accepted + r.commands.refusedByGame);
    expect(r.starved).toBeGreaterThanOrEqual(0);
    expect(r.warsDeclared).toBeGreaterThanOrEqual(0);

    const printed = formatSim(r);
    for (const heading of ["temper", "kind", "Top ten", "Starved at any point", "Wars declared", "Commands refused by directives"]) {
      expect(printed).toContain(heading);
    }

    // The run's stand-ins are gone again.
    expect(Date).toBe(RealDate);
    expect(Math.random).toBe(realRandom);
    expect(Math.abs(Date.now() - performance.timeOrigin - performance.now())).toBeLessThan(5_000);

    expect(await runSim(opts)).toEqual(r);
    expect((await runSim({ ...opts, seed: 4 })).perBot.map((b) => b.name)).not.toEqual(r.perBot.map((b) => b.name));
  }, 60_000);

  it("reads its flags", () => {
    expect(parseArgs(["--bots", "40", "--clans=3", "--clan-size", "5", "--days", "2.5", "--seed", "9", "--json"])).toEqual({
      opts: { bots: 40, clans: 3, clanSize: 5, days: 2.5, seed: 9 },
      llm: false,
      json: true,
    });
    expect(parseArgs(["--aggressors", "2", "--recruiters=1", "--follow", "Caelreach", "--events", "50"]).opts).toEqual({
      aggressors: 2,
      recruiters: 1,
      follow: "Caelreach",
      events: 50,
    });
    // `--events` may stand alone, and must not swallow the flag after it.
    expect(parseArgs(["--events", "--json"])).toMatchObject({ opts: { events: 200 }, json: true });
    expect(() => parseArgs(["--bots"])).toThrow();
    expect(() => parseArgs(["--follow"])).toThrow(/name/);
    expect(() => parseArgs(["--speed", "9"])).toThrow(/unknown flag/);
  });

  it("measures the wars, and its sums agree with each other", async () => {
    // Four days: a bot keeps its newcomer shield for three, so the scripted
    // aggressors have nobody to strike before the fourth.
    const opts = { bots: 6, clans: 1, clanSize: 3, days: 4, seed: 5, guideShare: 0, aggressors: 2, recruiters: 2, events: 500 };
    const r = await runSim(opts);
    expect(r.sessionErrors).toEqual([]);
    expect(r.days).toBe(4);

    // Every row: the modes add up to the attacks, and every attack that was
    // not a bombardment was either fought or yielded to.
    const rows = [...r.war.byTemper, r.war.overall, ...r.perBotWar];
    expect(r.perBotWar).toHaveLength(6);
    for (const w of rows) {
      const m = w.byMode;
      expect(m.raid + m.siege + m.bombard + m.revenge).toBe(w.attacks);
      expect(w.fought + w.yielded).toBe(w.attacks - m.bombard);
      expect(w.won + w.lost + w.drawn).toBe(w.fought);
      expect(w.onHumans + w.onBots + w.onPassive).toBe(w.attacks);
      expect(w.botDays).toBe(w.bots * 4);
      expect(w.shareOfTimeAt4Plus).toBeGreaterThanOrEqual(0);
      expect(w.shareOfTimeAt4Plus).toBeLessThanOrEqual(1);
      expect(w.revengesOpenMax).toBeGreaterThanOrEqual(w.revengesOpenAvg);
      expect(w.pastHelpEver).toBeGreaterThanOrEqual(w.pastRetaliateEver);
    }
    // The characters add up to the whole, and the bots to the characters.
    const sum = (f: (w: (typeof rows)[number]) => number, of: typeof rows) => of.reduce((n, w) => n + f(w), 0);
    for (const f of [
      (w: (typeof rows)[number]) => w.attacks,
      (w: (typeof rows)[number]) => w.suffered,
      (w: (typeof rows)[number]) => w.goodsLost,
      (w: (typeof rows)[number]) => w.sellswordHires,
      (w: (typeof rows)[number]) => w.bots,
    ]) {
      expect(sum(f, r.war.byTemper)).toBe(f(r.war.overall));
      expect(sum(f, r.perBotWar)).toBe(f(r.war.overall));
    }

    // Over every empire, what was taken is what was lost.
    expect(r.battles.goldTaken).toBe(r.battles.goldLost);
    expect(r.battles.goodsTaken).toBe(r.battles.goodsLost);
    expect(r.battles.byBots + r.battles.byHumans).toBe(r.battles.total);
    expect(r.battles.byBots).toBe(r.war.overall.attacks);
    expect(r.events).toHaveLength(Math.min(500, r.battles.total));
    expect(r.events.map((e) => e.tick)).toEqual(r.events.map((e) => e.tick).sort((a, b) => a - b));

    // The scripted aggressors fought, and the bots' side of it was counted.
    expect(r.aggressors).toHaveLength(2);
    const landed = r.aggressors.reduce((n, a) => n + a.attacks + a.revengesTaken, 0);
    expect(r.aggressors.reduce((n, a) => n + a.attacks, 0)).toBeGreaterThan(0);
    expect(r.battles.byHumans).toBe(landed);
    expect(r.war.overall.suffered).toBe(landed + r.war.overall.onBots);
    // Bots raid every human in reach, the recruiters included, so what fell on
    // the aggressors is a part of what fell on humans, never more.
    expect(r.war.overall.onHumans).toBeGreaterThanOrEqual(r.aggressors.reduce((n, a) => n + a.revengesByBots + a.attacksByBots, 0));
    expect(r.war.overall.sameClan).toBe(0);

    // The recruiters founded their clans and gave their orders; no human clan
    // holds more than two AI rulers, however many it invited.
    expect(r.recruiters).toHaveLength(2);
    for (const c of r.recruiters) {
      expect(c.ordersGiven).toBe(8); // a deposit and a posture order on each of four days
      expect(c.invitesSent).toBeGreaterThan(0);
      expect(c.botsJoined).toBeLessThanOrEqual(2);
      expect(c.bots).toHaveLength(c.botsJoined);
    }
    expect(r.mostBotsInAHumanClan).toBeLessThanOrEqual(2);
    expect(r.clans.filter((c) => c.kind === "human")).toHaveLength(2);
    expect(r.clans.filter((c) => c.kind === "bot")).toHaveLength(1);

    // The economy's timeline opens at the founding and closes on the last day.
    expect(r.economy.timeline.map((e) => e.day)).toEqual([0, 4]);
    for (const e of r.economy.timeline) {
      expect(e.goldOutside).toBeGreaterThanOrEqual(0);
      expect(e.goldOutside).toBeLessThanOrEqual(1);
      expect(e.goodsOutside).toBeLessThanOrEqual(1);
    }
    expect(r.economy.timeline[1].civilians).toBeGreaterThan(r.economy.timeline[0].civilians);

    const printed = formatSim(r);
    for (const heading of ["Attacks made, per bot per game day", "Loot,", "Losses,", "Revenges open", "Victims", "Grudges", "Covert work", "The economy", "Clans", "Scripted aggressors", "Scripted recruiters", "Looks wrong", "Battles in order"]) {
      expect(printed).toContain(heading);
    }
    expect(JSON.parse(JSON.stringify(r))).toEqual(r); // nothing in it that JSON cannot carry

    // The scripted outsiders draw from the seed too.
    expect(await runSim(opts)).toEqual(r);
  }, 120_000);

  it("leaves the plain run as it was, and follows one bot when asked", async () => {
    const opts = { bots: 6, clans: 1, clanSize: 3, days: 1, seed: 3, guideShare: 0 };
    const plain = await runSim(opts);
    expect(plain.aggressors).toEqual([]);
    expect(plain.recruiters).toEqual([]);
    expect(plain.events).toEqual([]);
    expect(plain.followed).toBeNull();
    // Measuring does not move the run: with no battles there is nothing to count.
    expect(plain.battles.total).toBe(plain.war.overall.attacks);
    expect(formatSim(plain)).not.toContain("Scripted aggressors");

    const name = plain.perBot[0].name;
    const followed = await runSim({ ...opts, follow: name.toUpperCase() });
    expect(followed.followed?.name).toBe(name);
    expect(followed.followed?.sessions).toHaveLength(plain.perBot[0].sessions);
    expect(followed.perBot).toEqual(plain.perBot);
    expect(formatSim(followed)).toContain(`Sessions of ${name}`);
    await expect(runSim({ ...opts, follow: "Nobody At All" })).rejects.toThrow(/no bot is called/);
  }, 60_000);

  it("refuses a plan that does not fit", async () => {
    await expect(runSim({ bots: 4, clans: 2, clanSize: 3 })).rejects.toThrow(/cannot exceed/);
  });
});
