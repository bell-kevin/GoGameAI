import { test, mock, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { estimateDeadStones } from '../src/utils/playout.ts';
import { scoreGame } from '../src/utils/gameLogic.ts';
import { useGameStore } from '../src/store/gameStore.ts';
import type { StoneColor } from '../src/types/game.ts';

/** Builds a board from rows of B (black), W (white) and . (empty). */
const board = (...rows: string[]): StoneColor[][] =>
  rows.map((row) => [...row].map((c) => (c === 'B' ? 'black' : c === 'W' ? 'white' : null)));

const deadPoints = (dead: boolean[][]) =>
  dead.flatMap((row, y) => row.map((isDead, x) => (isDead ? `${x},${y}` : ''))).filter(Boolean);

// A finished 9x9 game. White owns the left, Black the right with three eyes.
// White's stone at (5,1) is stuck inside Black's area with two liberties it
// can't fill, and Black's stone at (0,4) is alone in White's area.
const finished = () => board(
  '..WBBBBBB',
  '..WB.W.BB',
  '..WBBBBBB',
  '..WBB.BBB',
  'B.WBBBBBB',
  '..WBB.BBB',
  '..WBBBBBB',
  '..WBB.BBB',
  '..WBBBBBB',
);

test('the stones that cannot live are found dead, and only those', () => {
  assert.deepEqual(deadPoints(estimateDeadStones(finished())), ['5,1', '0,4']);
});

test('a board with no dead stones has none marked', () => {
  const settled = board(
    '..WB.B.BB',
    '..WBBBBBB',
    '..WB.B.BB',
    '..WBBBBBB',
    '..WB.B.BB',
    '..WBBBBBB',
    '..WB.B.BB',
    '..WBBBBBB',
    '..WB.B.BB',
  );
  assert.deepEqual(deadPoints(estimateDeadStones(settled)), []);
});

test('dead stones come off before the count and their points go to the other side', () => {
  const position = finished();
  const dead = position.map((row) => row.map(() => false));
  dead[1][5] = true;
  dead[4][0] = true;

  const without = scoreGame(position);
  const withDead = scoreGame(position, 7.5, dead);

  // Black: 48 stones and 3 eyes; (4,1), (6,1) and (5,1) become territory
  assert.equal(withDead.black.stones, 48);
  assert.equal(withDead.black.territory, 6);
  assert.equal(withDead.black.dead, 1);
  // White: the 9-stone wall and all 18 points beside it, plus komi
  assert.equal(withDead.white.stones, 9);
  assert.equal(withDead.white.territory, 18);
  assert.equal(withDead.white.dead, 1);
  assert.equal(withDead.white.total, 34.5);
  assert.equal(withDead.map[4][0], 'white');
  assert.equal(withDead.map[1][5], 'black');

  // Left on the board, those stones spoil both territories
  assert.ok(without.black.total < withDead.black.total);
  assert.ok(without.white.total < withDead.white.total);
});

describe_store();

function describe_store() {
  beforeEach(() => {
    mock.timers.enable({ apis: ['setTimeout'] });
    useGameStore.getState().setBoardSize(9);
  });

  afterEach(() => {
    mock.timers.reset();
  });

  const store = () => useGameStore.getState();

  const endGame = () => {
    // The AI has just passed, and the player passes back
    useGameStore.setState({
      board: finished(),
      moveHistory: [{ color: 'white', coordinate: null, captures: 0 }],
    });
    store().passTurn();
    assert.equal(store().gameOver, true, 'two passes end the game');
  };

  test('two passes count the game with the dead stones taken off', () => {
    endGame();
    const state = store();
    assert.ok(state.deadStones);
    assert.deepEqual(deadPoints(state.deadStones), ['5,1', '0,4']);
    assert.equal(state.territoryMap?.[4][0], 'white');
    assert.equal(state.winner, 'black');
  });

  test('tapping a group after the count marks it alive or dead again', () => {
    endGame();

    store().toggleDeadGroup([0, 4]);
    assert.equal(store().deadStones?.[4][0], false);
    assert.equal(store().territoryMap?.[3][0], null, 'the area beside it is no longer White\'s');

    store().toggleDeadGroup([4, 0]);
    assert.equal(store().deadStones?.[8][8], true, 'the whole group is marked together');
    assert.equal(store().winner, 'white');

    store().toggleDeadGroup([4, 0]);
    assert.equal(store().deadStones?.[8][8], false);
    assert.equal(store().winner, 'black');
  });

  test('tapping does nothing during the game or on an empty point', () => {
    store().toggleDeadGroup([4, 4]);
    assert.equal(store().deadStones, null);

    endGame();
    const before = store().deadStones;
    store().toggleDeadGroup([1, 0]);
    assert.equal(store().deadStones, before);
  });

  test('undo after the count clears the dead stones', () => {
    endGame();
    store().undo();
    assert.equal(store().gameOver, false);
    assert.equal(store().deadStones, null);
  });
}
