// This site's public origin, e.g. https://dev.warofempires.xyz.
//
// Behind Railway's proxy the server's own request URL is its internal address
// (https://[::]:3000), which is no use in a link sent to a browser or to
// Stripe. BETTER_AUTH_URL is set to the public origin on every deployment;
// the forwarded headers are the fallback, the request URL the last resort
// (local development, where it is right).

import type { NextRequest } from "next/server";

export function siteOrigin(req?: NextRequest): string {
  const fixed = process.env.BETTER_AUTH_URL?.replace(/\/+$/, "");
  if (fixed) return fixed;
  const host = req?.headers.get("x-forwarded-host");
  if (host) return `${req!.headers.get("x-forwarded-proto") ?? "https"}://${host}`;
  return req ? new URL(req.url).origin : "http://localhost:3000";
}

/** An absolute URL on this site. */
export const siteUrl = (path: string, req?: NextRequest): URL => new URL(path, siteOrigin(req));
