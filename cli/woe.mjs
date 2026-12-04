#!/usr/bin/env node
// War of Empires — terminal client. Same backend as the web UI (account-token
// auth over the cmd:* protocol + JSON read endpoints). Zero dependencies.
//
//   node cli/woe.mjs link <key>      bind an account (mint the key at the website)
//   node cli/woe.mjs join            found this age's empire (needs a linked key)
//   node cli/woe.mjs                 interactive court (REPL)
//   node cli/woe.mjs status          one-shot commands work too

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline/promises";

// ── Colors ──────────────────────────────────────────────────────────────────

const TTY = process.stdout.isTTY;
const esc = (c) => (s) => (TTY ? `\x1b[${c}m${s}\x1b[0m` : String(s));
const bold = esc(1), dim = esc(2), italic = esc(3), red = esc(31), green = esc(32),
  yellow = esc(33), blue = esc(34), magenta = esc(35), cyan = esc(36), white = esc(37),
  brightRed = esc(91), brightGreen = esc(92), brightYellow = esc(93),
  brightMagenta = esc(95), brightCyan = esc(96), gray = esc(90);
const gold = (s) => bold(brightYellow(s));
const banner = (s) => bold(brightRed(s));
const head = (s) => bold(yellow(`── ${s} ` + "─".repeat(Math.max(0, 58 - s.length))));

const RES_ICON = { gold: "🪙", food: "🍞", wood: "🪵", stone: "🪨", ore: "⚒️ " };
const RES_COLOR = { gold: brightYellow, food: brightGreen, wood: magenta, stone: white, ore: brightCyan };
const RACE_COLOR = { human: white, elf: brightGreen, orc: brightRed, troll: cyan, dwarf: yellow, gnoll: brightMagenta };

const fmt = (n) => Math.floor(n).toLocaleString("en-US");
const bar = (frac, width = 20, color = brightGreen) => {
  const on = Math.round(Math.max(0, Math.min(1, frac)) * width);
  return color("█".repeat(on)) + gray("░".repeat(width - on));
};

// ── Config & HTTP ───────────────────────────────────────────────────────────

const CONFIG_FILE = path.join(os.homedir(), ".woe", "config.json");

function loadConfig() {
  try { return JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8")); } catch { return {}; }
}
function saveConfig(cfg) {
  fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2));
}

let config = loadConfig();
const server = () => process.env.WOE_SERVER || config.server || "http://localhost:3000";

async function api(method, route, body) {
  const res = await fetch(server() + route, {
    method,
    headers: {
      "content-type": "application/json",
      ...(config.token ? { authorization: `Bearer ${config.token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  }).catch((e) => {
    throw new Error(`Cannot reach ${server()} — is the server up? (${e.message})`);
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || data.message || `HTTP ${res.status}`);
  return data;
}
const get = (r) => api("GET", r);
const cmd = (name, args = {}) => api("POST", `/api/cmd/${name}`, args);

// ── Views ───────────────────────────────────────────────────────────────────

function title() {
  console.log("");
  console.log(banner("  ⚔⚔⚔  W A R   O F   E M P I R E S  ⚔⚔⚔"));
}

/** The castle gate — REPL welcome and the status dashboard. */
function bigBanner() {
  const t = gray, f = brightRed;
  const center = (s, w = 38) => {
    const pad = Math.max(0, w - s.length);
    return " ".repeat(Math.floor(pad / 2)) + s + " ".repeat(Math.ceil(pad / 2));
  };
  const left = ["   |>>>     ", "   |        ", "  _|_  _  _ ", " | |_|| || |", " |         |"];
  const right = ["  |>>>", "  |", " _  _  _|_", "| || ||_| |", "|         |"];
  const mid = [
    center(""),
    center(""),
    gold(center("W A R   o f   E M P I R E S")),
    dim(center("═".repeat(32))),
    italic(gray(center("six races · one ladder · one crown"))),
  ];
  console.log("");
  for (let i = 0; i < 5; i++) {
    console.log((i < 2 ? f : t)(left[i]) + mid[i] + (i < 2 ? f : t)(right[i]));
  }
}

/** Crossed standards before every battle report. */
function battleBanner(mode) {
  const m = ` ${mode.toUpperCase()} `;
  const pad = "─".repeat(Math.max(1, Math.floor((26 - m.length) / 2)));
  console.log("");
  console.log(red(`   o==[]::::::::::::::>`) + dim("        ") + blue(`<::::::::::::::[]==o`));
  console.log(yellow(`              ${pad}⚔${m}⚔${pad}`));
}

function trophyArt() {
  const t = brightYellow;
  console.log(t("        ___________"));
  console.log(t("       '._==_==_=_.'"));
  console.log(t("       .-\\:      /-.") + gold("      ★  V I C T O R Y  ★"));
  console.log(t("      | (|:.     |) |") + italic(gray("     the field is yours")));
  console.log(t("       '-|:.     |-'"));
  console.log(t("          \\::.  /"));
  console.log(t("           ) .. ("));
  console.log(t("         _.'    '._"));
}

function skullArt() {
  const s = gray;
  console.log(s("       ______"));
  console.log(s("    .-\"      \"-."));
  console.log(s("   /            \\") + brightRed("     ✝  D E F E A T  ✝"));
  console.log(s("  |,  .-.  .-.  ,|") + italic(gray("    the host breaks and flees")));
  console.log(s("  | )(_o/  \\o_)( |"));
  console.log(s("  |/     /\\     \\|"));
  console.log(s("   \\__|IIIIII|__/"));
  console.log(s("     '--------'"));
}

/** A banner rises — shown when an empire is founded. */
function flagArt(name) {
  const p = gray, b = brightRed;
  console.log("");
  console.log(`   ${p("|")}${b("\\")}`);
  console.log(`   ${p("|")}${b(" \\______")}`);
  console.log(`   ${p("|")}${b(" |######\\")}      ${gold(`The banner of ${name} rises!`)}`);
  console.log(`   ${p("|")}${b(" |#######>")}`);
  console.log(`   ${p("|")}${b(" |######/")}`);
  console.log(`   ${p("|")}${b("  ¯¯¯¯¯¯")}`);
  console.log(`  ${p("/_\\")}`);
}

function resourceBar(st) {
  const e = st.economy;
  const parts = [
    `${RES_ICON.gold} ${RES_COLOR.gold(fmt(e.gold))}`,
    ...["food", "wood", "stone", "ore"].map(
      (r) => `${RES_ICON[r]} ${RES_COLOR[r](fmt(e.resources[r]))}`,
    ),
    `⏳ ${brightCyan(e.actionTurns)}`,
    ...(e.spyTurns !== undefined ? [`🗝 ${brightMagenta(e.spyTurns)}`] : []),
  ];
  console.log("  " + parts.join(dim(" │ ")));
}

function showStatus(st) {
  const emp = st.empire, pop = st.population, e = st.economy, a = st.army;
  bigBanner();
  console.log(
    `  ${italic(gray(st.meta.era))} ${dim("· turn")} ${cyan(fmt(st.meta.tick))} ${dim("· dawn in")} ${cyan(st.meta.turnsToDawn)} ${dim("turns")}`,
  );
  if (st.meta.winner) console.log(gold(`  👑 ERA WON by ${st.meta.winner.name}!`));
  console.log("");
  const race = RACE_COLOR[emp.race] ?? white;
  console.log(
    `  ${gold("👑 " + emp.name)} — ${race(emp.race)} ${emp.title} ${emp.premium ? gold("✦ Charter") : ""}`,
  );
  console.log(
    `  ${dim("score")} ${bold(white(fmt(emp.score)))} ${dim("· rank")} ${bold(white("#" + emp.rank))} ${dim("· battles")} ${green(emp.battlesWon + "W")}${dim("/")}${red(emp.battlesLost + "L")}`,
  );
  if (emp.starving) console.log(brightRed(bold("  ☠ STARVING — the empire is frozen. Buy food or assign farmers!")));
  if (emp.onVacation ?? emp.surrendered) console.log(yellow("  🏖 Away on vacation — tax halved, production cut, and nothing can touch you."));
  if (emp.shieldedUntilTick) console.log(brightCyan(`  🛡 Newcomer shield until tick ${fmt(emp.shieldedUntilTick)}.`));
  console.log("");
  resourceBar(st);
  console.log(
    `  ${dim("tax")} ${yellow(Math.round(e.taxRate * 100) + "%")} ${dim("→")} ${RES_COLOR.gold("+" + e.taxIncomePerTurn + "g/turn")} ${dim("· banked")} ${RES_COLOR.gold(fmt(e.bankedGold))} ${dim("· food upkeep")} ${RES_COLOR.food("−" + e.foodUpkeepPerTurn + "/turn")}`,
  );
  console.log("");
  console.log(head("The People"));
  console.log(
    `  ${green(fmt(pop.civilians))} civilians ${dim("·")} ${red(fmt(pop.military))} under arms ${dim("·")} ${yellow(fmt(pop.idlePeasants))} idle`,
  );
  const corps = (c) => (c?.light ?? 0) + (c?.medium ?? 0) + (c?.heavy ?? 0);
  const m = a.mercenaries ?? {};
  const mercCount = corps(m.footmen) + corps(m.archers) + corps(m.cavalry);
  console.log(
    `  ⚔ ${red(fmt(corps(a.footmen)))} footmen ${dim("·")} 🏹 ${green(fmt(corps(a.archers)))} archers ${dim("·")} 🐎 ${yellow(fmt(corps(a.cavalry)))} cavalry ${dim("·")} 🛠 ${cyan(fmt(a.siegeEngineers))} engineers ${dim("·")} 💰 ${magenta(fmt(mercCount))} mercs`,
  );
  console.log(
    `  stamina ${bar(a.stamina / 100)} ${a.stamina} ${dim("·")} veterancy ${bar((a.veterancyPct ?? 0) / 60, 20, brightMagenta)} +${(a.veterancyPct ?? 0).toFixed(1)}%`,
  );
  console.log(`  walls: ${bold(st.walls.name)} ${st.walls.integrity < 1 ? red(`(${Math.round(st.walls.integrity * 100)}% — repair!)`) : green("(sound)")}`);
  console.log("");
  console.log(head("The Advisors"));
  for (const [k, v] of Object.entries(st.advisors)) {
    console.log(`  ${bold(cyan(k.padEnd(11)))} ${v}`);
  }
  if (st.steward) {
    console.log("");
    console.log(head("The Steward ✦"));
    console.log(
      `  builds queued: ${yellow(st.steward.buildQueue.length)} ${dim("·")} research queued: ${yellow(st.steward.researchQueue.length)} ${dim("·")} standing orders: ${yellow(st.steward.standingOrders.length)}`,
    );
  }
  if (st.revengeOpenAgainst.length > 0) {
    console.log("");
    console.log(brightRed(`  ⚔ Revenge open against: ${st.revengeOpenAgainst.map((r) => r.name).join(", ")}`));
  }
  console.log("");
  console.log(head("Chronicle"));
  for (const c of st.chronicle.slice(0, 8)) {
    console.log(`  ${dim("t" + c.tick)} ${chronColor(c.line)}`);
  }
  console.log("");
}

function chronColor(line) {
  if (/☠|scattered|FAILED|declined|defected/i.test(line)) return brightRed(line);
  if (/attacked you|declares war/i.test(line)) return red(line);
  if (/victorious|complete|sealed|fed again|reaches level/i.test(line)) return brightGreen(line);
  if (/Steward/.test(line)) return brightCyan(line);
  if (/settlers arrived/.test(line)) return green(line);
  return line;
}

function showBuildings(st) {
  title();
  console.log(head("Buildings — build <id> pays instantly, queue <id> hires the Steward ✦"));
  const rows = st.buildings;
  console.log(dim("  id                  lvl  health  next: 🪙      🪵      🪨      ⚒️"));
  for (const b of rows) {
    const lvl = b.counted ? `×${b.level}` : String(b.level);
    const cost = b.nextCost
      ? `${RES_COLOR.gold(String(Math.round(b.nextCost.gold)).padStart(7))} ${RES_COLOR.wood(String(Math.round(b.nextCost.wood)).padStart(7))} ${RES_COLOR.stone(String(Math.round(b.nextCost.stone)).padStart(7))} ${RES_COLOR.ore(String(Math.round(b.nextCost.ore)).padStart(7))}`
      : gray("   at its zenith");
    const name = (b.level > 0 ? bold(white(b.id)) : gray(b.id)).padEnd(TTY ? 28 : 19);
    const integ = b.integrity ?? 1;
    const hpColor = integ >= 0.999 ? green : integ >= 0.75 ? yellow : brightRed;
    const hp = b.level > 0 ? hpColor(`${Math.round(integ * 100)}%`.padStart(5)) : gray("    —");
    console.log(`  ${name} ${yellow(lvl.padStart(3))}  ${hp}  ${cost}`);
  }
  console.log(dim("\n  repair <id> mends a bombarded building (½ cost × damage)."));
  console.log("");
}

function showRankings(data) {
  title();
  console.log(head(`The Ladder — turn ${fmt(data.tick)}`));
  console.log(dim("  rank  score      empire                     race     title    flags"));
  for (const e of data.ladder) {
    const race = (RACE_COLOR[e.race] ?? white)(e.race.padEnd(8));
    const flags = [
      e.shielded ? brightCyan("🛡shield") : "",
      (e.onVacation ?? e.surrendered) ? yellow("🏖vacation") : "",
      e.clan ? magenta(`[${e.clan}]`) : "",
    ].filter(Boolean).join(" ");
    const name = e.you ? gold("👑 " + e.name.padEnd(23)) : white(e.name.padEnd(26));
    console.log(`  ${cyan(("#" + e.rank).padStart(4))}  ${bold(String(fmt(e.score)).padStart(8))}  ${name} ${race} ${dim(e.title.padEnd(8))} ${flags}`);
  }
  console.log("");
}

function showMarket(data) {
  title();
  console.log(head("The Grand Bazaar — anonymous; buy <res> <amt> / sell <res> <amt> <price>"));
  for (const [r, b] of Object.entries(data.board)) {
    const price = b.price === null ? gray("no supply") : RES_COLOR.gold(b.price + "g");
    console.log(`  ${RES_ICON[r]} ${RES_COLOR[r](r.padEnd(6))} ask ${price.padEnd(TTY ? 20 : 10)} supply ${fmt(b.supply)}`);
  }
  if (data.myCaravans.length) {
    console.log(dim("  ── your caravans ──"));
    for (const c of data.myCaravans) {
      console.log(`  ${RES_ICON[c.resource]} ${fmt(c.remaining)} ${c.resource} @ ${c.pricePerUnit}g  ${dim(c.orderId)}`);
    }
  }
  console.log("");
}

function showBattle(rep, myId) {
  const iAmAttacker = rep.attackerId === myId;
  const win =
    rep.victor === "none" ? null : (rep.victor === "attacker") === iAmAttacker;
  battleBanner(rep.mode);
  console.log(
    `  ${red("⚔ " + rep.attackerName)} ${dim("vs")} ${blue("🛡 " + rep.defenderName)}`,
  );
  console.log("");
  if (win === null) console.log(yellow("   ── engines traded fire; no victor ──"));
  else if (win) trophyArt();
  else skullArt();
  console.log("");
  for (const line of rep.log ?? []) {
    // A chronicle beat is { text, … }; older reports stored plain strings.
    let l = typeof line === "string" ? line : (line?.text ?? "");
    if (!l) continue;
    if (/breaks|flees|splinters|day is lost/i.test(l)) l = brightRed(l);
    else if (/Rocks|Fork Poles|Boiling Oil|Hoardings|Tower Catapults?|Springalds?|Fire Pots?|Escalade/i.test(l)) l = yellow(l);
    else if (/Plunder/i.test(l)) l = gold(l);
    else if (/lose /i.test(l)) l = red(l);
    else l = dim(l);
    console.log("   " + l);
  }
  // The butcher's bill — per-class losses, both sides.
  const CLASSES = ["footmen", "archers", "cavalry", "engineers", "mercenaries"];
  const anyLosses = CLASSES.some((k) => (rep.attackerLosses?.[k] ?? 0) + (rep.defenderLosses?.[k] ?? 0) > 0);
  if (anyLosses) {
    console.log("");
    console.log(head("The Butcher's Bill"));
    console.log(dim(`  ${"".padEnd(14)}${rep.attackerName.slice(0, 14).padStart(14)}${rep.defenderName.slice(0, 14).padStart(14)}`));
    for (const k of CLASSES) {
      const a = rep.attackerLosses?.[k] ?? 0;
      const d = rep.defenderLosses?.[k] ?? 0;
      if (a + d === 0) continue;
      const color = k === "mercenaries" ? magenta : white;
      console.log(`  ${color(k.padEnd(14))}${red(String(fmt(a)).padStart(14))}${red(String(fmt(d)).padStart(14))}`);
    }
  }

  const after = [];
  const sl = rep.staminaLoss ?? {};
  if ((sl.attacker ?? 0) + (sl.defender ?? 0) > 0) after.push(`stamina ${red(`−${sl.attacker}`)}${dim("/")}${red(`−${sl.defender}`)}`);
  const xc = rep.experienceChange ?? {};
  if (xc.attacker !== undefined) {
    const sign = (n) => (n >= 0 ? brightGreen(`+${n}`) : brightRed(String(n)));
    after.push(`experience ${sign(xc.attacker)}${dim("/")}${sign(xc.defender)}`);
  }
  if (after.length) console.log(`  ${dim("aftermath:")} ${after.join(dim(" · "))}`);

  const gearBits = Object.entries(rep.siegeGearLost ?? {}).filter(([, v]) => v > 0).map(([t, v]) => `${v} ${t}`);
  if (gearBits.length) console.log(yellow(`  🏹 Siege gear lost: ${gearBits.join(", ")}`));
  if (rep.wallIntegrityDamage > 0) console.log(yellow(`  🧱 Wall damage dealt: ${Math.round(rep.wallIntegrityDamage * 100)}%`));
  for (const b of rep.buildingDamage ?? []) {
    console.log(yellow(`  🏚 ${b.building.replace(/_/g, " ")} cracked: −${Math.round(b.integrityLost * 100)}%`));
  }
  const loot = rep.loot ?? {};
  const lootBits = [
    loot.gold ? `${RES_ICON.gold} ${fmt(loot.gold)}` : "",
    ...Object.entries(loot.resources ?? {}).filter(([, v]) => v > 0).map(([r, v]) => `${RES_ICON[r]} ${fmt(v)}`),
  ].filter(Boolean);
  if (lootBits.length) console.log(gold(`  💰 Loot: ${lootBits.join("  ")}`));
  console.log("");
}

/** One redacted ledger line — the whole world sees this much, no more. */
function ledgerLine(b) {
  const MODE_ICON = { raid: "🐎", siege: "🏰", revenge: "🗡", bombard: "💥" };
  const outcome =
    b.victor === "none"
      ? yellow("engines traded fire")
      : b.victor === "attacker"
        ? brightGreen(`${b.attackerName} victorious`)
        : blue(`${b.defenderName} holds`);
  const bits = [
    `${red(String(fmt(b.attackerTroopsLost)))}${dim("/")}${red(String(fmt(b.defenderTroopsLost)))} lost`,
    b.attackerGearLost ? yellow(`${b.attackerGearLost} gear`) : "",
    b.wallDamage > 0 ? yellow(`walls −${Math.round(b.wallDamage * 100)}%`) : "",
    b.buildingsHit > 0 ? yellow(`${b.buildingsHit} bldgs hit`) : "",
  ].filter(Boolean);
  console.log(
    `  ${dim("t" + fmt(b.tick))} ${MODE_ICON[b.mode] ?? "⚔"} ${white(b.attackerName)} ${dim(b.mode + "s")} ${white(b.defenderName)} — ${outcome} ${dim("·")} ${bits.join(dim(" · "))}`,
  );
}

function showLedger(battles, total) {
  title();
  console.log(head(`The War Ledger — ${battles.length} of the last ${total} battles`));
  if (battles.length === 0) console.log(italic(gray("  No battles on record. Peace — for now.")));
  for (const b of battles) ledgerLine(b);
  console.log(dim("\n  Heralds tell only the broad tale — composition and plunder stay secret."));
  console.log(dim("  profile <empire> shows one empire's record.\n"));
}

function showProfile(data) {
  const e = data.empire, t = data.totals;
  title();
  const race = RACE_COLOR[e.race] ?? white;
  console.log(head(`The ${e.title} of ${e.name}`));
  console.log(
    `  ${race(e.race)} ${dim("·")} rank ${bold(white("#" + e.rank))} ${dim("·")} score ${bold(white(fmt(e.score)))} ${dim("·")} battles ${green(e.battlesWon + "W")}${dim("/")}${red(e.battlesLost + "L")}${e.clan ? ` ${dim("·")} ${magenta(`[${e.clan}]`)}` : ""}`,
  );
  if (e.onVacation ?? e.surrendered) console.log(yellow("  🏖 away on vacation"));
  if (e.shielded) console.log(brightCyan("  🛡 under the newcomer shield"));
  console.log("");
  console.log(head(`The reckoning — ${t.battles} recorded battles`));
  console.log(
    `  troops lost ${red(fmt(t.troopsLost))} ${dim("·")} troops slain ${brightGreen(fmt(t.troopsKilled))} ${dim("·")} gear lost ${yellow(fmt(t.gearLost))}`,
  );
  console.log(
    `  wall damage taken ${red(`−${Math.round(t.wallDamageTaken * 100)}%`)} ${dim("·")} dealt ${brightGreen(`−${Math.round(t.wallDamageDealt * 100)}%`)}`,
  );
  console.log("");
  console.log(head("Recent battles"));
  if (data.recentBattles.length === 0) console.log(italic(gray("  An unbloodied banner.")));
  for (const b of data.recentBattles.slice(0, 10)) ledgerLine(b);
  console.log("");
}

function showArmy(st) {
  const a = st.army, m = a.mercenaries ?? {};
  title();
  console.log(head("The Army — regulars & hirelings, rank by rank"));
  console.log(dim("  arm       tier     regulars     hired   screen"));
  const ARMS = [["footmen", "⚔"], ["archers", "🏹"], ["cavalry", "🐎"]];
  for (const [arm, icon] of ARMS) {
    for (const tier of ["light", "medium", "heavy"]) {
      const regs = a[arm]?.[tier] ?? 0;
      const hired = m[arm]?.[tier] ?? 0;
      if (regs + hired === 0) continue;
      // A rank of regulars with no sellswords beside it takes the whole blow
      // on real population — the census's red flag, told the terminal way.
      const screen = regs === 0 ? dim("hired only")
        : hired === 0 ? brightRed("BARE — no merc screen")
        : green(`${hired} shield`);
      console.log(`  ${icon} ${white(arm.padEnd(8))} ${tier.padEnd(7)} ${bold(String(fmt(regs)).padStart(9))} ${magenta(String(fmt(hired)).padStart(9))}   ${screen}`);
    }
  }
  console.log("");
  console.log(head("The Specialists"));
  console.log(`  🛠 engineers ${bold(fmt(a.siegeEngineers))} ${dim("(+")}${magenta(fmt(m.engineers ?? 0))}${dim(" hired)")}  🗡 spies ${bold(fmt(a.spies))} ${dim("(+")}${magenta(fmt(m.spies ?? 0))}${dim(" hired)")}  👁 scouts ${bold(fmt(a.scouts))} ${dim("(+")}${magenta(fmt(m.scouts ?? 0))}${dim(" hired)")}`);
  console.log(`  stamina ${bar(a.stamina / 100)} ${a.stamina} ${dim("·")} veterancy ${brightMagenta("+" + (a.veterancyPct ?? 0).toFixed(1) + "%")}`);
  const gear = Object.entries(a.siegeGear ?? {}).filter(([, v]) => (v?.count ?? v) > 0);
  const counters = Object.entries(a.siegeCounters ?? {}).filter(([, v]) => (v?.count ?? v) > 0);
  const show = (list) => list.map(([t, v]) => `${t} ×${fmt(v?.count ?? v)}`).join(dim(" · ")) || gray("none");
  console.log(`  🏰 train: ${show(gear)}`);
  console.log(`  🛡 battery: ${show(counters)}`);
  console.log("");
}

// ── Target resolution ───────────────────────────────────────────────────────

async function resolveTarget(nameOrRank) {
  const { ladder } = await get("/api/rankings");
  const byRank = /^#?\d+$/.test(nameOrRank)
    ? ladder.find((e) => e.rank === Number(String(nameOrRank).replace("#", "")))
    : null;
  const hit =
    byRank ??
    ladder.find((e) => e.name.toLowerCase() === nameOrRank.toLowerCase()) ??
    ladder.find((e) => e.name.toLowerCase().startsWith(nameOrRank.toLowerCase()));
  if (!hit) throw new Error(`No empire matching "${nameOrRank}" on the ladder (try 'rankings').`);
  return hit;
}

// ── Commands ────────────────────────────────────────────────────────────────

const RACES = ["human", "elf", "orc", "troll", "dwarf", "gnoll"];
const WORKER_ROLES = ["farmers", "quarrymen", "miners", "lumberjacks", "merchants", "researchers"];

async function doJoin(rl, args) {
  let [name, race] = args;
  if (!name) name = (await rl.question(gold("  Name your empire: "))).trim();
  if (!race) {
    console.log("  Races: " + RACES.map((r) => (RACE_COLOR[r] ?? white)(r)).join(dim(" · ")));
    race = (await rl.question(gold("  Choose a race [human]: "))).trim() || "human";
  }
  // Founding needs an API key now: sign in at the website, mint a key in the
  // Command View ("Rule from the terminal"), and `link` it first.
  if (!config.token) throw new Error("link <key> first — mint one at the website (Command View → Rule from the terminal)");
  const res = await api("POST", "/api/join", { name, race });
  config = { ...config, server: server(), name: res.name };
  saveConfig(config);
  flagArt(res.name);
  console.log(brightGreen(bold(`  ⚔ ${res.name} enters ${res.era}!`)));
}

const HELP = `
  ${head("The Court")}
  ${bold("status")} ${dim("(s)")}                     the throne room — everything at a glance
  ${bold("army")} ${dim("(a)")}                       troop disposition — every rank, screens, engines
  ${bold("buildings")} ${dim("(b)")}                  levels & next costs
  ${bold("build <id>")} ${dim("/")} ${bold("queue <id>")}        raise a building (queue = Steward ✦)
  ${bold("repair <id|walls>")}             mend a bombarded building

  ${head("The People")}
  ${bold("assign <job> <n>")} ${dim("/")} ${bold("recall <job> <n>")}   farmers|quarrymen|miners|lumberjacks|merchants|researchers
  ${bold("troop <type> <tier> <n>")}       train footman|archer|cavalry × light|medium|heavy
  ${bold("train <what> <n>")}              spies | scouts | engineers
  ${bold("discharge <type> <tier> <n>")}   send soldiers home — or discharge <spies|scouts|engineers> <n>
  ${bold("tax <pct>")} ${dim("·")} ${bold("rest [pts]")} ${dim("·")} ${bold("bank [res] <n>")}   decrees (negative n withdraws)
  ${bold("research [field]")}              show all 16 fields / direct the scholars

  ${head("The War")}
  ${bold("rankings")} ${dim("(r)")} ${dim("·")} ${bold("battles [n]")} ${dim("·")} ${bold("profile <who>")}
  ${bold("attack <who> <mode>")}           raid | castle | bombard | revenge
  ${bold("spy <who> <op> <n> <turns>")}    ops: torch|steal|gold|undermine|siege|battlements|unrest|doubt|hunt|learn ${dim("(3x the least turns = nobody caught)")}
  ${bold("scout <who> <op> <n> <turns>")}  ops: resources|gold|army|buildings|people|veterancy|research|siege|defences|orders
  ${bold("mercs <arm> [tier] <n>")} ${dim("·")} ${bold("dismiss <arm> [tier] <n>")}   battle line takes a tier; engineer|spy|scout don't
  ${bold("gear <type> <n>")} ${dim("·")} ${bold("counter <type> <n>")} ${dim("·")} ${bold("mend <type>")} ${dim("·")} ${bold("scrap <type> <n>")} ${dim("(half back, full repair only)")}
  ${bold("order <what> <value>")}          standing orders — 'order' alone lists them

  ${head("The Coin")}
  ${bold("market")} ${dim("·")} ${bold("buy <res> <n>")} ${dim("·")} ${bold("sell <res> <n> <price>")} ${dim("·")} ${bold("fence <sell|buy> <res> <n>")}

  ${bold("token")} ${dim("·")} ${bold("link <token> [url]")} ${dim("·")} ${bold("join")} ${dim("·")} ${bold("quit")} ${dim("(q)")}
`;

// Short names → the engine's covert op ids. Scouts read, spies wound; both go
// through the one cmd:covert entry point with a mission, an agent count and
// the spy turns to give them.
const SCOUT_OPS = {
  resources: "survey_resources", gold: "survey_gold", army: "map_army",
  buildings: "map_buildings", people: "map_population", veterancy: "map_veterancy",
  research: "map_research", siege: "map_siege", defences: "map_defences", orders: "map_orders",
};
const SPY_OPS = {
  torch: "torch_stores", steal: "steal_resources", gold: "steal_gold",
  undermine: "sabotage_walls", siege: "sabotage_siege", battlements: "sabotage_battlements",
  unrest: "incite_unrest", doubt: "sow_doubt",
  hunt: "assassinate_scouts", learn: "steal_research",
};

// Standing orders: friendly name → [server command, argument, accepted values].
// A list must name every entry, in the order you want; anything else restores
// the default.
const ORDERS = {
  sally: ["setSortie", "enabled", "on|off"],
  "sally-target": ["setSallyOrder", "order", "both|engines|archers"],
  scouts: ["setScoutOrder", "order", "balanced|stores|works|people|research|hunt"],
  archers: ["setArcherOrder", "order", "stand|fallback"],
  catapults: ["setCatapultOrder", "order", "duel|troops|wall"],
  firepots: ["setFirePotOrder", "order", "siege_towers,rams"],
  "hold-fire": ["setFirePotsHeld", "held", "on|off"],
  parapet: ["setParapetOrder", "order", "fire_pots,boiling_oil,forkpoles,rocks"],
  trebuchets: ["setTrebuchetOrder", "order", "counter_engine,springalds,hoardings,wall"],
  bombard: ["setBombardOrder", "order", "counter_engine,wall,springalds,hoardings"],
  "town-aim": ["setTownAim", "aim", "random|stores|producers"],
};

async function dispatch(rl, line) {
  const [verb, ...args] = line.trim().split(/\s+/);
  if (!verb) return;
  switch (verb.toLowerCase()) {
    case "help": case "h": case "?": console.log(HELP); break;
    case "join": await doJoin(rl, args); break;
    case "link": {
      if (!args[0]) throw new Error("link <key> [server-url]");
      config = { ...config, token: args[0], ...(args[1] ? { server: args[1] } : { server: server() }) };
      saveConfig(config);
      // A key belongs to an account, which may not have founded this age yet.
      try {
        const st = await get("/api/state");
        config.name = st.empire.name; saveConfig(config);
        console.log(brightGreen(`  ⚔ Linked to ${bold(st.empire.name)} at ${server()}.`));
      } catch {
        console.log(yellow(`  Key saved for ${server()}. `) + `No empire this age yet — '${bold("join")}' founds one.`);
      }
      break;
    }
    case "token":
      console.log(`  ${dim("server")} ${server()}`);
      console.log(`  ${dim("token ")} ${config.token ?? gray("(none — 'link <key>' first)")}`);
      break;
    case "status": case "s": showStatus(await get("/api/state")); break;
    case "buildings": case "b": showBuildings(await get("/api/state")); break;
    case "build": {
      if (!args[0]) throw new Error("build <building_id> — see 'buildings'");
      await cmd("build", { id: args[0] });
      console.log(brightGreen(`  🏗 The ${args[0].replace(/_/g, " ")} rises.`));
      break;
    }
    case "queue": {
      if (!args[0]) throw new Error("queue <building_id> (Royal Charter)");
      await cmd("queueBuild", { id: args[0] });
      console.log(brightCyan(`  🪶 Queued — the Steward will raise it when the treasury allows.`));
      break;
    }
    case "repair": {
      if (!args[0]) throw new Error("repair <building_id | walls>");
      if (args[0] === "walls") {
        await cmd("repairWalls");
        console.log(brightGreen(`  🔨 The walls are mended.`));
      } else {
        await cmd("repairBuilding", { id: args[0] });
        console.log(brightGreen(`  🔨 The ${args[0].replace(/_/g, " ")} is repaired.`));
      }
      break;
    }
    case "train": {
      const kinds = { spies: "trainSpies", scouts: "trainScouts", engineers: "trainEngineers" };
      const k = kinds[args[0]];
      if (!k || !args[1]) throw new Error("train <spies|scouts|engineers> <n>");
      await cmd(k, { count: Number(args[1]) });
      console.log(brightGreen(`  👥 ${args[1]} ${args[0]} trained.`));
      break;
    }
    case "assign": {
      if (!WORKER_ROLES.includes(args[0]) || !args[1])
        throw new Error(`assign <${WORKER_ROLES.join("|")}> <n>`);
      await cmd("assignWorkers", { role: args[0], count: Number(args[1]) });
      console.log(brightGreen(`  🧑‍🌾 ${args[1]} peasants put to work as ${args[0]}.`));
      break;
    }
    case "recall": {
      if (!WORKER_ROLES.includes(args[0]) || !args[1])
        throw new Error(`recall <${WORKER_ROLES.join("|")}> <n>`);
      await cmd("recallWorkers", { role: args[0], count: Number(args[1]) });
      console.log(yellow(`  🧺 ${args[1]} ${args[0]} recalled to idleness.`));
      break;
    }
    case "troop":
    case "equip": {
      if (args.length < 3) throw new Error("troop <footman|archer|cavalry> <light|medium|heavy> <n>");
      await cmd("trainTroops", { type: args[0], tier: args[1], count: Number(args[2]) });
      const plural = { footman: "footmen", archer: "archers", cavalry: "cavalry" }[args[0]] ?? args[0];
      console.log(brightGreen(`  ⚔ ${args[2]} ${args[1]} ${plural} raised from the peasantry.`));
      break;
    }
    case "discharge": {
      // Specialists come as `discharge spies 5` — no tier, their own command.
      const special = { spies: "dischargeSpies", scouts: "dischargeScouts", engineers: "dischargeEngineers" };
      if (special[args[0]]) {
        if (!args[1]) throw new Error(`discharge ${args[0]} <n>`);
        await cmd(special[args[0]], { count: Number(args[1]) });
        console.log(brightGreen(`  🏡 ${args[1]} ${args[0]} return to the peasantry (training gold is spent).`));
        break;
      }
      if (args.length < 3) throw new Error("discharge <footman|archer|cavalry> <light|medium|heavy> <n> — or discharge <spies|scouts|engineers> <n>");
      await cmd("dischargeTroops", { type: args[0], tier: args[1], count: Number(args[2]) });
      const plural = { footman: "footmen", archer: "archers", cavalry: "cavalry" }[args[0]] ?? args[0];
      console.log(brightGreen(`  🏡 ${args[2]} ${args[1]} ${plural} sent home to civilian life.`));
      break;
    }
    case "tax": {
      if (args[0] === undefined) throw new Error("tax <0..100>");
      await cmd("setTax", { rate: Number(args[0]) / 100 });
      console.log(yellow(`  📜 Decreed: the tax stands at ${args[0]}%.`));
      break;
    }
    case "rest": {
      const pts = Math.max(1, Number(args[0]) || 1);
      await cmd("rest", { points: pts });
      console.log(green(`  😴 The army rests: +${pts} stamina (paid in food, not turns).`));
      break;
    }
    case "bank": {
      // `bank 5000` vaults gold; `bank wood 5000` vaults a resource. Negative
      // amounts withdraw, either way.
      const isRes = ["food", "wood", "stone", "ore"].includes(args[0]);
      const amount = Number(isRes ? args[1] : args[0]);
      if (!Number.isFinite(amount)) throw new Error("bank <n> — or bank <food|wood|stone|ore> <n> (negative withdraws)");
      if (isRes) {
        await cmd("bankRes", { what: args[0], amount });
        console.log(RES_COLOR[args[0]](`  🏦 ${amount >= 0 ? "Vaulted" : "Withdrew"} ${fmt(Math.abs(amount))} ${args[0]}.`));
      } else {
        await cmd("bank", { amount });
        console.log(RES_COLOR.gold(`  🏦 ${amount >= 0 ? "Deposited" : "Withdrew"} ${fmt(Math.abs(amount))} gold.`));
      }
      break;
    }
    case "research": {
      const st = await get("/api/state");
      if (!args[0]) {
        console.log(head(`The Collegium — +${st.research.ratePerTurn} RP/turn`));
        // The known catalog, merged with whatever fields the server reports —
        // a field added in a future age shows up here without a CLI release.
        const KNOWN = [
          "crop_rotation", "forestry", "masonry", "deep_smelting", "tradecraft",
          "pathfinding", "art_of_war", "shieldcraft", "siegecraft", "medicine",
          "free_companies", "statecraft", "granarycraft", "kings_roads",
          "merchants_charter", "scholarship",
        ];
        const fields = [...new Set([...KNOWN, ...Object.keys(st.research.levels ?? {}), ...Object.keys(st.research.banked ?? {})])];
        for (const f of fields) {
          const cur = st.research.levels[f] ?? 0;
          const active = st.research.activeField === f;
          console.log(`  ${active ? brightCyan("⚗") : " "} ${(active ? brightCyan : white)(f.padEnd(18))} ${bar(cur / 5, 10, brightMagenta)} ${cur}/5 ${dim(`banked ${fmt(st.research.banked[f] ?? 0)}`)}`);
        }
        console.log(dim("  research <field> directs the scholars.\n"));
      } else {
        await cmd("setResearch", { field: args[0] });
        console.log(brightMagenta(`  📚 The scholars turn to ${args[0].replace(/_/g, " ")}.`));
      }
      break;
    }
    case "army": case "troops": case "a": showArmy(await get("/api/state")); break;
    case "rankings": case "r": showRankings(await get("/api/rankings")); break;
    case "battles": {
      const n = Math.min(100, Math.max(1, Number(args[0]) || 25));
      const { battles } = await get("/api/battles");
      showLedger(battles.slice(0, n), battles.length);
      break;
    }
    case "profile": case "p": {
      if (!args[0]) throw new Error("profile <empire|#rank>");
      const target = await resolveTarget(args.join(" "));
      showProfile(await get(`/api/empire/${target.id}`));
      break;
    }
    case "attack": {
      if (args.length < 2) throw new Error("attack <empire|#rank> <raid|castle|bombard|revenge>");
      const target = await resolveTarget(args[0]);
      // The web UI says "castle attack"; the engine's mode is "siege". Both work.
      const mode = { castle: "siege" }[args[1].toLowerCase()] ?? args[1].toLowerCase();
      console.log(dim(`  Marching on ${target.name} (#${target.rank}, score ${fmt(target.score)})…`));
      const res = await cmd("attack", { targetId: target.id, mode });
      if (res.battleId) {
        const st = await get("/api/state");
        showBattle(await get(`/api/battle/${res.battleId}`), st.empire.id);
      } else {
        console.log(res.message ?? "done");
      }
      break;
    }
    case "spy": {
      if (args.length < 4) throw new Error(`spy <empire> <${Object.keys(SPY_OPS).join("|")}> <spies> <turns>`);
      const target = await resolveTarget(args[0]);
      const op = SPY_OPS[args[1]] ?? args[1];
      const res = await cmd("covert", {
        targetId: target.id, op, agents: Number(args[2]), turns: Number(args[3]),
      });
      console.log(brightMagenta(`  🗡 ${res.message}`));
      break;
    }
    case "scout": {
      if (args.length < 4) throw new Error(`scout <empire> <${Object.keys(SCOUT_OPS).join("|")}> <scouts> <turns>`);
      const target = await resolveTarget(args[0]);
      const op = SCOUT_OPS[args[1]] ?? args[1];
      const res = await cmd("covert", {
        targetId: target.id, op, agents: Number(args[2]), turns: Number(args[3]),
      });
      console.log(brightCyan(`  👁 ${res.message}`));
      break;
    }
    case "market": case "m": showMarket(await get("/api/market")); break;
    case "buy": {
      if (args.length < 2) throw new Error("buy <food|wood|stone|ore> <amount>");
      await cmd("marketBuy", { resource: args[0], amount: Number(args[1]) });
      console.log(brightGreen(`  ⚖ Bought ${fmt(Number(args[1]))} ${args[0]} from the Bazaar.`));
      break;
    }
    case "sell": {
      if (args.length < 3) throw new Error("sell <food|wood|stone|ore> <amount> <price-per-unit>");
      await cmd("marketPost", { resource: args[0], amount: Number(args[1]), price: Number(args[2]) });
      console.log(brightGreen(`  ⚖ Caravan loaded: ${fmt(Number(args[1]))} ${args[0]} @ ${args[2]}g.`));
      break;
    }
    case "mercs": {
      // Battle line takes a tier; specialists (engineer|spy|scout) don't —
      // `mercs spy 5` hires five spies on top of your own caps.
      const [type, a1, a2] = args;
      const specialist = ["engineer", "spy", "scout"].includes(type);
      const tier = specialist ? "light" : a1;
      const n = specialist ? Number(a1) : Number(a2);
      if (!type || !Number.isFinite(n) || (!specialist && !a2))
        throw new Error("mercs <footman|archer|cavalry> <light|medium|heavy> <n> — or mercs <engineer|spy|scout> <n>");
      await cmd("buyMercs", { type, tier, count: n });
      console.log(magenta(`  💰 ${n} hired ${type}${specialist ? "s" : ` (${tier})`} join (they take the blow before your own; no wage is owed).`));
      break;
    }
    case "dismiss": {
      const [type, a1, a2] = args;
      const specialist = ["engineer", "spy", "scout"].includes(type);
      const tier = specialist ? "light" : a1;
      const n = specialist ? Number(a1) : Number(a2);
      if (!type || !Number.isFinite(n) || (!specialist && !a2))
        throw new Error("dismiss <footman|archer|cavalry> <light|medium|heavy> <n> — or dismiss <engineer|spy|scout> <n>");
      await cmd("dismissMercs", { type, tier, count: n });
      console.log(yellow(`  👋 ${n} hired ${type}${specialist ? "s" : ""} paid off — the bed is freed, the gold is gone.`));
      break;
    }
    case "gear": {
      if (args.length < 2) throw new Error("gear <ropes|ladders|rams|ballistae|siege_towers|trebuchets> <n>");
      await cmd("buySiegeGear", { type: args[0], count: Number(args[1]) });
      console.log(cyan(`  🏹 ${args[1]} ${args[0]} forged in the Engine Yard.`));
      break;
    }
    case "counter": {
      if (args.length < 2) throw new Error("counter <rocks|forkpoles|boiling_oil|hoardings|fire_pots|counter_engine|springalds> <n>");
      await cmd("buySiegeCounter", { type: args[0], count: Number(args[1]) });
      console.log(cyan(`  🛡 ${args[1]} ${args[0].replace(/_/g, " ")} raised on the ramparts.`));
      break;
    }
    case "mend": {
      if (!args[0]) throw new Error("mend <engine-or-counter type> — restores the whole type to full");
      await cmd("repairSiege", { type: args[0] });
      console.log(brightGreen(`  🔧 The ${args[0].replace(/_/g, " ")} are mended to full condition.`));
      break;
    }
    case "scrap": {
      if (args.length < 2) throw new Error("scrap <type> <n> — the fence pays half the build cost (only at full repair)");
      await cmd("sellSiege", { type: args[0], count: Number(args[1]) });
      console.log(yellow(`  ⚒ ${args[1]} ${args[0].replace(/_/g, " ")} broken up for salvage.`));
      break;
    }
    case "order": {
      const spec = ORDERS[(args[0] ?? "").toLowerCase()];
      if (!spec || !args[1]) {
        console.log(head("Standing orders — order <what> <value>"));
        for (const [k, [, , values]] of Object.entries(ORDERS)) console.log(`  ${bold(k.padEnd(13))} ${dim(values)}`);
        console.log(dim("  Lists are comma-separated and must name every entry, first served first.\n"));
        break;
      }
      const [name, key, values] = spec;
      const raw = args.slice(1).join("").toLowerCase();
      const value = values === "on|off" ? String(["on", "true", "yes"].includes(raw)) : raw;
      await cmd(name, { [key]: value });
      console.log(yellow(`  📜 Standing order: ${args[0].toLowerCase()} → ${values === "on|off" ? (value === "true" ? "on" : "off") : raw}.`));
      break;
    }
    case "fence": {
      const [dir, res, n] = args;
      if (!["sell", "buy"].includes(dir) || !res || !n)
        throw new Error("fence <sell|buy> <food|wood|stone|ore> <n> — instant, at the fence's price");
      const res2 = await cmd(dir === "sell" ? "blackMarketSell" : "blackMarketBuy", { resource: res, amount: Number(n) });
      console.log(yellow(`  🕯 ${res2.message ?? "Done."}`));
      break;
    }
    case "quit": case "q": case "exit": return "quit";
    default:
      console.log(red(`  Unknown command "${verb}" — try 'help'.`));
  }
}

// ── Main ────────────────────────────────────────────────────────────────────

async function main() {
  const argv = process.argv.slice(2);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  try {
    if (argv.length > 0) {
      await dispatch(rl, argv.join(" "));
      rl.close();
      return;
    }

    // Interactive court.
    bigBanner();
    console.log(italic(gray("\n  the terminal court — same empire as the web, in glorious ANSI\n")));
    if (!config.token) {
      console.log(yellow("  No key bound. ") + `Sign in at the website, mint a key (Command View → “Rule from the terminal”), then '${bold("link <key>")}'. '${bold("join")}' founds this age's empire once linked.`);
    } else {
      try {
        const st = await get("/api/state");
        console.log(`  Welcome back, ${gold(st.empire.name)} ${dim(`— rank #${st.empire.rank}, ${st.meta.era}`)}`);
        if (st.empire.starving) console.log(brightRed(bold("  ☠ YOUR PEOPLE ARE STARVING.")));
      } catch (e) {
        console.log(red(`  ${e.message}`));
      }
    }
    console.log(dim("  'help' lists commands.\n"));

    for (;;) {
      const line = await rl.question(bold(brightRed("⚔ woe")) + dim(" ▸ "));
      try {
        if ((await dispatch(rl, line)) === "quit") break;
      } catch (e) {
        console.log(brightRed(`  ✗ ${e.message}`));
      }
    }
    console.log(gray("  The court adjourns.\n"));
  } finally {
    rl.close();
  }
}

main().catch((e) => {
  console.error(brightRed(`✗ ${e.message}`));
  process.exit(1);
});
