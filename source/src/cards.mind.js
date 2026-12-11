(function (root) { const RB = root.RB = root.RB || {};
  // Karten der Domaene Mind (Origins). Phase B: jede Karte mit RB.Cards.define('ogn-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und
  // Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md. Offene Karten: node tools/todo-cards.js Mind
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;

  // ---- REFERENZKARTEN (Phase A): Token mit Temporary, Hidden-Zauber, zusaetzlicher Zug ----
  // Sprite Mother: "When you play me: play a ready Sprite token HERE" (c.card.zone = mein Ort).
  define('ogn-106', { textDe: 'Wenn du mich spielst: spiele einen bereiten Sprite-Token (3 Macht, Temporary) hier.',
    triggers: [{ on: 'play', text: 'Play a ready Sprite token here.', resolve(c) { if (c.card) c.E.createToken(c.state, c.controller, 'sprite', c.card.zone, { ready: true }); } }] });
  // Sprite Call: Hidden + Action; spielt einen bereiten Sprite in die Basis.
  define('ogn-094', { textDe: 'Hidden. Action: Spiele einen bereiten Sprite-Token (3 Macht, Temporary).', resolve(c) { c.E.createToken(c.state, c.controller, 'sprite', 'base', { ready: true }); } });
  // Time Warp: zusaetzlicher Zug nach diesem; "Banish this" = c.task.toZone.
  define('ogn-122', { textDe: 'Nimm nach diesem einen weiteren Zug. Verbanne diesen Zauber.', resolve(c) { c.E.extraTurn(c.state, c.controller); c.task.toZone = 'banished'; c.log('takes an extra turn after this one.'); } });

  // ================= Phase B: Mind =================
  const isU = d => d.type === 'unit' || d.type === 'token';
  const unitsOf = c => c.E.unitsOnBoard(c.state);
  const debuff = (c, u, n) => c.E.addMod(u, { might: -n, floor: 1, until: 'endOfTurn' });
  const hereOf = c => (c.card && c.card.zone) || (c.ev && c.ev.bf) || null;
  const enemiesHere = c => { const z = hereOf(c); return z && z !== 'base' ? ids(c.E.unitsAtZone(c.state, z).filter(u => u.controller !== c.controller)) : []; };
  const PE = () => RB.Engine._;

  define('ogn-083', { textDe: 'Hidden, Reaction: Ziehe 2 Karten.', resolve(c) { c.draw(2); } });
  define('ogn-086', { textDe: 'Vision (oberste Karte ansehen, darf recycelt werden). Shield: +1 Macht als Verteidiger.' });
  define('ogn-090', { textDe: 'Erschöpfen: Eine Einheit erhält in diesem Zug -1 Macht (mindestens 1).',
    activated: [{ text: 'Exhaust: a unit gets -1 Might (turn).', cost: { exhaust: true }, targets: [unitAny(1)], resolve(c) { const u = c.tc('unit')[0]; if (u) debuff(c, u, 1); } }] });
  define('ogn-091', { textDe: 'Wenn du Gear spielst: mache mich bereit.',
    triggers: [{ on: 'played', text: 'Gear played: ready Pit Crew.', condition: c => c.ev.ctype === 'gear', resolve(c) { if (c.card) c.E.readyCard(c.state, c.card, c.controller); } }] });
  define('ogn-092', { textDe: 'Wenn du mich spielst: 6 Schaden an eine gegnerische Einheit auf einem Battlefield.',
    triggers: [{ on: 'play', text: '6 damage to an enemy unit at a battlefield.',
      targets: [{ key: 'unit', prompt: 'Choose an enemy unit at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(enemy(c))) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 6); } }] });
  define('ogn-093', { textDe: 'Reaction: Eine Einheit erhält in diesem Zug -4 Macht (mindestens 1).', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) debuff(c, u, 4); } });
  define('ogn-096', { textDe: 'Deathknell: Ziehe 1 Karte.',
    triggers: [{ on: 'death', deathknell: true, text: 'Deathknell: Draw 1.', resolve(c) { c.draw(1); } }] });
  define('ogn-097', { textDe: 'Hidden. Wenn du mich spielst: Eine Einheit erhält in diesem Zug -2 Macht (mindestens 1).',
    triggers: [{ on: 'play', text: 'A unit gets -2 Might.', targets: [unitAny(1)], resolve(c) { const u = c.tc('unit')[0]; if (u) debuff(c, u, 2); } }] });
  define('ogn-098', { textDe: 'Erschöpfen, Reaction: Füge 1 Energie hinzu.',
    activated: [{ text: 'Exhaust: +1 Energy.', timing: 'reaction', cost: { exhaust: true }, mana: { energy: 1 } }] });
  define('ogn-099', { textDe: 'Recycle 3 aus deinem Trash, [1], erschöpfen: Ziehe 1 Karte.',
    activated: [{ text: 'Recycle 3 from your trash, [1], Exhaust: Draw 1.', cost: { exhaust: true, energy: 1, recycleTrash: 3 }, resolve(c) { c.draw(1); } }] });
  define('ogn-100', { textDe: 'Vision. Andere eigene Einheiten haben Vision.',
    grants: (state, src, t) => (t !== src && t.controller === src.controller && isU(defs[t.defId]) ? ['Vision'] : []) });
  define('ogn-101', { textDe: 'Zu Beginn deiner Beginning-Phase: Falls du eine verdeckte Karte an einem Battlefield kontrollierst, ziehe 1.',
    triggers: [{ on: 'beginning', text: 'Hidden card at a battlefield: Draw 1.',
      condition: c => c.E.hiddenCards(c.state).some(h => h.owner === c.controller),
      resolve(c) { if (c.E.hiddenCards(c.state).some(h => h.owner === c.controller)) c.draw(1); } }] });
  define('ogn-102', { textDe: 'Action: Verbanne eine eigene Einheit, dann spielt ihr Besitzer sie ohne Kosten in seine Basis.', targets: [friendlyUnit],
    resolve(c) {
      const u = c.tc('unit')[0]; if (!u) return;
      const owner = u.owner, tok = !!u.token;
      if (!c.E.banish(c.state, u) || tok) return;
      if (u.zone === 'banished') c.playFree(u, { player: owner, to: 'base', ignoreEnergy: true, ignorePower: true });
    } });
  define('ogn-104', { textDe: 'Reaction: Eine eigene Einheit geht auf die Hand ihres Besitzers. Der Besitzer channelt 1 Rune erschöpft.', targets: [friendlyUnit],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; const owner = u.owner; c.E.returnToHand(c.state, u); c.E.channel(c.state, owner, 1, true); } });
  define('ogn-107', { textDe: 'Wenn ich angreife: du darfst [C] zahlen, um eine Hidden-Karte aus deiner Hand ohne Kosten zu spielen. Eine Einheit kommt hierher.',
    triggers: [{ on: 'attack', text: 'Pay [C]: play a Hidden card from hand for free?',
      steps: [c => {
        const bf = c.ev.bf, opts = { to: bf, ignoreEnergy: true, ignorePower: true };
        const cost = { power: 1, domains: c.def.domains.slice() };
        const cands = c.me.hand.filter(x => defs[x.defId].keywords.Hidden && c.canPlay(x, opts)).map(x => x.id);
        c.mem.cands = cands;
        if (cands.length && c.canPay(cost)) c.askMay({ key: 'pay', prompt: 'Ava: pay [C] to play a Hidden card for free?' });
      }, c => {
        if (!c.yes('pay')) return;
        if (!c.pay({ power: 1, domains: c.def.domains.slice() })) return;
        c.askCards({ key: 'pick', prompt: 'Choose a Hidden card from your hand.', candidates: c.mem.cands, min: 1, max: 1 });
      }, c => {
        const card = c.E.getCard(c.state, (c.mem.pick || [])[0]); if (!card || card.zone !== 'hand') return;
        c.playFree(card, { to: c.ev.bf, ignoreEnergy: true, ignorePower: true });
      }] }] });
  define('ogn-108', { textDe: 'Reaction: Wähle eine eigene Einheit. In diesem Zug wird ihre Macht auf die Macht einer anderen eigenen Einheit erhöht.', targets: [friendlyUnit],
    steps: [c => {
      const u = c.tc('unit')[0]; if (!u) return;
      c.askCards({ key: 'other', prompt: 'Choose another friendly unit (copy its Might).', candidates: ids(friendly(c).filter(x => x.id !== u.id)), min: 1, max: 1 });
    }, c => {
      const u = c.tc('unit')[0], o = c.E.getCard(c.state, (c.mem.other || [])[0]); if (!u || !o) return;
      const d = c.E.getMight(c.state, o) - c.E.getMight(c.state, u);
      if (d > 0) c.E.addMod(u, { might: d, until: 'endOfTurn' });
    }] });
  define('ogn-109', { textDe: 'Meine Macht ist um die Anzahl Karten in deinem Trash erhöht. Zu Beginn deiner Beginning-Phase: recycle 3 aus deinem Trash.',
    mightMod(state, src, t) { return t === src ? state.players[src.controller].trash.length : 0; },
    triggers: [{ on: 'beginning', text: 'Recycle 3 from your trash.', steps: [c => {
      if (c.me.trash.length <= 3) c.mem.rec = ids(c.me.trash);
      else c.askCards({ key: 'rec', prompt: 'Choose 3 cards from your trash to recycle.', candidates: ids(c.me.trash), min: 3, max: 3 });
    }, c => { for (const id of (c.mem.rec || [])) { const x = c.E.getCard(c.state, id); if (x && x.zone === 'trash') c.E.recycleCard(c.state, x); } }] }] });
  define('ogn-110', { textDe: 'Accelerate. Deathknell: Recycle mich, um deine Runen bereit zu machen.',
    triggers: [{ on: 'death', deathknell: true, text: 'Recycle me to ready Runes.', resolve(c) {
      const me = c.card; if (!me || me.zone !== 'trash' || me.token) return;
      c.E.recycleCard(c.state, me);
      for (const r of c.me.runes) r.exhausted = false;
      c.log('recycles Ekko and readies all Runes.');
    } }] });
  define('ogn-111', { textDe: 'Ich habe alle [T]-Fähigkeiten aller eigenen Legenden, Einheiten und Gear.', copyActivated: true });
  define('ogn-113', { textDe: 'Töte eine eigene Einheit oder ein eigenes Gear, erschöpfen, Action: Füge [A][A] hinzu.',
    activated: [{ text: 'Kill a friendly unit/gear, exhaust: +2 Power (any domain).', cost: { exhaust: true }, mana: { any: 2, noAuto: true },
      targets: [{ key: 'sac', cost: true, costAction: 'kill', prompt: 'Kill a friendly unit or gear.', min: 1, max: 1,
        cand: c => ids(friendly(c).concat(c.E.gearOnBoard(c.state).filter(g => g.controller === c.controller))) }] }] });
  define('ogn-114', { textDe: 'Ziehe 4 Karten.', resolve(c) { c.draw(4); } });
  define('ogn-115', { textDe: 'Jeder Spieler sieht die obersten 5 Karten seines Decks an, verbannt eine, recycelt den Rest. Beginnend mit dem nächsten Spieler spielt jeder die verbannte Karte ohne Energiekosten (Power zahlen).',
    steps: [c => {
      const top = c.E.lookTop(c.state, c.controller, 5); c.mem.t0 = ids(top);
      c.askCards({ key: 'b0', player: c.controller, prompt: 'Choose a card to banish (the rest is recycled).', candidates: c.mem.t0, min: 1, max: 1, cards: top.map(x => ({ id: x.id, defId: x.defId })) });
    }, c => {
      const top = c.E.lookTop(c.state, c.oppIdx, 5); c.mem.t1 = ids(top);
      c.askCards({ key: 'b1', player: c.oppIdx, prompt: 'Choose a card to banish (the rest is recycled).', candidates: c.mem.t1, min: 1, max: 1, cards: top.map(x => ({ id: x.id, defId: x.defId })) });
    }, c => {
      for (const [t, b] of [['t0', 'b0'], ['t1', 'b1']]) for (const id of (c.mem[t] || [])) {
        const x = c.E.getCard(c.state, id); if (!x || x.zone !== 'deck') continue;
        if ((c.mem[b] || []).indexOf(id) >= 0) c.E.banish(c.state, x); else c.E.recycleCard(c.state, x);
      }
      const x = c.E.getCard(c.state, (c.mem.b1 || [])[0]);
      if (x && x.zone === 'banished') c.playFree(x, { player: c.oppIdx, to: 'base', ignoreEnergy: true });
    }, c => {
      const x = c.E.getCard(c.state, (c.mem.b0 || [])[0]);
      if (x && x.zone === 'banished') c.playFree(x, { to: 'base', ignoreEnergy: true });
    }] });
  define('ogn-116', { textDe: 'Accelerate. Wenn du mich spielst: gegnerische Einheiten erhalten in diesem Zug -3 Macht (mindestens 1).',
    triggers: [{ on: 'play', text: 'Enemy units get -3 Might.', resolve(c) { for (const u of enemy(c)) debuff(c, u, 3); } }] });
  define('ogn-117', { textDe: 'Wenn du in einem gegnerischen Zug eine Karte spielst: spiele einen Recruit-Token (1 Macht) in deiner Basis.',
    triggers: [{ on: 'played', text: 'Card in the opponent\'s turn: Recruit token.', condition: c => c.state.active !== c.controller,
      resolve(c) { c.E.createToken(c.state, c.controller, 'recruit', 'base', { played: true }); } }] });
  define('ogn-118', { textDe: 'Wenn zum ersten Mal in diesem Zug eine eigene Einheit stirbt: ziehe 1 Karte.',
    triggers: [{ on: 'death', who: 'you', oncePerTurn: true, text: 'First friendly unit dies: Draw 1.', condition: c => c.ev.ctype === 'unit' || c.ev.ctype === 'token', resolve(c) { c.draw(1); } }] });
  const ahriTrig = on => ({ on, text: 'Enemy unit here gets -2 Might.',
    targets: [{ key: 'unit', prompt: 'Choose an enemy unit here.', min: 1, max: 1, cand: enemiesHere }],
    resolve(c) { const u = c.tc('unit')[0]; if (u) debuff(c, u, 2); } });
  define('ogn-119', { textDe: 'Wenn ich angreife oder verteidige: eine gegnerische Einheit hier erhält in diesem Zug -2 Macht (mindestens 1).', triggers: [ahriTrig('attack'), ahriTrig('defend')] });
  define('ogn-120', { textDe: 'Erschöpfen, Reaction: Füge [C] hinzu (1 Mind-Power).',
    activated: [{ text: 'Exhaust: +1 Power.', timing: 'reaction', cost: { exhaust: true }, mana: { power: 1 } }] });
  define('ogn-121', { textDe: 'Hidden. Wenn ich verteidige: wähle eine gegnerische Einheit hier und decke die obersten 5 Karten auf. 1 Schaden je Hidden-Karte darunter, dann recycle die aufgedeckten.',
    triggers: [{ on: 'defend', text: 'Reveal the top 5: 1 damage for each Hidden.',
      targets: [{ key: 'unit', prompt: 'Choose an enemy unit here.', min: 1, max: 1, cand: enemiesHere }],
      resolve(c) {
        const u = c.tc('unit')[0]; const top = c.E.revealTop(c.state, c.controller, 5).slice();
        const n = top.filter(x => defs[x.defId].keywords.Hidden).length;
        c.log('reveals ' + top.map(x => c.E.cardName(x)).join(', ') + ' on (' + n + ' Hidden).');
        if (u && n) c.damage(u, n);
        for (const x of top) if (x.zone === 'deck') c.E.recycleCard(c.state, x);
      } }] });
  define('ogn-123', { textDe: 'Erschöpfe alle eigenen Einheiten, dann 12 Schaden an alle Einheiten auf Battlefields.',
    resolve(c) { for (const u of friendly(c)) u.exhausted = true; for (const u of atBf(unitsOf(c)).slice()) c.damage(u, 12); } });

  // ogn-112 Kai'Sa, Evolutionary: Spell aus dem Trash (Energie < Punkte) ohne Energiekosten spielen, danach recyceln (recycleAfter).
  define('ogn-112', { textDe: 'Ganking. Wenn ich erobere: du darfst einen Zauber aus deinem Trash spielen (Energiekosten < deine Punkte), ohne seine Energiekosten zu zahlen. Dann recycle ihn.',
    triggers: [{ on: 'conquer', who: 'self', text: 'Conquer: play a spell from your trash, then recycle it.',
      steps: [c => {
        const pts = c.me.points, o = { ignoreEnergy: true, recycleAfter: true };
        const cands = c.me.trash.filter(x => defs[x.defId].type === 'spell' && (defs[x.defId].energy || 0) < pts && c.canPlay(x, o));
        if (cands.length) c.askCards({ key: 'sp', prompt: 'Kai\'Sa: play a spell from your trash (Energy cost < points, then recycle it). No choice = nothing.', candidates: ids(cands), min: 0, max: 1 });
      }, c => { const x = c.E.getCard(c.state, (c.mem.sp || [])[0]); if (x && x.zone === 'trash') c.playFree(x, { ignoreEnergy: true, recycleAfter: true }); }] }] });
})(typeof globalThis !== 'undefined' ? globalThis : this);

