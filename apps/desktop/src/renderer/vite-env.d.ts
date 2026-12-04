/// <reference types="vite/client" />

import type { DesktopSecureBridge } from '@shared/ipc-contract';

declare global {
  interface Window {
    secureStore?: DesktopSecureBridge;
  }
}

export {};
