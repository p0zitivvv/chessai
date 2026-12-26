import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  CoachMessage,
  GameRecord,
  OpeningProgress,
  PuzzleProgress,
  UserProfile,
} from '../types/chess';

interface ChessCoachDB extends DBSchema {
  profile: {
    key: string;
    value: UserProfile;
  };
  games: {
    key: string;
    value: GameRecord;
    indexes: { 'by-date': number };
  };
  puzzleProgress: {
    key: string;
    value: PuzzleProgress;
  };
  openingProgress: {
    key: string;
    value: OpeningProgress;
  };
  coachMessages: {
    key: string;
    value: CoachMessage;
    indexes: { 'by-date': number };
  };
  meta: {
    key: string;
    value: { key: string; value: unknown };
  };
}

let dbPromise: Promise<IDBPDatabase<ChessCoachDB>> | null = null;

function getDb(): Promise<IDBPDatabase<ChessCoachDB>> {
  if (!dbPromise) {
    dbPromise = openDB<ChessCoachDB>('chess-coach-ai-db', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('profile')) {
          db.createObjectStore('profile', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('games')) {
          const games = db.createObjectStore('games', { keyPath: 'id' });
          games.createIndex('by-date', 'createdAt');
        }
        if (!db.objectStoreNames.contains('puzzleProgress')) {
          db.createObjectStore('puzzleProgress', { keyPath: 'puzzleId' });
        }
        if (!db.objectStoreNames.contains('openingProgress')) {
          db.createObjectStore('openingProgress', { keyPath: 'openingId' });
        }
        if (!db.objectStoreNames.contains('coachMessages')) {
          const msgs = db.createObjectStore('coachMessages', { keyPath: 'id' });
          msgs.createIndex('by-date', 'createdAt');
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function createDefaultProfile(): UserProfile {
  return {
    id: 'local-user',
    name: 'Игрок',
    createdAt: Date.now(),
    diagnosticCompleted: false,
    diagnosticPreliminary: true,
    recommendedDifficulty: 'casual',
    skillScores: null,
    streakDays: 1,
    lastActiveDate: todayIso(),
    totalTrainingMinutes: 0,
    weakPatterns: [],
    strongPatterns: [],
    trainingPlan: [
      'Пройдите первичную диагностику из 3 партий, чтобы Stockfish оценил ваши сильные и слабые стороны.',
      'Решите 3–5 тактических задач на проверку шахов, взятий и угроз.',
    ],
  };
}

export async function loadProfile(): Promise<UserProfile> {
  const db = await getDb();
  const existing = await db.get('profile', 'local-user');
  if (existing) {
    // Update streak if user returns on a new day
    const today = todayIso();
    if (existing.lastActiveDate !== today) {
      const yesterday = new Date();
      yesterday.setDate(yesterday.getDate() - 1);
      const yIso = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
      const nextStreak = existing.lastActiveDate === yIso ? existing.streakDays + 1 : 1;
      const updated = { ...existing, streakDays: nextStreak, lastActiveDate: today };
      await db.put('profile', updated);
      return updated;
    }
    return existing;
  }
  const fresh = createDefaultProfile();
  await db.put('profile', fresh);
  return fresh;
}

export async function saveProfile(profile: UserProfile): Promise<void> {
  const db = await getDb();
  await db.put('profile', profile);
}

export async function listGames(): Promise<GameRecord[]> {
  const db = await getDb();
  const all = await db.getAll('games');
  return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveGame(game: GameRecord): Promise<void> {
  const db = await getDb();
  await db.put('games', game);
}

export async function deleteGame(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('games', id);
}

export async function listPuzzleProgress(): Promise<Record<string, PuzzleProgress>> {
  const db = await getDb();
  const all = await db.getAll('puzzleProgress');
  const map: Record<string, PuzzleProgress> = {};
  for (const item of all) map[item.puzzleId] = item;
  return map;
}

export async function savePuzzleProgress(progress: PuzzleProgress): Promise<void> {
  const db = await getDb();
  await db.put('puzzleProgress', progress);
}

export async function listOpeningProgress(): Promise<Record<string, OpeningProgress>> {
  const db = await getDb();
  const all = await db.getAll('openingProgress');
  const map: Record<string, OpeningProgress> = {};
  for (const item of all) map[item.openingId] = item;
  return map;
}

export async function saveOpeningProgress(progress: OpeningProgress): Promise<void> {
  const db = await getDb();
  await db.put('openingProgress', progress);
}

export async function listCoachMessages(): Promise<CoachMessage[]> {
  const db = await getDb();
  const all = await db.getAll('coachMessages');
  return all.sort((a, b) => a.createdAt - b.createdAt);
}

export async function saveCoachMessage(msg: CoachMessage): Promise<void> {
  const db = await getDb();
  await db.put('coachMessages', msg);
}

export async function clearCoachMessages(): Promise<void> {
  const db = await getDb();
  await db.clear('coachMessages');
}

export async function addTrainingMinutes(minutes: number): Promise<UserProfile> {
  const profile = await loadProfile();
  const updated = {
    ...profile,
    totalTrainingMinutes: Math.round((profile.totalTrainingMinutes + minutes) * 10) / 10,
  };
  await saveProfile(updated);
  return updated;
}

export async function exportAllData(): Promise<string> {
  const [profile, games, puzzles, openings] = await Promise.all([
    loadProfile(),
    listGames(),
    listPuzzleProgress(),
    listOpeningProgress(),
  ]);
  return JSON.stringify({ profile, games, puzzles, openings, exportedAt: Date.now() }, null, 2);
}

export async function clearAllData(): Promise<void> {
  const db = await getDb();
  await Promise.all([
    db.clear('profile'),
    db.clear('games'),
    db.clear('puzzleProgress'),
    db.clear('openingProgress'),
    db.clear('coachMessages'),
    db.clear('meta'),
  ]);
}
