import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readAhead } from '../src/utils/playout.ts';
import { generateAiMove } from '../src/utils/aiPlayer.ts';
import type { Coordinate, StoneColor } from '../src/types/game.ts';

const empty = (size: number): StoneColor[][] =>
  Array.from({ length: size }, () => Array<StoneColor>(size).fill(null));

test('reading ahead picks one of its candidates within its time', () => {
  const candidates: Coordinate[] = [[2, 2], [6, 6], [4, 4]];
  const started = Date.now();
  const choice = readAhead(empty(9), candidates, 7.5, 150);
  assert.ok(candidates.some(([x, y]) => x === choice[0] && y === choice[1]));
  assert.ok(Date.now() - started < 1000);
});

test('Very hard answers on a 19x19 board in about its time budget', () => {
  const position = empty(19);
  position[3][3] = 'black';
  const started = Date.now();
  const move = generateAiMove(position, null, 'very-hard', 19);
  assert.ok(move);
  assert.ok(Date.now() - started < 2000);
});
