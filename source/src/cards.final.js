(function (root) { const RB = root.RB = root.RB || {};
  // Abschluss (Schritt 10/11): letzte offene Karten aller Sets. Engine-Hooks dazu: docs/CARD_AUTHORING.md, Abschnitt "RAD-Abschluss".
  const C = RB.Cards, define = C.define, H = C.H, defs = C.defs;
  const { ids } = H;
  const EE = () => RB.Engine._.E;
  const nm = (c, u) => c.E.cardName(u);
  const board = c => c.E.unitsOnBoard(c.state);

  // ogn-175 Shipyard Skulker: Rohtext leer (reine Vanilla-Einheit).
  define('ogn-175', { textDe: '' });

  // ogn-248 Icathian Rain, Kai'Sa: 6-mal "Deal 2 damage to a unit" (jedes Mal neue Wahl; Schaden einzeln).
  define('ogn-248', { textDe: 'Mache dies 6-mal: Füge einer Einheit 2 Schaden zu.',
    steps: [c => {
      const m = c.mem; if (m.n === undefined) m.n = 0;
      if (m.u && m.u.length) { const u = c.E.getCard(c.state, m.u[0]); m.u = []; if (u && c.E.isUnit(u)) c.damage(u, 2); }
      if (m.n >= 6) return;
      const cand = ids(board(c)); if (!cand.length) return;
      m.n++; c.askCards({ key: 'u', prompt: 'Icathian Rain (' + m.n + '/6): Choose a unit (2 damage).', candidates: cand, min: 1, max: 1 }); return 'repeat';
    }] });

  // sfd-090 The Zero Drive: Gewaehrt der angelegten Einheit "Deathknell - banish me" (Auslegung: Einheit wird mit diesem Gear verbannt).
  // "[3][C], banish this: play all units banished with this for free." (nur wenn nicht angelegt)
  define('sfd-090', { textDe: 'Equip [1][C]. Die angelegte Einheit hat "Deathknell - Verbanne mich". [3][C], verbanne dies: Spiele alle mit diesem verbannten Einheiten ohne Kosten. (Nur wenn nicht angelegt.)',
    equipTriggers: [{ on: 'death', deathknell: true, who: 'self', text: 'Deathknell: banish me (with The Zero Drive).',
      resolve(c) {
        const u = c.E.getCard(c.state, c.ev.cardId), gid = (c.ev.equipIds || []).find(id => { const g = c.E.getCard(c.state, id); return g && g.defId === 'sfd-090' || (g && defs[g.defId].code === 'sfd-090'); });
        const g = gid && c.E.getCard(c.state, gid); if (!u || !g || u.zone !== 'trash') return;
        if (c.E.banish(c.state, u)) { g.link = (g.link || []).concat([u.id]); c.log('banishes ' + nm(c, u) + ' with The Zero Drive.'); }
      } }],
    activated: [{ text: '[3][C], banish this: play all units banished with this for free.', cost: { energy: 3, power: 1, domains: ['Mind'], banishSelf: true },
      condition: c => !c.card.attachedTo,
      steps: [c => {
        const m = c.mem, host = c.card; if (m.i === undefined) { m.i = 0; m.list = ((host && host.link) || []).slice(); }
        while (m.i < m.list.length) {
          const u = c.E.getCard(c.state, m.list[m.i++]); if (!u || u.zone !== 'banished') continue;
          const o = { ignoreEnergy: true, ignorePower: true }; if (c.canPlay(u, o)) { c.playFree(u, o); c.log('plays ' + nm(c, u) + ' without paying costs.'); return 'repeat'; }
        }
      }] }] });

  // unl-181 Jhin, Virtuoso (Legende): Zauber mit [4]+ bezahlt: darfst du ihn verbannen (er loest sich noch auf und wird danach verbannt).
  // Sind dann vier Zauber mit mir verbannt: alle in den Trash, 4 Runen channeln, 1 ziehen.
  define('unl-181', { textDe: 'Wenn du einen Zauber spielst und dafür [4] oder mehr bezahlt hast, darfst du ihn verbannen. Dann, wenn vier Zauber mit mir verbannt sind: lege jeden in seinen Trash, channele 4 Runen und ziehe 1.',
    triggers: [{ on: 'spellPlayed', who: 'you', text: 'Spell paid with [4]+: banish it?', condition: c => c.ev.spent >= 4,
      steps: [c => c.askMay({ key: 'may', prompt: 'Jhin: banish the spell you played?' }),
        c => {
          if (c.mem.may !== 0) return; const sp = c.E.getCard(c.state, c.ev.cardId), L = c.card;
          const prior = (L.banishedWith || []).filter(id => { const x = c.E.getCard(c.state, id); return x && x.zone === 'banished'; });
          if (!sp) { L.banishedWith = prior; return; }
          if (prior.length + 1 >= 4) {
            for (const id of prior) c.E.moveCardTo(c.state, c.E.getCard(c.state, id), 'trash');
            L.banishedWith = []; c.log('Four spells with Jhin: all go to the trash, channel 4 Runes and draw 1.'); c.E.channel(c.state, c.controller, 4); c.draw(1);
          } else if (c.E.markSpellBanished(c.state, sp.id)) { L.banishedWith = prior.concat([sp.id]); c.log('banishes ' + nm(c, sp) + ' with Jhin (' + L.banishedWith.length + '/4).'); }
          else L.banishedWith = prior;
        }] }] });

  // unl-182 Curtain Call: Repeat - [1] / [A] / [1][A]: jede bezahlte Zusatzkosten wiederholt den Effekt (je Durchlauf anderer Modus als zuvor).
  const CC_OPS = [
    { label: 'No repeat', n: 0 }, { label: 'Repeat [1]', energy: 1, n: 1 }, { label: 'Repeat [A]', any: 1, n: 1 }, { label: 'Repeat [1][A]', energy: 1, any: 1, n: 1 },
    { label: 'Repeat [1] + [A]', energy: 1, any: 1, n: 2 }, { label: 'Repeat [1] + [1][A]', energy: 2, any: 1, n: 2 }, { label: 'Repeat [A] + [1][A]', energy: 1, any: 2, n: 2 }, { label: 'Repeat all three', energy: 2, any: 2, n: 3 }];
  const ccCand = (c, mode) => mode === 1 ? ids(board(c).filter(u => /^bf/.test(u.zone))) : mode === 2 ? ids(board(c).filter(u => u.zone === 'base')) : mode === 3 ? ids(board(c).filter(u => /^bf/.test(u.zone))) : [];
  const CC_NAMES = ['Draw 1', 'Deal 2 damage to a unit at a battlefield', 'Deal 3 damage to a unit at a base', 'A unit at a battlefield gets -4 Might this turn'];
  define('unl-182', { textDe: 'Repeat - [1] / [A] / [1][A]. Wähle eines, das du noch nicht gewählt hast: Ziehe 1. Füge einer Einheit an einem Battlefield 2 Schaden zu. Füge einer Einheit an einer Basis 3 Schaden zu. Eine Einheit an einem Battlefield erhält -4 Macht in diesem Zug.',
    repeat: false, xPower: { options: CC_OPS },
    steps: [c => {
      const m = c.mem, x = c.choices._x ? Number(c.choices._x[0]) : 0; if (m.runs === undefined) { m.runs = 1 + (CC_OPS[x] ? CC_OPS[x].n : 0); m.used = []; m.done = 0; }
      // Antworten der letzten Frage verarbeiten
      if (m.t && m.t.length) { const u = c.E.getCard(c.state, m.t[0]); m.t = []; const md = m.cur; if (u && c.E.isUnit(u)) { if (md === 1) c.damage(u, 2); else if (md === 2) c.damage(u, 3); else if (md === 3) { c.E.addMod(u, { might: -4, until: 'endOfTurn' }); c.log('gives ' + nm(c, u) + ' -4 Might.'); } } m.cur = undefined; m.done++; }
      if (m.pm !== undefined) { const md = m.map[m.pm]; m.pm = undefined; m.used.push(md); m.cur = md;
        if (md === 0) { c.draw(1); m.cur = undefined; m.done++; }
        else { const cd = ccCand(c, md); if (cd.length) { c.askCards({ key: 't', prompt: 'Curtain Call: ' + CC_NAMES[md] + '.', candidates: cd, min: 1, max: 1 }); return 'repeat'; } m.cur = undefined; m.done++; } }
      while (m.done < m.runs) {
        const av = [0, 1, 2, 3].filter(k => m.used.indexOf(k) < 0 && (k === 0 || ccCand(c, k).length)); if (!av.length) return;
        m.map = av; c.askOption({ key: 'pm', prompt: 'Curtain Call (' + (m.done + 1) + '/' + m.runs + '): Choose an effect that has not been chosen yet.', options: av.map(k => CC_NAMES[k]) }); return 'repeat';
      }
    }] });
})(typeof globalThis !== 'undefined' ? globalThis : this);

// v28: alte Karten-IDs (gespeicherte Decks) weiter aufloesbar - nicht aufzaehlbar, damit Schleifen ueber defs keine Duplikate sehen
(function (root) {
  const C = root.RB && root.RB.Cards; if (!C || !C.defs) return;
  const LEGACY = { yordle_heart_of_the_tempest: 'kennen_heart_of_the_tempest', yordle_hexplosives_expert: 'ziggs_hexplosives_expert' };
  for (const k in LEGACY) if (!C.defs[k] && C.defs[LEGACY[k]]) Object.defineProperty(C.defs, k, { value: C.defs[LEGACY[k]], enumerable: false, configurable: true });
})(typeof globalThis !== 'undefined' ? globalThis : this);

// v30.1: Import-Fehler - bei Champion-Zaubern wurde ", <Champion>" an den Namen gehaengt ("Guerilla Warfare, Teemo").
// Offizieller Name ist ohne Zusatz; die ID bleibt unveraendert (gespeicherte Decks funktionieren weiter).
(function (root) {
  const C = root.RB && root.RB.Cards; if (!C || !C.defs) return;
  for (const k of Object.keys(C.defs)) {
    const d = C.defs[k]; if (!d || d.type === 'unit' || d.type === 'legend' || d.type === 'battlefield' || !d.name) continue;
    const m = d.name.match(/^(.*), ([A-Z][\w'. ]+)$/);
    if (m && (d.tags || []).some(t => t === m[2] || m[2] === t.split(' ').pop())) { d.fullName = d.name; d.name = m[1]; }
  }
  // Suche auch ueber den neuen Namen (Index wurde mit dem alten Namen gebaut)
  const find0 = C.find; const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  C.find = function (s, type) {
    const r = find0.apply(this, arguments); if (r) return r;
    const n = norm(String(s || '').replace(/\s*\([^)]*\)\s*$/, ''));
    for (const k of Object.keys(C.defs)) { const d = C.defs[k]; if (d && (norm(d.name) === n || norm(d.fullName) === n) && (!type || d.type === type)) return d; }
    return null;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
