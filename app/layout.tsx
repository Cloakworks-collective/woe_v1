import type { Metadata } from "next";
import { Cinzel } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";
import { RulesInForce } from "@/components/RulesInForce";
import { rulesInPlay } from "@/lib/server/ages";

/** Medieval display face for headings — body text stays Georgia for reading. */
const cinzel = Cinzel({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-heading",
  display: "swap",
});

export const metadata: Metadata = {
  // A template, so each page contributes a short name and every tab, bookmark
  // and history row stops reading identically. Pages without their own title
  // fall back to the default.
  title: { template: "%s · War of Empires", default: "War of Empires" },
  description: "A persistent, turn-based multiplayer strategy game.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get("woe_theme")?.value === "dark" ? "dark" : "light";
  // The age's rules, put in force here on the server and handed to the
  // browser's copy of the engine (spec/ages.md §3).
  const rules = await rulesInPlay();
  return (
    <html lang="en" data-theme={theme} className={cinzel.variable}>
      <body>
        <RulesInForce rulesKey={rules.key} values={rules.values} />
        {children}
      </body>
    </html>
  );
}
