import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateTerritory } from '../src/utils/gameLogic.ts';
import type { StoneColor } from '../src/types/game.ts';

/** Builds a board from rows of B (black), W (white) and . (empty). */
const board = (...rows: string[]): StoneColor[][] =>
  rows.map((row) => [...row].map((c) => (c === 'B' ? 'black' : c === 'W' ? 'white' : null)));

test('an empty region surrounded by one colour is its territory', () => {
  const result = calculateTerritory(board(
    '..B..',
    '..B..',
    'BBB..',
    'WWWWW',
    '.....',
  ));
  // The 2x2 corner is Black's and the bottom row is White's. The top-right
  // region touches both colours, so it belongs to neither.
  assert.equal(result.black, 4);
  assert.equal(result.white, 5);
});

test('a region that touches both colours is neutral, however it is shaped', () => {
  const result = calculateTerritory(board(
    '...B.',
    '...B.',
    'BBBB.',
    '.....',
    'WWWWW',
  ));
  // Only the six points in the top-left corner are Black's. The L-shaped region
  // down the right side and along the middle row touches White too.
  assert.equal(result.black, 6);
  assert.equal(result.white, 0);
  assert.equal(result.map[3][0], null);
  assert.equal(result.map[0][4], null);
});

test('an empty board is all neutral', () => {
  const result = calculateTerritory(board('.....', '.....', '.....', '.....', '.....'));
  assert.equal(result.black, 0);
  assert.equal(result.white, 0);
});

test('the map marks each territory point with its owner', () => {
  const result = calculateTerritory(board(
    '.B...',
    'B....',
    '.....',
    '....W',
    '...W.',
  ));
  assert.equal(result.map[0][0], 'black');
  assert.equal(result.map[4][4], 'white');
  assert.equal(result.map[2][2], null);
});
