// One message, MESSAGE_MAX_CHARS characters at most — refused past it, never cut.

import { describe, expect, it } from "vitest";
import { applyOneCommand } from "./pipeline";
import { seedWorld } from "./world";
import { foundCast } from "../testing/players";
import { messagesOf } from "../testing/logs";
import { MESSAGE_MAX_CHARS } from "../constants";
import { charCount, tooLongProblem } from "../engine";

const letter = (body: string) => {
  const world = foundCast(seedWorld());
  const r = applyOneCommand(world, "karakdun", "chat", { channel: "dm:stonewatch", body }).result;
  return { r, sent: messagesOf(world) };
};

describe("message length", () => {
  it("the limit is 280", () => expect(MESSAGE_MAX_CHARS).toBe(280));

  it("280 characters go through whole", () => {
    const { r, sent } = letter("a".repeat(280));
    expect(r.ok, r.message).toBe(true);
    expect(sent.at(-1)?.body).toHaveLength(280);
  });

  it("281 are refused, with the count, and nothing is sent", () => {
    const { r, sent } = letter("a".repeat(281));
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/281 of 280/);
    expect(sent).toHaveLength(0);
  });

  it("an emoji counts as one character, as the composer counts it", () => {
    expect(charCount("🛡")).toBe(1);
    expect(tooLongProblem("🛡".repeat(280))).toBeNull();
    expect(tooLongProblem("🛡".repeat(281))).toMatch(/281 of 280/);
  });

  it("surrounding whitespace doesn't count", () => {
    expect(letter(`  ${"a".repeat(280)}  \n`).r.ok).toBe(true);
  });
});
