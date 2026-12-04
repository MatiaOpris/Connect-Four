import { z } from 'zod';

/**
 * Strict allowlist of IPC channels exposed between Renderer <-> Preload <-> Main.
 * No generic `ipcRenderer.invoke` or Node APIs are ever exposed to the renderer.
 */
export const IPC_CHANNELS = {
  SECURE_STORE_GET: 'secure-store:get',
  SECURE_STORE_SET: 'secure-store:set',
  SECURE_STORE_REMOVE: 'secure-store:remove',
  SECURE_STORE_STATUS: 'secure-store:status',
  AUTH_DEEP_LINK: 'auth:deep-link',
} as const;

/**
 * Only Supabase Auth session storage keys are accepted across the IPC boundary.
 * Examples: `sb-localhost-auth-token`, `sb-xyz123-auth-token-code-verifier`.
 */
export const SecureStoreKeySchema = z
  .string()
  .min(6)
  .max(192)
  .regex(
    /^sb-[a-z0-9_-]+-auth-token(?:-(?:user|code-verifier|flows-code-verifier|flow-[a-z0-9_-]+-code-verifier))?$/i,
    {
      message: 'Key rejected: only Supabase Auth token keys are permitted',
    },
  );

export const SecureStoreSetPayloadSchema = z
  .object({
    key: SecureStoreKeySchema,
    value: z.string().max(16_384, 'Session payload exceeds 16 KB limit'),
  })
  .strict();

export const SecureStoreKeyPayloadSchema = z
  .object({
    key: SecureStoreKeySchema,
  })
  .strict();

export const DeepLinkAuthPayloadSchema = z
  .object({
    code: z
      .string()
      .min(4)
      .max(512)
      .regex(/^[A-Za-z0-9._~-]+$/)
      .optional(),
    type: z.enum(['signup', 'recovery', 'email']).optional(),
  })
  .strict();

export type SecureStorageBackendStatus = {
  persistentEncryptionAvailable: boolean;
  backend: 'os-keychain' | 'memory-only';
};

export interface DesktopSecureBridge {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  getStatus(): Promise<SecureStorageBackendStatus>;
  onAuthCallback(callback: (payload: z.infer<typeof DeepLinkAuthPayloadSchema>) => void): () => void;
}
