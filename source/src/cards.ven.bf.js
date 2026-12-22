(function (root) { const RB = root.RB = root.RB || {};
  // Vendetta (VEN), Gruppe bf. Jede Karte mit RB.Cards.define('ven-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md ("Vendetta") und docs/AGENT_BRIEF_CARDS.md.
  // [Empower]-Kosten, [Flow]-Kosten und "[Empowered][>] I have +N [S] / [Keywords]" liest cards.js aus dem Kartentext; die Beweis-Karten stehen in cards.ven.core.js.
  // Offene Karten: node tools/todo-cards.js VEN <Gruppe>   (Engine-Wuensche: test/requests/ven.bf.md)
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const EE = () => RB.Engine._.E;   // Engine-Helfer fuer statische Hooks (grants, mightMod, costAura ... bekommen kein ctx)

  const unitsHere = c => (c.src ? c.E.unitsAtZone(c.state, c.src.zone) : []);

  // ven-159 Kinkou Temple: Einheiten hier mit Tank haben +1 Macht.
  define('ven-159', { id: 'bf_kinkou_temple', textDe: 'Einheiten hier mit Tank haben +1 Macht.',
    mightMod: (state, src, t) => (t.zone === src.zone && EE().isUnit(t) && EE().hasKeyword(state, t, 'Tank') ? 1 : 0) });
  // ven-162 Protective Sands: Wenn du hier eroberst und hoechstens 4 Runen kontrollierst, darfst du [1] zahlen, um 1 Karte zu ziehen.
  define('ven-162', { id: 'bf_protective_sands', textDe: 'Wenn du hier eroberst und höchstens 4 Runen kontrollierst, darfst du [1] bezahlen, um 1 Karte zu ziehen.',
    triggers: [{ on: 'conquer', here: true, who: 'you', text: 'Conquer here: pay [1] and draw 1 card?', condition: c => c.E.runeCount(c.state, c.controller) <= 4 && c.canPay({ energy: 1 }),
      steps: [c => c.askMay({ key: 'd', prompt: 'Protective Sands: pay [1] and draw 1 card?' }),
        c => { if (c.yes('d') && c.pay({ energy: 1 })) { c.draw(1); c.log('pays [1] and draws 1 card.'); } }] }] });
  // ven-166 Threshold of the Gray: Wenn hier ein Kampf beginnt, erhalten Angreifer und Verteidiger je [Add] [1].
  define('ven-166', { id: 'bf_threshold_of_the_gray', textDe: 'Wenn hier ein Kampf beginnt, erhalten Angreifer und Verteidiger je 1 Energie.',
    triggers: [{ on: 'showdownStart', here: true, who: 'any', text: 'Combat begins here: attackers and defenders each gain [1].', condition: c => !!c.ev.combat,
      resolve(c) { const a = c.ev.player; c.E.addMana(c.state, a, { energy: 1 }); c.E.addMana(c.state, c.state.showdown && c.state.showdown.defender !== null ? c.state.showdown.defender : c.E.foes(c.state, a)[0], { energy: 1 }); c.log('Attackers and defenders each gain [1].'); } }] });


  // ---- Engine-Abschluss: Restkarten (Battlefields) ----
  // ven-157 Dragon Roost: Jeder Spieler darf [A][A] als Zusatzkosten bezahlen, um einen Dragon zu spielen; dann spielt er ihn genau auf dieses Battlefield.
  define('ven-157', { id: 'bf_dragon_roost', textDe: 'Jeder Spieler darf [A][A] als Zusatzkosten bezahlen, um einen Dragon zu spielen. Dann spielt er ihn auf dieses Battlefield.',
    extraPlayAura: (state, src, p, card) => (RB.Engine._.E.cardTags(null, card).indexOf('Dragon') >= 0 ? { any: 2 } : null) });
  // ven-158 Heisho, Shell of the World: Spieler ignorieren Deflect, wenn sie fuer Zauber/Faehigkeiten bezahlen, die etwas hier waehlen.
  define('ven-158', { id: 'bf_heisho', textDe: 'Spieler ignorieren Deflect, während sie Zauber und Fähigkeiten bezahlen, die hier etwas wählen.',
    ignoreDeflect: (state, src, target) => target.zone === src.zone });
  // ven-160 Mystic Vortex: Waehrend Showdowns hier kosten Karten mit Reaction (auch Hidden) [A] mehr (beide Spieler).
  define('ven-160', { id: 'bf_mystic_vortex', textDe: 'Während Showdowns hier kosten Karten mit Reaction [A] mehr zu spielen.',
    allCostAura: (state, src, p, card, o) => (state.showdown && state.showdown.bf === src.zone && (defs[card.defId].keywords.Reaction || (o && o.hidden)) ? { any: 1 } : null) });
  // ven-161 Piltovan Forge: Solange du es kontrollierst, kostet die erste aktivierte Faehigkeit eines eigenen Gears pro Zug [1] weniger.
  define('ven-161', { id: 'bf_piltovan_forge', textDe: 'Solange du dies kontrollierst, kostet die erste aktivierte Fähigkeit eines eigenen Gears in jedem Zug [1] weniger.',
    abilityCostAura: (state, src, p, host, ab) => (EE().ctrlOfSource(state, src) === p && host.controller === p && (defs[host.defId].type === 'gear' || defs[host.defId].alsoGear) && !((state.turnFlags || {})['act:' + p + ':gear']) ? { energy: -1 } : null) });
  // ven-163 Risen Altar: [Empower]-Kosten deiner Einheiten hier kosten [1] oder [A] weniger.
  define('ven-163', { id: 'bf_risen_altar', textDe: 'Die [Empower]-Kosten deiner Einheiten hier kosten [1] oder [A] weniger.',
    abilityCostAura: (state, src, p, host, ab) => (ab.empower && EE().ctrlOfSource(state, src) === p && host.controller === p && host.zone === src.zone && EE().isUnit(host) ? { either: 1 } : null) });
  // ven-164 Sandswept Tomb: Jeder Zauber, der eine oder mehrere Einheiten hier waehlt, die ihm freundlich sind, kostet [A] weniger.
  define('ven-164', { id: 'bf_sandswept_tomb', textDe: 'Jeder Zauber, der eine oder mehrere Einheiten hier wählt, die ihm freundlich sind, kostet [A] weniger.',
    allTargetCostAura: (state, src, p, card, targets) => (defs[card.defId].type === 'spell' && targets.some(id => { const u = EE().getCard(state, id); return !!u && u.zone === src.zone && RB.ally(u.controller, p) && EE().isUnit(u); }) ? { any: -1 } : null) });

})(typeof globalThis !== 'undefined' ? globalThis : this);
