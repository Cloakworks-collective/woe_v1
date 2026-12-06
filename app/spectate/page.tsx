"use client";

// §14.5 — the public live spectator view: the Watchtower. Polls /api/spectate
// every few seconds and renders the latest tick snapshot (top ladder + crown
// clocks). No auth, no per-viewer recomputation: every spectator reads the
// same one indexed row. Drawn in the landing page's language — dusk over the
// realm, parchment below, each race shown by its champion.

import { useEffect, useState } from "react";
import Link from "next/link";
import { ART_VERSION } from "@/components/Art";
import { ARMY_FLOORS, HOLD_CLOCKS, RACE_NAMES } from "@/lib/constants";
import type { Race } from "@/lib/constants/races";
import { fmt } from "@/lib/format";

const MS_PER_HOUR = 3_600_000;
const POLL_MS = 5_000;
/** News younger than this is "fresh": the torch beside the turn is lit. */
const FRESH_MS = 15 * 60_000;

interface CrownHold {
  holderId?: string;
  name?: string;
  cumMs: number;
  streakMs: number;
}
interface Snapshot {
  empty?: boolean;
  eraNumber: number;
  eraName: string;
  tick: number;
  capturedAt: string;
  ladder: { id: string; name: string; race: string; score: number; pop: number; clanId?: string }[];
  crown: { overlord: CrownHold; clan: CrownHold; winner?: { kind: string; name: string } };
}

/** "just now", "4 minutes ago", "2 days ago". */
function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

/** The watchtower, drawn: a crenellated keep with a lit window and a pennant. */
function TowerMark() {
  return (
    <svg className="wt-mark" viewBox="0 0 64 72" fill="none" aria-hidden>
      <path d="M44 6 V2 L56 6 L44 10" fill="#9b2f2a" stroke="#f2d796" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M44 2 V18" stroke="#f2d796" strokeWidth="2" strokeLinecap="round" />
      <path
        d="M14 70 V26 H18 V18 H24 V26 H29 V18 H35 V26 H40 V18 H46 V26 H50 V70 Z"
        stroke="#f2d796"
        strokeWidth="2.5"
        strokeLinejoin="round"
        fill="rgba(242,215,150,.08)"
      />
      <path d="M14 34 H50" stroke="#f2d796" strokeWidth="1.5" opacity=".6" />
      <path d="M28 48 a4 4 0 0 1 8 0 V56 H28 Z" fill="#e9a44a" stroke="#f2d796" strokeWidth="1.5" />
      <path d="M26 70 V64 a6 6 0 0 1 12 0 V70" stroke="#f2d796" strokeWidth="2" />
    </svg>
  );
}

function Track({ heldMs, targetHours, label }: { heldMs: number; targetHours: number; label: string }) {
  const held = heldMs / MS_PER_HOUR;
  const pct = Math.max(0, Math.min(100, (held / targetHours) * 100));
  return (
    <div className="wt-track-row">
      <span className="wt-track-label">{label}</span>
      <span className="wt-track" aria-hidden>
        <span className={`wt-track-fill${pct >= 100 ? " is-full" : ""}`} style={{ width: `${pct}%` }} />
      </span>
      <b className="wt-track-val">
        {held.toFixed(1)} / {targetHours}h
      </b>
    </div>
  );
}

function Crown({ title, hold, extraMs, empty }: { title: string; hold: CrownHold; extraMs: number; empty: string }) {
  return (
    <div className={`wt-crown${hold.name ? " is-held" : ""}`}>
      <h3>{title}</h3>
      <p className="wt-holder">{hold.name ?? <i>{empty}</i>}</p>
      <Track label="Held in all" heldMs={hold.cumMs + extraMs} targetHours={HOLD_CLOCKS.CUMULATIVE_HOURS} />
      <Track label="In a row" heldMs={hold.streakMs + extraMs} targetHours={HOLD_CLOCKS.STREAK_HOURS} />
    </div>
  );
}

export default function SpectatePage() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch("/api/spectate", { cache: "no-store" });
        const data = (await res.json()) as Snapshot;
        if (alive) {
          setSnap(data);
          setError(null);
        }
      } catch {
        if (alive) setError("The road to the realm is closed. Trying again…");
      }
    };
    load();
    const poll = setInterval(load, POLL_MS);
    const tick = setInterval(() => setNow(Date.now()), 1000); // live-animate the streak
    return () => {
      alive = false;
      clearInterval(poll);
      clearInterval(tick);
    };
  }, []);

  const ready = snap && !snap.empty;
  const capturedMs = ready ? new Date(snap.capturedAt).getTime() : now;
  const fresh = now - capturedMs < FRESH_MS;

  // Live-animate a clock only for the reigning holder (ladder #1 still matches).
  const leaderId = ready ? snap.ladder[0]?.id : undefined;
  const o = ready ? snap.crown.overlord : { cumMs: 0, streakMs: 0 };
  const c = ready ? snap.crown.clan : { cumMs: 0, streakMs: 0 };
  const oExtra = ready && o.holderId && o.holderId === leaderId ? Math.max(0, now - capturedMs) : 0;

  return (
    <main className="wt">
      <div className="lp-grain" aria-hidden />
      <header className="wt-head">
        <TowerMark />
        <div>
          <p className="wt-eyebrow">The Watchtower</p>
          <h1 className="wt-title">{ready ? snap.eraName : "The realm"}</h1>
          <p className="wt-status">
            {ready ? (
              <>
                <span className={`wt-torch${fresh ? " is-lit" : ""}`} aria-hidden />
                Turn {fmt(snap.tick)} · the herald called {ago(now - capturedMs)}
              </>
            ) : snap?.empty ? (
              "No age is open. The next has not begun."
            ) : (
              error ?? "Climbing the tower…"
            )}
          </p>
        </div>
      </header>

      {ready && (
        <>
          {snap.crown.winner && (
            <p className="wt-winner">
              🏆 <b>{snap.crown.winner.name}</b> has won {snap.eraName}. The age is sealed.
            </p>
          )}

          <section className="wt-race" aria-label="The race for the throne">
            <h2 className="wt-h2">The race for the throne</h2>
            <div className="wt-crowns">
              <Crown title="Grand Overlord" hold={o} extraMs={oExtra} empty="No ruler holds the clock" />
              <Crown title="The clan crown" hold={c} extraMs={0} empty="No clan holds the clock" />
            </div>
            <p className="wt-rule">
              Hold first place for {HOLD_CLOCKS.CUMULATIVE_HOURS} hours in all and {HOLD_CLOCKS.STREAK_HOURS} in a row, with{" "}
              {fmt(ARMY_FLOORS.INDIVIDUAL)} people of your own ({fmt(ARMY_FLOORS.CLAN)} for a clan), and the age is yours.
            </p>
          </section>

          <section className="wt-ladder" aria-label="The ladder">
            <h2 className="wt-h2">The ladder</h2>
            <ol className="wt-list">
              {snap.ladder.map((p, i) => (
                <li key={p.id} className={`wt-entry${i === 0 ? " is-first" : ""}`}>
                  <span className="wt-rank">{i === 0 ? "♛" : i + 1}</span>
                  <span className="wt-face" aria-hidden>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={`/art/advisors/${p.race}/military.png?v=${ART_VERSION}`} alt="" />
                  </span>
                  <span className="wt-who">
                    <b>{p.name}</b>
                    <small>{RACE_NAMES[p.race as Race] ?? p.race}</small>
                  </span>
                  <span className="wt-num">
                    {fmt(p.score)}
                    <small>score</small>
                  </span>
                  <span className="wt-num">
                    {fmt(p.pop)}
                    <small>people</small>
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}

      <footer className="wt-foot">
        <Link href="/login" className="wt-cta">Found your own empire</Link>
      </footer>
    </main>
  );
}
