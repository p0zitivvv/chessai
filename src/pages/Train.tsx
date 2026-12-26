import { useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowRight,
  BookOpen,
  BotMessageSquare,
  CheckCircle2,
  Crosshair,
  Lightbulb,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { Board } from '../components/Board';
import { Badge, Button, Card } from '../components/UI';
import { PUZZLES } from '../data/puzzles';
import { addTrainingMinutes, savePuzzleProgress } from '../storage/db';
import type {
  CoachContextPayload,
  NavTab,
  Puzzle,
  PuzzleCategory,
  PuzzleProgress,
} from '../types/chess';

interface TrainPageProps {
  puzzleProgress: Record<string, PuzzleProgress>;
  onProgressUpdated: (p: PuzzleProgress) => void;
  onMinutesUpdated: (mins: number) => void;
  onNavigate: (tab: NavTab) => void;
  onAskCoach: (ctx: CoachContextPayload, prompt?: string) => void;
}

const CATEGORIES: { id: PuzzleCategory; label: string; desc: string }[] = [
  { id: 'tactics', label: 'Тактика', desc: 'Мат, вилки, связки, двойные удары' },
  { id: 'strategy', label: 'Стратегия', desc: 'Центр, открытые линии, развитие' },
  { id: 'endgame', label: 'Эндшпиль', desc: 'Оппозиция, квадрат, ладьи' },
];

export function TrainPage({
  puzzleProgress,
  onProgressUpdated,
  onMinutesUpdated,
  onNavigate,
  onAskCoach,
}: TrainPageProps) {
  const [category, setCategory] = useState<PuzzleCategory>('tactics');
  const filtered = useMemo(() => PUZZLES.filter((p) => p.category === category), [category]);
  const [index, setIndex] = useState(0);
  const puzzle: Puzzle = filtered[index % filtered.length] || PUZZLES[0];

  const [fen, setFen] = useState(puzzle.fen);
  const [status, setStatus] = useState<'playing' | 'correct' | 'wrong'>('playing');
  const [usedHint, setUsedHint] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);

  const loadPuzzle = (nextPuzzle: Puzzle) => {
    setFen(nextPuzzle.fen);
    setStatus('playing');
    setUsedHint(false);
    setShowHint(false);
    setLastMove(null);
  };

  const handleCategoryChange = (cat: PuzzleCategory) => {
    setCategory(cat);
    const list = PUZZLES.filter((p) => p.category === cat);
    setIndex(0);
    if (list[0]) loadPuzzle(list[0]);
  };

  const recordAttempt = async (solved: boolean) => {
    const prev = puzzleProgress[puzzle.id];
    const attempts = (prev?.attempts || 0) + 1;
    const ease = solved ? Math.min(3.0, (prev?.ease || 2.0) + (usedHint ? 0.1 : 0.25)) : Math.max(1.3, (prev?.ease || 2.0) - 0.3);
    const intervalDays = solved ? (usedHint ? 1 : Math.round(2 * ease)) : 0;
    const nextReviewAt = Date.now() + intervalDays * 86400_000;

    const updated: PuzzleProgress = {
      puzzleId: puzzle.id,
      attempts,
      solved: solved || Boolean(prev?.solved),
      solvedWithoutHint: (solved && !usedHint) || Boolean(prev?.solvedWithoutHint),
      lastAttemptAt: Date.now(),
      nextReviewAt,
      ease,
    };
    await savePuzzleProgress(updated);
    onProgressUpdated(updated);
    if (solved) {
      const prof = await addTrainingMinutes(1);
      onMinutesUpdated(prof.totalTrainingMinutes);
    }
  };

  const handleMove = ({ from, to, promotion }: { from: string; to: string; promotion?: string }) => {
    if (status === 'correct') return;
    const c = new Chess(puzzle.fen);
    const uci = `${from}${to}${promotion || ''}`;
    const expected = puzzle.solutionUci[0];

    try {
      const moved = c.move({ from, to, promotion });
      if (!moved) return;
      setLastMove([from, to]);

      const isDirectMate = c.isCheckmate();
      if (uci === expected || isDirectMate) {
        setFen(c.fen());
        setStatus('correct');
        void recordAttempt(true);
      } else {
        setFen(c.fen());
        setStatus('wrong');
        void recordAttempt(false);
        setTimeout(() => {
          setFen(puzzle.fen);
          setLastMove(null);
        }, 700);
      }
    } catch {
      // ignore
    }
  };

  const handleNext = () => {
    const nextIdx = (index + 1) % filtered.length;
    setIndex(nextIdx);
    loadPuzzle(filtered[nextIdx]);
  };

  const solvedInCat = filtered.filter((p) => puzzleProgress[p.id]?.solved).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Тренировки</h1>
          <p className="mt-0.5 text-sm text-[#929AA6]">
            Проверенные позиции для роста тактики, стратегии и эндшпиля.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => onNavigate('openings')}>
            <BookOpen className="h-4 w-4 text-[#39D98A]" />
            <span>Дебюты</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={() => onNavigate('diagnostic')}>
            <Crosshair className="h-4 w-4 text-[#F5C451]" />
            <span>Диагностика</span>
          </Button>
        </div>
      </div>

      {/* Category tabs */}
      <div className="grid grid-cols-3 gap-2">
        {CATEGORIES.map((c) => {
          const active = category === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => handleCategoryChange(c.id)}
              className={`rounded-xl border px-3 py-2.5 text-left transition ${
                active
                  ? 'border-[#39D98A] bg-[#39D98A]/14 text-[#F5F7FA]'
                  : 'border-[#262C36] bg-[#191D24] text-[#929AA6]'
              }`}
            >
              <div className="text-xs font-semibold">{c.label}</div>
              <div className="mt-0.5 hidden text-[10px] sm:block">{c.desc}</div>
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,500px)_1fr] lg:items-start">
        <div className="mx-auto w-full max-w-[500px] space-y-2.5">
          <div className="flex items-center justify-between px-1 text-xs">
            <div className="flex items-center gap-2">
              <Badge color="#39D98A">{puzzle.theme}</Badge>
              <span className="text-[#929AA6]">
                Ход {puzzle.playerColor === 'w' ? 'белых' : 'чёрных'}
              </span>
            </div>
            <span className="font-mono text-[#929AA6]">
              {index + 1}/{filtered.length} · ✓ {solvedInCat}
            </span>
          </div>

          <Board
            fen={fen}
            orientation={puzzle.playerColor}
            interactive={status !== 'correct'}
            allowedColor={puzzle.playerColor}
            lastMove={lastMove}
            arrows={
              showHint && status !== 'correct'
                ? [
                    {
                      from: puzzle.solutionUci[0].slice(0, 2),
                      to: puzzle.solutionUci[0].slice(2, 4),
                      color: 'yellow',
                    },
                  ]
                : []
            }
            onMove={handleMove}
          />
        </div>

        <div className="space-y-3">
          <Card className="p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">{puzzle.title}</h2>
              {puzzleProgress[puzzle.id]?.solved && (
                <Badge color="#39D98A">Решено</Badge>
              )}
            </div>
            <p className="mt-1 text-xs text-[#929AA6]">
              Найдите лучший ход за {puzzle.playerColor === 'w' ? 'белых' : 'чёрных'}. Ответ не показывается до вашей попытки.
            </p>

            {showHint && status !== 'correct' && (
              <div className="mt-3 rounded-xl border border-[#F5C451]/35 bg-[#F5C451]/10 px-3 py-2 text-xs text-[#F7DC91]">
                <strong>Подсказка:</strong> {puzzle.hint}
              </div>
            )}

            {status === 'wrong' && (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-[#FF5C6C]/35 bg-[#FF5C6C]/12 px-3 py-2 text-xs text-[#FF909B]">
                <XCircle className="h-4 w-4 shrink-0" />
                <span>Не самый сильный ход. Попробуйте ещё раз!</span>
              </div>
            )}

            {status === 'correct' && (
              <div className="mt-3 space-y-2 rounded-xl border border-[#39D98A]/40 bg-[#39D98A]/12 px-3 py-3 text-xs">
                <div className="flex items-center gap-2 font-semibold text-[#39D98A]">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Отлично! Задача решена.</span>
                </div>
                <p className="leading-relaxed text-[#E4E9EF]">{puzzle.explanation}</p>
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              {status !== 'correct' && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setUsedHint(true);
                    setShowHint(true);
                  }}
                >
                  <Lightbulb className="h-4 w-4 text-[#F5C451]" />
                  <span>Подсказка</span>
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={() => loadPuzzle(puzzle)}>
                <RotateCcw className="h-4 w-4" />
                <span>Сначала</span>
              </Button>
              <Button size="sm" onClick={handleNext} className="ml-auto">
                <span>Следующая</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </Card>

          <Button
            variant="secondary"
            className="w-full"
            onClick={() =>
              onAskCoach(
                {
                  fen: puzzle.fen,
                  playerColor: puzzle.playerColor,
                  taskType: 'explain_position',
                },
                `Объясни идею позиции «${puzzle.title}» (${puzzle.theme}), но сначала без прямого ответа, если я ещё не решил.`,
              )
            }
          >
            <BotMessageSquare className="h-4 w-4 text-[#39D98A]" />
            Разобрать тему с AI-тренером
          </Button>
        </div>
      </div>
    </div>
  );
}
