import { useState, useEffect } from 'react';
import { Volume2, Lightbulb, Check, ArrowRight, Keyboard } from 'lucide-react';
import { Rating, VocabWord } from '../types';
import { matchesRussianTranslation, normalizeGreek, speakGreek } from '../lib/speech';
import { haptic } from '../lib/telegram';

interface Props {
  queue: VocabWord[];
  onRate: (word: VocabWord, rating: Rating) => void;
  onRestartSession: () => void;
}

type Direction = 'ru-to-el' | 'el-to-ru';

const ACCENT_CHARS = ['ά', 'έ', 'ή', 'ί', 'ό', 'ύ', 'ώ'];
const GREEK_LETTERS = [
  'α', 'β', 'γ', 'δ', 'ε', 'ζ', 'η', 'θ', 'ι', 'κ', 'λ', 'μ',
  'ν', 'ξ', 'ο', 'π', 'ρ', 'σ', 'ς', 'τ', 'υ', 'φ', 'χ', 'ψ', 'ω',
];

export function SpellingTrainer({ queue, onRate, onRestartSession }: Props) {
  const [direction, setDirection] = useState<Direction>('ru-to-el');
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState('');
  const [status, setStatus] = useState<'idle' | 'exact' | 'accent' | 'wrong'>('idle');
  const [showFullKeyboard, setShowFullKeyboard] = useState(false);

  const current = queue[index];

  useEffect(() => {
    setInput('');
    setStatus('idle');
  }, [index, queue, direction]);

  if (!current) {
    return (
      <div className="panel" style={{ textAlign: 'center', padding: '32px 20px', marginTop: 20 }}>
        <h2 style={{ margin: '0 0 8px', fontSize: 20 }}>Тренировка пройдена!</h2>
        <p style={{ margin: '0 0 20px', color: 'var(--hint)', fontSize: 14 }}>
          Отличная работа! Все слова текущей сессии проверены.
        </p>
        <button className="primary-btn" onClick={onRestartSession}>
          Новая сессия
        </button>
      </div>
    );
  }

  const targetEl = current.clean.split('/')[0].split(',')[0].trim();
  const targetRuFirst = current.ru.split(';')[0].split(',')[0].trim();

  const insertChar = (ch: string) => {
    haptic('light');
    setInput((prev) => prev + ch);
  };

  const handleHint = () => {
    haptic('light');
    const target = direction === 'ru-to-el' ? targetEl : targetRuFirst;
    const cleanLen = input.length;
    if (cleanLen < target.length) {
      setInput(target.slice(0, cleanLen + 1));
    }
  };

  const handleCheck = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!input.trim()) return;

    if (direction === 'el-to-ru') {
      if (matchesRussianTranslation(input, current.ru)) {
        setStatus('exact');
        haptic('success');
      } else {
        setStatus('wrong');
        haptic('error');
      }
      return;
    }

    const userExact = normalizeGreek(input, false);
    const targetExact = normalizeGreek(targetEl, false);
    const fullExact = normalizeGreek(current.greek.split('(')[0], false);

    if (userExact === targetExact || userExact === fullExact) {
      setStatus('exact');
      haptic('success');
      speakGreek(targetEl, 0.95);
      return;
    }

    const userNoAcc = normalizeGreek(input, true);
    const targetNoAcc = normalizeGreek(targetEl, true);
    const fullNoAcc = normalizeGreek(current.greek.split('(')[0], true);

    if (userNoAcc === targetNoAcc || userNoAcc === fullNoAcc) {
      setStatus('accent');
      haptic('success');
      speakGreek(targetEl, 0.95);
      return;
    }

    setStatus('wrong');
    haptic('error');
  };

  const handleNext = (rating: Rating) => {
    onRate(current, rating);
    setIndex((i) => i + 1);
  };

  return (
    <div>
      <div className="chip-row" style={{ marginBottom: 10 }}>
        <button
          type="button"
          className={`chip ${direction === 'ru-to-el' ? 'active' : ''}`}
          onClick={() => setDirection('ru-to-el')}
        >
          RU → ΕΛ (писать по-гречески)
        </button>
        <button
          type="button"
          className={`chip ${direction === 'el-to-ru' ? 'active' : ''}`}
          onClick={() => setDirection('el-to-ru')}
        >
          ΕΛ → RU (ввести перевод)
        </button>
      </div>

      <div className="progress-row">
        <div className="progress-track">
          <div
            className="progress-fill"
            style={{ width: `${Math.round(((index + 1) / queue.length) * 100)}%` }}
          />
        </div>
        <div className="progress-label">
          {index + 1} / {queue.length}
        </div>
      </div>

      <div className="panel">
        <div className="card-badges" style={{ marginBottom: 14 }}>
          <span className="badge">{current.pos}</span>
          {direction === 'ru-to-el' && current.article && (
            <span className="badge">{current.article} ___</span>
          )}
          <button
            type="button"
            className="icon-btn"
            style={{ padding: '5px 10px', fontSize: 12 }}
            onClick={() => {
              haptic('light');
              speakGreek(current.greek.split('(')[0], 0.85);
            }}
          >
            <Volume2 size={15} />
            {direction === 'ru-to-el' ? 'Диктант' : 'Озвучить'}
          </button>
        </div>

        <div style={{ textAlign: 'center', marginBottom: 8 }}>
          {direction === 'ru-to-el' ? (
            <>
              <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>{current.ru}</div>
              <div style={{ fontSize: 12, color: 'var(--hint)' }}>
                Введите слово на греческом{current.article ? ` (без артикля «${current.article}»)` : ''}
              </div>
            </>
          ) : (
            <>
              <div style={{ fontSize: 26, fontWeight: 800, marginBottom: 4 }}>{current.greek}</div>
              <div style={{ fontSize: 12, color: 'var(--hint)' }}>
                Введите перевод на русском языке
              </div>
            </>
          )}
        </div>

        <form onSubmit={handleCheck}>
          <input
            className="spell-input"
            type="text"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              if (status !== 'idle') setStatus('idle');
            }}
            placeholder={direction === 'ru-to-el' ? 'Напишите по-гречески...' : 'Напишите перевод по-русски...'}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
          />

          {direction === 'ru-to-el' && (
            <>
              <div className="accent-bar">
                {ACCENT_CHARS.map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    className="key-chip"
                    onClick={() => insertChar(ch)}
                  >
                    {ch}
                  </button>
                ))}
                <button
                  type="button"
                  className="key-chip"
                  title="Греческая клавиатура"
                  onClick={() => setShowFullKeyboard((v) => !v)}
                >
                  <Keyboard size={16} />
                </button>
              </div>

              {showFullKeyboard && (
                <div className="accent-bar" style={{ marginBottom: 12 }}>
                  {GREEK_LETTERS.map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      className="key-chip"
                      style={{ minWidth: 30, height: 32, fontSize: 14 }}
                      onClick={() => insertChar(ch)}
                    >
                      {ch}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="key-chip"
                    onClick={() => setInput((p) => p.slice(0, -1))}
                  >
                    ⌫
                  </button>
                </div>
              )}
            </>
          )}

          {status === 'exact' && (
            <div className="feedback-banner feedback-ok">
              Точно! {direction === 'ru-to-el' ? current.greek : current.ru}
            </div>
          )}
          {status === 'accent' && (
            <div className="feedback-banner feedback-warn">
              Буквы верны! Обратите внимание на ударение: <b>{targetEl}</b>
            </div>
          )}
          {status === 'wrong' && (
            <div className="feedback-banner feedback-err">
              Правильный ответ: <b>{direction === 'ru-to-el' ? current.greek : current.ru}</b>
            </div>
          )}

          {status === 'idle' ? (
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="icon-btn"
                style={{ flex: '0 0 auto' }}
                onClick={handleHint}
              >
                <Lightbulb size={16} />
                Буква
              </button>
              <button type="submit" className="primary-btn" style={{ flex: 1 }}>
                <Check size={18} />
                Проверить
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="primary-btn"
              onClick={() => handleNext(status === 'wrong' ? 'again' : status === 'accent' ? 'hard' : 'good')}
            >
              Дальше
              <ArrowRight size={18} />
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
