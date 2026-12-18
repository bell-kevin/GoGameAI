import type { Coordinate, StoneColor } from '../types/game.ts';

// Fast random games ("playouts") for reading ahead. The board is a flat array
// of numbers so thousands of moves can be played in a few hundred
// milliseconds, which the slower board helpers in gameLogic.ts can't do.

const EMPTY = 0;
const BLACK = 1;
const WHITE = 2;
type Colour = typeof BLACK | typeof WHITE;

const toColour = (color: StoneColor): Colour => (color === 'black' ? BLACK : WHITE);

class FastBoard {
  readonly size: number;
  readonly cells: Int8Array;
  readonly neighbours: number[][];
  readonly diagonals: number[][];
  ko = -1;
  private mark: Int32Array;
  private stamp = 0;

  constructor(size: number, cells?: Int8Array, neighbours?: number[][], diagonals?: number[][]) {
    this.size = size;
    this.cells = cells ? cells.slice() : new Int8Array(size * size);
    this.mark = new Int32Array(size * size);
    if (neighbours && diagonals) {
      this.neighbours = neighbours;
      this.diagonals = diagonals;
      return;
    }
    this.neighbours = [];
    this.diagonals = [];
    for (let p = 0; p < size * size; p++) {
      const x = p % size;
      const y = (p - x) / size;
      const n: number[] = [];
      if (x > 0) n.push(p - 1);
      if (x < size - 1) n.push(p + 1);
      if (y > 0) n.push(p - size);
      if (y < size - 1) n.push(p + size);
      this.neighbours.push(n);
      const d: number[] = [];
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        if (x + dx >= 0 && x + dx < size && y + dy >= 0 && y + dy < size) d.push(p + dx + dy * size);
      }
      this.diagonals.push(d);
    }
  }

  static from(board: StoneColor[][]): FastBoard {
    const fast = new FastBoard(board.length);
    board.forEach((row, y) => row.forEach((stone, x) => {
      if (stone) fast.cells[y * board.length + x] = toColour(stone);
    }));
    return fast;
  }

  clone(): FastBoard {
    const copy = new FastBoard(this.size, this.cells, this.neighbours, this.diagonals);
    copy.ko = this.ko;
    return copy;
  }

  // The group standing on p, and whether it has a liberty
  private group(p: number): { stones: number[], free: boolean } {
    const colour = this.cells[p];
    const stamp = ++this.stamp;
    const stones = [p];
    let free = false;
    this.mark[p] = stamp;
    for (let i = 0; i < stones.length; i++) {
      for (const n of this.neighbours[stones[i]]) {
        if (this.mark[n] === stamp) continue;
        const c = this.cells[n];
        if (c === EMPTY) {
          free = true;
        } else if (c === colour) {
          this.mark[n] = stamp;
          stones.push(n);
        }
      }
    }
    return { stones, free };
  }

  // Play a stone, taking what it captures. Returns false, changing nothing,
  // for an occupied point, the ko point or suicide.
  play(p: number, colour: Colour): boolean {
    if (this.cells[p] !== EMPTY || p === this.ko) return false;
    this.cells[p] = colour;
    const opponent = colour === BLACK ? WHITE : BLACK;
    let captured = 0;
    let lastCaptured = -1;
    for (const n of this.neighbours[p]) {
      if (this.cells[n] !== opponent) continue;
      const { stones, free } = this.group(n);
      if (free) continue;
      for (const s of stones) this.cells[s] = EMPTY;
      captured += stones.length;
      lastCaptured = stones[0];
    }
    if (captured === 0 && !this.group(p).free) {
      this.cells[p] = EMPTY;
      return false;
    }
    // A lone stone that took a lone stone and now sits in atari makes a ko
    const alone = this.neighbours[p].every(n => this.cells[n] === opponent || n === lastCaptured);
    this.ko = captured === 1 && alone ? lastCaptured : -1;
    return true;
  }

  // A point every neighbour of which is `colour`, with too few opponent
  // diagonals to break it: filling it would only hurt its own side
  isEye(p: number, colour: Colour): boolean {
    if (this.neighbours[p].some(n => this.cells[n] !== colour)) return false;
    let enemy = 0;
    for (const d of this.diagonals[p]) {
      if (this.cells[d] !== EMPTY && this.cells[d] !== colour) enemy++;
    }
    return this.diagonals[p].length === 4 ? enemy <= 1 : enemy === 0;
  }

  // Area score: stones plus empty points next only to that colour's stones
  // (in a finished playout the empty points left are single eyes)
  areaMargin(komi: number): number {
    let black = 0;
    let white = komi;
    for (let p = 0; p < this.cells.length; p++) {
      const c = this.cells[p];
      if (c === BLACK) black++;
      else if (c === WHITE) white++;
      else {
        const around = this.neighbours[p].map(n => this.cells[n]);
        if (around.every(n => n === BLACK)) black++;
        else if (around.every(n => n === WHITE)) white++;
      }
    }
    return white - black;
  }
}

// Play random moves, never into a side's own eyes, until both pass. Returns
// White's area margin with komi (positive means White won).
const playout = (start: FastBoard, toMove: Colour, komi: number): number => {
  const board = start.clone();
  const points = board.cells.length;
  const limit = points * 3;
  let colour = toMove;
  let passes = 0;
  const empties: number[] = [];

  for (let moves = 0; moves < limit && passes < 2; moves++) {
    empties.length = 0;
    for (let p = 0; p < points; p++) if (board.cells[p] === EMPTY) empties.push(p);
    let played = false;
    while (empties.length > 0) {
      const i = Math.floor(Math.random() * empties.length);
      const p = empties[i];
      empties[i] = empties[empties.length - 1];
      empties.pop();
      if (!board.isEye(p, colour) && board.play(p, colour)) {
        played = true;
        break;
      }
    }
    passes = played ? 0 : passes + 1;
    if (!played) board.ko = -1;
    colour = colour === BLACK ? WHITE : BLACK;
  }

  return board.areaMargin(komi);
};

// Read ahead for White: play each candidate, then as many random games from
// it as the time allows, and pick the candidate that wins most often. The
// candidates come in the heuristic's order, which breaks ties.
export const readAhead = (
  board: StoneColor[][],
  candidates: Coordinate[],
  komi: number,
  budgetMs: number,
): Coordinate => {
  const start = FastBoard.from(board);
  const size = board.length;
  const after = candidates.map(([x, y]) => {
    const next = start.clone();
    next.play(y * size + x, WHITE);
    return next;
  });
  const wins = candidates.map(() => 0);
  const games = candidates.map(() => 0);

  const deadline = Date.now() + budgetMs;
  do {
    for (let i = 0; i < candidates.length; i++) {
      if (playout(after[i], BLACK, komi) > 0) wins[i]++;
      games[i]++;
    }
  } while (Date.now() < deadline);

  let best = 0;
  for (let i = 1; i < candidates.length; i++) {
    if (wins[i] / games[i] > wins[best] / games[best]) best = i;
  }
  return candidates[best];
};
