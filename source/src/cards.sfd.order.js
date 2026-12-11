(function (root) { const RB = root.RB = root.RB || {};
  // Karten der Domaene Order (Spiritforged). Jede Karte mit RB.Cards.define('sfd-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md.
  // Offene Karten: node tools/todo-cards.js SFD Order
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;
  const mightOf = (c, u) => c.E.getMight(c.state, u);
  const onBoard = (c, u) => !!u && c.E.unitsOnBoard(c.state).indexOf(u) >= 0;
  const allUnits = c => c.E.unitsOnBoard(c.state);

  // ---- Equipment / reine Datenkarten ----
  define('sfd-153', { ...RB.EquipFx['sfd-153'], textDe: 'Equip [C]. +0 Macht für die Einheit.' });                    // Eye of the Herald
  define('sfd-161', { textDe: 'Equip [C]. +3 Macht für die Einheit.' });                    // B.F. Sword
  define('sfd-172', { ...RB.EquipFx['sfd-172'], textDe: 'Equip [C]. +1 Macht für die Einheit.' });                    // Sacred Shears
  define('sfd-156', { textDe: 'Assault 2 (+2 Macht, solange ich angreife).' });             // Laurent Duelist

  // ---- Gold / Tokens ----
  define('sfd-152', { textDe: 'Wenn ich halte, spiele zwei Gold-Gear-Token erschöpft.',      // Eminent Benefactor
    triggers: [{ on: 'hold', text: 'I hold: two Gold tokens exhausted.', resolve(c) { c.E.playGold(c.state, c.controller, 2); c.log('plays two Gold (exhausted).'); } }] });
  define('sfd-155', { textDe: 'Deathknell: Spiele ein Gold-Gear-Token erschöpft.',            // Honest Broker
    triggers: [{ on: 'death', deathknell: true, text: 'Deathknell: a Gold token exhausted.', resolve(c) { c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold (exhausted).'); } }] });
  define('sfd-174', { textDe: 'Wenn du mich spielst, spiele vier Gold-Gear-Token erschöpft.',   // Trove Golem
    triggers: [{ on: 'play', text: 'I am played: four Gold tokens exhausted.', resolve(c) { c.E.playGold(c.state, c.controller, 4); c.log('plays four Gold (exhausted).'); } }] });
  define('sfd-157', { textDe: 'Wenn du mich spielst, spiele einen Sand-Soldier-Token hier.',  // Royal Guard
    triggers: [{ on: 'play', text: 'I am played: Sand Soldier token here.',
      resolve(c) { c.E.createToken(c.state, c.controller, 'sand_soldier', c.ev.to, { played: true }); c.log('plays a Sand Soldier token.'); } }] });
  define('sfd-171', { textDe: 'Deine Token kommen bereit ins Spiel.',                         // Renata Glasc, Industrialist
    enterReadyAura: (state, src, card) => !!card.token });
  define('sfd-179', { textDe: 'Accelerate. Wenn ich mich zu einem Battlefield bewege, spiele drei Recruit-Token (1 Macht) dort.',   // Corinna Veraza
    triggers: [{ on: 'move', text: 'I move to a battlefield: three Recruit tokens here.', condition: c => c.ev.to !== 'base',
      resolve(c) { for (let i = 0; i < 3; i++) c.E.createToken(c.state, c.controller, 'recruit', c.ev.to, { played: true }); c.log('plays three Recruit tokens.'); } }] });
  // Vanguard Armory: [T]: drei Recruit-Token, einzeln auf Basis oder eigene Battlefields verteilbar (Muster: Recruit the Vanguard).
  define('sfd-168', { textDe: 'Erschöpfen: Spiele drei Recruit-Token (1 Macht); sie dürfen an verschiedenen Orten gespielt werden.',
    activated: [{ text: 'Exhaust: three Recruit tokens.', cost: { exhaust: true }, steps: [c => {
      const m = c.mem; m.n = m.n || 0;
      if (m.loc !== undefined) { c.E.createToken(c.state, c.controller, 'recruit', m.locs[m.loc], { played: true }); m.loc = undefined; m.n++; }
      if (m.n >= 3) { c.log('plays three Recruit tokens.'); return; }
      m.locs = ['base'].concat(c.state.battlefields.filter(b => b.controller === c.controller).map(b => b.id));
      if (m.locs.length === 1) { c.E.createToken(c.state, c.controller, 'recruit', 'base', { played: true }); m.n++; return 'repeat'; }
      c.askOption({ key: 'loc', prompt: 'Recruit-Token ' + (m.n + 1) + '/3: Where to?', options: m.locs.map(l => l === 'base' ? 'Base' : 'Battlefield ' + c.E.bfName(c.state, l)) });
      return 'repeat';
    }] }] });

  // ---- Einheiten mit statischen Effekten ----
  define('sfd-159', { textDe: 'Solange du eine andere Einheit hier hast, habe ich +1 Macht.',    // Trusty Ramhound
    mightMod: (state, src, target) => (target.id === src.id && (src.zone === 'base' || src.zone === 'bf0' || src.zone === 'bf1')
      && EE().unitsAtZone(state, src.zone).some(u => u.controller === src.controller && u.id !== src.id)) ? 1 : 0 });
  define('sfd-176', { textDe: 'Tank. Ich komme bereit ins Spiel, wenn du zwei oder mehr andere Einheiten in deiner Basis hast.',   // Xin Zhao, Vigilant
    entersReady: (state, p, card) => EE().unitsAtZone(state, 'base').filter(u => u.controller === p && u.id !== card.id).length >= 2 });
  define('sfd-173', { textDe: 'Ich muss zuletzt Kampfschaden erhalten. Würde eine andere eigene Einheit hier sterben und hat weniger Macht als ich, wird sie stattdessen geheilt, erschöpft und zurückgerufen.',   // Soraka, Wanderer
    assignLast: true,
    replaceDeath: (state, src, card, phase) => {
      const E = EE();
      if (card.id === src.id || card.controller !== src.controller || card.zone !== src.zone || !E.isUnit(card)) return false;
      if (E.getMight(state, card) >= E.getMight(state, src)) return false;
      E.saveFromDeath(state, card, 'Soraka, Wanderer'); return true;
    } });

  // ---- Einheiten mit Triggern ----
  define('sfd-158', { textDe: 'Wenn du mich spielst, töte eine gegnerische Einheit mit 3 Macht oder weniger.',   // Sandshifter
    triggers: [{ on: 'play', text: 'I am played: kill an enemy unit with 3 Might or less.',
      targets: [{ key: 'unit', prompt: 'Sandshifter: choose an enemy unit with 3 Might or less (it is killed).', min: 1, max: 1, cand: c => ids(enemy(c).filter(u => mightOf(c, u) <= 3)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u && onBoard(c, u) && mightOf(c, u) <= 3) { c.E.kill(c.state, u); c.log('kills ' + c.E.cardName(u) + ' (Sandshifter).'); } } }] });
  define('sfd-167', { textDe: 'Deathknell: Wenn ich Mighty war (5+ Macht), ziehe 2 Karten.',    // Unsung Hero
    triggers: [{ on: 'death', deathknell: true, text: 'Deathknell: if I was Mighty, Draw 2.', condition: c => !!c.ev.wasMighty, resolve(c) { c.draw(2); c.log('draws 2 cards.'); } }] });
  define('sfd-165', { textDe: 'Deathknell: Du darfst eine Einheit mit Kosten von höchstens [3] und höchstens [A] aus deinem Trash ohne Kosten spielen.',   // Glasc Mixologist
    triggers: [{ on: 'death', deathknell: true, text: 'Deathknell: play a unit (max 3 Energy, max 1 Power) from your trash?',
      steps: [c => {
        const o = { ignoreEnergy: true, ignorePower: true, to: 'base' };
        const ok = c.me.trash.filter(x => defs[x.defId].type === 'unit' && (defs[x.defId].energy || 0) <= 3 && (defs[x.defId].power || 0) <= 1 && c.canPlay(x, o));
        if (!ok.length) return;
        c.askCards({ key: 'pick', prompt: 'Glasc Mixologist: which unit do you play from your trash? (choose nothing = no)', candidates: ids(ok), min: 0, max: 1, cards: ok.map(x => ({ id: x.id, defId: x.defId })) });
      }, c => {
        const k = (c.mem.pick || [])[0] && c.E.getCard(c.state, c.mem.pick[0]);
        if (k && k.zone === 'trash' && c.playFree(k, { to: 'base', ignoreEnergy: true, ignorePower: true })) c.log('plays ' + c.E.cardName(k) + ' from the trash.');
      }] }] });
  define('sfd-175', { textDe: 'Wenn du mich spielst, erhalten deine anderen Einheiten +2 Macht in diesem Zug. Wenn ich aus deinem Deck aufgedeckt werde, füge [2] hinzu.',   // Undertitan
    triggers: [
      { on: 'play', text: 'I am played: other friendly units get +2 Might.',
        resolve(c) { for (const u of friendly(c)) if (u.id !== c.cardId) c.E.addMod(u, { might: 2, until: 'endOfTurn' }); c.log('gives the other units +2 Might this turn.'); } },
      { on: 'looked', who: 'you', zone: 'deck', text: 'Revealed from the deck: add [2].', condition: c => c.ev.cardId === c.cardId,
        resolve(c) { c.E.addMana(c.state, c.controller, { energy: 2 }); c.log('adds [2] (Undertitan revealed).'); } }] });
  define('sfd-177', { textDe: 'Accelerate. Wenn ich angreife, darfst du beliebig viele deiner Token-Einheiten zu diesem Battlefield bewegen.',   // Azir, Sovereign
    triggers: [{ on: 'attack', text: 'I attack: move token units here?',
      steps: [c => {
        if (!c.card) return;
        const cand = friendly(c).filter(u => u.token && u.zone !== c.ev.bf).map(u => u.id);
        c.askCards({ key: 'tk', prompt: 'Azir: which token units do you move to this battlefield?', candidates: cand, min: 0, max: cand.length });
      }, c => {
        for (const id of c.mem.tk || []) { const u = c.E.getCard(c.state, id); if (u && u.zone !== c.ev.bf && c.E.moveUnit(c.state, u, c.ev.bf, { effect: true })) c.E.joinAttack(c.state, u); }
        if ((c.mem.tk || []).length) c.log('moves token units to the battlefield.');
      }] }] });
  // Rek'Sai, Swarm Queen: "you MAY reveal" -> erst fragen (ohne Karten zu sehen), dann aufdecken (beide Spieler sehen sie: Ereignis reveal), eine spielen (Kosten normal), den Rest recyceln.
  // Sagt der Spieler Nein, wird nichts aufgedeckt und nichts recycelt.
  define('sfd-170', { textDe: 'Wenn ich angreife, darfst du die obersten 2 Karten deines Decks aufdecken. Du darfst eine davon spielen. Recycle dann den Rest. Ist es eine Einheit, darfst du sie hier spielen.',
    triggers: [{ on: 'attack', text: 'I attack: reveal the top 2 cards, play one.',
      steps: [c => { c.askMay({ key: 'go', prompt: "Rek'Sai: reveal the top 2 cards of your deck?" }); },
      c => {
        if (!c.yes('go')) return;
        const top = c.E.revealTop(c.state, c.controller, 2); c.mem.top = ids(top); if (!top.length) return;
        const ok = top.filter(x => c.canPlay(x, {}) || (defs[x.defId].type === 'unit' && c.canPlay(x, { to: c.ev.bf })));
        c.mem.ok = ids(ok);
        if (ok.length) c.askCards({ key: 'pick', prompt: "Rek'Sai: choose one of the revealed cards to play - or none.", candidates: c.mem.ok, min: 0, max: 1, cards: top.map(x => ({ id: x.id, defId: x.defId })) });
        else c.log('cannot play any of the revealed cards.');
      }, c => {
        const k = (c.mem.pick || [])[0] && c.E.getCard(c.state, c.mem.pick[0]);
        if (!k || k.zone !== 'deck') return;
        if (defs[k.defId].type === 'unit' && c.canPlay(k, { to: c.ev.bf }) && c.canPlay(k, {})) c.askOption({ key: 'where', prompt: "Rek'Sai: " + c.E.cardName(k) + " play where?", options: ['Here (battlefield)', 'Base'] });
      }, c => {
        const k = (c.mem.pick || [])[0] && c.E.getCard(c.state, c.mem.pick[0]);
        if (k && k.zone === 'deck') {
          let to = 'base';
          if (defs[k.defId].type === 'unit') to = (c.mem.where === 0 || (c.mem.where === undefined && !c.canPlay(k, {}))) ? c.ev.bf : 'base';
          if (c.playFree(k, { to })) c.log('plays ' + c.E.cardName(k) + ' from the deck.');
        }
      }, c => {
        if (!c.yes('go')) return;
        for (const id of c.mem.top || []) { const x = c.E.getCard(c.state, id); if (x && x.zone === 'deck') c.E.recycleCard(c.state, x); }
      }] }] });

  // ---- Zauber ----
  define('sfd-151', { textDe: 'Reaction. Repeat [2]. Zwei eigene Einheiten erhalten je +1 Macht in diesem Zug.',   // Bonds of Strength
    targets: [{ key: 'unit', prompt: 'Choose two friendly units (+1 Might).', min: 2, max: 2, cand: c => ids(friendly(c)) }],
    resolve(c) { for (const u of c.tc('unit')) c.E.addMod(u, { might: 1, until: 'endOfTurn' }); c.log('gives two units +1 Might this turn.'); } });
  define('sfd-154', { textDe: 'Hidden. Spiele einen Sand-Soldier-Token (2 Macht). Du darfst [C] bezahlen, um ihn bereit zu machen.',   // Guards!
    steps: [c => {
      const t = c.E.createToken(c.state, c.controller, 'sand_soldier', 'base', { played: true }); if (!t) return;
      c.mem.tok = t.id; c.log('plays a Sand Soldier token.');
      if (t.exhausted && c.canPay({ power: 1, domains: ['Order'] })) c.askMay({ key: 'rd', prompt: 'Guards!: pay [C] to ready the Sand Soldier?' });
    }, c => {
      const t = c.mem.tok && c.E.getCard(c.state, c.mem.tok);
      if (c.yes('rd') && t && t.exhausted && c.pay({ power: 1, domains: ['Order'] })) { c.E.readyCard(c.state, t, c.controller); c.log('readies the Sand Soldier.'); }
    }] });
  define('sfd-162', { textDe: 'Action. Töte eine Einheit auf einem Battlefield mit 2 Macht oder weniger. War sie gegnerisch, spiele ein Gold erschöpft; war sie eigen, spiele zwei Gold erschöpft.',   // Blood Money
    targets: [{ key: 'unit', prompt: 'Choose a unit at a battlefield with 2 Might or less.', min: 1, max: 1, cand: c => ids(atBf(allUnits(c)).filter(u => mightOf(c, u) <= 2)) }],
    resolve(c) {
      const u = c.tc('unit')[0]; if (!u || mightOf(c, u) > 2) return;
      const mine = u.controller === c.controller; c.E.kill(c.state, u);
      if (onBoard(c, u)) return;   // gerettet: kein Gold
      c.E.playGold(c.state, c.controller, mine ? 2 : 1); c.log('plays ' + (mine ? 'two Gold' : 'a Gold') + ' (exhausted).');
    } });
  define('sfd-163', { textDe: 'Reaction. Töte eine eigene Einheit, um einer anderen eigenen Einheit Macht in Höhe ihrer Macht zu geben (diesen Zug). Ziehe 1.',   // Deathgrip
    targets: [{ key: 'dead', prompt: 'Deathgrip: which friendly unit do you kill?', min: 1, max: 1, cand: c => ids(friendly(c)) },
      { key: 'to', prompt: 'Deathgrip: which other friendly unit gets the Might?', min: 1, max: 1, cand: c => ids(friendly(c)).filter(id => id !== (c.choices.dead || [])[0]) }],
    resolve(c) {
      const a = c.tc('dead')[0], b = c.tc('to')[0]; if (!a || !b || a === b) return;
      const m = mightOf(c, a); c.E.kill(c.state, a);
      if (!onBoard(c, a) && onBoard(c, b)) { c.E.addMod(b, { might: m, until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(b) + ' +' + m + ' Might (this turn).'); }
      c.draw(1);
    } });
  define('sfd-164', { textDe: 'Action. Ich koste [2] weniger, wenn ich von einem anderen Ort als deiner Hand gespielt werde. Töte eine Einheit auf einem Battlefield.',   // Drag Under
    costMod: c => (c.card && c.card.zone !== 'hand') ? { energy: -2 } : null,
    targets: [unitAtBf],
    resolve(c) { const u = c.tc('unit')[0]; if (u && onBoard(c, u)) { c.E.kill(c.state, u); c.log('kills ' + c.E.cardName(u) + '.'); } } });
  // Rally the Troops: der "this turn"-Effekt lebt als Trash-Trigger (Karte im Trash) mit Zug-Flag je Karte.
  define('sfd-166', { textDe: 'Action. Wird in diesem Zug eine eigene Einheit gespielt, buffe sie. Ziehe 1.',
    resolve(c) { c.E.setTurnFlag(c.state, 'rally:' + c.cardId, true); c.draw(1); c.log('draws 1 card; units played this turn are Buffed.'); },
    triggers: [{ on: 'played', who: 'you', zone: 'trash', text: 'Rally the Troops: Buff the played unit.',
      condition: c => c.ev.ctype === 'unit' && !!c.E.turnFlag(c.state, 'rally:' + c.src.id),
      resolve(c) { const u = c.E.getCard(c.state, c.ev.cardId); if (u && onBoard(c, u)) { c.E.buffCard(c.state, u, c.controller); c.log('buffed ' + c.E.cardName(u) + '.'); } } }] });

  // ---- Gear ----
  define('sfd-169', { textDe: 'Wenn eine eigene Einheit stirbt, darfst du mich erschöpfen, um 1 zu ziehen und dann eine Handkarte oben oder unten auf dein Deck zu legen.',   // Altar of Memories
    triggers: [{ on: 'death', who: 'you', text: 'Unit dies: exhaust, Draw 1, put a card on the deck?',
      condition: c => (c.ev.ctype === 'unit' || c.ev.token) && !!c.card && !c.card.exhausted,
      steps: [c => { if (c.card && !c.card.exhausted) c.askMay({ key: 'go', prompt: 'Exhaust Altar of Memories to draw 1 card?' }); },
        c => {
          if (!c.yes('go') || !c.card || c.card.exhausted) return;
          c.E.exhaust(c.card); c.draw(1); c.log('exhausts the Altar and draws 1 card.');
          const hand = ids(c.me.hand); if (!hand.length) return;
          c.askCards({ key: 'h', prompt: 'Altar of Memories: which card in hand do you put on the deck?', candidates: hand, min: 1, max: 1, cards: c.me.hand.map(x => ({ id: x.id, defId: x.defId })) });
        },
        c => { if ((c.mem.h || [])[0]) c.askOption({ key: 'pos', prompt: 'Altar of Memories: where do you put the card?', options: ['On top of the deck', 'Under the deck'] }); },
        c => {
          const k = (c.mem.h || [])[0] && c.E.getCard(c.state, c.mem.h[0]); if (!k || k.zone !== 'hand') return;
          c.E.moveCardTo(c.state, k, 'deck', { top: c.mem.pos !== 1 }); c.log('puts a hand card ' + (c.mem.pos === 1 ? 'under' : 'on top of') + ' the deck.');
        }] }] });

  // Zaun Punk: Optionale Zusatzkosten: toete ein eigenes Gear. Wenn du mich spielst und bezahlt hast: toete ein Gear.
  define('sfd-160', { textDe: 'Du darfst als Zusatzkosten ein eigenes Gear töten. Wenn du mich spielst und bezahlt hast: Töte ein Gear.',
    targets: [{ key: 'sac', prompt: 'Zaun Punk: kill a friendly gear as an additional cost (optional)?', cost: true, costAction: 'kill', min: 0, max: 1, cand: c => ids(c.E.gearOnBoard(c.state).filter(g => g.controller === c.controller)) }],
    triggers: [{ on: 'play', text: 'I am played (additional cost paid): kill a gear.', condition: c => c.paidCost('sac').length > 0,
      targets: [{ key: 'gear', prompt: 'Zaun Punk: choose a gear to kill.', min: 1, max: 1, cand: c => ids(c.E.gearOnBoard(c.state)) }],
      resolve(c) { const g = c.tc('gear')[0]; if (g) { c.E.kill(c.state, g); c.log('kills ' + c.E.cardName(g) + '.'); } } }] });
})(typeof globalThis !== 'undefined' ? globalThis : this);
