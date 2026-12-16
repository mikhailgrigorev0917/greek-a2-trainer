import { CardProgress, Rating, VocabWord } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_MS = 60 * 1000;

export function formatInterval(days: number): string {
  if (days < 1 / 24) {
    const mins = Math.max(1, Math.round(days * 24 * 60));
    return `${mins} мин`;
  }
  if (days < 1) {
    const hrs = Math.max(1, Math.round(days * 24));
    return `${hrs} ч`;
  }
  if (days < 7) {
    const d = Math.round(days);
    return `${d} д`;
  }
  if (days < 30) {
    const w = Math.round(days / 7);
    return `${w} нед`;
  }
  const m = Math.round(days / 30);
  return `${m} мес`;
}

function computeNextInterval(card: CardProgress | undefined, rating: Rating): {
  intervalDays: number;
  ease: number;
  reps: number;
  lapses: number;
} {
  const prevEase = card?.ease ?? 2.5;
  const prevInterval = card?.intervalDays ?? 0;
  const prevReps = card?.reps ?? 0;
  const prevLapses = card?.lapses ?? 0;

  if (rating === 'again') {
    return {
      intervalDays: 10 / (24 * 60), // 10 minutes
      ease: Math.max(1.3, prevEase - 0.2),
      reps: 0,
      lapses: prevLapses + 1,
    };
  }

  if (rating === 'hard') {
    const nextInt = prevReps === 0 ? 0.5 : Math.max(1, prevInterval * 1.2);
    return {
      intervalDays: nextInt,
      ease: Math.max(1.3, prevEase - 0.15),
      reps: prevReps + 1,
      lapses: prevLapses,
    };
  }

  if (rating === 'good') {
    let nextInt: number;
    if (prevReps === 0) nextInt = 1;
    else if (prevReps === 1) nextInt = 3;
    else nextInt = Math.round(prevInterval * prevEase);
    return {
      intervalDays: Math.max(1, nextInt),
      ease: prevEase,
      reps: prevReps + 1,
      lapses: prevLapses,
    };
  }

  // easy
  const nextInt = prevReps === 0 ? 4 : Math.max(4, Math.round(prevInterval * prevEase * 1.3));
  return {
    intervalDays: nextInt,
    ease: Math.min(3.0, prevEase + 0.15),
    reps: prevReps + 1,
    lapses: prevLapses,
  };
}

export function previewIntervals(card: CardProgress | undefined): Record<Rating, string> {
  return {
    again: formatInterval(computeNextInterval(card, 'again').intervalDays),
    hard: formatInterval(computeNextInterval(card, 'hard').intervalDays),
    good: formatInterval(computeNextInterval(card, 'good').intervalDays),
    easy: formatInterval(computeNextInterval(card, 'easy').intervalDays),
  };
}

export function reviewCard(
  id: number,
  card: CardProgress | undefined,
  rating: Rating,
  now = Date.now()
): CardProgress {
  const next = computeNextInterval(card, rating);
  const deltaMs = next.intervalDays < 1 ? Math.max(10 * MIN_MS, next.intervalDays * DAY_MS) : next.intervalDays * DAY_MS;
  return {
    id,
    reps: next.reps,
    lapses: next.lapses,
    intervalDays: next.intervalDays,
    ease: next.ease,
    dueAt: now + deltaMs,
    lastReviewedAt: now,
  };
}

export function isMastered(card: CardProgress | undefined): boolean {
  return Boolean(card && card.reps >= 2 && card.intervalDays >= 7);
}

export function isDue(card: CardProgress | undefined, now = Date.now()): boolean {
  return Boolean(card && card.dueAt <= now);
}

export function buildStudyQueue(
  words: VocabWord[],
  progress: Record<number, CardProgress>,
  sessionSize = 20,
  now = Date.now()
): VocabWord[] {
  const due: VocabWord[] = [];
  const fresh: VocabWord[] = [];

  for (const w of words) {
    const p = progress[w.id];
    if (!p) {
      fresh.push(w);
    } else if (p.dueAt <= now) {
      due.push(w);
    }
  }

  // Sort due cards: oldest due first
  due.sort((a, b) => (progress[a.id]?.dueAt ?? 0) - (progress[b.id]?.dueAt ?? 0));

  // Shuffle fresh words so they don't appear in alphabetical order
  for (let i = fresh.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [fresh[i], fresh[j]] = [fresh[j], fresh[i]];
  }

  const queue = [...due.slice(0, sessionSize)];
  if (queue.length < sessionSize) {
    queue.push(...fresh.slice(0, sessionSize - queue.length));
  }
  return queue;
}
