"use client";

// Mint an API key and show its secret — once. The server keeps only a hash, so
// this is the single moment the secret exists anywhere it can be copied from.

import { useActionState } from "react";
import { mintPlayerKey, type KeyResult } from "@/app/actions";

export function KeyMint() {
  const [result, mint, pending] = useActionState<KeyResult, FormData>(mintPlayerKey, null);

  return (
    <div>
      <form action={mint} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input
          name="label"
          maxLength={40}
          placeholder="Name it — e.g. laptop"
          aria-label="A name for this key"
          style={{ flex: "1 1 180px", minWidth: 0 }}
        />
        <button className="btn" type="submit" disabled={pending}>
          {pending ? "Minting…" : "Mint a key"}
        </button>
      </form>
      {result?.error && (
        <p role="alert" style={{ color: "var(--warn)", marginTop: 8 }}>
          {result.error}
        </p>
      )}
      {result?.secret && (
        <div className="key-once" role="status">
          <b>Copy it now — it will not be shown again.</b>
          <code>{result.secret}</code>
        </div>
      )}
    </div>
  );
}
