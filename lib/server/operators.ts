// Operators — who may found agent (bot) empires (spec/auth.md §5).
//
// An operator is not an account and cannot play. It holds one key, held by a
// bot server, that founds, lists and retires that operator's bots. Revoking an
// operator disables every bot it founded, and it does so with no fan-out:
// nothing is copied onto the bots, their keys are simply checked against this
// row at use (identity.ts).

import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { getSupabaseClient } from "./store";

export interface Operator {
  id: string;
  label: string;
  botCap: number;
  createdAt: string;
  revokedAt?: string;
}

const FILE = () => path.join(process.cwd(), "data", "operators.json");
const g = globalThis as unknown as { __woeOperators?: Operator[] };

function readFile(): Operator[] {
  if (g.__woeOperators) return g.__woeOperators;
  try {
    g.__woeOperators = JSON.parse(fs.readFileSync(FILE(), "utf8")) as Operator[];
  } catch {
    g.__woeOperators = [];
  }
  return g.__woeOperators;
}

function writeFile(ops: Operator[]): void {
  g.__woeOperators = ops;
  fs.mkdirSync(path.dirname(FILE()), { recursive: true });
  fs.writeFileSync(FILE() + ".tmp", JSON.stringify(ops, null, 2));
  fs.renameSync(FILE() + ".tmp", FILE());
}

type Row = Record<string, unknown>;
const fromRow = (r: Row): Operator => ({
  id: String(r.id),
  label: String(r.label),
  botCap: Number(r.bot_cap ?? 20),
  createdAt: String(r.created_at),
  revokedAt: (r.revoked_at as string) ?? undefined,
});

export async function findOperator(id: string): Promise<Operator | null> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from("operators").select("*").eq("id", id).maybeSingle();
    if (error) throw new Error(`operators: ${error.message}`);
    return data ? fromRow(data) : null;
  }
  return readFile().find((o) => o.id === id) ?? null;
}

/** True while the operator exists and has not been revoked. */
export async function operatorIsLive(id: string): Promise<boolean> {
  const op = await findOperator(id);
  return Boolean(op && !op.revokedAt);
}

export async function listOperators(): Promise<Operator[]> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from("operators").select("*").order("created_at", { ascending: false });
    if (error) throw new Error(`operators: ${error.message}`);
    return (data ?? []).map(fromRow);
  }
  return [...readFile()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createOperator(label: string, botCap = 20): Promise<Operator> {
  const sb = getSupabaseClient();
  if (sb) {
    const { data, error } = await sb.from("operators").insert({ label, bot_cap: botCap }).select("*").single();
    if (error) throw new Error(`operators: ${error.message}`);
    return fromRow(data);
  }
  const op: Operator = { id: randomUUID(), label, botCap, createdAt: new Date().toISOString() };
  writeFile([...readFile(), op]);
  return op;
}

export async function revokeOperator(id: string): Promise<void> {
  const now = new Date().toISOString();
  const sb = getSupabaseClient();
  if (sb) {
    const { error } = await sb.from("operators").update({ revoked_at: now }).eq("id", id);
    if (error) throw new Error(`operators: ${error.message}`);
    return;
  }
  const ops = readFile();
  for (const o of ops) if (o.id === id) o.revokedAt = now;
  writeFile(ops);
}
