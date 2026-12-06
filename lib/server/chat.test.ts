import { describe, expect, it } from "vitest";
import { CHAT, TURNS_PER_DAY } from "../constants";
import { MESSAGE_DAYS, pushMessage, readChannel, readLetters, type World } from "./store";
import { messagesOf } from "../testing/logs";

function world(): World {
  return { meta: { tickNumber: 1 } } as unknown as World;
}

function say(w: World, channel: string, body: string): void {
  pushMessage(w, { id: body, channel, authorId: "a", authorName: "A", body, tick: 1 });
}

// Messages are kept for the age in the log table; a hall SHOWS its newest
// CHAT.CLAN_HISTORY, oldest first.
describe("the clan hall shows its newest messages", () => {
  it("reads the last CLAN_HISTORY messages of a clan channel, in postal order", async () => {
    const w = world();
    const over = CHAT.CLAN_HISTORY + 50;
    for (let i = 0; i < over; i++) say(w, "clan:c1", `m${i}`);

    const kept = await readChannel(w, "clan:c1", CHAT.CLAN_HISTORY);
    expect(kept).toHaveLength(CHAT.CLAN_HISTORY);
    expect(kept[0].body).toBe(`m${over - CHAT.CLAN_HISTORY}`);
    expect(kept[kept.length - 1].body).toBe(`m${over - 1}`);
  });

  it("each channel is read on its own", async () => {
    const w = world();
    say(w, "dm:a:b", "hello");
    for (let i = 0; i < CHAT.CLAN_HISTORY + 10; i++) say(w, "clan:c1", `a${i}`);
    for (let i = 0; i < 5; i++) say(w, "clan:c2", `b${i}`);

    expect(await readChannel(w, "clan:c1", CHAT.CLAN_HISTORY)).toHaveLength(CHAT.CLAN_HISTORY);
    expect(await readChannel(w, "clan:c2", CHAT.CLAN_HISTORY)).toHaveLength(5);
    expect(await readChannel(w, "dm:a:b", 60)).toHaveLength(1);
  });

  it("a letter is found by both of the two it is between, and nobody else", async () => {
    const w = world();
    say(w, "dm:a:b", "hello");
    expect(await readLetters(w, "a")).toHaveLength(1);
    expect(await readLetters(w, "b")).toHaveLength(1);
    expect(await readLetters(w, "c")).toHaveLength(0);
  });
});

describe("letters and clan chat expire", () => {
  it("are gone from every read after MESSAGE_DAYS", async () => {
    const w = world();
    say(w, "clan:c1", "old news");
    say(w, "dm:a:b", "old letter");
    w.meta.tickNumber = 1 + MESSAGE_DAYS * TURNS_PER_DAY;
    expect(await readChannel(w, "clan:c1", 50)).toHaveLength(1);
    expect(await readLetters(w, "a")).toHaveLength(1);
    w.meta.tickNumber += 1;
    expect(await readChannel(w, "clan:c1", 50)).toHaveLength(0);
    expect(await readLetters(w, "a")).toHaveLength(0);
  });
});

describe("there is no public room", () => {
  it("refuses any channel that is not a letter or the clan hall", async () => {
    const { applyOneCommand } = await import("./pipeline");
    const { seedWorld } = await import("./world");
    const { foundPlayer } = await import("../testing/players");
    const w = seedWorld();
    const id = foundPlayer(w, "keyholt", "Keyholt").id;
    const r = applyOneCommand(w, id, "chat", { channel: "era", body: "Hear me, everyone!" }).result;
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/no public chat/i);
    expect(messagesOf(w)).toHaveLength(0);
  });
});
