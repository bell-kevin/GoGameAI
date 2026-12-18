import { test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { useGameStore } from '../src/store/gameStore.ts';
import type { StoneColor } from '../src/types/game.ts';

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

// A finished 9x9 game: White's area on the left, Black's on the right with
// only single-point eyes left, so neither side has anything worth playing.
const finishedBoard = (): StoneColor[][] =>
  Array.from({ length: 9 }, (_, y) =>
    Array.from({ length: 9 }, (_, x): StoneColor => {
      if (x < 2) return null;
      if (x === 2) return 'white';
      if ((x === 5 || x === 7) && (y === 1 || y === 4 || y === 7)) return null;
      return 'black';
    }),
  );

test('a pass answered by a pass ends the game with a score', () => {
  useGameStore.setState({ board: finishedBoard() });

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
