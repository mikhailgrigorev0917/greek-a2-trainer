import { useEffect, useMemo, useState, useCallback } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Keyboard,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  CrosswordDifficulty,
  CrosswordDirection,
  CrosswordEntry,
  CrosswordProgress,
  CrosswordPuzzle,
} from '../types';
import { speakGreek } from '../lib/speech';
import { haptic } from '../lib/telegram';

interface Props {
  puzzles: CrosswordPuzzle[];
  progressMap: Record<string, CrosswordProgress>;
  onUpdateProgress: (puzzleId: string, next: CrosswordProgress) => void;
}

const DIFF_LABELS: Record<CrosswordDifficulty, string> = {
  easy: 'Лёгкий',
  medium: 'Средний',
  hard: 'Сложный',
};

const POS_LABELS: Record<string, string> = {
  noun: 'сущ.',
  verb: 'глаг.',
  adj: 'прил.',
  adv: 'нареч.',
};

const KEYBOARD_ROWS = [
  ['Α', 'Β', 'Γ', 'Δ', 'Ε', 'Ζ', 'Η', 'Θ'],
  ['Ι', 'Κ', 'Λ', 'Μ', 'Ν', 'Ξ', 'Ο', 'Π'],
  ['Ρ', 'Σ', 'Τ', 'Υ', 'Φ', 'Χ', 'Ψ', 'Ω'],
];

const GREEK_UPPER_MAP: Record<string, string> = {
  ά: 'Α', έ: 'Ε', ή: 'Η', ί: 'Ι', ό: 'Ο', ύ: 'Υ', ώ: 'Ω',
  ϊ: 'Ι', ϋ: 'Υ', ΐ: 'Ι', ΰ: 'Υ',
  Ά: 'Α', Έ: 'Ε', Ή: 'Η', Ί: 'Ι', Ό: 'Ο', Ύ: 'Υ', Ώ: 'Ω',
  ς: 'Σ',
};

function toGreekGridChar(key: string): string | null {
  if (key.length !== 1) return null;
  const mapped = GREEK_UPPER_MAP[key] || key.toUpperCase();
  if (/^[Α-Ω]$/.test(mapped)) return mapped;
  return null;
}

function cellKey(r: number, c: number): string {
  return `${r},${c}`;
}

function getEntryCells(entry: CrosswordEntry): Array<{ r: number; c: number; letter: string }> {
  const res: Array<{ r: number; c: number; letter: string }> = [];
  for (let i = 0; i < entry.answer.length; i++) {
    res.push({
      r: entry.direction === 'across' ? entry.row : entry.row + i,
      c: entry.direction === 'across' ? entry.col + i : entry.col,
      letter: entry.answer[i],
    });
  }
  return res;
}

function isEntrySolved(entry: CrosswordEntry, cells: Record<string, string>): boolean {
  return getEntryCells(entry).every(({ r, c, letter }) => cells[cellKey(r, c)] === letter);
}

function countSolvedEntries(puzzle: CrosswordPuzzle, cells: Record<string, string>): number {
  return puzzle.entries.filter((e) => isEntrySolved(e, cells)).length;
}

export function CrosswordTrainer({ puzzles, progressMap, onUpdateProgress }: Props) {
  const [filter, setFilter] = useState<'all' | CrosswordDifficulty>('all');
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedCell, setSelectedCell] = useState<{ r: number; c: number }>({ r: 0, c: 0 });
  const [direction, setDirection] = useState<CrosswordDirection>('across');
  const [checkedErrors, setCheckedErrors] = useState<Record<string, boolean>>({});
  const [showKeyboard, setShowKeyboard] = useState(true);

  const activePuzzle = useMemo(
    () => puzzles.find((p) => p.id === activeId) ?? null,
    [puzzles, activeId]
  );

  // Build cell lookup maps for active puzzle
  const gridMeta = useMemo(() => {
    if (!activePuzzle) return null;
    const solution: Record<string, string> = {};
    const numbers: Record<string, number> = {};
    const cellEntries: Record<string, { across?: CrosswordEntry; down?: CrosswordEntry }> = {};

    for (const entry of activePuzzle.entries) {
      const startK = cellKey(entry.row, entry.col);
      if (!numbers[startK]) numbers[startK] = entry.number;
      for (const { r, c, letter } of getEntryCells(entry)) {
        const k = cellKey(r, c);
        solution[k] = letter;
        if (!cellEntries[k]) cellEntries[k] = {};
        cellEntries[k][entry.direction] = entry;
      }
    }

    const acrossEntries = activePuzzle.entries
      .filter((e) => e.direction === 'across')
      .sort((a, b) => a.number - b.number);
    const downEntries = activePuzzle.entries
      .filter((e) => e.direction === 'down')
      .sort((a, b) => a.number - b.number);
    const orderedEntries = [...acrossEntries, ...downEntries];

    return { solution, numbers, cellEntries, acrossEntries, downEntries, orderedEntries };
  }, [activePuzzle]);

  const currentProgress: CrosswordProgress = useMemo(() => {
    if (!activePuzzle) return { cells: {}, revealed: {}, completed: false };
    return progressMap[activePuzzle.id] || { cells: {}, revealed: {}, completed: false };
  }, [activePuzzle, progressMap]);

  const openPuzzle = useCallback(
    (puzzle: CrosswordPuzzle) => {
      haptic('light');
      setActiveId(puzzle.id);
      setCheckedErrors({});
      const first =
        puzzle.entries.find((e) => e.direction === 'across') || puzzle.entries[0];
      if (first) {
        setSelectedCell({ r: first.row, c: first.col });
        setDirection(first.direction);
      }
    },
    []
  );

  // Determine the currently active entry based on selectedCell + direction
  const activeEntry: CrosswordEntry | null = useMemo(() => {
    if (!gridMeta) return null;
    const k = cellKey(selectedCell.r, selectedCell.c);
    const info = gridMeta.cellEntries[k];
    if (!info) return gridMeta.orderedEntries[0] ?? null;
    return info[direction] || info.across || info.down || null;
  }, [gridMeta, selectedCell, direction]);

  const activeWordCellSet = useMemo(() => {
    const set = new Set<string>();
    if (!activeEntry) return set;
    for (const { r, c } of getEntryCells(activeEntry)) {
      set.add(cellKey(r, c));
    }
    return set;
  }, [activeEntry]);

  const solvedCellSet = useMemo(() => {
    const set = new Set<string>();
    if (!activePuzzle) return set;
    for (const entry of activePuzzle.entries) {
      if (isEntrySolved(entry, currentProgress.cells)) {
        for (const { r, c } of getEntryCells(entry)) {
          set.add(cellKey(r, c));
        }
      }
    }
    return set;
  }, [activePuzzle, currentProgress.cells]);

  const commitCells = useCallback(
    (nextCells: Record<string, string>, nextRevealed?: Record<string, boolean>) => {
      if (!activePuzzle || !gridMeta) return;
      const allKeys = Object.keys(gridMeta.solution);
      const isComplete = allKeys.every((k) => nextCells[k] === gridMeta.solution[k]);
      const wasComplete = currentProgress.completed;

      if (isComplete && !wasComplete) {
        haptic('success');
      }

      onUpdateProgress(activePuzzle.id, {
        cells: nextCells,
        revealed: nextRevealed ?? currentProgress.revealed ?? {},
        completed: isComplete,
        completedAt: isComplete ? currentProgress.completedAt || Date.now() : undefined,
      });
    },
    [activePuzzle, gridMeta, currentProgress, onUpdateProgress]
  );

  const selectEntry = useCallback(
    (entry: CrosswordEntry) => {
      haptic('selection');
      setDirection(entry.direction);
      const cells = getEntryCells(entry);
      const firstEmpty = cells.find(({ r, c }) => !currentProgress.cells[cellKey(r, c)]);
      const target = firstEmpty || cells[0];
      setSelectedCell({ r: target.r, c: target.c });
    },
    [currentProgress.cells]
  );

  const handleCellClick = (r: number, c: number) => {
    if (!gridMeta) return;
    const k = cellKey(r, c);
    const info = gridMeta.cellEntries[k];
    if (!info) return;

    haptic('selection');
    if (selectedCell.r === r && selectedCell.c === c) {
      // Toggle direction if intersection
      if (info.across && info.down) {
        setDirection((d) => (d === 'across' ? 'down' : 'across'));
      }
    } else {
      setSelectedCell({ r, c });
      if (!info[direction]) {
        setDirection(info.across ? 'across' : 'down');
      }
    }
  };

  const handleInputLetter = useCallback(
    (letter: string) => {
      if (!activePuzzle || !gridMeta || !activeEntry) return;
      const k = cellKey(selectedCell.r, selectedCell.c);
      if (!gridMeta.solution[k]) return;

      haptic('light');
      const nextCells = { ...currentProgress.cells, [k]: letter };
      commitCells(nextCells);

      if (checkedErrors[k]) {
        setCheckedErrors((prev) => {
          const copy = { ...prev };
          delete copy[k];
          return copy;
        });
      }

      // Advance to next cell in activeEntry
      const wordCells = getEntryCells(activeEntry);
      const idx = wordCells.findIndex((wc) => wc.r === selectedCell.r && wc.c === selectedCell.c);
      if (idx >= 0 && idx < wordCells.length - 1) {
        // Prefer next empty cell ahead, otherwise immediate next cell
        const nextEmpty = wordCells.slice(idx + 1).find((wc) => !nextCells[cellKey(wc.r, wc.c)]);
        const nextTarget = nextEmpty || wordCells[idx + 1];
        setSelectedCell({ r: nextTarget.r, c: nextTarget.c });
      }
    },
    [activePuzzle, gridMeta, activeEntry, selectedCell, currentProgress.cells, checkedErrors, commitCells]
  );

  const handleBackspace = useCallback(() => {
    if (!activePuzzle || !gridMeta || !activeEntry) return;
    const k = cellKey(selectedCell.r, selectedCell.c);
    haptic('light');

    if (currentProgress.cells[k]) {
      const nextCells = { ...currentProgress.cells };
      delete nextCells[k];
      commitCells(nextCells);
      setCheckedErrors((prev) => {
        if (!prev[k]) return prev;
        const copy = { ...prev };
        delete copy[k];
        return copy;
      });
      return;
    }

    // Move back one cell in active word and clear it
    const wordCells = getEntryCells(activeEntry);
    const idx = wordCells.findIndex((wc) => wc.r === selectedCell.r && wc.c === selectedCell.c);
    if (idx > 0) {
      const prevCell = wordCells[idx - 1];
      const prevK = cellKey(prevCell.r, prevCell.c);
      setSelectedCell({ r: prevCell.r, c: prevCell.c });
      if (currentProgress.cells[prevK]) {
        const nextCells = { ...currentProgress.cells };
        delete nextCells[prevK];
        commitCells(nextCells);
      }
    }
  }, [activePuzzle, gridMeta, activeEntry, selectedCell, currentProgress.cells, commitCells]);

  const handleCycleClue = useCallback(
    (delta: number) => {
      if (!gridMeta || !activeEntry) return;
      const list = gridMeta.orderedEntries;
      const idx = list.findIndex(
        (e) => e.number === activeEntry.number && e.direction === activeEntry.direction
      );
      if (idx < 0) return;
      const next = list[(idx + delta + list.length) % list.length];
      selectEntry(next);
    },
    [gridMeta, activeEntry, selectEntry]
  );

  // Physical keyboard support
  useEffect(() => {
    if (!activePuzzle || !gridMeta) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
        return;
      }
      if (e.key === 'Tab' || e.key === 'Enter') {
        e.preventDefault();
        handleCycleClue(e.shiftKey ? -1 : 1);
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const dr = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        const dc = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        let nr = selectedCell.r + dr;
        let nc = selectedCell.c + dc;
        while (nr >= 0 && nr < activePuzzle.rows && nc >= 0 && nc < activePuzzle.cols) {
          const nk = cellKey(nr, nc);
          if (gridMeta.solution[nk]) {
            setSelectedCell({ r: nr, c: nc });
            const info = gridMeta.cellEntries[nk];
            const prefDir: CrosswordDirection = dr !== 0 ? 'down' : 'across';
            if (info?.[prefDir]) setDirection(prefDir);
            else if (info?.across) setDirection('across');
            else if (info?.down) setDirection('down');
            break;
          }
          nr += dr;
          nc += dc;
        }
        return;
      }

      const gr = toGreekGridChar(e.key);
      if (gr) {
        e.preventDefault();
        handleInputLetter(gr);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePuzzle, gridMeta, selectedCell, handleBackspace, handleCycleClue, handleInputLetter]);

  const handleRevealCell = () => {
    if (!gridMeta || !activeEntry) return;
    const k = cellKey(selectedCell.r, selectedCell.c);
    const correct = gridMeta.solution[k];
    if (!correct) return;
    haptic('light');
    const nextCells = { ...currentProgress.cells, [k]: correct };
    const nextRevealed = { ...(currentProgress.revealed || {}), [k]: true };
    commitCells(nextCells, nextRevealed);
    setCheckedErrors((prev) => {
      const copy = { ...prev };
      delete copy[k];
      return copy;
    });
    const wordCells = getEntryCells(activeEntry);
    const idx = wordCells.findIndex((wc) => wc.r === selectedCell.r && wc.c === selectedCell.c);
    const nextEmpty = wordCells.slice(idx + 1).find((wc) => !nextCells[cellKey(wc.r, wc.c)]);
    if (nextEmpty) setSelectedCell({ r: nextEmpty.r, c: nextEmpty.c });
  };

  const handleRevealWord = () => {
    if (!activeEntry) return;
    haptic('medium');
    const nextCells = { ...currentProgress.cells };
    const nextRevealed = { ...(currentProgress.revealed || {}) };
    const nextErrors = { ...checkedErrors };
    for (const { r, c, letter } of getEntryCells(activeEntry)) {
      const k = cellKey(r, c);
      if (nextCells[k] !== letter) {
        nextRevealed[k] = true;
      }
      nextCells[k] = letter;
      delete nextErrors[k];
    }
    setCheckedErrors(nextErrors);
    commitCells(nextCells, nextRevealed);
    speakGreek(activeEntry.greek, 0.95);
  };

  const handleCheck = () => {
    if (!gridMeta) return;
    const errs: Record<string, boolean> = {};
    let errCount = 0;
    for (const [k, val] of Object.entries(currentProgress.cells)) {
      if (val && gridMeta.solution[k] && val !== gridMeta.solution[k]) {
        errs[k] = true;
        errCount++;
      }
    }
    setCheckedErrors(errs);
    haptic(errCount > 0 ? 'error' : 'success');
  };

  const handleResetPuzzle = () => {
    if (!activePuzzle) return;
    haptic('medium');
    setCheckedErrors({});
    onUpdateProgress(activePuzzle.id, { cells: {}, revealed: {}, completed: false });
  };

  // --- LIST VIEW ---
  if (!activePuzzle || !gridMeta) {
    const filtered =
      filter === 'all' ? puzzles : puzzles.filter((p) => p.difficulty === filter);
    const completedCount = puzzles.filter((p) => progressMap[p.id]?.completed).length;

    return (
      <div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 10,
          }}
        >
          <div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>Кроссворды</div>
            <div style={{ fontSize: 12, color: 'var(--hint)' }}>
              Слова A0 и экзамена A2 · решено {completedCount} из {puzzles.length}
            </div>
          </div>
        </div>

        <div className="chip-row">
          {(['all', 'easy', 'medium', 'hard'] as const).map((f) => (
            <button
              key={f}
              type="button"
              className={`chip ${filter === f ? 'active' : ''}`}
              onClick={() => {
                haptic('selection');
                setFilter(f);
              }}
            >
              {f === 'all' ? `Все (${puzzles.length})` : DIFF_LABELS[f]}
            </button>
          ))}
        </div>

        <div className="cw-list">
          {filtered.map((p) => {
            const prog = progressMap[p.id];
            const solvedWords = prog ? countSolvedEntries(p, prog.cells) : 0;
            const totalWords = p.entries.length;
            const pct = Math.round((solvedWords / totalWords) * 100);
            const a0Count = p.entries.filter((e) => e.level === 'A0').length;
            const a2Count = totalWords - a0Count;

            return (
              <button
                key={p.id}
                type="button"
                className={`cw-card ${prog?.completed ? 'completed' : ''}`}
                onClick={() => openPuzzle(p)}
              >
                <div className="cw-card-top">
                  <div style={{ textAlign: 'left' }}>
                    <div className="cw-card-title">
                      {prog?.completed && (
                        <CheckCircle2
                          size={16}
                          style={{ color: 'var(--green)', flexShrink: 0 }}
                        />
                      )}
                      {p.title}
                    </div>
                    <div className="cw-card-sub">{p.subtitle}</div>
                  </div>
                  <span className={`badge cw-diff-${p.difficulty}`}>
                    {DIFF_LABELS[p.difficulty]}
                  </span>
                </div>

                <div className="cw-card-meta">
                  <span>
                    {p.rows}×{p.cols}
                  </span>
                  <span>·</span>
                  <span>{totalWords} слов</span>
                  <span>·</span>
                  <span>
                    {a0Count} A0 + {a2Count} A2
                  </span>
                </div>

                <div className="progress-row" style={{ marginBottom: 0, marginTop: 10 }}>
                  <div className="progress-track" style={{ background: 'var(--bg)' }}>
                    <div
                      className="progress-fill"
                      style={{
                        width: `${pct}%`,
                        background: prog?.completed ? 'var(--green)' : 'var(--accent)',
                      }}
                    />
                  </div>
                  <div className="progress-label" style={{ minWidth: 56 }}>
                    {prog?.completed ? 'Решён' : `${solvedWords}/${totalWords}`}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // --- ACTIVE PUZZLE VIEW ---
  const solvedWordsCount = countSolvedEntries(activePuzzle, currentProgress.cells);
  const activeEntrySolved = activeEntry ? isEntrySolved(activeEntry, currentProgress.cells) : false;
  const nextUnsolvedPuzzle = puzzles.find(
    (p) => p.id !== activePuzzle.id && !progressMap[p.id]?.completed
  );

  return (
    <div className="cw-play">
      {/* Top bar */}
      <div className="cw-topbar">
        <button
          type="button"
          className="icon-btn"
          style={{ padding: '6px 10px', fontSize: 13 }}
          onClick={() => {
            haptic('light');
            setActiveId(null);
          }}
        >
          <ArrowLeft size={16} />
          Список
        </button>

        <div style={{ textAlign: 'center', flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: 15,
              fontWeight: 700,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {activePuzzle.title}
          </div>
          <div style={{ fontSize: 11, color: 'var(--hint)' }}>
            {solvedWordsCount} / {activePuzzle.entries.length} слов · {activePuzzle.rows}×
            {activePuzzle.cols}
          </div>
        </div>

        <button
          type="button"
          className="icon-btn"
          style={{ padding: '6px 10px' }}
          title="Начать заново"
          onClick={handleResetPuzzle}
        >
          <RotateCcw size={15} />
        </button>
      </div>

      {/* Completion banner */}
      {currentProgress.completed && (
        <div className="cw-complete-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <Sparkles size={18} style={{ color: 'var(--green)' }} />
            <span style={{ fontWeight: 800, fontSize: 15 }}>Кроссворд решён! Μπράβο!</span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--hint)', marginBottom: nextUnsolvedPuzzle ? 10 : 0 }}>
            Все {activePuzzle.entries.length} слов отгаданы. Нажимайте на слова ниже, чтобы прослушать произношение.
          </div>
          {nextUnsolvedPuzzle && (
            <button
              type="button"
              className="primary-btn"
              style={{ padding: '10px 14px', fontSize: 14 }}
              onClick={() => openPuzzle(nextUnsolvedPuzzle)}
            >
              Следующий: {nextUnsolvedPuzzle.title}
            </button>
          )}
        </div>
      )}

      {/* Active clue bar */}
      {activeEntry && (
        <div className="cw-clue-bar">
          <button
            type="button"
            className="cw-clue-nav"
            aria-label="Предыдущий вопрос"
            onClick={() => handleCycleClue(-1)}
          >
            <ChevronLeft size={18} />
          </button>

          <div className="cw-clue-body">
            <div className="cw-clue-badges">
              <span className="cw-clue-num">
                {activeEntry.number}
                {activeEntry.direction === 'across' ? '→' : '↓'}
              </span>
              <span className={`badge cw-lvl-${activeEntry.level.toLowerCase()}`}>
                {activeEntry.level}
              </span>
              <span className="badge">{POS_LABELS[activeEntry.pos] || activeEntry.pos}</span>
              {activeEntry.article && <span className="badge">{activeEntry.article} ___</span>}
              <span style={{ fontSize: 11, color: 'var(--hint)' }}>
                {activeEntry.answer.length} букв
              </span>
            </div>
            <div className="cw-clue-text">{activeEntry.clue}</div>
            {activeEntrySolved && (
              <div className="cw-clue-solved-row">
                <span style={{ color: 'var(--green)', fontWeight: 700 }}>{activeEntry.greek}</span>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ padding: '3px 8px', fontSize: 11 }}
                  onClick={() => {
                    haptic('light');
                    speakGreek(activeEntry.greek, 0.9);
                  }}
                >
                  <Volume2 size={13} />
                  Слушать
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            className="cw-clue-nav"
            aria-label="Следующий вопрос"
            onClick={() => handleCycleClue(1)}
          >
            <ChevronRight size={18} />
          </button>
        </div>
      )}

      {/* Crossword grid */}
      <div className="cw-grid-wrap">
        <div
          className="cw-grid"
          style={{
            gridTemplateColumns: `repeat(${activePuzzle.cols}, minmax(0, 1fr))`,
            maxWidth: activePuzzle.cols <= 7 ? 360 : activePuzzle.cols <= 9 ? 420 : 488,
          }}
        >
          {Array.from({ length: activePuzzle.rows }).map((_, r) =>
            Array.from({ length: activePuzzle.cols }).map((__, c) => {
              const k = cellKey(r, c);
              const sol = gridMeta.solution[k];
              if (!sol) {
                return <div key={k} className="cw-cell cw-cell-black" />;
              }

              const val = currentProgress.cells[k] || '';
              const isSelected = selectedCell.r === r && selectedCell.c === c;
              const isInWord = activeWordCellSet.has(k);
              const isWrong = Boolean(checkedErrors[k]);
              const isRevealed = Boolean(currentProgress.revealed?.[k]);
              const isSolved = solvedCellSet.has(k);
              const num = gridMeta.numbers[k];

              const classes = [
                'cw-cell',
                'cw-cell-white',
                isInWord ? 'in-word' : '',
                isSelected ? 'selected' : '',
                isSolved ? 'solved' : '',
                isRevealed ? 'revealed' : '',
                isWrong ? 'wrong' : '',
              ]
                .filter(Boolean)
                .join(' ');

              return (
                <button
                  key={k}
                  type="button"
                  className={classes}
                  onClick={() => handleCellClick(r, c)}
                >
                  {num !== undefined && <span className="cw-cell-num">{num}</span>}
                  <span
                    className="cw-cell-letter"
                    style={{
                      fontSize:
                        activePuzzle.cols >= 11 ? 14 : activePuzzle.cols >= 9 ? 16 : 19,
                    }}
                  >
                    {val}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Action buttons */}
      <div className="cw-actions">
        <button type="button" className="icon-btn cw-action-btn" onClick={handleRevealCell}>
          <Lightbulb size={15} />
          Буква
        </button>
        <button type="button" className="icon-btn cw-action-btn" onClick={handleRevealWord}>
          <Eye size={15} />
          Слово
        </button>
        <button type="button" className="icon-btn cw-action-btn" onClick={handleCheck}>
          <Check size={15} />
          Проверить
        </button>
        <button
          type="button"
          className={`icon-btn cw-action-btn ${showKeyboard ? 'active-toggle' : ''}`}
          onClick={() => {
            haptic('selection');
            setShowKeyboard((v) => !v);
          }}
        >
          <Keyboard size={15} />
        </button>
      </div>

      {/* Built-in Greek keyboard */}
      {showKeyboard && (
        <div className="cw-keyboard">
          {KEYBOARD_ROWS.map((row, ri) => (
            <div key={ri} className="cw-kb-row">
              {row.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  className="cw-kb-key"
                  onClick={() => handleInputLetter(ch)}
                >
                  {ch}
                </button>
              ))}
              {ri === 2 && (
                <button
                  type="button"
                  className="cw-kb-key cw-kb-back"
                  onClick={handleBackspace}
                  aria-label="Стереть"
                >
                  ⌫
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Clues list */}
      <div className="cw-clues-grid">
        <div className="cw-clue-group">
          <div className="cw-clue-group-title">По горизонтали (→)</div>
          {gridMeta.acrossEntries.map((entry) => {
            const solved = isEntrySolved(entry, currentProgress.cells);
            const isActive =
              activeEntry?.number === entry.number && activeEntry?.direction === 'across';
            return (
              <div
                key={`a-${entry.number}`}
                className={`cw-clue-item ${isActive ? 'active' : ''} ${solved ? 'solved' : ''}`}
                onClick={() => selectEntry(entry)}
              >
                <div className="cw-clue-item-main">
                  <span className="cw-clue-item-num">{entry.number}.</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="cw-clue-item-text">
                      {entry.clue}{' '}
                      <span style={{ color: 'var(--hint)', fontSize: 11 }}>
                        ({entry.answer.length})
                      </span>
                    </div>
                    {solved && (
                      <div className="cw-clue-item-ans">
                        {entry.greek}
                      </div>
                    )}
                  </div>
                  <span className={`badge cw-lvl-${entry.level.toLowerCase()}`}>
                    {entry.level}
                  </span>
                  {solved && (
                    <button
                      type="button"
                      className="cw-speak-mini"
                      aria-label="Озвучить"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        haptic('light');
                        speakGreek(entry.greek, 0.9);
                      }}
                    >
                      <Volume2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="cw-clue-group">
          <div className="cw-clue-group-title">По вертикали (↓)</div>
          {gridMeta.downEntries.map((entry) => {
            const solved = isEntrySolved(entry, currentProgress.cells);
            const isActive =
              activeEntry?.number === entry.number && activeEntry?.direction === 'down';
            return (
              <div
                key={`d-${entry.number}`}
                className={`cw-clue-item ${isActive ? 'active' : ''} ${solved ? 'solved' : ''}`}
                onClick={() => selectEntry(entry)}
              >
                <div className="cw-clue-item-main">
                  <span className="cw-clue-item-num">{entry.number}.</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="cw-clue-item-text">
                      {entry.clue}{' '}
                      <span style={{ color: 'var(--hint)', fontSize: 11 }}>
                        ({entry.answer.length})
                      </span>
                    </div>
                    {solved && (
                      <div className="cw-clue-item-ans">
                        {entry.greek}
                      </div>
                    )}
                  </div>
                  <span className={`badge cw-lvl-${entry.level.toLowerCase()}`}>
                    {entry.level}
                  </span>
                  {solved && (
                    <button
                      type="button"
                      className="cw-speak-mini"
                      aria-label="Озвучить"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        haptic('light');
                        speakGreek(entry.greek, 0.9);
                      }}
                    >
                      <Volume2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
