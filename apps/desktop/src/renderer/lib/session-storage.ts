import type { SupportedStorage } from '@supabase/supabase-js';
import type { DesktopSecureBridge } from '@shared/ipc-contract';

/**
 * Custom Supabase Auth storage adapter for Electron Desktop:
 * 1. Keeps active `access_token` strictly in a private in-memory closure Map (never written to disk
 *    and never written to `window.localStorage`).
 * 2. Persists ONLY the `refresh_token` (with `access_token` redacted and `expires_at: 0`) through
 *    the validated preload IPC bridge into Electron `safeStorage` (`session.bin`, mode 0600).
 * 3. On subsequent app launches, Supabase's `_recoverAndRefresh()` reads the OS-decrypted
 *    `refresh_token`, sees `expires_at: 0`, and immediately rotates/refreshes a fresh `access_token`
 *    into memory.
 */
export function createSecureSupabaseStorage(bridge?: DesktopSecureBridge): SupportedStorage {
  const inMemoryCache = new Map<string, string>();
  const getBridge = (): DesktopSecureBridge | undefined =>
    bridge ?? (typeof window !== 'undefined' ? window.secureStore : undefined);

  return {
    async getItem(key: string): Promise<string | null> {
      if (inMemoryCache.has(key)) {
        return inMemoryCache.get(key) ?? null;
      }
      const secure = getBridge();
      if (!secure) {
        return null;
      }
      const decrypted = await secure.getItem(key);
      if (decrypted !== null) {
        inMemoryCache.set(key, decrypted);
      }
      return decrypted;
    },

    async setItem(key: string, value: string): Promise<void> {
      inMemoryCache.set(key, value);
      const secure = getBridge();
      if (!secure) {
        return;
      }
      const diskPayload = redactAccessTokenForDiskPersistence(key, value);
      await secure.setItem(key, diskPayload);
    },

    async removeItem(key: string): Promise<void> {
      inMemoryCache.delete(key);
      const secure = getBridge();
      if (!secure) {
        return;
      }
      await secure.removeItem(key);
    },
  };
}

export function redactAccessTokenForDiskPersistence(key: string, rawValue: string): string {
  // PKCE code verifier keys (`...-auth-token-code-verifier`) are plain strings, not session JSON
  if (key.endsWith('-code-verifier')) {
    return rawValue;
  }

  try {
    const parsed = JSON.parse(rawValue) as Record<string, unknown>;
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      typeof parsed.refresh_token === 'string' &&
      'access_token' in parsed
    ) {
      const minimalUser =
        typeof parsed.user === 'object' && parsed.user !== null
          ? {
              id: (parsed.user as Record<string, unknown>).id,
              email: (parsed.user as Record<string, unknown>).email,
              email_confirmed_at: (parsed.user as Record<string, unknown>).email_confirmed_at,
            }
          : undefined;

      return JSON.stringify({
        access_token: 'redacted-in-memory-only',
        token_type: parsed.token_type ?? 'bearer',
        expires_at: 0,
        refresh_token: parsed.refresh_token,
        ...(minimalUser ? { user: minimalUser } : {}),
      });
    }
  } catch {
    // Non-JSON value; pass through size/key validation
  }
  return rawValue;
}
