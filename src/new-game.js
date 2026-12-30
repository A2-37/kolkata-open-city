export function startNewGame(saved, start, confirmReset = message => window.confirm(message)) {
  if (saved && !confirmReset('Starting a new game will replace your saved progress. Continue?')) return;
  start();
}
