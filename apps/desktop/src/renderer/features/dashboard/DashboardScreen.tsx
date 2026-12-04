import {
  ArrowRight,
  Award,
  Flame,
  Gamepad2,
  Minus,
  Play,
  ShieldAlert,
  Swords,
  Trophy,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { GameSession, UserStatistics } from '@shared/game-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { DIFFICULTY_CATALOG, DIFFICULTY_LIST } from '@/lib/difficulties';
import { cn, formatDateTime, formatPercentage } from '@/lib/utils';

interface DashboardScreenProps {
  username: string;
  stats: UserStatistics | undefined;
  recentGames: GameSession[] | undefined;
  activeGame: GameSession | null | undefined;
  isLoading: boolean;
}

export function getMatchResultPresentation(game: GameSession): {
  label: string;
  variant: 'success' | 'danger' | 'secondary' | 'warning';
} {
  if (game.status === 'in_progress') {
    return { label: 'In Progress', variant: 'warning' };
  }
  if (game.status === 'abandoned') {
    return { label: 'Forfeit (Loss)', variant: 'danger' };
  }
  if (game.result === 'user_win') {
    return { label: 'Victory', variant: 'success' };
  }
  if (game.result === 'computer_win') {
    return { label: 'Defeat', variant: 'danger' };
  }
  return { label: 'Draw', variant: 'secondary' };
}

export function DashboardScreen({
  username,
  stats,
  recentGames,
  activeGame,
  isLoading,
}: DashboardScreenProps) {
  const navigate = useNavigate();

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-white/15 bg-gradient-to-br from-slate-900 via-indigo-950/70 to-slate-950 p-8 shadow-arcade">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-amber-400/10 blur-3xl"
        />
        <div className="relative flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="space-y-2">
            <Badge variant="default">Player Command Center</Badge>
            <h1 className="font-display text-3xl font-bold tracking-tight">
              Welcome back, <span className="text-amber-300">{username}</span>
            </h1>
            <p className="max-w-xl text-sm text-muted-foreground">
              Step up to the 7×6 grid against four authoritative AI difficulty tiers. Every move and
              outcome is verified and recorded to your career profile.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {activeGame && (
              <Button
                variant="secondary"
                size="lg"
                onClick={() => navigate(`/game/${activeGame.id}`)}
              >
                <Swords className="h-4 w-4 text-emerald-400" />
                Resume {DIFFICULTY_CATALOG[activeGame.difficulty].label} Match
              </Button>
            )}
            <Button size="lg" onClick={() => navigate('/setup')} data-testid="dashboard-play-btn">
              <Play className="h-4 w-4 fill-current" />
              Play Connect Four
            </Button>
          </div>
        </div>
      </section>

      {/* Top 5 KPI Stat Cards */}
      <section aria-label="Career summary metrics" className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        {isLoading || !stats ? (
          Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-28" />)
        ) : (
          <>
            <MetricCard
              label="Games Played"
              value={String(stats.totalGames)}
              icon={<Gamepad2 className="h-4 w-4 text-sky-400" />}
            />
            <MetricCard
              label="Total Wins"
              value={String(stats.wins)}
              icon={<Trophy className="h-4 w-4 text-emerald-400" />}
              accentClass="text-emerald-300"
            />
            <MetricCard
              label="Total Losses"
              value={String(stats.losses)}
              subtext={stats.forfeits > 0 ? `Includes ${stats.forfeits} forfeit(s)` : undefined}
              icon={<ShieldAlert className="h-4 w-4 text-rose-400" />}
              accentClass="text-rose-300"
            />
            <MetricCard
              label="Total Draws"
              value={String(stats.draws)}
              icon={<Minus className="h-4 w-4 text-slate-300" />}
            />
            <MetricCard
              label="Win Rate"
              value={formatPercentage(stats.winRate)}
              icon={<Flame className="h-4 w-4 text-amber-400" />}
              accentClass="text-amber-300"
            />
          </>
        )}
      </section>

      {/* Difficulty Breakdown + Recent History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Performance by Difficulty</CardTitle>
              <CardDescription>Win/loss record across all four AI tiers</CardDescription>
            </div>
            <Award className="h-5 w-5 text-amber-400" />
          </CardHeader>
          <CardContent className="space-y-4">
            {isLoading || !stats ? (
              Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16" />)
            ) : (
              DIFFICULTY_LIST.map((meta) => {
                const d = stats.byDifficulty[meta.id];
                return (
                  <div
                    key={meta.id}
                    className="rounded-xl border border-white/10 bg-slate-950/50 p-4"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={cn(
                            'rounded-md border px-2.5 py-0.5 text-xs font-semibold',
                            meta.badgeClass,
                          )}
                        >
                          {meta.label}
                        </span>
                        <span className="font-mono text-xs text-muted-foreground">
                          {d.played} {d.played === 1 ? 'match' : 'matches'}
                        </span>
                      </div>
                      <div className="flex items-center gap-4 font-mono text-xs">
                        <span className="text-emerald-300">{d.wins}W</span>
                        <span className="text-rose-300">{d.losses}L</span>
                        <span className="text-slate-300">{d.draws}D</span>
                        <span className="w-14 text-right font-semibold text-amber-200">
                          {formatPercentage(d.winRate)}
                        </span>
                      </div>
                    </div>
                    <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-500"
                        style={{ width: `${Math.min(100, Math.max(0, d.winRate))}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Matches</CardTitle>
              <CardDescription>Latest completed and forfeited games</CardDescription>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate('/statistics')}>
              Full History
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </CardHeader>
          <CardContent>
            {isLoading || !recentGames ? (
              <div className="space-y-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-14" />
                ))}
              </div>
            ) : recentGames.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/15 p-8 text-center">
                <p className="text-sm font-medium text-foreground">No matches recorded yet</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Start your first game to populate your match log.
                </p>
                <Button size="sm" className="mt-4" onClick={() => navigate('/setup')}>
                  Start First Match
                </Button>
              </div>
            ) : (
              <ul className="space-y-2.5">
                {recentGames.slice(0, 6).map((game) => {
                  const outcome = getMatchResultPresentation(game);
                  const diffMeta = DIFFICULTY_CATALOG[game.difficulty];
                  return (
                    <li
                      key={game.id}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-950/50 px-3.5 py-2.5"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <Badge variant={outcome.variant}>{outcome.label}</Badge>
                          <span
                            className={cn(
                              'rounded border px-1.5 py-0.5 text-[11px] font-medium',
                              diffMeta.badgeClass,
                            )}
                          >
                            {diffMeta.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {formatDateTime(game.completedAt ?? game.startedAt)} · {game.moves.length}{' '}
                          plies
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  subtext,
  icon,
  accentClass,
}: {
  label: string;
  value: string;
  subtext?: string;
  icon: React.ReactNode;
  accentClass?: string;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
        {icon}
      </div>
      <p className={cn('mt-3 font-mono text-2xl font-bold tracking-tight', accentClass)}>{value}</p>
      {subtext && <p className="mt-1 text-[11px] text-muted-foreground">{subtext}</p>}
    </Card>
  );
}
