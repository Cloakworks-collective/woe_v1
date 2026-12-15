"use client";

// The browser side of Better Auth (lib/server/betterAuth.ts). Sign-in calls
// are made from the browser so each player's own address meets the rate
// limits, not the server's (spec/auth.md §3).

import { createAuthClient } from "better-auth/react";
import { anonymousClient } from "better-auth/client/plugins";

export const authClient = createAuthClient({ plugins: [anonymousClient()] });
