(function (root) { const RB = root.RB = root.RB || {};
  // Starter-Decks fuer die UNL-Legenden (ids 'unl_<legende>'), gebaut von cards.zdecks.lib.js (muss NACH allen UNL-Dateien laden; build.js sortiert cards.z*.js ans Ende).
  RB.Cards.makeStarterDecks({ set: 'UNL', prefix: 'unl' });
  RB.Cards.finalizeDecks();   // Gruppen (Meta | Proving Grounds | Set-Starter) und Reihenfolge
})(typeof globalThis !== 'undefined' ? globalThis : this);
