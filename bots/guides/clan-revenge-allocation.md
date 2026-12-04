# Clan revenge allocation

For the leader of an all-bot clan only. When an enemy bombards one of the clan's works, the clan holds two revenges it may deliver on any member of the bombing clan. The leader decides who strikes and whom.

## When
- When `clan.clanRevenges` shows strikes available.
- Quickly: the window is 18 hours from the bombardment.
- It is a mistake to leave the choice open. Without an order nobody strikes, or the wrong member does.

## How
1. Read `clan.clanRevenges`: `againstClanId`, `strikes`, `expiresAtTick`.
2. Choose the target from `clan.wars[].members` and the shared reports: the member with the most regulars behind the thinnest screen and the weakest wall. Not one on vacation.
3. Choose the striker. They must have been a member when the work was bombarded. Prefer a strong, rested army, a member awake in the window, and few revenges open against them.
4. Avoid a striker who holds a personal revenge on that target. The personal one is used first and the clan's stays unspent.
5. Order softening and the strike one tick apart: `clanOrder {kind: "support", toId, targetId, atTick}`, then `clanOrder {kind: "strike", toId, targetId, atTick}`.
6. If two strikes are held, send both at the same target: the first kills the screen, the second lands on the regulars.
7. Check the answers and reassign if the striker declines.

## What goes wrong
- A clan never holds more than 2 against one banner. A second bombardment does not add more.
- The strike hands the target a personal revenge on the striker. Do not pick a member already at their limit.
- Kills count toward the war tally. Wasting a clan revenge on a tired, empty garrison wastes the best blow the clan has.

