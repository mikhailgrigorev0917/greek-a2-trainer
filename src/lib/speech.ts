import rawAudioManifest from '../data/audioManifest.json';

const audioManifest = rawAudioManifest as Record<string, string>;

const ACCENT_MAP: Record<string, string> = {
  'ά': 'α', 'έ': 'ε', 'ή': 'η', 'ί': 'ι', 'ό': 'ο', 'ύ': 'υ', 'ώ': 'ω',
  'ϊ': 'ι', 'ϋ': 'υ', 'ΐ': 'ι', 'ΰ': 'υ',
  'Ά': 'α', 'Έ': 'ε', 'Ή': 'η', 'Ί': 'ι', 'Ό': 'ο', 'Ύ': 'υ', 'Ώ': 'ω',
};

export function stripGreekAccents(text: string): string {
  return text.replace(/[άέήίόύώϊϋΐΰΆΈΉΊΌΎΏ]/g, (ch) => ACCENT_MAP[ch] || ch);
}

export function normalizeGreek(text: string, ignoreAccents = false): string {
  let s = text
    .trim()
    .toLowerCase()
    .replace(/[.,!?;·«»"()]/g, '')
    .replace(/ς\b/g, 'ς')
    .replace(/\s+/g, ' ');
  if (ignoreAccents) {
    s = stripGreekAccents(s);
  }
  return s;
}

export function normalizeRussian(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\([^)]*\)/g, '')
    .replace(/[.,!?;«»"'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function matchesRussianTranslation(input: string, expectedRu: string): boolean {
  const userNorm = normalizeRussian(input);
  if (!userNorm || userNorm.length < 2) return false;
  const variants = expectedRu
    .split(/[;,]/)
    .map((v) => normalizeRussian(v))
    .filter(Boolean);
  return variants.some((v) => v === userNorm || (userNorm.length >= 3 && v.includes(userNorm)));
}

let activeAudio: HTMLAudioElement | null = null;

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

function speakWithSynthesis(text: string, rate = 0.95): Promise<void> {
  return new Promise((resolve) => {
    if (!isSpeechSynthesisSupported()) {
      resolve();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'el-GR';
      utter.rate = rate;
      const voices = window.speechSynthesis.getVoices();
      const greekVoice = voices.find((v) => v.lang.toLowerCase().startsWith('el'));
      if (greekVoice) utter.voice = greekVoice;
      utter.onend = () => resolve();
      utter.onerror = () => resolve();
      window.speechSynthesis.speak(utter);
    } catch {
      resolve();
    }
  });
}

function lookupStaticAudio(text: string): string | null {
  const normalized = text.trim().replace(/\s+/g, ' ');
  const file = audioManifest[normalized];
  if (file) return `./audio/${file}`;
  const beforeParen = normalized.split('(')[0].trim();
  if (beforeParen && audioManifest[beforeParen]) {
    return `./audio/${audioManifest[beforeParen]}`;
  }
  return null;
}

export function speakGreek(text: string, rate = 0.95): Promise<void> {
  const cleanText = text.trim();
  if (!cleanText) return Promise.resolve();

  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudio = null;
  }

  const staticUrl = lookupStaticAudio(cleanText);
  const ttsUrl = `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=el&q=${encodeURIComponent(cleanText.slice(0, 200))}`;

  const playUrl = (url: string, fallbackUrl: string | null): Promise<void> =>
    new Promise((resolve) => {
      const audio = new Audio();
      audio.preload = 'auto';
      audio.src = url;
      audio.playbackRate = rate;
      activeAudio = audio;

      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      const fail = () => {
        if (settled) return;
        settled = true;
        if (fallbackUrl) {
          playUrl(fallbackUrl, null).then(resolve);
        } else {
          speakWithSynthesis(cleanText, rate).then(resolve);
        }
      };

      audio.onended = finish;
      audio.onerror = fail;
      audio.play().catch(fail);
    });

  if (staticUrl) {
    return playUrl(staticUrl, ttsUrl);
  }
  return playUrl(ttsUrl, null);
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as SpeechRecognitionCtor | null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getRecognitionCtor() !== null;
}

export async function listenGreek(
  onResult: (transcript: string) => void,
  onError: (msg: string, isPermission?: boolean) => void,
  onEnd: () => void
): Promise<(() => void) | null> {
  const Ctor = getRecognitionCtor();
  if (!Ctor) {
    onError('Распознавание речи не поддерживается в этом браузере', true);
    onEnd();
    return null;
  }

  // Explicitly request mic permission first so WebViews prompt the user
  if (navigator.mediaDevices?.getUserMedia) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      onError('Telegram/браузер заблокировал доступ к микрофону', true);
      onEnd();
      return null;
    }
  }

  const rec = new Ctor();
  rec.lang = 'el-GR';
  rec.interimResults = false;
  rec.maxAlternatives = 3;

  rec.onresult = (e) => {
    const first = e.results?.[0]?.[0]?.transcript ?? '';
    onResult(first);
  };
  rec.onerror = (e) => {
    const isPerm = e.error === 'not-allowed' || e.error === 'service-not-allowed';
    const map: Record<string, string> = {
      'not-allowed': 'Нет доступа к микрофону (ограничение WebView)',
      'service-not-allowed': 'Распознавание речи отключено в этом WebView',
      'no-speech': 'Речь не распознана, попробуйте ещё раз',
      network: 'Ошибка сети при распознавании речи',
    };
    onError(map[e.error] || `Ошибка микрофона: ${e.error}`, isPerm);
  };
  rec.onend = () => {
    onEnd();
  };

  try {
    rec.start();
    return () => {
      try {
        rec.stop();
      } catch {
        // Ignore
      }
    };
  } catch {
    onError('Не удалось запустить микрофон', true);
    onEnd();
    return null;
  }
}
