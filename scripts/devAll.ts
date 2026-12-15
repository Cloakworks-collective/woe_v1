// `pnpm dev:all` — everything the game needs on this machine, the way
// Development and production run it on Railway:
//
//   1. Postgres      the local database (~/.woe-pg, port 5439), started if down
//   2. migrations    db/migrations applied
//   3. world         the single writer on :4000 (worldService/main.ts)
//   4. web           Next.js on :3000, forwarding to the world service
//   5. bots          the bot server (rule-based; no LLM key needed)
//
// Missing local secrets (the world service secret, an operator key for the
// bots) are created once and written to .env.local. Each step is checked, a
// summary is printed, and Ctrl-C stops everything.
//
// `pnpm dev` alone still runs just the web app, without the world service.

import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { Client } from "pg";

const ROOT = process.cwd();
const ENV_FILE = path.join(ROOT, ".env.local");
const PG_BIN = "/opt/homebrew/opt/postgresql@17/bin";
const PG_DATA = path.join(os.homedir(), ".woe-pg");
const WEB_PORT = 3000;
const WORLD_PORT = 4000;

const children: { name: string; proc: ChildProcess }[] = [];
const results: [string, boolean, string][] = [];
const colors: Record<string, string> = { world: "35", web: "36", bots: "33", db: "32" };

function say(msg: string): void {
  console.log(`\x1b[1m[dev:all]\x1b[0m ${msg}`);
}
function check(name: string, ok: boolean, detail: string): void {
  results.push([name, ok, detail]);
  say(`${ok ? "\x1b[32m✓\x1b[0m" : "\x1b[31m✗\x1b[0m"} ${name} — ${detail}`);
}

/** Add a key to .env.local (and to this process) if it is not there yet. */
function ensureEnv(key: string, value: () => string, note: string): string {
  if (process.env[key]) return process.env[key]!;
  const v = value();
  const text = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, "utf8") : "";
  fs.writeFileSync(ENV_FILE, `${text.replace(/\n*$/, "\n")}\n# ${note}\n${key}=${v}\n`);
  process.env[key] = v;
  say(`wrote ${key} to .env.local`);
  return v;
}

function portOpen(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.connect(port, "127.0.0.1");
    s.once("connect", () => (s.destroy(), resolve(true)));
    s.once("error", () => resolve(false));
  });
}

async function waitFor(what: string, test: () => Promise<boolean>, ms = 90_000): Promise<boolean> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await test().catch(() => false)) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  say(`gave up waiting for ${what}`);
  return false;
}

const httpOk = (url: string, init?: RequestInit) => async () => (await fetch(url, init)).ok;

function run(name: string, cmd: string, args: string[], env: Record<string, string | undefined>): ChildProcess {
  const proc = spawn(cmd, args, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  const tag = `\x1b[${colors[name] ?? "37"}m[${name}]\x1b[0m `;
  const pipe = (stream: NodeJS.ReadableStream) => {
    let buf = "";
    stream.on("data", (d) => {
      buf += String(d);
      const lines = buf.split("\n");
      buf = lines.pop() ?? "";
      for (const l of lines) if (l.trim()) console.log(tag + l);
    });
  };
  pipe(proc.stdout!);
  pipe(proc.stderr!);
  proc.on("exit", (code) => {
    if (!stopping) say(`${name} exited (${code ?? "signal"})`);
  });
  children.push({ name, proc });
  return proc;
}

let stopping = false;
function stopAll(): void {
  if (stopping) return;
  stopping = true;
  say("stopping…");
  // Bots and web first, the world service last so it saves after the others.
  for (const { name, proc } of [...children].reverse()) {
    if (name !== "world") proc.kill("SIGTERM");
  }
  const world = children.find((c) => c.name === "world")?.proc;
  if (world && world.exitCode === null) {
    world.kill("SIGTERM");
    world.on("exit", () => process.exit(0));
    setTimeout(() => process.exit(0), 8000).unref();
  } else process.exit(0);
}
process.on("SIGINT", stopAll);
process.on("SIGTERM", stopAll);

async function main(): Promise<void> {
  // ── Refuse to double up (the dev server and a second one share .next) ──
  if (await portOpen(WEB_PORT)) {
    say(`port ${WEB_PORT} is already in use — stop the running dev server first (it would share .next with this one)`);
    process.exit(1);
  }
  if (await portOpen(WORLD_PORT)) {
    say(`port ${WORLD_PORT} is already in use — stop the running world service first`);
    process.exit(1);
  }

  // ── 1. Postgres ──
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) {
    say("DATABASE_URL is not set in .env.local");
    process.exit(1);
  }
  const reach = async () => {
    const c = new Client({ connectionString: dbUrl });
    await c.connect();
    await c.end();
    return true;
  };
  let dbUp = await reach().catch(() => false);
  if (!dbUp && /localhost:5439|127\.0\.0\.1:5439/.test(dbUrl) && fs.existsSync(PG_DATA)) {
    say("starting the local Postgres…");
    spawnSync(`${PG_BIN}/pg_ctl`, ["-D", PG_DATA, "-o", "-p 5439 -k /tmp", "-l", path.join(PG_DATA, "log.txt"), "start"], { stdio: "ignore" });
    dbUp = await waitFor("Postgres", reach, 15_000);
  }
  check("Postgres", dbUp, dbUp ? dbUrl.replace(/\/\/[^@]*@/, "//") : "not reachable");
  if (!dbUp) process.exit(1);

  // ── 2. Migrations ──
  const mig = spawnSync("pnpm", ["-s", "db:migrate"], { cwd: ROOT, encoding: "utf8" });
  check("migrations", mig.status === 0, (mig.stdout || mig.stderr).trim().split("\n").pop() ?? "");
  if (mig.status !== 0) process.exit(1);

  // ── Local secrets ──
  const secret = ensureEnv("WORLD_SERVICE_SECRET", () => randomBytes(24).toString("hex"), "Shared secret between the web app and the world service.");
  ensureEnv("BOT_ADMIN_SECRET", () => randomBytes(24).toString("hex"), "Secret for the local bot server's admin API (/admin/bots).");
  if (!process.env.WOE_OPERATOR_KEY) {
    // The bots need an operator key; mint one straight into the database.
    const { createOperator } = await import("../lib/server/operators");
    const { mintKey } = await import("../lib/server/apiKeys");
    const op = await createOperator("local bots", 200);
    const { secret: key } = await mintKey({ kind: "operator", operatorId: op.id, label: "local bots" });
    ensureEnv("WOE_OPERATOR_KEY", () => key, "Operator key for the local bot server (minted by pnpm dev:all).");
  }

  // ── 3. World service ──
  run("world", "pnpm", ["-s", "world-service"], {
    WORLD_SERVICE_URL: undefined, // never in the service's own env
    WORLD_SERVICE_PORT: String(WORLD_PORT),
    WORLD_SERVICE_SECRET: secret,
  });
  const worldUp = await waitFor("the world service", httpOk(`http://localhost:${WORLD_PORT}/health`));
  let worldDetail = "not answering";
  if (worldUp) {
    const h = (await (await fetch(`http://localhost:${WORLD_PORT}/health`)).json()) as { worldId: string | null; tick: number; players: number };
    worldDetail = `:${WORLD_PORT} · ${h.worldId ?? "no age open"} · tick ${h.tick} · ${h.players} empires`;
  }
  check("world service", worldUp, worldDetail);
  if (!worldUp) return stopAll();

  // ── 4. Web ──
  const webEnv = {
    WORLD_SERVICE_URL: `http://localhost:${WORLD_PORT}`,
    WORLD_SERVICE_SECRET: secret,
    BOT_SERVER_URL: `http://localhost:${process.env.BOT_ADMIN_PORT ?? 8790}`, // /admin/bots
  };
  run("web", "pnpm", ["-s", "exec", "next", "dev", "--turbo", "-p", String(WEB_PORT)], webEnv);
  const webUp = await waitFor("the web app", httpOk(`http://localhost:${WEB_PORT}/login`), 180_000);
  check("web app", webUp, webUp ? `http://localhost:${WEB_PORT}` : "not answering");
  const authUp = webUp && (await httpOk(`http://localhost:${WEB_PORT}/api/auth/get-session`)().catch(() => false));
  check("sign-in (Better Auth)", Boolean(authUp), authUp ? "answering" : "not answering");
  const google = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  check("Google sign-in", google, google ? "configured" : "GOOGLE_CLIENT_ID / SECRET missing — guests only");

  // ── 5. Bots ──
  run("bots", "pnpm", ["-s", "bots"], { WOE_GAME_URL: `http://localhost:${WEB_PORT}`, OPENROUTER_API_KEY: "" });
  const botsUp = await waitFor("the bot server", () => portOpen(Number(process.env.BOT_ADMIN_PORT ?? 8790)), 30_000);
  check("bot server", botsUp, botsUp ? "running (rule-based)" : "did not start — see [bots] lines");
  const health = webUp ? await fetch(`http://localhost:${WEB_PORT}/api/health`).then((r) => r.json()).catch(() => null) : null;
  check("web health", Boolean(health?.ok), health ? `database ${health.database}` : "no answer");
  check("Turnstile", Boolean(process.env.TURNSTILE_SITE_KEY), process.env.TURNSTILE_SITE_KEY ? "bot check on guest founding" : "off (no keys)");

  // ── Summary ──
  const bad = results.filter(([, ok]) => !ok);
  console.log("");
  say(bad.length ? `${bad.length} check(s) need attention (above).` : "all running.");
  say(`game: http://localhost:${WEB_PORT}   admin: http://localhost:${WEB_PORT}/admin   Ctrl-C stops everything`);
}

main().catch((e) => {
  console.error(e);
  stopAll();
});
