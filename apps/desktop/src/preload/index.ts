import { contextBridge, ipcRenderer } from 'electron';
import {
  DeepLinkAuthPayloadSchema,
  type DesktopSecureBridge,
  IPC_CHANNELS,
  SecureStoreKeyPayloadSchema,
  SecureStoreSetPayloadSchema,
} from '@shared/ipc-contract';

const bridge: DesktopSecureBridge = {
  async getItem(key: string): Promise<string | null> {
    const parsed = SecureStoreKeyPayloadSchema.parse({ key });
    return ipcRenderer.invoke(IPC_CHANNELS.SECURE_STORE_GET, parsed);
  },
  async setItem(key: string, value: string): Promise<void> {
    const parsed = SecureStoreSetPayloadSchema.parse({ key, value });
    await ipcRenderer.invoke(IPC_CHANNELS.SECURE_STORE_SET, parsed);
  },
  async removeItem(key: string): Promise<void> {
    const parsed = SecureStoreKeyPayloadSchema.parse({ key });
    await ipcRenderer.invoke(IPC_CHANNELS.SECURE_STORE_REMOVE, parsed);
  },
  async getStatus() {
    return ipcRenderer.invoke(IPC_CHANNELS.SECURE_STORE_STATUS);
  },
  onAuthCallback(callback) {
    const handler = (_event: Electron.IpcRendererEvent, raw: unknown) => {
      const parsed = DeepLinkAuthPayloadSchema.safeParse(raw);
      if (parsed.success) {
        callback(parsed.data);
      }
    };
    ipcRenderer.on(IPC_CHANNELS.AUTH_DEEP_LINK, handler);
    return () => {
      ipcRenderer.removeListener(IPC_CHANNELS.AUTH_DEEP_LINK, handler);
    };
  },
};

contextBridge.exposeInMainWorld('secureStore', Object.freeze(bridge));
