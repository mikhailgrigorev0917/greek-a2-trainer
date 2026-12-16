interface TgCloudStorage {
  getItem: (key: string, cb: (err: Error | null, val?: string) => void) => void;
  setItem: (key: string, value: string, cb?: (err: Error | null, ok?: boolean) => void) => void;
}

interface TgWebApp {
  ready: () => void;
  expand: () => void;
  openLink?: (url: string) => void;
  colorScheme?: 'light' | 'dark';
  themeParams?: Record<string, string>;
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged: () => void;
  };
  CloudStorage?: TgCloudStorage;
  initDataUnsafe?: {
    user?: {
      first_name?: string;
      username?: string;
    };
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TgWebApp;
    };
  }
}

export function getTg(): TgWebApp | undefined {
  return window.Telegram?.WebApp;
}

export function initTelegram(): void {
  const tg = getTg();
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    if (tg.colorScheme === 'light') {
      document.documentElement.setAttribute('data-theme', 'light');
    } else {
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  } catch {
    // Ignore when running outside Telegram
  }
}

export function haptic(type: 'light' | 'medium' | 'success' | 'error' | 'selection'): void {
  const hf = getTg()?.HapticFeedback;
  if (!hf) return;
  try {
    if (type === 'success' || type === 'error') {
      hf.notificationOccurred(type);
    } else if (type === 'selection') {
      hf.selectionChanged();
    } else {
      hf.impactOccurred(type);
    }
  } catch {
    // No-op
  }
}

export async function loadStorage(key: string): Promise<string | null> {
  const local = localStorage.getItem(key);
  const cs = getTg()?.CloudStorage;
  if (!cs) return local;

  return new Promise((resolve) => {
    try {
      cs.getItem(key, (err, val) => {
        if (!err && val) {
          localStorage.setItem(key, val);
          resolve(val);
        } else {
          resolve(local);
        }
      });
    } catch {
      resolve(local);
    }
  });
}

export function saveStorage(key: string, value: string): void {
  localStorage.setItem(key, value);
  const cs = getTg()?.CloudStorage;
  if (!cs) return;
  try {
    cs.setItem(key, value);
  } catch {
    // Ignore cloud storage quota/context errors
  }
}

export function openInExternalBrowser(): void {
  const url = window.location.href;
  const tg = getTg();
  if (tg?.openLink) {
    tg.openLink(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}
