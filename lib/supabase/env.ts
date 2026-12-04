// Whether Supabase Auth is wired at all.
//
// Both keys are public by design (the anon key is safe behind row-level
// security, and every table here denies it), so this file is importable from
// the browser. With neither set the app runs in its zero-setup dev mode: the
// file store for data and a dev-only cookie for identity (lib/server/identity.ts).

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const supabaseAuthEnabled = (): boolean => Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
