import { useMemo, useState } from 'react';
import { Volume2, CheckCircle2, RotateCcw } from 'lucide-react';
import { CardProgress, PartOfSpeech, VocabWord } from '../types';
import { formatInterval, isDue, isMastered } from '../lib/srs';
import { speakGreek } from '../lib/speech';
import { haptic } from '../lib/telegram';

interface Props {
  words: VocabWord[];
  progress: Record<number, CardProgress>;
  onResetWord: (id: number) => void;
}

export function DictionaryView({ words, progress, onResetWord }: Props) {
  const [query, setQuery] = useState('');
  const [posFilter, setPosFilter] = useState<'all' | PartOfSpeech>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'due' | 'new' | 'mastered'>('all');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const now = Date.now();
    return words.filter((w) => {
      if (posFilter !== 'all' && w.pos !== posFilter) return false;
      const p = progress[w.id];
      if (statusFilter === 'due' && !isDue(p, now)) return false;
      if (statusFilter === 'new' && p) return false;
      if (statusFilter === 'mastered' && !isMastered(p)) return false;
      if (!q) return true;
      return (
        w.greek.toLowerCase().includes(q) ||
        w.clean.toLowerCase().includes(q) ||
        w.ru.toLowerCase().includes(q)
      );
    });
  }, [words, progress, query, posFilter, statusFilter]);

  return (
    <div>
      <input
        className="search-box"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Поиск по-гречески или по-русски..."
      />

      <div className="chip-row">
        {(
          [
            ['all', 'Все слова'],
            ['due', 'На повтор'],
            ['new', 'Новые'],
            ['mastered', 'Выучены'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            className={`chip ${statusFilter === k ? 'active' : ''}`}
            onClick={() => setStatusFilter(k)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="chip-row">
        {(
          [
            ['all', 'Все части речи'],
            ['noun', 'Сущ.'],
            ['verb', 'Глаголы'],
            ['adj', 'Прил.'],
            ['adv', 'Нареч.'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            className={`chip ${posFilter === k ? 'active' : ''}`}
            onClick={() => setPosFilter(k)}
          >
            {label}
          </button>
        ))}
      </div>

      <div style={{ fontSize: 12, color: 'var(--hint)', marginBottom: 8 }}>
        Найдено слов: {filtered.length}
      </div>

      <div className="dict-list">
        {filtered.slice(0, 120).map((w) => {
          const p = progress[w.id];
          const mastered = isMastered(p);
          const expanded = expandedId === w.id;
          return (
            <div
              key={w.id}
              className="dict-item"
              onClick={() => setExpandedId(expanded ? null : w.id)}
            >
              <div className="dict-row">
                <div>
                  <div style={{ fontWeight: 700, fontSize: 16, display: 'flex', alignItems: 'center', gap: 6 }}>
                    {w.greek}
                    {mastered && <CheckCircle2 size={15} style={{ color: 'var(--green)' }} />}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--hint)' }}>{w.ru}</div>
                </div>
                <button
                  className="icon-btn"
                  style={{ padding: '7px 10px' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    haptic('light');
                    speakGreek(w.greek.split('(')[0], 0.95);
                  }}
                >
                  <Volume2 size={16} />
                </button>
              </div>

              {expanded && (
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                  {w.example && (
                    <div style={{ fontSize: 13, marginBottom: 8, lineHeight: 1.4 }}>
                      <span style={{ color: 'var(--hint)', fontSize: 11 }}>{w.source}: </span>
                      {w.example}
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--hint)' }}>
                    <span>
                      {p
                        ? `Интервал: ${formatInterval(p.intervalDays)} · повторов: ${p.reps}`
                        : 'Ещё не изучалось'}
                    </span>
                    {p && (
                      <button
                        className="icon-btn"
                        style={{ padding: '4px 8px', fontSize: 11 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onResetWord(w.id);
                        }}
                      >
                        <RotateCcw size={12} />
                        Сбросить
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
