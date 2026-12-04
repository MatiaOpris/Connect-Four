import React from 'react';
import { ArrowLeft, Cpu, Play, ShieldAlert } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { Difficulty, GameSession } from '@shared/game-types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { DIFFICULTY_CATALOG, DIFFICULTY_LIST } from '@/lib/difficulties';
import { cn } from '@/lib/utils';

interface GameSetupScreenProps {
  activeGame: GameSession | null | undefined;
  isCreating: boolean;
  errorMessage: string | null;
  onStartGame: (difficulty: Difficulty) => Promise<void>;
}

export function GameSetupScreen({
  activeGame,
  isCreating,
  errorMessage,
  onStartGame,
}: GameSetupScreenProps) {
  const navigate = useNavigate();
  const [selected, setSelected] = React.useState<Difficulty>('hard');

  const activeHasMoves = Boolean(activeGame && activeGame.moves.length >= 1);

  const handleLaunch = async () => {
    await onStartGame(selected);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div className="flex items-center justify-between">
        <div>
          <Button variant="ghost" size="sm" onClick={() => navigate('/dashboard')} className="mb-2">
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </Button>
          <h1 className="font-display text-3xl font-bold tracking-tight">Select AI Difficulty</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Choose your opponent tier. You play first using columns A through G.
          </p>
        </div>
      </div>

      {activeHasMoves && (
        <div
          role="note"
          className="flex items-start gap-3 rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4 text-xs text-amber-200"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div className="flex-1">
            <p className="font-semibold">Active match in progress</p>
            <p className="mt-0.5 text-amber-200/85">
              Starting a new match now will forfeit your unfinished game (counted as a loss). You
              can also{' '}
              <button
                type="button"
                onClick={() => activeGame && navigate(`/game/${activeGame.id}`)}
                className="font-semibold underline"
              >
                resume your current match
              </button>
              .
            </p>
          </div>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-200"
        >
          {errorMessage}
        </div>
      )}

      <div
        role="radiogroup"
        aria-label="Computer difficulty level"
        className="grid grid-cols-1 gap-4 md:grid-cols-2"
      >
        {DIFFICULTY_LIST.map((tier) => {
          const isSelected = selected === tier.id;
          return (
            <Card
              key={tier.id}
              role="radio"
              aria-checked={isSelected}
              tabIndex={0}
              data-selected={isSelected}
              data-testid={`difficulty-card-${tier.id}`}
              onClick={() => setSelected(tier.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelected(tier.id);
                }
              }}
              className={cn(
                'relative cursor-pointer overflow-hidden p-6 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400',
                tier.borderAccentClass,
                isSelected && 'bg-slate-900/95 ring-1 ring-white/20',
              )}
            >
              <div
                aria-hidden="true"
                className={cn(
                  'pointer-events-none absolute inset-0 bg-gradient-to-br opacity-70',
                  tier.glowClass,
                )}
              />
              <div className="relative space-y-3">
                <div className="flex items-center justify-between">
                  <span
                    className={cn(
                      'rounded-full border px-3 py-0.5 text-xs font-semibold',
                      tier.badgeClass,
                    )}
                  >
                    {tier.label}
                  </span>
                  <div className="flex items-center gap-1" aria-label={`Tier ${tier.tierRating} of 4`}>
                    {[1, 2, 3, 4].map((bar) => (
                      <span
                        key={bar}
                        className={cn(
                          'h-2 w-4 rounded-sm',
                          bar <= tier.tierRating ? 'bg-amber-400' : 'bg-white/10',
                        )}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <h2 className="font-display text-lg font-semibold">{tier.tagline}</h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    {tier.description}
                  </p>
                </div>

                <div className="flex items-center gap-2 border-t border-white/10 pt-3 text-[11px] text-slate-300">
                  <Cpu className="h-3.5 w-3.5 text-amber-400" />
                  <span>{tier.algorithmSummary}</span>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      <div className="flex items-center justify-end gap-3 border-t border-white/10 pt-6">
        <Button variant="outline" onClick={() => navigate('/dashboard')} disabled={isCreating}>
          Cancel
        </Button>
        <Button
          size="lg"
          onClick={handleLaunch}
          disabled={isCreating}
          data-testid="launch-match-btn"
        >
          <Play className="h-4 w-4 fill-current" />
          {isCreating ? 'Initializing Board…' : `Start ${DIFFICULTY_CATALOG[selected].label} Match`}
        </Button>
      </div>
    </div>
  );
}
