"use server";

// The AI rulers' room of the Crown Chamber. Gated by the SAME admin session as
// the rest of the console; every action re-verifies it. Nothing here touches
// the world: a bot's character, kind and schedule live on the bot server, and
// these actions are requests to it (lib/server/botServer.ts).

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isAdmin } from "@/lib/server/admin";
import { deleteSharedLesson, loginBotNow, retireBot, setBotCharacter, setBotKind } from "@/lib/server/botServer";
import type { Character } from "@/bots/types";

const UNREACHABLE = "The bot server did not accept that. Is it running, and is BOT_ADMIN_SECRET the same on both sides?";

const back = (msg: string, ok: boolean, botId?: string): never => {
  const q = new URLSearchParams({ [ok ? "ok" : "err"]: msg });
  if (botId) q.set("bot", botId);
  return redirect(`/admin/bots?${q.toString()}`);
};

async function requireAdmin(): Promise<void> {
  if (!(await isAdmin())) redirect("/admin");
}

const NUMERIC = ["grudgeHelpAt", "grudgeRetaliateAt", "grudgeForgiveDays", "clanmateOneIn", "allyOneIn", "giftShare", "depositShare"] as const;

export async function botSaveCharacter(formData: FormData): Promise<void> {
  await requireAdmin();
  const botId = String(formData.get("botId") ?? "");
  if (!botId) back("No such bot.", false);
  // Only what the form carried is sent; the bot server clamps each field and
  // keeps the old value for anything missing or not a number.
  const patch: Record<string, unknown> = {};
  const temper = formData.get("temper");
  if (typeof temper === "string" && temper) patch.temper = temper;
  const voice = formData.get("voice");
  if (typeof voice === "string" && voice.trim()) patch.voice = voice;
  for (const key of NUMERIC) {
    const raw = formData.get(key);
    if (typeof raw === "string" && raw.trim() !== "") patch[key] = Number(raw);
  }
  // Attacks a day travel as two fields and are stored as one pair: [goal, ceiling].
  const goal = formData.get("attacksGoal");
  const ceiling = formData.get("attacksCeiling");
  if (typeof goal === "string" && typeof ceiling === "string" && goal.trim() !== "" && ceiling.trim() !== "") {
    patch.attacksPerDay = [Number(goal), Number(ceiling)];
  }
  const saved = await setBotCharacter(botId, patch as Partial<Character>);
  revalidatePath("/admin/bots");
  if (!saved) back(UNREACHABLE, false, botId);
  back(`${saved!.name}'s character is saved.`, true, botId);
}

export async function botSetKind(formData: FormData): Promise<void> {
  await requireAdmin();
  const botId = String(formData.get("botId") ?? "");
  const kind = String(formData.get("kind") ?? "");
  if (kind !== "playbook" && kind !== "guide") back("A bot is a playbook agent or a guide agent.", false, botId);
  const saved = await setBotKind(botId, kind as "playbook" | "guide");
  revalidatePath("/admin/bots");
  if (!saved) back(UNREACHABLE, false, botId);
  back(`${saved!.name} is now a ${kind} agent.`, true, botId);
}

export async function botLoginNow(formData: FormData): Promise<void> {
  await requireAdmin();
  const botId = String(formData.get("botId") ?? "");
  const saved = await loginBotNow(botId);
  revalidatePath("/admin/bots");
  if (!saved) back(UNREACHABLE, false, botId);
  back(`${saved!.name} is due now; it logs in within half a minute.`, true, botId);
}

export async function botRetire(formData: FormData): Promise<void> {
  await requireAdmin();
  const botId = String(formData.get("botId") ?? "");
  const saved = await retireBot(botId);
  revalidatePath("/admin/bots");
  if (!saved) back(UNREACHABLE, false, botId);
  back(`${saved!.name} is retired. Its empire stands unmanned until the age ends.`, true, botId);
}

export async function botDeleteLesson(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = Number(formData.get("lessonId"));
  const done = Number.isInteger(id) && (await deleteSharedLesson(id));
  revalidatePath("/admin/bots");
  if (!done) back(UNREACHABLE, false);
  back("That lesson is struck from the shared pool.", true);
}
