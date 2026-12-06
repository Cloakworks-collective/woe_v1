"use server";

// The admin's side of ages (spec/ages.md §12): drafts, the knobs, opening,
// amending a running age, ending, deleting. Every action checks the admin
// session first and answers with a redirect carrying ?ok= or ?err=.

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isAdmin } from "@/lib/server/admin";
import {
  amendAge,
  createDraft,
  getAge,
  listAges,
  saveDraft,
} from "@/lib/server/ages";
import { deleteAge, endAge, openAge } from "@/lib/server/ageLifecycle";
import {
  DEFAULT_RULES,
  OPENING_RULES,
  RULESET_SCHEMA,
  checkRules,
  normalizeRules,
  ruleNames,
  type RuleValues,
} from "@/lib/constants/rules";

async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) redirect("/admin");
}

const go = (path: string, msg: string, ok = true): never =>
  redirect(`${path}${path.includes("?") ? "&" : "?"}${ok ? "ok" : "err"}=${encodeURIComponent(msg)}`);

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Start a draft: a name, beta or not, and the rules it starts from. */
export async function adminAgeCreateDraft(formData: FormData): Promise<void> {
  await requireAdmin();
  const name = String(formData.get("name") ?? "").trim();
  const beta = formData.get("beta") === "on";
  const fromId = String(formData.get("from") ?? "defaults");
  if (name.length < 3) go("/admin/ages", "Give the age a name of three letters or more.", false);
  const from = fromId === "defaults" ? undefined : await getAge(fromId);
  const age = await createDraft({ name, beta, from });
  redirect(`/admin/ages/${age.id}?step=opening`);
}

/** A draft's name and beta mark. */
export async function adminAgeRename(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const age = await getAge(id);
  const name = String(formData.get("name") ?? "").trim();
  if (!age || age.status !== "draft") go("/admin/ages", "Only a draft can be renamed.", false);
  if (name.length < 3) go(`/admin/ages/${id}?step=name`, "Give the age a name of three letters or more.", false);
  age!.name = name;
  age!.beta = formData.get("beta") === "on";
  if (age!.beta) age!.number = 0;
  else if (age!.number === 0) age!.number = Math.max(0, ...(await listAges()).filter((a) => !a.beta).map((a) => a.number)) + 1;
  await saveDraft(age!);
  go(`/admin/ages/${id}?step=opening`, "Saved.");
}

/**
 * Read the knob fields a form sent (`r:NAME`): a number for a single-number
 * rule, JSON for a table. Returns the values, or the problems.
 */
function readKnobs(formData: FormData): { values: RuleValues; problems: string[] } {
  const values: RuleValues = {};
  const problems: string[] = [];
  const names = new Set(ruleNames());
  for (const [key, raw] of formData.entries()) {
    if (!key.startsWith("r:")) continue;
    const name = key.slice(2);
    if (!names.has(name)) continue;
    const text = String(raw).trim();
    if (typeof DEFAULT_RULES[name] === "number") {
      const n = Number(text);
      if (text === "" || !Number.isFinite(n)) problems.push(`${name}: not a number`);
      else values[name] = n;
    } else {
      try {
        values[name] = JSON.parse(text);
      } catch {
        problems.push(`${name}: not valid JSON`);
      }
    }
  }
  problems.push(...checkRules(values));
  return { values, problems };
}

/** Save one area of knobs: into a draft, or as an amendment to the open age. */
export async function adminAgeSaveKnobs(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const back = String(formData.get("back") ?? `/admin/ages/${id}`);
  const age = await getAge(id);
  if (!age) go("/admin/ages", "No such age.", false);
  const { values, problems } = readKnobs(formData);
  if (problems.length) go(back, problems.slice(0, 3).join("; "), false);

  if (age!.status === "draft") {
    const merged = { ...normalizeRules(age!.rules), ...values };
    age!.rules = { schema: RULESET_SCHEMA, values: merged };
    await saveDraft(age!);
    go(back, "Saved.");
  }
  if (age!.status === "open") {
    for (const n of Object.keys(values)) if (OPENING_RULES.has(n)) delete values[n];
    try {
      const a = await amendAge(id, values, String(formData.get("reason") ?? ""));
      revalidatePath("/", "layout");
      go(back, `Amended: ${a.changes.length} value${a.changes.length === 1 ? "" : "s"} changed. In force now.`);
    } catch (e) {
      if (isRedirect(e)) throw e;
      go(back, message(e), false);
    }
  }
  go(back, "An ended age's rules cannot change.", false);
}

/** Put one rule of a draft back to the default. */
export async function adminAgeResetKnob(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "");
  const back = String(formData.get("back") ?? `/admin/ages/${id}`);
  const age = await getAge(id);
  if (!age || age.status !== "draft") go(back, "Only a draft's rules can be reset this way.", false);
  const values = normalizeRules(age!.rules);
  if (name in DEFAULT_RULES) values[name] = structuredClone(DEFAULT_RULES[name]);
  age!.rules = { schema: RULESET_SCHEMA, values };
  await saveDraft(age!);
  go(back, `${name} is back to its default.`);
}

export async function adminAgeOpen(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (formData.get("confirm") !== "on") go(`/admin/ages/${id}?step=open`, "Tick the box to confirm.", false);
  try {
    const age = await openAge(id);
    revalidatePath("/", "layout");
    go("/admin/ages", `${age.name} is open. Its rules are frozen; change them only as amendments.`);
  } catch (e) {
    if (isRedirect(e)) throw e;
    go(`/admin/ages/${id}?step=open`, message(e), false);
  }
}

export async function adminAgeEnd(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (formData.get("confirm") !== "on") go("/admin/ages", "Tick the box to confirm ending the age.", false);
  try {
    const age = await endAge(id);
    revalidatePath("/", "layout");
    go("/admin/ages", age.beta ? `${age.name} is over. A beta leaves no page in the Annals.` : `${age.name} is ended and sealed into the Annals.`);
  } catch (e) {
    if (isRedirect(e)) throw e;
    go("/admin/ages", message(e), false);
  }
}

/** The last of three steps: the age's name, typed out. */
export async function adminAgeDelete(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const age = await getAge(id);
  if (!age) go("/admin/ages", "No such age.", false);
  const typed = String(formData.get("typed") ?? "").trim();
  if (typed !== age!.name) go(`/admin/ages/${id}/delete?step=3`, "The name does not match. Nothing was deleted.", false);
  try {
    await deleteAge(id);
    revalidatePath("/", "layout");
    go("/admin/ages", `${age!.name} is deleted.`);
  } catch (e) {
    if (isRedirect(e)) throw e;
    go("/admin/ages", message(e), false);
  }
}

/** next/navigation's redirect throws; let it through any catch. */
function isRedirect(e: unknown): boolean {
  return typeof e === "object" && e !== null && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT");
}
