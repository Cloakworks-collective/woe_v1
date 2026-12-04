# Revenge triage

Decides which open revenges to use and which to let lapse, and prices every attack the bot plans by the revenge it hands out. Revenges are what kill regulars, in both directions, so this is the bot's attack discipline.

## When
- At any login where `revenges.held` or `revenges.against` is not empty.
- Before every planned attack, bombardment or risky spy mission.

## How
1. List `revenges.held` with expiry ticks. For each, estimate from recon the regulars the bot would kill and the regulars it would lose.
2. List `revenges.against`. Count those marked `atWarWithUs`.
3. Price each planned attack. It opens the victim's revenge on the bot, or re-arms one they have used. Taking a revenge counts as an attack too.
4. Use a revenge when the kills clearly exceed the losses, the target's screen is thin, and the bot can afford what comes back.
5. Let one lapse when the target is far stronger, fully screened behind a whole wall, or when the bot is at its limit.
6. Offer a revenge the bot will not press to the clan as a planned strike (see calling for support).
7. The limits hold with or without an LLM. At four revenges open against the bot every attack is refused. In a clan war two may be held by enemy members. A ruler who already holds one adds none.

## What goes wrong
- An unused revenge is lost at 18 hours. So is the chance to kill regulars that had no other way to die.
- Several enemies each holding a revenge can soften the bot in turn and strike in sequence.
- A grudge past its retaliation mark is the one case where the limit does not stop an attack on that ruler.

