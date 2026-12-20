import { CardProgress, CrosswordProgress, CrosswordPuzzle } from '../types';

// Fixed epoch: 2025-01-01T00:00:00Z in minutes (keeps timestamps to ~6-7 digits)
const EPOCH_MIN = Math.floor(Date.UTC(2025, 0, 1) / 60000);

function toMin(ms: number | undefined): number {
  if (!ms) return 0;
  return Math.max(0, Math.round(ms / 60000) - EPOCH_MIN);
}

function fromMin(min: number): number {
  if (!min) return 0;
  return (min + EPOCH_MIN) * 60000;
}

/**
 * Compact SRS CardProgress format:
 *   id,reps,lapses,intervalMins,easeX100,dueMin,lastMin
 * Records separated by `;`.
 * ~29-33 bytes per card vs ~110 bytes in JSON (~3.5x smaller).
 */
export function encodeProgress(map: Record<number, CardProgress>): string {
  const records: string[] = [];
  for (const card of Object.values(map)) {
    const intMins = Math.max(0, Math.round(card.intervalDays * 24 * 60));
    const easeX100 = Math.round(card.ease * 100);
    records.push(
      `${card.id},${card.reps},${card.lapses},${intMins},${easeX100},${toMin(card.dueAt)},${toMin(card.lastReviewedAt)}`
    );
  }
  return records.join(';');
}

export function decodeProgress(raw: string | null): Record<number, CardProgress> {
  if (!raw) return {};
  const trimmed = raw.trim();
  if (!trimmed) return {};

  // Backward compatibility: legacy JSON format
  if (trimmed.startsWith('{')) {
    try {
      return JSON.parse(trimmed) as Record<number, CardProgress>;
    } catch {
      return {};
    }
  }

  const out: Record<number, CardProgress> = {};
  for (const rec of trimmed.split(';')) {
    if (!rec) continue;
    const parts = rec.split(',');
    if (parts.length < 7) continue;
    const id = parseInt(parts[0], 10);
    const reps = parseInt(parts[1], 10);
    const lapses = parseInt(parts[2], 10);
    const intMins = parseInt(parts[3], 10);
    const easeX100 = parseInt(parts[4], 10);
    const dueMin = parseInt(parts[5], 10);
    const lastMin = parseInt(parts[6], 10);
    if (!Number.isFinite(id)) continue;
    out[id] = {
      id,
      reps: Number.isFinite(reps) ? reps : 0,
      lapses: Number.isFinite(lapses) ? lapses : 0,
      intervalDays: Number.isFinite(intMins) ? intMins / (24 * 60) : 0,
      ease: Number.isFinite(easeX100) ? easeX100 / 100 : 2.5,
      dueAt: fromMin(Number.isFinite(dueMin) ? dueMin : 0),
      lastReviewedAt: fromMin(Number.isFinite(lastMin) ? lastMin : 0),
    };
  }
  return out;
}

function getWhiteCellCoords(puzzle: CrosswordPuzzle): Array<{ r: number; c: number; letter: string }> {
  const sol = new Map<string, { r: number; c: number; letter: string }>();
  for (const entry of puzzle.entries) {
    for (let i = 0; i < entry.answer.length; i++) {
      const r = entry.direction === 'across' ? entry.row : entry.row + i;
      const c = entry.direction === 'across' ? entry.col + i : entry.col;
      const key = `${r},${c}`;
      if (!sol.has(key)) {
        sol.set(key, { r, c, letter: entry.answer[i] });
      }
    }
  }
  return Array.from(sol.values()).sort((a, b) => (a.r !== b.r ? a.r - b.r : a.c - b.c));
}

/**
 * Compact CrosswordProgress format:
 * - Completed with no revealed hints: `id|C|completedMin` (~16 bytes!)
 * - In progress or with revealed hints: `id|0|completedMin|gridStr` (or `|1|` if completed)
 *   where `gridStr` encodes only white cells in row-major order:
 *     `.` = empty, uppercase Greek = user letter, lowercase Greek = revealed hint letter.
 *   Trailing dots are stripped.
 * Records separated by `;`.
 */
export function encodeCrosswords(
  map: Record<string, CrosswordProgress>,
  puzzles: CrosswordPuzzle[]
): string {
  const puzzleById = new Map(puzzles.map((p) => [p.id, p]));
  const records: string[] = [];

  for (const [id, prog] of Object.entries(map)) {
    const puzzle = puzzleById.get(id);
    if (!puzzle) continue;

    const hasRevealed = Boolean(prog.revealed && Object.values(prog.revealed).some(Boolean));
    const hasCells = Boolean(prog.cells && Object.keys(prog.cells).length > 0);
    if (!hasCells && !prog.completed) continue;

    if (prog.completed && !hasRevealed) {
      records.push(`${id}|C|${toMin(prog.completedAt)}`);
      continue;
    }

    const coords = getWhiteCellCoords(puzzle);
    let gridStr = '';
    for (const { r, c } of coords) {
      const k = `${r},${c}`;
      const ch = prog.cells[k];
      if (!ch) {
        gridStr += '.';
      } else if (prog.revealed?.[k]) {
        gridStr += ch.toLowerCase();
      } else {
        gridStr += ch.toUpperCase();
      }
    }
    gridStr = gridStr.replace(/\.+$/, '');
    records.push(`${id}|${prog.completed ? '1' : '0'}|${toMin(prog.completedAt)}|${gridStr}`);
  }

  return records.join(';');
}

export function decodeCrosswords(
  raw: string | null,
  puzzles: CrosswordPuzzle[]
): Record<string, CrosswordProgress> {
  if (!raw) return {};
  const trimmed = raw.trim();
  if (!trimmed) return {};

  // Backward compatibility: legacy JSON format
  if (trimmed.startsWith('{')) {
    try {
      return JSON.parse(trimmed) as Record<string, CrosswordProgress>;
    } catch {
      return {};
    }
  }

  const puzzleById = new Map(puzzles.map((p) => [p.id, p]));
  const out: Record<string, CrosswordProgress> = {};

  for (const rec of trimmed.split(';')) {
    if (!rec) continue;
    const parts = rec.split('|');
    if (parts.length < 3) continue;
    const [id, flag, compMinStr, gridStr = ''] = parts;
    const puzzle = puzzleById.get(id);
    if (!puzzle) continue;

    const coords = getWhiteCellCoords(puzzle);
    const completedAt = fromMin(parseInt(compMinStr, 10) || 0) || undefined;

    if (flag === 'C') {
      const cells: Record<string, string> = {};
      for (const { r, c, letter } of coords) {
        cells[`${r},${c}`] = letter;
      }
      out[id] = { cells, revealed: {}, completed: true, completedAt };
      continue;
    }

    const cells: Record<string, string> = {};
    const revealed: Record<string, boolean> = {};
    for (let i = 0; i < gridStr.length && i < coords.length; i++) {
      const ch = gridStr[i];
      if (ch === '.') continue;
      const { r, c } = coords[i];
      const k = `${r},${c}`;
      const upper = ch.toUpperCase();
      cells[k] = upper;
      if (ch !== upper) {
        revealed[k] = true;
      }
    }

    out[id] = {
      cells,
      revealed,
      completed: flag === '1',
      completedAt: flag === '1' ? completedAt : undefined,
    };
  }

  return out;
}
