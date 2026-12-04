import { create } from 'zustand';

export type DiscPalette = 'classic' | 'colorblind';
export type AnimationSpeed = 'normal' | 'fast' | 'instant';

export interface AppPreferencesState {
  discPalette: DiscPalette;
  animationSpeed: AnimationSpeed;
  reducedMotion: boolean;
  confirmBeforeRestart: boolean;
  setDiscPalette: (palette: DiscPalette) => void;
  setAnimationSpeed: (speed: AnimationSpeed) => void;
  setReducedMotion: (reduced: boolean) => void;
  setConfirmBeforeRestart: (confirm: boolean) => void;
}

const PREFS_STORAGE_KEY = 'connect-four:ui-preferences:v1';

interface StoredPrefs {
  discPalette?: DiscPalette;
  animationSpeed?: AnimationSpeed;
  reducedMotion?: boolean;
  confirmBeforeRestart?: boolean;
}

function loadInitialPrefs(): Required<StoredPrefs> {
  const defaults: Required<StoredPrefs> = {
    discPalette: 'classic',
    animationSpeed: 'normal',
    reducedMotion: false,
    confirmBeforeRestart: true,
  };
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return defaults;
    }
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as StoredPrefs;
    return {
      discPalette: parsed.discPalette === 'colorblind' ? 'colorblind' : 'classic',
      animationSpeed:
        parsed.animationSpeed === 'fast' || parsed.animationSpeed === 'instant'
          ? parsed.animationSpeed
          : 'normal',
      reducedMotion: Boolean(parsed.reducedMotion),
      confirmBeforeRestart:
        typeof parsed.confirmBeforeRestart === 'boolean' ? parsed.confirmBeforeRestart : true,
    };
  } catch {
    return defaults;
  }
}

function persistPrefs(state: Required<StoredPrefs>): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // Non-critical UI preference write
  }
}

export const useSettingsStore = create<AppPreferencesState>((set, get) => {
  const initial = loadInitialPrefs();
  return {
    ...initial,
    setDiscPalette: (discPalette) => {
      set({ discPalette });
      const cur = get();
      persistPrefs({
        discPalette,
        animationSpeed: cur.animationSpeed,
        reducedMotion: cur.reducedMotion,
        confirmBeforeRestart: cur.confirmBeforeRestart,
      });
    },
    setAnimationSpeed: (animationSpeed) => {
      set({ animationSpeed });
      const cur = get();
      persistPrefs({
        discPalette: cur.discPalette,
        animationSpeed,
        reducedMotion: cur.reducedMotion,
        confirmBeforeRestart: cur.confirmBeforeRestart,
      });
    },
    setReducedMotion: (reducedMotion) => {
      set({ reducedMotion });
      const cur = get();
      persistPrefs({
        discPalette: cur.discPalette,
        animationSpeed: cur.animationSpeed,
        reducedMotion,
        confirmBeforeRestart: cur.confirmBeforeRestart,
      });
    },
    setConfirmBeforeRestart: (confirmBeforeRestart) => {
      set({ confirmBeforeRestart });
      const cur = get();
      persistPrefs({
        discPalette: cur.discPalette,
        animationSpeed: cur.animationSpeed,
        reducedMotion: cur.reducedMotion,
        confirmBeforeRestart,
      });
    },
  };
});
