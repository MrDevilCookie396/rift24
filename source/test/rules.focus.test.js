// Showdown-Fokus (Core Rules 346/347): leere Kette -> Fokus geht an den naechsten Spieler; Trigger-Ketten (346.1) lassen Fokus + Passzaehler unveraendert.
const U = require('./rules.util'); const { E, I, assert } = U;
const mk = (kind) => { const s = U.newGame(5); const A = s.active, B = 1 - A; const unit = Object.keys(U.RB.Cards.defs).find(k => /unit/i.test(U.RB.Cards.defs[k].type || ''));
  s.decision = null; s.showdown = { bf: 'bf0', attacker: A, defender: null, combat: false, focus: A, passes: 1, stage: 'focus' };
  s.chain = [{ id: 9001, kind, defId: unit, controller: B, targets: [], choices: {}, cardId: null, text: 'x' }]; s.passes = 2; return { s, A, B }; };
{ const { s, A, B } = mk('spell'); try { I.resolveTop(s); } catch (e) { /* Effekt egal */ } assert(s.showdown.focus === B && s.showdown.passes === 0, 'A=' + A + ' passes=' + s.showdown.passes + ' spell chain emptied: focus passes to next player, got ' + s.showdown.focus); }
{ const { s, A } = mk('trigger'); try { I.resolveTop(s); } catch (e) { /* Effekt egal */ } assert(s.showdown.focus === A && s.showdown.passes === 1, 'trigger chain emptied: focus stays (346.1), got ' + s.showdown.focus + ' passes ' + s.showdown.passes); }
console.log('rules.focus OK');
