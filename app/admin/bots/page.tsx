import Link from "next/link";
import { CHARACTERS } from "@/bots/character";
import { RACE_NAMES } from "@/lib/constants";
import type { Race } from "@/lib/constants/races";
import { botServerConfigured, botServerHealth, getBot, listBots, sharedLessons, type BotDetail } from "@/lib/server/botServer";
import { fmt } from "@/lib/format";
import { botDeleteLesson, botLoginNow, botRetire, botSaveCharacter, botSetKind } from "../botActions";
import { CharacterEditor } from "./CharacterEditor";

export const dynamic = "force-dynamic";

// The AI rulers, as the bot server knows them (spec/ai_bots.md, "Hosting").
// The game stores a bot's empire like any player's; who the bot IS — its
// character, its history, what it has learned — lives on the bot server, and
// this room reads and edits it there. Nothing on this page changes the world.

/** "in 2h 10m", or "due now" once the moment has passed. */
function until(ms: number, now: number): string {
  const m = Math.round((ms - now) / 60_000);
  if (m <= 0) return "due now";
  if (m < 60) return `in ${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `in ${h}h ${m % 60}m`;
  return `in ${Math.floor(h / 24)}d ${h % 24}h`;
}

function ago(ms: number, now: number): string {
  const m = Math.floor((now - ms) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m ago`;
  return `${Math.floor(h / 24)}d ${h % 24}h ago`;
}

const raceName = (race: string): string => RACE_NAMES[race as Race] ?? race;

function NotConnected({ configured }: { configured: boolean }) {
  return (
    <div className="flat-card">
      <h2>AI rulers</h2>
      {configured ? (
        <>
          <p className="flat-notice is-bad">The bot server did not answer.</p>
          <p className="flat-sub">
            <code>BOT_SERVER_URL</code> and <code>BOT_ADMIN_SECRET</code> are set, but nothing answered there with that
            secret. Check that the bot server is running (<code>pnpm bots</code>), that it was started with the same{" "}
            <code>BOT_ADMIN_SECRET</code>, and that the URL reaches its admin port (8790 unless{" "}
            <code>BOT_ADMIN_PORT</code> says otherwise).
          </p>
        </>
      ) : (
        <>
          <p className="flat-sub">The bot server is not configured, so there is nothing to show here yet.</p>
          <p>
            The bots run on a separate service with its own database. To connect this console to it, set two
            variables in the game&apos;s environment (<code>.env.local</code> in development) and restart the game:
          </p>
          <pre style={{ overflowX: "auto" }}>
            {"BOT_SERVER_URL=http://localhost:8790\nBOT_ADMIN_SECRET=<the secret the bot server was started with>"}
          </pre>
          <p className="flat-hint">
            Starting the bot server itself is described in <code>bots/README.md</code>, under &quot;Running it&quot;:
            create an operator key on the <Link href="/admin">Overview</Link> page, then run <code>pnpm bots</code>{" "}
            with <code>WOE_GAME_URL</code>, <code>WOE_OPERATOR_KEY</code> and <code>BOT_ADMIN_SECRET</code> set.
          </p>
        </>
      )}
    </div>
  );
}

function Detail({ bot, now }: { bot: BotDetail; now: number }) {
  return (
    <div className="flat-card" id="bot">
      <div className="flat-row" style={{ justifyContent: "space-between" }}>
        <h2 style={{ margin: 0 }}>
          {bot.name}
          {bot.retired && <span className="flat-pill is-banned" style={{ marginLeft: 8 }}>retired</span>}
        </h2>
        <Link href="/admin/bots" className="flat-btn is-ghost is-small flat-shrink">Close</Link>
      </div>
      <p className="flat-sub">
        {raceName(bot.race)} · {bot.kind} agent · {bot.temper}
        {bot.spokenFor ? ` · sworn to ${bot.spokenFor}${bot.founder ? " (its leader)" : ""}` : " · free agent"} ·{" "}
        {bot.retired ? "no further logins" : `next login ${until(bot.nextLoginMs, now)}`} · today&apos;s spend{" "}
        {fmt(bot.spendToday.tokensIn + bot.spendToday.tokensOut)} tokens in {fmt(bot.spendToday.calls)} calls
      </p>

      <div className="flat-row" style={{ marginBottom: 14 }}>
        <form action={botSetKind} className="flat-row flat-shrink" style={{ gap: 6 }}>
          <input type="hidden" name="botId" value={bot.botId} />
          <select name="kind" defaultValue={bot.kind} aria-label="Kind">
            <option value="playbook">playbook agent (picks playbooks)</option>
            <option value="guide">guide agent (reads guides, issues commands)</option>
          </select>
          <button className="flat-btn is-ghost" type="submit">Set kind</button>
        </form>
        {!bot.retired && (
          <>
            <form action={botLoginNow} className="flat-shrink">
              <input type="hidden" name="botId" value={bot.botId} />
              <button className="flat-btn is-ghost" type="submit">Log in now</button>
            </form>
            <form action={botRetire} className="flat-shrink">
              <input type="hidden" name="botId" value={bot.botId} />
              <button className="flat-btn is-danger" type="submit">Retire</button>
            </form>
          </>
        )}
      </div>
      <p className="flat-hint">
        Retiring is for good: the bot stops logging in and its empire stands unmanned until the age ends. An edit
        made while the bot is mid-session is applied when that session ends.
      </p>

      <hr style={{ border: 0, borderTop: "1px solid var(--flat-line)", margin: "14px 0" }} />
      <h3>Character</h3>
      {/* Keyed by what is stored, so a save (or a clamp) resets the form to it. */}
      <CharacterEditor key={JSON.stringify(bot.character)} botId={bot.botId} character={bot.character} defaults={CHARACTERS} action={botSaveCharacter} />

      <hr style={{ border: 0, borderTop: "1px solid var(--flat-line)", margin: "14px 0" }} />
      <h3>Last sessions</h3>
      {bot.sessions.length === 0 ? (
        <p className="flat-hint">It has not logged in yet this age.</p>
      ) : (
        <div className="flat-scroll">
          <table className="flat-tbl">
            <thead>
              <tr>
                <th>When</th>
                <th className="num">Tick</th>
                <th>Mode</th>
                <th>Brain</th>
                <th className="num">Actions</th>
                <th className="num">Tokens</th>
                <th>What it did</th>
              </tr>
            </thead>
            <tbody>
              {bot.sessions.map((s) => (
                <tr key={s.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{ago(s.atMs, now)}</td>
                  <td className="num">{fmt(s.tick)}</td>
                  <td>{s.mode}</td>
                  <td>{s.brain}</td>
                  <td className="num">{fmt(s.actions)}</td>
                  <td className="num">{fmt(s.tokensIn + s.tokensOut)}</td>
                  <td>{s.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {bot.digests.length > 0 && (
        <>
          <h3 style={{ marginTop: 16 }}>Digests</h3>
          <ul style={{ paddingLeft: 18 }}>
            {bot.digests.map((d) => (
              <li key={`${d.fromTick}-${d.toTick}`} style={{ marginBottom: 4 }}>
                <span className="flat-hint">ticks {fmt(d.fromTick)}–{fmt(d.toTick)}</span> {d.text}
              </li>
            ))}
          </ul>
        </>
      )}

      <h3 style={{ marginTop: 16 }}>Its own lessons</h3>
      {bot.lessons.length === 0 ? (
        <p className="flat-hint">None yet.</p>
      ) : (
        <ul style={{ paddingLeft: 18 }}>
          {bot.lessons.map((l) => (
            <li key={l.id} style={{ marginBottom: 4 }}>
              {l.text} <span className="flat-hint">weight {l.weight}</span>
            </li>
          ))}
        </ul>
      )}

      <h3 style={{ marginTop: 16 }}>Grudges</h3>
      {bot.grudges.length === 0 ? (
        <p className="flat-hint">It holds nothing against anyone.</p>
      ) : (
        <ul style={{ paddingLeft: 18 }}>
          {bot.grudges.map((g) => (
            <li key={g.playerId} style={{ marginBottom: 4 }}>
              <b>{g.name || g.playerId}</b> · {g.grudge} attacks counted (last at tick {fmt(g.lastAttackTick)}) · it
              has struck back {g.myAttacks} times{g.note ? ` · ${g.note}` : ""}
            </li>
          ))}
        </ul>
      )}

      {bot.appointments.length > 0 && (
        <>
          <h3 style={{ marginTop: 16 }}>Appointments</h3>
          <ul style={{ paddingLeft: 18 }}>
            {bot.appointments.map((a) => (
              <li key={a.id} style={{ marginBottom: 4 }}>
                tick {fmt(a.atTick)} · {a.kind}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export default async function AdminBotsPage({
  searchParams,
}: {
  searchParams: Promise<{ err?: string; ok?: string; bot?: string }>;
}) {
  const { err, ok, bot: openId } = await searchParams;
  const notice = (err || ok) && <p className={`flat-notice ${err ? "is-bad" : "is-good"}`}>{err ?? ok}</p>;

  const configured = botServerConfigured();
  const [health, bots] = configured ? await Promise.all([botServerHealth(), listBots()]) : [null, null];
  if (!health || !bots) {
    return (
      <>
        {notice}
        <NotConnected configured={configured} />
      </>
    );
  }

  const [open, lessons] = await Promise.all([openId ? getBot(openId) : null, sharedLessons()]);
  const now = Date.now();
  const live = bots.filter((b) => !b.retired);
  // Whoever logs in soonest first; the retired sink to the bottom.
  const rows = [...bots].sort((a, b) => Number(a.retired) - Number(b.retired) || a.nextLoginMs - b.nextLoginMs);

  return (
    <>
      {notice}

      {open && <Detail bot={open} now={now} />}
      {openId && !open && <p className="flat-notice is-bad">The bot server knows no such bot.</p>}

      <div className="flat-card">
        <h2>AI rulers</h2>
        <p className="flat-sub">
          {fmt(live.length)} bots on the bot server, {fmt(live.filter((b) => b.spokenFor).length)} sworn to a bot clan,{" "}
          {fmt(live.filter((b) => b.kind === "guide").length)} of them guide agents. {fmt(health.due)} due now. The
          scheduler {health.lastLoopAt ? `last looked ${ago(health.lastLoopAt, now)}` : "has not looked yet"}.
        </p>
        <div className="flat-scroll">
          <table className="flat-tbl">
            <thead>
              <tr>
                <th>Ruler</th>
                <th>Kind</th>
                <th>Temper</th>
                <th>Sworn to</th>
                <th>Next login</th>
                <th>Last session</th>
                <th>Brain</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => (
                <tr key={b.botId}>
                  <td>
                    <b>{b.name}</b>
                    {b.retired && <span className="flat-pill is-banned" style={{ marginLeft: 6 }}>retired</span>}
                    {!b.retired && !b.playerId && <span className="flat-pill" style={{ marginLeft: 6 }}>no empire</span>}
                    <div className="flat-hint">{raceName(b.race)}</div>
                  </td>
                  <td>{b.kind}</td>
                  <td>{b.temper}</td>
                  <td>
                    {b.spokenFor ?? <span className="flat-hint">free agent</span>}
                    {b.founder && <span className="flat-pill" style={{ marginLeft: 6 }}>leader</span>}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>{b.retired ? <span className="flat-hint">—</span> : until(b.nextLoginMs, now)}</td>
                  <td>
                    {b.latest ? (
                      <>
                        {b.latest.summary}
                        <div className="flat-hint">{ago(b.latest.atMs, now)} · tick {fmt(b.latest.tick)}</div>
                      </>
                    ) : (
                      <span className="flat-hint">not yet</span>
                    )}
                  </td>
                  <td>{b.latest?.brain ?? <span className="flat-hint">—</span>}</td>
                  <td>
                    <Link href={`/admin/bots?bot=${encodeURIComponent(b.botId)}#bot`} className="flat-btn is-ghost is-small">
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {bots.length === 0 && (
          <p className="flat-hint" style={{ marginTop: 8 }}>
            The bot server has founded nothing yet. It founds whatever the plan on the{" "}
            <Link href="/admin">Overview</Link> page is missing, at start and every ten minutes.
          </p>
        )}
      </div>

      <div className="flat-card">
        <h3>Shared lessons</h3>
        <p className="flat-sub">
          Short standing rules every bot reads. A lesson reaches this pool when several bots learn it on their own;
          strike any that is wrong.
        </p>
        {lessons.length === 0 ? (
          <p className="flat-hint">None yet.</p>
        ) : (
          <ul style={{ paddingLeft: 18 }}>
            {lessons.map((l) => (
              <li key={l.id} style={{ marginBottom: 6 }}>
                {l.text} <span className="flat-hint">weight {l.weight} · era {l.eraNumber}</span>
                <form action={botDeleteLesson} style={{ display: "inline", marginLeft: 8 }}>
                  <input type="hidden" name="lessonId" value={l.id} />
                  <button className="flat-btn is-ghost is-small" type="submit">Strike</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
