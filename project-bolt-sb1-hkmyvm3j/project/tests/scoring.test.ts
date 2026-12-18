import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KOMI, scoreGame } from '../src/utils/gameLogic.ts';
import type { StoneColor } from '../src/types/game.ts';

/** Builds a board from rows of B (black), W (white) and . (empty). */
const board = (...rows: string[]): StoneColor[][] =>
  rows.map((row) => [...row].map((c) => (c === 'B' ? 'black' : c === 'W' ? 'white' : null)));

test('komi is 7.5, so a game cannot end in a tie', () => {
  assert.equal(KOMI, 7.5);
});

test('each side scores its stones plus the empty points it surrounds', () => {
  // Black: 5 stones and 10 points of territory. White: 5 stones and 5 points.
  const score = scoreGame(board(
    '..B.W',
    '..B.W',
    '..B.W',
    '..B.W',
    '..B.W',
  ));
  assert.deepEqual(score.black, { stones: 5, territory: 10, dead: 0, total: 15 });
  assert.deepEqual(score.white, { stones: 5, territory: 0, dead: 0, komi: 7.5, total: 12.5 });
  assert.equal(score.winner, 'black');
});

test('the shared column between the two walls is neutral', () => {
  const score = scoreGame(board(
    'B.W',
    'B.W',
    'B.W',
  ));
  assert.equal(score.black.territory, 0);
  assert.equal(score.white.territory, 0);
  assert.equal(score.map[0][1], null);
});

test('komi decides a board split evenly', () => {
  const score = scoreGame(board(
    '.B.W.',
    '.B.W.',
    '.B.W.',
    '.B.W.',
    '.B.W.',
  ));
  assert.equal(score.black.total, 10);
  assert.equal(score.white.total, 17.5);
  assert.equal(score.winner, 'white');
});
