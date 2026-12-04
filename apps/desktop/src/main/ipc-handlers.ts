import type { IpcMain, IpcMainInvokeEvent } from 'electron';
import {
  IPC_CHANNELS,
  SecureStoreKeyPayloadSchema,
  SecureStoreSetPayloadSchema,
} from '@shared/ipc-contract';
import { isTrustedRendererUrl } from './deep-link';
import type { SecureSessionVault } from './secure-store';

export function registerSecureStoreIpcHandlers(opts: {
  ipcMain: IpcMain;
  vault: SecureSessionVault;
  devServerUrl?: string;
}): void {
  const { ipcMain, vault, devServerUrl } = opts;

  const assertTrustedSender = (event: IpcMainInvokeEvent) => {
    const senderUrl = event.senderFrame?.url;
    if (!isTrustedRendererUrl(senderUrl, devServerUrl)) {
      throw new Error('Rejected IPC call from untrusted renderer frame');
    }
  };

  ipcMain.handle(IPC_CHANNELS.SECURE_STORE_GET, (event, rawPayload: unknown) => {
    assertTrustedSender(event);
    const { key } = SecureStoreKeyPayloadSchema.parse(rawPayload);
    return vault.getItem(key);
  });

  ipcMain.handle(IPC_CHANNELS.SECURE_STORE_SET, (event, rawPayload: unknown) => {
    assertTrustedSender(event);
    const { key, value } = SecureStoreSetPayloadSchema.parse(rawPayload);
    vault.setItem(key, value);
  });

  ipcMain.handle(IPC_CHANNELS.SECURE_STORE_REMOVE, (event, rawPayload: unknown) => {
    assertTrustedSender(event);
    const { key } = SecureStoreKeyPayloadSchema.parse(rawPayload);
    vault.removeItem(key);
  });

  ipcMain.handle(IPC_CHANNELS.SECURE_STORE_STATUS, (event) => {
    assertTrustedSender(event);
    return vault.getStatus();
  });
}
