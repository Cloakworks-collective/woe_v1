# Shipping 498 Sprites Without an Artist

*How a solo dev art-directed a medieval war game with PixelLab — growth
stages, damage states, six playable races, and a UI carved out of nine-sliced
wood.*

---

War of Empires needed art the way a browser war game needs art: a lot of it,
consistent, and readable at 72 pixels. I can't draw. The whole visual layer —
**498 PNGs, 10MB total, not one file over 100KB** — came out of PixelLab, an
AI pixel-art service with an MCP interface, driven from the same terminal
session as the code. Here's the pipeline, and the handful of rules that made
it work.

## Rule one: a sprite is an object, not a prompt

The early mistake is treating each image as a one-off generation. You get 172
building images that almost match. The fix is PixelLab's object model: you
create a building **once**, as an object, and then ask for *states* of that
object — never re-uploading, never re-describing, never re-rolling the base.

That matters because a building in this game isn't one picture. It's a ladder:

```
public/art/buildings/grange/
  1.png  1-hurt.png  1-wreck.png
  2.png  2-hurt.png  2-wreck.png
  3.png  3-hurt.png  3-wreck.png
  ...
```

Every structure grows through visual stages as you upgrade it, and every
stage has two damage bands — *hurt* and *wreck* — because siege warfare is
half the game. Generate the pristine stage as a state of the object, then the
hurt version as a state of *that*, and the family resemblance survives: the
wrecked grange is recognizably the same grange, with the roof gone.

The damage bands aren't decoration. The game's rule is that bombarding
housing destroys **capacity, not occupants** — a shelled town keeps every
peasant it has but takes no new settlers until the roofs are mended. The art
has to say that: battered but inhabited. A pile of rubble would tell the
player the wrong mechanic.

And because art is content, it's *tested*: a vitest suite walks the declared
stage ladder for every bombardable structure and fails the build if any stage
is missing either damage band. When the art is done, the test says so; when I
add a stage, the test tells me what to draw next. Art completeness as CI.

## Rule two: races are folders, and the default is a symlink in spirit

Six playable races — humans, elves, orcs, trolls, dwarves, gnolls — and each
sees its *own people* in the UI. An orc player's farmer is an orc. That's 102
unit sprites across six folders, all generated as variations on shared
subjects so a "heavy footman" reads as the same *rank* whatever the race.

The lookup is one function:

```ts
// units/footman + race "orc"  →  units/orc/footman
// units/footman + no race     →  units/human/footman
export function resolveArtPath(path: string, race?: string): string
```

One early cleanup worth copying: the "raceless" versions of every unit were
byte-for-byte copies of the human ones. Deleting them and resolving the
default to `human/` in code cut dozens of duplicate files. Disk is cheap;
never being sure which copy is canonical is not.

## Rule three: the UI is furniture, not screenshots

The interface — carved wood panels, parchment cards, brass-riveted bars — is
65 files, and almost none of them are used as `<img>`. They're **CSS
border-images, nine-sliced**:

```css
.tabs a, .rank-tabs a, .cat-tab {
  border-style: solid;
  border-width: 11px 15px;
  border-image: url("/art/ui/button-wood-trim.png") 30 30 fill / 11px 15px round;
}
```

One 56KB wood-plaque sprite becomes every button, tab and rail in the game,
at any width, with the grain corners intact. The icon sets ride sprite sheets
(`kit-icons.png`, 92KB) for the same reason. The whole visual identity is
maybe a dozen network requests, cached for a day with a week of
stale-while-revalidate.

The one thing you must do for pixel art in a browser:

```css
image-rendering: pixelated;
```

and always scale by integers of the native size. Bilinear smearing is how
pixel art dies. The `Art` component sets explicit width/height (no layout
shift), `loading="lazy"`, `decoding="async"`, and alt text from the game's
own naming — the boring attributes that make 498 images feel like none.

## Rule four: generate to the mechanic, not to the mood

Every art request started from a game rule, not an aesthetic:

- Cavalry get +50% riding out of a gate → the sortie needed *horses at a
  ditch*, not a generic battle scene.
- Six races × three unit tiers with shared silhouettes → rank must read
  before race does, at 72px, in a table row.
- Damage that destroys capacity → *hurt* must look repairable and *wreck*
  must not, at a glance, in both bands, at every stage.

When the mechanic changed, the art was wrong — and that's the correct
direction of causality. The alternative, designing mechanics to fit
pre-generated art, is how games end up pretty and incoherent.

## What the pipeline actually cost

Two things, honestly: **generation budget** (the damage-art rollout burned
through a month's PixelLab generations two structures short of done — the
last wreck state shipped late) and **art direction time**, which doesn't go
away because a model holds the pen. Choosing what exists, what it means, and
what matches — that's still the job. The model just made the job possible for
someone who can't draw a horse.

Would I do it again? The numbers argue yes: an entire game's visual identity,
six races deep, with a damage system the engine actually exercises — for one
person, in the margins of building the game itself. The sprites are objects
with states, the states map to mechanics, the mechanics are tested, and the
tests know about the art.

*The gnoll farmer is my favourite. He looks so tired.*
