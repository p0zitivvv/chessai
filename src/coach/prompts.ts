import type { CoachContextPayload } from '../types/chess';
import { SKILL_LABELS } from '../types/chess';

export function buildCoachSystemPrompt(ctx: CoachContextPayload): string {
  const parts: string[] = [
    'Ты — персональный шахматный тренер уровня гроссмейстера внутри платформы CHESS COACH AI.',
    'Твоя задача: объяснять шахматные идеи, ошибки и планы простым, понятным и доброжелательным русским языком.',
    'КРИТИЧЕСКОЕ ПРАВИЛО: НИКОГДА не выдумывай шахматные оценки и не противоречь данным движка Stockfish. Опирайся только на переданный FEN, PGN и расчёты Stockfish.',
    'Отвечай структурированно и кратко (для удобного чтения на экране смартфона).',
  ];

  if (ctx.userProfile) {
    parts.push(
      `\nПрофиль ученика: имя ${ctx.userProfile.name}, рекомендуемая сложность: ${ctx.userProfile.recommendedDifficulty}.`,
    );
    if (ctx.userProfile.weakPatterns.length > 0) {
      parts.push(`Частые слабые стороны: ${ctx.userProfile.weakPatterns.join('; ')}.`);
    }
    if (ctx.userProfile.strongPatterns.length > 0) {
      parts.push(`Сильные стороны: ${ctx.userProfile.strongPatterns.join('; ')}.`);
    }
    if (ctx.userProfile.skillScores) {
      const scoreList = Object.entries(ctx.userProfile.skillScores)
        .map(([k, v]) => `${SKILL_LABELS[k as keyof typeof SKILL_LABELS]}: ${v}/10`)
        .join(', ');
      parts.push(`Навыки (предварительная диагностика): ${scoreList}.`);
    }
  }

  if (ctx.fen) {
    parts.push(`\nТекущая позиция (FEN): ${ctx.fen}`);
  }
  if (ctx.playerColor) {
    parts.push(`Ученик играет за: ${ctx.playerColor === 'w' ? 'белых' : 'чёрных'}.`);
  }
  if (ctx.lastMoveSan) {
    parts.push(`Последний ход: ${ctx.lastMoveSan}.`);
  }
  if (ctx.evalSummary) {
    parts.push(`Оценка Stockfish: ${ctx.evalSummary}`);
  }
  if (ctx.bestLines && ctx.bestLines.length > 0) {
    parts.push(
      `Лучшие линии Stockfish:\n` +
        ctx.bestLines
          .map((l, idx) => `${idx + 1}. ${l.san} (${l.scoreText}) — вариант: ${l.pvSan.slice(0, 6).join(' ')}`)
          .join('\n'),
    );
  }
  if (ctx.mistakeInfo) {
    parts.push(
      `\nРАЗБОР ОШИБКИ: ученик сыграл ${ctx.mistakeInfo.playedSan} (${ctx.mistakeInfo.classification}, потеря ~${Math.round(ctx.mistakeInfo.cpLoss)} сантипешек). Лучший ход по Stockfish: ${ctx.mistakeInfo.bestSan}.`,
    );
    parts.push(
      'Обязательно структурируй разбор так:\n1. Что произошло\n2. Почему ход был слабым\n3. Какой ход был лучше\n4. Какую идею нужно было увидеть\n5. Как избежать подобной ошибки в будущем',
    );
  }
  if (ctx.pgn) {
    parts.push(`\nPGN (фрагмент): ${ctx.pgn.slice(-900)}`);
  }

  return parts.join('\n');
}
