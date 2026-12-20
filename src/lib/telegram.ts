interface TgCloudStorage {
  getItem: (key: string, cb: (err: Error | null, val?: string) => void) => void;
  setItem: (key: string, value: string, cb?: (err: Error | null, ok?: boolean) => void) => void;
  removeItem?: (key: string, cb?: (err: Error | null, ok?: boolean) => void) => void;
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

function utf8ByteLength(str: string): number {
  return new TextEncoder().encode(str).length;
}

export const CLOUD_CHUNK_BYTES = 3500;

export function splitIntoChunks(raw: string, delimiter = ';', maxBytes = CLOUD_CHUNK_BYTES): string[] {
  if (!raw) return [''];
  if (utf8ByteLength(raw) <= maxBytes) return [raw];

  const parts = raw.split(delimiter);
  const chunks: string[] = [];
  let current = '';

  for (const part of parts) {
    const candidate = current ? `${current}${delimiter}${part}` : part;
    if (utf8ByteLength(candidate) <= maxBytes) {
      current = candidate;
    } else {
      if (current) chunks.push(current);
      if (utf8ByteLength(part) <= maxBytes) {
        current = part;
      } else {
        // Rare fallback if a single record exceeds maxBytes
        chunks.push(part);
        current = '';
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function csGet(cs: TgCloudStorage, key: string): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      cs.getItem(key, (err, val) => {
        if (!err && typeof val === 'string' && val.length > 0) {
          resolve(val);
        } else {
          resolve(null);
        }
      });
    } catch {
      resolve(null);
    }
  });
}

function csSet(cs: TgCloudStorage, key: string, val: string): void {
  try {
    cs.setItem(key, val);
  } catch {
    // Ignore quota errors
  }
}

function csRemove(cs: TgCloudStorage, key: string): void {
  try {
    cs.removeItem?.(key);
  } catch {
    // Ignore
  }
}

export async function loadChunkedStorage(prefix: string, legacyKey?: string): Promise<string | null> {
  const local = localStorage.getItem(prefix);
  const cs = getTg()?.CloudStorage;

  if (cs) {
    const meta = await csGet(cs, `${prefix}_m`);
    if (meta) {
      const count = parseInt(meta, 10);
      if (Number.isFinite(count) && count > 0 && count <= 500) {
        const parts = await Promise.all(
          Array.from({ length: count }, (_, i) => csGet(cs, `${prefix}_${i}`))
        );
        if (parts.every((p) => p !== null)) {
          const joined = (parts as string[]).join(';');
          localStorage.setItem(prefix, joined);
          return joined;
        }
      }
    }
  }

  if (local) return local;

  // Seamless fallback to legacy single-key JSON storage
  if (legacyKey) {
    return loadStorage(legacyKey);
  }
  return null;
}

export function saveChunkedStorage(prefix: string, raw: string): void {
  localStorage.setItem(prefix, raw);
  const cs = getTg()?.CloudStorage;
  if (!cs) return;

  const prevCount = parseInt(localStorage.getItem(`${prefix}_m`) || '0', 10) || 0;
  const chunks = splitIntoChunks(raw, ';', CLOUD_CHUNK_BYTES);
  const nextCount = chunks.length;

  chunks.forEach((chunk, idx) => {
    csSet(cs, `${prefix}_${idx}`, chunk);
  });
  csSet(cs, `${prefix}_m`, String(nextCount));
  localStorage.setItem(`${prefix}_m`, String(nextCount));

  // Remove stale trailing chunks if data shrunk
  for (let i = nextCount; i < prevCount; i++) {
    csRemove(cs, `${prefix}_${i}`);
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
