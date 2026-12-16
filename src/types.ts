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

export type AppTab = 'learn' | 'spelling' | 'dict' | 'stats';
