import test from 'node:test';
import assert from 'node:assert/strict';
import { startNewGame } from '../src/new-game.js';

for (const [saved, accept, expected] of [
  [null, false, ['start']],
  [{ money: 100 }, false, ['confirm']],
  [{ money: 100 }, true, ['confirm', 'start']],
]) {
  test(`saved=${Boolean(saved)}, confirm=${accept}`, () => {
    const calls = [];
    startNewGame(
      saved,
      () => calls.push('start'),
      () => {
        calls.push('confirm');
        return accept;
      },
    );
    assert.deepEqual(calls, expected);
  });
}
