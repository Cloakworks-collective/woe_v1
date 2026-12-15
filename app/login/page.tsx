import { redirect } from "next/navigation";
import Link from "next/link";
import { Flash } from "@/components/Flash";
import { ART_VERSION } from "@/components/Art";
import { NameField } from "@/components/NameField";
import { RACES, RACE_NAMES } from "@/lib/constants";
import type { Race, RaceModifiers } from "@/lib/constants/races";
import { devVerify } from "@/app/actions";
import { FoundingForm, RaiseButton } from "@/components/auth/FoundingForm";
import { Turnstile } from "@/components/auth/Turnstile";
import { turnstileSiteKey } from "@/lib/server/turnstile";
import { SignInButtons } from "@/components/auth/SignInButtons";
import { NEWCOMER_SHIELD_HOURS, TURN_MINUTES } from "@/lib/constants";
import { START } from "@/lib/constants/balance";
import { devOpenAdmin } from "@/lib/server/admin";
import { currentPlayerId } from "@/lib/server/auth";
import { devAuthEnabled, sessionActor } from "@/lib/server/identity";
import { getWorld } from "@/lib/server/world";

export const dynamic = "force-dynamic";

// The six peoples, each shown by its Military Advisor standing for it at the
// muster. Tone = the race's heraldic tincture, for its banner. Boon is honest
// to the race modifiers in lib/constants/races.ts.
const CHAMPIONS: { race: Race; tone: string; boon: string }[] = [
  { race: "human", tone: "#9b2f2a", boon: "Plenty & spycraft" },
  { race: "elf", tone: "#3f6a33", boon: "Archers & the greenwood" },
  { race: "orc", tone: "#a3501f", boon: "The cavalry horde" },
  { race: "troll", tone: "#4f6273", boon: "Stone & siege engines" },
  { race: "dwarf", tone: "#8a6a2f", boon: "The iron wall" },
  { race: "gnoll", tone: "#9a7a1f", boon: "Jackal spymasters" },
];

// The war ledger: every race modifier against an unmodified 1.0, drawn as a
// bar out of a centre line (lib/constants/races.ts; balanced by equal-cost
// army power, not sum-zero). For costs, lower is the gift.
const LEDGER: { group: string; rows: { label: string; get: (m: RaceModifiers) => number; goodWhenLow?: boolean }[] }[] = [
  {
    group: "The land",
    rows: [
      { label: "Food", get: (m) => m.production.food },
      { label: "Wood", get: (m) => m.production.wood },
      { label: "Stone", get: (m) => m.production.stone },
      { label: "Ore", get: (m) => m.production.ore },
    ],
  },
  {
    group: "The host",
    rows: [
      { label: "Footmen", get: (m) => m.units.footman },
      { label: "Archers", get: (m) => m.units.archer },
      { label: "Cavalry", get: (m) => m.units.cavalry },
      { label: "Siege", get: (m) => m.siege },
    ],
  },
  {
    group: "The walls & the shadows",
    rows: [
      { label: "Defence", get: (m) => m.defence },
      { label: "Walls", get: (m) => m.walls },
      { label: "Spying", get: (m) => m.spy },
      { label: "Scouting", get: (m) => m.scout },
    ],
  },
];

/** How far a bar reaches: ±40% fills its half of the track. */
const LEDGER_SPAN = 40;

function LedgerRow({ label, value, goodWhenLow }: { label: string; value: number; goodWhenLow?: boolean }) {
  const pct = Math.round((value - 1) * 100);
  const good = goodWhenLow ? pct < 0 : pct > 0;
  const reach = Math.min(1, Math.abs(pct) / LEDGER_SPAN);
  return (
    <div className="lp-row">
      <span className="lp-row-label">{label}</span>
      <span className="lp-track" aria-hidden>
        {pct !== 0 && (
          <span
            className={`lp-bar ${good ? "is-gift" : "is-burden"} ${pct > 0 ? "to-right" : "to-left"}`}
            style={{ ["--reach" as string]: reach }}
          />
        )}
      </span>
      <b className={`lp-row-val ${pct === 0 ? "is-even" : good ? "is-gift" : "is-burden"}`}>
        {pct === 0 ? "—" : pct > 0 ? `+${pct}%` : `${pct}%`}
      </b>
    </div>
  );
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ err?: string; dev?: string }>;
}) {
  const { err, dev } = await searchParams;
  const world = await getWorld();

  // Already on a throne? Straight back to it — /login is for founding.
  const sessionId = await currentPlayerId(world);
  if (sessionId && world.players[sessionId] && !world.players[sessionId].banned && !err) {
    redirect("/");
  }

  // Signed in with no empire in THIS age is the normal state of a returning
  // player on the first day of a new one. They get the same founding form, not
  // a sign-in prompt — and founding will bind to the account they already have,
  // so the page can say so plainly instead of pretending they are a stranger.
  const actor = await sessionActor();
  const returning = Boolean(actor?.verified) && !sessionId;
  // No real sign-in configured and not a production build: a local stand-in.
  const devAuth = devAuthEnabled();

  // Entering an existing empire without its token is a debug power, so it lives
  // in the Crown Chamber now. Point there only while the chamber is unlocked.
  // Shown only when asked for with `/login?dev` — the landing page should look
  // like the landing page, even on a developer's machine. The parameter is not
  // a key: it only reveals a link, and the chamber decides for itself who may
  // enter (it is open only with no ADMIN_PASSWORD and outside production).
  const devDoor = dev !== undefined && devOpenAdmin();
  const contending = Object.keys(world.players).length;

  const shield = NEWCOMER_SHIELD_HOURS;
  const souls = START.IDLE_PEASANTS + START.LIGHT_FOOTMEN;

  return (
    <main className="lp">
      <div className="lp-grain" aria-hidden />

      <header className="lp-top">
        <span className="lp-dateline">
          {world.meta.eraName} <i aria-hidden>·</i> turn {world.meta.tickNumber.toLocaleString("en-US")} <i aria-hidden>·</i>{" "}
          {contending} {contending === 1 ? "banner" : "banners"} raised
        </span>
        <a className="lp-watch" href="/spectate">Watch the realm live →</a>
      </header>

      <FoundingForm signIn={!devAuth}>
        <section className="lp-hero">
          {err && (
            <div className="lp-flash">
              <Flash err={err} />
            </div>
          )}
          <h1 className="lp-title">
            War <span>of</span> Empires
          </h1>
          <p className="lp-tagline">Choose your people. Raise a banner. Race for the throne.</p>

          {(world.meta.betweenAges || world.meta.endedAt) && (
            <div className="lp-flash">
              <Flash
                err={
                  world.meta.betweenAges
                    ? "No age is open. The next one has not begun — come back when it dawns."
                    : `${world.meta.eraName} has ended. Its final ladder stands; the next age has not begun.`
                }
              />
            </div>
          )}

          {/* THE MUSTER — six champions on the rampart. The chosen one steps
              into the torchlight; :has() does the rest, no script. */}
          <fieldset className="lp-muster">
            <legend className="lp-sr">Choose your people</legend>
            {CHAMPIONS.map(({ race, tone, boon }, i) => (
              <label key={race} className="lp-champ" style={{ ["--tone" as string]: tone }}>
                <input type="radio" name="race" value={race} defaultChecked={i === 0} />
                <span className="lp-banner" aria-hidden />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="lp-figure" src={`/art/advisors/${race}/military.png?v=${ART_VERSION}`} alt="" width={192} height={192} />
                <span className="lp-name">{RACE_NAMES[race]}</span>
                <span className="lp-boon">{boon}</span>
              </label>
            ))}
            <span className="lp-rampart" aria-hidden />
          </fieldset>
        </section>

        {/* The war ledger of the chosen people — swaps with the radio via :has(). */}
        <section className="lp-ledger" aria-live="polite">
          {CHAMPIONS.map(({ race, boon }) => (
            <div key={race} className="lp-ledger-race" data-race={race}>
              <h2 className="lp-ledger-title">
                The {RACE_NAMES[race]}
                <span>{boon}</span>
              </h2>
              {LEDGER.map((g) => (
                <div key={g.group} className="lp-ledger-group">
                  <h3>{g.group}</h3>
                  {g.rows.map((r) => (
                    <LedgerRow key={r.label} label={r.label} value={r.get(RACES[race])} goodWhenLow={r.goodWhenLow} />
                  ))}
                </div>
              ))}
            </div>
          ))}
        </section>

        <section className="lp-charter">
          <h2 className="lp-charter-title">Found your empire</h2>
          <div className="lp-charter-row">
            <NameField />
            <RaiseButton label={returning ? "Raise the banner" : "Play now — no account"} />
            {!returning && <Turnstile siteKey={turnstileSiteKey()} />}
          </div>
          <p className="lp-fine">
            {returning ? (
              <>Welcome back. This founds <b>this age&apos;s</b> empire under your account — the name and the people are yours to choose again.</>
            ) : (
              <>
                You begin with {START.GOLD.toLocaleString("en-US")} gold, {START.RESOURCES_EACH.toLocaleString("en-US")} of each
                resource, {souls.toLocaleString("en-US")} souls and a {shield}-hour shield. A guest kingdom lasts {shield} hours —{" "}
                <b>save it</b> any time to keep it.
              </>
            )}
          </p>
        </section>
      </FoundingForm>

      <section className="lp-gate">
        <h2>{returning ? "Signed in" : "Played before?"}</h2>
        {returning ? (
          <p className="lp-fine">
            Your account is recognised — you have no empire in <b>{world.meta.eraName}</b> yet. Raise a banner and the age is yours.
          </p>
        ) : devAuth ? (
          <div className="gate-keys">
            <form action={devVerify}>
              <button className="gate-key" type="submit">
                <span className="gate-key-mark" aria-hidden>⚙</span>
                <span>Dev — enter as a saved account</span>
              </button>
            </form>
            <p className="gate-note">No sign-in is configured here (no database or auth secret), so this local stand-in replaces Google.</p>
          </div>
        ) : (
          <>
            <SignInButtons />
            <p className="gate-note">One account, kept across every age.</p>
          </>
        )}
        {devDoor && (
          <p className="lp-fine">
            ⚙ The chamber is unlocked — enter any empire from the <a href="/admin">Crown Chamber →</a>
          </p>
        )}
      </section>

      <footer className="lp-foot">
        One turn every {TURN_MINUTES} minutes · settlers arrive at dawn · the ladder is the world.
        <span className="lp-foot-links"><Link href="/terms">Terms &amp; Privacy</Link></span>
      </footer>
    </main>
  );
}
