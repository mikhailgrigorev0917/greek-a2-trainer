import { useMemo, useState } from 'react';
import { Volume2, CheckCircle2, RotateCcw, Plus, Trash2, X } from 'lucide-react';
import { CardProgress, PartOfSpeech, VocabWord } from '../types';
import { formatInterval, isDue, isMastered } from '../lib/srs';
import { speakGreek } from '../lib/speech';
import { haptic } from '../lib/telegram';

interface Props {
  words: VocabWord[];
  progress: Record<number, CardProgress>;
  onResetWord: (id: number) => void;
  onAddCustomWord: (word: Omit<VocabWord, 'id'>) => void;
  onDeleteCustomWord: (id: number) => void;
}

export function DictionaryView({
  words,
  progress,
  onResetWord,
  onAddCustomWord,
  onDeleteCustomWord,
}: Props) {
  const [query, setQuery] = useState('');
  const [posFilter, setPosFilter] = useState<'all' | PartOfSpeech>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'due' | 'new' | 'mastered' | 'custom'>('all');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);

  const [newGreek, setNewGreek] = useState('');
  const [newRu, setNewRu] = useState('');
  const [newPos, setNewPos] = useState<PartOfSpeech>('noun');
  const [newExample, setNewExample] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const now = Date.now();
    return words.filter((w) => {
      if (posFilter !== 'all' && w.pos !== posFilter) return false;
      const p = progress[w.id];
      if (statusFilter === 'due' && !isDue(p, now)) return false;
      if (statusFilter === 'new' && p) return false;
      if (statusFilter === 'mastered' && !isMastered(p)) return false;
      if (statusFilter === 'custom' && !w.isCustom) return false;
      if (!q) return true;
      return (
        w.greek.toLowerCase().includes(q) ||
        w.clean.toLowerCase().includes(q) ||
        w.ru.toLowerCase().includes(q)
      );
    });
  }, [words, progress, query, posFilter, statusFilter]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = newGreek.trim();
    const ru = newRu.trim();
    if (!raw || !ru) return;

    const parts = raw.split(/\s+/);
    let article: string | null = null;
    let clean = raw;
    if (parts.length >= 2 && ['ο', 'η', 'το', 'οι', 'τα'].includes(parts[0].toLowerCase())) {
      article = parts[0].toLowerCase();
      clean = parts.slice(1).join(' ');
    }

    onAddCustomWord({
      greek: raw,
      clean,
      article,
      pos: newPos,
      ru,
      example: newExample.trim() || null,
      source: 'Мои слова',
      isCustom: true,
    });
    haptic('success');
    setNewGreek('');
    setNewRu('');
    setNewExample('');
    setShowAddForm(false);
  };

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        <input
          className="search-box"
          style={{ marginBottom: 0, flex: 1 }}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Поиск по-гречески или по-русски..."
        />
        <button
          type="button"
          className="icon-btn"
          style={{ background: 'var(--accent)', color: 'var(--accent-text)', borderColor: 'transparent' }}
          onClick={() => setShowAddForm((v) => !v)}
        >
          {showAddForm ? <X size={18} /> : <Plus size={18} />}
          {showAddForm ? 'Отмена' : 'Своё'}
        </button>
      </div>

      {showAddForm && (
        <form className="panel" style={{ marginBottom: 12 }} onSubmit={handleCreate}>
          <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 10 }}>Новая карточка</div>
          <input
            className="search-box"
            placeholder="Греческое слово (напр. το τραπέζι)"
            value={newGreek}
            onChange={(e) => setNewGreek(e.target.value)}
            required
          />
          <input
            className="search-box"
            placeholder="Перевод на русском (напр. стол)"
            value={newRu}
            onChange={(e) => setNewRu(e.target.value)}
            required
          />
          <div className="chip-row" style={{ marginBottom: 10 }}>
            {(
              [
                ['noun', 'Сущ.'],
                ['verb', 'Глагол'],
                ['adj', 'Прил.'],
                ['adv', 'Нареч.'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className={`chip ${newPos === k ? 'active' : ''}`}
                onClick={() => setNewPos(k)}
              >
                {label}
              </button>
            ))}
          </div>
          <input
            className="search-box"
            placeholder="Пример предложения (необязательно)"
            value={newExample}
            onChange={(e) => setNewExample(e.target.value)}
          />
          <button type="submit" className="primary-btn">
            Сохранить карточку
          </button>
        </form>
      )}

      <div className="chip-row">
        {(
          [
            ['all', 'Все слова'],
            ['due', 'На повтор'],
            ['new', 'Новые'],
            ['mastered', 'Выучены'],
            ['custom', 'Мои слова'],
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
                    {w.isCustom && <span className="badge" style={{ fontSize: 10, padding: '2px 7px' }}>моё</span>}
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
                      <div>
                        <span style={{ color: 'var(--hint)', fontSize: 11 }}>{w.source}: </span>
                        {w.example}
                      </div>
                      {w.exampleRu && (
                        <div style={{ color: 'var(--hint)', fontSize: 12, marginTop: 3 }}>
                          {w.exampleRu}
                        </div>
                      )}
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--hint)', gap: 8 }}>
                    <span>
                      {p
                        ? `Интервал: ${formatInterval(p.intervalDays)} · повторов: ${p.reps}`
                        : 'Ещё не изучалось'}
                    </span>
                    <div style={{ display: 'flex', gap: 6 }}>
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
                      {w.isCustom && (
                        <button
                          className="icon-btn"
                          style={{ padding: '4px 8px', fontSize: 11, color: 'var(--red)' }}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteCustomWord(w.id);
                          }}
                        >
                          <Trash2 size={12} />
                          Удалить
                        </button>
                      )}
                    </div>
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
