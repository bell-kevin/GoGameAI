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
const stones = (board: StoneColor[][]) => board.flat().filter(Boolean).length;

test('undo takes back the player\'s move and the AI\'s answer', () => {
  store().placeStone([4, 4]);
  mock.timers.tick(1000);
  assert.equal(store().moveHistory.length, 2);

  store().undo();

  const state = store();
  assert.equal(stones(state.board), 0);
  assert.equal(state.moveHistory.length, 0);
  assert.equal(state.currentTurn, 'black');
  assert.equal(state.lastMove, null);
  assert.equal(state.undoStack.length, 0);
});

test('undo steps back one move pair at a time', () => {
  store().placeStone([4, 4]);
  mock.timers.tick(1000);
  const afterFirst = store().board;
  // The AI's answer is random and can land on any point, so play the second
  // move on a point it didn't take.
  const aiAnswer = store().moveHistory[1].coordinate;
  const second = ([[2, 6], [6, 2]] as const).find(
    ([a, b]) => !(aiAnswer && aiAnswer[0] === a && aiAnswer[1] === b),
  )!;
  store().placeStone([second[0], second[1]]);
  mock.timers.tick(1000);
  assert.equal(store().moveHistory.length, 4, 'both move pairs were played');

  store().undo();

  assert.deepEqual(store().board, afterFirst);
  assert.equal(store().moveHistory.length, 2);
  assert.equal(store().undoStack.length, 1);
});

test('undo waits while the AI is thinking', () => {
  store().placeStone([4, 4]);
  assert.equal(store().isAiThinking, true);

  store().undo();
  assert.equal(store().board[4][4], 'black', 'nothing was taken back');

  mock.timers.tick(1000);
  store().undo();
  assert.equal(store().board[4][4], null);
});

test('undo brings back captured stones and the capture count', () => {
  // A white stone in atari at (1,0); Black captures it by playing (2,0)
  const board: StoneColor[][] = Array.from({ length: 9 }, () => Array<StoneColor>(9).fill(null));
  board[0][0] = 'black';
  board[1][1] = 'black';
  board[0][1] = 'white';
  useGameStore.setState({ board });

  store().placeStone([2, 0]);
  assert.equal(store().blackCaptures, 1);
  mock.timers.tick(1000);

  store().undo();

  assert.equal(store().board[0][1], 'white');
  assert.equal(store().board[0][2], null);
  assert.equal(store().blackCaptures, 0);
});

test('undo reopens a game that two passes ended', () => {
  store().placeStone([4, 4]);
  mock.timers.tick(1000);
  useGameStore.setState({
    gameOver: true,
    winner: 'white',
    showTerritory: true,
    territoryMap: store().board,
  });

  store().undo();

  const state = store();
  assert.equal(state.gameOver, false);
  assert.equal(state.winner, null);
  assert.equal(state.showTerritory, false);
  assert.equal(state.territoryMap, null);
});

test('a new game clears the undo history', () => {
  store().placeStone([4, 4]);
  mock.timers.tick(1000);
  store().resetGame(9);
  assert.equal(store().undoStack.length, 0);
});
