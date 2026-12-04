import React, { createContext, useContext } from 'react';
import type {
  Difficulty,
  GameSession,
  UserProfile,
  UserStatistics,
} from '@shared/game-types';
import type { SecureStorageBackendStatus } from '@shared/ipc-contract';

export interface AuthSessionUser {
  id: string;
  email: string;
  emailConfirmed: boolean;
}

export type AuthChangeEvent =
  | 'INITIAL_SESSION'
  | 'SIGNED_IN'
  | 'SIGNED_OUT'
  | 'PASSWORD_RECOVERY'
  | 'TOKEN_REFRESHED'
  | 'USER_UPDATED';

export interface SignUpOutcome {
  requiresEmailVerification: boolean;
  email: string;
}

export interface AuthGateway {
  getCurrentUser(): Promise<AuthSessionUser | null>;
  onAuthStateChange(
    listener: (event: AuthChangeEvent, user: AuthSessionUser | null) => void,
  ): () => void;
  signInWithPassword(params: { email: string; password: string }): Promise<AuthSessionUser>;
  signUp(params: {
    username: string;
    email: string;
    password: string;
  }): Promise<SignUpOutcome>;
  verifyEmailOtp(params: {
    email: string;
    token: string;
    type: 'signup' | 'recovery';
  }): Promise<AuthSessionUser>;
  exchangeAuthCode(code: string): Promise<AuthSessionUser>;
  requestPasswordReset(email: string): Promise<void>;
  updatePassword(newPassword: string): Promise<void>;
  signOut(): Promise<void>;
  getSessionStorageStatus(): Promise<SecureStorageBackendStatus>;
}

export interface ProfileGateway {
  getProfile(): Promise<UserProfile>;
  updateUsername(username: string): Promise<UserProfile>;
}

export interface GamesGateway {
  createGame(difficulty: Difficulty): Promise<GameSession>;
  makeMove(params: {
    gameId: string;
    column: number;
    expectedPly: number;
  }): Promise<GameSession>;
  abandonGame(gameId: string): Promise<GameSession>;
  getActiveGame(): Promise<GameSession | null>;
  listRecentGames(limit?: number): Promise<GameSession[]>;
  getUserStatistics(): Promise<UserStatistics>;
}

export interface AppBackendGateway {
  auth: AuthGateway;
  profile: ProfileGateway;
  games: GamesGateway;
}

const GatewayContext = createContext<AppBackendGateway | null>(null);

export function GatewayProvider({
  gateway,
  children,
}: {
  gateway: AppBackendGateway;
  children: React.ReactNode;
}) {
  return <GatewayContext.Provider value={gateway}>{children}</GatewayContext.Provider>;
}

export function useGateway(): AppBackendGateway {
  const ctx = useContext(GatewayContext);
  if (!ctx) {
    throw new Error('useGateway must be used inside a <GatewayProvider>');
  }
  return ctx;
}
