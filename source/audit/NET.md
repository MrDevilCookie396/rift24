# NET (short code / PeerJS signaling)

Findings (PeerJS server source: transmission handler + README + jsdocs enum; client protocol from peerjs docs. The ws handshake/heartbeat source files were not fetchable in this sandbox, those parts follow the documented/known behaviour):
- URL wss://0.peerjs.com/peerjs?key=peerjs&id=&token= matches the client. Heartbeat 5 s was already sent. Server forwards payload opaquely, sets src itself, queues for offline dst and sends EXPIRE after expire_timeout (5 s).
- Real bug 1: guest reload / new guest while the old data channel is still "open" on the host (dies only after 5-30 s) got `busy` -> room unusable. Fixed: guest sends a tab id (sessionStorage), same id = immediate takeover, otherwise host pings old channel (probeMs 2.5 s) and only then answers busy.
- Bug 2: new random token on every signaling reconnect -> ID-TAKEN while the server still holds the old socket (up to alive_timeout 60 s). Fixed: one token per signaling session (same id+token = socket replaced).
- Diagnosability: failText now = reason + [signaling: connected|lost|never connected (host), direct link: <ICE state>]. New reasons: server (INVALID-KEY/ERROR), taken. All net.js texts are English now.
- RB.Net.config({signalUrl,...}) is now a function (test hook); RB.Net.cfg is the raw object.

UI notes (not mine to edit):
- Lobby hint in ui.js line ~1569 still says "there is no server in between" (T('You simply exchange the two codes ...')); wrong for room mode.
- Error shown as "Connection lost: <failText>." - failText has no trailing period on purpose. Texts point to the existing link "Not working? Exchange codes manually (no server)".

Only verifiable on the real internet: 0.peerjs.com availability/limits (shared free service, status.peerjs.com), STUN reachability, TURN (openrelay.metered.ca public creds may be discontinued -> strict NAT/mobile needs own TURN), Android WebView origin https://appassets.androidplatform.net (WebSocket upgrade has no origin check in peerjs-server).

## Redundant signaling (MQTT race)
- net.js: openMqtt (MQTT 3.1.1 over WebSocket, subprotocol "mqtt", QoS 0) + openMux races PeerJS and CFG.mqtt brokers (emqx 8084 /mqtt verified on emqx.com; mosquitto 8081 TLS verified on test.mosquitto.org, no path; hivemq 8884 /mqtt from memory, unverified). Every signaling message carries a random `mid`; duplicates are dropped. Topics rbarena/v1/<room>/host|guest. Payload keys: k, cid, sdp, cand, mid, sid only.
- Host opens when the first transport is up (waits muxGraceMs 1.5 s for PeerJS ID-TAKEN); failed transports retry in the background. Room-not-found: PeerJS EXPIRE counts only if no MQTT transport is up, otherwise after 3 `hi` tries (hiMs 4 s).
- TURN: openrelay.metered.ca static credentials removed (metered.ca now documents API-key signup only). Only STUN remains; set RB.Net.config({ice:[...]}) for an own TURN.
- Public brokers are open: anyone who knows/guesses the room code can read the SDP/ICE of that room.
