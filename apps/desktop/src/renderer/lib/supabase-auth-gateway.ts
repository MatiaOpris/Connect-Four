import type { SupabaseClient, User } from '@supabase/supabase-js';
import type {
  AuthChangeEvent,
  AuthGateway,
  AuthSessionUser,
  SignUpOutcome,
} from './backend-types';

function mapSupabaseUser(user: User | null | undefined): AuthSessionUser | null {
  if (!user || !user.email) {
    return null;
  }
  return {
    id: user.id,
    email: user.email,
    emailConfirmed: Boolean(user.email_confirmed_at),
  };
}

export function createSupabaseAuthGateway(supabase: SupabaseClient): AuthGateway {
  return {
    async getCurrentUser(): Promise<AuthSessionUser | null> {
      const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
      if (sessionErr || !sessionData.session) {
        return null;
      }
      return mapSupabaseUser(sessionData.session.user);
    },

    onAuthStateChange(
      listener: (event: AuthChangeEvent, user: AuthSessionUser | null) => void,
    ): () => void {
      const { data } = supabase.auth.onAuthStateChange((event, session) => {
        listener(event as AuthChangeEvent, mapSupabaseUser(session?.user));
      });
      return () => {
        data.subscription.unsubscribe();
      };
    },

    async signInWithPassword({ email, password }): Promise<AuthSessionUser> {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        throw new Error(error.message);
      }
      const mapped = mapSupabaseUser(data.user);
      if (!mapped) {
        throw new Error('Authentication succeeded without a valid user record');
      }
      return mapped;
    },

    async signUp({ username, email, password }): Promise<SignUpOutcome> {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { username },
          emailRedirectTo: 'connectfour://auth/callback',
        },
      });
      if (error) {
        throw new Error(error.message);
      }
      const needsVerification = !data.session;
      return {
        requiresEmailVerification: needsVerification,
        email,
      };
    },

    async verifyEmailOtp({ email, token, type }): Promise<AuthSessionUser> {
      const { data, error } = await supabase.auth.verifyOtp({
        email,
        token,
        type,
      });
      if (error) {
        throw new Error(error.message);
      }
      const mapped = mapSupabaseUser(data.user);
      if (!mapped) {
        throw new Error('Verification completed without establishing a user session');
      }
      return mapped;
    },

    async exchangeAuthCode(code: string): Promise<AuthSessionUser> {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        throw new Error(error.message);
      }
      const mapped = mapSupabaseUser(data.user);
      if (!mapped) {
        throw new Error('Code exchange completed without a user session');
      }
      return mapped;
    },

    async requestPasswordReset(email: string): Promise<void> {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: 'connectfour://auth/callback?type=recovery',
      });
      if (error) {
        throw new Error(error.message);
      }
    },

    async updatePassword(newPassword: string): Promise<void> {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        throw new Error(error.message);
      }
    },

    async signOut(): Promise<void> {
      const { error } = await supabase.auth.signOut();
      if (error) {
        throw new Error(error.message);
      }
    },

    async getSessionStorageStatus() {
      if (typeof window !== 'undefined' && window.secureStore) {
        return window.secureStore.getStatus();
      }
      return {
        persistentEncryptionAvailable: false,
        backend: 'memory-only' as const,
      };
    },
  };
}
