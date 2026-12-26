import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  AlertTriangle,
  BotMessageSquare,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Cpu,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { Board } from '../components/Board';
import { EvalBar } from '../components/EvalBar';
import { EvalGraph } from '../components/EvalGraph';
import { Badge, Button, Card, EmptyState } from '../components/UI';
import {
  analyzeFullGame,
  CLASSIFICATION_META,
  formatEval,
} from '../engine/evaluator';
import { stockfish } from '../engine/stockfish';
import { saveGame } from '../storage/db';
import type {
  AnalyzedMove,
  CoachContextPayload,
  Color,
  GameAnalysisResult,
  GameRecord,
  PositionEval,
} from '../types/chess';

interface AnalysisPageProps {
  games: GameRecord[];
  initialGame: GameRecord | null;
  onGameUpdated: (game: GameRecord) => void;
  onAskCoach: (ctx: CoachContextPayload, prompt?: string) => void;
}

export function AnalysisPage({
  games,
  initialGame,
  onGameUpdated,
  onAskCoach,
}: AnalysisPageProps) {
  const [selectedGame, setSelectedGame] = useState<GameRecord | null>(initialGame);
  const [pgnInput, setPgnInput] = useState(initialGame?.pgn || '');
  const [pgnError, setPgnError] = useState<string | null>(null);
  const [orientation, setOrientation] = useState<Color>(initialGame?.playerColor || 'w');

  const [positions, setPositions] = useState<{ fen: string; san?: string; lastMove?: [string, string] }[]>([
    { fen: new Chess().fen() },
  ]);
  const [ply, setPly] = useState(0);

  const [analysis, setAnalysis] = useState<GameAnalysisResult | null>(initialGame?.analysis || null);
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number }>({ current: 0, total: 0 });
  const abortRef = useRef(false);

  const [liveEval, setLiveEval] = useState<PositionEval | null>(null);
  const [liveLoading, setLiveLoading] = useState(false);

  const loadPgn = (pgnText: string, gameRef: GameRecord | null = null) => {
    setPgnError(null);
    const trimmed = pgnText.trim();
    if (!trimmed) {
      setPositions([{ fen: new Chess().fen() }]);
      setPly(0);
      setAnalysis(null);
      return;
    }

    try {
      const c = new Chess();
      c.loadPgn(trimmed);
      const hist = c.history({ verbose: true });
      const replay = new Chess();
      const posList: { fen: string; san?: string; lastMove?: [string, string] }[] = [
        { fen: replay.fen() },
      ];
      for (const m of hist) {
        replay.move(m.san);
        posList.push({ fen: replay.fen(), san: m.san, lastMove: [m.from, m.to] });
      }
      setPositions(posList);
      setPly(posList.length - 1);
      setSelectedGame(gameRef);
      setAnalysis(gameRef?.analysis || null);
      setOrientation(gameRef?.playerColor || 'w');
      setLiveEval(null);
    } catch {
      setPgnError('Не удалось прочитать PGN. Проверьте корректность записи ходов.');
    }
  };

  useEffect(() => {
    if (initialGame) {
      setPgnInput(initialGame.pgn);
      loadPgn(initialGame.pgn, initialGame);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialGame?.id]);

  const currentPos = positions[ply] || positions[0];
  const currentMoveAnalysis: AnalyzedMove | undefined =
    analysis && ply > 0 ? analysis.moves[ply - 1] : undefined;

  const displayedEval: PositionEval | null = useMemo(() => {
    if (liveEval && liveEval.fen === currentPos.fen) return liveEval;
    if (currentMoveAnalysis) return currentMoveAnalysis.evalAfter;
    if (analysis && ply === 0 && analysis.moves[0]) return analysis.moves[0].evalBefore;
    return null;
  }, [liveEval, currentPos.fen, currentMoveAnalysis, analysis, ply]);

  const arrows = useMemo(() => {
    const bestUci = displayedEval?.bestMoveUci;
    if (!bestUci || bestUci.length < 4) return [];
    const arr = [{ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), color: 'green' }];
    if (currentMoveAnalysis && (currentMoveAnalysis.classification === 'blunder' || currentMoveAnalysis.classification === 'mistake')) {
      const bm = currentMoveAnalysis.bestMoveUci;
      if (bm && bm.length >= 4) {
        arr.push({ from: bm.slice(0, 2), to: bm.slice(2, 4), color: 'blue' });
      }
    }
    return arr;
  }, [displayedEval, currentMoveAnalysis]);

  const handleAnalyzePosition = async () => {
    if (liveLoading) return;
    setLiveLoading(true);
    try {
      const ev = await stockfish.analyzePosition(currentPos.fen, {
        depth: 12,
        moveTimeMs: 750,
        multipv: 3,
      });
      setLiveEval(ev);
    } finally {
      setLiveLoading(false);
    }
  };

  const handleAnalyzeFullGame = async () => {
    const pgn = selectedGame?.pgn || pgnInput;
    if (!pgn.trim() || analyzing) return;
    abortRef.current = false;
    setAnalyzing(true);
    setProgress({ current: 0, total: positions.length });

    try {
      const res = await analyzeFullGame(pgn, selectedGame?.id || `pgn-${Date.now()}`, {
        depth: 10,
        moveTimeMs: 320,
        shouldAbort: () => abortRef.current,
        onProgress: (current, total) => setProgress({ current, total }),
      });
      setAnalysis(res);
      if (selectedGame) {
        const updated: GameRecord = { ...selectedGame, analysis: res, updatedAt: Date.now() };
        await saveGame(updated);
        onGameUpdated(updated);
      }
    } catch (err) {
      if (err instanceof Error && err.message !== 'Analysis cancelled') {
        setPgnError(err.message);
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAskCoachOnMove = (m?: AnalyzedMove) => {
    const target = m || currentMoveAnalysis;
    if (target) {
      onAskCoach(
        {
          fen: target.fenBefore,
          pgn: selectedGame?.pgn || pgnInput,
          lastMoveSan: target.san,
          playerColor: target.color,
          evalSummary: `до хода ${formatEval(target.evalBefore.scoreCp, target.evalBefore.mate)} → после ${formatEval(target.evalAfter.scoreCp, target.evalAfter.mate)}`,
          bestLines: target.evalBefore.lines.map((l) => ({
            san: l.pvSan?.[0] || l.pv[0] || '',
            scoreText: formatEval(l.scoreCp, l.mate),
            pvSan: l.pvSan || [],
          })),
          mistakeInfo: {
            playedSan: target.san,
            bestSan: target.bestMoveSan || target.bestMoveUci || '?',
            cpLoss: target.cpLoss,
            classification: target.classification,
          },
          taskType: 'explain_mistake',
        },
        `Разбери мой ход ${target.moveNumber}${target.color === 'w' ? '.' : '...'} ${target.san} (${CLASSIFICATION_META[target.classification].labelRu}). Почему он слабый и что было лучше?`,
      );
      return;
    }

    onAskCoach(
      {
        fen: currentPos.fen,
        pgn: selectedGame?.pgn || pgnInput,
        evalSummary: displayedEval ? formatEval(displayedEval.scoreCp, displayedEval.mate) : undefined,
        bestLines: displayedEval?.lines.map((l) => ({
          san: l.pvSan?.[0] || l.pv[0] || '',
          scoreText: formatEval(l.scoreCp, l.mate),
          pvSan: l.pvSan || [],
        })),
        taskType: 'explain_position',
      },
      'Объясни эту позицию на основе оценки Stockfish.',
    );
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      setPgnInput(text);
      loadPgn(text, null);
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Анализ партий</h1>
        <p className="mt-1 text-sm text-[#929AA6]">
          Объективный разбор Stockfish 19 WASM: MultiPV 1–3, график оценки и классификация ошибок.
        </p>
      </div>

      {/* Saved games quick selector + PGN loader */}
      <Card className="space-y-3 p-3.5 sm:p-4">
        {games.length > 0 && (
          <div>
            <div className="mb-1.5 text-[11px] font-semibold tracking-wider text-[#929AA6] uppercase">
              Сохранённые партии
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {games.slice(0, 10).map((g) => {
                const active = selectedGame?.id === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      setPgnInput(g.pgn);
                      loadPgn(g.pgn, g);
                    }}
                    className={`shrink-0 rounded-xl border px-3 py-1.5 text-left text-xs transition ${
                      active
                        ? 'border-[#39D98A] bg-[#39D98A]/14 text-[#F5F7FA]'
                        : 'border-[#2C333F] bg-[#252B34]/60 text-[#929AA6]'
                    }`}
                  >
                    <div className="font-medium text-[#F5F7FA]">
                      {g.result === 'win' ? 'Победа' : g.result === 'loss' ? 'Поражение' : 'Ничья'} · {g.moveCount} х.
                    </div>
                    <div className="text-[10px]">
                      {g.difficulty} {g.analysis ? '· ✓ Анализ' : ''}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2 sm:flex-row">
          <textarea
            value={pgnInput}
            onChange={(e) => setPgnInput(e.target.value)}
            placeholder="Вставьте PGN партии сюда..."
            rows={2}
            className="flex-1 resize-none rounded-xl border border-[#2C333F] bg-[#101216] px-3 py-2 font-mono text-xs text-[#F5F7FA] placeholder:text-[#647080] focus:border-[#39D98A] focus:outline-none"
          />
          <div className="flex gap-2 sm:flex-col">
            <Button size="sm" variant="secondary" onClick={() => loadPgn(pgnInput, null)} className="flex-1">
              Загрузить PGN
            </Button>
            <label className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#2E3642] bg-[#252B34] px-3 py-1.5 text-xs font-medium text-[#F5F7FA] hover:bg-[#2F3743]">
              <Upload className="h-3.5 w-3.5" />
              <span>Файл .pgn</span>
              <input type="file" accept=".pgn,text/plain" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>
        </div>
        {pgnError && <p className="text-xs text-[#FF7B88]">{pgnError}</p>}
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,500px)_1fr] lg:items-start">
        {/* Left: Board + Nav + EvalBar */}
        <div className="mx-auto w-full max-w-[500px] space-y-2.5">
          <EvalBar
            scoreCp={displayedEval?.scoreCp ?? 0}
            mate={displayedEval?.mate ?? null}
            orientation={orientation}
            depth={displayedEval?.depth}
          />

          <Board
            fen={currentPos.fen}
            orientation={orientation}
            interactive={false}
            lastMove={currentPos.lastMove || null}
            arrows={arrows}
          />

          {/* Move navigation controls */}
          <div className="grid grid-cols-5 gap-1.5">
            <Button variant="secondary" size="sm" onClick={() => setPly(0)} disabled={ply === 0}>
              <ChevronsLeft className="h-4 w-4" />
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setPly((p) => Math.max(0, p - 1))} disabled={ply === 0}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}>
              <RotateCcw className="h-4 w-4" />
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setPly((p) => Math.min(positions.length - 1, p + 1))} disabled={ply >= positions.length - 1}>
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setPly(positions.length - 1)} disabled={ply >= positions.length - 1}>
              <ChevronsRight className="h-4 w-4" />
            </Button>
          </div>

          <div className="flex gap-2">
            <Button
              size="sm"
              className="flex-1"
              onClick={handleAnalyzeFullGame}
              disabled={analyzing || positions.length <= 1}
            >
              <Cpu className="h-4 w-4" />
              {analyzing
                ? `Анализ ${progress.current}/${progress.total}...`
                : 'Полный анализ партии'}
            </Button>
            {analyzing ? (
              <Button variant="danger" size="sm" onClick={() => (abortRef.current = true)}>
                Стоп
              </Button>
            ) : (
              <Button variant="secondary" size="sm" onClick={handleAnalyzePosition} disabled={liveLoading}>
                {liveLoading ? 'Расчёт...' : 'Оценить позицию'}
              </Button>
            )}
          </div>

          {analyzing && progress.total > 0 && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#252B34]">
              <div
                className="h-full bg-[#39D98A] transition-all duration-200"
                style={{ width: `${Math.round((progress.current / progress.total) * 100)}%` }}
              />
            </div>
          )}
        </div>

        {/* Right: Lines, Graph, Classification, Critical Moments */}
        <div className="space-y-3">
          {/* Current move classification banner */}
          {currentMoveAnalysis && (
            <Card className="p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold">
                    {currentMoveAnalysis.moveNumber}
                    {currentMoveAnalysis.color === 'w' ? '.' : '...'} {currentMoveAnalysis.san}
                  </span>
                  <Badge color={CLASSIFICATION_META[currentMoveAnalysis.classification].color}>
                    {CLASSIFICATION_META[currentMoveAnalysis.classification].labelRu}
                  </Badge>
                </div>
                <span className="font-mono text-xs text-[#929AA6]">
                  -{Math.round(currentMoveAnalysis.cpLoss)} с/п
                </span>
              </div>
              {currentMoveAnalysis.bestMoveSan &&
                currentMoveAnalysis.bestMoveSan !== currentMoveAnalysis.san && (
                  <p className="mt-1.5 text-xs text-[#929AA6]">
                    Лучший ход Stockfish:{' '}
                    <strong className="font-mono text-[#39D98A]">
                      {currentMoveAnalysis.bestMoveSan}
                    </strong>
                  </p>
                )}
              <Button
                variant="secondary"
                size="sm"
                className="mt-3 w-full"
                onClick={() => handleAskCoachOnMove(currentMoveAnalysis)}
              >
                <BotMessageSquare className="h-4 w-4 text-[#39D98A]" />
                Объяснить этот ход с AI-тренером
              </Button>
            </Card>
          )}

          {/* Top 3 Stockfish Lines */}
          <Card className="p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold tracking-wider text-[#929AA6] uppercase">
                Линии Stockfish (MultiPV)
              </h3>
              {displayedEval && (
                <span className="font-mono text-[11px] text-[#929AA6]">
                  Глубина {displayedEval.depth}
                </span>
              )}
            </div>
            {displayedEval && displayedEval.lines.length > 0 ? (
              <div className="space-y-1.5">
                {displayedEval.lines.map((l) => (
                  <div
                    key={l.multipv}
                    className="flex items-start gap-2 rounded-lg bg-[#252B34]/60 px-2.5 py-1.5 text-xs"
                  >
                    <span className="w-12 shrink-0 font-mono font-semibold text-[#39D98A]">
                      {formatEval(l.scoreCp, l.mate)}
                    </span>
                    <span className="font-mono text-[#D7DEE8]">
                      {(l.pvSan || l.pv).slice(0, 7).join(' ')}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-2 text-xs text-[#929AA6]">
                Нажмите «Оценить позицию» или «Полный анализ партии», чтобы получить реальные варианты движка.
              </p>
            )}
          </Card>

          {/* Accuracy & Eval Graph */}
          {analysis ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Card className="p-3">
                  <div className="text-[11px] text-[#929AA6]">Точность белых</div>
                  <div className="mt-0.5 font-mono text-xl font-bold text-[#F5F7FA]">
                    {analysis.whiteAccuracy != null ? `${analysis.whiteAccuracy}%` : '—'}
                  </div>
                </Card>
                <Card className="p-3">
                  <div className="text-[11px] text-[#929AA6]">Точность чёрных</div>
                  <div className="mt-0.5 font-mono text-xl font-bold text-[#F5F7FA]">
                    {analysis.blackAccuracy != null ? `${analysis.blackAccuracy}%` : '—'}
                  </div>
                </Card>
              </div>

              <EvalGraph moves={analysis.moves} selectedPly={ply} onSelectPly={setPly} />

              {/* Critical Moments */}
              <Card className="p-3.5">
                <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[#929AA6] uppercase">
                  <AlertTriangle className="h-3.5 w-3.5 text-[#FF914D]" />
                  Критические моменты
                </h3>
                {analysis.criticalMoments.length === 0 ? (
                  <p className="text-xs text-[#929AA6]">Грубых ошибок и зевков не обнаружено!</p>
                ) : (
                  <div className="space-y-1.5">
                    {analysis.criticalMoments.map((m) => (
                      <div
                        key={m.ply}
                        className="flex items-center justify-between gap-2 rounded-xl bg-[#252B34]/60 px-3 py-2 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => setPly(m.ply)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-[#F5F7FA]">
                              {m.moveNumber}
                              {m.color === 'w' ? '.' : '...'} {m.san}
                            </span>
                            <Badge color={CLASSIFICATION_META[m.classification].color}>
                              {CLASSIFICATION_META[m.classification].labelRu}
                            </Badge>
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#929AA6]">
                            Лучше: <span className="font-mono text-[#39D98A]">{m.bestMoveSan || '?'}</span> · потеря {Math.round(m.cpLoss)} с/п
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPly(m.ply);
                            handleAskCoachOnMove(m);
                          }}
                          className="shrink-0 rounded-lg bg-[#39D98A]/14 px-2.5 py-1.5 text-[11px] font-medium text-[#39D98A]"
                        >
                          Разбор
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </>
          ) : (
            positions.length <= 1 && (
              <EmptyState
                icon={<Cpu className="h-5 w-5" />}
                title="Выберите партию или вставьте PGN"
                description="Stockfish оценит каждый ход, построит график перевеса и найдёт все критические ошибки."
              />
            )
          )}
        </div>
      </div>
    </div>
  );
}
