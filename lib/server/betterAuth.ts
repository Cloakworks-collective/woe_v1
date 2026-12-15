// Sign-in: Better Auth, on our own Postgres (spec/auth.md).
//
// Google, and guests (the `anonymous` plugin). Email codes and Discord come
// later (todo.md, "Later"). The user id Better Auth mints IS the game's
// account id (accounts.id), exactly as the Supabase user id was, so nothing
// past identity.ts knows which sign-in service is behind it.
//
// Saving a guest's kingdom stays the game's own flow: beginSave remembers the
// guest before the browser leaves for Google, completeSignIn moves the empire
// to whichever account comes back (lib/server/claim.ts). So the anonymous
// plugin is told NOT to delete the guest user when it is linked; the guest
// sweep removes it with its account row.

import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { anonymous } from "better-auth/plugins";
import { Pool } from "pg";

const g = globalThis as unknown as { __woeAuthPool?: Pool };

function authPool(): Pool | undefined {
  const url = process.env.DATABASE_URL;
  if (!url) return undefined;
  g.__woeAuthPool ??= new Pool({ connectionString: url, max: 5 });
  return g.__woeAuthPool;
}

const googleId = process.env.GOOGLE_CLIENT_ID;
const googleSecret = process.env.GOOGLE_CLIENT_SECRET;

export const auth = betterAuth({
  appName: "War of Empires",
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  database: authPool(),
  user: { modelName: "auth_user" },
  session: {
    modelName: "auth_session",
    expiresIn: 60 * 60 * 24 * 30, // 30 days
    updateAge: 60 * 60 * 24, // refreshed at most daily
    cookieCache: { enabled: true, maxAge: 5 * 60 }, // no database hit per page
  },
  account: { modelName: "auth_account" },
  verification: { modelName: "auth_verification" },
  advanced: {
    database: { generateId: "uuid" },
    cookiePrefix: "woe",
  },
  socialProviders:
    googleId && googleSecret
      ? { google: { clientId: googleId, clientSecret: googleSecret, prompt: "select_account" } }
      : {},
  plugins: [
    anonymous({ emailDomainName: "guest.warofempires.xyz", disableDeleteAnonymousUser: true }),
    nextCookies(), // lets server actions set the session cookie
  ],
});

/** Whether Better Auth can run: a database and a secret. */
export const betterAuthEnabled = (): boolean => Boolean(process.env.DATABASE_URL && process.env.BETTER_AUTH_SECRET);

/** Whether the Google button should show. */
export const googleEnabled = (): boolean => Boolean(googleId && googleSecret);
