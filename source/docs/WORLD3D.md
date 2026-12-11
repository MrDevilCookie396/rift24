# RB.World3D - die 3D-Welt unter dem DOM-Brett

Eigener WebGL2-Renderer (kein three.js), Dateien: `src/world3d.js` (Kern, API), `src/world3d.themes.js` (Tisch + Dioramen), `src/world3d.css` (nur aktiv unter `html.w3d`), Tests `test/world3d*.js`.
Das DOM-Brett (Karten, Hit-Testing, Beschriftung) bleibt unveraendert; das Canvas (`.w3d-canvas`, fixed, `pointer-events:none`, erstes Kind von `<body>`) ist nur die Buehne darunter.

## Modi / Qualitaet (Einstellung "Effects")
| S.fx | Welt | Details |
|---|---|---|
| voll | `high` | DPR bis 1.5 (Mobil 1), 8 Lichter, alle Partikel, 4 Oktaven Himmel |
| reduziert | `low` | DPR 1, 4 Lichter, 45 % der Partikel, 2 Oktaven, 30-fps-Kappung |
| aus | - | kein WebGL, `html.w3d` fehlt, die 2D-Szenen (`RB.Scenes`) laufen wie zuvor |
Zusaetzlich: kein WebGL2 / Shaderfehler => `sync()` gibt `false` zurueck => 2D-Fallback. Adaptiv: zwei Messfenster (je 150 Frames) ueber 30 ms (Mobil 42 ms) => `high` -> `low` -> Renderskala 0.75 (nicht bei `navigator.webdriver` oder `#w3d=lock`). Unter `navigator.webdriver` (Playwright) laeuft ein Lite-Profil (low, halbe Aufloesung, 12 fps), damit Bot-Tests ohne GPU nicht ausgebremst werden; `RB.World3D.quality('high')` oder `#w3d=full` hebt das auf. Die Schleife laeuft nur, wenn `.table` sichtbar und der Tab nicht versteckt ist.

## Hooks in ui.js (3 winzige Stellen)
1. `syncScenes()` (Anfang): `RB.World3D.sync(S.view, {fx: S.fx})`; `true` => 2D-Szenen verwerfen/ueberspringen.
2. `scenePulse()` leitet `conquer` / `hold` / `combat` an `RB.World3D.pulse(id, kind)` weiter.
3. `setFxMode()` ruft `RB.World3D.setMode(m)`.

## Koordinaten / Kamera
Weltkoordinaten: x rechts, y oben, z zum Spieler hin; 1 Einheit = 100 CSS-px; Ursprung = Mitte der Vorderkante von `.bd3d` (Tischebene y = 0, das Brett liegt bei z in [-D, 0]).
Die Kamera ist exakt die CSS-Projektion (`perspective` von `.table`, berechnetes `perspective-origin` (per Ansicht: Top/Tilted 50% 14%, Seated 50% 38% = tiefer Augpunkt, 720px Distanz, 49deg), `rotateX(--tilt)` um die Vorderkante). Ist das DOM flach (Reduziert/Mobil, Tilt < 8 deg), benutzt die Welt 18 deg Neigung und platziert die Dioramen per Strahl-Schnitt der Bildschirmrechtecke.
Pro Layout-Aenderung (resize, `sync`, alle 350 ms) werden die DOM-Rechtecke der `.bf`, `.brow` (Basen) und `.hand-me` in Weltrechtecke umgerechnet.

## API
```js
RB.World3D.active()                 // true, wenn das Canvas laeuft
RB.World3D.pickGround(x, y, out?, h?) // Bildschirmpunkt (CSS-px) -> {x, y:h||0, z} auf der Tischebene (out vermeidet Allokation)
RB.World3D.project(wx, wy, wz, out?)  // Welt -> Bildschirm {x, y} in CSS-px
RB.World3D.lanes()                  // [{id, kind:'bf'|'base'|'hand', theme, owner:0|1|null, x, z, w, d, screen:{x,y,w,h}}] (Weltrechteck, Mitte + Groesse)
RB.World3D.on(ev, fn) / off / emit  // Ereignisse: 'conquer'(bfId, owner 0=ich/1=Gegner), 'contested'(bfId, owner), 'combat'(bfId), 'hold'(bfId, owner)
RB.World3D.mesh(b => { ... }, seed) // baut ein GPU-Mesh mit dem Builder (s. u.)
RB.World3D.addActor({ mesh, pos:[x,y,z], scl:1|[sx,sy,sz], yaw, radius, visible, light:[ox,oy,oz,r,g,b,inten,rad,flick],
                      update(dt, t), pick(hit) })  // -> actor mit .remove(); pick wird von pickActor() aufgerufen
RB.World3D.pickActor(x, y)          // naechster Actor unter dem Bildschirmpunkt (Kugel um pos+(0,radius,0)); pick(hit) darf false liefern = nicht getroffen
RB.World3D.burst(x, y, z, n, [r,g,b], speed, size, life, soft) // Partikelsalve in Weltkoordinaten (soft = Staub/Rauch, sonst additive Funken)
RB.World3D.shake(k)                 // Kamera-Mikroschuettler (0..1)
RB.World3D.stats()                  // {draws, tris, points, frameMs (CPU), avgFrame, quality, dpr, ...}
RB.World3D.quality('high'|'low')    // fest einstellen (schaltet Auto aus);  RB.World3D.setAuto(bool)
```
Actors werden mit demselben Shader (Licht, Nebel, Wind) in einem Draw-Call je Actor gezeichnet; `update` laeuft je Frame (Fehler schalten nur diesen Actor ab). Eigene Partikel/Lichter eines Actors kommen aus dem Mesh (`b.emit`, `b.light`, `b.glow`) bzw. `actor.light`.

### Vordergrund-Schicht (`layer:'fg'`) - zweites Canvas UEBER den Karten
Ein GL-Kontext (OffscreenCanvas) rendert pro Frame zwei Durchgaenge mit derselben Kamera und speist per `transferToImageBitmap` zwei DOM-Canvases (`bitmaprenderer`): `.w3d-canvas` (Hintergrund, `body`, z 0, unter dem Brett) und `.w3d-fg` (Vordergrund, Kind von `.table` direkt nach `.bd3d`, `z-index:5`, `pointer-events:none`, per JS auf Viewport-Groesse/-Position gesetzt). Stapel: Karten (`.bd3d`) < `.w3d-fg` < `.ohand` (12) < `.hand-me` (30) < Header/Kette/Prompts/Modals (ausserhalb `.table`). `ui.js` `MORPH_PIN` schuetzt `.w3d-fg` vor dem Morphen. Ohne `OffscreenCanvas`/`bitmaprenderer` (oder `#w3d=single`) faellt alles auf EIN Canvas zurueck: `layer:'fg'` wird dann wie 'bg' im Hintergrund gezeichnet (`W.state.layers === false`).
```js
RB.World3D.addActor({ mesh, pos, ..., layer: 'fg' })   // 'bg' (Standard) | 'fg': Actor (inkl. Transparent-/Partikel-Anteil) wird ueber den DOM-Karten gezeichnet
   // fade:true (optional, Standard false): wie Strukturen ueber Karten-Rechtecken auf ~32 % ausblenden. Kritter/Tiere: NICHT setzen, sie laufen sichtbar ueber die Karten.
   // pickActor(x, y) arbeitet unveraendert im Bildschirmraum und trifft fg- wie bg-Actors; Klicks gehen weiter durch (pointer-events:none, Pruefung per elementFromPoint).
RB.World3D.state.layers            // true, wenn zwei Canvases aktiv sind
b.fgRun(true, () => { ...Primitive... })   // Builder: feste Flaechen im Callback landen im FG-Mesh des Dioramas/Tisches (Blob-Schatten/Wasser bleiben im Hintergrund); b.sink('fg') analog
```
Dioramen: hohe Props (`oak pine cactus pyramid crystal pillar lamp torch bannerP building pylonHex`, Gipfel, Tuerme, Tisch-Fackeln/-Saeulen) werden komplett im FG gebaut (`fgw` in `world3d.themes.js`; Schwelle `FGH`=.24 lokal; alle Props nur an den seitlichen Raendern `|x|>1.3` (Ecken), mittlere Einheiten-Zone bleibt frei/unter den Karten; Mittel-Props (grosser Baum, Void-Ring, Stadt-Turm, Schlot) sind Hintergrund). Im FG-Shader blendet jedes Fragment, das hinter einem Karten-/Label-Rechteck (`.bf .cw`, `.brow .cw`, `.bfwrap`, `.bf-name`, `.bs`, `.bf-mid > *`, Piles, Runen; bis 40, alle 100 ms aus dem DOM, weich ein-/ausgeblendet) liegt, auf Alpha ~.15 aus (Rand 8 px) (premultiplied, Tiefentest bleibt).

### Builder (`new RB.World3D.Builder(seed)` oder im Callback von `mesh`)
Transform-Stack: `push() pop() translate(x,y,z) scale(s | x,y,z) rotX/rotY/rotZ(rad)`; Zustand: `color(r,g,b[,a])` (0..1), `jit` (Farbjitter je Flaeche), `em` (Emissiv 0..1.5), `setSway(amt, y0, h)` (Wind-Schwanken wachsend von y0 ueber h), `kind` (0 normal, 2 Fahnenstoff mit Besitzerfarbe, 4 Besitzerkante).
Formen (Basis auf y = 0): `box(w,h,d) cyl(r0,r1,h,seg) cone(r,h,seg) dipyr(r,h,seg,bot) ico(rx,ry,rz,sub,jit) rock(r) quad(a,b,c,d) tri(a,b,c)`; Gelaende `terrain(w,d,nx,nz,hf,cf,{skirt,skirtCol,smooth})`; Wasser `water(x0,z0,x1,z1,y,nx,nz,rgba)`; `blob(x,y,z,rx,rz,alpha)` = weicher Blob-Schatten; Lichter `light(x,y,z,[r,g,b],inten,radius,flicker)`; Glow-Sprite (Bloom-Ersatz, additiv) `glow(x,y,z,size,[r,g,b],alpha)`; Partikel `emit(kind,n,box,vel,life,size,col,alpha)` mit kind 0 Funke, 1 Gluehwuermchen, 2 Staub, 3 Schnee, 4 Mote, 5 Rauch, 8 Nebel.
Hilfen: `RB.World3D.util` = `rng hstr vnoise fbm hash2 clamp lerp`.

## Themen
`RB.World3D.themeOf(def)`: zuerst Schluesselwoerter in Name/Id (Wueste, Wald, Void, Eis, Berg, Stadt, Meer, Arena, Tempel, Lava), sonst die kuratierte Zuordnung von `RB.Scenes.themeFor`, sonst Text-Schluesselwoerter, sonst `rift` (Farbe aus `def.domains`, sonst Hash). Neue Themen: `RB.World3D._reg('name', (b, {A, r, def}) => ...)` im lokalen Raum x in [-A,A], z in [-1,1] (A = 2) und Eintrag in `RB.World3D._meta` (Himmelsfarben, Wolken, Sterne).
Je Lane: ein statisches Mesh (1 Draw-Call fest + 1 transparent fuer Wasser/Blobs + 1 Partikel-Call), Welt-Matrix = Position/Skala der DOM-Lane (`u_pos/u_scl`), Ereignis-Uniforms (Besitzerfarbe, Ring-Welle, Spannung, Glow).

## Ereignisse (sichtbare Reaktion)
- conquer: Besitzerfarbe + Ringwelle ueber das Diorama + Fahnen-/Kanten-Glow + Funkensalve + Mikroschuettler; contested: roter Spannungs-Puls; combat (Showdown mit Kampf): Staub/Funken + Schuettler; hold: goldener Glow. Tageszeit wechselt pro Zug (Daemmerung, Tag, Mittag, Abend, Nacht, Nacht), Himmel mischt die Themenfarben der Lanes ein.

## Messung (Playwright headless, ohne GPU: nur relative Werte)
Siehe `test/world3d.perf.js` / `test/world3d.js` / `test/world3d.geometry.js`; gemessen: 10 Draw-Calls (Himmel, Tisch, je Lane Solid + Transparent, Partikel), 5-8 k Dreiecke, 130 (Reduziert) bis 450 (Voll) Punktsprites, JS-Zeit 1-5 ms je Frame. Software-GL (SwiftShader) schafft bei 1440x900 nur 1-3 fps: dort sind fps-Werte nicht aussagekraeftig. Der Himmel wird zuletzt gezeichnet (Early-Z spart die vom Tisch verdeckten Pixel).

## Critters API (`RB.Critters`, src/critters.js)
Kleine, selbst erfundene Tischbewohner als 3D-Actors (nur mit `RB.World3D`; sonst 2D-Fallback ohne diese Funktionen). Arten: **Fluffkin** (runder Fellball), **Mewlet** (katzenartig: Dreiecksohren, Schnurrhaare, Schwanz), **Pupkin** (hundeartig: Schlappohren, Schnauze, Halsband, wedelnder Schwanz), **Glimmoth** (leuchtender Falter), **Pebblop** (Kieselschildkroete). 3 Wesen pro Spiel (Mobil/Reduziert 2, Mobil+Reduziert 1), die ersten zwei sind immer Fell-Wesen (fluff/cat/dog), das dritte variiert; die Wahl und die Farben sind eine reine Funktion des Seeds.
Interaktion: Tippen = Huepfer + Stimme; Halten oder langsames Streichen = Streicheln (lehnt sich zum Zeiger, Augen zu, Schnurren, Herzenstrom, Herzsalve beim Loslassen); schnelles Ziehen = hochheben/sanft werfen. Snack-Ablage (links, 3 Sorten) per Drag auf den Tisch ziehen (3D-Vorschau am Zeiger, Touch: Vorschau 46 px ueber dem Finger); Klick auf die Ablage wirft einen Snack in die Naehe, Doppeltipp auf freien Tisch ebenfalls. Max. 4 Snacks; naechste 2 Wesen bemerken ("!"), laufen hin, fressen (Kruemel), jubeln. Wesen reagieren auf gespielte Karten (hinschauen), Punkte (Jubel / aufgeschreckt), Eroberung, Kampf (verstecken). Klicks auf Karten/Buttons werden nie abgefangen (`pickActor` + `elementFromPoint`-Pruefung).

```js
RB.Critters.seed(n)            // Seed setzen (Zahl) -> gleiche Wesen (Art + Farbe + id wie 'cat0','dog1','fluff2') bei allen Spielern; baut sofort neu auf. Standard: zufaellig, in localStorage 'rb.critters.seed'.
RB.Critters.roster(n?)         // [{kind, pi}] des Seeds (Test/Debug)
RB.Critters.onLocalEvent(cb)   // cb(ev) bei lokalen Interaktionen; liefert eine Abmelde-Funktion. Ereignisse (kompakt, JSON, Tischkoordinaten normiert 0..1 aus Sicht des lokalen Spielers: x links->rechts, y 0 = Gegnerseite, 1 = eigene Seite):
   {t:'tap',  id}
   {t:'pet',  id, x, y}        // beim Start und alle ~1.3 s waehrend des Streichelns; x,y = Position des Wesens
   {t:'throw',id, vx, vy}      // Wurfgeschwindigkeit, normiert auf Tischbreite/-tiefe je Sekunde
   {t:'snack',x, y, k}         // k: 'cookie'|'berry'|'star'
RB.Critters.applyRemote(ev)    // spielt ein Ereignis des Gegners ab (spiegelt x->1-x, y->1-y, Wurfvektor negiert); true, wenn angewandt, false bei unbekannter id / unbekanntem Typ; loest KEIN onLocalEvent aus
RB.Critters.state()            // {r: seed, c: [[id, x, y], ...], s: [[k, x, y, bites], ...]} (~200 Byte) oder undefined, wenn aus
RB.Critters.setState(s)        // grober Positionsabgleich: uebernimmt s.r als Seed, laesst Wesen ab > 0.7 Welteinheiten Abstand zur gespiegelten Position laufen (> 3.2: Teleport), legt fehlende Snacks an
```
Kollision/Karten (v3): Wesen halten Abstand (weiche Trennung + Ausweichlenkung beim Gehen, "Boop"-Huepfer mit Blickkontakt, geworfene Wesen prallen voneinander/an Snacks/Tischrand ab; Radius `rOf`, Test: 38-s-Simulation ohne Ueberlappung). Mit Vordergrund-Ebene (`RB.World3D.state.layers`, Actors mit `layer:'fg'`) laufen sie ueber Karten (`C3.cards` = weiche Rechtecke; Hand/Prompts/Buttons bleiben harte Hindernisse), bleiben dort aber nicht lange stehen und raeumen die Karte unter dem Zeiger, solange eine Entscheidung/Ziehen/Auswahl laeuft; Karten haben dann immer Klick-Vorrang (`blockedAt(x,y,c)`). Ohne Ebene: altes Verhalten (Karten = harte Hindernisse). Neue Verhalten: Nasen-Stupser (`sniffo`), gemeinsam einschlafen (Kuscheln -> `sleep`), am Tischrand sitzen, Schritt-Einfedern + Staub, Ohren/Schwanz mit Nachschwingen, Atmen, weiche Lider.
Verwendung in `src/presence.js`: `bindCritters()` haengt `onLocalEvent` an, `crit('applyRemote'|'setState'|'seed')` ruft die Gegenstuecke. Test: `node test/critters3d.js` (Interaktionen, Sync-Hooks), Screenshots: `node test/crit2-shots.js [species|pet|snack]` -> `test/out/crit2-*.png`.

## Critters & Toys sync API v2 (`src/critters.js` + `src/toys.js`)
Neu in v4: weiche Fell-Meshes (UV-Ellipsoide mit Vertexfarben, Fell-Locken, Rim/AO), Augen mit Iris/Pupille/2 Glanzlichtern, **Blick-Tracking** (Zeiger, Karten, andere Wesen), Lider (7 Stufen, Blinzeln), Brauen + Ausdruecke (`happy`, `curious`, `sleepy`, `startled`, `love`, `sad`, `neutral`; Test: `c.exForce`), Rouge, sichtbare Pfoten (Gehen/Streicheln/Jubeln), Ohren- und Schwanzspitzen-Federn, Atmen, Squash&Stretch. Detailstufe `LODK` (1 voll / .62 Reduziert / .38 Headless-Tests). Spielzeug (Goldmuenzen, Chips, Wuerfel, Ball, Glocke, Feder) liegt auf der fg-Ebene und ist zieh-/schnippbar; Ablage "Toys & Snacks" (einklappbar; `[data-critter-toy=...]`, `[data-critter-snack=...]`).

### Autoritaet
`RB.Critters.setRole('host'|'guest'|'solo')` (Standard `solo` = altes Verhalten).
- **host / solo**: simulieren Wesen UND Spielzeug (KI, Physik, Kollisionen). Lokale Interaktionen wirken direkt.
- **guest** ("Puppet"): keine KI, keine Physik fuer Wesen. `applySnapshot()` fuettert einen Puffer (letzte 6); gerendert wird `~130 ms` in der Vergangenheit, linear interpoliert (Wesen, Spielzeug, Snacks), bei fehlendem naechsten Snapshot bis 350 ms mit Geschwindigkeit extrapoliert, grosse Spruenge (> 45 % / 35 %) werden nicht interpoliert. Fehler zwischen Prediction und Snapshot werden per Offset (`eo`) exponentiell ausgeblendet (keine Pops). Animationen/Ausdruecke laufen lokal aus dem Zustand (`st`/`sub`).
- Eigene Gast-Interaktionen (Tippen, Streicheln, Hochheben/Werfen, Snack ablegen, Toy spawnen/ziehen/schnippen/antippen/loeschen) werden **sofort lokal gezeigt (Prediction, 1.6-2.5 s Fenster)** und als Intent an den Host geschickt; der Host fuehrt sie aus, danach zieht der Snapshot den Gast sanft auf den echten Zustand. Wuerfel-/Muenz-Ergebnis legt der Initiator fest (Feld `r`), der Host uebernimmt es: beide zeigen dasselbe.

### Tischkoordinaten
Alle Koordinaten in Snapshots/Intents sind **normierte Tischkoordinaten 0..1 aus Sicht des Hosts** (`x` links->rechts, `y` 0 = Gegnerseite/oben, 1 = eigene Seite/Host unten). Der Gast spiegelt (`x -> 1-x, y -> 1-y`, Geschwindigkeiten negiert). Helfer:
```js
RB.Critters.toTable(clientX, clientY) // Bildschirmpunkt -> {x, y} kanonisch (Host-Sicht), je nach Rolle gespiegelt
RB.Critters.fromTable(x, y)           // -> {x, y (CSS-px), wx, wz (lokale Weltposition)}
```
### API
```js
RB.Critters.setRole(r) / getRole()
RB.Critters.snapshot()            // Host: kompaktes Objekt (<= 1.5 KB auch im Extremfall: 26 Toys in Bewegung + 3 Wesen + 4 Snacks), ~10 Hz senden. null, solange keine 3D-Wesen laufen.
   // {v:2, r:seed, t:ms, c:[[i, x, y, h, vx, vy, st, sub, lkx?, lky?]], s:[[id, kind, x, y, bites]], y:[toys], e:[[sound, id, intensity]]?}
   //   x,y in 1/1000 des Tisches, h in cm*? (1/100 Welteinheit), v in 1/100 Tisch/s; c[i]: i = Index im Roster (Seed), st/sub = Index in ST/SUB-Listen (toys.js),
   //   y: ruhend [id, typ+8*aux, x, y], in Bewegung [id, typ+8*aux, x, y, h, vx, vy], gestapelt [id, typ+8*aux, -basisId]; typ 0..5 = coin chip die ball bell feather;
   //   aux: coin Bit0 Zahl, Bit1 Kante/Fall, Bit2 Flug; die Wert (Bits 0-2) + Bit3 rollt; chip Farbe; bell Klingelenergie.
RB.Critters.applySnapshot(s, tMs) // Gast: tMs = Empfangszeit (Standard: jetzt). Uebernimmt auch s.r als Seed. true, wenn akzeptiert.
RB.Critters.onIntent(cb)          // cb(intent) fuer jede lokale Interaktion des GASTES (auf host/solo feuert es nicht); Rueckgabe: Abmelden. Intent hat n (laufende Nummer).
RB.Critters.applyIntent(it, fromRemote) // Host/Solo: fuehrt einen Intent aus (fromRemote=true ignoriert der Gast). true, wenn angewandt.
RB.Critters.toys.{spawn(kind,nx,ny), act(kindOrId, result?), clear(), list(), count(kind?), caps}
```
Intents (alle Koordinaten kanonisch): `{t:'tap',id}`, `{t:'pet',id,x,y}`, `{t:'cdrag',id,x,y}` (Wesen gehalten, ~15 Hz), `{t:'throw',id,vx,vy}`, `{t:'snack',x,y,k}`, `{t:'tspawn',k,x,y,cid,vx,vy,col}`, `{t:'tdrag',id,x,y[,end:1,vx,vy,r,sp]}` (Toy gezogen ~15 Hz; `end` = losgelassen/geschnippt), `{t:'tact',id,r}` (Antippen: Muenze werfen, Wuerfel rollen, Glocke, Ball...), `{t:'tdel',id}`, `{t:'tclear'}`. Toy-`id` > 0 = Host-ID, < 0 = `cid` einer noch nicht bestaetigten Vorhersage (der Host weist die echte ID zu; der Snapshot traegt `cid` 3 s lang).
Kompatibilitaet: `seed()`, `state()`, `setState()`, `applyRemote()` und `onLocalEvent()` bleiben (alte Peer-Ereignisse nur in Rolle `solo`). Verdrahtung durch presence.js: Host: alle ~100 ms `snapshot()` senden; Gast: empfangen -> `applySnapshot(s)`, `onIntent` -> an den Host, Host: `applyIntent(it, true)`.
Test: `node test/critters.sync.js` (Host- und Gast-Browser, Snapshots/Intents im Test transportiert, virtuelle Uhr `RB.Critters._clock`), `node test/critters3d.js` (Interaktionen), Close-ups: `node test/crit4-shots.js [sheet|gaze|pet|toys|tray]` -> `test/out/crit4-*.png`.
Spielzeug-Verhalten: Muenze antippen = werfen (Zahl/Kopf vorab bestimmt, Flugdauer passend), schnell schnippen = auf der Kante drehen (klingelt mit steigender Tonhoehe, kippt dann), Chips/Muenzen stapeln sich (Basis-`on`, Stapel folgt der Basis), Wuerfel rollt (Tumble-Mesh, Wert bleibt erhalten), Glocke klingelt, Ball rollt/prallt und wird von Wesen gejagt, Feder wird gejagt. Wesen: `toygo/toyplay/toysit` (Ball jagen, Muenzen/Wuerfel/Glocke anstupsen, auf Chip-Stapeln sitzen), erschrecken/staunen bei Wuerfelwurf, Glocke und Muenzwurf. Limits: coin 8, chip 14, die 2, ball 1, bell 1, feather 1 (gesamt 26). Ziehen auf die Ablage loescht das Spielzeug.


## v22 (Rendering, Seated-Diorama, lebendige Welt)
- **Flackern / Praesentation**: EIN GL-Kontext auf einem losgeloesten `<canvas>` (`oc`); nach dem Hintergrund-Pass kopiert `drawImage` das Bild synchron in das 2D-Canvas `.w3d-canvas`, nach dem Vordergrund-Pass in `.w3d-fg` (2D, `globalCompositeOperation='copy'`). Beide Schichten entstehen im selben rAF-Frame (`stats().bgFrames === fgFrames`, getestet in `test/w3d.flicker.js`). Kein `OffscreenCanvas`/`transferToImageBitmap` mehr, kein Resize pro Frame (Groessen werden nur bei Aenderung gesetzt), stabiles DPR.
- **Stabiles Rendern** (`ST.stable`): automatisch bei Android-WebView (UA enthaelt `wv`), `#w3d=stable`, `localStorage rb.w3dstable=1` (aus: `#w3d=nostable`): GL direkt auf `.w3d-canvas`, keine Vordergrundebene, kein Fade/Parallax/Schuetteln/Wolkenschatten, DPR 1.
- **Kamera-Versatz**: Maus-Parallax (+-16/6 px) und Kampf-Schuettler laufen ueber `perspective-origin` des DOM-Tischs UND die GL-Kamera im selben Frame (`camOffsets`), nicht mehr als reiner GL-Schwenk. CSS-Transitions fuer Tisch/Brett gibt es nur waehrend `html.view-anim` (setzt `tiltview.js` fuer 1.1 s beim Ansichtswechsel).
- **Karten liegen flach** (Entscheidung des Nutzers): keine Standees/Sockel mehr in irgendeiner Ansicht; Seated bleibt nur Kamera (tiefer Augpunkt, 49deg, 720px). Der FG-Shader kann weiterhin pro Rechteck eine Welt-z-Ebene (`CZ`) auswerten, wird aktuell aber nicht gespeist (`stand=false` in `cardsRefresh`).
- **MSAA**: unter Automation (`navigator.webdriver`) ohne MSAA (`#w3d=noaa` erzwingt, `#w3d=aa` hebt auf): MSAA + losgeloester Kontext erzeugte in SwiftShader ein rosa X/Ellipse im Bild.
- **Lebendige Welt**: Wolkenschatten ziehen ueber Tisch/Boden (`u_cloud`, Tag/Themen mit Wolken, aus bei reduced-motion/stabil), Kontakt-Abdunklung an Prop-Fuessen, Einheit gespielt (`playFx`, Ereignis `'play'`): Staubring + Funkenkranz + Props wackeln (Wind-Boost je Lane `L.wob`), Eroberung/Kampf wie zuvor (Schuettler jetzt ueber `camOffsets`).
- **Performance**: ~50-60 Draw-Calls voll, Lite-Profil unter Playwright; Auto-Downgrade zeitbasiert (Fenster 1.5 s, zwei langsame Fenster in Folge => high -> low -> Renderskala .75).
- Board-UI (ui.js, `zz-gear.css`): Gear-Fan + Kettenmarke + x N, "granted"-Keyword-Chips (`.kwg`, Quelle im Tooltip) aus `computed[id].explain`, Might base->current (`.mbadge.bc`), Kostenmarken je Spielort aus `view.playCosts` (engine.js, additiv).

## Critters v5 (Tray, neue Verhalten, Clip-Hook)
- **Tray**: runder Knopf (44 px, `.rb-snacktray.rb-fab`, Toggle `.rb-tr-toggle`, unten links; weicht Karten/Buttons aus) klappt ein Menue `.rb-tr-pop` mit Tabs **Snacks | Toys** (`.rb-tr-tab[data-tab]`, letzter Tab in `localStorage rb.critters.tab`) auf; Labels beim Hover (`data-lbl`). Klappt nach Benutzung (Klick/Drag-Ende), Klick ausserhalb und Esc zu. `[data-critter-snack]`/`[data-critter-toy]` bleiben.
- **Neue Verhalten** (Host/Solo simuliert, Gast sieht sie ueber `st`): `curs` (folgt dem langsamen Mauszeiger, "?"), `tumble` (Ringkampf beim Fangenspielen, "♪"), Bauch kraulen (`pet` > 3.4 s -> `rubK`: Rueckenwiegen, Beinchen zappeln), Kitzeln (>= 3 Tipps -> `giggle`, windet sich), Hochheben mit strampelnden Beinen, sanfte Landung mit Staub (Wurf < 1.2), Rufen per Doppelklick/-tipp auf freien Tisch (`{t:'call',x,y}` Intent/Event, Wesen rennen gestaffelt hin; ersetzt den alten Doppeltipp-Snack), Spielreaktionen (Gegner punktet -> `sad` 2.6 s, Karte aufgedeckt -> "?" + stare, laengere Gegnerzuege > 24 s -> Nickerchen), Emotes `!`, `?`, `♪`, `zZ`, Herzen (`zUp(c, kind)`), Namensschild + Stimmung beim Hover/Tippen (`nameOf`, `moodOf`; Namen sind Funktion von Seed + id).
- **Clip-Hook fuer skinned glTF-Wesen**: jedes Wesen `c` darf `c.play(clipName, {loop, speed, blend})` bereitstellen (optional; Prozedural-Meshes haben ihn nicht -> no-op). critters.js ruft ihn bei jedem Zustandswechsel (`setSt`) und bei Einmal-Aktionen. Mapping `CLIPS` (Zustand -> [Clip, Speed]): idle/stare/cuddle/sleep/toysit -> `Idle`; walk/follow/curs/orbit/tocuddle/shoo/eatgo/toygo/hidego/play/fleeplay/held -> `Walk` (Speed 1..2.1, held = Beinchen strampeln); hop/fly/pop und `hop3` (loop:false) -> `Jump`; cheer/happy/giggle -> `Dance`; pet/notice/sniffo -> `Yes`; sad/shy/dizzy -> `No`; eat -> `Bite_Front`; toyplay/hide -> `HitRecieve`; tumble -> `Death` (nur komisch). Einmal-Clips (`loop:false`, `dur`) fallen nach `dur` s automatisch auf den Zustands-Clip zurueck (`c.clipRev`). `c.clip` = aktueller Clip. Die Emotes/Position laufen unabhaengig davon in critters.js.

## v22.2: Kamerasteuerung, aufrechte Strukturen, GL-Reset
- **Kamera = F-Matrix**: `readF()` liest die berechnete `transform` von `.bd3d` (mit transform-origin eingefaltet) -> `camBuild()` kennt beliebige Neigung/Gier/Zoom/Verschiebung; `pickGround` loest das 2x2-System aus `C.vp`, das Auge ist die Nullstelle der Projektion. `W.camRefresh()` = leichter Refresh (nur Matrix) pro Frame.
- **tiltview.js `RB.TiltView.cam`** (nur Desktop/Maus, Full effects, nicht flach): Mausrad = Zoom zum Zeiger (1..2.4, Anker-Korrektur ueber `W.project`), Rechts-/Mittel-Ziehen (>6 px) = Neigen/Drehen (Gier +-18 deg), Shift+Ziehen = Verschieben, Doppelklick auf freien Tisch / Button "(reset)" / Esc = sanft zurueck. Schreibt nur `.bd3d.style.transform`; `W.state.camStep(dt)` laeuft im selben Frame vor dem Layout. Rechtsklick ohne Ziehen wird beim Loslassen als `contextmenu` weitergereicht (Emote-Rad). Einstellung "Camera controls" (localStorage `rb.camctl`). Test: `node test/camera.zoom.js`.
- **Hohe Props** (FG): Hoehe x1..1.36, Mittelzone nach hinten geschoben, `b.cast()` = gerichteter Schlagschatten im neuen FG-Transparent-Mesh (`ftra`/`m.ft`, wirft auch auf Karten), Scherung `u_lean` (nur FG-Meshes von Lanes/Tisch, nicht Actors; Top ~.27, Seated 0), Fade-Boden .5.
- `frame()` setzt den kompletten GL-Zustand zurueck (VAO, Buffer, Program, Blend, Depth, Uniforms u_fg/u_fade/u_ncr/u_lean/u_ptr). Vignette (bg-Canvas), waermere/kuehlere Fuelllichter je Lane, Motes auf dem Tisch.

## glTF-Modelle (Critters v6): Quaternius "Ultimate Monsters" (CC0, assets/monsters/)
- **Build**: `tools/models-pack.js` packt 8 Modelle (Cat, Dog, PinkBlob, GreenBlob, Mushnub, Chicken, Birb, Pigeon; Buffer als base64, ohne Material/Textur) + `Atlas_Monsters.png` (data-URI) zu `RB.ModelData`; `build.js` ersetzt in `src/models.data.js` den Platzhalter `/*@MODELS@*/null` (~1 MB). In Node bleibt `RB.ModelData` null (test/models.test.js setzt es per `pack()`). ORDER: `models.data.js`, `models.js`, dann `world3d.js`.
- **`src/models.js` (`RB.Models`, ohne GL)**: `get(name)` parst glTF (Positionen/Normalen/UV/JOINTS_0/WEIGHTS_0/Indices -> ein interleaved Vertexpuffer, 16 Floats), Knotenhierarchie, Skin + inverseBindMatrices, Animationen (T/R/S, LINEAR+STEP, Slerp). `pose(model)`: `play(clip,{loop,speed,blend=.2,onDone,restart})`, `update(dt)` -> `mats` (Gelenkmatrizen inkl. Normierung: Mitte x/z=0, Fuesse y=0, groesste Ausdehnung = 1 -> Actor-`scl` = Zielgroesse in Welteinheiten). <= 24 Gelenke (die Modelle haben 4).
- **world3d.js**: GPU-Skinning im Haupt-Shader (`u_skin`, `u_jm[24]`, Attribute 4/5); Farbe = Atlas-Palette per Vertex-Textur (NEAREST, Textureinheit 1) -> gleiche Beleuchtung/Fog/Rim/Fade/Vordergrundebene wie alle anderen Meshes. `RB.World3D.addModelActor({model, layer, pos, scl, yaw, clip, pick, visible})` -> Actor mit `.play(clip, opts)`, `.pose`, `.yaw/.pos/.scl`, `.speed` (Animations-Tempo pro Actor), Pick per Kugel (`radius` in Modell-Einheiten, skaliert mit `scl`). `RB.World3D.hasModel(name)`. Pose wird mit 30 Hz aktualisiert, wenn Lite/Stable/Mobil. Kontextverlust: Atlas/VAOs werden neu angelegt.
- **critters.js**: Art/id/Verhalten/Sync API v2 unveraendert (`kind` bleibt fluff/cat/dog/moth/turtle); nur die Darstellung: cat->Cat, dog->Dog, fluff->PinkBlob/GreenBlob/Mushnub (Palette-Index), moth->Birb/Pigeon, turtle->Chicken. `makeModelCreature` (`c.mdl`, `c.play`), `mdlStep` loest pro Frame den Clip auf (Walk nur bei Bewegung, Tempo ~ Schritttempo; sonst Idle; Einmal-Clips `clipRev` laufen aus), `applyMdl` setzt Position/Skalierung (`MDL[name].f` = Groessenfaktor, `.yaw` = Offset) + Schattenblob. Zusaetzlich: `HitRecieve` bei Boop/"!" (Schreck), `Death` als komischer Plumps nach hartem Wurf (danach Aufstehen = Zustands-Clip), Jump bei `hop3`. Fallback auf Prozedural-Meshes, wenn `hasModel` false ist, oder per `#w3d=nomodels` / `window.__NO_MODELS`.
- **Tests/Shots**: `node test/models.test.js`; `node test/mdl-shots.js [Clip] [top,seated] [scale]` (Raster aller Modelle), `node test/mdl-board.js [seed]` (Brettansichten) -> test/out/mdl-*.png.

## Critters v7: Gesichter, Emotionen, Blick (src/models.js `Face`, critters.js `mdlLife`/`mdlFace`)
- **Augen**: Die Original-Augen (je eine ~181-Vertex-Kugel + 21-Vertex-Lid-Schlitz, als eigene Mesh-Komponenten) werden beim Parsen aus dem Mesh entfernt (`mod.eyes = [{c, r, f, j, w, sg, uv}]`, Mitte/Radius/Blickachse/Gelenkgewichte/Hautfarb-UV). `RB.Models.face(mod)` baut dynamische Augen (Rest-Raum, gleiche Gelenkgewichte -> bewegen sich mit Kopf/Neigung): Augapfel, Iris/Pupille/2 Glanzlichter, Lider (oben/unten, Neigung), Formen (Herz, Stern, Spirale, Boegen ^ / u, X), Traene, Rouge. `face.build({shape, lu, ll, tilt, ps, ia, blush, tear, look:[yaw,pitch], t})` -> `vtx/idx/nv/ni/ver`; world3d (`drawModel`) laedt sie in einen dynamischen Puffer pro Actor (`a.face`). Farben: 16 Palette-Zellen unten rechts im Atlas (`RB.Models.PAL`, von world3d in den Atlas gemalt).
- **Pose-Haken**: `pose.setExtra(node, qx,qy,qz,qw)` (additive lokale Rotation, Kopf = Knoten 3/2), `pose.setLean(lx, lz)` (Gesamtneigung um die Fuesse).
- **Verhalten**: Aufmerksamkeit `c.vk` (0..1: Streicheln, Jubeln, gerufen, Zeiger nah, Hover, sonst gelegentlich) dreht Koerper/Kopf/Pupillen zur Kamera; Koerper neigt sich zur Kamera (Gesicht von oben lesbar). Emotionen `EXN` = neutral, happy, love, sleepy, curious, startled, sad, dizzy, proud (`c.ex`, Test `c.exForce`). Hover (Zeiger < 1.9) -> Blick + `Yes`-Winken/Hopser; lange ignoriert (> 24 s) -> Hopser + Blick; vom Gegner gestreichelt (`petRemote`) -> Blick zur Gegnerseite (`c.farT`).
- **Sync**: Emotion steckt kompakt in `snapshot().c[i][7]` (Bits 4..7: Emotionsindex, Bits 0..3: Sub-Index); Gast liest `c.exNet`. API v2 unveraendert.
- Tests/Shots: `node test/emo-shots.js [top,seated] [idx]` -> `test/out/emo-sheet-<view>.png`, `node test/emo-face.js [Model] [view] [scale] [lean]`.

## v22.3: Keep-out fuer hohe Props (FG)
- `Builder.fgRun(true, fn)` (aeusserste Ebene) legt eine **Prop-Gruppe** an (Vertexbereiche in fsol/ftra, lokale BBox, Fusspunkt). `Mesh.groups` haelt Originaldaten (`fd0/ftd0`); `propsStep(dt)` skaliert/verschiebt Gruppen auf der CPU (bufferSubData nur bei Aenderung).
- `keepoutRefresh` (alle 100 ms / jeden Frame bei Kamerabewegung): Bildschirmrechtecke aus Karten, Labels, `.bf-mid`, **nominalen Einheiten-Zonen beider Seiten** (auch leer) und dem belegten Basisbereich + 1 Kartenbreite. `fitGroup` waehlt die guenstigste Kombination (Skalierung 1..0.32, seitlicher/z-Versatz) deren projizierte BBox kein Rechteck beruehrt (Hysterese), sonst 0. Weiche Annaeherung (~0.4 s), beim ersten Bau ohne Pop.
- Kippt leicht weg (gedaempfte Feder `g.ang`) von einer frisch gespielten Karte (`playFx` -> neue `.cw` -> `propsKick`).
- Debug/Test: `RB.World3D.props()` ([{lane, s, tg, box}] projizierte BBox px), `RB.World3D.keepout()`; `test/world3d.js` prueft in Top + Seated: keine sichtbare Gruppe ueberlappt eine Karte (4 px Toleranz). Der Fade (>=.5) bleibt Notnetz.


## v23: Table3D (src/table3d.js + src/cardtex.js, Einstellung View -> "3D Table (new)": Auto | On | Off, localStorage `rb.t3d`, Hash `#t3d=1|0`)
Brettkarten sind echte GL-Koerper in der Szene (abgerundete Box mit Dicke, Kartentextur, Szenenlicht, weiche Kontakt-/Wurfschatten, Stapel-Hoehe nach Anzahl, Matten unter Basis/Runenreihe, Aufloesen toter Karten, Hover-Lift/-Kipp per Feder, erschoepft = quer gelegt, Zustandsrand spielbar/Ziel/ausgewaehlt). Das DOM bleibt Layout- UND Hit-Test-Quelle:
- Jede `.tboard .cw` (ohne `.empty`, verschachtelte Peek-Karten, Stapel) wird je Frame gelesen: Mitte per `offsetLeft/Top`-Kette (+clientLeft/Top) + berechnete `transform`/`scale` von `.card` und `.cw` (und `.bfwrap` bei Schlachtfeldkarten) -> Weltposition `((x - bw/2)/100, (y - bh)/100)`, Winkel -> Gier, Skala; flaches DOM (`C.flat`) nutzt Bildschirmrechteck + `pickGround`. Stapel (`.pile.stackp`): Hoehe = Anzahl, Seitenstreifen je Karte; Deck = Ruecken, Trash = oberste Karte.
- CSS `html.t3d` (world3d.css): Kartenflaeche/Bild/`::before` unsichtbar, Kosten-/Might-Abzeichen, Status, Glows, Hit-Test bleiben. `html.t3d-dom`: Echtbild nicht CORS-sicher in die Textur -> das DOM-Bild bleibt sichtbar.
- Texturen (cardtex.js): prozedurale Canvas2D-Karte je defId (Rahmen nach Domaene, Sigil-Kunstflaeche, Name, Typzeile, Regeltext, ohne Kosten/Might: das sind DOM-Abzeichen), 256x358 (Querformat 358x256), Mipmaps + Anisotropie, LRU (150). `CardTex.art(defId, cb)` laedt das Echtbild mit `crossOrigin='anonymous'` und prueft per `getImageData`; bei Fehler/Taint `null` -> prozedural.
- Render-Haken in world3d.js: `W._t3.update` (nach Layout/Kamera), `solid` (Matten vor dem Himmel), `trans` (Schatten + Karten NACH den transparenten Lane-Meshes: pro Karte Tiefen-Reset unter der Silhouette, dann Karte; Karten liegen so immer ueber Gelaende/Wasser). `W._core` = {gl, C, ST, ENV, PL, PLC, compile, ...}.
- Auto: an auf Desktop mit WebGL2 (nicht Automation/`navigator.webdriver`, Android-WebView/Stabil, Mobil, Lite, Effects != Full); automatischer Rueckfall auf klassische Karten bei dauerhaft > 38 ms/Frame (`why:'perf'`), Schatten aus bei > 26 ms. Kontextverlust: `T3.reset()`.
- API: `RB.World3D.table3d(true|false|'auto')`, `RB.World3D._t3.stats()` (on, cards, tex, msUpdate, msDraw), `_t3.glCards()`. Test: `node test/table3d.js` (Ausrichtung, Klicks, Textur-Rueckfall), Screens: `node test/t3d.shots.js <tag> 1` -> `test/out/t3d-<tag>-{top,seated,zoom}.png`.
