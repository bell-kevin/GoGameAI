import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkLegalMove } from '../src/utils/gameLogic.ts';
import type { StoneColor } from '../src/types/game.ts';

/** Builds a board from rows of B (black), W (white) and . (empty). */
const board = (...rows: string[]): StoneColor[][] =>
  rows.map((row) => [...row].map((c) => (c === 'B' ? 'black' : c === 'W' ? 'white' : null)));

// A ko shape. Black's stone at (2,1) sits in White's mouth, and White has
// just taken it by playing at (1,1).
const beforeWhiteCaptured = board(
  '.BW..',
  'B.BW.',
  '.BW..',
  '.....',
  '.....',
);
const afterWhiteCaptured = board(
  '.BW..',
  'BW.W.',
  '.BW..',
  '.....',
  '.....',
);

test('a stone that has just captured in a ko cannot be taken straight back', () => {
  assert.equal(checkLegalMove(afterWhiteCaptured, [2, 1], 'black', beforeWhiteCaptured), false);
});

test('the ko can be retaken once the board has changed elsewhere', () => {
  // Black played elsewhere and White answered, so the last position is new.
  const later = afterWhiteCaptured.map((row) => [...row]);
  later[4][4] = 'black';
  const afterWhiteAnswered = later.map((row) => [...row]);
  afterWhiteAnswered[4][0] = 'white';
  assert.equal(checkLegalMove(afterWhiteAnswered, [2, 1], 'black', later), true);
});

test('the first capture in a ko is legal', () => {
  const beforeBlackPlayed = beforeWhiteCaptured.map((row) => [...row]);
  beforeBlackPlayed[1][2] = null;
  assert.equal(checkLegalMove(beforeWhiteCaptured, [1, 1], 'white', beforeBlackPlayed), true);
});

test('a move with no liberties that captures nothing is suicide', () => {
  const b = board(
    '.W...',
    'W....',
    '.....',
    '.....',
    '.....',
  );
  assert.equal(checkLegalMove(b, [0, 0], 'black', null), false);
});

test('a move with no liberties is legal when it captures', () => {
  // (0,0) is surrounded by White, but it is also the last liberty of both
  // White stones, so Black playing there takes them off.
  const b = board(
    '.WB..',
    'WB...',
    'B....',
    '.....',
    '.....',
  );
  assert.equal(checkLegalMove(b, [0, 0], 'black', null), true);
});

test('a group that fills its own last liberty is suicide', () => {
  const b = board(
    'BB.W.',
    'WWWW.',
    '.....',
    '.....',
    '.....',
  );
  assert.equal(checkLegalMove(b, [2, 0], 'black', null), false);
});

test('occupied and off-board points are not legal', () => {
  const b = board('B....', '.....', '.....', '.....', '.....');
  assert.equal(checkLegalMove(b, [0, 0], 'white', null), false);
  assert.equal(checkLegalMove(b, [5, 0], 'white', null), false);
  assert.equal(checkLegalMove(b, [-1, 2], 'white', null), false);
});
