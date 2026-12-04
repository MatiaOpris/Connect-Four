import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import type { BoardGrid, WinningCell } from '@shared/game-types';
import { cn } from '@/lib/utils';
import { useSettingsStore } from '@/stores/settings-store';

const COLUMN_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;

export interface ConnectFourBoardProps {
  board: BoardGrid;
  winningCells: WinningCell[];
  interactive: boolean;
  isBusy: boolean;
  lastMove?: { row: number; column: number; player: 1 | 2 } | null;
  onSelectColumn: (columnOneBased: number) => void;
}

export function ConnectFourBoard({
  board,
  winningCells,
  interactive,
  isBusy,
  lastMove,
  onSelectColumn,
}: ConnectFourBoardProps) {
  const [hoveredCol, setHoveredCol] = React.useState<number | null>(null);
  const { discPalette, animationSpeed, reducedMotion } = useSettingsStore();
  const osReducedMotion = useReducedMotion();
  const skipSpring = reducedMotion || Boolean(osReducedMotion) || animationSpeed === 'instant';

  const canPlayColumn = React.useCallback(
    (colZeroBased: number): boolean => {
      if (!interactive || isBusy) return false;
      return board[0]?.[colZeroBased] === 0;
    },
    [board, interactive, isBusy],
  );

  // Keyboard controls: 1-7 to drop directly, ArrowLeft/ArrowRight + Enter/Space
  React.useEffect(() => {
    if (!interactive || isBusy) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
        return;
      }
      if (event.key >= '1' && event.key <= '7') {
        const colIdx = Number(event.key) - 1;
        if (canPlayColumn(colIdx)) {
          event.preventDefault();
          onSelectColumn(colIdx + 1);
        }
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setHoveredCol((prev) => (prev === null ? 3 : (prev + 6) % 7));
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        setHoveredCol((prev) => (prev === null ? 3 : (prev + 1) % 7));
      } else if ((event.key === 'Enter' || event.key === ' ') && hoveredCol !== null) {
        if (canPlayColumn(hoveredCol)) {
          event.preventDefault();
          onSelectColumn(hoveredCol + 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canPlayColumn, hoveredCol, interactive, isBusy, onSelectColumn]);

  const winningSet = React.useMemo(
    () => new Set(winningCells.map((w) => `${w.row}:${w.col}`)),
    [winningCells],
  );

  const playerDiscClass =
    discPalette === 'colorblind'
      ? 'bg-gradient-to-br from-sky-300 via-sky-400 to-blue-600 shadow-[0_0_20px_rgba(56,189,248,0.45)]'
      : 'bg-gradient-to-br from-amber-300 via-amber-400 to-amber-600 shadow-[0_0_20px_rgba(245,158,11,0.45)]';

  const computerDiscClass =
    discPalette === 'colorblind'
      ? 'bg-gradient-to-br from-orange-400 via-red-500 to-rose-700 shadow-[0_0_20px_rgba(249,115,22,0.45)]'
      : 'bg-gradient-to-br from-rose-400 via-rose-500 to-pink-700 shadow-[0_0_20px_rgba(244,63,94,0.45)]';

  const springStiffness = animationSpeed === 'fast' ? 520 : 340;
  const springDamping = animationSpeed === 'fast' ? 30 : 24;

  return (
    <div className="select-none">
      {/* Column Selection Strip + Hover Ghost Preview */}
      <div
        role="group"
        aria-label="Connect Four columns"
        className="mb-3 grid grid-cols-7 gap-2.5 px-4"
      >
        {COLUMN_LETTERS.map((letter, colIdx) => {
          const playable = canPlayColumn(colIdx);
          const isHovered = hoveredCol === colIdx && playable;
          return (
            <button
              key={letter}
              type="button"
              data-testid={`column-btn-${colIdx + 1}`}
              aria-label={`Drop piece in column ${letter} (${colIdx + 1})`}
              disabled={!playable}
              onMouseEnter={() => setHoveredCol(colIdx)}
              onMouseLeave={() => setHoveredCol((prev) => (prev === colIdx ? null : prev))}
              onFocus={() => setHoveredCol(colIdx)}
              onClick={() => playable && onSelectColumn(colIdx + 1)}
              className={cn(
                'group relative flex h-12 flex-col items-center justify-center rounded-xl border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400',
                playable
                  ? 'cursor-pointer border-white/10 bg-white/[0.03] hover:border-amber-400/50 hover:bg-amber-400/10'
                  : 'cursor-not-allowed border-transparent bg-white/[0.01] opacity-40',
              )}
            >
              <span className="font-mono text-xs font-semibold tracking-wider text-muted-foreground group-hover:text-amber-200">
                {letter}
              </span>
              {isHovered && (
                <span
                  aria-hidden="true"
                  className={cn(
                    'mt-1 h-2.5 w-2.5 rounded-full',
                    discPalette === 'colorblind' ? 'bg-sky-400' : 'bg-amber-400',
                  )}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Tactile Midnight Arcade Board Frame */}
      <div
        role="grid"
        aria-label="Connect Four 7 by 6 game board"
        className="relative rounded-3xl border border-white/15 bg-gradient-to-b from-slate-900/95 via-indigo-950/85 to-slate-950 p-4 shadow-arcade"
      >
        <div className="grid grid-cols-7 gap-2.5 sm:gap-3">
          {board.map((rowValues, rowIdx) =>
            rowValues.map((cell, colIdx) => {
              const playable = canPlayColumn(colIdx);
              const isWinningCell = winningSet.has(`${rowIdx}:${colIdx}`);
              const isColHighlighted = hoveredCol === colIdx && playable;
              const isLastMove =
                lastMove?.row === rowIdx + 1 && lastMove?.column === colIdx + 1;

              return (
                <button
                  key={`${rowIdx}-${colIdx}`}
                  type="button"
                  role="gridcell"
                  data-testid={`cell-${rowIdx}-${colIdx}`}
                  data-cell-value={cell}
                  data-winning={isWinningCell ? 'true' : 'false'}
                  aria-label={`Row ${rowIdx + 1}, Column ${COLUMN_LETTERS[colIdx]}: ${
                    cell === 1 ? 'Your piece' : cell === 2 ? 'Computer piece' : 'Empty'
                  }`}
                  disabled={!playable}
                  onMouseEnter={() => setHoveredCol(colIdx)}
                  onMouseLeave={() => setHoveredCol((prev) => (prev === colIdx ? null : prev))}
                  onClick={() => playable && onSelectColumn(colIdx + 1)}
                  className={cn(
                    'relative aspect-square w-12 rounded-full border p-1 transition-colors sm:w-14 md:w-16',
                    'border-slate-800/90 bg-slate-950/90 shadow-[inset_0_4px_10px_rgba(0,0,0,0.85)]',
                    isColHighlighted && 'border-amber-400/40 bg-slate-900/90',
                    playable ? 'cursor-pointer' : 'cursor-default',
                  )}
                >
                  {cell !== 0 && (
                    <motion.div
                      key={`disc-${rowIdx}-${colIdx}-${cell}`}
                      initial={
                        skipSpring
                          ? { opacity: 1, y: 0, scale: 1 }
                          : { y: -((rowIdx + 1) * 58), opacity: 0.9, scale: 0.96 }
                      }
                      animate={{ y: 0, opacity: 1, scale: 1 }}
                      transition={
                        skipSpring
                          ? { duration: 0 }
                          : {
                              type: 'spring',
                              stiffness: springStiffness,
                              damping: springDamping,
                              mass: 0.85,
                            }
                      }
                      className={cn(
                        'relative h-full w-full rounded-full',
                        cell === 1 ? playerDiscClass : computerDiscClass,
                        isWinningCell &&
                          'ring-4 ring-white shadow-[0_0_28px_rgba(255,255,255,0.85)]',
                      )}
                    >
                      {/* Inner specular bevel */}
                      <span
                        aria-hidden="true"
                        className="absolute inset-1.5 rounded-full border border-white/30 bg-gradient-to-b from-white/25 to-transparent"
                      />
                      {isLastMove && !isWinningCell && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 m-auto h-2 w-2 rounded-full bg-white/90"
                        />
                      )}
                    </motion.div>
                  )}
                </button>
              );
            }),
          )}
        </div>
      </div>

      {/* Screen-reader live region announcing turns */}
      <div aria-live="polite" className="sr-only">
        {lastMove
          ? `${lastMove.player === 1 ? 'You' : 'Computer'} played column ${
              COLUMN_LETTERS[lastMove.column - 1]
            }, row ${lastMove.row}.`
          : 'Board ready.'}
      </div>
    </div>
  );
}
