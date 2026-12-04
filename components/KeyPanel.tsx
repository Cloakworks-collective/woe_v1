import Link from "next/link";
import { revokePlayerKey } from "@/app/actions";
import { KeyMint } from "@/components/auth/KeyMint";
import { Panel } from "@/components/Panel";
import { listKeysForAccount } from "@/lib/server/apiKeys";
import { sessionActor } from "@/lib/server/identity";

/**
 * API keys, on the Command View — how the terminal client and the Claude Code
 * plugin reach this account (spec/auth.md §5).
 *
 * A key is not a login. It opens the API for this account's empire and
 * nothing else: it cannot sign in to the website, and it can be revoked here
 * without touching the account. Only its hash is stored, so the secret is
 * shown once, at the moment it is minted, and never again.
 *
 * This replaced the "magic link" panel, which displayed the one secret that
 * WAS the account — in the clear, on every visit.
 */
export async function KeyPanel() {
  const actor = await sessionActor();
  if (!actor) return null;

  if (!actor.verified) {
    return (
      <Panel title="🔑 Rule from the terminal">
        <p style={{ fontSize: 14.5 }}>
          API keys belong to a saved account. <Link href="/save">Save your kingdom</Link> and you
          can mint one for the terminal client.
        </p>
      </Panel>
    );
  }

  const keys = await listKeysForAccount(actor.accountId);

  return (
    <Panel title="🔑 Rule from the terminal">
      <details>
        <summary style={{ cursor: "pointer", fontSize: 14.5 }}>
          API keys for the terminal client and the Claude Code plugin
          {keys.length > 0 ? ` — ${keys.length} live` : ""}
        </summary>
        <p style={{ fontSize: 13.5, color: "var(--ink-soft)", margin: "8px 0" }}>
          A key plays this account&apos;s empire from <code>node cli/woe.mjs link {"<key>"}</code>.
          It cannot sign in to the website, and revoking it here cuts it off at once. It is shown
          only when minted — if you lose one, revoke it and mint another.
        </p>
        <KeyMint />
        {keys.length > 0 && (
          <table className="tbl" style={{ marginTop: 10 }}>
            <thead>
              <tr>
                <th>Key</th>
                <th>Minted</th>
                <th>Last used</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => (
                <tr key={k.id}>
                  <td>{k.label ?? "Unnamed key"}</td>
                  <td>{new Date(k.createdAt).toLocaleDateString()}</td>
                  <td>{k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleDateString() : "never"}</td>
                  <td style={{ textAlign: "right" }}>
                    <form action={revokePlayerKey}>
                      <input type="hidden" name="id" value={k.id} />
                      <button className="btn btn-no" type="submit">
                        Revoke
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </details>
    </Panel>
  );
}
