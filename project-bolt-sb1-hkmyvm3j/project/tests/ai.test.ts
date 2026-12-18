import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateAiMove } from '../src/utils/aiPlayer.ts';
import type { StoneColor } from '../src/types/game.ts';

/** Builds a board from rows of B (black), W (white) and . (empty). */
const board = (...rows: string[]): StoneColor[][] =>
  rows.map((row) => [...row].map((c) => (c === 'B' ? 'black' : c === 'W' ? 'white' : null)));

// The AI plays White. Very hard always takes its best move, so it is the one
// these tests pin down.
const move = (b: StoneColor[][]) => generateAiMove(b, null, 'very-hard', 9);

test('it takes a stone that is in atari', () => {
  assert.deepEqual(move(board(
    '.........',
    '.........',
    '....W....',
    '...WBW...',
    '.........',
    '.........',
    '.........',
    '.........',
    '.........',
  )), [4, 4]);
});

test('it rescues its own stone from atari', () => {
  assert.deepEqual(move(board(
    '.........',
    '.........',
    '....B....',
    '...BWB...',
    '.........',
    '.........',
    '.........',
    '.........',
    '.........',
  )), [4, 4]);
});

test('it does not fill its own eyes, and passes once only they are left', () => {
  // White's group has two eyes in the corner. Black's points are suicide for White.
  assert.equal(move(board(
    '.W.WB',
    'WWWWB',
    'BBBBB',
    'B.BBB',
    'BBB.B',
  )), null);
});

test('it does not play into atari when it gains nothing', () => {
  // (4,3) would leave the new stone with a single liberty
  const choice = move(board(
    '.........',
    '.........',
    '....B....',
    '...B.B...',
    '.........',
    '.........',
    '.........',
    '.........',
    '.........',
  ));
  assert.notDeepEqual(choice, [4, 3]);
});

test('it passes when only settled territory is left', () => {
  // The top left is White's, and Black's pockets are too small to live in
  assert.equal(move(board(
    '..WB.',
    '..WB.',
    'WWWB.',
    'BBBBB',
    'BBBB.',
  )), null);
});
