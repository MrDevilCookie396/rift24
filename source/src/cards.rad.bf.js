(function (root) { const RB = root.RB = root.RB || {};
  // Radiance (RAD), Gruppe bf. Jede Karte mit RB.Cards.define('rad-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md ("Radiance") und docs/AGENT_BRIEF_CARDS.md.
  // [Deploy], [Disarm N] und [Show Off] liest cards.js aus dem Kartentext (Beweis-Karten: cards.rad.core.js). Typ-Korrekturen der Rohdaten: docs/RULES_RAD.md, per define(code, { type: ... }).
  // Offene Karten: node tools/todo-cards.js RAD <Gruppe>   (Engine-Wuensche: test/requests/rad.bf.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;
  const nm = (c, u) => c.E.cardName(u);

  // rad-157 Bandle Scouts' Academy: Wenn du hier eine Karte verdeckt legst, spiele ein Gold-Token (erschoepft).
  define('rad-157', { id: 'bf_bandle_scouts_academy', textDe: 'Wenn du hier eine Karte verdeckt legst, spiele ein Gold-Gear-Token erschöpft.',
    triggers: [{ on: 'hide', who: 'you', here: true, text: 'Card hidden here: play a Gold (exhausted).',
      resolve(c) { c.E.playGold(c.state, c.controller, 1); c.log('plays a Gold (exhausted).'); } }] });
  // rad-158 Black Market: [A][A]: Ziehe 1. Jeder Spieler darf dies einmal in seinem Zug nutzen (auch ohne das Battlefield zu kontrollieren).
  // Umsetzung als verliehene Faehigkeit der Legenden beider Spieler (grantsActivated), unabhaengig vom Kontrolleur.
  define('rad-158', { id: 'bf_black_market', textDe: '[A][A]: Ziehe 1. Jeder Spieler darf diese Fähigkeit einmal in seinem Zug nutzen (auch ohne dieses Battlefield zu kontrollieren).',
    grantsActivated: { to: (state, src, host) => defs[host.defId].type === 'legend',
      abilities: [{ text: 'Black Market: pay [A][A], Draw 1 (once per turn).', cost: { any: 2 }, oncePerTurn: true, condition: c => c.state.active === c.controller,
        resolve(c) { c.draw(1); c.log('draws 1 card (Black Market).'); } }] } });
  // rad-159 Black Rose Sanctum: Fuer jeden Spieler: das erste Mal je Zug, dass eine Nicht-Token-Einheit von ihm hier stirbt, spielt er ein Recruit-Token in seine Basis.
  define('rad-159', { id: 'bf_black_rose_sanctum', textDe: 'Für jeden Spieler: Wenn zum ersten Mal in einem Zug eine seiner Nicht-Token-Einheiten hier stirbt, spielt er ein 1-Macht-Recruit-Token in seine Basis.',
    triggers: [{ on: 'death', who: 'any', here: true, text: 'Unit died: Recruit token to base.', condition: c => c.ev.ctype === 'unit' && !c.ev.token,
      resolve(c) { const p = c.ev.player, k = 'brs:' + p; if (c.E.turnFlag(c.state, k)) return; c.E.setTurnFlag(c.state, k, 1);
        if (c.E.createToken(c.state, p, 'recruit', 'base')) c.log('Black Rose Sanctum: ' + c.state.players[p].name + ' plays a Recruit token to base.'); } }] });
  // rad-160 Cosmic Vista: Wenn du hier haeltst und dein Rune Deck leer ist, punkte 1.
  define('rad-160', { id: 'bf_cosmic_vista', textDe: 'Wenn du hier hältst und dein Runendeck leer ist, erhältst du 1 Punkt.',
    triggers: [{ on: 'hold', who: 'you', here: true, text: 'Hold here: Rune Deck empty, 1 point.', condition: c => c.me.runeDeck.length === 0,
      resolve(c) { c.E.addPoints(c.state, c.controller, 1, 'Cosmic Vista'); } }] });
  // rad-161 Durand Memorial: Wenn du hier verteidigst, waehle eine Einheit, die du hier kontrollierst. Sie hat in diesem Kampf Tank.
  define('rad-161', { id: 'bf_durand_memorial', textDe: 'Wenn du hier verteidigst, wähle eine deiner Einheiten hier. Sie hat in diesem Kampf Tank.',
    triggers: [{ on: 'defendAt', who: 'you', here: true, text: 'Defend here: a friendly unit gets Tank (this combat).',
      targets: [{ key: 'unit', prompt: 'Durand Memorial: choose a friendly unit here (it gets Tank this combat).', min: 1, max: 1, cand: c => ids(c.E.unitsAtZone(c.state, c.src.zone).filter(u => u.controller === c.controller)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) { c.E.addMod(u, { keywords: ['Tank'], until: 'combat' }); c.log(nm(c, u) + ' gains Tank (this combat).'); } } }] });
  // rad-164 Packed Amphitheater: Champion-Einheiten hier haben +1 Macht.
  define('rad-164', { id: 'bf_packed_amphitheater', textDe: 'Champion-Einheiten hier haben +1 Macht.',
    mightMod: (state, src, t) => (t.zone === src.zone && EE().isUnit(t) && !t.token && (defs[t.defId].supertypes || []).indexOf('Champion') >= 0 ? 1 : 0) });
  // rad-165 Rakelstake: Fuer jeden Spieler: das erste Mal je Zug, dass er hier eine Einheit oder ein Gear spielt, macht er Predict.
  define('rad-165', { id: 'bf_rakelstake', textDe: 'Für jeden Spieler: Wenn er zum ersten Mal in einem Zug hier eine Einheit oder ein Gear spielt, macht er Predict.',
    triggers: [{ on: 'play', who: 'any', text: 'First card played here: Predict.', condition: c => c.ev.to === c.src.zone,
      steps: [c => { const p = c.ev.player, k = 'rak:' + p; if (c.E.turnFlag(c.state, k)) return; c.E.setTurnFlag(c.state, k, 1);
          const top = c.E.peekTop(c.state, p, 1); if (!top.length) return; c.mem.rk = top[0].id;
          c.askCards({ key: 'rr', player: p, prompt: 'Predict: recycle the top card? (No choice = keep it on top.)', candidates: [top[0].id], min: 0, max: 1, cards: [{ id: top[0].id, defId: top[0].defId }] }); },
        c => { const x = c.mem.rk && c.E.getCard(c.state, c.mem.rk); if (x && x.zone === 'deck' && (c.mem.rr || []).length) { c.E.recycleCard(c.state, x); c.log('recycles the top card (Predict).'); } }] }] });
  // rad-166 Ruined Monastery: Wenn du hier eroberst, darfst du 1 Karte abwerfen und 1 Rune erschoepft channeln.
  define('rad-166', { id: 'bf_ruined_monastery', textDe: 'Wenn du hier eroberst, darfst du 1 Karte abwerfen und 1 Rune erschöpft channeln.',
    triggers: [{ on: 'conquer', who: 'you', here: true, text: 'Conquer here: discard 1 card, channel 1 Rune exhausted?', condition: c => c.me.hand.length > 0,
      steps: [c => c.askMay({ key: 'm', prompt: 'Ruined Monastery: discard 1 card and channel 1 Rune exhausted?' }),
        c => { if (c.yes('m') && c.me.hand.length) c.askCards({ key: 'd', prompt: 'Ruined Monastery: choose 1 card in hand to discard.', candidates: ids(c.me.hand), min: 1, max: 1 }); },
        c => { const d = c.mem.d || []; if (!c.yes('m') || !d.length) return; c.E.discard(c.state, c.controller, d[0]); c.E.channel(c.state, c.controller, 1, true); }] }] });

})(typeof globalThis !== 'undefined' ? globalThis : this);
