import { test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { useGameStore } from '../src/store/gameStore.ts';

// The AI answers after a timer, so these tests drive the clock by hand.
beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout'] });
  useGameStore.getState().setBoardSize(9);
});

afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

const store = () => useGameStore.getState();

test('a pass answered by a pass ends the game with a score', () => {
  store().placeStone([4, 4]);
  mock.timers.tick(1000);
  assert.equal(store().currentTurn, 'black');

  mock.method(Math, 'random', () => 0.9); // the AI passes back
  store().passTurn();
  mock.timers.tick(1000);

  const state = store();
  assert.equal(state.gameOver, true);
  assert.equal(state.showTerritory, true);
  assert.ok(state.territoryMap, 'the territory is counted');
  assert.deepEqual(
    state.moveHistory.slice(-2).map((move) => move.coordinate),
    [null, null],
  );
  assert.equal(state.isAiThinking, false);
});

test('a pass the AI answers with a stone keeps the game going', () => {
  store().placeStone([4, 4]);
  mock.timers.tick(1000);

  mock.method(Math, 'random', () => 0.1); // the AI plays on
  store().passTurn();
  mock.timers.tick(1000);
  assert.equal(store().currentTurn, 'black');
  assert.notEqual(store().lastMove, null);

  // Nothing ends the game behind the player's back afterwards
  mock.timers.tick(30000);
  assert.equal(store().gameOver, false);
  assert.equal(store().winner, null);
});

test('the game is never handed to Black while the AI is slow to move', () => {
  store().placeStone([2, 2]);
  mock.timers.tick(30000);
  const state = store();
  assert.equal(state.gameOver, false);
  assert.equal(state.moveHistory.length, 2);
  assert.equal(state.currentTurn, 'black');
});

test('the player cannot pass while the AI is thinking', () => {
  store().placeStone([4, 4]);
  store().passTurn();
  assert.equal(store().moveHistory.length, 1);
  mock.timers.tick(1000);
  assert.equal(store().moveHistory.length, 2);
});
