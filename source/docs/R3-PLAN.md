# R3 — Grafik-Neustart (Plan, Stand v34)

Goal: the game should look and sound like a brand-new, polished fantasy game. **Rules, engine, AI, networking, sessions and saved decks stay unchanged.** Only presentation (rendering, animation, audio, creatures) is rebuilt from scratch, not patched.

## User decisions
- Internet is enabled (npm works). Allowed assets: CC0 / MIT / CC-BY only, credited in `docs/CREDITS.md`. No Riot art other than the card images loaded at runtime (as today). No lookalikes of Riot characters (no Poros etc.); creatures are original.
- Cards are **real 3D objects** in the world.
  - Desktop becomes an installable app (Electron, built by GitHub Actions; Windows .exe, plus Linux/macOS if cheap).
  - Android stays a WebView APK.
  - Both must allow cross-origin card images as WebGL textures, by adding CORS headers when requests are intercepted.
  - The plain HTML file stays as "Classic" (the v34 renderer).
- **World:** no floating table. The battle area lies inside a living landscape. Four biomes:
  - magical highland (floating rocks, rune lights, aurora)
  - sea cliffs (surf, clouds, sunset)
  - ruin arena in a valley (forest, waterfalls, birds, day–night)
  - "per battlefield": the scenery leans toward the chosen battlefields
- **Order:** in stages with a preview. The old renderer stays the default until R3 is better. The new one is switched on with a setting, "Graphics engine: Classic / New (Preview)", or with `#r3=1`.

## Architecture
- `r3/` is a new source folder. It holds ES modules bundled with esbuild into a single IIFE, `src/r3.bundle.js`, which `build.js` inlines like the other files. Three.js comes from npm and is pinned.
- **Renderer:** Three.js WebGL2 with ACES tone mapping, sRGB, and post-processing (bloom, subtle SSAO or contact shadows, vignette, color grade). The quality tier is chosen automatically and follows the "Graphics" setting:
  - Low: 30 fps cap, no post-processing
  - Medium
  - High
- **Data flow:**
  - The renderer is read-only. It reads `Engine.viewFor` and the existing UI event stream (the same hooks `fxstory`/`motion` use) and never changes game state.
  - Input becomes raycast picks. These go to the existing interaction controller in ui.js as the same actions the DOM board sends: play, target, move, confirm.
- **HUD:** menus, prompts, the chain panel, settings and the log stay HTML overlays on top of the canvas. That is normal for games. They get restyled to match.
- **Layout:** the zones keep their meaning and relative positions: base, battlefields, runes, legend, champion, deck, trash, hidden. They are only placed in the world.
  - Top view: a slightly tilted strategy camera.
  - Seated view: a lower, cinematic camera.
  - Mobile: a landscape framing that keeps the card text readable.
- **Cards:**
  - Mesh: a rounded-rect card with thickness and a bevel.
  - Textures: the face is the card image loaded through the CORS path. If that fails, a generated face shows the name, cost and type.
  - Overlay badges (might, cost, buffs, damage) are drawn as crisp sprites or canvas textures.
  - Effects: a hover lift with a soft shadow, and card flips.
  - Readability is the top priority: zooming a card shows it at its full image resolution.
- **Performance:** at least 55 fps at 1080p on a mid-range laptop iGPU and at least 30 fps on a mid-range Android phone.
  - Instancing, texture atlases, one render loop, no per-frame allocations.
  - The new renderer replaces `world3d`/`critters` rendering rather than running next to it.

## Stages
1. **World + battlefield + static 3D cards** (read-only view, picking and zoom), plus the desktop-app and APK CORS packaging.
2. **Interaction + animations in 3D.** Play, move, target and combat get the cause, effect, result storytelling of fxstory. Particles, impacts, shockwaves, camera nudges.
3. **Creatures.** Animated, rigged animals from CC0 packs or high-quality procedural ones, living in the landscape. Existing features keep working: feeding, petting, reacting to the game, and live sync over the presence channel.
4. **Orchestra and sound design.** A sampled orchestra from freely licensed soundfonts or multisamples (strings, brass, woodwinds, choir, timpani), an adaptive score and polished SFX. Rendered or streamed efficiently.
5. **Switch-over.** Polish, a performance pass, R3 becomes the default, Classic becomes a fallback.

## Testing
- Headless Chrome uses SwiftShader WebGL. It is slow, so step the clock or render single frames for screenshots.
- Card images are blocked in the sandbox (cmsassets returns 403), so test with the generated-face fallback.
- All existing rules, AI and UI tests must keep passing with Classic.
- R3 gets its own tests:
  - `test/r3.*.js`: the scene builds, every zone renders, picks map to the right actions, there are no console errors, and the frame time is measured.
