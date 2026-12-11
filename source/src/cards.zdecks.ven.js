(function (root) { const RB = root.RB = root.RB || {};
  // Starter-Decks fuer die VEN-Legenden (ids 'ven_<legende>'), gebaut von cards.zdecks.lib.js (muss NACH allen VEN-Dateien laden; build.js sortiert cards.z*.js ans Ende).
  RB.Cards.makeStarterDecks({ set: 'VEN', prefix: 'ven' });
  RB.Cards.finalizeDecks();   // Gruppen (Meta | Proving Grounds | Set-Starter) und Reihenfolge
})(typeof globalThis !== 'undefined' ? globalThis : this);
