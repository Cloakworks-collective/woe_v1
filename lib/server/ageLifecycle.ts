// Opening, ending and deleting an age (spec/ages.md §12). The admin console's
// buttons call these; they are kept apart from the console so they can be
// tested without it.
//
//   open    a draft becomes the open age: its ruleset frozen, a new empty world
//           written under its own row. Refused while another age is open.
//   end     the open age stops (the world freezes, as on a win) and is sealed
//           into the Annals — unless it is a beta, which is never sealed.
//   delete  an age is removed as if it had not happened: its world, its battle
//           reports, its rules and amendments, its Annals page, its spectator
//           snapshots. Accounts, sign-ins, keys and operators are untouched.

import { applyRules, normalizeRules } from "../constants/rules";
import {
  getAge,
  listAges,
  markEnded,
  markOpen,
  removeAge,
  type Age,
} from "./ages";
import { pushChronicle, readChronicle, deleteWorldRow, getDb, invalidateWorldCache, saveWorld, setActiveWorld } from "./store";
import { commitWithRetry, sealAge, seedWorld, withServiceHeld } from "./world";
import { BOT_PLAN, NEWCOMER_SHIELD_HOURS } from "../constants";

/** The world row a newly opened age writes to. */
export const worldIdFor = (age: Age) => `world-${age.id}`;

async function openAgeHeld(id: string): Promise<Age> {
  const age = await getAge(id);
  if (!age) throw new Error("No such age.");
  if (age.status !== "draft") throw new Error("Only a draft can be opened.");
  const open = (await listAges({ fresh: true })).find((a) => a.status === "open");
  if (open) throw new Error(`${open.name} is still open. End it first.`);

  // The new age's rules first: the opening words quote them.
  const values = normalizeRules(age.rules);
  applyRules(values, `${age.id}:v${age.rulesVersion}`);

  const world = seedWorld();
  world.meta.ageId = age.id;
  world.meta.eraNumber = age.number;
  world.meta.eraName = age.name;
  if (age.beta) world.meta.beta = true;
  // The bot server founds AI rulers to this plan; the admin may still adjust it
  // while the age runs (the AI rulers card on /admin).
  world.meta.botPlan = { ...BOT_PLAN };
  world.outbox = []; // the age opens with its own line, not the seed's
  pushChronicle(
    world,
    "crown",
    `🌅 ${age.name} dawns${age.beta ? " — a beta age, free, and not written into the Annals" : ""}. Every ruler founds under a ${NEWCOMER_SHIELD_HOURS}-hour shield.`,
  );

  const worldId = worldIdFor(age);
  setActiveWorld(worldId);
  await saveWorld(world); // untagged: inserts the new row
  const opened = await markOpen(age, worldId);
  invalidateWorldCache();
  return opened;
}

/** End the open age: freeze its world and seal it. Returns the ended age. */
async function endAgeHeld(id: string): Promise<Age> {
  const age = await getAge(id);
  if (!age || age.status !== "open") throw new Error("Only the open age can be ended.");
  setActiveWorld(age.worldId!);
  const ended = await commitWithRetry((world) => {
    world.meta.endedAt = new Date().toISOString();
    pushChronicle(
      world,
      "crown",
      age.beta
        ? `📜 ${age.name} is over. It was a beta, and it leaves no page in the Annals.`
        : `📜 ${age.name} ends${world.meta.winner ? `, won by ${world.meta.winner.name}` : ""}. Its history is sealed into the Annals.`,
    );
    return { result: world, dirty: true };
  });
  // Sealed from the committed world, with its chronicle read from the log table.
  const annals = sealAge(ended, await readChronicle(ended));
  await markEnded(age, annals);
  return (await getAge(id))!;
}

/** Remove an age and everything that belongs only to it. */
async function deleteAgeHeld(id: string): Promise<void> {
  const age = await getAge(id);
  if (!age) throw new Error("No such age.");
  if (age.worldId) await deleteWorldRow(age.worldId);
  const sb = getDb();
  if (sb && age.status !== "draft") {
    // Spectator snapshots are kept by era number and name.
    await sb.from("spectator_snapshots").delete().eq("era_number", age.number).eq("era_name", age.name);
  }
  await removeAge(id);
  invalidateWorldCache();
}

// Under the world service these write the database directly, so the service
// is held (saved and paused) for each and reloads afterwards.
export const openAge = (id: string): Promise<Age> => withServiceHeld(() => openAgeHeld(id));
export const endAge = (id: string): Promise<Age> => withServiceHeld(() => endAgeHeld(id));
export const deleteAge = (id: string): Promise<void> => withServiceHeld(() => deleteAgeHeld(id));
