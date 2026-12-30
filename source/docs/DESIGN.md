# Arena 2 - Art Direction

Implementation: `src/zzzz-arena2.css` (loads last; CSS only) + three tiny hooks (see "Hooks"). Everything below is token-driven (`--a2-*` on `:root`).

## Mood
A dark arcane war-table lit from above: obsidian and indigo ink surfaces, **gilded metal trim** on everything that matters, glass HUD panels, calm and rich. Colour is reserved for *meaning*: sapphire = you, ember = opponent, gold = rules/focus, amber = contested/combat, violet = hidden, green = playable/buffed.

## Palette
| Token | Value | Use |
|---|---|---|
| `--a2-ink` / `ink2` / `ink3` | #060912 / #0b1120 / #121a30 | surfaces, panels |
| `--a2-gold` / `gold-hi` / `gold-mid` / `gold-lo` | #e6c477 / #fff2c9 / #b98f3e / #6d5020 | trim, plates, labels, primary button |
| `--a2-me` / `--a2-opp` | #5cb8ff / #ff7d66 | ownership, control rim, trackers |
| `--a2-line` / `line-soft` | gold @ 30% / 14% | hairlines, inlays |
| `--a2-metal` | gold gradient (hi-light, mid, deep shadow, rebound light) | rims, frames, studs |
| `--a2-metal-cool` | steel gradient | gear |

## Materials
- **Gilded metal**: 4 stops gradient ring (mask-composite, so the art is never covered): battlefield frames (7 px + 4 corner studs, tinted steel-blue / ember when controlled), card rim (0.12 em), legend frame (0.22 em), pile counters, name plates.
- **Glass**: `--a2-glass` (indigo gradient 78-86 % opaque) + 1 px black outline + 2 px gold hairline ("double keyline"): header pills, chain panel, popovers, toasts, drawer.
- **Table mat**: deep indigo with a faint gold diamond lattice and two ellipse inlays in the centre; ownership-tinted bands (ember top, sapphire bottom); gold inlay border that brightens on your turn (gold) / opponent turn (ember).
- **Player mat**: base and rune lane are inset trays (inner shadow + owner-colour hairline + lattice).
- **Coins/gems**: runes are round coins in their domain colour with a metal ring (exhausted: desaturated + darker, no tilt); might/damage/status are round medallions with a black outline and a coloured ring.

## Typography
- Display (names, numerals, labels, button): Cinzel -> Trajan -> Optima -> Palatino serif stack (`--a2-display`), small caps / uppercase with 0.08-0.14 em tracking.
- UI (chips, hints, numbers in prose): system sans (`--a2-ui`), 700-800 weight, tabular numerals.
- Scale: scores 1.9 em display; plates 10-14 px; chips 8-10 px uppercase.

## Depth / lighting
Light from the top: every panel has a 1 px top highlight (`inset 0 1px 0 rgba(255,255,255,.x)`), a black keyline and a soft long shadow (`0 .45em .9em` + contact `0 .12em .25em`). Table: top/bottom vignette; lanes: radial vignette + 20 % flat darken over the art for readability. Hover lift: `translateY(-.35em)` + 7 deg perspective tilt + domain-coloured glow (Full graphics, pointer devices only).

## Battlefield arena
Each lane = framed panel. Backdrop = the battlefield card's official art (`--bfart`, `cover`, centred) under three layers: side tint (ember top / sapphire bottom), radial vignette, 20 % darken. Gilded frame; **name plate** straddles the top-left of the frame; **control** = steel-blue / ember frame tint + coloured inner rim light + glow + coloured "controls" flag; **contested** = amber rim; **combat** = orange rim + orange banner. The small battlefield card (framed plate) stays at the left, 1.7x on hover (World3D rule). Unit rows are translucent glass strips (ember tint for opponent, sapphire for you). Tall World3D props are suppressed (`RB.World3D.fgProps = true` restores them) because they clash with the art; critters and table lighting are unchanged.

## Cards
Thin gold-metal rim, domain-colour glow (`--c1` of the card), soft drop shadow, 12 px radius. Legendary (mighty) units get a white-gold rim. Exhausted = 13 deg rotation + saturate .62 / brightness .8. Stat badges: Might is always shown on board units (new `.mbadge.plain`), green ring when buffed, red when reduced, cyan with gear; damage = ember medallion bottom-left; status chips are round dark medallions with a coloured ring (buff green, stun yellow, empowered violet, temporary purple, exhausted grey). Gear attachments: steel rim, cyan strip.

## HUD
- Header: brand in metal-gradient text; two **point trackers** (8 jewels, gold 8th, large numeral, owner colour; active player gets a gold halo); turn pill with phase chips (current = gold/ember chip).
- Action dock: one **primary button** (gold metal, double keyline, glow, sheen every 5 s, disabled = smoked glass); Undo/Auto are small glass buttons.
- Chain panel, popovers, toasts, drawer: glass + gold hairline. Hand: cards get the same frame; a dark glass tray fades in below.

## Motion
Calm. 120-280 ms ease `cubic-bezier(.2,.8,.25,1)`; one 5 s sheen on the primary button; no looping animation on cards. `prefers-reduced-motion`: no tilt, no sheen. 

## Graphics setting
- Full (`fx-voll`): everything (tilt, sheen, lattice, masks).
- Simple (`fx-reduziert`): no lattice/noise, no hover tilt.
- Low (`fx-aus`): flat - no mask rings (plain inset keylines), no sheen, simple box-shadows.

## Mobile (<= 915x412, 740x360)
Same language, scaled: thinner frames (3 px), 8 px jewels, smaller plates, END TURN / PASS stay the big gold coin on the right, rune coins and piles keep the Arena 2 skin.

## Hooks (JS)
1. `ui.js bfEl`: `style="--bfart:url(<battlefield art>)"` + class `has-art` on `.bf` (fallback gradient when the image fails).
2. `ui.js cardEl`: board units always get an `.mbadge` (`.plain` when unmodified).
3. `world3d.themes.js fgw`: tall FG props are skipped unless `RB.World3D.fgProps`.

## Test-only art
`test/arena2.shots.js` routes `cmsassets.rgpub.io` to generated painterly SVG stand-ins (never shipped). Before/after pairs: `test/out/arena2-before-*.png` / `arena2-after-*.png`.

## Refinement pass (`src/zzzzzzzzz-alive.css`, loads last)
- 2 radii (`--r1` 8px, `--r2` 14px; pills stay round), 3 shadows (`--sh1..3`), one small-caps label style; idle cards have no domain glow (glow = actionable).
- Ambient life only under `.fx-voll` and without reduced motion: turn wash, wandering table light, breathing glow on own ready units (own turn), 2px hand float, selection spring. transform/opacity/translate/scale only.
- The graphics class sits on `#app`, not `<html>`: write `.fx-aus …`, never `html.fx-aus …`.
