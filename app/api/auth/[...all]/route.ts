// Better Auth's endpoints: sign-in, the Google callback, sessions, sign-out.
import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/server/betterAuth";

export const { GET, POST } = toNextJsHandler(auth);
