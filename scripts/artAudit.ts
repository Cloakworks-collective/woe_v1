// Which game items have no picture? Checks every id the game draws against
// public/art (and each race's folder for raced art). Prints what is missing.
import fs from "node:fs";
import { SIEGE_COUNTERS, SIEGE_GEAR, RESEARCH_FIELDS } from "../lib/constants";
import { CIVILIAN_BUILDINGS, MILITARY_BUILDINGS } from "../lib/constants/buildings";

const has = (p: string) => fs.existsSync(`public/art/${p}.png`);
const miss: string[] = [];
const check = (label: string, p: string) => { if (!has(p)) miss.push(`${label.padEnd(22)} public/art/${p}.png`); };

for (const g of Object.keys(SIEGE_GEAR)) check(`siege engine`, `siege/${g}`);
for (const [c, spec] of Object.entries(SIEGE_COUNTERS)) check(`battlement (${(spec as { group: string }).group})`, `siege/${c}`);
for (const b of [...CIVILIAN_BUILDINGS, ...MILITARY_BUILDINGS]) check("building", `buildings/${b.id}`);
for (const f of RESEARCH_FIELDS) check("research", `research/${f.id}`);
const races = ["human", "elf", "orc", "troll", "dwarf", "gnoll"];
for (const r of races) for (const u of ["footman", "archer", "cavalry", "engineer", "spy", "scout"]) check(`unit (${r})`, `units/${r}/${u}`);

console.log(miss.length ? miss.join("\n") : "nothing missing");
