(function (root) { const RB = root.RB = root.RB || {};
  // Unleashed (UNL), Gruppe mind. Jede Karte mit RB.Cards.define('unl-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md und docs/AGENT_BRIEF_CARDS.md.
  // Offene Karten: node tools/todo-cards.js UNL <Gruppe>   (Engine-Wuensche: test/requests/unl.mind.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks

  const onBoard = c => !!c && (c.zone === 'base' || /^bf/.test(c.zone));
  const mySprite = (c, to, ready) => c.E.createToken(c.state, c.controller, 'sprite', to, { played: true, ready: !!ready });
  const mightLog = (c, u, n) => c.log('gives ' + c.E.cardName(u) + ' ' + (n > 0 ? '+' : '') + n + ' Might (this turn).');

  // Downstage Dramatics: Reaction, Repeat [2]. Ziehe 1.
  define('unl-061', { textDe: 'Reaction. Repeat [2]. Ziehe 1 Karte.', resolve(c) { c.draw(1); } });

  // Fate Weaver: Wenn du mich spielst, sieh dir die obersten 4 Karten an. Du darfst einen Zauber mit Energiekosten 4+ zeigen und auf die Hand nehmen. Recycle den Rest.
  define('unl-064', { textDe: 'Wenn du mich spielst, sieh dir die obersten 4 Karten deines Main Decks an. Du darfst einen Zauber mit Energiekosten 4 oder mehr zeigen und ziehen. Recycle den Rest.',
    triggers: [{ on: 'play', text: 'I am played: look at the top 4 cards, take a spell (4+), recycle the rest.',
      steps: [c => { const top = c.E.peekTop(c.state, c.controller, 4); c.mem.all = top.map(x => x.id); if (!top.length) return;
          const cands = top.filter(x => defs[x.defId].type === 'spell' && (defs[x.defId].energy || 0) >= 4).map(x => x.id);
          c.askCards({ key: 'pick', prompt: 'Fate Weaver: you may reveal a spell with Energy cost 4+ and take it to your hand (the rest is recycled).', candidates: cands, min: 0, max: 1, cards: top.map(x => ({ id: x.id, defId: x.defId })) }); },
        c => { const all = c.mem.all || [], pick = (c.mem.pick || [])[0];
          for (const id of all) { const k = c.E.getCard(c.state, id); if (!k || k.zone !== 'deck') continue;
            if (id === pick) { c.E.moveToHand(c.state, k); c.E.announceReveal(c.state, c.controller, [k], 'deck'); } else c.E.recycleCard(c.state, k); }
          if (all.length) c.log('recycles the rest of the top cards.'); }] }] });

  // Icevale Archer: Wenn ich angreife, darfst du [1] bezahlen, um einer Einheit hier -1 Macht in diesem Zug zu geben.
  define('unl-065', { textDe: 'Wenn ich angreife, darfst du [1] bezahlen: Eine Einheit hier erhält in diesem Zug -1 Macht.',
    triggers: [{ on: 'attack', who: 'self', text: 'I attack: pay [1], a unit here gets -1 Might?', condition: c => !!c.card && c.canPay({ energy: 1 }),
      steps: [c => c.askMay({ key: 'y', prompt: 'Icevale Archer: pay [1] to give a unit here -1 Might?' }),
        c => { if (!c.yes('y') || !c.card || !c.pay({ energy: 1 })) return; c.mem.bf = c.ev.bf;
          c.askCards({ key: 'u', prompt: 'Icevale Archer: choose a unit here (-1 Might).', candidates: ids(c.E.unitsAtZone(c.state, c.ev.bf)), min: 1, max: 1 }); },
        c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u && onBoard(u)) { c.E.addMod(u, { might: -1, until: 'endOfTurn' }); mightLog(c, u, -1); } }] }] });

  // Moonlight Affliction: Reaction. Eine Einheit erhaelt -10 Macht in diesem Zug.
  define('unl-066', { textDe: 'Reaction. Eine Einheit erhält in diesem Zug -10 Macht.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { might: -10, until: 'endOfTurn' }); mightLog(c, u, -10); } } });

  // Ruined Rex: Deathknell: 4 Schaden an eine gegnerische Einheit.
  define('unl-067', { textDe: 'Deathknell: 4 Schaden an eine gegnerische Einheit.',
    triggers: [{ on: 'death', deathknell: true, text: 'I die: 4 damage to an enemy unit.',
      targets: [{ key: 'unit', prompt: 'Ruined Rex: choose an enemy unit (4 damage).', min: 1, max: 1, cand: c => ids(enemy(c)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 4); } }] });

  // Spectral Centaur: Wenn eine andere eigene Einheit stirbt, erhalte ich +2 Macht in diesem Zug.
  define('unl-068', { textDe: 'Wenn eine andere eigene Einheit stirbt, erhalte ich in diesem Zug +2 Macht.',
    triggers: [{ on: 'death', who: 'you', text: 'Friendly unit dies: I get +2 Might.', condition: c => c.ev.ctype === 'unit' && c.ev.cardId !== c.src.id && onBoard(c.card),
      resolve(c) { if (onBoard(c.card)) { c.E.addMod(c.card, { might: 2, until: 'endOfTurn' }); mightLog(c, c.card, 2); } } }] });

  // Sprite Burst: Spiele zwei bereite Sprite-Token (3 Macht, Temporary).
  define('unl-069', { textDe: 'Spiele zwei bereite Sprite-Token (3 Macht, Temporary).',
    resolve(c) { for (let i = 0; i < 2; i++) mySprite(c, 'base', true); c.log('plays two ready Sprite tokens.'); } });

  // Turn to Dust: Gib einem Gear Temporary.
  define('unl-070', { textDe: 'Gib einem Gear Temporary.',
    targets: [{ key: 'gear', prompt: 'Turn to Dust: choose a gear (it gets Temporary).', min: 1, max: 1, cand: c => ids(c.E.gearOnBoard(c.state)) }],
    resolve(c) { const g = c.tc('gear')[0]; if (g) { c.E.addMod(g, { keywords: ['Temporary'], until: 'permanent' }); c.log('gives ' + c.E.cardName(g) + ' Temporary.'); } } });

  // Chakram Dancer: Ambush. Wenn du mich spielst, erhalten deine anderen Einheiten hier in diesem Zug Shield.
  define('unl-071', { textDe: 'Ambush. Wenn du mich spielst, erhalten deine anderen Einheiten hier in diesem Zug Shield.',
    triggers: [{ on: 'play', text: 'I am played: other friendly units here get Shield.',
      resolve(c) { let n = 0; for (const u of c.E.unitsAtZone(c.state, c.ev.to)) if (u.controller === c.controller && u.id !== c.cardId) { c.E.addMod(u, { keywords: ['Shield 1'], until: 'endOfTurn' }); n++; }
        if (n) c.log('gives ' + n + ' unit(s) Shield (this turn).'); } }] });

  // Crescent Strike: Action. Waehle ein Battlefield und eine gegnerische Einheit dort. 4 Schaden an sie und 1 Schaden an jede andere gegnerische Einheit dort.
  define('unl-072', { textDe: 'Action. Wähle ein Battlefield und eine gegnerische Einheit dort: 4 Schaden an sie, 1 Schaden an jede andere gegnerische Einheit dort.',
    targets: [{ key: 'unit', prompt: 'Crescent Strike: choose an enemy unit at a battlefield (4 damage; the others there 1).', min: 1, max: 1, cand: c => ids(atBf(enemy(c))) }],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; const others = c.E.unitsAtZone(c.state, u.zone).filter(x => x.controller === u.controller && x !== u);
      c.damage(u, 4); for (const x of others) c.damage(x, 1); } });

  // Gustwalker: Hunt 2. Level 3: +1 Macht und Ganking.
  define('unl-075', { textDe: 'Hunt 2. Level 3: +1 Macht und Ganking.',
    mightMod: (state, src, t) => (t === src && H.hasLevel(state, src, 3) ? 1 : 0),
    grants: (state, src, t) => (t === src && H.hasLevel(state, src, 3) ? ['Ganking'] : []) });

  // Petal Pixie: +1 Macht fuer jede eigene Einheit mit Temporary an meinem Battlefield.
  define('unl-076', { textDe: 'Ich habe +1 Macht für jede deiner Einheiten mit Temporary an meinem Battlefield.',
    mightMod: (state, src, t) => { if (t !== src || !/^bf/.test(src.zone)) return 0; const E = EE();
      return E.unitsAtZone(state, src.zone).filter(u => u.controller === src.controller && E.hasKeyword(state, u, 'Temporary')).length; } });

  // Soul Shepherd: Deine Token-Einheiten haben +1 Macht.
  define('unl-077', { textDe: 'Deine Token-Einheiten haben +1 Macht.',
    mightMod: (state, src, t) => (t.token && t.controller === src.controller && EE().isUnit(t) && onBoard(src) ? 1 : 0) });

  // Sprite Fountain: Temporary. Wenn du dies spielst, spiele einen bereiten Sprite-Token in deine Basis. Deathknell: wiederhole diesen Spieleffekt.
  const fountain = c => { if (mySprite(c, 'base', true)) c.log('plays a ready Sprite token to base.'); };
  define('unl-078', { textDe: 'Temporary. Wenn du dies spielst, spiele einen bereiten Sprite-Token (3 Macht, Temporary) in deine Basis. Deathknell: Wiederhole diesen Spieleffekt.',
    triggers: [{ on: 'play', text: 'I am played: ready Sprite token to base.', resolve: fountain },
      { on: 'death', deathknell: true, text: 'I die: ready Sprite token to base.', resolve: fountain }] });

  // Hwei, Brooding Painter: Wenn ich mich bewege, ziehe 1, dann wirf 1 ab. Je nach Typ: Zauber - ziehe 1; Gear - mache bis zu 2 Runen bereit; Einheit - ich erhalte +3 Macht in diesem Zug.
  define('unl-080', { textDe: 'Wenn ich mich bewege, ziehe 1, dann wirf 1 ab. Zauber: ziehe 1. Gear: mache bis zu 2 Runen bereit. Einheit: ich erhalte +3 Macht in diesem Zug.',
    triggers: [{ on: 'move', who: 'self', text: 'I move: Draw 1, discard 1, effect depends on card type.',
      steps: [c => { c.draw(1); c.askCards({ key: 'd', prompt: 'Hwei: discard 1 card.', candidates: ids(c.me.hand), min: 1, max: 1 }); },
        c => { const k = c.E.getCard(c.state, (c.mem.d || [])[0]); if (!k || k.zone !== 'hand') return; const t = defs[k.defId].type; c.mem.t = t; c.E.discard(c.state, c.controller, k.id); c.log('discards ' + c.E.cardName(k) + ' ab.');
          if (t === 'spell') c.draw(1);
          else if (t === 'unit' && onBoard(c.card)) { c.E.addMod(c.card, { might: 3, until: 'endOfTurn' }); mightLog(c, c.card, 3); }
          else if (t === 'gear') c.askCards({ key: 'r', prompt: 'Hwei: ready up to 2 Runes.', candidates: c.me.runes.filter(r => r.exhausted).map(r => r.id), min: 0, max: 2 }); },
        c => { if (c.mem.t !== 'gear') return; let n = 0; for (const id of c.mem.r || []) { const r = c.me.runes.find(x => x.id === id); if (r && r.exhausted) { r.exhausted = false; n++; } } if (n) c.log('readies ' + n + ' rune(s) ready.'); }] }] });

  // Keeper of Masks: Hidden, Temporary. Wenn du mich spielst, spiele zwei Reflection-Token hier. Sie werden zu Kopien von mir.
  define('unl-081', { textDe: 'Hidden. Temporary. Wenn du mich spielst, spiele zwei Reflection-Token hier. Sie werden zu Kopien von mir.',
    triggers: [{ on: 'play', text: 'I am played: two Reflection tokens here (copies of me).', condition: c => !!c.card,
      resolve(c) { if (!c.card) return; for (let i = 0; i < 2; i++) { const t = c.E.createToken(c.state, c.controller, 'reflection', c.ev.to, { played: true }); if (t) c.E.becomeCopy(c.state, t, c.card); } c.log('plays two Reflection tokens (copies of Keeper of Masks).'); } }] });

  // Lillia, Fae Fawn: Accelerate. Wenn ich mich von einem Ort wegbewege, spiele einen Sprite-Token (3 Macht, Temporary) dort.
  define('unl-082', { textDe: 'Accelerate. Wenn ich mich von einem Ort wegbewege, spiele dort einen Sprite-Token (3 Macht, Temporary).',
    triggers: [{ on: 'move', who: 'self', text: 'I move away: Sprite token at the old location.',
      resolve(c) { if (mySprite(c, c.ev.from, false)) c.log('plays a Sprite token (' + (c.ev.from === 'base' ? 'Base' : c.E.bfName(c.state, c.ev.from)) + ').'); } }] });

  // Smoke and Mirrors: Hidden, Action. Waehle eine eigene Einheit und eine andere eigene Einheit an einem anderen Ort. Hat mindestens eine Temporary, tauschen sie die Orte. Ziehe 1.
  const mine = c => c.E.unitsOnBoard(c.state).filter(u => u.controller === c.controller);
  define('unl-083', { textDe: 'Hidden. Action. Wähle eine eigene Einheit und eine andere eigene Einheit an einem anderen Ort. Hat mindestens eine Temporary, bewege jede zum Ort der anderen. Ziehe 1.',
    targets: [{ key: 'a', prompt: 'Smoke and Mirrors: choose a friendly unit.', min: 1, max: 1, cand: c => ids(mine(c)) },
      { key: 'b', anyLoc: true, prompt: 'Smoke and Mirrors: choose another friendly unit at another location.', min: 1, max: 1, cand: c => { const a = c.E.getCard(c.state, (c.choices.a || [])[0]); return ids(mine(c).filter(u => !a || (u !== a && u.zone !== a.zone))); } }],
    resolve(c) { const a = c.tc('a')[0], b = c.tc('b')[0];
      if (a && b && a !== b && a.zone !== b.zone && onBoard(a) && onBoard(b) && (c.E.hasKeyword(c.state, a, 'Temporary') || c.E.hasKeyword(c.state, b, 'Temporary'))) {
        const za = a.zone, zb = b.zone; c.E.moveUnit(c.state, a, zb, {}); c.E.moveUnit(c.state, b, za, {});
        c.log('swaps the places of ' + c.E.cardName(a) + ' and ' + c.E.cardName(b) + '.'); }
      c.draw(1); } });

  // Gutter Palace: Zu Beginn deiner Beginning-Phase gewinnst du, wenn du genau 4 Handkarten und genau 4 Einheiten auf Battlefields hast. Wirf 1 ab, Erschoepfen: Spiele einen Bird-Token.
  define('unl-088', { textDe: 'Zu Beginn deiner Beginning-Phase gewinnst du das Spiel, wenn du genau 4 Handkarten und genau 4 eigene Einheiten auf Battlefields hast. Wirf 1 ab, erschöpfe: Spiele einen Bird-Token (1 Macht, Deflect).',
    triggers: [{ on: 'beginning', who: 'you', text: 'Beginning Phase: exactly 4 cards in hand and 4 units at battlefields = win.',
      condition: c => onBoard(c.card) && c.me.hand.length === 4 && c.E.unitsAtBf(c.state).filter(u => u.controller === c.controller).length === 4,
      resolve(c) { if (c.me.hand.length === 4 && c.E.unitsAtBf(c.state).filter(u => u.controller === c.controller).length === 4) c.E.winGame(c.state, c.controller); } }],
    activated: [{ text: 'Discard 1, exhaust: play a Bird token.', cost: { exhaust: true },
      targets: [{ key: 'd', prompt: 'Gutter Palace: discard 1 card (cost).', cost: true, costAction: 'discard', min: 1, max: 1, cand: c => ids(c.me.hand) }],
      resolve(c) { if (c.E.createToken(c.state, c.controller, 'bird', 'base', { played: true })) c.log('plays a Bird token.'); } }] });

})(typeof globalThis !== 'undefined' ? globalThis : this);
