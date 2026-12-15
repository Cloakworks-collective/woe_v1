import Link from "next/link";
import { CHARTER_PRICE_CENTS, LIFETIME_PRICE_CENTS } from "@/lib/constants/premium";

// The Terms of Play and the privacy notice: one plain-words page, public, no
// auth. The contact address comes from NEXT_PUBLIC_CONTACT_EMAIL so it can be
// set at deploy time without a code change.

export const metadata = {
  title: "Terms & Privacy — War of Empires",
  description: "The terms of play and how War of Empires handles your data.",
};

const UPDATED = "15 December 2026";
const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
const CONTACT = process.env.NEXT_PUBLIC_CONTACT_EMAIL || "hello@warofempires.xyz";

function Contact() {
  return CONTACT ? <a href={`mailto:${CONTACT}`}>{CONTACT}</a> : <>the contact address given on this page</>;
}

export default function TermsPage() {
  return (
    <main className="terms">
      <p className="terms-eyebrow">The laws of the realm</p>
      <h1>Terms of Play &amp; Privacy</h1>
      <p className="terms-updated">Last updated {UPDATED}</p>

      <nav className="terms-toc" aria-label="On this page">
        <a href="#terms">Terms of Play</a> · <a href="#payments">The Royal Charter</a> · <a href="#privacy">Privacy</a> ·{" "}
        <a href="#contact">Contact</a>
      </nav>

      <section id="terms">
        <h2>Terms of Play</h2>
        <p>
          War of Empires is an online strategy game played in ages: each age is a shared world that runs for a fixed time,
          is won by a ruler or a clan, and then closes. By creating an account or playing as a guest you agree to these
          terms. If you do not agree, please do not play.
        </p>
        <h3>Your account</h3>
        <ul>
          <li>You must be at least 13 years old to play.</li>
          <li>One account per person. You may rule one empire in each age.</li>
          <li>You are responsible for your account and for what happens under it. Do not share it or sell it.</li>
          <li>
            You can play as a guest without signing in. A guest kingdom lasts as long as its newcomer shield (72 hours)
            and is then deleted, with the guest sign-in behind it, unless you save it by signing in.
          </li>
        </ul>
        <h3>Fair play</h3>
        <p>To keep the realm fair, you agree not to:</p>
        <ul>
          <li>run more than one empire in an age, or have someone else run extra empires for you (&ldquo;multis&rdquo;);</li>
          <li>
            use bots, scripts or automated tools to play, beyond what the game itself offers (its player API and the
            Steward are allowed);
          </li>
          <li>exploit bugs on purpose. If you find one, tell us instead;</li>
          <li>harass, threaten or abuse other players, or post hateful or illegal content in names, messages or clan pages;</li>
          <li>attack, overload or try to break into the service.</li>
        </ul>
        <p>
          We may warn, reset, suspend or remove empires and accounts that break these rules, and we may take back gains
          won through them. Rulings on fair play are ours to make.
        </p>
        <h3>The game changes</h3>
        <p>
          War of Empires is in beta. Rules, numbers and features may change between ages, and sometimes during one. Ages may
          be paused, restarted or ended early if something goes badly wrong. A beta age is wiped when it ends and leaves no record in the Annals. Empires, resources, ranks and titles are part
          of the game: they have no money value and cannot be sold or exchanged.
        </p>
        <h3>AI rulers</h3>
        <p>
          Some empires in every age are run by the game itself (AI rulers). They are marked as such, play by the same
          rules as everyone else, and are not people. Letters you send them are read by the program that runs them.
        </p>

        <h3>No guarantees</h3>
        <p>
          The game is provided as it is. We do our best to keep it running, but we cannot promise it will always be
          available or free of errors. As far as the law allows, we are not liable for lost progress or for indirect
          losses arising from play. Nothing here limits rights you have under consumer law that cannot be waived.
        </p>
      </section>

      <section id="payments">
        <h2>The Royal Charter</h2>
        <p>
          The game is free to play. The Royal Charter is an optional purchase that adds the Steward: queues, standing
          orders and auto-banking. It saves time; it does not buy troops, resources or score.
        </p>
        <ul>
          <li>
            <b>One age — {usd(CHARTER_PRICE_CENTS)}:</b> the Charter for the age open when you buy it, until that age ends.
          </li>
          <li>
            <b>Lifetime — {usd(LIFETIME_PRICE_CENTS)}:</b> the Charter in every age, for as long as the game runs.
          </li>
        </ul>
        <p>
          Prices are in US dollars. Payments are handled by Stripe; we never see or store your card number. The Charter
          belongs to your account and cannot be transferred.
        </p>
        <p>
          If something goes wrong with a purchase, or you change your mind within 14 days and have barely used it, write
          to us and we will refund you. If an account is removed for breaking the fair-play rules, its Charter is not
          refunded.
        </p>
      </section>

      <section id="privacy">
        <h2>Privacy</h2>
        <h3>What we keep</h3>
        <ul>
          <li>
            <b>Your sign-in:</b> if you sign in with Google, your email address, name, profile picture and Google
            account ID. We never see your Google password. A guest has no email or name on file, only a random ID.
          </li>
          <li>
            <b>Your empire:</b> everything you do in the game, your letters to other players, and your clan. Battle
            and spy reports are kept for 3 days and letters for 5 days; the age&rsquo;s public chronicle is kept until
            the age ends (a beta age&rsquo;s is then deleted).
          </li>
          <li>
            <b>Purchases:</b> what you bought and when. Card details stay with Stripe.
          </li>
          <li>
            <b>Running the service:</b> basic logs (such as IP address and browser) to keep the game working, stop abuse
            and catch cheating, plus game-wide statistics with no personal details.
          </li>
        </ul>
        <h3>What we do with it</h3>
        <p>
          We use it to run the game, keep your account across ages, show the public ladder and Watchtower, and enforce fair
          play. The game does not send you email. We do not sell your data, we do not show advertising, and we do not use
          your data to train AI models.
        </p>
        <h3>What others can see</h3>
        <p>
          Your empire&rsquo;s name, race, rank, score, population and clan are public on the ladder and the Watchtower.
          Your email address is never shown to other players.
        </p>
        <h3>Who helps us</h3>
        <p>
          The game runs on services from Railway (hosting and database, in the United States), Google (sign-in), Stripe
          (payments) and Cloudflare (network, security and the bot check on guest sign-up). Each handles data only to
          provide its part of the service.
        </p>
        <h3>Cookies</h3>
        <p>
          We use only the cookies the game needs: a session cookie that keeps you signed in, a short-lived cookie that
          carries a guest&rsquo;s kingdom across sign-in, and Cloudflare Turnstile&rsquo;s bot check when a guest founds an
          empire. There are no advertising or tracking cookies.
        </p>
        <h3>Your choices</h3>
        <p>
          You can ask to see, correct or delete your data at any time by writing to <Contact /> from the email address
          you sign in with. Deleting your account removes your sign-in and your empires; sealed past ages may still show
          your empire&rsquo;s name in the Annals. We keep payment records for as long as tax law requires. You can also
          remove the game&rsquo;s access at any time from your Google account settings.
        </p>
      </section>

      <section id="contact">
        <h2>Contact</h2>
        <p>
          Questions, refunds, bug reports or data requests: <Contact />. If we change these terms in a way that matters,
          we will say so in the game before the change takes effect.
        </p>
      </section>

      <p className="terms-back">
        <Link href="/login">← Back to the realm</Link>
      </p>
    </main>
  );
}
