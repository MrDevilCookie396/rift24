(function (root) { const RB = root.RB = root.RB || {};
  // Karten der Domaene Order (Origins). Phase B: jede Karte mit RB.Cards.define('ogn-NNN', { ... }) implementieren (Name, Kosten, Tags, Text und
  // Schluesselwoerter kommen aus RB.CardData), siehe docs/CARD_AUTHORING.md. Offene Karten: node tools/todo-cards.js Order
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;

  // ---- REFERENZKARTEN (Phase A): Legion mit Tokens, Deathknell mit Tokens, Deathknell-Verdoppler ----
  // Vanguard Captain: Legion kommt als Keyword aus dem Text, die Bedingung prueft c.legion() (ev.legion wurde beim Spielen berechnet).
  define('ogn-218', { textDe: 'Legion: Wenn du mich spielst: spiele zwei Recruit-Token hier.',
    triggers: [{ on: 'play', text: 'Legion: two Recruit tokens here.', condition: c => c.legion(),
      resolve(c) { if (c.card) for (let i = 0; i < 2; i++) c.E.createToken(c.state, c.controller, 'recruit', c.card.zone, { played: true }); } }] });
  // Machine Evangel: Deathknell - drei Recruit-Token in die Basis.
  define('ogn-239', { textDe: 'Deathknell: Spiele drei Recruit-Token in deine Basis.',
    triggers: [{ on: 'death', deathknell: true, text: 'Deathknell: three Recruit tokens.', resolve(c) { for (let i = 0; i < 3; i++) c.E.createToken(c.state, c.controller, 'recruit', 'base', { played: true }); } }] });
  // Karthus, Eternal: statisch - deine Deathknell-Effekte loesen einmal zusaetzlich aus (extraDeathknell gibt die Anzahl zurueck).
  define('ogn-236', { textDe: 'Deine Deathknell-Effekte lösen einmal zusätzlich aus.', extraDeathknell: () => 1 });

  // ================= Phase B: Order =================
  const unitsHere = (c, zone) => c.E.unitsAtZone(c.state, zone);
  const isBf = z => /^bf\d$/.test(z);
  const buffOne = (c, u) => { if (u) c.E.buffCard(c.state, u, c.controller); };
  const killIt = (c, u) => { if (u) { c.log('kills ' + c.E.cardName(u) + '.'); c.E.kill(c.state, u); } };

  // Call to Glory: Zusatzkosten (optional) = Buff ausgeben -> Kosten ignorieren; +3 Macht auf eine Einheit.
  define('ogn-207', { textDe: 'Reaction. Zusätzliche Kosten (optional): gib einen Buff aus; dann ignoriere die Kosten. Eine Einheit erhält +3 Macht in diesem Zug.',
    targets: [{ key: 'buff', cost: true, costAction: 'spendBuff', free: true, prompt: 'Additional cost: spend a Buff (ignore the cost)? (None = pay normally)', min: 0, max: 1, cand: c => ids(H.mine(c).filter(u => u.buffed)) },
      { key: 'unit', prompt: 'Choose a unit (+3 Might).', min: 1, max: 1, cand: c => ids(c.E.unitsOnBoard(c.state)) }],
    resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.addMod(u, { might: 3, until: 'endOfTurn' }); } });

  // Cruel Patron: Zusatzkosten = eigene Einheit toeten.
  define('ogn-208', { textDe: 'Zusätzliche Kosten: töte eine eigene Einheit.',
    targets: [{ key: 'sac', cost: true, costAction: 'kill', prompt: 'Additional cost: kill a friendly unit.', min: 1, max: 1, cand: c => ids(friendly(c)) }] });

  // Cull the Weak: jeder Spieler toetet eine eigene Einheit (Kontrolleur waehlt zuerst).
  define('ogn-209', { textDe: 'Jeder Spieler tötet eine seiner Einheiten.',
    steps: [...H.eachSeat((c, p, k) => c.askCards({ key: 'k' + k, player: p, prompt: 'Choose one of your units (it will be killed).', candidates: ids(c.E.unitsOnBoard(c.state).filter(u => u.controller === p)), min: 1, max: 1 })),
      c => { for (const k of ['k0', 'k1', 'k2', 'k3']) { const u = c.E.getCard(c.state, (c.mem[k] || [])[0]); killIt(c, u); } }] });

  // Forge of the Future
  define('ogn-212', { textDe: 'Wenn du dies spielst: spiele einen Recruit-Token (1 Macht) in deine Basis. Töte dies: recycle bis zu 4 Karten aus Trashes.',
    triggers: [{ on: 'play', text: 'Recruit token to base.', resolve(c) { c.E.createToken(c.state, c.controller, 'recruit', 'base', { played: true }); } }],
    activated: [{ text: 'Kill this: recycle up to 4 cards from trashes.', cost: { killSelf: true },
      steps: [c => c.askCards({ key: 'r', prompt: 'Choose up to 4 cards from the trashes (recycle).', candidates: [].concat(...c.state.players.map(q => q.trash)).map(x => x.id), min: 0, max: 4 }),
        c => { let n = 0; for (const id of (c.mem.r || [])) { const x = c.E.getCard(c.state, id); if (x && x.zone === 'trash') { c.E.recycleCard(c.state, x); n++; } } if (n) c.log('recycles ' + n + ' card(s) from trashes.'); }] }] });

  // Hidden Blade
  define('ogn-213', { textDe: 'Hidden, Action. Töte eine Einheit auf einem Battlefield. Ihr Kontrolleur zieht 2 Karten.', targets: [unitAtBf],
    resolve(c) { const u = c.tc('unit')[0]; if (!u) return; const ctrl = u.controller; killIt(c, u); c.E.draw(c.state, ctrl, 2); } });

  // Soaring Scout
  define('ogn-216', { textDe: 'Deathknell: channele 1 Rune erschöpft.',
    triggers: [{ on: 'death', deathknell: true, text: 'Deathknell: channel 1 Rune exhausted.', resolve(c) { c.E.channel(c.state, c.controller, 1, true); } }] });

  // Trifarian Gloryseeker
  define('ogn-217', { textDe: 'Legion: Wenn du mich spielst, buffe mich.',
    triggers: [{ on: 'play', text: 'Legion: Buff me.', condition: c => c.legion(), resolve(c) { if (c.card) buffOne(c, c.card); } }] });

  // Facebreaker: betaeubt eine eigene und eine gegnerische Einheit am selben Battlefield.
  const fbMine = c => ids(H.mine(c).filter(u => isBf(u.zone) && unitsHere(c, u.zone).some(x => RB.foe(x.controller, c.controller))));
  define('ogn-220', { textDe: 'Hidden, Action. Betäube eine eigene und eine gegnerische Einheit am selben Battlefield.',
    targets: [{ key: 'mine', prompt: 'Choose a friendly unit at a battlefield (Stun).', min: 1, max: 1, cand: fbMine },
      { key: 'theirs', prompt: 'Choose an enemy unit at the same battlefield (Stun).', min: 1, max: 1,
        cand: c => { const m = c.tc('mine')[0]; return ids(enemy(c).filter(u => isBf(u.zone) && (m ? u.zone === m.zone : friendly(c).some(f => f.zone === u.zone)))); } }],
    resolve(c) { for (const u of c.tc('mine').concat(c.tc('theirs'))) c.E.stunCard(c.state, u, c.controller); } });

  // Imperial Decree: in diesem Zug wird jede Einheit, die Schaden erleidet, getoetet.
  define('ogn-221', { textDe: 'Action. In diesem Zug: Erleidet eine Einheit Schaden, töte sie.',
    resolve(c) { c.E.setTurnFlag(c.state, 'killOnDamage'); c.log('Imperial Decree: units that take damage are killed.'); } });

  // Peak Guardian
  define('ogn-223', { textDe: 'Wenn du mich spielst: buffe mich. Dann, falls ich an einem Battlefield bin, buffe alle anderen eigenen Einheiten dort.',
    triggers: [{ on: 'play', text: 'Buff me and the other friendly units here.',
      resolve(c) { const me = c.card; if (!me) return; buffOne(c, me); if (isBf(me.zone)) for (const u of unitsHere(c, me.zone)) if (u !== me && RB.ally(u.controller, c.controller)) buffOne(c, u); } }] });

  // Salvage
  define('ogn-224', { textDe: 'Action. Du darfst bis zu ein Gear töten. Ziehe 1.',
    targets: [{ key: 'gear', prompt: 'Choose up to one gear (kill).', min: 0, max: 1, cand: c => ids(c.E.gearOnBoard(c.state)) }],
    resolve(c) { const g = c.tc('gear')[0]; if (g && g.zone === 'base') killIt(c, g); c.draw(1); } });

  // Solari Chief
  define('ogn-225', { textDe: 'Wenn du mich spielst: wähle eine gegnerische Einheit. Ist sie betäubt, töte sie; sonst betäube sie.',
    triggers: [{ on: 'play', text: 'Enemy unit: if stunned, kill it; otherwise Stun it.',
      targets: [{ key: 'unit', prompt: 'Choose an enemy unit.', min: 1, max: 1, cand: c => ids(enemy(c)) }],
      resolve(c) { const u = c.tc('unit')[0]; if (!u) return; if (u.stunned) killIt(c, u); else c.E.stunCard(c.state, u, c.controller); } }] });

  // Spectral Matron: Einheit mit Energie <= 3 und Power <= 1 aus dem Trash spielen, Kosten ignoriert.
  // Auslegung: [A] = 1 Power (siehe ORIGINS_DOUBTS.md).
  define('ogn-226', { textDe: 'Wenn du mich spielst: du darfst eine Einheit mit Kosten höchstens 3 Energie und 1 Power aus deinem Trash spielen, ohne Kosten.',
    triggers: [{ on: 'play', text: 'Play a unit (Energy <= 3, Power <= 1) from your trash?',
      steps: [c => c.askCards({ key: 'u', prompt: 'Choose a unit from your trash (optional).', min: 0, max: 1,
        candidates: ids(c.me.trash.filter(x => defs[x.defId].type === 'unit' && (defs[x.defId].energy || 0) <= 3 && (defs[x.defId].power || 0) <= 1 && c.canPlay(x, { ignoreEnergy: true, ignorePower: true }))) }),
      c => { const u = c.E.getCard(c.state, (c.mem.u || [])[0]); if (u && u.zone === 'trash') c.playFree(u, { ignoreEnergy: true, ignorePower: true }); }] }] });

  // Symbol of the Solari
  define('ogn-227', { textDe: 'Endet ein Kampf, in dem du Angreifer bist, unentschieden: rufe ALLE Einheiten zurück.', recallAllOnTie: (state, src, attacker) => src.controller === attacker });

  // Vanguard Helm
  define('ogn-228', { textDe: 'Stirbt eine gebuffte eigene Einheit: buffe eine andere eigene Einheit.',
    triggers: [{ on: 'death', who: 'you', text: 'Buffed unit died: Buff another friendly unit.', condition: c => (c.ev.ctype === 'unit' || c.ev.ctype === 'token') && !!c.ev.buffed,
      targets: [{ key: 'unit', prompt: 'Choose a friendly unit (Buff).', min: 1, max: 1, cand: c => ids(friendly(c).filter(u => u.id !== c.ev.cardId)) }],
      resolve(c) { buffOne(c, c.tc('unit')[0]); } }] });

  // Vengeance
  define('ogn-229', { textDe: 'Töte eine Einheit.', targets: [H.unitAny(1)], resolve(c) { killIt(c, c.tc('unit')[0]); } });

  // Albus Ferros
  define('ogn-230', { textDe: 'Wenn du mich spielst: gib beliebig viele Buffs aus. Für jeden ausgegebenen Buff channele 1 Rune erschöpft.',
    triggers: [{ on: 'play', text: 'Spend Buffs: channel 1 Rune exhausted for each.',
      steps: [c => c.askCards({ key: 'b', prompt: 'Choose units whose Buff you spend (1 Rune exhausted each).', candidates: ids(H.mine(c).filter(u => u.buffed)), min: 0, max: 99 }),
        c => { let n = 0; for (const id of (c.mem.b || [])) { const u = c.E.getCard(c.state, id); if (u && c.E.spendBuff(c.state, u)) n++; } if (n) { c.log('gives ' + n + ' buff(s).'); c.E.channel(c.state, c.controller, n, true); } }] }] });

  // Commander Ledros: Zusatzkosten beliebig viele eigene Einheiten toeten, je -1 Power.
  define('ogn-231', { textDe: 'Als Zusatzkosten darfst du beliebig viele eigene Einheiten töten; ich koste 1 Power weniger je getöteter Einheit. Deflect, Ganking.',
    targets: [{ key: 'sac', cost: true, costAction: 'kill', reduce: { power: 1 }, prompt: 'Additional cost: kill any number of friendly units (-1 Power each).', min: 0, max: 99, cand: c => ids(friendly(c)) }] });

  // Fiora, Victorious
  define('ogn-232', { textDe: 'Solange ich Mighty bin (5+ Macht), habe ich Deflect, Ganking und Shield.',
    grants: (state, src, t) => (t === src && RB.Engine._.E.isMighty(state, t)) ? ['Deflect', 'Ganking', 'Shield'] : [] });

  // Grand Strategem
  define('ogn-233', { textDe: 'Action. Eigene Einheiten erhalten +5 Macht in diesem Zug.',
    resolve(c) { for (const u of friendly(c)) c.E.addMod(u, { might: 5, until: 'endOfTurn' }); } });

  // Harnessed Dragon
  define('ogn-234', { textDe: 'Wenn du mich spielst: töte eine gegnerische Einheit.',
    triggers: [{ on: 'play', text: 'Kill an enemy unit.',
      targets: [{ key: 'unit', prompt: 'Choose an enemy unit (kill).', min: 1, max: 1, cand: c => ids(enemy(c)) }],
      resolve(c) { killIt(c, c.tc('unit')[0]); } }] });

  // Karma, Channeler (Vision kommt aus dem Keyword)
  define('ogn-235', { tags: ['Karma', 'Ionia'], textDe: 'Vision. Wenn du Karten in dein Hauptdeck recycelst: buffe eine eigene Einheit.',
    triggers: [{ on: 'recycledBatch', who: 'you', text: 'Cards recycled: Buff a friendly unit (once per event).',
      targets: [{ key: 'unit', prompt: 'Choose a friendly unit (Buff).', min: 1, max: 1, cand: c => ids(friendly(c)) }],
      resolve(c) { buffOne(c, c.tc('unit')[0]); } }] });

  // King's Edict (2 Spieler): der Gegner waehlt eine seiner Einheiten, sie wird getoetet.
  define('ogn-237', { textDe: 'Beginnend beim nächsten Spieler wählt jeder andere Spieler eine Einheit, die du nicht kontrollierst. Töte diese Einheiten.',
    steps: [...[1, 2, 3].map(k => c => { const n = c.state.players.length; if (k >= n) return; const taken = [1, 2, 3].reduce((a, j) => a.concat(c.mem[j === 1 ? 'k' : 'k' + j] || []), []);
        c.askCards({ key: k === 1 ? 'k' : 'k' + k, player: (c.controller + k) % n, prompt: 'King\'s Edict: choose a unit its caster does not control (it will be killed).', candidates: ids(c.E.unitsOnBoard(c.state).filter(u => u.controller !== c.controller && taken.indexOf(u.id) < 0)), min: 1, max: 1 }); }),
      c => { for (const k of ['k', 'k2', 'k3']) killIt(c, c.E.getCard(c.state, (c.mem[k] || [])[0])); }] });

  // Leona, Determined
  define('ogn-238', { textDe: 'Shield. Wenn ich angreife: betäube eine gegnerische Einheit hier.',
    triggers: [{ on: 'attack', text: 'Stun an enemy unit here.',
      targets: [{ key: 'unit', prompt: 'Choose an enemy unit here (Stun).', min: 1, max: 1, cand: c => c.card ? ids(unitsHere(c, c.card.zone).filter(u => RB.foe(u.controller, c.controller))) : [] }],
      resolve(c) { const u = c.tc('unit')[0]; if (u) c.E.stunCard(c.state, u, c.controller); } }] });

  // Sett, Kingpin
  define('ogn-240', { textDe: 'Tank. Ich erhalte +1 Macht für jede gebuffte eigene Einheit an meinem Battlefield.',
    mightMod(state, src, t) {
      if (t !== src || !isBf(src.zone)) return 0;
      const b = state.battlefields.find(x => x.id === src.zone); return b ? b.units.filter(u => RB.ally(u.controller, src.controller) && u.buffed).length : 0;
    } });

  // Shen, Kinkou: nur Schluesselwoerter
  define('ogn-241', { textDe: 'Reaction, Shield 2, Tank.' });

  // Baited Hook
  define('ogn-242', { textDe: '[1][C], Erschöpfen: töte eine eigene Einheit. Sieh dir die obersten 5 Karten deines Decks an: du darfst eine Einheit mit Macht höchstens 1 mehr als die getötete verbannen und ohne Kosten spielen. Recycle den Rest.',
    activated: [{ text: '[1][C], Exhaust: kill a friendly unit, play a unit from the top 5.', cost: { exhaust: true, energy: 1, power: 1, domains: ['Order'] },   // [1][C]: C = 1 Order-Power (Review Phase C)
      targets: [{ key: 'unit', prompt: 'Choose a friendly unit (kill).', min: 1, max: 1, cand: c => ids(friendly(c)) }],
      steps: [c => {
        const u = c.tc('unit')[0]; c.mem.lim = -1; c.mem.top = [];
        if (u) { c.mem.lim = c.E.getMight(c.state, u) + 1; killIt(c, u); }
        const top = c.E.lookTop(c.state, c.controller, 5); c.mem.top = ids(top);
        if (c.mem.lim < 0) return;
        const cands = top.filter(x => defs[x.defId].type === 'unit' && (defs[x.defId].might || 0) <= c.mem.lim);
        c.askCards({ key: 'pick', prompt: 'Choose a unit to banish and play (optional).', candidates: ids(cands), min: 0, max: 1, cards: top.map(x => ({ id: x.id, defId: x.defId })) });
      }, c => {
        const x = c.E.getCard(c.state, (c.mem.pick || [])[0]);
        if (x && x.zone === 'deck') { c.E.banish(c.state, x); c.playFree(x, { ignoreEnergy: true, ignorePower: true }); }
      }, c => {
        for (const id of (c.mem.top || [])) { const x = c.E.getCard(c.state, id); if (x && x.zone === 'deck') c.E.recycleCard(c.state, x); }
      }] }] });

  // Darius, Executioner
  define('ogn-243', { textDe: 'Legion: Wenn du mich spielst, mache mich bereit. Andere eigene Einheiten haben hier +1 Macht.',
    triggers: [{ on: 'play', text: 'Legion: Ready me.', condition: c => c.legion(), resolve(c) { if (c.card) c.E.readyCard(c.state, c.card, c.controller); } }],
    mightMod(state, src, t) { return (t !== src && RB.ally(t.controller, src.controller) && src.zone !== 'hand' && t.zone === src.zone && defs[t.defId].type === 'unit') ? 1 : 0; } });

  // Seal of Unity
  define('ogn-245', { textDe: 'Erschöpfen, Reaction: +1 Power (Order).', activated: [{ text: 'Exhaust: +1 Power.', timing: 'reaction', cost: { exhaust: true }, mana: { power: 1 } }] });

  // Viktor, Leader
  define('ogn-246', { textDe: 'Stirbt eine andere eigene Nicht-Recruit-Einheit: spiele einen Recruit-Token in deine Basis.',
    triggers: [{ on: 'death', who: 'you', text: 'Another non-Recruit unit died: Recruit token to base.',
      condition: c => (c.ev.ctype === 'unit' || c.ev.ctype === 'token') && c.ev.cardId !== c.cardId && c.ev.defId !== 'recruit',
      resolve(c) { c.E.createToken(c.state, c.controller, 'recruit', 'base', { played: true }); } }] });

  // ogn-244 Divine Judgment: jeder Spieler behaelt je 2 Einheiten, Gear, Runen und Handkarten (eigene Wahl), der Rest wird recycelt.
  (function () {
    const CATS = [
      { k: 'unit', n: 'units', list: (c, p) => c.E.unitsOnBoard(c.state).filter(u => u.controller === p) },
      { k: 'gear', n: 'Gear', list: (c, p) => c.E.gearOnBoard(c.state).filter(g => g.controller === p) },
      { k: 'rune', n: 'Runes', list: (c, p) => c.state.players[p].runes.slice() },
      { k: 'hand', n: 'hand cards', list: (c, p) => c.state.players[p].hand.slice() }];
    const steps = [];
    for (const who of [0, 1, 2, 3]) for (const cat of CATS) {
      const key = cat.k + who;
      steps.push(c => { if (who >= c.state.players.length) return; const p = (c.controller + who) % c.state.players.length, l = cat.list(c, p); c.mem['l' + key] = ids(l); if (l.length > 2) c.askCards({ key, player: p, prompt: 'Divine Judgment: Choose 2 ' + cat.n + ' to keep (the rest are recycled).', candidates: ids(l), min: 2, max: 2 }); else c.mem[key] = ids(l); });
    }
    steps.push(c => {
      for (const who of [0, 1, 2, 3]) for (const cat of CATS) {
        const key = cat.k + who, keep = c.mem[key] || [];
        for (const id of (c.mem['l' + key] || [])) { if (keep.indexOf(id) >= 0) continue; const x = c.E.getCard(c.state, id); if (!x) continue; if (cat.k === 'rune') c.E.recycleRuneCard(c.state, x); else c.E.recycleCard(c.state, x); }
      }
      c.log('Divine Judgment: all cards not chosen are recycled.');
    });
    define('ogn-244', { textDe: 'Jeder Spieler wählt 2 Einheiten, 2 Gear, 2 Runen und 2 Handkarten. Recycle den Rest.', steps });
  })();
})(typeof globalThis !== 'undefined' ? globalThis : this);

