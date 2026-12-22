(function (root) { const RB = root.RB = root.RB || {};
  // Karten der Domaene Mind (Spiritforged). Jede Karte mit RB.Cards.define('sfd-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md.
  // Offene Karten: node tools/todo-cards.js SFD Mind   (Engine-Luecken: test/requests/sfd.mind.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks
  const isMech = c => RB.Engine._.E.cardTags(null, c).indexOf('Mech') >= 0;
  const myMechs = (E, state, p) => E.unitsOnBoard(state).filter(u => u.controller === p && isMech(u));
  const myGear = c => c.E.gearOnBoard(c.state).filter(g => g.controller === c.controller);
  const atBattlefield = c => c.card && c.card.zone !== 'base';

  // Aspiring Engineer: Wenn du mich spielst, nimm ein Gear aus deinem Trash auf die Hand.
  define('sfd-061', { textDe: 'Wenn du mich spielst, nimm ein Gear aus deinem Trash auf die Hand.',
    triggers: [{ on: 'play', text: 'I am played: return a gear from your trash to hand.',
      steps: [c => c.askCards({ key: 'g', prompt: 'Aspiring Engineer: choose a gear from your trash (to hand).', min: 1, max: 1, candidates: ids(c.me.trash.filter(x => defs[x.defId].type === 'gear')) }),
        c => { const g = c.E.getCard(c.state, (c.mem.g || [])[0]); if (g && g.zone === 'trash') { c.E.moveCardTo(c.state, g, 'hand'); c.log('takes ' + c.E.cardName(g) + ' from the trash to hand.'); } }] }] });

  // Bubble Bot: Wenn du mich spielst, mache einen anderen eigenen Mech bereit.
  define('sfd-062', { textDe: 'Wenn du mich spielst, mache einen anderen eigenen Mech bereit.',
    triggers: [{ on: 'play', text: 'I am played: ready another friendly Mech.',
      targets: [{ key: 'mech', prompt: 'Bubble Bot: choose another friendly Mech (Ready it).', min: 1, max: 1, cand: c => ids(friendly(c).filter(u => isMech(u) && u.id !== c.cardId)) }],
      resolve(c) { const u = c.tc('mech')[0]; if (u) { c.E.readyCard(c.state, u, c.controller); c.log('readies ' + c.E.cardName(u) + ' ready.'); } } }] });

  // Chemtech Cask: Wenn du in einem gegnerischen Zug einen Zauber spielst, darfst du mich erschoepfen, um ein Gold (erschoepft) zu spielen.
  define('sfd-063', { textDe: 'Wenn du in einem gegnerischen Zug einen Zauber spielst, darfst du mich erschöpfen, um ein Gold-Token (erschöpft) zu spielen.',
    triggers: [{ on: 'played', who: 'you', text: 'Spell in the opponent\'s turn: exhaust Cask for a Gold?',
      condition: c => c.ev.ctype === 'spell' && c.ev.turnPlayer !== c.controller && !!c.card && !c.card.exhausted,
      steps: [c => c.askMay({ key: 'g', prompt: 'Chemtech Cask: exhaust to play a Gold token (exhausted)?' }),
        c => { if (c.yes('g') && c.card && !c.card.exhausted) { c.card.exhausted = true; c.E.playGold(c.state, c.controller, 1); c.log('exhausts Chemtech Cask and plays a Gold (exhausted).'); } }] }] });

  // Cloth Armor / Experimental Hexplate / World Atlas: reine Equipment-Datenkarten
  define('sfd-064', { textDe: 'Quick-Draw. Equip [C]. +0 Macht und Shield 2 für die Einheit.', gives: ['Shield 2'] });
  define('sfd-073', { textDe: 'Equip [C]. +1 Macht für die Einheit.' });
  define('sfd-086', { ...RB.EquipFx['sfd-086'], textDe: 'Equip [C]. +2 Macht für die Einheit.' });

  // Forecaster: Deine Mechs haben Vision.
  define('sfd-065', { textDe: 'Deine Mechs haben Vision (beim Spielen: oberste Karte ansehen, darf recycelt werden).',
    grants: (state, src, t) => (t.controller === src.controller && EE().isUnit(t) && isMech(t) ? ['Vision'] : []) });

  // Frigid Touch: Reaction, Repeat [2]. Eine Einheit erhaelt -2 Macht in diesem Zug.
  define('sfd-066', { textDe: 'Reaction. Repeat [2]. Eine Einheit erhält in diesem Zug -2 Macht.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: -2, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' -2 Might (this turn).'); } } });

  // Frostcoat Cub: Zusatzkosten [C]; wenn bezahlt, gib einer Einheit -2 Macht in diesem Zug.
  define('sfd-067', { textDe: 'Du darfst [C] als Zusatzkosten bezahlen. Wenn du mich spielst und die Zusatzkosten bezahlt hast, erhält eine Einheit -2 Macht in diesem Zug.',
    extraCost: { energy: 0, power: 1, any: 0 },
    triggers: [{ on: 'play', text: 'I am played (additional cost paid): a unit gets -2 Might.', condition: c => !!c.ev.extra,
      targets: [unitAny(1)],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: -2, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' -2 Might (this turn).'); } } }] });

  // Gearhead: Accelerate (Rohtext). Jedes an mich angelegte Equipment gibt den doppelten Might-Bonus.
  define('sfd-068', { textDe: 'Accelerate. Jedes an mich angelegte Equipment gibt doppelt so viel Macht-Bonus.', equipBonusMult: () => 2 });

  // Plundering Poro: Wenn ich erobere, spiele ein Gold-Token (erschoepft).
  define('sfd-069', { textDe: 'Wenn ich erobere, spiele ein Gold-Token (erschöpft).',
    triggers: [{ on: 'conquer', who: 'self', text: 'I conquer: Gold token (exhausted).', resolve(c) { c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold (exhausted).'); } }] });

  // Wages of Pain: Hidden, Action. 3 Schaden an eine Einheit auf einem Battlefield. Spiele ein Gold-Token (erschoepft).
  define('sfd-070', { textDe: 'Hidden. Action. 3 Schaden an eine Einheit auf einem Battlefield. Spiele ein Gold-Token (erschöpft).', targets: [unitAtBf],
    resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 3); c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold (exhausted).'); } });

  // Breakneck Mech: Deine Mechs haben Deflect und Ganking. Ich komme bereit, wenn du einen anderen Mech kontrollierst.
  define('sfd-071', { textDe: 'Deine Mechs haben Deflect und Ganking. Ich komme bereit ins Spiel, wenn du einen anderen Mech kontrollierst.',
    grants: (state, src, t) => (t.controller === src.controller && EE().isUnit(t) && isMech(t) ? ['Deflect', 'Ganking'] : []),
    entersReady: (state, p, card) => myMechs(EE(), state, p).some(u => u.id !== card.id) });

  // Dropboarder: Wenn du mich spielst und zwei oder mehr Gear kontrollierst, mache mich bereit.
  define('sfd-072', { textDe: 'Wenn du mich spielst und zwei oder mehr Gear kontrollierst, mache mich bereit.',
    triggers: [{ on: 'play', text: 'I am played: Ready me if you control 2+ gear.', condition: c => myGear(c).length >= 2,
      resolve(c) { if (c.card) { c.E.readyCard(c.state, c.card, c.controller); c.log('readies Dropboarder.'); } } }] });

  // Pickpocket: Wenn du mich spielst, darfst du ein Gear mit Energiekosten <= 1 toeten. Wenn du es tust, spiele ein Gold-Token (erschoepft).
  define('sfd-074', { textDe: 'Wenn du mich spielst, darfst du ein Gear mit Energiekosten höchstens 1 töten. Wenn du es tust, spiele ein Gold-Token (erschöpft).',
    triggers: [{ on: 'play', text: 'I am played: you may kill a gear (Energy <= 1).',
      targets: [{ key: 'gear', prompt: 'Pickpocket: choose a gear with Energy cost 1 or less (kill) - or none.', min: 0, max: 1, cand: c => ids(c.E.gearOnBoard(c.state).filter(g => (defs[g.defId].energy || 0) <= 1)) }],
      resolve(c) { const g = c.tc('gear')[0]; if (!g) return; c.E.kill(c.state, g); const after = c.E.getCard(c.state, g.id);
        if (!after || after.zone !== 'base') { c.log('kills ' + c.E.cardName(g) + ' and plays a Gold (exhausted).'); c.E.playGold(c.state, c.controller, 1); } } }] });

  // Prize of Progress: Wenn du eine aktivierte Faehigkeit eines Gears benutzt, erhalte ich +1 Macht in diesem Zug.
  define('sfd-075', { textDe: 'Wenn du eine aktivierte Fähigkeit eines Gears benutzt, erhalte ich in diesem Zug +1 Macht.',
    triggers: [{ on: 'activated', who: 'you', text: 'Gear ability used: +1 Might this turn.', condition: c => c.ev.ctype === 'gear',
      resolve(c) { if (c.card) { c.E.addMod(c.card, { might: 1, until: 'endOfTurn' }); c.log('Prize of Progress gets +1 Might this turn.'); } } }] });

  // Production Surge: Kostet [2] weniger, wenn du einen Mech kontrollierst. Spiele einen 3-Macht-Mech-Token in deine Basis. Ziehe 1.
  define('sfd-076', { textDe: 'Kostet 2 weniger, wenn du einen Mech kontrollierst. Spiele einen Mech-Token (3 Macht) in deine Basis. Ziehe 1 Karte.',
    costMod: c => (myMechs(c.E, c.state, c.controller).length ? { energy: -2 } : null),
    resolve(c) { c.E.createToken(c.state, c.controller, 'mech', 'base', { played: true }); c.log('plays a Mech token to base.'); c.draw(1); } });

  // Temporal Portal: [A], [T]: Der naechste Zauber, den du in diesem Zug spielst, erhaelt Repeat in Hoehe seiner Kosten.
  define('sfd-078', { textDe: '[A], Erschöpfen: Der nächste Zauber, den du in diesem Zug spielst, erhält Repeat in Höhe seiner Kosten.',
    activated: [{ text: '[A], Exhaust: the next spell gets Repeat.', cost: { exhaust: true, any: 1 },
      resolve(c) { c.E.addPlMod(c.state, c.controller, { type: 'grantRepeat', next: true }); c.log('gives the next spell Repeat (equal to its cost).'); } }] });

  // Bellows Breath: Action, Repeat [1][C]. 1 Schaden an bis zu drei Einheiten am selben Ort.
  const loc = (c, key) => { const u = c.E.getCard(c.state, (c.choices[key] || [])[0]); return u ? u.zone : null; };
  const sameLoc = (c, exclude) => { const z = loc(c, 'u1'); if (!z) return []; const u1 = c.E.getCard(c.state, (c.choices.u1 || [])[0]); return ids(c.E.unitsAtZone(c.state, z).filter(u => z !== 'base' || (u1 && u.controller === u1.controller))).filter(id => exclude.every(k => (c.choices[k] || [])[0] !== id)); };
  define('sfd-080', { textDe: 'Action. Repeat [1][C]. 1 Schaden an bis zu drei Einheiten am selben Ort.',
    targets: [{ key: 'u1', prompt: 'Bellows Breath: choose up to three units at the same location (1st unit).', min: 0, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state)) },
      { key: 'u2', prompt: 'Bellows Breath: 2nd unit at the same location (optional).', min: 0, max: 1, cand: c => sameLoc(c, ['u1']) },
      { key: 'u3', prompt: 'Bellows Breath: 3rd unit at the same location (optional).', min: 0, max: 1, cand: c => sameLoc(c, ['u1', 'u2']) }],
    resolve(c) { for (const k of ['u1', 'u2', 'u3']) { const u = c.tc(k)[0]; if (u) c.damage(u, 1); } } });

  // Card Sharp: Wenn du mich spielst, duerft ihr beide ein Gold spielen. Fuer jeden Gegner, der es tat, spielst du ein weiteres Gold.
  define('sfd-081', { textDe: 'Wenn du mich spielst, dürfen du und jeder Gegner ein Gold-Token (erschöpft) spielen. Für jeden Gegner, der es tat, spielst du ein weiteres Gold-Token (erschöpft).',
    triggers: [{ on: 'play', text: 'I am played: Gold token for you and the opponent.',
      steps: [c => c.askMay({ key: 'me', prompt: 'Card Sharp: play a Gold token (exhausted)?' }),
        ...[1, 3].map(k => c => { if (k < c.state.players.length) c.askMay({ key: k === 1 ? 'op' : 'op' + k, player: (c.controller + k) % c.state.players.length, prompt: 'Card Sharp: play a Gold token (exhausted)?' }); }),
        c => { if (c.yes('me')) { c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold (exhausted).'); }
          for (const k of [1, 3]) if (k < c.state.players.length && c.mem[k === 1 ? 'op' : 'op' + k] === 0) { c.E.playGold(c.state, (c.controller + k) % c.state.players.length, 1); c.log('The opponent plays a Gold (exhausted); you play another Gold (exhausted).'); c.E.playGold(c.state, c.controller, 1); } }] }] });

  // Ezreal, Dashing: Wenn ich angreife oder verteidige, verursache Schaden in Hoehe meiner Macht an einer gegnerischen Einheit hier. Ich verursache keinen Kampfschaden. [C]: [Action] Bewege mich in deine Basis.
  const ezShot = on => ({ on, who: 'self', text: 'I ' + (on === 'attack' ? 'attack' : 'defend') + ': Damage equal to my Might to an enemy unit here.',
    targets: [{ key: 'foe', prompt: 'Ezreal, Dashing: choose an enemy unit here (damage = Might).', min: 1, max: 1, cand: c => ids(c.E.unitsAtZone(c.state, c.ev.bf).filter(u => RB.foe(u.controller, c.controller))) }],
    resolve(c) { const t = c.tc('foe')[0]; if (t && c.card) { const n = c.E.getMight(c.state, c.card); if (n > 0) c.damage(t, n); } } });
  define('sfd-082', { textDe: 'Wenn ich angreife oder verteidige, verursache Schaden in Höhe meiner Macht an einer gegnerischen Einheit hier. Ich verursache keinen Kampfschaden. [C]: Bewege mich in deine Basis.',
    noCombatDamage: true, triggers: [ezShot('attack'), ezShot('defend')],
    activated: [{ text: '[C]: move me to your base.', cost: { power: 1, domains: ['Mind'] }, condition: c => !!c.card && c.card.zone !== 'base',
      resolve(c) { if (c.card && c.card.zone !== 'base') { c.E.moveUnit(c.state, c.card, 'base'); c.log('moves Ezreal to base.'); } } }] });

  // Hextech Anomaly: [T]: [Reaction] Zahle beliebig viele [A], um ebenso viel Energie hinzuzufuegen.
  define('sfd-083', { textDe: 'Erschöpfen, Reaction: Zahle beliebig viel [A], um ebenso viel Energie hinzuzufügen.',
    activated: [{ text: 'Exhaust: pay [A] to add Energy.', timing: 'reaction', cost: { exhaust: true }, mana: { noAuto: true },
      steps: [c => { let max = 0; while (max < 12 && c.canPay({ any: max + 1 })) max++;
          c.askOption({ key: 'n', prompt: 'Hextech Anomaly: how much [A] do you pay (gives that much Energy)?', options: Array.from({ length: max + 1 }, (_, i) => String(i)) }); },
        c => { const n = c.mem.n || 0; if (n > 0 && c.pay({ any: n })) { c.E.addMana(c.state, c.controller, { energy: n }); c.log('pays ' + n + ' [A] and adds ' + n + ' Energy.'); } }] }] });

  // Ornn, Forge God: Deflect 2, Weaponmaster (Rohtext). Ich habe +1 Macht fuer jedes eigene Gear.
  define('sfd-085', { textDe: 'Deflect 2. Weaponmaster. Ich habe +1 Macht für jedes eigene Gear.',
    mightMod: (state, src, t) => (t === src ? EE().gearOnBoard(state).filter(g => g.controller === src.controller).length : 0) });

  // Premonition: Reaction. Ziehe 3.
  define('sfd-087', { textDe: 'Reaction. Ziehe 3 Karten.', resolve(c) { c.draw(3); } });

  // Renata Glasc, Mastermind: [1][C]: Ziehe 1. [4][C][C][C][C], [T]: Punkte 1. Nur auf einem Battlefield nutzbar.
  define('sfd-088', { textDe: '[1][C]: Ziehe 1 Karte. [4][C][C][C][C], Erschöpfen: Punkte 1 Punkt. Nur nutzbar, solange ich auf einem Battlefield bin.',
    activated: [
      { text: '[1][C]: Draw 1 card.', cost: { energy: 1, power: 1, domains: ['Mind'] }, condition: atBattlefield, resolve(c) { c.draw(1); } },
      { text: '[4][C][C][C][C], Exhaust: score 1 point.', cost: { exhaust: true, energy: 4, power: 4, domains: ['Mind'] }, condition: atBattlefield,
        resolve(c) { c.E.addPoints(c.state, c.controller, 1, 'Renata Glasc'); } }] });

  // Rumble, Scrapper: Deine Mechs haben +1 Macht (auch ich). Wenn ich halte, spiele einen 3-Macht-Mech-Token in deine Basis.
  define('sfd-089', { textDe: 'Deine Mechs haben +1 Macht (auch ich). Wenn ich halte, spiele einen Mech-Token (3 Macht) in deine Basis.',
    mightMod: (state, src, t) => (t.controller === src.controller && EE().isUnit(t) && isMech(t) ? 1 : 0),
    triggers: [{ on: 'hold', who: 'self', text: 'I hold: Mech token to base.', resolve(c) { c.E.createToken(c.state, c.controller, 'mech', 'base', { played: true }); c.log('plays a Mech token to base.'); } }] });

  // Rocket Barrage: Repeat [4][C]. "Choose one": 4 Schaden an eine Einheit in einer Basis ODER toete ein Gear. Beim Wiederholen wird Modus und Ziel neu gewaehlt.
  define('sfd-077', { textDe: 'Repeat [4][C] (mit neuer Wahl). Wähle eins: 4 Schaden an eine Einheit in einer Basis; oder töte ein Gear.',
    modes: [
      { text: '4 damage to a unit in a base', targets: [{ key: 'u', prompt: 'Rocket Barrage: choose a unit in a base (4 damage).', min: 1, max: 1, cand: c => ids(c.E.unitsAtZone(c.state, 'base')) }],
        resolve(c) { const t = c.tc('u')[0]; if (t && t.zone === 'base') { c.damage(t, 4); c.log('deals 4 damage to ' + c.E.cardName(t) + '.'); } } },
      { text: 'Kill a gear', targets: [{ key: 'g', prompt: 'Rocket Barrage: choose a gear (kill).', min: 1, max: 1, cand: c => ids(c.E.gearOnBoard(c.state)) }],
        resolve(c) { const t = c.tc('g')[0]; if (t) { c.E.kill(c.state, t); c.log('kills ' + c.E.cardName(t) + '.'); } } }] });

  // Bard, Mercurial: Zusatzkosten (optional): erschoepfe deine Legende. Wenn bezahlt: bewege beliebig viele eigene Einheiten zu einem offenen Battlefield.
  define('sfd-079', { textDe: 'Du darfst deine Legende als Zusatzkosten erschöpfen. Wenn du mich spielst und bezahlt hast: Bewege beliebig viele eigene Einheiten zu einem offenen Battlefield.',
    targets: [{ key: 'leg', prompt: 'Bard: exhaust your Legend as an additional cost?', cost: true, costAction: 'exhaust', min: 0, max: 1, cand: c => (c.me.legend && !c.me.legend.exhausted ? [c.me.legend.id] : []) }],
    triggers: [{ on: 'play', text: 'I am played (Legend exhausted): move any number of units to an open battlefield.',
      condition: c => c.paidCost('leg').length > 0,
      targets: [H.pickBf({ prompt: 'Bard: to which open battlefield?', verb: 'Move units to', cands: c => c.state.battlefields.filter(b => b.controller === null && !b.units.length).map(b => b.id) })],
      steps: [
        c => { const to = H.chosenBf(c, '_bf'); if (!to) return; c.mem.to = to;
          c.askCards({ key: 'u', prompt: 'Bard: choose any number of friendly units (' + c.E.bfName(c.state, to) + ').', candidates: ids(H.mine(c)), min: 0, max: 99 }); },
        c => { const to = c.mem.to; if (!to) return; 
          for (const id of c.mem.u || []) { const u = c.E.getCard(c.state, id); if (!u || u.zone === to) continue;   // Showdown fuer alle bewegten Einheiten: zentrale Regel (Engine)
            if (c.E.moveUnit(c.state, u, to, { effect: true })) { c.log('moves ' + c.E.cardName(u) + ' to ' + c.E.bfName(c.state, to) + '.'); } } }] }] });

  // Jayce, Man of Progress: Wenn du mich spielst, darfst du ein eigenes Gear toeten. Wenn ja: in diesem Zug darfst du ein Gear (Energiekosten <= 7) aus der Hand spielen, ohne die Energiekosten.
  define('sfd-084', { textDe: 'Wenn du mich spielst, darfst du ein eigenes Gear töten. Wenn du das tust: Spiele in diesem Zug ein Gear mit Energiekosten höchstens 7 aus der Hand, ohne die Energiekosten.',
    triggers: [{ on: 'play', text: 'I am played: kill a friendly gear?',
      steps: [
        c => c.askCards({ key: 'g', prompt: 'Jayce: kill a friendly gear (optional)?', candidates: ids(c.E.gearOnBoard(c.state).filter(g => RB.ally(g.controller, c.controller))), min: 0, max: 1 }),
        c => { const g = c.E.getCard(c.state, (c.mem.g || [])[0]); if (!g || !c.E.isGear(g)) return;
          c.E.kill(c.state, g); c.E.addPlMod(c.state, c.controller, { type: 'playDiscount', ctype: 'gear', maxEnergy: 7, ignoreEnergy: true, zone: 'hand' });
          c.log('kills ' + c.E.cardName(g) + ': this turn, a Gear (Energy <= 7) from hand without Energy cost.'); }] }] });
})(typeof globalThis !== 'undefined' ? globalThis : this);
