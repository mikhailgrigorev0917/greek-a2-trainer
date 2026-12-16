import { useState, useEffect } from 'react';
import { Volume2, Mic, MicOff, RotateCcw, Sparkles, ExternalLink } from 'lucide-react';
import { CardProgress, Rating, VocabWord } from '../types';
import { previewIntervals } from '../lib/srs';
import {
  isSpeechRecognitionSupported,
  listenGreek,
  normalizeGreek,
  speakGreek,
} from '../lib/speech';
import { haptic, openInExternalBrowser } from '../lib/telegram';

interface Props {
  queue: VocabWord[];
  progress: Record<number, CardProgress>;
  onRate: (word: VocabWord, rating: Rating) => void;
  onRestartSession: () => void;
}

const POS_RU: Record<string, string> = {
  noun: 'сущ.',
  verb: 'глагол',
  adj: 'прил.',
  adv: 'нареч.',
};

function getArticleClass(article: string | null): string {
  if (!article) return '';
  if (article === 'ο') return 'badge-art-o';
  if (article === 'η') return 'badge-art-i';
  if (article === 'το' || article === 'τα') return 'badge-art-to';
  return '';
}

export function FlashcardTrainer({ queue, progress, onRate, onRestartSession }: Props) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [listening, setListening] = useState(false);
  const [speechResult, setSpeechResult] = useState<{ text: string; ok: boolean } | null>(null);
  const [speechError, setSpeechError] = useState<{ msg: string; isPerm?: boolean } | null>(null);
  const [stopListenFn, setStopListenFn] = useState<(() => void) | null>(null);

  const current = queue[index];

  useEffect(() => {
    setFlipped(false);
    setSpeechResult(null);
    setSpeechError(null);
    if (stopListenFn) {
      stopListenFn();
      setStopListenFn(null);
      setListening(false);
    }
  }, [index, queue]);

  if (!current) {
    return (
      <div className="panel" style={{ textAlign: 'center', padding: '32px 20px', marginTop: 20 }}>
        <Sparkles size={40} style={{ color: 'var(--accent)', marginBottom: 12 }} />
        <h2 style={{ margin: '0 0 8px', fontSize: 20 }}>Сессия завершена!</h2>
        <p style={{ margin: '0 0 20px', color: 'var(--hint)', fontSize: 14 }}>
          Все слова на сегодня повторены. Интервалы для долговременной памяти обновлены.
        </p>
        <button className="primary-btn" onClick={onRestartSession}>
          <RotateCcw size={18} />
          Начать новую сессию
        </button>
      </div>
    );
  }

  const cardProg = progress[current.id];
  const intervals = previewIntervals(cardProg);
  const pct = Math.round(((index + (flipped ? 0.5 : 0)) / queue.length) * 100);

  const handlePlay = (e: React.MouseEvent, text: string, rate = 0.95) => {
    e.stopPropagation();
    haptic('light');
    speakGreek(text, rate);
  };

  const handleMic = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (listening && stopListenFn) {
      stopListenFn();
      setListening(false);
      return;
    }
    setSpeechResult(null);
    setSpeechError(null);
    setListening(true);
    haptic('medium');

    const stop = await listenGreek(
      (transcript) => {
        const expected = normalizeGreek(current.clean, true);
        const fullExpected = normalizeGreek(current.greek.split('(')[0], true);
        const got = normalizeGreek(transcript, true);
        const ok =
          got === expected ||
          got === fullExpected ||
          got.includes(expected) ||
          expected.includes(got);
        setSpeechResult({ text: transcript, ok });
        haptic(ok ? 'success' : 'error');
      },
      (msg, isPerm) => {
        setSpeechError({ msg, isPerm });
        haptic('error');
      },
      () => {
        setListening(false);
        setStopListenFn(null);
      }
    );
    if (stop) setStopListenFn(() => stop);
  };

  const handleRate = (rating: Rating) => {
    haptic(rating === 'again' ? 'error' : rating === 'easy' ? 'success' : 'selection');
    onRate(current, rating);
    if (index + 1 < queue.length) {
      setIndex((i) => i + 1);
    } else {
      setIndex(queue.length); // triggers completion screen
    }
  };

  return (
    <div>
      <div className="progress-row">
        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>
        <div className="progress-label">
          {index + 1} / {queue.length}
        </div>
      </div>

      <div className="card-stage">
        <div
          className={`flashcard ${flipped ? 'flipped' : ''}`}
          onClick={() => {
            haptic('selection');
            setFlipped((f) => !f);
          }}
        >
          {/* FRONT */}
          <div className="card-face">
            <div className="card-badges">
              <div style={{ display: 'flex', gap: 6 }}>
                <span className="badge">{POS_RU[current.pos] || current.pos}</span>
                {current.article && (
                  <span className={`badge ${getArticleClass(current.article)}`}>
                    {current.article}
                  </span>
                )}
              </div>
              <span className="badge">
                {cardProg ? `повторов: ${cardProg.reps}` : 'новое'}
              </span>
            </div>

            <div className="card-center">
              <div className="greek-word">{current.greek}</div>
              <div className="audio-controls">
                <button
                  className="icon-btn"
                  onClick={(e) => handlePlay(e, current.greek.split('(')[0], 0.95)}
                >
                  <Volume2 size={16} />
                  Озвучить
                </button>
                <button
                  className="icon-btn"
                  onClick={(e) => handlePlay(e, current.greek.split('(')[0], 0.7)}
                >
                  0.7×
                </button>
                {isSpeechRecognitionSupported() && (
                  <button
                    className={`icon-btn ${listening ? 'recording' : ''}`}
                    onClick={handleMic}
                  >
                    {listening ? <MicOff size={16} /> : <Mic size={16} />}
                    {listening ? 'Слушаю...' : 'Произнести'}
                  </button>
                )}
              </div>

              {speechResult && (
                <div
                  className={`feedback-banner ${speechResult.ok ? 'feedback-ok' : 'feedback-warn'}`}
                  style={{ marginTop: 12, marginBottom: 0 }}
                >
                  {speechResult.ok ? 'Отлично! ' : 'Услышано: '}«{speechResult.text}»
                </div>
              )}
              {speechError && (
                <div className="feedback-banner feedback-err" style={{ marginTop: 12, marginBottom: 0 }}>
                  <div>{speechError.msg}</div>
                  {speechError.isPerm && (
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ marginTop: 8, fontSize: 12 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        openInExternalBrowser();
                      }}
                    >
                      <ExternalLink size={14} />
                      Открыть в браузере
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="tap-hint">Нажмите на карточку, чтобы увидеть перевод</div>
          </div>

          {/* BACK */}
          <div className="card-face card-back">
            <div className="card-badges">
              <span className="badge">{current.source}</span>
              <button
                className="icon-btn"
                style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={(e) => handlePlay(e, current.greek.split('(')[0], 0.95)}
              >
                <Volume2 size={14} />
                {current.clean}
              </button>
            </div>

            <div className="card-center">
              <div className="ru-word">{current.ru}</div>
              {current.example && (
                <div className="example-box" onClick={(e) => e.stopPropagation()}>
                  <div className="example-header">
                    <span>Пример из экзамена A2</span>
                    <button
                      className="icon-btn"
                      style={{ padding: '2px 8px', fontSize: 11 }}
                      onClick={(e) => handlePlay(e, current.example!, 0.9)}
                    >
                      <Volume2 size={12} />
                      Слушать
                    </button>
                  </div>
                  <div>{current.example}</div>
                  {current.exampleRu && (
                    <div style={{ marginTop: 6, color: 'var(--hint)', fontSize: 13 }}>
                      {current.exampleRu}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="tap-hint">Оцените, насколько хорошо вы помните слово</div>
          </div>
        </div>
      </div>

      {!flipped ? (
        <button
          className="primary-btn"
          onClick={() => {
            haptic('selection');
            setFlipped(true);
          }}
        >
          Показать перевод
        </button>
      ) : (
        <div className="srs-grid">
          <button className="srs-btn again" onClick={() => handleRate('again')}>
            <span>Снова</span>
            <span className="int">{intervals.again}</span>
          </button>
          <button className="srs-btn hard" onClick={() => handleRate('hard')}>
            <span>Трудно</span>
            <span className="int">{intervals.hard}</span>
          </button>
          <button className="srs-btn good" onClick={() => handleRate('good')}>
            <span>Хорошо</span>
            <span className="int">{intervals.good}</span>
          </button>
          <button className="srs-btn easy" onClick={() => handleRate('easy')}>
            <span>Легко</span>
            <span className="int">{intervals.easy}</span>
          </button>
        </div>
      )}
    </div>
  );
}
