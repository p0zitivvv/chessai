import { Chess } from 'chess.js';
import type {
  AnalyzedMove,
  Color,
  DifficultyId,
  GameAnalysisResult,
  GameRecord,
  MoveClassification,
  PositionEval,
  SkillScores,
} from '../types/chess';
import { stockfish } from './stockfish';

export function formatEval(scoreCp: number | null, mate: number | null): string {
  if (mate !== null) {
    if (mate === 0) return '#';
    return mate > 0 ? `#${mate}` : `-#${Math.abs(mate)}`;
  }
  if (scoreCp === null) return '0.00';
  const pawns = scoreCp / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(2)}`;
}

/**
 * Convert centipawn score (White's perspective) to White's winning probability [0, 100]
 * Uses the Lichess calibrated logistic curve.
 */
export function evalToWinPercent(scoreCp: number | null, mate: number | null): number {
  if (mate !== null) {
    if (mate === 0) return 50;
    return mate > 0 ? 100 : 0;
  }
  if (scoreCp === null) return 50;
  const clamped = Math.max(-1500, Math.min(1500, scoreCp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

/**
 * Convert eval to a comparable centipawn scalar from WHITE's perspective.
 */
export function evalToScalarCp(ev: PositionEval): number {
  if (ev.mate !== null) {
    if (ev.mate === 0) return 0;
    return ev.mate > 0 ? 10000 - Math.min(50, ev.mate) * 100 : -10000 + Math.min(50, Math.abs(ev.mate)) * 100;
  }
  return ev.scoreCp ?? 0;
}

export function classifyMove(cpLoss: number, isBestMove: boolean, winLossPct: number): MoveClassification {
  if (isBestMove || cpLoss <= 10) return 'best';
  if (cpLoss <= 25 && winLossPct <= 2.5) return 'excellent';
  if (cpLoss <= 60 && winLossPct <= 6) return 'good';
  if (cpLoss <= 130 || winLossPct <= 11) return 'inaccuracy';
  if (cpLoss <= 260 || winLossPct <= 20) return 'mistake';
  return 'blunder';
}

export const CLASSIFICATION_META: Record<
  MoveClassification,
  { label: string; labelRu: string; color: string; badgeBg: string }
> = {
  best: {
    label: 'Best Move',
    labelRu: 'Лучший ход',
    color: '#39D98A',
    badgeBg: 'rgba(57, 217, 138, 0.16)',
  },
  excellent: {
    label: 'Excellent',
    labelRu: 'Отлично',
    color: '#6CE5B1',
    badgeBg: 'rgba(108, 229, 177, 0.14)',
  },
  good: {
    label: 'Good',
    labelRu: 'Хорошо',
    color: '#7AB8FF',
    badgeBg: 'rgba(122, 184, 255, 0.14)',
  },
  book: {
    label: 'Book',
    labelRu: 'Теория',
    color: '#B8C4D4',
    badgeBg: 'rgba(184, 196, 212, 0.14)',
  },
  inaccuracy: {
    label: 'Inaccuracy',
    labelRu: 'Неточность',
    color: '#F5C451',
    badgeBg: 'rgba(245, 196, 81, 0.16)',
  },
  mistake: {
    label: 'Mistake',
    labelRu: 'Ошибка',
    color: '#FF914D',
    badgeBg: 'rgba(255, 145, 77, 0.16)',
  },
  blunder: {
    label: 'Blunder',
    labelRu: 'Зевок',
    color: '#FF5C6C',
    badgeBg: 'rgba(255, 92, 108, 0.18)',
  },
};

function moveAccuracy(winBeforeForMover: number, winAfterForMover: number): number {
  const diff = Math.max(0, winBeforeForMover - winAfterForMover);
  const acc = 103.1668 * Math.exp(-0.04354 * diff) - 3.1669;
  return Math.max(0, Math.min(100, acc));
}

function emptySummary(): Record<MoveClassification, number> {
  return {
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  };
}

export async function analyzeFullGame(
  pgn: string,
  gameId: string,
  options: {
    depth?: number;
    moveTimeMs?: number;
    onProgress?: (current: number, total: number, lastMove?: AnalyzedMove) => void;
    shouldAbort?: () => boolean;
  } = {},
): Promise<GameAnalysisResult> {
  const chess = new Chess();
  chess.loadPgn(pgn);
  const history = chess.history({ verbose: true });

  const replay = new Chess();
  const depth = options.depth ?? 10;
  const moveTimeMs = options.moveTimeMs ?? 350;

  // Evaluate all positions (0..history.length)
  const positions: { fen: string; eval: PositionEval }[] = [];
  const totalPositions = history.length + 1;

  for (let i = 0; i < totalPositions; i++) {
    if (options.shouldAbort?.()) {
      throw new Error('Analysis cancelled');
    }
    const fen = replay.fen();
    const ev = await stockfish.analyzePosition(fen, {
      depth,
      moveTimeMs,
      multipv: 2,
    });
    positions.push({ fen, eval: ev });

    if (i < history.length) {
      replay.move(history[i].san);
    }

    if (options.onProgress) {
      options.onProgress(i + 1, totalPositions);
    }
  }

  const analyzedMoves: AnalyzedMove[] = [];
  const whiteSummary = emptySummary();
  const blackSummary = emptySummary();
  const whiteAccs: number[] = [];
  const blackAccs: number[] = [];

  for (let i = 0; i < history.length; i++) {
    const move = history[i];
    const evalBefore = positions[i].eval;
    const evalAfter = positions[i + 1].eval;

    const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
    const isWhite = move.color === 'w';
    const sign = isWhite ? 1 : -1;

    const beforeScalar = evalToScalarCp(evalBefore) * sign;
    const afterScalar = evalToScalarCp(evalAfter) * sign;
    const cpLoss = Math.max(0, beforeScalar - afterScalar);

    const winBeforeWhite = evalToWinPercent(evalBefore.scoreCp, evalBefore.mate);
    const winAfterWhite = evalToWinPercent(evalAfter.scoreCp, evalAfter.mate);
    const winBeforeMover = isWhite ? winBeforeWhite : 100 - winBeforeWhite;
    const winAfterMover = isWhite ? winAfterWhite : 100 - winAfterWhite;
    const winLossPct = Math.max(0, winBeforeMover - winAfterMover);

    const isBest = evalBefore.bestMoveUci === uci;
    const classification = classifyMove(cpLoss, isBest, winLossPct);

    if (isWhite) {
      whiteSummary[classification]++;
      whiteAccs.push(moveAccuracy(winBeforeMover, winAfterMover));
    } else {
      blackSummary[classification]++;
      blackAccs.push(moveAccuracy(winBeforeMover, winAfterMover));
    }

    analyzedMoves.push({
      ply: i + 1,
      moveNumber: Math.floor(i / 2) + 1,
      color: move.color as Color,
      san: move.san,
      uci,
      fenBefore: positions[i].fen,
      fenAfter: positions[i + 1].fen,
      evalBefore,
      evalAfter,
      cpLoss,
      classification,
      bestMoveUci: evalBefore.bestMoveUci,
      bestMoveSan: evalBefore.bestMoveSan,
    });
  }

  const avg = (arr: number[]) =>
    arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null;

  const criticalMoments = [...analyzedMoves]
    .filter((m) => m.classification === 'blunder' || m.classification === 'mistake' || m.cpLoss >= 140)
    .sort((a, b) => b.cpLoss - a.cpLoss)
    .slice(0, 6);

  return {
    gameId,
    analyzedAt: Date.now(),
    depth,
    moves: analyzedMoves,
    whiteAccuracy: avg(whiteAccs),
    blackAccuracy: avg(blackAccs),
    whiteSummary,
    blackSummary,
    criticalMoments,
  };
}

function clampScore(v: number): number {
  return Math.max(1, Math.min(10, Math.round(v * 10) / 10));
}

/**
 * Compute preliminary 10-skill assessment from real analyzed games.
 * Strictly based on Stockfish cpLoss across game phases and heuristics.
 */
export function computeSkillsFromGames(games: GameRecord[]): {
  scores: SkillScores;
  recommendedDifficulty: DifficultyId;
  weakPatterns: string[];
  strongPatterns: string[];
  trainingPlan: string[];
} {
  const analyzed = games.filter((g) => g.analysis && g.analysis.moves.length > 0);
  const playerMoves: AnalyzedMove[] = [];
  for (const g of analyzed) {
    for (const m of g.analysis!.moves) {
      if (m.color === g.playerColor) playerMoves.push(m);
    }
  }

  const avgCpLoss = (moves: AnalyzedMove[], fallback: number) =>
    moves.length
      ? moves.reduce((acc, m) => acc + Math.min(600, m.cpLoss), 0) / moves.length
      : fallback;

  const scoreFromLoss = (loss: number) => {
    // 10 cp loss -> ~9.5, 40 -> ~8, 90 -> ~6, 160 -> ~4, 280+ -> ~2
    const raw = 10 - Math.pow(loss / 25, 0.72);
    return clampScore(raw);
  };

  const overallLoss = avgCpLoss(playerMoves, 140);
  const openingMoves = playerMoves.filter((m) => m.moveNumber <= 10);
  const middlegameMoves = playerMoves.filter((m) => m.moveNumber > 10 && m.moveNumber <= 28);
  const endgameMoves = playerMoves.filter((m) => m.moveNumber > 28);

  const blunders = playerMoves.filter((m) => m.classification === 'blunder').length;
  const mistakes = playerMoves.filter((m) => m.classification === 'mistake').length;
  const bestMoves = playerMoves.filter((m) => m.classification === 'best' || m.classification === 'excellent').length;
  const total = Math.max(1, playerMoves.length);
  const blunderRate = blunders / total;
  const bestRate = bestMoves / total;

  // Check castling speed & center control from actual moves
  let castledCount = 0;
  let centerPushCount = 0;
  for (const g of analyzed) {
    const pm = g.analysis!.moves.filter((m) => m.color === g.playerColor);
    if (pm.some((m) => m.moveNumber <= 12 && (m.san === 'O-O' || m.san === 'O-O-O'))) {
      castledCount++;
    }
    if (
      pm.some(
        (m) =>
          m.moveNumber <= 5 &&
          (m.san === 'e4' || m.san === 'd4' || m.san === 'e5' || m.san === 'd5' || m.san === 'c4' || m.san === 'c5'),
      )
    ) {
      centerPushCount++;
    }
  }
  const gameDiv = Math.max(1, analyzed.length);
  const castleBonus = (castledCount / gameDiv) * 2.2;
  const centerBonus = (centerPushCount / gameDiv) * 2.0;

  const opening = clampScore(scoreFromLoss(avgCpLoss(openingMoves, overallLoss)) + 0.3);
  const development = clampScore(scoreFromLoss(avgCpLoss(openingMoves, overallLoss)) * 0.75 + castleBonus + 0.8);
  const center = clampScore(scoreFromLoss(avgCpLoss(openingMoves, overallLoss)) * 0.7 + centerBonus + 1.0);
  const tactics = clampScore(scoreFromLoss(overallLoss) - blunderRate * 9 + bestRate * 1.5);
  const calculation = clampScore(scoreFromLoss(avgCpLoss(middlegameMoves, overallLoss)) - (mistakes / total) * 4);
  const strategy = clampScore(scoreFromLoss(avgCpLoss(middlegameMoves, overallLoss)) + 0.4);
  const pawnStructure = clampScore(scoreFromLoss(avgCpLoss(middlegameMoves, overallLoss)) * 0.85 + 0.9);
  const endgame = endgameMoves.length
    ? scoreFromLoss(avgCpLoss(endgameMoves, overallLoss))
    : clampScore(scoreFromLoss(overallLoss) * 0.9);
  const kingSafety = clampScore(scoreFromLoss(overallLoss) * 0.65 + castleBonus + 1.1);
  const defense = clampScore(
    scoreFromLoss(avgCpLoss(playerMoves.filter((m) => (m.evalBefore.scoreCp ?? 0) * (m.color === 'w' ? 1 : -1) < -50), overallLoss)) -
      blunderRate * 6,
  );

  const scores: SkillScores = {
    opening,
    center,
    development,
    tactics,
    calculation,
    strategy,
    pawnStructure,
    endgame,
    kingSafety,
    defense,
  };

  let recommendedDifficulty: DifficultyId = 'beginner';
  if (overallLoss < 40) recommendedDifficulty = 'expert';
  else if (overallLoss < 70) recommendedDifficulty = 'advanced';
  else if (overallLoss < 110) recommendedDifficulty = 'intermediate';
  else if (overallLoss < 165) recommendedDifficulty = 'casual';
  else recommendedDifficulty = 'beginner';

  const weakPatterns: string[] = [];
  const strongPatterns: string[] = [];
  const trainingPlan: string[] = [];

  if (blunderRate > 0.08) {
    weakPatterns.push('Частые зевки и незащищённые фигуры');
    trainingPlan.push('Ежедневно: 5 задач на мат в 1–2 хода и проверку угроз соперника');
  }
  if (opening < 5.5) {
    weakPatterns.push('Ошибки в ранней стадии партии (дебют)');
    trainingPlan.push('Изучить 1 базовый дебют за белых (Итальянская или Лондонская) и 1 за чёрных');
  }
  if (castledCount / gameDiv < 0.6) {
    weakPatterns.push('Поздняя рокировка и уязвимость короля');
    trainingPlan.push('Контролировать правило первых 10 ходов: центр → лёгкие фигуры → рокировка');
  }
  if (endgame < 5.5) {
    weakPatterns.push('Неуверенная игра в окончаниях');
    trainingPlan.push('Пройти раздел Эндшпиль: оппозиция, правило квадрата, ладейные окончания');
  }
  if (calculation < 5.5) {
    weakPatterns.push('Поверхностный расчёт в миттельшпиле');
    trainingPlan.push('Перед каждым ходом проверять: шахи, взятия, угрозы (CCT)');
  }

  if (bestRate > 0.35) strongPatterns.push('Хорошая точность в ключевых позициях');
  if (opening >= 6.5) strongPatterns.push('Уверенное начало партии и развитие');
  if (castledCount / gameDiv >= 0.7) strongPatterns.push('Своевременная безопасность короля');
  if (strategy >= 6.5) strongPatterns.push('Понимание позиционных планов');
  if (tactics >= 6.5) strongPatterns.push('Крепкое тактическое зрение');

  if (weakPatterns.length === 0) {
    weakPatterns.push('Точность расчёта под давлением');
  }
  if (strongPatterns.length === 0) {
    strongPatterns.push('Базовое понимание правил и стремление к росту');
  }
  if (trainingPlan.length === 0) {
    trainingPlan.push('Разбирать критические моменты после каждой сыгранной партии');
  }

  return { scores, recommendedDifficulty, weakPatterns, strongPatterns, trainingPlan };
}
