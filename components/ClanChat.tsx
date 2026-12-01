// The clan's own hall talk, sitting where the clan actually is. The Forum keeps
// its tab too — this is the same channel, not a second one.

import Link from "next/link";
import { Btn } from "@/components/Btn";
import { CmdForm } from "@/components/CmdForm";
import { ReqTip } from "@/components/CostTip";
import { TextArea } from "@/components/TextArea";
import { CHAT, CLAN_PINS } from "@/lib/constants";
import { ticksAgo, type ClanPin } from "@/lib/engine";
import type { ForumMessage } from "@/lib/server/store";

export function ClanChat({
  messages,
  viewerId,
  nowTick,
  path = "/clan",
  pins = [],
  canPin = false,
}: {
  messages: ForumMessage[];
  viewerId: string;
  /** Current turn — the log stamps "3h ago", not a turn number. Nobody knows
   *  what turn 5,039 was; everyone knows what this morning was. */
  nowTick: number;
  path?: string;
  /** Notices the Leader or Vice has pinned, newest first. */
  pins?: ClanPin[];
  /** Leader or Vice: may pin a message and take a pin down. */
  canPin?: boolean;
}) {
  const pinned = new Set(pins.map((p) => p.id));
  return (
    <>
      {pins.length > 0 && (
        <div className="clanchat-pins">
          {pins.map((pin) => (
            <div key={pin.id} className="clanchat-pin">
              <div className="clanchat-pin-head">
                <span>
                  📌 <b>{pin.authorName}</b>
                  <span style={{ color: "var(--ink-soft)", fontSize: 12.5 }}> · {ticksAgo(pin.tick, nowTick)}</span>
                </span>
                {canPin && (
                  <CmdForm name="clanUnpin" path={path}>
                    <input type="hidden" name="pinId" value={pin.id} />
                    <Btn className="btn act-ghost btn-mini">Unpin</Btn>
                  </CmdForm>
                )}
              </div>
              <div className="comms-body">{pin.body}</div>
            </div>
          ))}
        </div>
      )}
      <div className="clanchat-log">
        {messages.length === 0 ? (
          <i>Silence in the hall. Be the first voice.</i>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="clanchat-line">
              <b style={{ color: m.authorId === viewerId ? "var(--warn)" : "#5a3b1c" }}>{m.authorName}</b>
              <span
                style={{ color: "var(--border)", fontSize: 12.5 }}
                title={`turn ${m.tick.toLocaleString("en-US")}`}
              >
                {" · "}
                {ticksAgo(m.tick, nowTick)}
              </span>
              {canPin && !pinned.has(m.id) && (
                <CmdForm name="clanPin" path={path} className="clanchat-pin-form">
                  <input type="hidden" name="messageId" value={m.id} />
                  <ReqTip
                    heading="Pin this above the hall"
                    body={`A pinned notice stays at the top for every member and is kept even after the hall forgets the message. The clan keeps ${CLAN_PINS}; pinning another takes down the oldest.`}
                  >
                    <Btn className="btn act-ghost btn-mini">📌 Pin</Btn>
                  </ReqTip>
                </CmdForm>
              )}
              <div className="comms-body">{m.body}</div>
            </div>
          ))
        )}
      </div>
      <CmdForm name="chat" path={path} inline={false} className="comms-form">
        <input type="hidden" name="channel" value="clan" />
        <TextArea name="body" ariaLabel="Message to your clan" placeholder="Speak to your clan…" maxLength={800} rows={4} />
        <ReqTip
          heading="Post to the clan"
          body="Only your own clan can read this channel."
          note={`The hall remembers its last ${CHAT.CLAN_HISTORY} messages — older words are lost for good.`}
        >
          <Btn className="btn">Post</Btn>
        </ReqTip>
      </CmdForm>
      <p style={{ fontSize: 12.5, color: "var(--ink-soft)", margin: "6px 0 0" }}>
        Last {CHAT.CLAN_HISTORY} messages kept · also in the{" "}
        <Link href="/messages">Letters</Link>.
      </p>
    </>
  );
}
