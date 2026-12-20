import { useEffect, useMemo, useState } from 'react';
import { Layers, Keyboard, Grid3x3, BookMarked, BarChart3, Flame } from 'lucide-react';
import rawVocab from './data/vocab.json';
import rawCrosswords from './data/crosswords.json';
import { AppTab, CardProgress, CrosswordProgress, CrosswordPuzzle, Rating, UserStats, VocabWord } from './types';
import { buildStudyQueue, isDue, reviewCard } from './lib/srs';
import { initTelegram, loadChunkedStorage, loadStorage, saveChunkedStorage, saveStorage } from './lib/telegram';
import { decodeCrosswords, decodeProgress, encodeCrosswords, encodeProgress } from './lib/compactStorage';
import { FlashcardTrainer } from './components/FlashcardTrainer';
import { SpellingTrainer } from './components/SpellingTrainer';
import { CrosswordTrainer } from './components/CrosswordTrainer';
import { DictionaryView } from './components/DictionaryView';
import { StatsView } from './components/StatsView';

const PROGRESS_KEY = 'greek_a2_progress_v1';
const PROGRESS_COMPACT_KEY = 'gp2';
const STATS_KEY = 'greek_a2_stats_v1';
const CUSTOM_WORDS_KEY = 'greek_a2_custom_v1';
const CROSSWORDS_KEY = 'greek_a2_crosswords_v1';
const CROSSWORDS_COMPACT_KEY = 'gc2';

const baseWords = rawVocab as VocabWord[];
const crosswordPuzzles = rawCrosswords as CrosswordPuzzle[];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

const DEFAULT_STATS: UserStats = {
  streakDays: 0,
  lastStudyDate: '',
  todayCount: 0,
  totalReviews: 0,
};

export function App() {
  const [tab, setTab] = useState<AppTab>('learn');
  const [progress, setProgress] = useState<Record<number, CardProgress>>({});
  const [stats, setStats] = useState<UserStats>(DEFAULT_STATS);
  const [customWords, setCustomWords] = useState<VocabWord[]>([]);
  const [crosswordProgress, setCrosswordProgress] = useState<Record<string, CrosswordProgress>>({});
  const [sessionSeed, setSessionSeed] = useState(0);
  const [loaded, setLoaded] = useState(false);

  const words = useMemo(() => [...customWords, ...baseWords], [customWords]);

  useEffect(() => {
    initTelegram();
    Promise.all([
      loadChunkedStorage(PROGRESS_COMPACT_KEY, PROGRESS_KEY),
      loadStorage(STATS_KEY),
      loadStorage(CUSTOM_WORDS_KEY),
      loadChunkedStorage(CROSSWORDS_COMPACT_KEY, CROSSWORDS_KEY),
    ]).then(([pRaw, sRaw, cRaw, cwRaw]) => {
      if (pRaw) {
        const decoded = decodeProgress(pRaw);
        setProgress(decoded);
        // Migrate legacy JSON to compact chunked format once
        if (pRaw.trim().startsWith('{')) {
          saveChunkedStorage(PROGRESS_COMPACT_KEY, encodeProgress(decoded));
        }
      }
      if (sRaw) {
        try {
          const parsed = JSON.parse(sRaw) as UserStats;
          if (parsed.lastStudyDate !== todayIso()) {
            parsed.todayCount = 0;
          }
          setStats(parsed);
        } catch {
          // ignore
        }
      }
      if (cRaw) {
        try {
          setCustomWords(JSON.parse(cRaw));
        } catch {
          // ignore
        }
      }
      if (cwRaw) {
        const decodedCw = decodeCrosswords(cwRaw, crosswordPuzzles);
        setCrosswordProgress(decodedCw);
        if (cwRaw.trim().startsWith('{')) {
          saveChunkedStorage(CROSSWORDS_COMPACT_KEY, encodeCrosswords(decodedCw, crosswordPuzzles));
        }
      }
      setLoaded(true);
    });
  }, []);

  const studyQueue = useMemo(() => {
    if (!loaded) return [];
    return buildStudyQueue(words, progress, 20);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, sessionSeed]);

  const dueCount = useMemo(() => {
    const now = Date.now();
    return words.filter((w) => isDue(progress[w.id], now)).length;
  }, [progress]);

  const handleRate = (word: VocabWord, rating: Rating) => {
    const updatedCard = reviewCard(word.id, progress[word.id], rating);
    const nextProgress = { ...progress, [word.id]: updatedCard };
    setProgress(nextProgress);
    saveChunkedStorage(PROGRESS_COMPACT_KEY, encodeProgress(nextProgress));

    const today = todayIso();
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const nextStreak =
      stats.lastStudyDate === today
        ? stats.streakDays || 1
        : stats.lastStudyDate === yesterday
        ? stats.streakDays + 1
        : 1;

    const nextStats: UserStats = {
      streakDays: nextStreak,
      lastStudyDate: today,
      todayCount: (stats.lastStudyDate === today ? stats.todayCount : 0) + 1,
      totalReviews: stats.totalReviews + 1,
    };
    setStats(nextStats);
    saveStorage(STATS_KEY, JSON.stringify(nextStats));
  };

  const handleResetWord = (id: number) => {
    const next = { ...progress };
    delete next[id];
    setProgress(next);
    saveChunkedStorage(PROGRESS_COMPACT_KEY, encodeProgress(next));
  };

  const handleResetAll = () => {
    setProgress({});
    setStats(DEFAULT_STATS);
    saveChunkedStorage(PROGRESS_COMPACT_KEY, '');
    saveStorage(STATS_KEY, JSON.stringify(DEFAULT_STATS));
    setSessionSeed((s) => s + 1);
  };

  const handleAddCustomWord = (word: Omit<VocabWord, 'id'>) => {
    const newWord: VocabWord = { ...word, id: Date.now(), isCustom: true };
    const next = [newWord, ...customWords];
    setCustomWords(next);
    saveStorage(CUSTOM_WORDS_KEY, JSON.stringify(next));
    setSessionSeed((s) => s + 1);
  };

  const handleDeleteCustomWord = (id: number) => {
    const next = customWords.filter((w) => w.id !== id);
    setCustomWords(next);
    saveStorage(CUSTOM_WORDS_KEY, JSON.stringify(next));
    handleResetWord(id);
  };

  const handleUpdateCrossword = (puzzleId: string, nextPuzzleProgress: CrosswordProgress) => {
    setCrosswordProgress((prev) => {
      const next = { ...prev, [puzzleId]: nextPuzzleProgress };
      saveChunkedStorage(CROSSWORDS_COMPACT_KEY, encodeCrosswords(next, crosswordPuzzles));
      return next;
    });
  };

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="brand">
          <div className="brand-flag">ΕΛ</div>
          <div>
            <div className="brand-title">Ελληνικά A2</div>
            <div className="brand-sub">{words.length} слов экзамена</div>
          </div>
        </div>
        <div className="pill-stat">
          <Flame size={14} style={{ color: 'var(--amber)' }} />
          <span>{stats.todayCount} сегодня</span>
          {dueCount > 0 && <span style={{ color: 'var(--accent)' }}>· {dueCount} повтор</span>}
        </div>
      </header>

      <main className="main-content">
        {!loaded ? null : tab === 'learn' ? (
          <FlashcardTrainer
            queue={studyQueue}
            progress={progress}
            onRate={handleRate}
            onRestartSession={() => setSessionSeed((s) => s + 1)}
          />
        ) : tab === 'spelling' ? (
          <SpellingTrainer
            queue={studyQueue}
            onRate={handleRate}
            onRestartSession={() => setSessionSeed((s) => s + 1)}
          />
        ) : tab === 'crossword' ? (
          <CrosswordTrainer
            puzzles={crosswordPuzzles}
            progressMap={crosswordProgress}
            onUpdateProgress={handleUpdateCrossword}
          />
        ) : tab === 'dict' ? (
          <DictionaryView
            words={words}
            progress={progress}
            onResetWord={handleResetWord}
            onAddCustomWord={handleAddCustomWord}
            onDeleteCustomWord={handleDeleteCustomWord}
          />
        ) : (
          <StatsView
            words={words}
            progress={progress}
            stats={stats}
            onResetAll={handleResetAll}
          />
        )}
      </main>

      <nav className="bottom-nav">
        <button
          className={`nav-btn ${tab === 'learn' ? 'active' : ''}`}
          onClick={() => setTab('learn')}
        >
          <Layers size={20} />
          Карточки
        </button>
        <button
          className={`nav-btn ${tab === 'spelling' ? 'active' : ''}`}
          onClick={() => setTab('spelling')}
        >
          <Keyboard size={20} />
          Спеллинг
        </button>
        <button
          className={`nav-btn ${tab === 'crossword' ? 'active' : ''}`}
          onClick={() => setTab('crossword')}
        >
          <Grid3x3 size={20} />
          Кроссворд
        </button>
        <button
          className={`nav-btn ${tab === 'dict' ? 'active' : ''}`}
          onClick={() => setTab('dict')}
        >
          <BookMarked size={20} />
          Словарь
        </button>
        <button
          className={`nav-btn ${tab === 'stats' ? 'active' : ''}`}
          onClick={() => setTab('stats')}
        >
          <BarChart3 size={20} />
          Прогресс
        </button>
      </nav>
    </div>
  );
}

export default App;
