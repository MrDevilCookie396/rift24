(function (root) { const RB = root.RB = root.RB || {};
  // Signature-Zauber der 12 OGN-Legenden (ogn-248, 250, ... 270; zwei Domaenen je Karte).
  // Offen: ogn-248 (Text verdaechtig, siehe test/ORIGINS_DOUBTS.md), ogn-252 (Trigger aus dem Trash, siehe test/ENGINE_REQUESTS.md).
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { friendly, enemy, atBf, ids, unitAtBf, unitAny, friendlyUnit } = H;
  const allBfs = c => c.state.battlefields.map(b => b.id);
  const bfWithUnits = c => c.state.battlefields.filter(b => b.units.length).map(b => b.id);
  const bfWithEnemy = c => c.state.battlefields.filter(b => b.units.some(u => RB.foe(u.controller, c.controller))).map(b => b.id);
  const bfSpec = (prompt, cand) => ({ key: 'bf', prompt, min: 1, max: 1, cand });
  const duel = (c, a, b) => {   // gegenseitiger Schaden durch Einheiten (kein Bonusschaden)
    const ma = c.E.getMight(c.state, a), mb = c.E.getMight(c.state, b);
    c.E.dealDamage(c.state, b, ma, { controller: c.controller, kind: 'unit' });
    c.E.dealDamage(c.state, a, mb, { controller: c.controller, kind: 'unit' });
  };

  // Stormbringer (Volibear)
  define('ogn-250', { textDe: 'Wähle eine eigene Einheit in deiner Basis und ein Battlefield: Sie verursacht Schaden in Höhe ihrer Macht an allen gegnerischen Einheiten dort, dann bewegst du sie dorthin.',
    targets: [{ key: 'unit', prompt: 'Choose a friendly unit in your base.', min: 1, max: 1, cand: c => ids(friendly(c).filter(u => u.zone === 'base')) },
      bfSpec('Choose a battlefield.', allBfs)],
    resolve(c) {
      const u = c.tc('unit')[0], bf = c.t('bf')[0]; if (!u || !bf || u.zone !== 'base') return;
      const n = c.E.getMight(c.state, u);
      for (const e of c.E.unitsAtZone(c.state, bf).filter(x => RB.foe(x.controller, c.controller))) c.damage(e, n);
      c.log('Stormbringer: ' + n + ' damage to all enemy units there.');
      c.E.moveUnit(c.state, u, bf, { effect: true });
    } });

  // Noxian Guillotine (Darius)
  define('ogn-254', { textDe: 'Action. Wähle eine Einheit: Töte sie, wenn sie in diesem Zug das nächste Mal Schaden erhält. Legion: Töte sie stattdessen sofort.',
    targets: [unitAny(1)],
    resolve(c) {
      const u = c.tc('unit')[0]; if (!u) return;
      if (c.legion()) { c.log('kills ' + c.E.cardName(u) + '.'); c.E.kill(c.state, u); }
      else c.E.addMod(u, { killOnDamage: true, until: 'endOfTurn' });
    } });

  // Fox-Fire (Ahri)
  define('ogn-256', { textDe: 'Hidden, Action. Wähle ein Battlefield: Töte beliebig viele Einheiten dort mit Gesamtmacht 4 oder weniger.',
    targets: [bfSpec('Choose a battlefield with units.', bfWithUnits)],
    steps: [c => {
      const m = c.mem; m.left = m.left === undefined ? 4 : m.left; m.done = m.done || [];
      if (m.pick !== undefined) { const id = m.pick[0]; m.pick = undefined; if (id) { const u = c.E.getCard(c.state, id); if (u) { m.left -= c.E.getMight(c.state, u); m.done.push(id); c.log('kills ' + c.E.cardName(u) + '.'); c.E.kill(c.state, u); } } else return; }
      const cands = c.E.unitsAtZone(c.state, c.t('bf')[0]).filter(u => m.done.indexOf(u.id) < 0 && c.E.getMight(c.state, u) <= m.left);
      if (!cands.length) return;
      m.pick = [];
      c.askCards({ key: 'pick', prompt: 'Kill a unit (remaining Might ' + m.left + ') or none.', candidates: ids(cands), min: 0, max: 1 });
      return 'repeat';
    }] });

  // Dragon's Rage (Lee Sin)
  const dragonDests = (c, u) => { const opts = []; if (u.zone !== 'base' && !c.E.blocksMoveToBase(c.state, u)) opts.push('base'); for (const b of c.state.battlefields) if (b.id !== u.zone) opts.push(b.id); return opts; };
  define('ogn-258', { textDe: 'Bewege eine gegnerische Einheit. Dann wähle eine andere gegnerische Einheit an ihrem Ziel: beide verursachen einander Schaden in Höhe ihrer Macht.',
    targets: [H.unitWithDest({ key: 'unit', prompt: 'Choose an enemy unit.', min: 1, max: 1, cand: c => ids(enemy(c)) }, dragonDests), H.pickDest('unit', dragonDests, { prompt: 'Where should the unit be moved?' })],
    steps: [c => {
      if (!c.tc('unit')[0]) c.mem.stop = 1;
    }, c => {
      if (c.mem.stop) return;
      const u = c.tc('unit')[0]; const to = (c.choices._dest || [])[0];
      if (!u || !to || dragonDests(c, u).indexOf(to) < 0) return;
      c.E.moveUnit(c.state, u, to, { effect: true });
      const cands = c.E.unitsAtZone(c.state, u.zone).filter(x => x !== u && x.controller === u.controller);
      if (u.zone !== to || !cands.length) { c.mem.stop = 1; return; }
      c.askCards({ key: 'other', prompt: 'Choose another enemy unit there.', candidates: ids(cands), min: 1, max: 1 });
    }, c => {
      if (c.mem.stop) return;
      const u = c.tc('unit')[0], o = c.E.getCard(c.state, (c.mem.other || [])[0]);
      if (u && o) { duel(c, u, o); c.log(c.E.cardName(u) + ' and ' + c.E.cardName(o) + ' deal damage to each other.'); }
    }] });

  // Last Breath (Yasuo)
  define('ogn-260', { textDe: 'Action. Bereite eine eigene Einheit. Sie verursacht Schaden in Höhe ihrer Macht an einer gegnerischen Einheit auf einem Battlefield.',
    targets: [{ key: 'mine', prompt: 'Choose a friendly unit.', min: 1, max: 1, cand: c => ids(friendly(c)) },
      { key: 'theirs', prompt: 'Choose an enemy unit at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(enemy(c))) }],
    resolve(c) {
      const a = c.tc('mine')[0], b = c.tc('theirs')[0];
      if (a) c.E.readyCard(c.state, a, c.controller);
      if (a && b) c.E.dealDamage(c.state, b, c.E.getMight(c.state, a), { controller: c.controller, kind: 'unit' });
    } });

  // Zenith Blade (Leona)
  define('ogn-262', { textDe: 'Action. Betäube eine gegnerische Einheit auf einem Battlefield. Du darfst eine eigene Einheit zu diesem Battlefield bewegen.',
    targets: [{ key: 'unit', prompt: 'Choose an enemy unit at a battlefield.', min: 1, max: 1, cand: c => ids(atBf(enemy(c))) }],
    steps: [c => {
      const u = c.tc('unit')[0]; if (!u) { c.mem.stop = 1; return; }
      c.mem.bf = u.zone; c.E.stunCard(c.state, u, c.controller);
      const cands = friendly(c).filter(x => x.zone !== u.zone && !(x.zone !== 'base' && false));
      c.askCards({ key: 'mv', prompt: 'Move a friendly unit to this battlefield (optional).', candidates: ids(cands), min: 0, max: 1 });
    }, c => {
      const id = (c.mem.mv || [])[0], u = id && c.E.getCard(c.state, id);
      if (u && c.mem.bf) c.E.moveUnit(c.state, u, c.mem.bf, { effect: true });
    }] });

  // Guerilla Warfare (Teemo)
  define('ogn-264', { textDe: 'Nimm bis zu zwei Karten mit Hidden aus deinem Trash auf die Hand. Du kannst in diesem Zug Karten verdecken und dabei Kosten ignorieren.',
    steps: [c => {
      c.askCards({ key: 'back', prompt: 'Choose up to 2 cards with Hidden from your trash.', candidates: ids(c.me.trash.filter(x => defs[x.defId].keywords && defs[x.defId].keywords.Hidden)), min: 0, max: 2 });
    }, c => {
      for (const id of (c.mem.back || [])) { const x = c.E.getCard(c.state, id); if (x && x.zone === 'trash') c.E.moveToHand(c.state, x); }
      c.E.addPlMod(c.state, c.controller, { type: 'hideFree' });
      c.log('takes Hidden cards to hand and may hide them for free this turn.');
    }] });

  // Siphon Power (Viktor)
  define('ogn-266', { textDe: 'Reaction. Wähle ein Battlefield: Eigene Einheiten dort erhalten +1 Macht, gegnerische -1 Macht (mindestens 1) in diesem Zug.',
    targets: [bfSpec('Choose a battlefield.', allBfs)],
    resolve(c) {
      const bf = c.t('bf')[0]; if (!bf) return;
      for (const u of c.E.unitsAtZone(c.state, bf)) {
        if (RB.ally(u.controller, c.controller)) c.E.addMod(u, { might: 1, until: 'endOfTurn' });
        else if (c.E.getMight(c.state, u) >= 1) c.E.addMod(u, { might: -1, floor: 1, until: 'endOfTurn' });
      }
    } });

  // Bullet Time (Miss Fortune)
  define('ogn-268', { textDe: 'Action. Wähle ein Battlefield und zahle beliebig viel Power: Verursache so viel Schaden an allen gegnerischen Einheiten dort.',
    targets: [bfSpec('Choose a battlefield with enemy units.', bfWithEnemy)],
    steps: [c => {
      const dom = c.def.domains.slice(); let max = 0; while (max < 12 && c.canPay({ power: max + 1, domains: dom })) max++;
      if (!max) return;
      const opts = []; for (let i = 0; i <= max; i++) opts.push(String(i));
      c.askOption({ key: 'amt', prompt: 'How much [C] (Power of the cards\' domains) do you pay?', options: opts });
    }, c => {
      const n = c.mem.amt || 0, bf = c.t('bf')[0]; if (!n || !bf) return;
      if (!c.pay({ power: n, domains: c.def.domains.slice() })) return;
      for (const u of c.E.unitsAtZone(c.state, bf).filter(x => RB.foe(x.controller, c.controller))) c.damage(u, n);
      c.log('pays ' + n + ' Power: ' + n + ' damage to all enemy units there.');
    }] });

  // Showstopper (Sett)
  define('ogn-270', { textDe: 'Buffe eine eigene Einheit in deiner Basis, dann bewege sie zu einem Battlefield.',
    targets: [{ key: 'unit', prompt: 'Choose a friendly unit in your base.', min: 1, max: 1, cand: c => ids(friendly(c).filter(u => u.zone === 'base')) }, H.pickDest('unit', c => c.state.battlefields.map(b => b.id), { prompt: 'To which battlefield?' })],
    steps: [c => {
      const u = c.tc('unit')[0]; if (!u || u.zone !== 'base') { c.mem.stop = 1; return; }
      c.E.buffCard(c.state, u, c.controller);
    }, c => {
      if (c.mem.stop) return;
      const u = c.tc('unit')[0], b = c.E.getBf(c.state, (c.choices._dest || [])[0]);
      if (u && b && u.zone === 'base') c.E.moveUnit(c.state, u, b.id, { effect: true });
    }] });

  // ogn-252 Super Mega Death Rocket!: 5 Schaden; Trigger aus dem Trash (zone:'trash'): bei Eroberung darfst du 1 abwerfen, um sie auf die Hand zu nehmen.
  define('ogn-252', { textDe: '5 Schaden an eine Einheit. Wenn du eroberst: du darfst 1 Karte abwerfen, um dies aus dem Trash auf die Hand zu nehmen.', targets: [unitAny(1)],
    resolve(c) { const u = c.tc('unit')[0]; if (u) c.damage(u, 5); },
    triggers: [{ on: 'conquer', who: 'you', zone: 'trash', text: 'Conquer: discard 1 to return the spell from your trash?',
      condition: c => !!c.card && c.card.zone === 'trash' && c.me.hand.length > 0,
      steps: [c => { if (c.card && c.card.zone === 'trash' && c.me.hand.length) c.askCards({ key: 'd', prompt: 'Discard 1 hand card to take ' + c.E.cardName(c.card) + ' to hand (none = no).', candidates: ids(c.me.hand), min: 0, max: 1 }); },
        c => { const id = (c.mem.d || [])[0]; if (!id || !c.card || c.card.zone !== 'trash') return; if (c.E.discard(c.state, c.controller, id)) { c.E.returnToHand(c.state, c.card); c.log('returns ' + c.E.cardName(c.card) + ' from the trash to hand.'); } }] }] });
})(typeof globalThis !== 'undefined' ? globalThis : this);

