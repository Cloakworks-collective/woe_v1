import Link from "next/link";
import { notFound } from "next/navigation";
import { listAges } from "@/lib/server/ages";
import { adminAgeDelete } from "../../../ageActions";

export const dynamic = "force-dynamic";

// Deleting an age (spec/ages.md §12): three steps — what goes, that it cannot
// be undone, and the age's name typed out. Nothing is removed until the last.
export default async function DeleteAgePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ step?: string; err?: string }>;
}) {
  const { id } = await params;
  const { step: s, err } = await searchParams;
  const age = (await listAges({ fresh: true })).find((a) => a.id === id);
  if (!age) notFound();
  const step = s === "2" ? 2 : s === "3" ? 3 : 1;
  const draft = age.status === "draft";
  const open = age.status === "open";

  return (
    <>
      <p>
        <Link href={`/admin/ages/${id}`}>← {age.name}</Link>
      </p>
      <h1>Delete {age.name}</h1>
      {err && <p className="flat-notice is-bad">{err}</p>}

      {step === 1 && (
        <div className="flat-card">
          <h2>⚠️ First warning — what goes</h2>
          {draft ? (
            <p>This is a draft: only its name and the rules prepared in it are removed. No world exists yet.</p>
          ) : (
            <>
              {open && (
                <p className="flat-notice is-bad">
                  <b>{age.name} is the age being played right now.</b> Every player loses their empire at once, and
                  the game shows that no age is open until another is opened.
                </p>
              )}
              <p>Deleting removes, as if the age had never happened:</p>
              <ul>
                <li>its world — every empire, clan, Bazaar order, letter, clan message and report;</li>
                <li>its battle reports still on file;</li>
                <li>its ruleset and every amendment made to it;</li>
                <li>its page in the Annals{age.beta ? " (a beta has none)" : ""}, with its records and final ladder;</li>
                <li>its spectator snapshots.</li>
              </ul>
              <p>
                <b>Kept:</b> every account and sign-in, API keys, bot operators, and every other age.
              </p>
            </>
          )}
          <p className="flat-row" style={{ gap: 8 }}>
            <Link className="flat-btn is-danger" href={`/admin/ages/${id}/delete?step=2`}>
              I understand — continue
            </Link>
            <Link className="flat-btn is-ghost" href="/admin/ages">
              Keep it
            </Link>
          </p>
        </div>
      )}

      {step === 2 && (
        <div className="flat-card">
          <h2>⚠️ Second warning — this cannot be undone</h2>
          <p>
            There is no copy and no way back. {open ? "Players currently in the age will find it gone." : ""} If you
            only want the world to stop, <Link href="/admin/ages">end the age</Link> instead: an ended age keeps its
            world and its Annals.
          </p>
          <p className="flat-row" style={{ gap: 8 }}>
            <Link className="flat-btn is-danger" href={`/admin/ages/${id}/delete?step=3`}>
              Delete it anyway
            </Link>
            <Link className="flat-btn is-ghost" href="/admin/ages">
              Keep it
            </Link>
          </p>
        </div>
      )}

      {step === 3 && (
        <div className="flat-card">
          <h2>Type the age&apos;s name to delete it</h2>
          <form action={adminAgeDelete} className="flat-row" style={{ gap: 8, flexWrap: "wrap" }}>
            <input type="hidden" name="id" value={age.id} />
            <input name="typed" placeholder={age.name} autoComplete="off" required style={{ minWidth: 280 }} />
            <button className="flat-btn is-danger" type="submit">
              Delete {age.name} for good
            </button>
          </form>
        </div>
      )}
    </>
  );
}
