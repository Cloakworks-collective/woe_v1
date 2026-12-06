// The account's own pages, outside the game (spec/premium.md): which age is
// open, your empire in it, and the Royal Charter. No game chrome — an account
// without an empire comes here too.

import Link from "next/link";
import { redirect } from "next/navigation";
import { leaveSession } from "@/app/actions";
import { currentAccountId } from "@/lib/server/auth";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  if (!(await currentAccountId())) redirect("/login");
  return (
    <main className="acct-page">
      <nav className="acct-nav" aria-label="Account">
        <Link href="/account" className="acct-brand">⚔ War of Empires</Link>
        <span className="acct-nav-links">
          <Link href="/account">Your account</Link>
          <Link href="/account/premium">👑 Royal Charter</Link>
          <form action={leaveSession}>
            <button className="acct-link-btn">Sign out</button>
          </form>
        </span>
      </nav>
      {children}
    </main>
  );
}
