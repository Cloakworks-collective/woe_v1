// `pnpm dev:stop` / `pnpm dev:start` — park the Railway Development
// environment when nobody is testing, and bring it back.
//
// Stop removes each service's running deployment (bots and web first, the
// world service after them so it saves on its way out, Postgres last). Data
// stays: the database volume and the world service's volume are kept.
// Start deploys each service again from its connected branch (`dev`),
// Postgres first. Needs `railway login` on this machine.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";

const PROJECT = "def0e21e-bcd3-4915-a2fa-01cb82d7a726";
const ENVIRONMENT = "0445de78-e46d-4ef2-aaf5-5dc7042c96ea"; // Development
const SERVICES = {
  Postgres: "8310ae80-9b2a-4343-8975-b3c69ce475f8",
  world: "fe33d86d-1991-42ae-89fb-c527f5d333a6",
  web: "575f3216-9235-4bd3-90ef-708c276576ae",
  bots: "73e956e6-29ec-4548-b6e6-0902fcc7438f",
} as const;
type Name = keyof typeof SERVICES;

const token = (): string => JSON.parse(fs.readFileSync(`${os.homedir()}/.railway/config.json`, "utf8")).user.accessToken;

async function gql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch("https://backboard.railway.com/graphql/v2", {
    method: "POST",
    headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const body = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (body.errors?.length) throw new Error(body.errors.map((e) => e.message).join("; "));
  return body.data!;
}

async function latestStatus(name: Name): Promise<string> {
  const d = await gql<{ deployments: { edges: { node: { status: string } }[] } }>(
    `query($p:String!,$e:String!,$s:String!){ deployments(first:1, input:{projectId:$p, environmentId:$e, serviceId:$s}){ edges { node { status } } } }`,
    { p: PROJECT, e: ENVIRONMENT, s: SERVICES[name] },
  );
  return d.deployments.edges[0]?.node.status ?? "NONE";
}

async function waitFor(name: Name, done: (s: string) => boolean, ms = 600_000): Promise<string> {
  const until = Date.now() + ms;
  let s = await latestStatus(name);
  while (!done(s) && Date.now() < until) {
    await new Promise((r) => setTimeout(r, 5000));
    s = await latestStatus(name);
  }
  return s;
}

async function stop(): Promise<void> {
  for (const name of ["bots", "web", "world", "Postgres"] as Name[]) {
    if ((await latestStatus(name)) !== "SUCCESS") {
      console.log(`${name}: not running`);
      continue;
    }
    execFileSync("railway", ["down", "--service", name, "--environment", ENVIRONMENT, "--yes"], { stdio: "ignore" });
    const s = await waitFor(name, (x) => x === "REMOVED", 120_000);
    console.log(`${name}: ${s === "REMOVED" ? "stopped" : `still ${s}`}`);
  }
  console.log("Development is stopped. Data is kept. `pnpm dev:start` brings it back.");
}

async function start(): Promise<void> {
  for (const name of ["Postgres", "world", "web", "bots"] as Name[]) {
    if ((await latestStatus(name)) === "SUCCESS") {
      console.log(`${name}: already running`);
      continue;
    }
    await gql(`mutation($s:String!,$e:String!){ serviceInstanceDeployV2(serviceId:$s, environmentId:$e) }`, {
      s: SERVICES[name],
      e: ENVIRONMENT,
    });
    // Each waits for the one before: the world service needs the database,
    // the web app the world service, the bots the web app.
    const s = await waitFor(name, (x) => ["SUCCESS", "FAILED", "CRASHED"].includes(x));
    console.log(`${name}: ${s === "SUCCESS" ? "running" : s}`);
    if (s !== "SUCCESS") throw new Error(`${name} did not start (${s}) — see its logs in Railway`);
  }
  console.log("Development is running: https://dev.warofempires.xyz");
}

const cmd = process.argv[2];
(cmd === "stop" ? stop() : cmd === "start" ? start() : Promise.reject(new Error("usage: devEnv.ts stop|start"))).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
