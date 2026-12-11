(function (root) { const RB = root.RB = root.RB || {};
  // Vendetta (VEN), Gruppe sig. Jede Karte mit RB.Cards.define('ven-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md ("Vendetta") und docs/AGENT_BRIEF_CARDS.md.
  // [Empower]-Kosten, [Flow]-Kosten und "[Empowered][>] I have +N [S] / [Keywords]" liest cards.js aus dem Kartentext; die Beweis-Karten stehen in cards.ven.core.js.
  // Offene Karten: node tools/todo-cards.js VEN <Gruppe>   (Engine-Wuensche: test/requests/ven.sig.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks (grants, mightMod, costAura ... bekommen kein ctx)

  const isBf = z => z === 'bf0' || z === 'bf1';
  const zoneName = (c, z) => (z === 'base' ? 'Base' : c.E.bfName(c.state, z));
  // Zielorte einer Effekt-Bewegung: Basis -> Battlefield, Battlefield -> Basis (oder Battlefield -> Battlefield mit Ganking)
  function moveDests(c, u) {
    const st = c.state, out = [];
    if (u.zone === 'base') { for (const b of st.battlefields) out.push(b.id); return out; }
    if (!c.E.blocksMoveToBase(st, u)) out.push('base');
    if (c.E.hasKeyword(st, u, 'Ganking')) for (const b of st.battlefields) if (b.id !== u.zone) out.push(b.id);
    return out;
  }
  const enemyAtBf = { key: 'enemy', prompt: 'Choose up to one enemy unit at a battlefield.', min: 0, max: 1, cand: c => ids(atBf(enemy(c))) };

  // ================= Signature / Multi =================
  // Shuriken Flip (Akali): 2 Schaden an bis zu eine gegnerische Einheit auf einem Battlefield, dann bewege eine eigene Einheit. Flow [3][A] kommt aus dem Text.
  define('ven-140', { textDe: '2 Schaden an bis zu eine gegnerische Einheit auf einem Battlefield, dann bewege eine eigene Einheit. Flow [3][A].',
    targets: [enemyAtBf, H.unitWithDest(friendlyUnit, moveDests), H.pickDest('unit', moveDests, { prompt: 'Shuriken Flip: Where should the unit be moved?' })],
    steps: [c => {
      const e = c.tc('enemy')[0];
      if (e && c.E.unitsAtBf(c.state).indexOf(e) >= 0) c.damage(e, 2);
    }, c => {
      const u = c.tc('unit')[0]; if (!u || c.E.unitsOnBoard(c.state).indexOf(u) < 0) return;
      const d = moveDests(c, u), to = (c.choices._dest || [])[0]; if (!to || d.indexOf(to) < 0) return;
      if (c.E.moveUnit(c.state, u, to, { effect: true })) c.log('moves ' + c.E.cardName(u) + ' to ' + zoneName(c, to) + '.');
    }] });

  // Siphoning Strike (Nasus): 4 Schaden (7 bei 7+ Runen); stirbt die Einheit in diesem Zug, kanalisiere 1 Rune erschoepft. Der Trigger liegt am Zauber im Trash und prueft ein Zug-Flag.
  define('ven-146', { textDe: '4 Schaden an eine Einheit auf einem Battlefield; bei 7 oder mehr Runen stattdessen 7. Stirbt sie in diesem Zug, kanalisiere 1 Rune erschöpft.', targets: [unitAtBf],
    resolve(c) {
      const u = c.tc('unit')[0]; if (!u) return;
      const n = c.E.runeCount(c.state, c.controller) >= 7 ? 7 : 4;
      c.E.setTurnFlag(c.state, 'siphon:' + c.cardId + ':' + u.id); c.damage(u, n);
    },
    triggers: [{ on: 'death', who: 'any', zone: 'trash', text: 'Siphoning Strike: the unit dies, channel 1 Rune (exhausted).',
      condition: c => c.E.turnFlag(c.state, 'siphon:' + c.src.id + ':' + c.ev.cardId), resolve(c) { c.E.channel(c.state, c.controller, 1, true); } }] });

  // Shadow Dash (Shen): Bewege eine gegnerische Einheit zu einem Battlefield, auf dem du Einheiten hast; hast du dort genau zwei Einheiten, erhalten sie +1 Macht (Zug). Flow [5][A][A].
  const dashBfs = (c, u) => c.state.battlefields.map(b => b.id).filter(b => b !== u.zone && c.E.unitsAtZone(c.state, b).some(x => x.controller === c.controller));
  define('ven-148', { textDe: 'Bewege eine gegnerische Einheit zu einem Battlefield, auf dem du Einheiten hast. Hast du dort genau zwei Einheiten, erhalten sie +1 Macht in diesem Zug. Flow [5][A][A].',
    targets: [{ key: 'unit', prompt: 'Choose an enemy unit.', min: 1, max: 1, cand: c => ids(enemy(c).filter(u => dashBfs(c, u).length)) }, H.pickDest('unit', dashBfs, { prompt: 'Shadow Dash: To which Battlefield should the unit be moved?' })],
    steps: [c => {
      const u = c.tc('unit')[0]; if (!u || c.E.unitsOnBoard(c.state).indexOf(u) < 0) return;
      const d = dashBfs(c, u), to = (c.choices._dest || [])[0]; if (!to || d.indexOf(to) < 0) return;
      if (!c.E.moveUnit(c.state, u, to, { effect: true })) return;
      c.log('moves ' + c.E.cardName(u) + ' to ' + zoneName(c, to) + '.');
      const mine = c.E.unitsAtZone(c.state, to).filter(x => x.controller === c.controller);
      if (mine.length === 2) { for (const x of mine) c.E.addMod(x, { might: 1, until: 'endOfTurn' }); c.log('both friendly units get +1 Might this turn.'); }
    }] });

  // Acceleration Gate (Jayce): Mache bis zu 4 Einheiten, Gear und/oder Runen bereit.
  define('ven-150', { textDe: 'Mache bis zu 4 Einheiten, Gear und/oder Runen bereit.',
    targets: [{ key: 'obj', prompt: 'Choose up to 4 exhausted units, gear and/or your Runes.', min: 0, max: 4,
      cand: c => ids(c.E.unitsOnBoard(c.state).concat(c.E.gearOnBoard(c.state)).filter(x => x.exhausted)).concat(ids(c.me.runes.filter(r => r.exhausted))) }],
    resolve(c) {
      let n = 0;
      for (const id of c.t('obj')) { const x = c.E.getCard(c.state, id); if (!x || !x.exhausted) continue; if (x.zone === 'runes') { x.exhausted = false; n++; } else if (c.E.readyCard(c.state, x, c.controller)) n++; }
      c.log('readies ' + n + ' card(s) ready.');
    } });

  // Rebuttal (Mel): Zauber mit Energiekosten <= 4: [A] zahlen -> Kontrolle uebernehmen (neue Wahlen moeglich), sonst kontern.
  define('ven-152', { textDe: 'Reaction. Wähle einen Zauber mit Energiekosten höchstens 4. Du darfst [A] bezahlen: dann übernimmst du ihn und darfst neue Wahlen treffen. Sonst kontere ihn.',
    targets: [{ key: 'spell', prompt: 'Choose a spell with Energy cost 4 or less.', min: 1, max: 1, cand: c => c.E.spellItems(c.state).filter(it => it.cardId !== c.cardId && (defs[it.defId].energy || 0) <= 4).map(it => it.cardId) }],
    steps: [c => { const id = c.t('spell')[0]; if (id && c.canPay({ any: 1 })) c.askMay({ key: 'pay', prompt: 'Rebuttal: pay [A] to take over the spell? (Otherwise it is countered.)' }); },
      c => {
        const id = c.t('spell')[0]; if (!id) return;
        if (c.yes('pay') && c.pay({ any: 1 })) {
          if (c.E.gainControlOfSpell(c.state, id, c.controller)) { c.mem.sid = id; c.log('takes over the spell.'); if (c.E.chainSpecs(c.state, id).length) c.askMay({ key: 'nc', prompt: 'Make new choices (targets) for the spell you took over?' }); }
        } else if (c.E.counterSpell(c.state, id)) c.log('counters the spell.');
      },
      c => {
        if (c.mem.nc !== 0 || !c.mem.sid) return;
        const specs = c.E.chainSpecs(c.state, c.mem.sid), i = c.mem.i || 0; if (i >= specs.length) return;
        const sp = specs[i], key = 'n' + i;
        if (c.mem[key] === undefined) {
          const cands = c.E.chainSpecCands(c.state, c.mem.sid, sp);
          c.askCards({ key, prompt: 'New choice for ' + (sp.prompt || 'the spell'), candidates: cands, min: Math.min(sp.min, cands.length), max: Math.max(1, sp.max) });
          return 'repeat';
        }
        c.E.setChainChoice(c.state, c.mem.sid, sp.key, c.mem[key]); c.mem.i = i + 1; return 'repeat';
      }] });

  // Public Execution (Ambessa): Waehle eine eigene Einheit; toete eine gegnerische Einheit mit weniger Macht. Flow [5][A][A].
  const weaker = c => { const f = (c.choices.unit || [])[0] && c.E.getCard(c.state, c.choices.unit[0]); if (!f) return ids(enemy(c)); return f ? ids(enemy(c).filter(e => c.E.getMight(c.state, e) < c.E.getMight(c.state, f))) : []; };
  define('ven-154', { textDe: 'Wähle eine eigene Einheit. Töte eine gegnerische Einheit mit weniger Macht als sie. Flow [5][A][A].',
    targets: [friendlyUnit, { key: 'foe', prompt: 'Choose an enemy unit with less Might.', min: 1, max: 1, cand: weaker }],
    resolve(c) { const f = c.tc('unit')[0], e = c.tc('foe')[0]; if (!f || !e || c.E.getMight(c.state, e) >= c.E.getMight(c.state, f)) return; c.log('kills ' + c.E.cardName(e) + '.'); c.E.kill(c.state, e); } });

  // Lightning Rush (Kennen): Oberste 3 ansehen, eine darfst du ziehen, der Rest in den Trash. Flow [2][A].
  define('ven-156', { textDe: 'Sieh dir die obersten 3 Karten deines Decks an. Du darfst eine davon ziehen; der Rest kommt in den Trash. Flow [2][A].',
    steps: [c => {
      const top = c.E.lookTop(c.state, c.controller, 3); c.mem.ids = top.map(k => k.id); if (!top.length) return;
      c.askCards({ key: 'pick', prompt: 'Lightning Rush: choose a card to draw (the rest goes to the trash).', candidates: c.mem.ids, min: 0, max: 1, cards: top.map(k => ({ id: k.id, defId: k.defId })) });
    }, c => {
      const pick = (c.mem.pick || [])[0];
      for (const id of c.mem.ids || []) { const k = c.E.getCard(c.state, id); if (k && k.zone === 'deck' && id !== pick) c.E.moveCardTo(c.state, k, 'trash'); }
      const k = pick && c.E.getCard(c.state, pick); if (k && k.zone === 'deck') { c.E.moveCardTo(c.state, k, 'deck', { top: true }); c.draw(1); }
    }] });

  // ================= Legenden =================
  const myTurn = c => c.state.active === c.controller;
  // Akali: Empower [3][A] (Text). Action, T: Ist dein Zug, bewege eine eigene Einheit in einem Showdown in die Basis; bist du Empowered, mache sie bereit.
  define('ven-139', { textDe: 'Empower [3][A]. Aktion, Erschöpfen: Ist es dein Zug, bewege eine eigene Einheit in einem Showdown in die Basis; bist du Empowered, mache sie bereit.',
    activated: [{ text: 'Exhaust: move a unit in a showdown to base (Empowered: ready it).', cost: { exhaust: true },
      targets: [{ key: 'unit', prompt: 'Choose a friendly unit in a showdown.', min: 1, max: 1, cand: c => (c.state.showdown ? ids(c.E.unitsAtZone(c.state, c.state.showdown.bf).filter(u => u.controller === c.controller)) : []) }],
      resolve(c) {
        const u = c.tc('unit')[0]; if (!u || !myTurn(c)) return;
        if (c.E.moveUnit(c.state, u, 'base', { effect: true })) { c.log('moves ' + c.E.cardName(u) + ' to base.'); if (c.card && c.E.isEmpowered(c.card) && u.exhausted) c.E.readyCard(c.state, u, c.controller); }
      } }] });

  // Nasus: Spielst du eine Einheit, ein Gear oder eine aktivierte Faehigkeit mit Energiekosten >= 7, darfst du mich erschoepfen, um bis zu 2 Runen bereit zu machen.
  const nasusStep = [c => { if (c.card && !c.card.exhausted) c.askMay({ key: 'ex', prompt: 'Nasus: exhaust your Legend to ready up to 2 Runes?' }); },
    c => { if (!c.yes('ex') || !c.card || c.card.exhausted) return; c.E.exhaust(c.card); c.askCards({ key: 'r', prompt: 'Nasus: choose up to 2 exhausted Runes.', candidates: ids(c.me.runes.filter(r => r.exhausted)), min: 0, max: 2 }); },
    c => { let n = 0; for (const id of c.mem.r || []) { const r = c.E.getCard(c.state, id); if (r && r.exhausted) { r.exhausted = false; n++; } } if (n) c.log('readies ' + n + ' rune(s) ready.'); }];
  define('ven-145', { textDe: 'Wenn du eine Einheit, ein Gear oder eine aktivierte Fähigkeit mit Energiekosten 7 oder mehr spielst, darfst du mich erschöpfen, um bis zu 2 Runen bereit zu machen.',
    triggers: [
      { on: 'played', who: 'you', text: 'You play a card with Energy cost 7+: ready Runes?', condition: c => { const k = c.card && !c.card.exhausted && (c.ev.ctype === 'unit' || c.ev.ctype === 'gear') && c.E.getCard(c.state, c.ev.cardId); return !!k && defs[k.defId].energy >= 7; }, steps: nasusStep },
      { on: 'activated', who: 'you', text: 'You use an ability with Energy cost 7+: ready Runes?', condition: c => {
        if (!c.card || c.card.exhausted || c.ev.mana) return false; const h = c.E.getCard(c.state, c.ev.cardId) || (c.ev.ctype === 'legend' ? c.me.legend : null);
        const ab = h && (defs[h.defId].activated || [])[c.ev.ability]; return !!ab && ab.cost && ab.cost.energy >= 7; }, steps: nasusStep }] });

  // Shen: Action, T: Eine eigene Einheit erhaelt in diesem Zug Tank.
  define('ven-147', { textDe: 'Aktion, Erschöpfen: Eine eigene Einheit erhält Tank in diesem Zug.',
    activated: [{ text: 'Exhaust: a friendly unit gets Tank this turn.', cost: { exhaust: true }, targets: [friendlyUnit],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { keywords: ['Tank'], until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' Tank (this turn).'); } } }] });

  // Jayce: Empower [2][A][A] (Text). [1], T: Mache ein Gear bereit. Empowered: [1], T: Mache 2 Gear bereit.
  const gearPick = (n, prompt) => ({ key: 'gear', prompt, min: n, max: n, cand: c => c.E.gearOnBoard(c.state).map(g => g.id) });
  const readyGear = c => { let n = 0; for (const g of c.tc('gear')) if (c.E.readyCard(c.state, g, c.controller)) n++; if (n) c.log('readies ' + n + ' Gear ready.'); };
  define('ven-149', { textDe: 'Empower [2][A][A]. [1], Erschöpfen: Mache ein Gear bereit. Empowered: [1], Erschöpfen: Mache 2 Gear bereit.',
    activated: [
      { text: '[1], Exhaust: ready a gear.', cost: { exhaust: true, energy: 1 }, targets: [gearPick(1, 'Choose a gear.')], resolve: readyGear },
      { text: 'Empowered: [1], Exhaust: ready 2 gear.', cost: { exhaust: true, energy: 1 }, condition: c => !!c.card && c.E.isEmpowered(c.card), targets: [gearPick(2, 'Choose 2 gear.')], resolve: readyGear }] });

  // Ambessa: Empowerst du etwas anderes, empowere mich. Entempowere mich, [A], T: Mache eine Einheit bereit.
  define('ven-153', { textDe: 'Wenn du etwas anderes empowerst, empowere mich. Entempowere mich, [A], Erschöpfen: Mache eine Einheit bereit.',
    triggers: [{ on: 'empowered', who: 'you', text: 'You Empower something else: Ambessa becomes Empowered.', condition: c => !!c.card && c.ev.cardId !== c.card.id, resolve(c) { if (c.card) c.E.empower(c.state, c.card, c.controller); } }],
    activated: [{ text: 'Disempower me, [A], Exhaust: ready a unit.', cost: { exhaust: true, disempower: true, any: 1 }, targets: [unitAny(1)],
      resolve(c) { const u = c.tc('unit')[0]; if (u && c.E.readyCard(c.state, u, c.controller)) c.log('readies ' + c.E.cardName(u) + ' ready.'); } }] });

  // Yordle, Heart of the Tempest (Kennen): Spielst du eine Karte von ausserhalb der Hand, empowere mich. Entempowere mich, T: Eine Einheit erhaelt Assault 2 in diesem Zug.
  define('ven-155', { textDe: 'Wenn du eine Karte von irgendwo außer deiner Hand spielst, empowere mich. Aktion, Entempowere mich, Erschöpfen: Eine Einheit erhält Assault 2 in diesem Zug.',
    triggers: [{ on: 'played', who: 'you', text: 'You play a card not from your hand: I become Empowered.', condition: c => !!c.card && c.ev.from !== 'hand', resolve(c) { if (c.card) c.E.empower(c.state, c.card, c.controller); } }],
    activated: [{ text: 'Disempower me, Exhaust: a unit gets Assault 2 this turn.', cost: { exhaust: true, disempower: true }, targets: [unitAny(1)],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { keywords: ['Assault 2'], until: 'endOfTurn' }); c.log('gives ' + c.E.cardName(u) + ' Assault 2 (this turn).'); } } }] });


  // ---- Engine-Abschluss: Restkarten (Legenden, Signature) ----
  // Renekton, Butcher of the Sands: Reaction - [A][A], [T]: [Add] [2]. Diese Energie nur fuer Einheiten und deren aktivierte Faehigkeiten.
  define('ven-141', { textDe: 'Reaction – [A][A], Erschöpfen: Erhalte [2] Energie. Gib diese Energie nur aus, um Einheiten oder aktivierte Fähigkeiten von Einheiten zu bezahlen.',
    activated: [{ text: '[A][A], Exhaust: [2] Energy (only for units and their abilities).', timing: 'reaction', cost: { exhaust: true, any: 2 }, mana: { energy: 2, unitsOnly: true, noAuto: true } }] });
  // Zed, Master of Shadows: Wenn du eine Karte, die dir gehoert, verbannst, empowere mich. Action - Disempower mich, [T]: Wirf 1 Karte ab, dann ziehe 1.
  define('ven-143', { textDe: 'Wenn du eine Karte verbannst, die dir gehört, empowere mich. Action – Disempowere mich, Erschöpfen: Wirf 1 Karte ab, dann ziehe 1 Karte.',
    triggers: [{ on: 'banished', who: 'you', text: 'You banish a friendly card: Empower me.', resolve(c) { if (c.src && c.E.empower(c.state, c.src, c.controller)) c.log('becomes Empowered.'); } }],
    activated: [{ text: 'Disempower me, Exhaust: Discard 1 card, then Draw 1.', cost: { exhaust: true, disempower: true },
      steps: [c => c.askCards({ key: 'd', prompt: 'Zed: discard 1 card.', candidates: ids(c.me.hand), min: 1, max: 1 }),
        c => { for (const id of c.mem.d || []) c.E.discard(c.state, c.controller, id); c.draw(1); }] }] });
  // Dominus: Action. In diesem Zug verdopple die Macht einer Einheit und gib ihr "[A][A]: Ready me."
  define('ven-142', { textDe: 'Action. In diesem Zug verdoppelst du die Macht einer Einheit und gibst ihr „[A][A]: Mache mich bereit.“',
    targets: [unitAny(1)],
    modActivated: [{ text: '[A][A]: Ready me.', cost: { any: 2 }, resolve(c) { if (c.card && c.E.readyCard(c.state, c.card, c.controller)) c.log('readies ' + c.E.cardName(c.card) + ' ready.'); } }],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; const m = c.E.getMight(c.state, u);
      c.E.addMod(u, { might: m, until: 'endOfTurn' }); c.E.addMod(u, { act: { defId: c.defId, idx: 0 }, until: 'endOfTurn' }); c.log('doubles the Might of ' + c.E.cardName(u) + ' (+' + m + ') and gives it "[A][A]: Ready me".'); } });
  // Death Mark: Burn 3. Spiele einen Shadow-Clone-Token (0 Macht). Flow [1][A][A] (aus dem Text).
  define('ven-144', { textDe: 'Burn 3. Spiele einen Shadow-Clone-Token (0 Macht). Flow [1][A][A].',
    resolve(c) { c.E.burn(c.state, c.controller, 3); c.E.createToken(c.state, c.controller, 'shadow_clone', 'base', { played: true }); c.log('plays a Shadow Clone token.'); } });

})(typeof globalThis !== 'undefined' ? globalThis : this);
