import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { INTERNAL_COMMANDS, runClientCommand } from "./pipeline";

// `runCommand` trusts its caller. The two doors a CLIENT comes through must
// not — or the Royal Charter is one request away for anyone signed in.

describe("internal commands are unreachable from a client", () => {
  it("refuses them before the world is ever loaded", async () => {
    for (const name of INTERNAL_COMMANDS) {
      const r = await runClientCommand("nobody", name, {});
      expect(r.ok, name).toBe(false);
      expect(r.message).toMatch(/not a command you may issue/i);
    }
  });

  it("covers the commands whose authority is not the player's", () => {
    expect([...INTERNAL_COMMANDS].sort()).toEqual(["abdicate", "claimEmpire", "createEmpire", "dismissGuest", "grantCharter", "revokeCharter", "syncPlayer"]);
  });

  it("is the only way either client entry point reaches the pipeline", () => {
    // A source scan, like presencePrivacy.test.ts: the bug was a call site, so
    // the guard is on the call sites.
    for (const file of ["app/actions.ts", "app/api/cmd/[name]/route.ts"]) {
      const src = readFileSync(join(process.cwd(), file), "utf8");
      const clientCalls = src.match(/runCommand\(\s*playerId,\s*name,/g) ?? [];
      expect(clientCalls, `${file} passes a client-chosen name to runCommand`).toEqual([]);
    }
  });
});
