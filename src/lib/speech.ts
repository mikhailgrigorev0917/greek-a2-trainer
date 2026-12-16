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

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speakGreek(text: string, rate = 0.95): Promise<void> {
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

export function listenGreek(
  onResult: (transcript: string) => void,
  onError: (msg: string) => void,
  onEnd: () => void
): (() => void) | null {
  const Ctor = getRecognitionCtor();
  if (!Ctor) {
    onError('Распознавание речи не поддерживается в этом браузере');
    onEnd();
    return null;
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
    const map: Record<string, string> = {
      'not-allowed': 'Нет доступа к микрофону',
      'no-speech': 'Речь не распознана, попробуйте ещё раз',
      network: 'Ошибка сети при распознавании речи',
    };
    onError(map[e.error] || `Ошибка микрофона: ${e.error}`);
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
    onError('Не удалось запустить микрофон');
    onEnd();
    return null;
  }
}
