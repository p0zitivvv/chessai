import { Chess } from 'chess.js';
import type { Color, OpeningLine, OpeningNode } from '../types/chess';

export interface OpeningSeed {
  id: string;
  color: Color;
  name: string;
  englishName: string;
  eco: string;
  summary: string;
  moves: string[];
  ideas: string[];
  plans: string[];
  pawnStructure: string;
  tactics: string[];
  commonMistakes: string[];
  quizPly?: number; // 0-based index in `moves` that the player must find (must match `color`)
  quizPrompt?: string;
}

function buildTree(moves: string[], notes: string[]): OpeningNode[] {
  if (moves.length === 0) return [];
  const root: OpeningNode = {
    san: moves[0],
    note: notes[0] || 'Основной ход варианта.',
  };
  let cur = root;
  for (let i = 1; i < moves.length; i++) {
    const next: OpeningNode = {
      san: moves[i],
      note: notes[i] || `Ход ${Math.floor(i / 2) + 1}${i % 2 === 0 ? '.' : '...'} ${moves[i]}.`,
    };
    cur.children = [next];
    cur = next;
  }
  return [root];
}

function pickQuizPly(seed: OpeningSeed): number {
  if (typeof seed.quizPly === 'number') return seed.quizPly;
  // Pick the latest move of `seed.color` within the first 7 plies
  let candidate = seed.color === 'w' ? 0 : 1;
  for (let i = 0; i < Math.min(seed.moves.length, 8); i++) {
    const isWhite = i % 2 === 0;
    if ((seed.color === 'w' && isWhite) || (seed.color === 'b' && !isWhite)) {
      candidate = i;
    }
  }
  return candidate;
}

export function buildOpening(seed: OpeningSeed): OpeningLine {
  const quizIdx = pickQuizPly(seed);
  const c = new Chess();
  for (let i = 0; i < quizIdx; i++) {
    c.move(seed.moves[i]);
  }
  const quizFen = c.fen();
  const expectedSan = seed.moves[quizIdx];
  const moveNum = Math.floor(quizIdx / 2) + 1;

  const treeNotes = seed.moves.map((san, idx) => {
    if (idx === 0) return seed.ideas[0] || `Начало линии: ${san}.`;
    if (idx === quizIdx) return `Ключевой ход (${seed.name}): ${san}.`;
    if (idx === 1) return `Ответный ход в дебюте: ${san}.`;
    return seed.plans[idx % seed.plans.length]
      ? `Продолжение варианта (${san}).`
      : `Развитие: ${san}.`;
  });

  return {
    id: seed.id,
    color: seed.color,
    name: seed.name,
    englishName: seed.englishName,
    eco: seed.eco,
    summary: seed.summary,
    moves: seed.moves,
    ideas: seed.ideas,
    plans: seed.plans,
    pawnStructure: seed.pawnStructure,
    tactics: seed.tactics,
    commonMistakes: seed.commonMistakes,
    tree: buildTree(seed.moves.slice(0, 8), treeNotes),
    quiz: [
      {
        prompt:
          seed.quizPrompt ||
          `Какой ключевой ход ${seed.color === 'w' ? 'белых' : 'чёрных'} на ${moveNum}-м ходу характеризует дебют «${seed.name}»?`,
        fen: quizFen,
        expectedSan,
        explanation: `${expectedSan}! ${seed.ideas[0] || seed.summary}`,
      },
    ],
  };
}
