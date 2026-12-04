// Block or unblock one ruler's letters (spec/ai_bots.md, "Keeping it safe and
// cheap"). Shown on a ruler's profile and in the letters thread with them.
// Never rendered for the viewer's own empire: the caller leaves it out.

import { Btn } from "@/components/Btn";
import { CmdForm } from "@/components/CmdForm";

export function BlockLetters({
  targetId,
  name,
  blocked,
  path,
}: {
  targetId: string;
  name: string;
  /** Whether the viewer already refuses this ruler's letters. */
  blocked: boolean;
  path: string;
}) {
  return (
    <CmdForm name={blocked ? "unblockRuler" : "blockRuler"} path={path}>
      <input type="hidden" name="targetId" value={targetId} />
      {blocked && <span style={{ color: "var(--warn)", fontWeight: 400 }}>Blocked.</span>}
      <Btn
        className="btn btn-mini"
        title={
          blocked
            ? `Let letters from ${name} reach you again.`
            : `Stop letters from ${name} reaching you. You can still write to them.`
        }
      >
        {blocked ? "Unblock" : "Block letters"}
      </Btn>
    </CmdForm>
  );
}
