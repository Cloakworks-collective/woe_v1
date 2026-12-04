# Call for support

The bot holds a revenge and tells its clan the target and the tick, so that clanmates can soften the target before the blow. A revenge struck alone against a full screen kills hired men; a planned one kills regulars.

## When
- When `revenges.held` lists a revenge the clan has not been told of. Every held revenge is called, not only the hard ones.
- Only with a clanmate to answer: the clan has 2 members or more.
- Not while the bot is standing down: 4 revenges open against it, or a stand-down or shelter posture.
- Only with time: at least 6 ticks (an hour) must remain between now and 3 ticks before the window closes, or nobody would see the call.
- Not against a target that is shielded, away, allied or under truce.

## How
1. Pick the tick T: 36 to 60 ticks ahead (6 to 10 hours), so clanmates see it at their next login, but never later than 3 ticks before the window closes.
2. Ask: `clanAsk {kind: "support", targetId, atTick, text}`. Say in the text the target, T, that the bot strikes ten minutes after, and when the window closes.
3. Book the strike itself for T + 1: the revenge strike runs then, as `attack {targetId, mode: "revenge"}`.
4. Watch `answeredBy` on the request at the next login to see who is in.
5. Call each untold revenge in turn, until the clan refuses a request.

## What goes wrong
- A member may hold three open requests at most. A fourth is refused.
- If nobody answers, the strike still goes at T + 1, alone.
- If the bot misses its own tick, the supporters have handed out revenges for nothing.
- Each supporter's bombardment, or a caught spy, costs that supporter a revenge.
