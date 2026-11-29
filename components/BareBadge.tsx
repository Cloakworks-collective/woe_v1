import { ReqTip } from "./CostTip";

/**
 * The unshielded-regulars warning.
 *
 * Damage walks light → medium → heavy and empties each rank before the next,
 * so sellswords in a cheaper rank shield completely and sellswords in the same
 * rank take most of what lands. The badge fires when a rank of an arm holds
 * regulars with no hired blades at that rank or any cheaper one, and names
 * which ranks.
 */
export function BareBadge({ arm, tiers }: { arm: string; tiers: string[] }) {
  if (tiers.length === 0) return null;
  const which = tiers.join(", ");
  const all = tiers.length === 3;
  return (
    <ReqTip
      heading={all ? `Every rank of your ${arm} stands bare` : `Your ${which} ${arm} stand bare`}
      body={`No hired ${arm} at ${all ? "any rank" : "that rank or a cheaper one"}. A blow kills the cheapest rank first and empties it before the next is touched, so sellswords in a cheaper rank shield your own completely and sellswords in the same rank take most of what lands. With neither, every blow that reaches these lands on real population, and dead regulars are gone for good.`}
      note={`Hire ${arm} on The Army page at ${all ? "any rank" : `the ${which} rank or a cheaper one`} — blades that die first.`}
    >
      <span className="bare-badge">
        <span aria-hidden="true">🛡</span>✗ bare{!all && <> · {which}</>}
      </span>
    </ReqTip>
  );
}
