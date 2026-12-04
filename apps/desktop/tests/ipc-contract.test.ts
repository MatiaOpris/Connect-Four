import { describe, expect, it } from 'vitest';
import {
  DeepLinkAuthPayloadSchema,
  SecureStoreKeySchema,
  SecureStoreSetPayloadSchema,
} from '@shared/ipc-contract';

describe('IPC security contract schemas', () => {
  it('accepts valid Supabase Auth token storage keys', () => {
    expect(SecureStoreKeySchema.safeParse('sb-127-auth-token').success).toBe(true);
    expect(SecureStoreKeySchema.safeParse('sb-projref123-auth-token-code-verifier').success).toBe(
      true,
    );
  });

  it('rejects arbitrary keys, path traversal, and prototype pollution keys', () => {
    for (const badKey of ['__proto__', '../etc/passwd', 'arbitrary_key', 'sb-bad/key-auth-token']) {
      expect(SecureStoreKeySchema.safeParse(badKey).success).toBe(false);
    }
  });

  it('rejects oversized storage payloads and unknown fields', () => {
    expect(
      SecureStoreSetPayloadSchema.safeParse({
        key: 'sb-local-auth-token',
        value: 'x'.repeat(17_000),
      }).success,
    ).toBe(false);

    expect(
      SecureStoreSetPayloadSchema.safeParse({
        key: 'sb-local-auth-token',
        value: 'ok',
        extra: 'forbidden',
      }).success,
    ).toBe(false);
  });

  it('validates PKCE deep-link callback parameters strictly', () => {
    expect(
      DeepLinkAuthPayloadSchema.safeParse({ code: 'abc123_def-456', type: 'signup' }).success,
    ).toBe(true);
    expect(
      DeepLinkAuthPayloadSchema.safeParse({ code: '<script>alert(1)</script>' }).success,
    ).toBe(false);
  });
});
