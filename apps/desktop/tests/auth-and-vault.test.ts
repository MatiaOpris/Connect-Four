// @vitest-environment node
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { DesktopSecureBridge } from '@shared/ipc-contract';
import { isTrustedRendererUrl, parseTrustedAuthDeepLink } from '../src/main/deep-link';
import { type SafeStorageProvider, SecureSessionVault } from '../src/main/secure-store';
import { createSupabaseAuthGateway } from '../src/renderer/lib/supabase-auth-gateway';
import { createDesktopSupabaseClient } from '../src/renderer/lib/supabase-client';

function createAesSafeStorageMock(opts?: {
  available?: boolean;
  backend?: string;
}): SafeStorageProvider {
  const key = crypto.randomBytes(32);
  return {
    isEncryptionAvailable: () => opts?.available ?? true,
    getSelectedStorageBackend: () => opts?.backend ?? 'keychain',
    encryptString(plainText: string): Buffer {
      const iv = crypto.randomBytes(12);
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
      const enc = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      return Buffer.concat([iv, tag, enc]);
    },
    decryptString(payload: Buffer): string {
      const iv = payload.subarray(0, 12);
      const tag = payload.subarray(12, 28);
      const enc = payload.subarray(28);
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
    },
  };
}

function createVaultBridge(vault: SecureSessionVault): DesktopSecureBridge {
  return {
    getItem: async (k) => vault.getItem(k),
    setItem: async (k, v) => vault.setItem(k, v),
    removeItem: async (k) => vault.removeItem(k),
    getStatus: async () => vault.getStatus(),
    onAuthCallback: () => () => undefined,
  };
}

describe('Electron safeStorage vault, PKCE deep-link validation, and Supabase Auth persistence', () => {
  const tempDirs: string[] = [];

  function makeTempVaultPath(): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cf-vault-test-'));
    tempDirs.push(dir);
    return path.join(dir, 'session.bin');
  }

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('encrypts tokens on disk with 0600 permissions and never writes plaintext secrets', () => {
    const vaultPath = makeTempVaultPath();
    const vault = new SecureSessionVault({
      vaultFilePath: vaultPath,
      safeStorage: createAesSafeStorageMock(),
    });

    const secretRefresh = 'super-secret-refresh-token-value-999';
    vault.setItem('sb-testproj-auth-token', JSON.stringify({ refresh_token: secretRefresh }));

    expect(fs.existsSync(vaultPath)).toBe(true);
    const rawDisk = fs.readFileSync(vaultPath, 'utf8');
    expect(rawDisk).not.toContain(secretRefresh);

    const mode = fs.statSync(vaultPath).mode & 0o777;
    expect(mode).toBe(0o600);

    const roundTrip = vault.getItem('sb-testproj-auth-token');
    expect(roundTrip).toContain(secretRefresh);
  });

  it('switches to memory-only mode when Linux basic_text backend is active and writes nothing to disk', () => {
    const vaultPath = makeTempVaultPath();
    const vault = new SecureSessionVault({
      vaultFilePath: vaultPath,
      safeStorage: createAesSafeStorageMock({ available: true, backend: 'basic_text' }),
    });

    expect(vault.getStatus()).toEqual({
      persistentEncryptionAvailable: false,
      backend: 'memory-only',
    });

    vault.setItem('sb-testproj-auth-token', 'ephemeral-value');
    expect(vault.getItem('sb-testproj-auth-token')).toBe('ephemeral-value');
    expect(fs.existsSync(vaultPath)).toBe(false);
  });

  it('strictly validates connectfour://auth/callback deep links and trusted renderer origins', () => {
    expect(
      parseTrustedAuthDeepLink('connectfour://auth/callback?code=pkce_code_12345&type=signup'),
    ).toEqual({
      code: 'pkce_code_12345',
      type: 'signup',
    });

    // Reject wrong scheme, wrong host/path, missing code, or XSS characters
    expect(parseTrustedAuthDeepLink('https://evil.example/callback?code=12345')).toBeNull();
    expect(parseTrustedAuthDeepLink('javascript:alert(1)')).toBeNull();
    expect(parseTrustedAuthDeepLink('connectfour://evil/callback?code=12345')).toBeNull();
    expect(
      parseTrustedAuthDeepLink('connectfour://auth/callback?code=<script>x</script>'),
    ).toBeNull();

    // Trusted renderer frame checks
    expect(isTrustedRendererUrl('app://renderer/index.html')).toBe(true);
    expect(isTrustedRendererUrl('https://attacker.example/index.html')).toBe(false);
    expect(
      isTrustedRendererUrl('http://localhost:5173/#/dashboard', 'http://localhost:5173'),
    ).toBe(true);
    expect(
      isTrustedRendererUrl('http://evil.localhost:5173/', 'http://localhost:5173'),
    ).toBe(false);
  });

  it('redacts live access_token from disk, refreshes via refresh_token on app relaunch, and clears on signOut', async () => {
    const vaultPath = makeTempVaultPath();
    const safeStorage = createAesSafeStorageMock();
    const vault = new SecureSessionVault({ vaultFilePath: vaultPath, safeStorage });
    const bridge = createVaultBridge(vault);

    let refreshEndpointCalls = 0;
    const liveAccessToken1 = 'eyJhbGciOiJIUzI1NiJ9.live_access_token_1.sig';
    const liveAccessToken2 = 'eyJhbGciOiJIUzI1NiJ9.live_access_token_2.sig';

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('/auth/v1/token') && url.includes('grant_type=password')) {
        return new Response(
          JSON.stringify({
            access_token: liveAccessToken1,
            token_type: 'bearer',
            expires_in: 3600,
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            refresh_token: 'refresh_tok_initial_1',
            user: {
              id: '11111111-1111-4111-8111-111111111111',
              aud: 'authenticated',
              role: 'authenticated',
              email: 'matia@example.com',
              email_confirmed_at: '2026-12-04T10:00:00Z',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/auth/v1/token') && url.includes('grant_type=refresh_token')) {
        refreshEndpointCalls += 1;
        const body = JSON.parse(String(init?.body ?? '{}')) as { refresh_token?: string };
        expect(body.refresh_token).toBe('refresh_tok_initial_1');
        return new Response(
          JSON.stringify({
            access_token: liveAccessToken2,
            token_type: 'bearer',
            expires_in: 3600,
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            refresh_token: 'refresh_tok_rotated_2',
            user: {
              id: '11111111-1111-4111-8111-111111111111',
              aud: 'authenticated',
              role: 'authenticated',
              email: 'matia@example.com',
              email_confirmed_at: '2026-12-04T10:00:00Z',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/auth/v1/logout')) {
        return new Response(null, { status: 204 });
      }

      return new Response('{}', { status: 200 });
    };

    const config = {
      url: 'https://testref.supabase.co',
      publishableKey: 'sb_publishable_real_test_key_123456',
    };

    // Launch 1: Sign in
    const client1 = createDesktopSupabaseClient(config, { bridge, fetchImpl: mockFetch });
    const auth1 = createSupabaseAuthGateway(client1);
    const signedInUser = await auth1.signInWithPassword({
      email: 'matia@example.com',
      password: 'StrongPassword123',
    });
    expect(signedInUser.email).toBe('matia@example.com');

    // Inspect decrypted payload stored in vault: live access_token MUST NOT be stored
    const decryptedStored = vault.getItem('sb-testref-auth-token');
    expect(decryptedStored).toBeTruthy();
    expect(decryptedStored).not.toContain(liveAccessToken1);
    expect(decryptedStored).toContain('redacted-in-memory-only');
    expect(decryptedStored).toContain('refresh_tok_initial_1');

    // Launch 2: Brand-new client with empty memory recovers session via refresh_token
    const vaultRelaunched = new SecureSessionVault({ vaultFilePath: vaultPath, safeStorage });
    const client2 = createDesktopSupabaseClient(config, {
      bridge: createVaultBridge(vaultRelaunched),
      fetchImpl: mockFetch,
    });
    const auth2 = createSupabaseAuthGateway(client2);
    const recoveredUser = await auth2.getCurrentUser();
    expect(recoveredUser?.id).toBe('11111111-1111-4111-8111-111111111111');
    expect(refreshEndpointCalls).toBeGreaterThanOrEqual(1);

    // Sign out clears persisted vault entry
    await auth2.signOut();
    expect(vaultRelaunched.getItem('sb-testref-auth-token')).toBeNull();
  });
});
