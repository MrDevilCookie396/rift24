(function (root) { const RB = root.RB = root.RB || {};
  // Karten der Domaene Body (Spiritforged). Jede Karte mit RB.Cards.define('sfd-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md.
  // Offene Karten: node tools/todo-cards.js SFD Body
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;

  const EE = () => RB.Engine._.E;
  const WM = 'Weaponmaster: when you play me, you may attach a friendly Equipment to me for [A] less, even if it is already attached.';
  const isDragon = (u) => RB.Engine._.E.cardTags(null, u).indexOf('Dragon') >= 0;
  const bfOf = (c, id) => c.E.getBf(c.state, id);

  // ---- Reine Equipment-Karten (Equip, Might-Bonus kommen aus den Rohdaten) ----
  define('sfd-095', { textDe: 'Equip [C]. +2 Macht für die Einheit.' });                    // Doran's Blade
  define('sfd-102', { textDe: 'Equip [C]. +1 Macht und Deflect für die Einheit.', gives: ['Deflect'] });                    // Hexdrinker
  define('sfd-108', { ...RB.EquipFx['sfd-108'], textDe: 'Equip [C]. +1 Macht für die Einheit.' });                    // Warmog's Armor
  define('sfd-115', { ...RB.EquipFx['sfd-115'], textDe: 'Equip [C]. +2 Macht für die Einheit.' });                    // Trinity Force
  define('sfd-118', { ...RB.EquipFx['sfd-118'], textDe: 'Equip [1][C]. +2 Macht für die Einheit.' });                 // Boneshiver

  // ---- Reine Schluesselwort-Einheiten ----
  define('sfd-092', { textDe: WM });                                                         // Combat Chef
  define('sfd-096', { textDe: 'Ganking: Ich kann von Battlefield zu Battlefield ziehen.' }); // Laurent Bladekeeper
  define('sfd-093', { textDe: 'Du darfst mich auf ein von Gegnern besetztes Battlefield spielen.', playEnemyBf: true });   // Dauntless Vanguard
  // Direwing: kommt bereit ins Spiel, wenn du einen anderen Drachen kontrollierst.
  define('sfd-094', { textDe: 'Ich komme bereit ins Spiel, wenn du einen anderen Drachen kontrollierst.',
    entersReady: (state, p, card) => EE().unitsOnBoard(state).some(u => u.controller === p && u.id !== card.id && isDragon(u)) });

  // Buhru Captain: Beim Spielen darfst du 1 Karte ziehen ODER mich buffen.
  define('sfd-091', { textDe: 'Wenn du mich spielst, darfst du 1 Karte ziehen oder mich buffen.',
    triggers: [{ on: 'play', text: 'I am played: draw 1 card or Buff me.',
      steps: [c => c.askOption({ key: 'o', prompt: 'Buhru Captain: draw 1 card or Buff Buhru Captain?', options: ['Draw 1 card', 'Buff Buhru Captain', 'Nichts'] }),
        c => { const o = c.mem.o; if (o === 0) { c.draw(1); c.log('draws 1 card.'); } else if (o === 1 && c.card) { c.E.buffCard(c.state, c.card, c.controller); c.log('buffed Buhru Captain.'); } }] }] });

  // Sea Monkey: Zusatzkosten [1]; wurden sie bezahlt, buffe mich.
  define('sfd-098', { textDe: 'Du darfst als Zusatzkosten [1] bezahlen. Wenn du mich spielst und die Zusatzkosten bezahlt hast, buffe mich.', extraCost: { energy: 1, power: 0, any: 0 },
    triggers: [{ on: 'play', text: 'I am played (additional cost paid): Buff me.', condition: c => !!c.ev.extra,
      resolve(c) { if (c.card) { c.E.buffCard(c.state, c.card, c.controller); c.log('buffed Sea Monkey.'); } } }] });

  // Yordle Explorer: Wenn du eine Karte mit Power-Kosten [A][A] oder mehr spielst, ziehe 1.
  define('sfd-100', { textDe: 'Wenn du eine Karte mit Power-Kosten [A][A] oder mehr spielst, ziehe 1 Karte.',
    triggers: [{ on: 'played', who: 'you', text: 'Card with Power cost 2+ played: Draw 1.',
      condition: c => { const k = c.E.getCard(c.state, c.ev.cardId); return !!k && (defs[k.defId].power || 0) >= 2; },
      resolve(c) { c.draw(1); } }] });

  // Fae Dragon: Beim Spielen buffe bis zu vier eigene Einheiten. Wenn du einen Buff ausgibst, spiele ein Gold (erschoepft).
  define('sfd-101', { textDe: 'Wenn du mich spielst, buffe bis zu vier eigene Einheiten. Wenn du einen Buff ausgibst, spiele ein Gold-Token erschöpft.',
    triggers: [{ on: 'play', text: 'I am played: Buff up to four friendly units.',
      steps: [c => c.askCards({ key: 'b', prompt: 'Fae Dragon: choose up to four friendly units to Buff.', candidates: ids(friendly(c)), min: 0, max: 4 }),
        c => { for (const id of c.mem.b || []) { const u = c.E.getCard(c.state, id); if (u) c.E.buffCard(c.state, u, c.controller); } if ((c.mem.b || []).length) c.log('buffed ' + c.mem.b.length + ' unit(s).'); }] },
      { on: 'spendBuff', who: 'you', text: 'Buff spent: Gold token (exhausted).', resolve(c) { c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold (exhausted).'); } }] });

  // Jaull-Fish: Kostet [2] weniger fuer jede deiner Mighty-Einheiten.
  define('sfd-103', { textDe: 'Accelerate. Ich koste [2] weniger für jede deiner Mighty-Einheiten.',
    costMod: c => { const n = c.E.mightyUnits(c.state, c.controller).length; return n ? { energy: -2 * n } : null; } });

  // Petricite Monument: Temporary (Rohtext). Eigene Einheiten haben Deflect.
  define('sfd-104', { textDe: 'Temporary. Deine Einheiten haben Deflect.',
    grants: (state, src, t) => (RB.ally(t.controller, src.controller) && defs[t.defId].type === 'unit' ? ['Deflect'] : []) });

  // Punch First: Eine Einheit erhaelt +5 Macht in diesem Zug.
  define('sfd-097', { textDe: 'Action. Eine Einheit erhält in diesem Zug +5 Macht.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: 5, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' +5 Might (this turn).'); } } });

  // Strike Down: Eigene ausgeruestete Einheit verursacht Schaden in Hoehe ihrer Macht an einer gegnerischen Einheit; dann loese ein Equipment von ihr.
  define('sfd-107', { textDe: 'Wähle eine eigene ausgerüstete Einheit. Sie fügt einer gegnerischen Einheit Schaden in Höhe ihrer Macht zu. Löse dann ein Equipment von ihr.',
    targets: [{ key: 'mine', prompt: 'Choose a friendly unit with an attached Equipment.', min: 1, max: 1, cand: c => ids(friendly(c).filter(u => c.E.equipmentOf(c.state, u).length > 0)) },
      { key: 'foe', prompt: 'Choose an enemy unit (it takes damage).', min: 1, max: 1, cand: c => ids(enemy(c)) }],
    steps: [c => { const me = c.tc('mine')[0], foe = c.tc('foe')[0];
        if (me && foe) { const n = c.E.getMight(c.state, me); c.damage(foe, n); c.log(c.E.cardName(me) + ' deals ' + c.E.cardName(foe) + ' ' + n + ' damage.'); }
        const eq = me ? c.E.equipmentOf(c.state, me) : [];
        if (eq.length > 1) c.askCards({ key: 'g', prompt: 'Strike Down: which Equipment is detached?', candidates: ids(eq), min: 1, max: 1 }); },
      c => { const me = c.tc('mine')[0]; if (!me) return; const eq = c.E.equipmentOf(c.state, me); const g = eq.find(x => x.id === (c.mem.g || [])[0]) || eq[0];
        if (g) { c.E.detach(c.state, g); c.log('detaches ' + c.E.cardName(g) + ' from ' + c.E.cardName(me) + '.'); } }] });

  // Marching Orders: Repeat [3] (automatisch). Eigene Einheit (ueberall) und gegnerische Einheit auf einem Battlefield fuegen sich gegenseitig Schaden in Hoehe ihrer Macht zu.
  define('sfd-114', { textDe: 'Action. Repeat [3]. Wähle eine eigene Einheit überall und eine gegnerische Einheit auf einem Battlefield. Sie fügen sich gegenseitig Schaden in Höhe ihrer Macht zu.',
    targets: [{ key: 'mine', prompt: 'Choose a friendly unit.', min: 1, max: 1, cand: c => ids(friendly(c)) },
      { key: 'foe', prompt: 'Choose an enemy unit at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(enemy(c))) }],
    resolve(c) { const a = c.tc('mine')[0], b = c.tc('foe')[0]; if (!a || !b) return;
      const ma = c.E.getMight(c.state, a), mb = c.E.getMight(c.state, b); c.damage(b, ma); c.damage(a, mb);
      c.log(c.E.cardName(a) + ' and ' + c.E.cardName(b) + ' deal ' + ma + ' respectively ' + mb + ' damage to each other.'); } });

  // Here to Help: Hidden/Action (Rohtext). Spiele eine Einheit aus der Hand auf ein Battlefield, das du kontrollierst, mit [3] weniger Kosten.
  const hthBfs = c => c.state.battlefields.filter(b => b.controller === c.controller).map(b => b.id);
  const hthOk = (c, u, bf) => c.canPlay(u, { to: bf, reduceEnergy: 3 });
  define('sfd-111', { textDe: 'Hidden. Action. Du darfst eine Einheit aus deiner Hand auf ein Battlefield spielen, das du kontrollierst. Sie kostet [3] weniger.',
    steps: [c => { const bfs = hthBfs(c); const cands = c.me.hand.filter(u => defs[u.defId].type === 'unit' && bfs.some(b => hthOk(c, u, b)));
        c.askCards({ key: 'u', prompt: 'Here to Help: choose a unit from your hand (play it to a friendly battlefield, [3] less). None = nothing.', candidates: ids(cands), min: 0, max: 1 }); },
      c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (!u || u.zone !== 'hand') return; const bfs = hthBfs(c).filter(b => hthOk(c, u, b)); c.mem.bfs = bfs;
        if (bfs.length > 1) c.askOption({ key: 'bf', prompt: 'Which Battlefield do you play ' + c.E.cardName(u) + '?', options: bfs.map(b => c.E.bfName(c.state, b)) }); },
      c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); const bfs = c.mem.bfs || []; if (!u || u.zone !== 'hand' || !bfs.length) return;
        const to = bfs[c.mem.bf || 0]; if (c.playFree(u, { to, reduceEnergy: 3 })) c.log('plays ' + c.E.cardName(u) + ' to ' + c.E.bfName(c.state, to) + ' ([3] less).'); }] });

  // Kato the Arm: Deflect (Rohtext). Wenn ich mich zu einem Battlefield bewege: eine eigene Einheit erhaelt meine Schluesselwoerter und +Macht in Hoehe meiner Macht (diesen Zug).
  define('sfd-112', { textDe: 'Deflect. Wenn ich mich zu einem Battlefield bewege, erhält eine eigene Einheit meine Schlüsselwörter und +Macht in Höhe meiner Macht in diesem Zug.',
    triggers: [{ on: 'move', text: 'I move to a battlefield: a friendly unit gets my keywords and Might.', condition: c => c.ev.to !== 'base',
      targets: [{ key: 'unit', prompt: 'Kato the Arm: choose a friendly unit (it gets keywords and Might).', min: 1, max: 1, cand: c => ids(friendly(c)) }],
      resolve(c) { const u = c.tc('unit')[0], me = c.card; if (!u || !me) return;
        const n = c.E.getMight(c.state, me), kws = u.id === me.id ? [] : RB.Engine._.kwList(c.state, me);
        c.E.addMod(u, { might: n, keywords: kws, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' +' + n + ' Might' + (kws.length ? ' and ' + kws.join(', ') : '') + ' (this turn).'); } }] });

  // Lucian, Merciless: Weaponmaster (Rohtext). Das erste Mal, dass ich in einem Zug erobere, mache mich bereit.
  define('sfd-113', { textDe: WM + ' When I conquer for the first time in a turn, ready me.',
    triggers: [{ on: 'conquer', who: 'self', oncePerTurn: true, text: 'I conquer (first time this turn): Ready me.',
      resolve(c) { if (c.card) { c.E.readyCard(c.state, c.card, c.controller); c.log('readies Lucian, Merciless.'); } } }] });

  // Fiora, Peerless: Wenn ich eins gegen eins angreife oder verteidige, verdopple meine Macht in diesem Kampf.
  const oneOnOne = c => { const sd = c.state.showdown; if (!sd || !sd.combat || !c.card || c.card.zone !== sd.bf) return false;
    const us = c.E.unitsAtZone(c.state, sd.bf); return (c.card.attacking || c.card.defending) && us.filter(u => u.attacking).length === 1 && us.filter(u => u.defending).length === 1; };
  const fioraRes = c => { if (!c.card) return; const n = c.E.getMight(c.state, c.card); c.E.addMod(c.card, { might: n, until: 'combat' }); c.log('doubles the Might of Fiora, Peerless (+' + n + ' in this combat).'); };
  define('sfd-110', { textDe: 'Wenn ich eins gegen eins angreife oder verteidige, verdopple meine Macht in diesem Kampf.',
    triggers: [{ on: 'attack', text: 'I attack one on one: double my Might.', condition: oneOnOne, resolve: fioraRes },
      { on: 'defend', text: 'I defend one on one: double my Might.', condition: oneOnOne, resolve: fioraRes }] });

  // Jax, Unrelenting: Weaponmaster (Rohtext). Wenn du ein Equipment an mich anlegst, darfst du [1] zahlen, um 1 Karte zu ziehen.
  define('sfd-119', { textDe: WM + ' When you attach an Equipment to me, you may pay [1] to draw 1 card.',
    triggers: [{ on: 'attach', who: 'self', text: 'Equipment attached: pay [1] to draw 1 card?',
      condition: c => { const g = c.E.getCard(c.state, c.ev.gearId); return !!g && g.controller === c.controller && c.canPay({ energy: 1 }); },
      steps: [c => c.askMay({ key: 'd', prompt: 'Jax, Unrelenting: pay [1] and draw 1 card?' }),
        c => { if (c.yes('d') && c.pay({ energy: 1 })) { c.draw(1); c.log('draws 1 card.'); } }] }] });

  // Sivir, Ambitious: Deflect 2 (Rohtext). Eroberung nach Angriff mit 5+ Ueberschussschaden: darfst so viel Schaden an eine gegnerische Einheit.
  define('sfd-120', { textDe: 'Deflect 2. Wenn ich nach einem Angriff erobere und du 5 oder mehr Überschussschaden an gegnerische Einheiten zugewiesen hast, darfst du so viel Schaden an eine gegnerische Einheit verursachen.',
    triggers: [{ on: 'conquer', who: 'self', text: 'Conquer after attacking with 5+ excess damage: that much damage to an enemy unit.',
      condition: c => !!c.ev.attack && (c.ev.excess || 0) >= 5,
      targets: [{ key: 'unit', prompt: 'Sivir, Ambitious: choose an enemy unit for the excess damage (optional).', min: 0, max: 1, cand: c => ids(enemy(c)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, c.ev.excess); } }] });

  // Ancient Henge: [T], Reaction: Zahle beliebig viel Energie, um so viel [A] hinzuzufuegen (Mana-Faehigkeit, nicht reagierbar).
  define('sfd-117', { textDe: 'Erschöpfen, Reaction: Zahle beliebig viel Energie, um ebenso viel [A] hinzuzufügen.',
    activated: [{ text: 'Exhaust: pay Energy to add that much [A].', timing: 'reaction', cost: { exhaust: true }, mana: { noAuto: true }, condition: c => c.canPay({ energy: 1 }),
      steps: [c => { let max = 0; while (max < 12 && c.canPay({ energy: max + 1 })) max++; c.mem.max = max;
          if (max > 0) c.askOption({ key: 'n', prompt: 'Ancient Henge: how much Energy do you pay (= that much [A])?', options: Array.from({ length: max }, (_, i) => String(i + 1)) }); },
        c => { if (!c.mem.max) return; const n = (c.mem.n || 0) + 1; if (c.pay({ energy: n })) { c.E.addMana(c.state, c.controller, { any: n }); c.log('pays ' + n + ' Energy and adds ' + n + ' [A].'); } }] }] });

  // Ruin Runner: Kann nicht von gegnerischen Zaubern und Faehigkeiten gewaehlt werden.
  define('sfd-105', { textDe: 'Ich kann nicht von gegnerischen Zaubern und Fähigkeiten gewählt werden.',
    cantBeChosen: (state, src, byPlayer, target) => target === src && byPlayer !== src.controller });

  // Akshan, Mischievous: Weaponmaster. Zusatzkosten (optional) [C][C]. Wenn du mich spielst und bezahlt hast: bewege ein gegnerisches Gear in deine Basis,
  // du kontrollierst es, bis ich das Brett verlasse; ist es ein Equipment, lege es an mich an.
  define('sfd-109', { textDe: 'Weaponmaster. Zusatzkosten [C][C] (optional). Wenn du mich spielst und bezahlt hast: Bewege ein gegnerisches Gear in deine Basis. Du kontrollierst es, bis ich das Brett verlasse. Ist es ein Equipment, lege es an mich an.',
    extraCost: { power: 2 },
    triggers: [{ on: 'play', text: 'I am played (additional cost paid): take control of an enemy gear.', condition: c => !!c.ev.extra || c.paid,
      targets: [{ key: 'gear', prompt: 'Akshan: choose an enemy gear.', min: 1, max: 1, cand: c => ids(c.E.gearOnBoard(c.state).filter(g => RB.foe(g.controller, c.controller))) }],
      resolve(c) { const g = c.tc('gear')[0], me = c.card; if (!g || !me || me.zone === 'hand') return;
        if (!c.E.controlUntilLeave(c.state, g, me, c.controller)) return;
        c.log('takes control of ' + c.E.cardName(g) + ' (until ' + c.E.cardName(me) + ' leaves the board).');
        if (c.E.isEquipment(g) && c.E.attach(c.state, g, me, c.controller)) c.log('puts ' + c.E.cardName(g) + ' an ' + c.E.cardName(me) + ' an.'); } }] });

  // Yone, Blademaster: Weaponmaster. Wenn ich ein offenes Battlefield erobere (ohne Kampf): Schaden in Hoehe meiner Macht an eine gegnerische Einheit in einer Basis.
  define('sfd-116', { textDe: 'Weaponmaster. Wenn ich ein offenes Battlefield erobere: Verursache Schaden in Höhe meiner Macht an eine gegnerische Einheit in einer Basis.',
    triggers: [{ on: 'conquer', who: 'self', text: 'I conquer an open battlefield: deal damage equal to my Might to an enemy unit in a base.', condition: c => !!c.ev.open && !!c.card,
      targets: [{ key: 'unit', prompt: 'Yone: choose an enemy unit in a base.', min: 1, max: 1, cand: c => ids(c.E.unitsAtZone(c.state, 'base').filter(u => RB.foe(u.controller, c.controller))) }],
      resolve(c) { const u = c.tc('unit')[0]; if (!u || !c.card) return; const n = c.E.getMight(c.state, c.card); if (n > 0) c.damage(u, n); } }] });
})(typeof globalThis !== 'undefined' ? globalThis : this);
