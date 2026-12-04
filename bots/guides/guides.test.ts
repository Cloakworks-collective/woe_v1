// The guides and the playbooks must not drift apart in shape: every playbook
// keeps a guide with its exact title and headings, short enough that the
// loader never cuts it, naming only commands the game knows. (Whether a guide
// describes what its playbook DOES is checked by reading, not by this test.)

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOG } from "../../lib/server/catalog";
import { CATALOGUE } from "../playbooks/catalogue";
import { GUIDE_CHARS, RULES_DIGEST_CHARS } from "./index";

const dir = path.dirname(new URL(import.meta.url).pathname);
const commands = new Set(CATALOG.map((c) => c.name));

describe("guides", () => {
  it("has exactly one guide per playbook, and the rules digest", () => {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3)).sort();
    expect(files).toEqual(["_rules", ...CATALOGUE.map((e) => e.key)].sort());
    expect(fs.readFileSync(path.join(dir, "_rules.md"), "utf8").length).toBeLessThanOrEqual(RULES_DIGEST_CHARS);
  });

  for (const e of CATALOGUE) {
    it(`${e.id} ${e.key}`, () => {
      const text = fs.readFileSync(path.join(dir, `${e.key}.md`), "utf8");
      expect(text.split("\n")[0]).toBe(`# ${e.title}`);
      expect([...text.matchAll(/^## (.+)$/gm)].map((m) => m[1])).toEqual(["When", "How", "What goes wrong"]);
      expect(text.length, "the loader would cut the end off").toBeLessThanOrEqual(GUIDE_CHARS);
      for (const m of text.matchAll(/`([a-z][A-Za-z]+) \{/g)) expect(commands.has(m[1]), `unknown command ${m[1]}`).toBe(true);
    });
  }
});
