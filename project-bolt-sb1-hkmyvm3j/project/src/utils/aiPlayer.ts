import type { BoardSize, Coordinate, Difficulty, StoneColor } from '../types/game.ts';
import { KOMI, checkLegalMove, findCaptures, findGroup, getAdjacentIntersections, getEmptyIntersections } from './gameLogic.ts';
import { readAhead } from './playout.ts';

// How far Hard and Very hard read ahead: how many of the best-rated moves they
// test with random games, and for how long.
const READ_AHEAD = {
  hard: { candidates: 5, budgetMs: 300 },
  'very-hard': { candidates: 8, budgetMs: 700 },
} as const;

// Prioritize corners and edges for openings
const getStrategicPoints = (boardSize: BoardSize): Coordinate[] => {
  const points: Coordinate[] = [];
  const edgeDistance = boardSize === 19 ? 3 : boardSize === 13 ? 2 : 2;
  
  // Corner star points (hoshi)
  points.push([edgeDistance, edgeDistance]);
  points.push([boardSize - edgeDistance - 1, edgeDistance]);
  points.push([edgeDistance, boardSize - edgeDistance - 1]);
  points.push([boardSize - edgeDistance - 1, boardSize - edgeDistance - 1]);
  
  // Side star points
  if (boardSize >= 13) {
    const mid = Math.floor(boardSize / 2);
    points.push([mid, edgeDistance]);
    points.push([mid, boardSize - edgeDistance - 1]);
    points.push([edgeDistance, mid]);
    points.push([boardSize - edgeDistance - 1, mid]);
    
    // Center point
    if (boardSize === 19) {
      points.push([mid, mid]);
    }
  }
  
  return points;
};

// Calculate a simple "influence map" based on stone positions
const calculateInfluenceMap = (board: StoneColor[][]): { black: number[][], white: number[][] } => {
  const size = board.length;
  const blackInfluence: number[][] = Array(size).fill(0).map(() => Array(size).fill(0));
  const whiteInfluence: number[][] = Array(size).fill(0).map(() => Array(size).fill(0));
  
  // Function to add influence from a stone
  const addInfluence = (map: number[][], x: number, y: number, strength: number) => {
    const radius = 3; // How far the influence extends
    
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        
        // Skip out of bounds
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        
        // Calculate distance-based influence
        const distance = Math.sqrt(dx * dx + dy * dy);
        if (distance <= radius) {
          const influence = Math.max(0, strength * (1 - distance / radius));
          map[ny][nx] += influence;
        }
      }
    }
  };
  
  // Add influence for each stone
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x] === 'black') {
        addInfluence(blackInfluence, x, y, 1.0);
      } else if (board[y][x] === 'white') {
        addInfluence(whiteInfluence, x, y, 1.0);
      }
    }
  }
  
  return { black: blackInfluence, white: whiteInfluence };
};

// Find groups with few liberties (in atari or close to it)
const findWeakGroups = (board: StoneColor[][], color: StoneColor): Coordinate[] => {
  const size = board.length;
  const visited: boolean[][] = Array(size).fill(false).map(() => Array(size).fill(false));
  const weakPoints: Coordinate[] = [];
  
  // Find all groups of the given color
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x] === color && !visited[y][x]) {
        const group = findGroup(board, [x, y]);
        
        // Mark all stones in the group as visited
        group.forEach(([gx, gy]) => {
          visited[gy][gx] = true;
        });
        
        // Count liberties of the group
        const liberties = new Set<string>();
        
        group.forEach(([gx, gy]) => {
          const adjacent = getAdjacentIntersections(board, [gx, gy]);
          
          adjacent.forEach(([ax, ay]) => {
            if (board[ay][ax] === null) {
              liberties.add(`${ax},${ay}`);
            }
          });
        });
        
        // If the group has few liberties, add its liberty points as weak points
        if (liberties.size <= 2) {
          Array.from(liberties).forEach(lib => {
            const [lx, ly] = lib.split(',').map(Number);
            weakPoints.push([lx, ly]);
          });
        }
      }
    }
  }
  
  return weakPoints;
};

// Rate a move based on various heuristics
const rateMove = (
  board: StoneColor[][], 
  coordinate: Coordinate, 
  color: StoneColor,
  influence: { black: number[][], white: number[][] },
  strategicPoints: Coordinate[]
): number => {
  const [x, y] = coordinate;
  const size = board.length;
  let score = 0;
  
  // Avoid edges on larger boards for opening moves
  const moveCount = board.flat().filter(cell => cell !== null).length;
  const isOpening = moveCount < 12;
  
  if (isOpening && (x <= 1 || y <= 1 || x >= size - 2 || y >= size - 2)) {
    score -= 5;
  }
  
  // Prefer strategic points in the opening
  if (isOpening) {
    const isStrategic = strategicPoints.some(([sx, sy]) => sx === x && sy === y);
    if (isStrategic) {
      score += 10;
    }
  }
  
  // Consider influence maps
  const blackInfluence = influence.black[y][x];
  const whiteInfluence = influence.white[y][x];
  
  // If we're black, we want more black influence than white, and vice versa
  if (color === 'black') {
    score += (blackInfluence - whiteInfluence) * 3;
  } else {
    score += (whiteInfluence - blackInfluence) * 3;
  }
  
  // Avoid totally dominated areas of opponent
  const opponentInfluence = color === 'black' ? whiteInfluence : blackInfluence;
  const ourInfluence = color === 'black' ? blackInfluence : whiteInfluence;
  
  if (opponentInfluence > 2 * ourInfluence + 1) {
    score -= 8;
  }
  
  // Don't spend moves deep inside an area that is already ours
  if (ourInfluence > 2 * opponentInfluence + 1) {
    score -= 8;
  }
  
  // Check if the move captures opponent stones
  const testBoard = board.map(row => [...row]);
  testBoard[y][x] = color;
  
  // Check if this move puts opponent groups in atari
  const opponentColor = color === 'black' ? 'white' : 'black';
  const adjacent = getAdjacentIntersections(board, coordinate);
  
  for (const [ax, ay] of adjacent) {
    if (board[ay][ax] === opponentColor) {
      const group = findGroup(board, [ax, ay]);
      
      // Count liberties of the group after our move
      const liberties = new Set<string>();
      
      group.forEach(([gx, gy]) => {
        const groupAdjacent = getAdjacentIntersections(board, [gx, gy]);
        
        groupAdjacent.forEach(([gadx, gady]) => {
          // Skip the point where we're placing our stone
          if (gadx === x && gady === y) return;
          
          if (board[gady][gadx] === null) {
            liberties.add(`${gadx},${gady}`);
          }
        });
      });
      
      // If the group would have only one liberty, this is a good move
      if (liberties.size === 1) {
        score += 15 + group.length * 2; // More points for larger groups
      } else if (liberties.size === 2) {
        score += 5; // Still good to reduce liberties
      }
    }
  }
  
  // Prefer connecting our stones
  let connectsOurStones = false;
  for (const [ax, ay] of adjacent) {
    if (board[ay][ax] === color) {
      connectsOurStones = true;
      score += 5;
      break;
    }
  }
  
  // Extra points for forming good shape (diagonal connections, etc.)
  if (connectsOurStones) {
    const diagonals: Coordinate[] = [
      [x - 1, y - 1], [x + 1, y - 1], 
      [x - 1, y + 1], [x + 1, y + 1]
    ];
    
    for (const [dx, dy] of diagonals) {
      if (dx >= 0 && dy >= 0 && dx < size && dy < size && board[dy][dx] === color) {
        score += 3; // Diagonal connections are good for eyes
      }
    }
  }
  
  return score;
};

// The empty region each point belongs to: who alone borders it (null when
// both sides or neither do) and how many points it has.
const getRegions = (board: StoneColor[][]) => {
  const size = board.length;
  const regionOf: ({ owner: StoneColor, size: number } | null)[][] =
    Array(size).fill(null).map(() => Array(size).fill(null));
  
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x] !== null || regionOf[y][x]) continue;
      
      const points: Coordinate[] = [];
      const borders = new Set<StoneColor>();
      const seen = new Set<string>([`${x},${y}`]);
      const stack: Coordinate[] = [[x, y]];
      
      while (stack.length > 0) {
        const point = stack.pop()!;
        points.push(point);
        for (const [nx, ny] of getAdjacentIntersections(board, point)) {
          const stone = board[ny][nx];
          if (stone !== null) {
            borders.add(stone);
          } else if (!seen.has(`${nx},${ny}`)) {
            seen.add(`${nx},${ny}`);
            stack.push([nx, ny]);
          }
        }
      }
      
      const info = {
        owner: borders.size === 1 ? [...borders][0] : null,
        size: points.length,
      };
      for (const [px, py] of points) regionOf[py][px] = info;
    }
  }
  
  return regionOf;
};

// Liberties of the group standing on `point`
const countLiberties = (board: StoneColor[][], point: Coordinate): number => {
  const liberties = new Set<string>();
  for (const stone of findGroup(board, point)) {
    for (const [ax, ay] of getAdjacentIntersections(board, stone)) {
      if (board[ay][ax] === null) liberties.add(`${ax},${ay}`);
    }
  }
  return liberties.size;
};

// Whether a point is one of `color`'s own eyes: every neighbour is its stone,
// and so are enough of the diagonals that the opponent can't break the eye.
// Filling one of these never helps and usually kills the group around it.
const isOwnEye = (board: StoneColor[][], [x, y]: Coordinate, color: StoneColor): boolean => {
  const size = board.length;
  if (getAdjacentIntersections(board, [x, y]).some(([ax, ay]) => board[ay][ax] !== color)) {
    return false;
  }
  
  const diagonals: Coordinate[] = [[x - 1, y - 1], [x + 1, y - 1], [x - 1, y + 1], [x + 1, y + 1]];
  const onBoard = diagonals.filter(([dx, dy]) => dx >= 0 && dy >= 0 && dx < size && dy < size);
  const opponentDiagonals = onBoard.filter(([dx, dy]) => board[dy][dx] !== null && board[dy][dx] !== color).length;
  
  // In the middle the eye survives one opponent diagonal; on the edge, none
  return onBoard.length === 4 ? opponentDiagonals <= 1 : opponentDiagonals === 0;
};

// What a move does in the fight right around it
const readTactics = (board: StoneColor[][], move: Coordinate, color: StoneColor) => {
  const [x, y] = move;
  const after = board.map(row => [...row]);
  after[y][x] = color;
  const captures = findCaptures(after, move, color);
  for (const [cx, cy] of captures) after[cy][cx] = null;
  
  // Own groups next to the move that were in atari and now have room
  let saved = 0;
  for (const point of getAdjacentIntersections(board, move)) {
    const [ax, ay] = point;
    if (board[ay][ax] === color && countLiberties(board, point) === 1) {
      saved = Math.max(saved, findGroup(board, point).length);
    }
  }
  
  const liberties = countLiberties(after, move);
  const groupSize = findGroup(after, move).length;
  
  return {
    captures: captures.length,
    saved: liberties >= 2 ? saved : 0,
    // A move that leaves its own group one liberty, without taking anything, can be captured next turn
    selfAtari: liberties === 1 && captures.length === 0 ? groupSize : 0,
  };
};

// Generate a move for the AI based on difficulty. Returns null to pass, which
// it does once every point left is settled: its own eyes and territory, or
// small pockets of the opponent's where nothing can live.
export const generateAiMove = (
  board: StoneColor[][], 
  previousBoard: StoneColor[][] | null,
  difficulty: Difficulty,
  boardSize: BoardSize
): Coordinate | null => {
  const color: StoneColor = 'white'; // AI plays as white
  const opponent: StoneColor = 'black';
  const emptyPoints = getEmptyIntersections(board);
  
  if (emptyPoints.length === 0) return null;
  
  // Legal moves, never counting the AI's own eyes
  const legalMoves = emptyPoints.filter(coord =>
    checkLegalMove(board, coord, color, previousBoard) && !isOwnEye(board, coord, color)
  );
  
  if (legalMoves.length === 0) return null;
  
  // Keep only moves that still matter: ones that win or save stones, or that
  // land where the territory isn't settled yet
  const regions = getRegions(board);
  const tactics = new Map(legalMoves.map(move => [move, readTactics(board, move, color)]));
  const worthPlaying = legalMoves.filter(move => {
    const t = tactics.get(move)!;
    if (t.captures > 0 || t.saved > 0) return true;
    const region = regions[move[1]][move[0]];
    if (!region || region.owner === null) return true;
    if (region.owner === color) return false;
    return region.size >= 6; // room enough in the opponent's area to try for life
  });
  
  if (worthPlaying.length === 0) return null;
  
  // Very easy: pick a random move that still matters
  if (difficulty === 'very-easy') {
    return worthPlaying[Math.floor(Math.random() * worthPlaying.length)];
  }
  
  // Get strategic points (corners, sides, center)
  const strategicPoints = getStrategicPoints(boardSize);
  
  // Calculate influence map
  const influence = calculateInfluenceMap(board);
  
  // Find weak groups
  const opponentWeakGroups = findWeakGroups(board, opponent);
  
  // Rate each move
  const ratedMoves = worthPlaying.map(move => {
    let baseScore = rateMove(board, move, color, influence, strategicPoints);
    const t = tactics.get(move)!;
    
    // Taking stones and saving our own come first
    if (t.captures > 0) baseScore += 30 + t.captures * 6;
    if (t.saved > 0) baseScore += 25 + t.saved * 4;
    
    // Never walk into atari for nothing
    if (t.selfAtari > 0) baseScore -= 60 + t.selfAtari * 5;
    
    // Pressing on the opponent's weak groups is worth something too
    if (opponentWeakGroups.some(([wx, wy]) => wx === move[0] && wy === move[1])) {
      baseScore += 10;
    }
    
    return { move, score: baseScore };
  });
  
  ratedMoves.sort((a, b) => b.score - a.score);
  
  // For easy difficulty: 60% random, 40% best move
  if (difficulty === 'easy') {
    if (Math.random() < 0.6) {
      return worthPlaying[Math.floor(Math.random() * worthPlaying.length)];
    }
    return ratedMoves[0].move;
  }
  
  // For medium difficulty: pick randomly among top 40% moves
  if (difficulty === 'medium') {
    const topMoves = ratedMoves.slice(0, Math.max(1, Math.floor(ratedMoves.length * 0.4)));
    return topMoves[Math.floor(Math.random() * topMoves.length)].move;
  }
  
  // Hard and Very hard: take or save stones straight away, otherwise read
  // ahead among the best few moves that don't walk into atari
  const best = ratedMoves[0];
  const bestTactics = tactics.get(best.move)!;
  if (bestTactics.captures > 0 || bestTactics.saved > 0) {
    return best.move;
  }
  
  const { candidates: count, budgetMs } = READ_AHEAD[difficulty];
  const candidates = ratedMoves
    .filter(({ move }) => tactics.get(move)!.selfAtari === 0)
    .slice(0, count)
    .map(({ move }) => move);
  
  if (candidates.length <= 1) {
    return candidates[0] ?? best.move;
  }
  
  return readAhead(board, candidates, KOMI, budgetMs);
};
