// The database: plain Postgres on DATABASE_URL (Railway, or a local Postgres).
//
// Server code reads and writes through `db().from(table)`, a small query
// builder with the same chain the code used on Supabase (select / insert /
// upsert / update / delete, eq / in / lt / gte / contains / overlaps / like /
// is, order / limit / range, single / maybeSingle). It resolves to
// `{ data, error }` and never throws for a database error, so callers keep
// checking `error` as before. Unset DATABASE_URL = no database: callers fall
// back to the dev file store.
//
// Column types are read from the schema once, so JSON columns get JSON and
// text[] columns get arrays without every caller saying which is which.

import { Pool, types } from "pg";

// int8 as a number (world_logs.n, identity ids); timestamps as ISO strings.
types.setTypeParser(20, (v) => Number(v));
const iso = (v: string) => new Date(v.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00")).toISOString();
types.setTypeParser(1184, iso); // timestamptz
types.setTypeParser(1114, (v) => iso(v + "+00")); // timestamp (UTC)

export interface DbError {
  message: string;
  code?: string;
}
export interface DbResult<T = any> {
  data: T;
  error: DbError | null;
}

type Row = Record<string, unknown>;
interface Column {
  json: boolean;
}
interface Schema {
  columns: Map<string, Map<string, Column>>;
  primaryKeys: Map<string, string[]>;
}

const g = globalThis as unknown as { __woePool?: Pool; __woeSchema?: Promise<Schema> };

export function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL || undefined;
}

function pool(): Pool | null {
  const url = databaseUrl();
  if (!url) return null;
  if (!g.__woePool) {
    g.__woePool = new Pool({ connectionString: url, max: Number(process.env.DATABASE_POOL_MAX ?? 10) });
    g.__woePool.on("error", (e) => console.error("[db] idle client error:", e.message));
  }
  return g.__woePool;
}

async function loadSchema(p: Pool): Promise<Schema> {
  const cols = await p.query<{ table_name: string; column_name: string; udt_name: string }>(
    `select table_name, column_name, udt_name from information_schema.columns where table_schema = 'public'`,
  );
  const pks = await p.query<{ table_name: string; column_name: string }>(
    `select tc.table_name, kcu.column_name
       from information_schema.table_constraints tc
       join information_schema.key_column_usage kcu
         on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema
      where tc.table_schema = 'public' and tc.constraint_type = 'PRIMARY KEY'
      order by kcu.ordinal_position`,
  );
  const columns = new Map<string, Map<string, Column>>();
  for (const c of cols.rows) {
    if (!columns.has(c.table_name)) columns.set(c.table_name, new Map());
    columns.get(c.table_name)!.set(c.column_name, { json: c.udt_name === "json" || c.udt_name === "jsonb" });
  }
  const primaryKeys = new Map<string, string[]>();
  for (const k of pks.rows) primaryKeys.set(k.table_name, [...(primaryKeys.get(k.table_name) ?? []), k.column_name]);
  return { columns, primaryKeys };
}

function schema(p: Pool): Promise<Schema> {
  if (!g.__woeSchema) g.__woeSchema = loadSchema(p).catch((e) => {
    g.__woeSchema = undefined;
    throw e;
  });
  return g.__woeSchema;
}

/** Forget the cached schema (after running migrations in the same process). */
export function resetSchemaCache(): void {
  g.__woeSchema = undefined;
}

const IDENT = /^[a-z_][a-z0-9_]*$/;
function ident(name: string): string {
  if (!IDENT.test(name)) throw new Error(`bad identifier: ${name}`);
  return `"${name}"`;
}
function columnList(cols: string): string {
  if (cols.trim() === "*") return "*";
  return cols.split(",").map((c) => ident(c.trim())).join(", ");
}

type Op = "=" | "<" | "<=" | ">" | ">=" | "like" | "is" | "in" | "@>" | "&&";

export class Query<T = any> implements PromiseLike<DbResult<T>> {
  private kind: "select" | "insert" | "upsert" | "update" | "delete" = "select";
  private cols = "*";
  private returning: string | null = null;
  private rows: Row[] = [];
  private patch: Row = {};
  private where: [string, Op, unknown][] = [];
  private orders: [string, boolean][] = [];
  private lim?: number;
  private off?: number;
  private one: "single" | "maybe" | null = null;
  private conflict?: string[];
  private ignoreDuplicates = false;

  constructor(
    private readonly p: Pool,
    private readonly table: string,
  ) {}

  select(cols = "*"): Query<any> {
    if (this.kind === "select") this.cols = cols;
    else this.returning = cols;
    return this;
  }
  insert(values: object | object[]): Query<any> {
    this.kind = "insert";
    this.rows = (Array.isArray(values) ? values : [values]) as Row[];
    return this;
  }
  upsert(values: object | object[], opts: { onConflict?: string; ignoreDuplicates?: boolean } = {}): Query<any> {
    this.kind = "upsert";
    this.rows = (Array.isArray(values) ? values : [values]) as Row[];
    if (opts.onConflict) this.conflict = opts.onConflict.split(",").map((c) => c.trim());
    this.ignoreDuplicates = Boolean(opts.ignoreDuplicates);
    return this;
  }
  update(values: object): Query<any> {
    this.kind = "update";
    this.patch = values as Row;
    return this;
  }
  delete(): Query<any> {
    this.kind = "delete";
    return this;
  }

  eq(col: string, v: unknown) { this.where.push([col, "=", v]); return this; }
  lt(col: string, v: unknown) { this.where.push([col, "<", v]); return this; }
  lte(col: string, v: unknown) { this.where.push([col, "<=", v]); return this; }
  gt(col: string, v: unknown) { this.where.push([col, ">", v]); return this; }
  gte(col: string, v: unknown) { this.where.push([col, ">=", v]); return this; }
  like(col: string, v: string) { this.where.push([col, "like", v]); return this; }
  is(col: string, v: null) { this.where.push([col, "is", v]); return this; }
  in(col: string, vs: unknown[]) { this.where.push([col, "in", vs]); return this; }
  /** Array column holds every one of `vs`. */
  contains(col: string, vs: unknown[]) { this.where.push([col, "@>", vs]); return this; }
  /** Array column holds any of `vs`. */
  overlaps(col: string, vs: unknown[]) { this.where.push([col, "&&", vs]); return this; }

  order(col: string, opts: { ascending?: boolean } = {}) {
    this.orders.push([col, opts.ascending !== false]);
    return this;
  }
  limit(n: number) { this.lim = n; return this; }
  /** Rows `from` to `to`, inclusive, as Supabase counts them. */
  range(from: number, to: number) { this.off = from; this.lim = to - from + 1; return this; }
  single() { this.one = "single"; return this; }
  maybeSingle() { this.one = "maybe"; return this; }

  then<A = DbResult<T>, B = never>(
    ok?: ((v: DbResult<T>) => A | PromiseLike<A>) | null,
    fail?: ((e: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return this.run().then(ok, fail);
  }

  private async run(): Promise<DbResult<T>> {
    try {
      const s = await schema(this.p);
      const cols = s.columns.get(this.table);
      if (!cols) throw Object.assign(new Error(`no such table: ${this.table}`), { code: "42P01" });
      const params: unknown[] = [];
      const param = (col: string, v: unknown): string => {
        params.push(v !== null && v !== undefined && cols.get(col)?.json ? JSON.stringify(v) : v);
        return `$${params.length}`;
      };
      const whereSql = (): string => {
        if (!this.where.length) return "";
        const parts = this.where.map(([c, op, v]) => {
          const col = ident(c);
          if (op === "is") return `${col} is null`;
          if (op === "in") { params.push(v); return `${col} = any($${params.length})`; }
          if (op === "@>" || op === "&&") { params.push(v); return `${col} ${op} $${params.length}`; }
          return `${col} ${op} ${param(c, v)}`;
        });
        return ` where ${parts.join(" and ")}`;
      };
      const t = ident(this.table);
      let text: string;

      if (this.kind === "select") {
        text = `select ${columnList(this.cols)} from ${t}${whereSql()}`;
        if (this.orders.length) text += ` order by ${this.orders.map(([c, a]) => `${ident(c)} ${a ? "asc" : "desc"}`).join(", ")}`;
        if (this.lim !== undefined) text += ` limit ${Math.max(0, Math.floor(this.lim))}`;
        if (this.off !== undefined) text += ` offset ${Math.max(0, Math.floor(this.off))}`;
      } else if (this.kind === "insert" || this.kind === "upsert") {
        if (!this.rows.length) return { data: (this.returning ? [] : null) as T, error: null };
        const names = [...new Set(this.rows.flatMap((r) => Object.keys(r)))];
        const values = this.rows.map(
          (r) => `(${names.map((n) => (r[n] === undefined ? "default" : param(n, r[n]))).join(", ")})`,
        );
        text = `insert into ${t} (${names.map(ident).join(", ")}) values ${values.join(", ")}`;
        if (this.kind === "upsert") {
          const key = this.conflict ?? s.primaryKeys.get(this.table) ?? [];
          if (!key.length) throw new Error(`upsert on ${this.table}: no conflict key`);
          const rest = names.filter((n) => !key.includes(n));
          text += ` on conflict (${key.map(ident).join(", ")}) `;
          text += this.ignoreDuplicates || !rest.length
            ? "do nothing"
            : `do update set ${rest.map((n) => `${ident(n)} = excluded.${ident(n)}`).join(", ")}`;
        }
      } else if (this.kind === "update") {
        const names = Object.keys(this.patch).filter((n) => this.patch[n] !== undefined);
        text = `update ${t} set ${names.map((n) => `${ident(n)} = ${param(n, this.patch[n])}`).join(", ")}${whereSql()}`;
      } else {
        text = `delete from ${t}${whereSql()}`;
      }
      if (this.kind !== "select" && this.returning) text += ` returning ${columnList(this.returning)}`;

      const res = await this.p.query(text, params);
      const rows = res.rows as unknown[];
      if (this.kind !== "select" && !this.returning) return { data: null as T, error: null };
      if (this.one) {
        if (rows.length > 1) return { data: null as T, error: { message: "more than one row", code: "PGRST116" } };
        if (!rows.length) {
          return this.one === "maybe"
            ? { data: null as T, error: null }
            : { data: null as T, error: { message: "no rows", code: "PGRST116" } };
        }
        return { data: rows[0] as T, error: null };
      }
      return { data: rows as T, error: null };
    } catch (e) {
      const err = e as { message?: string; code?: string };
      return { data: null as T, error: { message: err.message ?? String(e), code: err.code } };
    }
  }
}

export interface Db {
  from(table: string): Query;
  /** Raw SQL, for the few places a chain does not fit (migrations, admin). */
  query<R extends Row = Row>(text: string, params?: unknown[]): Promise<R[]>;
}

/** The database, or null when DATABASE_URL is unset (dev file store). */
export function db(): Db | null {
  const p = pool();
  if (!p) return null;
  return {
    from: (table) => new Query(p, table),
    query: async (text, params) => (await p.query(text, params)).rows,
  };
}

export function dbEnabled(): boolean {
  return Boolean(databaseUrl());
}
