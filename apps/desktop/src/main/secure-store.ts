import fs from 'node:fs';
import path from 'node:path';
import {
  SecureStoreKeyPayloadSchema,
  SecureStoreSetPayloadSchema,
  type SecureStorageBackendStatus,
} from '@shared/ipc-contract';

export interface SafeStorageProvider {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
  getSelectedStorageBackend?: () => string;
}

interface EncryptedVaultDiskFormat {
  version: 1;
  entries: Record<string, string>; // key -> base64 ciphertext
}

/**
 * Main-process encrypted key-value vault backed by OS credential encryption (`safeStorage`).
 * - macOS: Keychain
 * - Windows: DPAPI
 * - Linux: Secret Service / kwallet (rejects unencrypted `basic_text` backend -> memory-only)
 */
export class SecureSessionVault {
  private readonly vaultFilePath: string;
  private readonly safeStorage: SafeStorageProvider;
  private readonly memoryFallback = new Map<string, string>();

  constructor(opts: { vaultFilePath: string; safeStorage: SafeStorageProvider }) {
    this.vaultFilePath = opts.vaultFilePath;
    this.safeStorage = opts.safeStorage;
  }

  getStatus(): SecureStorageBackendStatus {
    const available = this.isOsKeychainActive();
    return {
      persistentEncryptionAvailable: available,
      backend: available ? 'os-keychain' : 'memory-only',
    };
  }

  getItem(rawKey: string): string | null {
    const { key } = SecureStoreKeyPayloadSchema.parse({ key: rawKey });
    if (!this.isOsKeychainActive()) {
      return this.memoryFallback.get(key) ?? null;
    }

    const disk = this.readVaultFromDisk();
    const b64 = disk.entries[key];
    if (!b64) {
      return null;
    }

    try {
      const cipherBuf = Buffer.from(b64, 'base64');
      return this.safeStorage.decryptString(cipherBuf);
    } catch {
      // Corrupted or undecryptable entry: purge that key cleanly
      delete disk.entries[key];
      this.writeVaultToDisk(disk);
      return null;
    }
  }

  setItem(rawKey: string, rawValue: string): void {
    const { key, value } = SecureStoreSetPayloadSchema.parse({ key: rawKey, value: rawValue });
    if (!this.isOsKeychainActive()) {
      this.memoryFallback.set(key, value);
      return;
    }

    const disk = this.readVaultFromDisk();
    const encrypted = this.safeStorage.encryptString(value);
    disk.entries[key] = encrypted.toString('base64');
    this.writeVaultToDisk(disk);
  }

  removeItem(rawKey: string): void {
    const { key } = SecureStoreKeyPayloadSchema.parse({ key: rawKey });
    this.memoryFallback.delete(key);

    if (!this.isOsKeychainActive()) {
      return;
    }

    const disk = this.readVaultFromDisk();
    if (key in disk.entries) {
      delete disk.entries[key];
      this.writeVaultToDisk(disk);
    }
  }

  private isOsKeychainActive(): boolean {
    if (!this.safeStorage.isEncryptionAvailable()) {
      return false;
    }
    if (typeof this.safeStorage.getSelectedStorageBackend === 'function') {
      const backend = this.safeStorage.getSelectedStorageBackend();
      if (backend === 'basic_text') {
        return false;
      }
    }
    return true;
  }

  private readVaultFromDisk(): EncryptedVaultDiskFormat {
    try {
      if (!fs.existsSync(this.vaultFilePath)) {
        return { version: 1, entries: Object.create(null) as Record<string, string> };
      }
      const raw = fs.readFileSync(this.vaultFilePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<EncryptedVaultDiskFormat>;
      if (parsed.version !== 1 || typeof parsed.entries !== 'object' || parsed.entries === null) {
        return { version: 1, entries: Object.create(null) as Record<string, string> };
      }
      const safeEntries = Object.create(null) as Record<string, string>;
      for (const [k, v] of Object.entries(parsed.entries)) {
        if (typeof v === 'string' && SecureStoreKeyPayloadSchema.safeParse({ key: k }).success) {
          safeEntries[k] = v;
        }
      }
      return { version: 1, entries: safeEntries };
    } catch {
      return { version: 1, entries: Object.create(null) as Record<string, string> };
    }
  }

  private writeVaultToDisk(vault: EncryptedVaultDiskFormat): void {
    const dir = path.dirname(this.vaultFilePath);
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmpPath = `${this.vaultFilePath}.tmp`;
    const serialized = JSON.stringify({ version: 1, entries: vault.entries });
    fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });
    fs.chmodSync(tmpPath, 0o600);
    fs.renameSync(tmpPath, this.vaultFilePath);
    fs.chmodSync(this.vaultFilePath, 0o600);
  }
}
