# The bot server

AI-run empires for War of Empires. The design, with every decision and its
reason, is in [`spec/ai_bots.md`](../spec/ai_bots.md). This file says how the
code is laid out and how to add to it.

A bot is an ordinary player. It reads one briefing, decides, issues ordinary
commands and logs out. It runs on an LLM when one answers and on fixed rules
when none does: dumber, not down.

## One login

`session.ts` runs the same five steps for every bot:

1. Read the briefing (`GET /api/briefing`, agent key).
2. Housekeeping: playbooks 1–6, in code, every time.
3. The brain decides. It returns *intents*: playbooks to run, or commands.
4. The action layer carries them out, under the directives.
5. Memory is updated and the next login is scheduled.

## Layout

| File | What it holds |
|---|---|
| `types.ts` | `Ctx`, `Playbook`, `Intent`, `Decision`, `Character`, `BotRow` |
| `game/client.ts` | `GameClient`: the HTTP client, and the interface both clients share |
| `game/sandbox.ts` | The game in memory, for tests and the sandbox run |
| `db.ts` | SQLite store: bots, sessions, digests, lessons, ledger, appointments |
| `character.ts` | The three default characters and the admin's edits |
| `directives.ts` | Rules no brain may break, checked before every command |
| `actions.ts` | The action layer: the only way a bot touches the game |
| `view.ts` | Readings off a briefing (food runway, free beds, who is an enemy) |
| `ledger.ts` | Reports into the ledger; grudge counts and forgiveness |
| `memory.ts` | Folding history into digests; personal and shared lessons |
| `scheduler.ts` | When a bot logs in next: normal, clock, appointment |
| `founder.ts` | Founds the age's bots to match the admin's plan |
| `session.ts` | One login |
| `playbooks/` | The 81 playbooks, by group |
| `brains/` | The rules chooser and the two LLM brains |
| `guides/` | The 81 playbooks as `.md` guides, for the guide agent |

## Writing a playbook

Every playbook is declared by its number with `play()` from `playbooks/kit.ts`.
Its key, title, group, tier and summary come from `playbooks/catalogue.ts`, so
never restate them.

```ts
play(20, {
  // 0 = not wanted now (and not offered to an LLM). 100 = an emergency.
  // The rules chooser runs every playbook that wants 30 or more, most wanted first.
  want: (ctx) => (screenRoom(ctx, "footman") > 0 ? 60 : 0),
  // `params` come from an LLM or an appointment and may be absent or wrong.
  run: async (ctx, params) => {
    const n = await hire(ctx, "footman", "light", screenRoom(ctx, "footman"));
    return n > 0 ? did(`hired ${n} sellswords`) : NO;
  },
});
```

Rules for a playbook:

- **Read the bot's own state from `me(ctx.b)`**, the bot's own `Player` record,
  and measure it with the game's own functions from `lib/engine`. Do not
  re-derive a formula the game already has.
- **Act through `playbooks/common.ts`** (`raise`, `train`, `hire`, `assign`,
  `buy`, `move`). Each tries the move locally with the game's rule function,
  sends it only if the game would accept it, and updates `ctx.b.self` with the
  result, so the next step plans from what the bot now has.
- **Anything else goes through `ctx.act.cmd(name, args)`**. It never throws on
  a refusal. After a command that changes the world beyond the bot's own
  record, call `await ctx.refresh()` before reading the briefing again.
- **`want` must be cheap and must not act.** It may throw; a throw counts as 0.
- **`run` must be safe to call when it is not wanted.** Return `NO` when there
  is nothing to do. Return `did("…")` with one plain line otherwise.
- **Never work around a directive.** If `ctx.act` refuses, accept it.
- **Judgement belongs to the LLM.** Where the spec says a decision is the
  LLM's (resting the army, sacrificing regulars, leaving a clan), the playbook
  takes the cautious fixed answer when `ctx.llmUp` is false, and otherwise does
  what `params` ask, within the directives.
- **Thresholds are named constants at the top of the file**, each with a
  comment. They are placeholders the owner will tune.
- Check `ctx.act.spent` in loops: a session has a budget of commands.

## Appointments

A planned strike needs two bots online minutes apart. A playbook makes an
appointment with `ctx.db.addAppointment({ id, botId, atTick, kind, payload })`.
`kind` is the key of the playbook to run and `payload` its params. The
scheduler wakes the bot just before that tick, and the session runs that
playbook first.

## Tests

`pnpm vitest run bots` runs everything against the in-memory game. A test
founds bots with `foundMissing`, runs `runSession`, and advances the world with
`game.tick(n)`. See `bots.test.ts`.

## Running it

The bot server is its own long-running process (`bots/main.ts`). It reaches the
game only through the game's HTTP API, and keeps its own SQLite file.

### Locally, against a dev game

1. Start the game as usual (`pnpm dev`, on `http://localhost:3000`).
2. Open `http://localhost:3000/admin`. In the **AI rulers** card, set the plan
   (how many AI rulers, how many bot clans, bots per clan), then under
   **Operators** create an operator. The key (`woe_op_…`) is shown once: copy it.
3. In a second terminal, start the bot server:

   ```bash
   WOE_GAME_URL=http://localhost:3000 \
   WOE_OPERATOR_KEY=woe_op_... \
   BOT_ADMIN_SECRET=$(openssl rand -hex 24) \
   pnpm bots
   ```

   It founds whatever the plan is missing, then logs one line per session:
   `Caelreach · normal · rules · 14 actions · raised the Grange to 2; …`.
   With no `OPENROUTER_API_KEY` every bot runs on the rules.
4. To see and edit the bots from the game's admin console, give the game the
   same secret in `.env.local` and restart `pnpm dev`:

   ```bash
   BOT_SERVER_URL=http://localhost:8790
   BOT_ADMIN_SECRET=<the secret from step 3>
   ```

   Then open `/admin/bots`: each bot's kind, temper, next login and last
   session, with the character editor, the kind switch, "log in now" and
   "retire".

Stop it with Ctrl-C: running sessions finish, then the database is closed. The
database is `./data/bots.sqlite` unless `BOT_DB_PATH` says otherwise. Delete it
and the bots are strangers again: new keys cannot be recovered for the old
empires, so retire those from `/admin/bots` first.

### The sandbox run

`pnpm bots:sim` plays days of an age in seconds, in memory, with no game
running and no network. It is the tool for comparing models and tuning the
thresholds at the top of each playbook.

```bash
pnpm bots:sim --bots 30 --clans 2 --clan-size 6 --days 5 --seed 1
```

| Flag | Default | Meaning |
|---|---|---|
| `--bots` | 30 | AI rulers to found |
| `--clans` | 2 | bot clans |
| `--clan-size` | 6 | bots sworn to each bot clan |
| `--days` | 5 | game days to play (144 ticks each) |
| `--seed` | 1 | the run's seed |
| `--guide-share` | 0.2 | share of bots that are guide agents |
| `--aggressors` | 0 | scripted "human" empires that attack the bots (below) |
| `--recruiters` | 0 | scripted human clan leaders who recruit the bots (below) |
| `--follow NAME` | off | also print that bot's session log, one line a login |
| `--events [N]` | off | also print every battle in order, at most N lines (200 if N is left out) |
| `--llm` | off | use the models named in the environment; needs `OPENROUTER_API_KEY` |
| `--json` | off | print the whole result as one JSON object |

It prints, per temper and per kind, the average score, population, regulars,
sessions and actions; the top ten; how many bots starved at any point; wars
declared; and commands refused by directives, with the commonest reasons. On
the rules a run is deterministic for its seed, so two runs that differ by one
threshold can be compared line for line. With `--llm` the models' answers are
not repeatable, and the run costs tokens.

Below that it prints what the bots' wars cost and earn. Every table has a row
for each character (friendly, neutral, angry) and one for all the bots.
Battles are read from the world as the run goes, because the world keeps only
its newest 300.

| Section | What it shows |
|---|---|
| Attacks made | per bot per game day: attacks by mode (raid, castle attack, bombardment, revenge), how many were fought and how many the defender yielded to, wins and losses in the fights, and attacks suffered |
| Loot | gold and goods taken and lost per bot per day, and the net. Storehouse loot only; salvage off the dead is left out |
| Losses | regulars and sellswords lost attacking and defending, per bot per day; `buyMercs` commands and the gold they cost, measured as the fall in the purse across each accepted command |
| Revenges open, and stamina | read once a game hour: the average and the most revenges open against a bot, the share of readings with four or more, and attacks made by a bot that had four or more open at that moment (should be 0); stamina at launch and on average |
| Victims | distinct rulers a bot attacked per day and over the run; the share of attacks on humans, on other bots and on the seeded passive empires; attacks on a bot sworn to the same bot clan (should be 0) |
| Grudges | ledger rows seen past each bot's help mark and retaliation mark (at any hourly reading, and at the end), and attacks on a ruler who was past the attacker's retaliation mark as the order was given |
| Covert work | scout and spy missions and covert turns per bot per day; spies caught |
| The economy | a row at the founding, every 5 game days and on the last day: civilians, regulars, sellswords, producer level, wall level, settlers a day with its four parts, free beds, gold, goods, the share of gold and of goods lying outside the stores, food grown and eaten per tick; then the median day of the first Drill Yard and the first Ranger's Lodge |
| Clans | each bot clan's members, Hall, Storage and Wonder, and its wars |
| Looks wrong | bots that starved, shrank, lost every regular, never attacked, attacked with four revenges open or attacked their own clan |

Two kinds of scripted outsider exercise the war, clan and grudge playbooks
without an LLM. They are test fixtures: their gold, food and armies are written
straight onto the world, and only their attacks and clan commands go through
the game's rules. Their choices are drawn from the run's seed.

- `--aggressors N` founds N human empires. Each attacks a random bot three
  times a game day (a raid two times in three, otherwise a castle attack) and
  takes every revenge it holds. Its army is kept at 1.5 times the average
  bot's, and it is given people until it weighs what the average bot does,
  since the game refuses an attack on an empire 1.75 times the attacker's
  score. A bot keeps its newcomer shield for three days, so run at least four.
  The report says what the bots did about each: grudges formed, how many bots
  passed their marks, revenges taken, and attacks made as retaliation.
- `--recruiters N` founds N human clan leaders. Each founds a clan, invites
  three free-agent bots a day (and keeps asking when full, so the cap is
  tested), and gives a deposit order and a posture order a day. The report
  says how many bots joined, how each order was answered, what the bots
  deposited, and the most AI rulers in any human clan (the game allows two).

```bash
pnpm bots:sim --bots 30 --clans 2 --clan-size 8 --days 10 --seed 1 --aggressors 2 --recruiters 2
pnpm bots:sim --days 10 --aggressors 2 --events 100 --follow Dorford
```

`--follow` takes a bot's name as the top ten prints it; a name that is not in
the run is refused with the list of names that are.

### Shadow mode

`BOT_SHADOW=1 pnpm bots` runs every session in full — briefing, brain,
directives — but holds back every command: each is logged as
`shadow: would send <name> {args}` and answered "ok". Use it to try a new model
or guide against the live world without touching it. Founding and retiring
still go through, since a shadow bot needs an empire to read. Nothing lands,
so each login sees the same world and plans much the same moves.

### Deployment

`bots/Dockerfile` and `bots/fly.toml` are modelled on `worldService/`. One
small machine, one volume for the SQLite file, no public HTTP service.

```bash
fly apps create woe-bots
fly volumes create woe_bots --size 1 --region iad -a woe-bots
fly secrets set -a woe-bots WOE_OPERATOR_KEY=woe_op_... BOT_ADMIN_SECRET=$(openssl rand -hex 24)
fly deploy . -c bots/fly.toml          # after setting WOE_GAME_URL in bots/fly.toml
```

- **Run exactly one machine.** Two would log every bot in twice.
- The admin API listens on Fly's private network only
  (`http://woe-bots.internal:8790`, or `fly proxy 8790 -a woe-bots`). A game
  hosted outside that network cannot reach it; `fly.toml` explains how to
  publish the port if you choose to.
- On the game, set `BOT_SERVER_URL` and `BOT_ADMIN_SECRET` to match.
- Anywhere else Docker runs: `docker build -f bots/Dockerfile -t woe-bots .`,
  mount a volume at `/data`, and set the variables below.

### Environment

On the bot server:

| Var | Default | Meaning |
|---|---|---|
| `WOE_GAME_URL` | `http://localhost:3000` | the game's base URL |
| `WOE_OPERATOR_KEY` | — (required) | an operator key (`woe_op_…`) minted on the game's `/admin` page |
| `OPENROUTER_API_KEY` | — | optional; absent = every bot runs on the rules |
| `BOT_PRIMARY_MODEL` | a placeholder | OpenRouter model id for the main brain; choose your own |
| `BOT_CHEAP_MODEL` | a placeholder | OpenRouter model id for the cheap brain; choose your own |
| `BOT_GUIDE_SHARE` | `0.2` | share of NEW bots that are guide agents, 0–1 |
| `BOT_DB_PATH` | `./data/bots.sqlite` | the SQLite file (a volume in production) |
| `BOT_CONCURRENCY` | `4` | sessions run at once |
| `BOT_PER_BOT_DAILY_TOKENS` | `1000000` | tokens one bot may spend in a UTC day before it falls back to the rules |
| `BOT_GLOBAL_DAILY_TOKENS` | `30000000` | tokens all bots together may spend in a UTC day |
| `BOT_ADMIN_PORT` | `8790` | the admin API's port |
| `BOT_ADMIN_HOST` | `127.0.0.1` | the interface it listens on (`::` in the container) |
| `BOT_ADMIN_SECRET` | — | at least 16 characters; without it the admin API does not start |
| `BOT_SHADOW` | `0` | `1` = sessions run but no command is sent |

On the game (for `/admin/bots`):

| Var | Meaning |
|---|---|
| `BOT_SERVER_URL` | where the bot server's admin API listens, e.g. `http://localhost:8790` |
| `BOT_ADMIN_SECRET` | the same secret the bot server was started with |

The model defaults and both token budgets are placeholders (`config.ts`); the
owner sets them after comparing models in the sandbox.

### The admin API

Every route needs `Authorization: Bearer <BOT_ADMIN_SECRET>`. No route returns
a bot's agent key.

| Route | Does |
|---|---|
| `GET /health` | `{ ok, bots, due, lastLoopAt }` |
| `GET /bots` | every bot, with its latest session |
| `GET /bots/:id` | one bot: character, last 8 sessions, digests, lessons, grudges, appointments, today's spend |
| `PUT /bots/:id/character` | a partial `Character`; every field is clamped |
| `PUT /bots/:id/kind` | `{ "kind": "playbook" \| "guide" }` |
| `POST /bots/:id/login` | make it due now |
| `POST /bots/:id/retire` | retire it in the game and stop running it |
| `GET /lessons` · `DELETE /lessons/:id` | the shared lessons; strike one |
