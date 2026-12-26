export type Color = 'w' | 'b';

export type DifficultyId = 'beginner' | 'casual' | 'intermediate' | 'advanced' | 'expert';

export interface DifficultyConfig {
  id: DifficultyId;
  label: string;
  labelRu: string;
  description: string;
  skillLevel: number; // UCI Skill Level 0-20
  depth: number;
  moveTimeMs: number;
  limitStrength?: boolean;
  uciElo?: number;
}

export const DIFFICULTIES: DifficultyConfig[] = [
  {
    id: 'beginner',
    label: 'Beginner',
    labelRu: 'Новичок',
    description: 'Глубина 1–2, частые неточности. Для первых шагов.',
    skillLevel: 1,
    depth: 2,
    moveTimeMs: 150,
    limitStrength: true,
    uciElo: 800,
  },
  {
    id: 'casual',
    label: 'Casual',
    labelRu: 'Любитель',
    description: 'Глубина 4, простая тактика и спокойная игра.',
    skillLevel: 4,
    depth: 4,
    moveTimeMs: 250,
    limitStrength: true,
    uciElo: 1100,
  },
  {
    id: 'intermediate',
    label: 'Intermediate',
    labelRu: 'Средний',
    description: 'Глубина 7, находит базовые комбинации и угрозы.',
    skillLevel: 8,
    depth: 7,
    moveTimeMs: 450,
    limitStrength: true,
    uciElo: 1450,
  },
  {
    id: 'advanced',
    label: 'Advanced',
    labelRu: 'Продвинутый',
    description: 'Глубина 10, уверенная стратегия и расчёт.',
    skillLevel: 14,
    depth: 10,
    moveTimeMs: 750,
    limitStrength: true,
    uciElo: 1850,
  },
  {
    id: 'expert',
    label: 'Expert',
    labelRu: 'Эксперт',
    description: 'Глубина 13, сильная игра Stockfish без ослаблений.',
    skillLevel: 20,
    depth: 13,
    moveTimeMs: 1100,
  },
];

export type MoveClassification =
  | 'best'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder'
  | 'book';

export interface EngineLine {
  multipv: number;
  depth: number;
  scoreCp: number | null; // centipawns from WHITE's perspective
  mate: number | null; // mate in N from WHITE's perspective (+ for white winning, - for black winning)
  pv: string[]; // UCI moves
  pvSan?: string[]; // SAN moves converted via chess.js
  nodes?: number;
}

export interface PositionEval {
  fen: string;
  depth: number;
  scoreCp: number | null; // from WHITE's perspective
  mate: number | null; // from WHITE's perspective
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  lines: EngineLine[];
}

export interface AnalyzedMove {
  ply: number; // 1-based half-move index
  moveNumber: number;
  color: Color;
  san: string;
  uci: string;
  fenBefore: string;
  fenAfter: string;
  evalBefore: PositionEval;
  evalAfter: PositionEval;
  cpLoss: number; // >= 0 from the mover's perspective
  classification: MoveClassification;
  bestMoveUci: string | null;
  bestMoveSan: string | null;
}

export interface GameAnalysisResult {
  gameId: string;
  analyzedAt: number;
  depth: number;
  moves: AnalyzedMove[];
  whiteAccuracy: number | null;
  blackAccuracy: number | null;
  whiteSummary: Record<MoveClassification, number>;
  blackSummary: Record<MoveClassification, number>;
  criticalMoments: AnalyzedMove[];
}

export type GameMode = 'training' | 'serious' | 'diagnostic';
export type GameResult = 'win' | 'loss' | 'draw' | 'ongoing';

export interface GameRecord {
  id: string;
  createdAt: number;
  updatedAt: number;
  playerColor: Color;
  difficulty: DifficultyId;
  mode: GameMode;
  pgn: string;
  fen: string;
  result: GameResult;
  termination: string; // e.g., 'checkmate', 'resign', 'stalemate', 'draw', 'insufficient'
  moveCount: number; // full moves
  openingName?: string;
  analysis?: GameAnalysisResult;
  diagnosticIndex?: number; // 1, 2, or 3
}

export interface SkillScores {
  opening: number;
  center: number;
  development: number;
  tactics: number;
  calculation: number;
  strategy: number;
  pawnStructure: number;
  endgame: number;
  kingSafety: number;
  defense: number;
}

export const SKILL_LABELS: Record<keyof SkillScores, string> = {
  opening: 'Дебют',
  center: 'Контроль центра',
  development: 'Развитие фигур',
  tactics: 'Тактика',
  calculation: 'Расчёт вариантов',
  strategy: 'Стратегия',
  pawnStructure: 'Пешечная структура',
  endgame: 'Эндшпиль',
  kingSafety: 'Безопасность короля',
  defense: 'Защита',
};

export interface UserProfile {
  id: string;
  name: string;
  createdAt: number;
  diagnosticCompleted: boolean;
  diagnosticPreliminary: boolean;
  recommendedDifficulty: DifficultyId;
  skillScores: SkillScores | null;
  streakDays: number;
  lastActiveDate: string; // YYYY-MM-DD
  totalTrainingMinutes: number;
  weakPatterns: string[];
  strongPatterns: string[];
  trainingPlan: string[];
}

export type PuzzleCategory = 'tactics' | 'strategy' | 'endgame';

export interface Puzzle {
  id: string;
  category: PuzzleCategory;
  theme: string;
  title: string;
  fen: string;
  playerColor: Color;
  solutionUci: string[]; // Alternating player move, opponent reply, player move...
  hint: string;
  explanation: string;
  difficulty: 1 | 2 | 3;
}

export interface PuzzleProgress {
  puzzleId: string;
  attempts: number;
  solved: boolean;
  solvedWithoutHint: boolean;
  lastAttemptAt: number;
  nextReviewAt: number; // spaced repetition timestamp
  ease: number;
}

export interface OpeningNode {
  san: string;
  note: string;
  children?: OpeningNode[];
}

export interface OpeningLine {
  id: string;
  color: Color;
  name: string;
  englishName: string;
  eco: string;
  summary: string;
  moves: string[]; // Mainline SAN moves
  ideas: string[];
  plans: string[];
  pawnStructure: string;
  tactics: string[];
  commonMistakes: string[];
  tree: OpeningNode[];
  quiz: {
    prompt: string;
    fen: string;
    expectedSan: string;
    explanation: string;
  }[];
}

export interface OpeningProgress {
  openingId: string;
  studied: boolean;
  quizBestScore: number;
  quizTotal: number;
  lastStudiedAt: number;
}

export interface CoachMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
  fen?: string;
  source?: 'llm' | 'engine-fallback';
  provider?: string;
}

export interface CoachContextPayload {
  fen?: string;
  pgn?: string;
  lastMoveSan?: string;
  playerColor?: Color;
  evalSummary?: string;
  bestLines?: {
    san: string;
    scoreText: string;
    pvSan: string[];
  }[];
  mistakeInfo?: {
    playedSan: string;
    bestSan: string;
    cpLoss: number;
    classification: MoveClassification;
  };
  userProfile?: {
    name: string;
    recommendedDifficulty: DifficultyId;
    weakPatterns: string[];
    strongPatterns: string[];
    skillScores: SkillScores | null;
  };
  taskType?: 'explain_position' | 'explain_mistake' | 'opening_lesson' | 'chat' | 'training_plan';
}

export type NavTab = 'home' | 'play' | 'train' | 'analysis' | 'profile' | 'openings' | 'diagnostic' | 'coach';
