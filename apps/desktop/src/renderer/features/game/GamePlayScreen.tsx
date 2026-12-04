import React from 'react';
import {
  ArrowLeft,
  Bot,
  Loader2,
  RotateCcw,
  Trophy,
  User as UserIcon,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { BoardGrid, CellValue, Difficulty, GameSession } from '@shared/game-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ConnectFourBoard } from '@/features/game/ConnectFourBoard';
import { DIFFICULTY_CATALOG } from '@/lib/difficulties';
import { cn } from '@/lib/utils';
import { useSettingsStore } from '@/stores/settings-store';

const COL_NAMES = ['A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;

interface GamePlayScreenProps {
  session: GameSession;
  isSubmittingMove: boolean;
  isRestarting: boolean;
  moveError: string | null;
  onPlayColumn: (columnOneBased: number) => Promise<void>;
  onRestartMatch: (difficulty: Difficulty) => Promise<void>;
}

function applyOptimisticDisc(board: BoardGrid, colOneBased: number): BoardGrid {
  const next = board.map((row) => [...row]) as BoardGrid;
  const c = colOneBased - 1;
  for (let r = 5; r >= 0; r--) {
    if (next[r]?.[c] === 0) {
      next[r]![c] = 1 as CellValue;
      break;
    }
  }
  return next;
}

export function GamePlayScreen({
  session,
  isSubmittingMove,
  isRestarting,
  moveError,
  onPlayColumn,
  onRestartMatch,
}: GamePlayScreenProps) {
  const navigate = useNavigate();
  const { confirmBeforeRestart, discPalette } = useSettingsStore();
  const [optimisticCol, setOptimisticCol] = React.useState<number | null>(null);
  const [confirmRestartOpen, setConfirmRestartOpen] = React.useState(false);
  const [gameOverModalDismissed, setGameOverModalDismissed] = React.useState(false);

  React.useEffect(() => {
    setGameOverModalDismissed(false);
  }, [session.id, session.status]);

  const diffMeta = DIFFICULTY_CATALOG[session.difficulty];
  const isFinished = session.status !== 'in_progress';
  const lastMove = session.moves.length > 0 ? session.moves[session.moves.length - 1]! : null;

  const displayedBoard = React.useMemo(() => {
    if (isSubmittingMove && optimisticCol !== null && session.status === 'in_progress') {
      return applyOptimisticDisc(session.board, optimisticCol);
    }
    return session.board;
  }, [isSubmittingMove, optimisticCol, session.board, session.status]);

  const handleSelectColumn = async (columnOneBased: number) => {
    if (isFinished || isSubmittingMove) return;
    setOptimisticCol(columnOneBased);
    try {
      await onPlayColumn(columnOneBased);
    } finally {
      setOptimisticCol(null);
    }
  };

  const triggerRestart = async () => {
    if (!isFinished && session.moves.length >= 1 && confirmBeforeRestart) {
      setConfirmRestartOpen(true);
      return;
    }
    await onRestartMatch(session.difficulty);
  };

  const confirmAndForfeitRestart = async () => {
    setConfirmRestartOpen(false);
    await onRestartMatch(session.difficulty);
  };

  const outcomeHeading =
    session.status === 'abandoned'
      ? 'Match Forfeited'
      : session.result === 'user_win'
        ? 'Victory! Four in a Row!'
        : session.result === 'computer_win'
          ? 'Computer Wins'
          : 'Draw — Full Board';

  const outcomeSubtitle =
    session.status === 'abandoned'
      ? 'This match was abandoned and recorded as a forfeit.'
      : session.result === 'user_win'
        ? `You outmaneuvered the ${diffMeta.label} opponent in ${session.moves.length} plies.`
        : session.result === 'computer_win'
          ? `The ${diffMeta.label} opponent connected four in ${session.moves.length} plies.`
          : 'All 42 slots were filled without either side aligning four pieces.';

  return (
    <div className="space-y-6">
      {/* Top Action & Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => navigate('/dashboard')}>
            <ArrowLeft className="h-4 w-4" />
            Dashboard
          </Button>
          <span
            className={cn(
              'rounded-full border px-3 py-1 text-xs font-semibold',
              diffMeta.badgeClass,
            )}
          >
            Opponent: {diffMeta.label}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="secondary"
            size="sm"
            disabled={isSubmittingMove || isRestarting}
            onClick={() => void triggerRestart()}
            data-testid="restart-game-btn"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {isRestarting ? 'Restarting…' : 'Restart Game'}
          </Button>
        </div>
      </div>

      {moveError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-200"
        >
          {moveError}
        </div>
      )}

      {/* Main Arena Layout */}
      <div className="grid grid-cols-1 items-start gap-8 xl:grid-cols-12">
        {/* Left / Center Board Stage */}
        <div className="flex flex-col items-center space-y-4 xl:col-span-8">
          {/* Live Turn / Game-Over Status Pill */}
          <div
            data-testid="turn-indicator"
            className="flex w-full max-w-xl items-center justify-between rounded-2xl border border-white/10 bg-card/90 px-5 py-3.5 shadow-arcade"
          >
            <div className="flex items-center gap-3">
              {isFinished ? (
                <Trophy className="h-5 w-5 text-amber-400" />
              ) : isSubmittingMove ? (
                <Loader2 className="h-5 w-5 animate-spin text-rose-400" />
              ) : (
                <span
                  className={cn(
                    'h-3.5 w-3.5 rounded-full',
                    discPalette === 'colorblind' ? 'bg-sky-400' : 'bg-amber-400',
                  )}
                />
              )}
              <div>
                <p className="font-display text-sm font-semibold">
                  {isFinished
                    ? outcomeHeading
                    : isSubmittingMove
                      ? `${diffMeta.label} AI is calculating move…`
                      : 'Your Turn — Select a Column (A–G or keys 1–7)'}
                </p>
                <p className="text-xs text-muted-foreground">
                  {isFinished ? outcomeSubtitle : `Ply ${session.moves.length + 1} of 42`}
                </p>
              </div>
            </div>

            {isFinished && (
              <Badge
                variant={
                  session.result === 'user_win'
                    ? 'success'
                    : session.result === 'draw'
                      ? 'secondary'
                      : 'danger'
                }
              >
                Game Over
              </Badge>
            )}
          </div>

          <ConnectFourBoard
            board={displayedBoard}
            winningCells={session.winningCells}
            interactive={!isFinished}
            isBusy={isSubmittingMove || isRestarting}
            lastMove={lastMove}
            onSelectColumn={(col) => void handleSelectColumn(col)}
          />
        </div>

        {/* Right Match Telemetry & Move Log */}
        <div className="space-y-4 xl:col-span-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Contenders</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-950/60 p-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      'h-4 w-4 rounded-full',
                      discPalette === 'colorblind' ? 'bg-sky-400' : 'bg-amber-400',
                    )}
                  />
                  <span className="text-sm font-medium">You (Player 1)</span>
                </div>
                <UserIcon className="h-4 w-4 text-muted-foreground" />
              </div>

              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-950/60 p-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      'h-4 w-4 rounded-full',
                      discPalette === 'colorblind' ? 'bg-orange-500' : 'bg-rose-500',
                    )}
                  />
                  <span className="text-sm font-medium">Computer ({diffMeta.label})</span>
                </div>
                <Bot className="h-4 w-4 text-muted-foreground" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Move Log</CardTitle>
                <span className="font-mono text-xs text-muted-foreground">
                  {session.moves.length} moves
                </span>
              </div>
            </CardHeader>
            <CardContent>
              {session.moves.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  Drop a piece in any column to begin the match.
                </p>
              ) : (
                <ol className="max-h-72 space-y-1.5 overflow-y-auto pr-1 font-mono text-xs">
                  {session.moves.map((m) => (
                    <li
                      key={m.ply}
                      className="flex items-center justify-between rounded-lg bg-slate-950/60 px-3 py-1.5"
                    >
                      <span className="text-muted-foreground">#{m.ply}</span>
                      <span className={m.player === 1 ? 'text-amber-300' : 'text-rose-300'}>
                        {m.player === 1 ? 'You' : 'AI'}
                      </span>
                      <span className="font-semibold text-foreground">
                        {COL_NAMES[m.column - 1]}
                        {m.row}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Confirm Forfeit Before Restart Dialog */}
      <Dialog open={confirmRestartOpen} onOpenChange={setConfirmRestartOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Forfeit and restart match?</DialogTitle>
            <DialogDescription>
              Restarting a match after moves have been played records the current game as a forfeit
              (counted as a loss in your statistics).
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmRestartOpen(false)}>
              Keep Playing
            </Button>
            <Button variant="destructive" onClick={() => void confirmAndForfeitRestart()}>
              Forfeit &amp; Start New Game
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Game Over Modal */}
      <Dialog
        open={isFinished && !gameOverModalDismissed}
        onOpenChange={(open) => {
          if (!open) setGameOverModalDismissed(true);
        }}
      >
        <DialogContent data-testid="game-over-dialog">
          <DialogHeader>
            <DialogTitle>{outcomeHeading}</DialogTitle>
            <DialogDescription>{outcomeSubtitle}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => navigate('/dashboard')}>
              Return to Dashboard
            </Button>
            <Button onClick={() => void onRestartMatch(session.difficulty)}>
              <RotateCcw className="h-4 w-4" />
              Play Again ({diffMeta.label})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
