(function (root) { const RB = root.RB = root.RB || {};
  // Starter-Decks fuer die 12 Spiritforged-Legenden (ids 'sfd_<legende>'), gebaut von cards.zdecks.lib.js (muss NACH allen SFD-Dateien laden; build.js sortiert cards.z*.js ans Ende).
  RB.Cards.makeStarterDecks({ set: 'SFD', prefix: 'sfd' });
  RB.Cards.finalizeDecks();   // Gruppen (Meta | Proving Grounds | Set-Starter) und Reihenfolge
})(typeof globalThis !== 'undefined' ? globalThis : this);
