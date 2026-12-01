import { Btn } from "@/components/Btn";
import { CmdForm } from "@/components/CmdForm";

/**
 * One standing order, as a row of choices.
 *
 * A ruler picks ONE of a small set and it holds until they change it — where
 * the trebuchets aim, where the Tower Catapults aim, what the Fire Pots are
 * thrown at. Each choice says what it does on its own face, so nobody has to
 * open a guide to learn what "Duel" means; the one in force is marked and
 * cannot be pressed again.
 */
export function StandingOrder<K extends string>({
  icon,
  title,
  why,
  command,
  field,
  path,
  current,
  options,
  held,
}: {
  icon: string;
  title: string;
  /** One or two sentences on what the order governs. */
  why?: React.ReactNode;
  /** The pipeline command, and the form field it reads the choice from. */
  command: string;
  field: string;
  path: string;
  current: K;
  options: Record<K, { name: string; does: string }>;
  /** Stood down: the choices grey out and cannot be pressed, and the badge
   *  reads this instead of the choice (the sally's aim while the gates are shut). */
  held?: string;
}) {
  const keys = Object.keys(options) as K[];
  return (
    <li className="order">
      <div className="order-head">
        <span className="order-name">
          {icon} {title}
        </span>
        <span className={`order-state${held ? "" : " is-on"}`}>{held ?? options[current].name}</span>
      </div>
      {why && <p className="order-why">{why}</p>}
      <div className={`order-choices${held ? " is-held" : ""}`}>
        {keys.map((key) => {
          const on = key === current;
          return (
            <CmdForm name={command} path={path} key={key} inline={false} className="order-choice-form">
              <input type="hidden" name={field} value={key} />
              <Btn
                className={`order-choice${on ? " on" : ""}`}
                disabled={on || !!held}
                aria-pressed={on}
                title={on ? "This order is in force" : `Order: ${options[key].name}`}
              >
                <span className="order-choice-name">
                  {on ? "✓ " : ""}
                  {options[key].name}
                </span>
                <span className="order-choice-does">{options[key].does}</span>
              </Btn>
            </CmdForm>
          );
        })}
      </div>
    </li>
  );
}
