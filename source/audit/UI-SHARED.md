# Shared UI behaviour (desktop agent -> mobile agent)

## Play / Hide split (src/ui.js, styles in src/board.css)
Exported on `RB.UI`: `hideSplit(cardId, bfId)` -> `{play:[acts], hide:[acts]}`, `splitHalfAt(x, laneEl)` -> 'hide' (left half) | 'play' (right half),
`splitOverlay(D, bfId)` (DOM overlay `.hs-ov` with halves `.hs-hide` / `.hs-play`, pointer-events:none), `splitHover(x, laneEl)` (marks `.on` half), `eyeSlashIcon(size)`.
- Drag/aim (`updateDestClasses`/`updateHover`/`aimFinish`) already uses them: lanes where the dragged card can be hidden get the overlay; hide-only lanes show a full violet "Hide (face down)" zone. Dropping on the left half sends the `hide` action, the right half the `play` action(s) (several play variants still open the variant popover).
- Click flow: popover title "Play or hide face down", hide item has `ico: eyeSlashIcon`, class `hide`, sub text with cost. `showPopover` items accept an optional `ico` node.
- Facedown slot per lane: `.bf-hid` with label `.hid-lab` "Hidden"; own card visible with veil "Hidden · you see it", opponent card back with veil "Hidden".
- Mobile: if you build your own drop handling, call `RB.UI.hideSplit` for the legal sets and `RB.UI.splitHalfAt(x, laneEl)` for the half; no extra CSS needed (`.hs-*` in board.css, `html.is-mobile` may override sizes in mobile-fix.css).

## Reveal / look timings (ui.js)
`holdFor(ms, kt)` = max(1500, ms * max(.6, tempoFactor)): reveal 3000 ms, look 2400 ms, opponent play showcase hold 2300 ms (at normal tempo). Plate text names the source card ("Rek'Sai: Computer reveals the top card of their deck - ..."). `RB.UI._revealFx(ev)` is exposed for tests. Captions live 1.5-2.3 s.
