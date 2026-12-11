(function (root) { const RB = root.RB = root.RB || {};
  // Starter-Decks fuer die RAD-Legenden (ids 'rad_<legende>'), gebaut von cards.zdecks.lib.js (muss NACH allen RAD-Dateien laden; build.js sortiert cards.z*.js ans Ende).
  RB.Cards.makeStarterDecks({ set: 'RAD', prefix: 'rad' });
  RB.Cards.finalizeDecks();   // Gruppen (Meta | Proving Grounds | Set-Starter) und Reihenfolge
})(typeof globalThis !== 'undefined' ? globalThis : this);
