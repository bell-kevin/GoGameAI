import React, { useCallback, useMemo } from 'react';
import { BoardSize } from '../types/game';
import Stone from './Stone';
import { useGameStore } from '../store/gameStore';

// Per board size: `floor` is the width it had on desktop before, `cap` the
// largest it grows to on a big screen.
const BOARD_SIDES: Record<number, { floor: number; cap: number }> = {
  9: { floor: 360, cap: 560 },
  13: { floor: 450, cap: 680 },
  19: { floor: 600, cap: 760 },
};

interface GameBoardProps {
  boardSize: BoardSize;
}

const GameBoard: React.FC<GameBoardProps> = ({ boardSize }) => {
  const { 
    board, 
    placeStone, 
    toggleDeadGroup,
    deadStones,
    currentTurn, 
    lastMove, 
    gameOver,
    showTerritory,
    territoryMap,
    isAiThinking,
    theme
  } = useGameStore();
  
  // The board fills the screen width on a phone, leaving a small margin, and
  // grows on a larger screen up to a cap that suits the board size. It also
  // keeps the whole board in view on a tall screen, but never shrinks below
  // the size it had on desktop before, so a short laptop screen loses nothing.
  const boardSide = useMemo(() => {
    const { floor, cap } = BOARD_SIDES[boardSize] ?? BOARD_SIDES[19];
    return `min(calc(100vw - 1.5rem), max(${floor}px, calc(100vh - 7rem)), ${cap}px)`;
  }, [boardSize]);
  
  const handlePlaceStone = useCallback((x: number, y: number) => {
    // Once the game is counted, a tap on a group marks it dead or alive
    if (gameOver && deadStones) {
      toggleDeadGroup([x, y]);
      return;
    }
    if (gameOver || isAiThinking || currentTurn !== 'black') return;
    placeStone([x, y]);
  }, [placeStone, toggleDeadGroup, deadStones, gameOver, currentTurn, isAiThinking]);
  
  const isLastMove = useCallback((x: number, y: number) => {
    return lastMove !== null && lastMove[0] === x && lastMove[1] === y;
  }, [lastMove]);
  
  // Render the board grid and stones
  const renderBoard = () => {
    const cells = [];
    
    for (let y = 0; y < boardSize; y++) {
      for (let x = 0; x < boardSize; x++) {
        const isLast = isLastMove(x, y);
        const stoneColor = board[y][x];
        const territoryColor = showTerritory && territoryMap ? territoryMap[y][x] : null;
        const isDead = !!stoneColor && !!deadStones && deadStones[y][x];
        
        // Grid lines run through the middle of each cell, so stones and
        // star points sit on the intersections. At the board's edges a
        // line stops at the middle instead of running past it.
        const lineColor = 'bg-black/60';
        const horizontalLine = {
          left: x === 0 ? '50%' : '0',
          right: x === boardSize - 1 ? '50%' : '0',
        };
        const verticalLine = {
          top: y === 0 ? '50%' : '0',
          bottom: y === boardSize - 1 ? '50%' : '0',
        };
        
        // Determine if this is a hoshi (star) point
        const isHoshi = (() => {
          if (boardSize === 9) {
            return (x === 2 && y === 2) || 
                   (x === 6 && y === 2) || 
                   (x === 2 && y === 6) || 
                   (x === 6 && y === 6) ||
                   (x === 4 && y === 4);
          } else if (boardSize === 13) {
            return (x === 3 && y === 3) || 
                   (x === 9 && y === 3) || 
                   (x === 3 && y === 9) || 
                   (x === 9 && y === 9) ||
                   (x === 6 && y === 6);
          } else {
            return (x === 3 && y === 3) || 
                   (x === 9 && y === 3) || 
                   (x === 15 && y === 3) || 
                   (x === 3 && y === 9) || 
                   (x === 9 && y === 9) || 
                   (x === 15 && y === 9) || 
                   (x === 3 && y === 15) || 
                   (x === 9 && y === 15) || 
                   (x === 15 && y === 15);
          }
        })();
        
        cells.push(
          <div 
            key={`${x}-${y}`}
            className="relative w-full h-full"
            onClick={() => handlePlaceStone(x, y)}
          >
            {/* Grid lines */}
            <div
              className={`absolute top-1/2 h-px -translate-y-1/2 pointer-events-none ${lineColor}`}
              style={horizontalLine}
            />
            <div
              className={`absolute left-1/2 w-px -translate-x-1/2 pointer-events-none ${lineColor}`}
              style={verticalLine}
            />
            
            {/* Hoshi (star) points */}
            {isHoshi && (
              <div className="absolute w-2.5 h-2.5 rounded-full bg-board-border transform -translate-x-1/2 -translate-y-1/2 top-1/2 left-1/2 pointer-events-none" />
            )}
            
            {/* Territory markers, drawn on top of dead stones too */}
            {showTerritory && territoryColor && (!stoneColor || isDead) && (
              <div 
                className={`absolute w-3 h-3 rounded-full transform -translate-x-1/2 -translate-y-1/2 top-1/2 left-1/2 opacity-60 z-20 ${
                  territoryColor === 'black' ? 'bg-stone-black' : 'bg-stone-white border border-gray-300'
                }`}
              />
            )}
            
            {/* Stones */}
            {stoneColor && (
              <Stone 
                color={stoneColor} 
                isLast={isLast}
                isDead={isDead}
                x={x}
                y={y}
                theme={theme}
              />
            )}
          </div>
        );
      }
    }
    
    return cells;
  };
  
  return (
    <div className="flex flex-col items-center">
    {/* "AI is thinking" sits above the board, so it never covers stones. The
        row keeps its height when empty, so the board doesn't jump. */}
    <div className="h-7 mb-2 flex items-center justify-center" aria-live="polite">
      {isAiThinking && (
        <p className={`text-sm px-3 py-0.5 rounded-full shadow-sm animate-pulse ${
          theme === 'dark' ? 'bg-stone-800 text-white' : 'bg-white text-accent-primary'
        }`}>
          AI is thinking...
        </p>
      )}
    </div>
    
    <div 
      className={`relative ${
        theme === 'dark' 
          ? 'bg-board-dark border-board-border' 
          : 'bg-board-light border-board-border'
      } border-4 rounded-xs shadow-lg grid`}
      style={{
        width: boardSide,
        height: boardSide,
        gridTemplateColumns: `repeat(${boardSize}, 1fr)`,
        gridTemplateRows: `repeat(${boardSize}, 1fr)`,
      }}
    >
      {renderBoard()}
      
      {/* Hover effect for black stones (player's turn) */}
      <style>{`
        @media (hover: hover) {
          div[role="button"]:hover::before {
            content: "";
            position: absolute;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            width: 85%;
            height: 85%;
            border-radius: 50%;
            background-color: rgba(0, 0, 0, 0.15);
            z-index: 5;
            pointer-events: none;
            display: ${currentTurn === 'black' && !gameOver && !isAiThinking ? 'block' : 'none'};
          }
        }

      `}</style>
      
      {/* Dim the board a little while the AI thinks */}
      {isAiThinking && (
        <div className="absolute inset-0 bg-black/10 z-10 rounded-xs" />
      )}
    </div>
    </div>
  );
};

export default GameBoard;