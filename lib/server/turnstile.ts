// Cloudflare Turnstile: the bot check on guest founding (spec/auth.md §4).
// Every guest is an empire the tick walks, so a script must not be able to
// raise thousands. Off when TURNSTILE_SECRET_KEY is unset (local play).

export const turnstileSiteKey = (): string | null => process.env.TURNSTILE_SITE_KEY || null;

/** True when the token from the form passes, or when no check is configured. */
export async function turnstilePasses(token: string, ip?: string | null): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!token) return false;
  try {
    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.set("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(5000),
    });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}
