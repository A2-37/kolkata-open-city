// The question before a new game replaces a saved one. test/new-game.test.js checks it.
/**
 * Runs start, but asks first if there is a saved game to lose. saved: the old game or null.
 * confirmReset: asks the question and says whether the answer was yes.
 */
export function startNewGame(saved, start, confirmReset = message => window.confirm(message)) {
  if (saved && !confirmReset('Starting a new game will replace your saved progress. Continue?')) return;
  start();
}
