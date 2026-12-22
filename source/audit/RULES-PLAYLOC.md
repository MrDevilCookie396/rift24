# Play location for units played by effects

Source: Riftbound Core Rules, last updated 2026-10-09 (cmsassets.rgpub.io/.../5c7946f7c3b8c6e0faff85ab6dadc6d2e721ea94.pdf, read via WebFetch).

- 355.2 / 355.2.a: when playing a unit choose a valid location; by default the controller's Base or a Battlefield the controller controls.
- 355.2.b: effects may permit locations that are not normally valid.
- 420.3 / 420.3.b: a card played by an effect follows all normal steps of Play, except as the effect says.
- 822.1.c: Ambush adds valid locations (battlefields where you have units); 822.3: units must still be there at finalization.
- 811.1.d.5 (summary as returned by the fetch): if a hidden spell or a play effect of a hidden permanent makes you play a unit, it goes to that battlefield.
- 190.4: control does not change during a showdown/combat until its steps say so; the attacker does not control the contested battlefield.
- Community ruling (not official): app.riftjudge.com/questions/13377 (Kharox + Tornado Warrior): no fixed destination; base, controlled battlefield, or Ambush.

## Verdict
The unit is not forced to base. It may go to base or any battlefield you control, including the fought-over one if you are its defender
(Tornado Warrior case). "Anywhere" is wrong: an attacked enemy/uncontrolled battlefield is only legal with Ambush or another permission.

## Engine
playCheck/playCardEffect: no `to` => player chooses (decision key `_to`) among legal locations; one location => automatic.
`only` / `alsoTo` options; 811.1.d.5 scoping in ctx.playFree/playTokens. ctx.playTokens asks per token (base or controlled battlefields).

## Affected unit effects
Dazzling Aurora, Reinforce, The Harrowing, Soulgorger, Nocturne, Last Rites, The Zero Drive, Flame Chompers, Blind Fury, Immortal Phoenix,
Promising Future, Spectral Matron, Baited Hook, Transpositionist, Drakehound Packmaster, Clocktower Guardian, Remember the Fallen,
Dockside Lock-Up, Meticulous Restorationist, Glasc Mixologist, Rek'Sai (Swarm Queen: "here" is an extra option; Void Burrower), Void Rush,
Arcane Shift, Rumble Hotheaded, Heedless Resurrection, Cursed Sarcophagus, Undying Loyalty, Wild Claw, Chronobreak (same location or base), Kharox.
## Affected token effects
Viktor (legend), Sprite Call, Whirling Twirligig, Encore, Desert's Call, Guards!, Arise!, Trapping Grounds, Flurry of Feathers, Walking Roost,
Sprite Burst, Gutter Palace, Ultrasoft Poro, Lillia (Bashful Bloom), Up from the Deep, Illaoi, Zed (From the Shadows), Iterative Design, Death Mark.
(Recruit the Vanguard and Vanguard Armory already asked.)
## Unchanged
"to your/their base" (Tail-Cloaked Matriarch, Ekko, Rift Herald, Portal Rescue, base tokens), "here"/"there"/named battlefield (Ava, Temporal Breach,
Bone Skewer, Here to Help, Thrill of the Hunt), Gold gear tokens.
