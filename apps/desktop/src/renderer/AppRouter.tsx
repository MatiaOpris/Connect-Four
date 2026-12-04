import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import type { Difficulty, GameSession } from '@shared/game-types';
import { AppShell } from '@/components/layout/AppShell';
import { AuthScreen, type AuthViewMode } from '@/features/auth/AuthScreen';
import { DashboardScreen } from '@/features/dashboard/DashboardScreen';
import { GamePlayScreen } from '@/features/game/GamePlayScreen';
import { GameSetupScreen } from '@/features/game/GameSetupScreen';
import { ProfileSettingsScreen } from '@/features/profile/ProfileSettingsScreen';
import { StatisticsScreen } from '@/features/statistics/StatisticsScreen';
import { type AuthSessionUser, useGateway } from '@/lib/backend-types';

export function AppRoutes() {
  const gateway = useGateway();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [authReady, setAuthReady] = React.useState(false);
  const [user, setUser] = React.useState<AuthSessionUser | null>(null);
  const [authMode, setAuthMode] = React.useState<AuthViewMode>('signin');

  React.useEffect(() => {
    let mounted = true;
    gateway.auth
      .getCurrentUser()
      .then((u) => {
        if (mounted) {
          setUser(u);
          setAuthReady(true);
        }
      })
      .catch(() => {
        if (mounted) {
          setUser(null);
          setAuthReady(true);
        }
      });

    const unsubscribeAuth = gateway.auth.onAuthStateChange((event, nextUser) => {
      setUser(nextUser);
      if (event === 'PASSWORD_RECOVERY') {
        setAuthMode('reset-password');
        navigate('/auth');
      } else if (event === 'SIGNED_OUT') {
        queryClient.clear();
        navigate('/auth');
      }
    });

    const unsubscribeDeepLink = window.secureStore?.onAuthCallback((payload) => {
      if (payload.code) {
        void gateway.auth
          .exchangeAuthCode(payload.code)
          .then((u) => {
            setUser(u);
            if (payload.type === 'recovery') {
              setAuthMode('reset-password');
              navigate('/auth');
            } else {
              toast.success('Email verified and signed in.');
              navigate('/dashboard');
            }
          })
          .catch((err: unknown) => {
            toast.error(err instanceof Error ? err.message : 'Unable to complete sign-in link');
          });
      }
    });

    return () => {
      mounted = false;
      unsubscribeAuth();
      unsubscribeDeepLink?.();
    };
  }, [gateway.auth, navigate, queryClient]);

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-foreground">
        <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
      </div>
    );
  }

  if (!user) {
    return (
      <Routes>
        <Route
          path="/auth"
          element={
            <AuthScreen
              initialMode={authMode}
              onAuthenticated={() => {
                void gateway.auth.getCurrentUser().then((u) => {
                  setUser(u);
                  navigate('/dashboard');
                });
              }}
            />
          }
        />
        <Route path="*" element={<Navigate to="/auth" replace />} />
      </Routes>
    );
  }

  return <AuthenticatedWorkspace user={user} authMode={authMode} />;
}

function AuthenticatedWorkspace({
  user,
  authMode,
}: {
  user: AuthSessionUser;
  authMode: AuthViewMode;
}) {
  const gateway = useGateway();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const profileQuery = useQuery({
    queryKey: ['profile', user.id],
    queryFn: () => gateway.profile.getProfile(),
  });

  const statsQuery = useQuery({
    queryKey: ['stats', user.id],
    queryFn: () => gateway.games.getUserStatistics(),
  });

  const historyQuery = useQuery({
    queryKey: ['games-history', user.id],
    queryFn: () => gateway.games.listRecentGames(100),
  });

  const activeGameQuery = useQuery({
    queryKey: ['active-game', user.id],
    queryFn: () => gateway.games.getActiveGame(),
  });

  const storageStatusQuery = useQuery({
    queryKey: ['storage-status'],
    queryFn: () => gateway.auth.getSessionStorageStatus(),
  });

  const createGameMutation = useMutation({
    mutationFn: (difficulty: Difficulty) => gateway.games.createGame(difficulty),
    onSuccess: (created) => {
      queryClient.setQueryData(['game', created.id], created);
      queryClient.setQueryData(['active-game', user.id], created);
      void queryClient.invalidateQueries({ queryKey: ['stats', user.id] });
      void queryClient.invalidateQueries({ queryKey: ['games-history', user.id] });
      navigate(`/game/${created.id}`);
    },
  });

  const updateUsernameMutation = useMutation({
    mutationFn: (username: string) => gateway.profile.updateUsername(username),
    onSuccess: (updated) => {
      queryClient.setQueryData(['profile', user.id], updated);
      toast.success('Player handle updated.');
    },
  });

  const handleSignOut = async () => {
    await gateway.auth.signOut();
  };

  if (authMode === 'reset-password') {
    return (
      <AuthScreen
        initialMode="reset-password"
        onAuthenticated={() => {
          navigate('/dashboard');
        }}
      />
    );
  }

  const displayName = profileQuery.data?.username ?? user.email.split('@')[0] ?? 'Player';

  return (
    <AppShell
      username={displayName}
      email={user.email}
      activeGameId={activeGameQuery.data?.id ?? null}
      onSignOut={handleSignOut}
    >
      <Routes>
        <Route
          path="/dashboard"
          element={
            <DashboardScreen
              username={displayName}
              stats={statsQuery.data}
              recentGames={historyQuery.data}
              activeGame={activeGameQuery.data}
              isLoading={statsQuery.isLoading || historyQuery.isLoading}
            />
          }
        />

        <Route
          path="/setup"
          element={
            <GameSetupScreen
              activeGame={activeGameQuery.data}
              isCreating={createGameMutation.isPending}
              errorMessage={
                createGameMutation.error instanceof Error
                  ? createGameMutation.error.message
                  : null
              }
              onStartGame={async (difficulty) => {
                await createGameMutation.mutateAsync(difficulty);
              }}
            />
          }
        />

        <Route
          path="/game/:gameId"
          element={<GamePlayRouteContainer userId={user.id} />}
        />

        <Route
          path="/statistics"
          element={
            <StatisticsScreen
              stats={statsQuery.data}
              games={historyQuery.data}
              isLoading={statsQuery.isLoading || historyQuery.isLoading}
            />
          }
        />

        <Route
          path="/profile"
          element={
            <ProfileSettingsScreen
              profile={profileQuery.data}
              storageStatus={storageStatusQuery.data}
              onUpdateUsername={async (next) => {
                await updateUsernameMutation.mutateAsync(next);
              }}
              onSignOut={handleSignOut}
            />
          }
        />

        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </AppShell>
  );
}

function GamePlayRouteContainer({ userId }: { userId: string }) {
  const { gameId } = useParams<{ gameId: string }>();
  const gateway = useGateway();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const cachedGame = gameId ? queryClient.getQueryData<GameSession>(['game', gameId]) : undefined;

  const gameQuery = useQuery({
    queryKey: ['game', gameId],
    enabled: Boolean(gameId),
    initialData: cachedGame,
    queryFn: async () => {
      const active = await gateway.games.getActiveGame();
      if (active && active.id === gameId) return active;
      const recent = await gateway.games.listRecentGames(50);
      const found = recent.find((g) => g.id === gameId);
      if (!found) {
        throw new Error('Game session not found');
      }
      return found;
    },
  });

  const moveMutation = useMutation({
    mutationFn: (column: number) => {
      const current = gameQuery.data;
      if (!current) throw new Error('Game session not loaded');
      return gateway.games.makeMove({
        gameId: current.id,
        column,
        expectedPly: current.moves.length,
      });
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(['game', updated.id], updated);
      if (updated.status === 'in_progress') {
        queryClient.setQueryData(['active-game', userId], updated);
      } else {
        queryClient.setQueryData(['active-game', userId], null);
        void queryClient.invalidateQueries({ queryKey: ['stats', userId] });
        void queryClient.invalidateQueries({ queryKey: ['games-history', userId] });
      }
    },
  });

  const restartMutation = useMutation({
    mutationFn: async (difficulty: Difficulty) => {
      const current = gameQuery.data;
      if (current && current.status === 'in_progress' && current.moves.length >= 1) {
        await gateway.games.abandonGame(current.id);
      }
      return gateway.games.createGame(difficulty);
    },
    onSuccess: (fresh) => {
      queryClient.setQueryData(['game', fresh.id], fresh);
      queryClient.setQueryData(['active-game', userId], fresh);
      void queryClient.invalidateQueries({ queryKey: ['stats', userId] });
      void queryClient.invalidateQueries({ queryKey: ['games-history', userId] });
      navigate(`/game/${fresh.id}`, { replace: true });
    },
  });

  if (gameQuery.isLoading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-amber-400" />
      </div>
    );
  }

  if (gameQuery.error || !gameQuery.data) {
    return <Navigate to="/setup" replace />;
  }

  const errorMessage =
    moveMutation.error instanceof Error
      ? moveMutation.error.message
      : restartMutation.error instanceof Error
        ? restartMutation.error.message
        : null;

  return (
    <GamePlayScreen
      session={gameQuery.data}
      isSubmittingMove={moveMutation.isPending}
      isRestarting={restartMutation.isPending}
      moveError={errorMessage}
      onPlayColumn={async (col) => {
        await moveMutation.mutateAsync(col);
      }}
      onRestartMatch={async (diff) => {
        await restartMutation.mutateAsync(diff);
      }}
    />
  );
}
