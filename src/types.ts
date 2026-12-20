export type PartOfSpeech = 'noun' | 'verb' | 'adj' | 'adv';

export interface VocabWord {
  id: number;
  greek: string;
  clean: string;
  article: string | null;
  pos: PartOfSpeech;
  ru: string;
  example: string | null;
  exampleRu?: string | null;
  source: string;
  isCustom?: boolean;
}

export type Rating = 'again' | 'hard' | 'good' | 'easy';

export interface CardProgress {
  id: number;
  reps: number;
  lapses: number;
  intervalDays: number;
  ease: number;
  dueAt: number;
  lastReviewedAt: number;
}

export interface UserStats {
  streakDays: number;
  lastStudyDate: string; // YYYY-MM-DD
  todayCount: number;
  totalReviews: number;
}

export type AppTab = 'learn' | 'spelling' | 'crossword' | 'dict' | 'stats';

export type CrosswordDifficulty = 'easy' | 'medium' | 'hard';
export type CrosswordDirection = 'across' | 'down';

export interface CrosswordEntry {
  number: number;
  direction: CrosswordDirection;
  row: number;
  col: number;
  answer: string;
  greek: string;
  article: string | null;
  pos: PartOfSpeech;
  clue: string;
  level: 'A0' | 'A2';
  vocabId: number | null;
}

export interface CrosswordPuzzle {
  id: string;
  title: string;
  subtitle: string;
  difficulty: CrosswordDifficulty;
  rows: number;
  cols: number;
  entries: CrosswordEntry[];
}

export interface CrosswordProgress {
  cells: Record<string, string>;
  revealed?: Record<string, boolean>;
  completed: boolean;
  completedAt?: number;
}
