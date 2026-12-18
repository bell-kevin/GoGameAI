import type { Coordinate, StoneColor } from '../types/game';

// Check if a stone at the given coordinate would have any liberties
export const hasLiberties = (board: StoneColor[][], coordinate: Coordinate): boolean => {
  const [x, y] = coordinate;
  const color = board[y][x];
  
  if (!color) return false; // No stone here
  
  const checked: boolean[][] = Array(board.length)
    .fill(false)
    .map(() => Array(board.length).fill(false));
  
  const hasLiberty = (x: number, y: number): boolean => {
    // Out of bounds
    if (x < 0 || y < 0 || x >= board.length || y >= board.length) return false;
    
    // Already checked
    if (checked[y][x]) return false;
    
    checked[y][x] = true;
    
    // Empty intersection = liberty
    if (board[y][x] === null) return true;
    
    // Different color = not part of the group
    if (board[y][x] !== color) return false;
    
    // Check adjacent intersections
    return hasLiberty(x + 1, y) || 
           hasLiberty(x - 1, y) || 
           hasLiberty(x, y + 1) || 
           hasLiberty(x, y - 1);
  };
  
  return hasLiberty(x, y);
};

// Get all adjacent coordinates
export const getAdjacentIntersections = (
  board: StoneColor[][], 
  [x, y]: Coordinate
): Coordinate[] => {
  const adjacent: Coordinate[] = [];
  
  if (x > 0) adjacent.push([x - 1, y]);
  if (x < board.length - 1) adjacent.push([x + 1, y]);
  if (y > 0) adjacent.push([x, y - 1]);
  if (y < board.length - 1) adjacent.push([x, y + 1]);
  
  return adjacent;
};

// Find all stones in a group
export const findGroup = (
  board: StoneColor[][], 
  start: Coordinate
): Coordinate[] => {
  const [sx, sy] = start;
  const color = board[sy][sx];
  
  if (!color) return [];
  
  const checked: boolean[][] = Array(board.length)
    .fill(false)
    .map(() => Array(board.length).fill(false));
  
  const group: Coordinate[] = [];
  
  const findGroupRecursive = (x: number, y: number) => {
    // Out of bounds
    if (x < 0 || y < 0 || x >= board.length || y >= board.length) return;
    
    // Already checked or different color
    if (checked[y][x] || board[y][x] !== color) return;
    
    checked[y][x] = true;
    group.push([x, y]);
    
    // Check adjacent intersections
    findGroupRecursive(x + 1, y);
    findGroupRecursive(x - 1, y);
    findGroupRecursive(x, y + 1);
    findGroupRecursive(x, y - 1);
  };
  
  findGroupRecursive(sx, sy);
  
  return group;
};

// Whether two boards have the same stone on every intersection
const sameBoard = (a: StoneColor[][], b: StoneColor[][]): boolean =>
  a.length === b.length && a.every((row, y) => row.every((stone, x) => stone === b[y][x]));

// Check if a move is legal.
//
// The move is played out in full first: the stone goes down and any opponent
// groups it leaves without a liberty come off. Only then can the two rules
// below be judged, because a capture is what decides both of them.
// - Suicide: the stone's own group must have a liberty once the captures are
//   gone, so a move into a surrounded point is legal exactly when it captures.
// - Ko: the board may not go back to how it stood before the opponent's last
//   move (previousBoard), so a single stone that has just captured a single
//   stone cannot be taken straight back.
export const checkLegalMove = (
  board: StoneColor[][], 
  coordinate: Coordinate, 
  color: StoneColor,
  previousBoard: StoneColor[][] | null
): boolean => {
  const [x, y] = coordinate;
  
  // Can't play outside the board or on a stone
  if (!color || x < 0 || y < 0 || x >= board.length || y >= board.length || board[y][x] !== null) {
    return false;
  }
  
  // Play the move out: place the stone, then remove what it captures
  const newBoard = board.map(row => [...row]);
  newBoard[y][x] = color;
  for (const [cx, cy] of findCaptures(newBoard, coordinate, color)) {
    newBoard[cy][cx] = null;
  }
  
  // Suicide: the stone's group would have no liberties even after capturing
  if (!hasLiberties(newBoard, coordinate)) {
    return false;
  }
  
  // Ko: the move may not repeat the position before the opponent's last move
  if (previousBoard && sameBoard(newBoard, previousBoard)) {
    return false;
  }
  
  return true;
};

// Find stones that would be captured by a move
export const findCaptures = (
  board: StoneColor[][], 
  coordinate: Coordinate, 
  color: StoneColor
): Coordinate[] => {
  const captures: Coordinate[] = [];
  const oppositeColor = color === 'black' ? 'white' : 'black';
  
  // Check each adjacent group of the opposite color
  const adjacent = getAdjacentIntersections(board, coordinate);
  
  for (const [ax, ay] of adjacent) {
    if (board[ay][ax] === oppositeColor) {
      const group = findGroup(board, [ax, ay]);
      
      let hasLiberties = false;
      
      for (const [gx, gy] of group) {
        const groupAdjacent = getAdjacentIntersections(board, [gx, gy]);
        
        for (const [gadx, gady] of groupAdjacent) {
          if (board[gady][gadx] === null) {
            hasLiberties = true;
            break;
          }
        }
        
        if (hasLiberties) break;
      }
      
      if (!hasLiberties) {
        // This group is captured
        captures.push(...group);
      }
    }
  }
  
  return captures;
};

// Get all empty intersections on the board
export const getEmptyIntersections = (board: StoneColor[][]): Coordinate[] => {
  const empty: Coordinate[] = [];
  
  for (let y = 0; y < board.length; y++) {
    for (let x = 0; x < board.length; x++) {
      if (board[y][x] === null) {
        empty.push([x, y]);
      }
    }
  }
  
  return empty;
};

// Calculate territory.
//
// Each connected region of empty points is looked at as a whole: it is a
// side's territory only when every stone bordering it is that side's. A
// region that touches both colours, or no stones at all, is neutral (dame).
export const calculateTerritory = (board: StoneColor[][]) => {
  const size = board.length;
  
  // Create a territory map
  const territory: StoneColor[][] = Array(size)
    .fill(null)
    .map(() => Array(size).fill(null));
  
  // Create a visited map
  const visited: boolean[][] = Array(size)
    .fill(false)
    .map(() => Array(size).fill(false));
  
  // Count of territory points
  let blackTerritory = 0;
  let whiteTerritory = 0;
  
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (board[y][x] !== null || visited[y][x]) continue;
      
      // Collect the whole empty region and the colours of the stones around it
      const points: Coordinate[] = [];
      const borders = new Set<StoneColor>();
      const stack: Coordinate[] = [[x, y]];
      visited[y][x] = true;
      
      while (stack.length > 0) {
        const point = stack.pop()!;
        points.push(point);
        
        for (const [nx, ny] of getAdjacentIntersections(board, point)) {
          const stone = board[ny][nx];
          if (stone !== null) {
            borders.add(stone);
          } else if (!visited[ny][nx]) {
            visited[ny][nx] = true;
            stack.push([nx, ny]);
          }
        }
      }
      
      // Only a region bordered by one colour alone belongs to that colour
      if (borders.size !== 1) continue;
      const owner = borders.has('black') ? 'black' : 'white';
      
      for (const [px, py] of points) {
        territory[py][px] = owner;
      }
      if (owner === 'black') blackTerritory += points.length;
      else whiteTerritory += points.length;
    }
  }
  
  return {
    black: blackTerritory,
    white: whiteTerritory,
    map: territory
  };
};

// Komi: the points White gets for moving second. The half point means a game
// can't end in a tie.
export const KOMI = 7.5;

// Score the board with Chinese (area) rules: each side counts its stones on
// the board plus the empty points it alone surrounds, and White adds komi.
// Captures aren't added separately, because a capture already shows up as
// stones gone from the board and the space they leave behind. Stones marked
// in `dead` are taken off first, so their points go to the side that
// surrounds them.
export const scoreGame = (
  position: StoneColor[][],
  komi: number = KOMI,
  dead: boolean[][] | null = null,
) => {
  const board = dead
    ? position.map((row, y) => row.map((stone, x) => (dead[y][x] ? null : stone)))
    : position;
  const territory = calculateTerritory(board);
  
  let blackStones = 0;
  let whiteStones = 0;
  for (const row of board) {
    for (const stone of row) {
      if (stone === 'black') blackStones++;
      else if (stone === 'white') whiteStones++;
    }
  }
  
  // Stones taken off as dead, shown so the count can be checked
  let blackDead = 0;
  let whiteDead = 0;
  if (dead) {
    position.forEach((row, y) => row.forEach((stone, x) => {
      if (!dead[y][x]) return;
      if (stone === 'black') blackDead++;
      else if (stone === 'white') whiteDead++;
    }));
  }
  
  const blackTotal = blackStones + territory.black;
  const whiteTotal = whiteStones + territory.white + komi;
  
  return {
    black: { stones: blackStones, territory: territory.black, dead: blackDead, total: blackTotal },
    white: { stones: whiteStones, territory: territory.white, dead: whiteDead, komi, total: whiteTotal },
    winner: (blackTotal > whiteTotal ? 'black' : whiteTotal > blackTotal ? 'white' : null) as StoneColor,
    map: territory.map,
  };
};
