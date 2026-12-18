import { create } from 'zustand';
import type { BoardSize, Coordinate, Difficulty, GameState, Move, Snapshot, StoneColor } from '../types/game.ts';
import { checkLegalMove, findCaptures, findGroup, calculateTerritory, scoreGame, KOMI } from '../utils/gameLogic.ts';
import { estimateDeadStones } from '../utils/playout.ts';
import { generateAiMove } from '../utils/aiPlayer.ts';

const createEmptyBoard = (size: BoardSize): StoneColor[][] => {
  return Array(size).fill(null).map(() => Array(size).fill(null));
};

const cloneBoard = (board: StoneColor[][]): StoneColor[][] => {
  return board.map(row => [...row]);
};


// Start in the theme the device asks for, so a phone in dark mode gets the
// game's own dark theme instead of the browser repainting the light one.
function prefersDarkTheme(): boolean {
  return typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
}

const initialState: GameState = {
  board: createEmptyBoard(19),
  currentTurn: 'black',
  blackCaptures: 0,
  whiteCaptures: 0,
  previousBoard: null,
  previousTwoBoard: null,
  moveHistory: [],
  gameOver: false,
  winner: null,
  lastMove: null,
  boardSize: 19,
  difficulty: 'easy',
  showTerritory: false,
  territoryMap: null,
  isAiThinking: false,
  showTutorial: false,
  tutorialStep: 0,
  theme: prefersDarkTheme() ? 'dark' : 'light',
  aiTimeoutId: null,
  undoStack: [],
  deadStones: null
};

const tutorialSteps = [
  "Welcome to Go! Let's learn how to play. Click 'Next' to continue.",
  "You'll play as Black, and the AI will play as White. Click on any intersection to place a stone.",
  "The goal is to surround territory and capture opponent's stones. Stones are captured when they have no empty spaces (liberties) adjacent to them.",
  "You can pass your turn if you don't want to make a move. Two consecutive passes end the game.",
  "The game is scored with Chinese rules: your stones on the board plus the empty points you surround. White gets 7.5 points of komi for moving second.",
  "Let's start playing! Try placing your first stone near the center of the board."
];

interface StoreActions {
  placeStone: (coordinate: Coordinate) => void;
  resetGame: (size?: BoardSize) => void;
  passTurn: () => void;
  undo: () => void;
  toggleDeadGroup: (coordinate: Coordinate) => void;
  resign: () => void;
  setDifficulty: (difficulty: Difficulty) => void;
  toggleTerritoryView: () => void;
  setBoardSize: (size: BoardSize) => void;
  nextTutorialStep: () => void;
  previousTutorialStep: () => void;
  closeTutorial: () => void;
  toggleTheme: () => void;
}

type Store = GameState & StoreActions;
type Get = () => Store;
type Set = (partial: Partial<Store>) => void;

// Remember the position before a player's move, so Undo can return to it
const takeSnapshot = (state: GameState): Snapshot => ({
  board: state.board,
  currentTurn: state.currentTurn,
  blackCaptures: state.blackCaptures,
  whiteCaptures: state.whiteCaptures,
  previousBoard: state.previousBoard,
  previousTwoBoard: state.previousTwoBoard,
  moveHistory: state.moveHistory,
  lastMove: state.lastMove,
});

const otherColor = (color: StoneColor): StoneColor => (color === 'black' ? 'white' : 'black');

// Play one move for either side: a stone at `coordinate`, or a pass when it
// is null. Two passes in a row end the game and count it.
const playMove = (get: Get, set: Set, color: StoneColor, coordinate: Coordinate | null) => {
  const state = get();
  
  if (coordinate === null) {
    const moveHistory = [...state.moveHistory, { color, coordinate: null, captures: 0 }];
    const lastTwo = moveHistory.slice(-2);
    
    // A pass clears ko: the next move is judged against the board as it
    // stands, which no move can recreate.
    set({
      currentTurn: otherColor(color),
      moveHistory,
      lastMove: null,
      previousTwoBoard: state.previousBoard,
      previousBoard: state.board,
    });
    
    if (lastTwo.length === 2 && lastTwo.every(move => move.coordinate === null)) {
      endByScore(get, set);
    }
    return;
  }
  
  const [x, y] = coordinate;
  const newBoard = cloneBoard(state.board);
  newBoard[y][x] = color;
  
  const captures = findCaptures(newBoard, coordinate, color);
  captures.forEach(([cx, cy]) => {
    newBoard[cy][cx] = null;
  });
  
  const move: Move = { color, coordinate, captures: captures.length };
  
  set({
    board: newBoard,
    currentTurn: otherColor(color),
    blackCaptures: state.blackCaptures + (color === 'black' ? captures.length : 0),
    whiteCaptures: state.whiteCaptures + (color === 'white' ? captures.length : 0),
    previousTwoBoard: state.previousBoard,
    previousBoard: state.board,
    moveHistory: [...state.moveHistory, move],
    lastMove: coordinate,
  });
};

// End the game after two passes and count it with area scoring, taking off
// the stones that can't escape being captured
const endByScore = (get: Get, set: Set) => {
  const state = get();
  const deadStones = estimateDeadStones(state.board);
  const score = scoreGame(state.board, KOMI, deadStones);
  
  if (state.aiTimeoutId) {
    clearTimeout(state.aiTimeoutId);
  }
  
  set({
    gameOver: true,
    winner: score.winner,
    territoryMap: score.map,
    showTerritory: true,
    deadStones,
    isAiThinking: false,
    aiTimeoutId: null,
  });
};

// Hard and Very hard spend their own time reading ahead, so they wait less first
const aiDelay = (difficulty: Difficulty) =>
  difficulty === 'hard' || difficulty === 'very-hard' ? 300 : 1000;

// Let the AI (White) answer after a short pause, so its move doesn't land the
// instant the player's does.
const scheduleAiTurn = (get: Get, set: Set) => {
  const aiTimeoutId = setTimeout(() => {
    const state = get();
    if (state.gameOver || state.currentTurn !== 'white') return;
    
    // The AI passes once nothing on the board is worth playing, so after the
    // player passes it passes back only when the game is really over
    const aiMove = generateAiMove(state.board, state.previousBoard, state.difficulty, state.boardSize);
    
    set({ isAiThinking: false, aiTimeoutId: null });
    playMove(get, set, 'white', aiMove);
  }, aiDelay(get().difficulty)) as unknown as number;
  
  set({ isAiThinking: true, aiTimeoutId });
};

export const useGameStore = create<Store>((set, get) => ({
  ...initialState,
  
  placeStone: (coordinate: Coordinate) => {
    const state = get();
    
    if (state.gameOver || state.isAiThinking) return;
    
    // Player can only play as black
    if (state.currentTurn !== 'black') return;
    
    // Check if the move is legal
    if (!checkLegalMove(state.board, coordinate, state.currentTurn, state.previousBoard)) {
      return;
    }
    
    set({ undoStack: [...state.undoStack, takeSnapshot(state)] });
    playMove(get, set, 'black', coordinate);
    
    // Advance tutorial if active
    const newTutorialStep = state.showTutorial ? state.tutorialStep + 1 : state.tutorialStep;
    set({
      tutorialStep: newTutorialStep,
      showTutorial: state.showTutorial && newTutorialStep < tutorialSteps.length,
    });
    
    scheduleAiTurn(get, set);
  },
  
  passTurn: () => {
    const state = get();
    
    if (state.gameOver || state.isAiThinking || state.currentTurn !== 'black') return;
    
    set({ undoStack: [...state.undoStack, takeSnapshot(state)] });
    playMove(get, set, 'black', null);
    
    // Unless that pass ended the game, the AI answers it
    if (!get().gameOver) {
      scheduleAiTurn(get, set);
    }
  },
  
  // Take back the player's last move and the AI's answer to it. This also
  // reopens a game that two passes (or a resignation) ended.
  undo: () => {
    const state = get();
    if (state.isAiThinking || state.undoStack.length === 0) return;
    
    const snapshot = state.undoStack[state.undoStack.length - 1];
    set({
      ...snapshot,
      undoStack: state.undoStack.slice(0, -1),
      gameOver: false,
      winner: null,
      showTerritory: false,
      territoryMap: null,
      deadStones: null,
    });
  },
  
  // After the count, tapping a group marks it dead or alive again if the
  // guess was wrong, and the score follows
  toggleDeadGroup: (coordinate: Coordinate) => {
    const state = get();
    if (!state.gameOver || !state.deadStones) return;
    const [x, y] = coordinate;
    if (!state.board[y][x]) return;
    
    const markDead = !state.deadStones[y][x];
    const deadStones = state.deadStones.map(row => [...row]);
    for (const [gx, gy] of findGroup(state.board, coordinate)) {
      deadStones[gy][gx] = markDead;
    }
    const score = scoreGame(state.board, KOMI, deadStones);
    set({ deadStones, winner: score.winner, territoryMap: score.map, showTerritory: true });
  },
  
  resign: () => {
    const state = get();
    if (state.aiTimeoutId) {
      clearTimeout(state.aiTimeoutId);
    }
    set({ 
      gameOver: true, 
      winner: 'white', // Player (black) resigns, so white (AI) wins
      isAiThinking: false,
      aiTimeoutId: null
    });
  },
  
  resetGame: (size = 19) => {
    const state = get();
    if (state.aiTimeoutId) {
      clearTimeout(state.aiTimeoutId);
    }
    const showTutorial = state.difficulty === 'very-easy';
    
    set({
      ...initialState,
      board: createEmptyBoard(size),
      boardSize: size,
      difficulty: state.difficulty, // Keep the current difficulty
      theme: state.theme, // Keep the current theme
      showTutorial,
      tutorialStep: showTutorial ? 0 : -1,
      aiTimeoutId: null
    });
  },
  
  setDifficulty: (difficulty: Difficulty) => {
    const state = get();
    if (state.aiTimeoutId) {
      clearTimeout(state.aiTimeoutId);
    }
    const showTutorial = difficulty === 'very-easy';
    set({ 
      difficulty,
      showTutorial,
      tutorialStep: showTutorial ? 0 : -1,
      aiTimeoutId: null
    });
    get().resetGame(get().boardSize);
  },
  
  nextTutorialStep: () => {
    const state = get();
    const newStep = state.tutorialStep + 1;
    set({
      tutorialStep: newStep,
      showTutorial: newStep < tutorialSteps.length
    });
  },
  
  previousTutorialStep: () => {
    const state = get();
    if (state.tutorialStep > 0) {
      set({
        tutorialStep: state.tutorialStep - 1,
        showTutorial: true
      });
    }
  },
  
  closeTutorial: () => {
    set({
      showTutorial: false,
      tutorialStep: -1
    });
  },
  
  toggleTheme: () => {
    const state = get();
    const newTheme = state.theme === 'light' ? 'dark' : 'light';
    set({ theme: newTheme });
    
    // Update document class for dark mode
    if (newTheme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  },
  
  toggleTerritoryView: () => {
    const state = get();
    
    if (!state.territoryMap) {
      const territory = calculateTerritory(state.board);
      set({
        showTerritory: !state.showTerritory,
        territoryMap: territory.map
      });
    } else {
      set({ showTerritory: !state.showTerritory });
    }
  },
  
  setBoardSize: (size: BoardSize) => {
    const state = get();
    if (state.aiTimeoutId) {
      clearTimeout(state.aiTimeoutId);
    }
    set({
      ...initialState,
      board: createEmptyBoard(size),
      boardSize: size,
      difficulty: state.difficulty, // Keep the current difficulty
      theme: state.theme, // Keep the current theme
      aiTimeoutId: null
    });
  }
}));