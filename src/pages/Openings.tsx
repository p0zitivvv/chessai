import { useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import {
  BotMessageSquare,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  Search,
  XCircle,
} from 'lucide-react';
import { Board } from '../components/Board';
import { Badge, Button, Card } from '../components/UI';
import { OPENINGS } from '../data/openings';
import { addTrainingMinutes, saveOpeningProgress } from '../storage/db';
import type {
  CoachContextPayload,
  Color,
  OpeningLine,
  OpeningNode,
  OpeningProgress,
} from '../types/chess';

interface OpeningsPageProps {
  openingProgress: Record<string, OpeningProgress>;
  onProgressUpdated: (p: OpeningProgress) => void;
  onMinutesUpdated: (mins: number) => void;
  onAskCoach: (ctx: CoachContextPayload, prompt?: string) => void;
}

function TreeList({ nodes, depth = 0 }: { nodes: OpeningNode[]; depth?: number }) {
  return (
    <div className={depth > 0 ? 'ml-3 border-l border-[#2C333F] pl-2.5' : ''}>
      {nodes.map((node, i) => (
        <div key={`${node.san}-${i}`} className="py-1 text-xs">
          <div>
            <span className="font-mono font-semibold text-[#39D98A]">{node.san}</span>
            <span className="ml-2 text-[#B8C2CE]">{node.note}</span>
          </div>
          {node.children && node.children.length > 0 && (
            <TreeList nodes={node.children} depth={depth + 1} />
          )}
        </div>
      ))}
    </div>
  );
}

export function OpeningsPage({
  openingProgress,
  onProgressUpdated,
  onMinutesUpdated,
  onAskCoach,
}: OpeningsPageProps) {
  const [colorFilter, setColorFilter] = useState<Color>('w');
  const [search, setSearch] = useState('');
  const whiteCount = useMemo(() => OPENINGS.filter((o) => o.color === 'w').length, []);
  const blackCount = useMemo(() => OPENINGS.filter((o) => o.color === 'b').length, []);
  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return OPENINGS.filter((o) => {
      if (o.color !== colorFilter) return false;
      if (!q) return true;
      return (
        o.name.toLowerCase().includes(q) ||
        o.englishName.toLowerCase().includes(q) ||
        o.eco.toLowerCase().includes(q)
      );
    });
  }, [colorFilter, search]);
  const [selected, setSelected] = useState<OpeningLine>(OPENINGS[0]);
  const [step, setStep] = useState(0);
  const [tab, setTab] = useState<'ideas' | 'tree' | 'quiz'>('ideas');

  const [quizIndex, setQuizIndex] = useState(0);
  const [quizStatus, setQuizStatus] = useState<'idle' | 'correct' | 'wrong'>('idle');
  const [quizScore, setQuizScore] = useState(0);

  const selectOpening = (op: OpeningLine) => {
    setSelected(op);
    setStep(0);
    setTab('ideas');
    setQuizIndex(0);
    setQuizStatus('idle');
    setQuizScore(0);
  };

  const replayState = useMemo(() => {
    const c = new Chess();
    let lastMove: [string, string] | null = null;
    for (let i = 0; i < Math.min(step, selected.moves.length); i++) {
      const m = c.move(selected.moves[i]);
      if (m) lastMove = [m.from, m.to];
    }
    return { fen: c.fen(), lastMove };
  }, [selected, step]);

  const currentQuiz = selected.quiz[quizIndex] || selected.quiz[0];

  const handleMarkStudied = async () => {
    const prev = openingProgress[selected.id];
    const updated: OpeningProgress = {
      openingId: selected.id,
      studied: true,
      quizBestScore: prev?.quizBestScore || 0,
      quizTotal: selected.quiz.length,
      lastStudiedAt: Date.now(),
    };
    await saveOpeningProgress(updated);
    onProgressUpdated(updated);
    const prof = await addTrainingMinutes(2);
    onMinutesUpdated(prof.totalTrainingMinutes);
  };

  const handleQuizMove = async ({ from, to, promotion }: { from: string; to: string; promotion?: string }) => {
    if (!currentQuiz || quizStatus === 'correct') return;
    const c = new Chess(currentQuiz.fen);
    try {
      const m = c.move({ from, to, promotion });
      if (!m) return;
      if (m.san === currentQuiz.expectedSan) {
        setQuizStatus('correct');
        const nextScore = quizScore + 1;
        setQuizScore(nextScore);
        const prev = openingProgress[selected.id];
        const updated: OpeningProgress = {
          openingId: selected.id,
          studied: true,
          quizBestScore: Math.max(prev?.quizBestScore || 0, nextScore),
          quizTotal: selected.quiz.length,
          lastStudiedAt: Date.now(),
        };
        await saveOpeningProgress(updated);
        onProgressUpdated(updated);
      } else {
        setQuizStatus('wrong');
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Библиотека дебютов</h1>
        <p className="mt-0.5 text-sm text-[#929AA6]">
          Понимание идей, планов и структур — не просто заучивание ходов.
        </p>
      </div>

      {/* Color switch & search */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex gap-2">
          {[
            { id: 'w' as const, label: `Белыми (${whiteCount})` },
            { id: 'b' as const, label: `Чёрными (${blackCount})` },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setColorFilter(opt.id);
                setSearch('');
                const first = OPENINGS.find((o) => o.color === opt.id);
                if (first) selectOpening(first);
              }}
              className={`rounded-xl border px-4 py-2 text-xs font-semibold transition ${
                colorFilter === opt.id
                  ? 'border-[#39D98A] bg-[#39D98A]/14 text-[#39D98A]'
                  : 'border-[#262C36] bg-[#191D24] text-[#929AA6]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#929AA6]" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск по названию или ECO (напр. Найдорф, B90)..."
            className="w-full rounded-xl border border-[#262C36] bg-[#191D24] py-2 pr-3 pl-9 text-xs text-[#F5F7FA] placeholder:text-[#647080] focus:border-[#39D98A] focus:outline-none"
          />
        </div>
      </div>

      {/* Opening selector strip (scrollable for 50 items) */}
      <div className="max-h-52 overflow-y-auto rounded-2xl border border-[#262C36] bg-[#14181E] p-2">
        {list.length === 0 ? (
          <div className="py-6 text-center text-xs text-[#929AA6]">
            По запросу «{search}» дебюты не найдены.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4">
            {list.map((op) => {
              const active = selected.id === op.id;
              const studied = openingProgress[op.id]?.studied;
              return (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => selectOpening(op)}
                  className={`rounded-xl border p-2 text-left transition ${
                    active
                      ? 'border-[#39D98A] bg-[#39D98A]/14'
                      : 'border-[#262C36] bg-[#191D24] hover:border-[#37404E]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[10px] text-[#929AA6]">{op.eco}</span>
                    {studied && <CheckCircle2 className="h-3.5 w-3.5 text-[#39D98A]" />}
                  </div>
                  <div className="mt-0.5 truncate text-xs font-semibold text-[#F5F7FA]">{op.name}</div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,480px)_1fr] lg:items-start">
        <div className="mx-auto w-full max-w-[480px] space-y-2.5">
          <Board
            fen={tab === 'quiz' && currentQuiz ? currentQuiz.fen : replayState.fen}
            orientation={selected.color}
            interactive={tab === 'quiz' && quizStatus !== 'correct'}
            allowedColor={selected.color}
            lastMove={tab === 'quiz' ? null : replayState.lastMove}
            onMove={handleQuizMove}
          />

          {tab !== 'quiz' && (
            <>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setStep((s) => Math.max(0, s - 1))}
                  disabled={step === 0}
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <div className="flex flex-1 gap-1 overflow-x-auto px-1 py-1 font-mono text-xs">
                  {selected.moves.map((san, idx) => (
                    <button
                      key={`${san}-${idx}`}
                      type="button"
                      onClick={() => setStep(idx + 1)}
                      className={`shrink-0 rounded px-2 py-1 transition ${
                        step === idx + 1
                          ? 'bg-[#39D98A] font-semibold text-[#0B1210]'
                          : 'bg-[#252B34] text-[#D7DEE8]'
                      }`}
                    >
                      {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}.` : ''}
                      {san}
                    </button>
                  ))}
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setStep((s) => Math.min(selected.moves.length, s + 1))}
                  disabled={step >= selected.moves.length}
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </>
          )}
        </div>

        <div className="space-y-3">
          <Card className="p-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <Badge color="#39D98A">{selected.eco}</Badge>
                <h2 className="mt-1.5 text-lg font-bold">{selected.name}</h2>
                <p className="text-xs text-[#929AA6]">{selected.englishName}</p>
              </div>
              <Button variant="secondary" size="sm" onClick={handleMarkStudied}>
                <CheckCircle2 className="h-4 w-4 text-[#39D98A]" />
                <span>{openingProgress[selected.id]?.studied ? 'Изучено' : 'Отметить'}</span>
              </Button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#C6CFD9]">{selected.summary}</p>

            {/* Sub-tabs */}
            <div className="mt-3 grid grid-cols-3 gap-1.5 rounded-xl bg-[#101216] p-1">
              {[
                { id: 'ideas' as const, label: 'Идеи и планы' },
                { id: 'tree' as const, label: 'Дерево ходов' },
                { id: 'quiz' as const, label: 'Тест знаний' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    setQuizStatus('idle');
                  }}
                  className={`rounded-lg py-1.5 text-xs font-medium transition ${
                    tab === t.id ? 'bg-[#252B34] text-[#F5F7FA]' : 'text-[#929AA6]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {tab === 'ideas' && (
              <div className="mt-4 space-y-3 text-xs">
                <div>
                  <h4 className="font-semibold text-[#39D98A]">Главные идеи</h4>
                  <ul className="mt-1 space-y-1 text-[#C8D0DA]">
                    {selected.ideas.map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="font-semibold text-[#F5F7FA]">Типичные планы</h4>
                  <ul className="mt-1 space-y-1 text-[#C8D0DA]">
                    {selected.plans.map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="font-semibold text-[#F5F7FA]">Пешечная структура</h4>
                  <p className="mt-1 text-[#B8C2CE]">{selected.pawnStructure}</p>
                </div>
                <div>
                  <h4 className="font-semibold text-[#F5C451]">Тактические мотивы</h4>
                  <ul className="mt-1 space-y-1 text-[#C8D0DA]">
                    {selected.tactics.map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="font-semibold text-[#FF7B88]">Типичные ошибки</h4>
                  <ul className="mt-1 space-y-1 text-[#C8D0DA]">
                    {selected.commonMistakes.map((item, i) => (
                      <li key={i}>• {item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {tab === 'tree' && (
              <div className="mt-4">
                <TreeList nodes={selected.tree} />
              </div>
            )}

            {tab === 'quiz' && currentQuiz && (
              <div className="mt-4 space-y-3 text-xs">
                <div className="flex items-center gap-2 text-[#F5F7FA]">
                  <HelpCircle className="h-4 w-4 text-[#39D98A]" />
                  <span className="font-semibold">
                    Вопрос {quizIndex + 1} из {selected.quiz.length}
                  </span>
                </div>
                <p className="text-[#C8D0DA]">{currentQuiz.prompt}</p>
                <p className="text-[11px] text-[#929AA6]">Сделайте правильный ход прямо на доске!</p>

                {quizStatus === 'wrong' && (
                  <div className="flex items-center gap-2 rounded-xl border border-[#FF5C6C]/35 bg-[#FF5C6C]/12 px-3 py-2 text-[#FF909B]">
                    <XCircle className="h-4 w-4 shrink-0" />
                    <span>Попробуйте другой ход — подумайте о главной идее дебюта.</span>
                  </div>
                )}

                {quizStatus === 'correct' && (
                  <div className="space-y-1.5 rounded-xl border border-[#39D98A]/35 bg-[#39D98A]/12 px-3 py-2.5">
                    <div className="flex items-center gap-2 font-semibold text-[#39D98A]">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Верно: {currentQuiz.expectedSan}!</span>
                    </div>
                    <p className="text-[#E4E9EF]">{currentQuiz.explanation}</p>
                    {quizIndex + 1 < selected.quiz.length && (
                      <Button
                        size="sm"
                        className="mt-2"
                        onClick={() => {
                          setQuizIndex((i) => i + 1);
                          setQuizStatus('idle');
                        }}
                      >
                        Следующий вопрос
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )}
          </Card>

          <Button
            variant="secondary"
            className="w-full"
            onClick={() =>
              onAskCoach(
                {
                  fen: replayState.fen,
                  playerColor: selected.color,
                  taskType: 'opening_lesson',
                },
                `Расскажи, как правильно разыгрывать «${selected.name}» (${selected.englishName}) на моём уровне и на какие планы соперника обращать внимание.`,
              )
            }
          >
            <BotMessageSquare className="h-4 w-4 text-[#39D98A]" />
            Спросить AI-тренера о дебюте
          </Button>
        </div>
      </div>
    </div>
  );
}
