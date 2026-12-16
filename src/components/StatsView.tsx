import { Flame, CheckCircle2, Clock, BookOpen, Trash2 } from 'lucide-react';
import { CardProgress, UserStats, VocabWord } from '../types';
import { isDue, isMastered } from '../lib/srs';

interface Props {
  words: VocabWord[];
  progress: Record<number, CardProgress>;
  stats: UserStats;
  onResetAll: () => void;
}

export function StatsView({ words, progress, stats, onResetAll }: Props) {
  const now = Date.now();
  const total = words.length;
  let mastered = 0;
  let learning = 0;
  let due = 0;

  for (const w of words) {
    const p = progress[w.id];
    if (!p) continue;
    if (isMastered(p)) mastered++;
    else learning++;
    if (isDue(p, now)) due++;
  }

  const fresh = total - mastered - learning;
  const pct = total ? Math.round((mastered / total) * 100) : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <div>
            <div style={{ fontSize: 13, color: 'var(--hint)' }}>Прогресс уровня A2</div>
            <div style={{ fontSize: 26, fontWeight: 800 }}>
              {mastered} <span style={{ fontSize: 15, color: 'var(--hint)', fontWeight: 600 }}>/ {total} слов</span>
            </div>
          </div>
          <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--accent)' }}>{pct}%</div>
        </div>
        <div className="progress-track" style={{ height: 10 }}>
          <div className="progress-fill" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div className="panel" style={{ padding: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--amber)', fontSize: 13, fontWeight: 600 }}>
            <Flame size={16} /> Серия дней
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>{stats.streakDays}</div>
        </div>

        <div className="panel" style={{ padding: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--blue)', fontSize: 13, fontWeight: 600 }}>
            <Clock size={16} /> На повтор сейчас
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>{due}</div>
        </div>

        <div className="panel" style={{ padding: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--green)', fontSize: 13, fontWeight: 600 }}>
            <CheckCircle2 size={16} /> Изучаются
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>{learning}</div>
        </div>

        <div className="panel" style={{ padding: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--hint)', fontSize: 13, fontWeight: 600 }}>
            <BookOpen size={16} /> Новые слова
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>{fresh}</div>
        </div>
      </div>

      <div className="panel" style={{ fontSize: 13, color: 'var(--hint)', lineHeight: 1.5 }}>
        <div style={{ fontWeight: 700, color: 'var(--text)', marginBottom: 4 }}>Источники базы A2</div>
        Слова и примеры собраны из реальных экзаменационных вариантов Ελληνομάθεια A2:
        <br />• <b>greek-exams.com</b> (2015–2018, ΚΛΙΚ A2, ΚΠΛ A2, Sample A)
        <br />• <b>greek-language.gr</b> (официальные PDF-задания ΚΕΓ A2)
      </div>

      <button
        className="icon-btn"
        style={{ justifyContent: 'center', color: 'var(--red)', borderColor: 'rgba(239,68,68,0.35)' }}
        onClick={() => {
          if (window.confirm('Сбросить весь прогресс изучения слов?')) {
            onResetAll();
          }
        }}
      >
        <Trash2 size={15} />
        Сбросить весь прогресс
      </button>
    </div>
  );
}
