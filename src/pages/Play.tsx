import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  BotMessageSquare,
  Download,
  Flag,
  Lightbulb,
  RefreshCw,
  RotateCcw,
  Save,
  Shuffle,
  Sparkles,
  Undo2,
  BarChart3,
} from 'lucide-react';
import { Board } from '../components/Board';
import { EvalBar } from '../components/EvalBar';
import { Badge, Button, Card } from '../components/UI';
import { formatEval } from '../engine/evaluator';
import { stockfish } from '../engine/stockfish';
import { saveGame } from '../storage/db';
import {
  DIFFICULTIES,
  type CoachContextPayload,
  type Color,
  type DifficultyId,
  type GameMode,
  type GameRecord,
  type GameResult,
  type PositionEval,
} from '../types/chess';

interface PlayPageProps {
  recommendedDifficulty: DifficultyId;
  onGameSaved: (game: GameRecord) => void;
  onAnalyzeGame: (game: GameRecord) => void;
  onAskCoach: (ctx: CoachContextPayload, starterPrompt?: string) => void;
  diagnosticMode?: boolean;
  diagnosticIndex?: number;
  forcedColor?: Color;
  onDiagnosticGameFinished?: (game: GameRecord) => void;
}

function makeId() {
  return `game-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function PlayPage({
  recommendedDifficulty,
  onGameSaved,
  onAnalyzeGame,
  onAskCoach,
  diagnosticMode = false,
  diagnosticIndex,
  forcedColor,
  onDiagnosticGameFinished,
}: PlayPageProps) {
  const [phase, setPhase] = useState<'setup' | 'playing'>(diagnosticMode ? 'playing' : 'setup');
  const [colorChoice, setColorChoice] = useState<Color | 'random'>(forcedColor ?? 'w');
  const [playerColor, setPlayerColor] = useState<Color>(forcedColor ?? 'w');
  const [orientation, setOrientation] = useState<Color>(forcedColor ?? 'w');
  const [difficultyId, setDifficultyId] = useState<DifficultyId>(recommendedDifficulty);
  const [mode, setMode] = useState<GameMode>(diagnosticMode ? 'diagnostic' : 'training');

  const chessRef = useRef(new Chess());
  const [fen, setFen] = useState(chessRef.current.fen());
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);
  const [movesSan, setMovesSan] = useState<string[]>([]);
  const [gameId, setGameId] = useState(makeId);
  const [thinking, setThinking] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [liveEval, setLiveEval] = useState<PositionEval | null>(null);
  const [hintMove, setHintMove] = useState<{ uci: string; san: string } | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [result, setResult] = useState<GameResult>('ongoing');
  const [termination, setTermination] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [resigned, setResigned] = useState(false);
  const aiTurnToken = useRef(0);

  const difficulty = useMemo(
    () => DIFFICULTIES.find((d) => d.id === difficultyId) || DIFFICULTIES[1],
    [difficultyId],
  );

  const isTraining = mode === 'training';
  const currentTurn = chessRef.current.turn() as Color;
  const isGameOver = result !== 'ongoing';

  // Reset if diagnostic game changes
  useEffect(() => {
    if (diagnosticMode && forcedColor) {
      startNewGame(forcedColor, 'diagnostic', difficultyId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diagnosticMode, diagnosticIndex, forcedColor]);

  const syncFromChess = () => {
    const c = chessRef.current;
    setFen(c.fen());
    const hist = c.history({ verbose: true });
    setMovesSan(hist.map((m) => m.san));
    const last = hist[hist.length - 1];
    setLastMove(last ? [last.from, last.to] : null);
  };

  const buildRecord = (res: GameResult, term: string): GameRecord => {
    const c = chessRef.current;
    return {
      id: gameId,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      playerColor,
      difficulty: difficultyId,
      mode,
      pgn: c.pgn(),
      fen: c.fen(),
      result: res,
      termination: term,
      moveCount: Math.ceil(c.history().length / 2),
      diagnosticIndex,
    };
  };

  const finalizeGameIfOver = async () => {
    const c = chessRef.current;
    if (!c.isGameOver()) return false;

    let res: GameResult = 'draw';
    let term = 'draw';
    if (c.isCheckmate()) {
      const winner = c.turn() === 'w' ? 'b' : 'w';
      res = winner === playerColor ? 'win' : 'loss';
      term = 'Мат';
    } else if (c.isStalemate()) {
      term = 'Пат';
    } else if (c.isThreefoldRepetition()) {
      term = 'Троекратное повторение';
    } else if (c.isInsufficientMaterial()) {
      term = 'Недостаточно материала';
    } else {
      term = 'Ничья';
    }

    setResult(res);
    setTermination(term);
    const rec = buildRecord(res, term);
    await saveGame(rec);
    onGameSaved(rec);
    setSavedNotice(true);
    if (diagnosticMode && onDiagnosticGameFinished) {
      onDiagnosticGameFinished(rec);
    }
    return true;
  };

  const refreshTrainingEval = async (currentFen: string) => {
    if (!isTraining || chessRef.current.isGameOver()) return;
    try {
      const ev = await stockfish.analyzePosition(currentFen, {
        depth: 9,
        moveTimeMs: 300,
        multipv: 2,
      });
      if (chessRef.current.fen() === currentFen) {
        setLiveEval(ev);
      }
    } catch {
      // ignore
    }
  };

  const makeAiMove = async (targetColor: Color) => {
    const c = chessRef.current;
    if (c.isGameOver() || c.turn() !== targetColor) return;

    const token = ++aiTurnToken.current;
    setThinking(true);
    setEngineError(null);

    try {
      const ev = await stockfish.getBestMove(c.fen(), difficulty);
      if (token !== aiTurnToken.current) return;
      if (!ev.bestMoveUci) {
        await finalizeGameIfOver();
        return;
      }
      const from = ev.bestMoveUci.slice(0, 2);
      const to = ev.bestMoveUci.slice(2, 4);
      const promo = ev.bestMoveUci.length > 4 ? ev.bestMoveUci[4] : undefined;
      c.move({ from, to, promotion: promo });
      syncFromChess();
      setHintMove(null);
      const ended = await finalizeGameIfOver();
      if (!ended && isTraining) {
        void refreshTrainingEval(c.fen());
      }
    } catch (err) {
      setEngineError(err instanceof Error ? err.message : 'Ошибка Stockfish');
    } finally {
      if (token === aiTurnToken.current) setThinking(false);
    }
  };

  const startNewGame = (
    chosenColor?: Color,
    chosenMode: GameMode = mode,
    chosenDiff: DifficultyId = difficultyId,
  ) => {
    aiTurnToken.current++;
    stockfish.stop();
    const actualColor =
      chosenColor ?? (colorChoice === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : colorChoice);

    chessRef.current = new Chess();
    setPlayerColor(actualColor);
    setOrientation(actualColor);
    setMode(chosenMode);
    setDifficultyId(chosenDiff);
    setGameId(makeId());
    setResult('ongoing');
    setTermination('');
    setSavedNotice(false);
    setResigned(false);
    setHintMove(null);
    setLiveEval(null);
    setEngineError(null);
    setThinking(false);
    syncFromChess();
    setPhase('playing');

    if (actualColor === 'b') {
      setTimeout(() => void makeAiMove('w'), 220);
    }
  };

  const handlePlayerMove = async ({
    from,
    to,
    promotion,
  }: {
    from: string;
    to: string;
    promotion?: string;
  }) => {
    if (isGameOver || thinking) return;
    const c = chessRef.current;
    if (c.turn() !== playerColor) return;

    try {
      const moved = c.move({ from, to, promotion });
      if (!moved) return;
      setHintMove(null);
      setSavedNotice(false);
      syncFromChess();
      const ended = await finalizeGameIfOver();
      if (!ended) {
        await makeAiMove(playerColor === 'w' ? 'b' : 'w');
      }
    } catch {
      // illegal move ignored
    }
  };

  const handleUndo = () => {
    if (!isTraining || thinking || isGameOver) return;
    const c = chessRef.current;
    if (c.history().length === 0) return;
    aiTurnToken.current++;
    stockfish.stop();
    c.undo();
    if (c.turn() !== playerColor && c.history().length > 0) {
      c.undo();
    }
    setHintMove(null);
    syncFromChess();
    void refreshTrainingEval(c.fen());
  };

  const handleHint = async () => {
    if (!isTraining || thinking || isGameOver || hintLoading) return;
    setHintLoading(true);
    try {
      const ev = await stockfish.analyzePosition(chessRef.current.fen(), {
        depth: 10,
        moveTimeMs: 450,
        multipv: 2,
      });
      setLiveEval(ev);
      if (ev.bestMoveUci && ev.bestMoveSan) {
        setHintMove({ uci: ev.bestMoveUci, san: ev.bestMoveSan });
      }
    } catch (err) {
      setEngineError(err instanceof Error ? err.message : 'Не удалось получить подсказку');
    } finally {
      setHintLoading(false);
    }
  };

  const handleResign = async () => {
    if (isGameOver || resigned) return;
    aiTurnToken.current++;
    stockfish.stop();
    setThinking(false);
    setResigned(true);
    setResult('loss');
    setTermination('Сдача партии');
    const rec = buildRecord('loss', 'Сдача партии');
    await saveGame(rec);
    onGameSaved(rec);
    setSavedNotice(true);
    if (diagnosticMode && onDiagnosticGameFinished) {
      onDiagnosticGameFinished(rec);
    }
  };

  const handleSaveManual = async () => {
    const rec = buildRecord(result, termination || 'Сохранено вручную');
    await saveGame(rec);
    onGameSaved(rec);
    setSavedNotice(true);
  };

  const handleExportPgn = () => {
    const pgn = chessRef.current.pgn() || '[Result "*"]';
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chess-coach-${gameId}.pgn`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenCoach = async () => {
    let ev = liveEval;
    if (!ev && !chessRef.current.isGameOver()) {
      try {
        ev = await stockfish.analyzePosition(chessRef.current.fen(), {
          depth: 9,
          moveTimeMs: 350,
          multipv: 3,
        });
        setLiveEval(ev);
      } catch {
        // ignore
      }
    }
    const lastSan = movesSan[movesSan.length - 1];
    onAskCoach(
      {
        fen: chessRef.current.fen(),
        pgn: chessRef.current.pgn(),
        lastMoveSan: lastSan,
        playerColor,
        evalSummary: ev ? formatEval(ev.scoreCp, ev.mate) : undefined,
        bestLines: ev?.lines.map((l) => ({
          san: l.pvSan?.[0] || l.pv[0] || '',
          scoreText: formatEval(l.scoreCp, l.mate),
          pvSan: l.pvSan || [],
        })),
        taskType: 'explain_position',
      },
      'Объясни текущую позицию, главную угрозу соперника и лучший план.',
    );
  };

  const arrows = useMemo(() => {
    if (!isTraining || !hintMove) return [];
    return [{ from: hintMove.uci.slice(0, 2), to: hintMove.uci.slice(2, 4), color: 'green' }];
  }, [isTraining, hintMove]);

  // Format move pairs for compact display
  const movePairs = useMemo(() => {
    const pairs: { num: number; w: string; b?: string }[] = [];
    for (let i = 0; i < movesSan.length; i += 2) {
      pairs.push({ num: Math.floor(i / 2) + 1, w: movesSan[i], b: movesSan[i + 1] });
    }
    return pairs;
  }, [movesSan]);

  if (phase === 'setup') {
    return (
      <div className="mx-auto max-w-xl space-y-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Игра против Stockfish 19</h1>
          <p className="mt-1 text-sm text-[#929AA6]">
            Реальный шахматный движок WASM работает прямо в вашем браузере.
          </p>
        </div>

        <Card className="space-y-4 p-4 sm:p-5">
          <div>
            <label className="mb-2 block text-xs font-semibold tracking-wider text-[#929AA6] uppercase">
              Выберите цвет
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'w' as const, label: 'Белые', icon: '♔' },
                { id: 'random' as const, label: 'Случайно', icon: null },
                { id: 'b' as const, label: 'Чёрные', icon: '♚' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setColorChoice(opt.id)}
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl border py-3 text-xs font-medium transition active:scale-95 ${
                    colorChoice === opt.id
                      ? 'border-[#39D98A] bg-[#39D98A]/14 text-[#39D98A]'
                      : 'border-[#2C333F] bg-[#252B34]/70 text-[#F5F7FA]'
                  }`}
                >
                  {opt.icon ? (
                    <span className="text-2xl leading-none">{opt.icon}</span>
                  ) : (
                    <Shuffle className="h-5 w-5" />
                  )}
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold tracking-wider text-[#929AA6] uppercase">
              Режим партии
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('training')}
                className={`rounded-xl border p-3 text-left transition ${
                  mode === 'training'
                    ? 'border-[#39D98A] bg-[#39D98A]/12'
                    : 'border-[#2C333F] bg-[#252B34]/60'
                }`}
              >
                <div className="flex items-center gap-1.5 text-sm font-semibold">
                  <Sparkles className="h-4 w-4 text-[#39D98A]" />
                  Training
                </div>
                <p className="mt-1 text-[11px] text-[#929AA6]">
                  Подсказки, отмена хода, оценка и помощь AI-тренера.
                </p>
              </button>
              <button
                type="button"
                onClick={() => setMode('serious')}
                className={`rounded-xl border p-3 text-left transition ${
                  mode === 'serious'
                    ? 'border-[#39D98A] bg-[#39D98A]/12'
                    : 'border-[#2C333F] bg-[#252B34]/60'
                }`}
              >
                <div className="flex items-center gap-1.5 text-sm font-semibold">
                  <Flag className="h-4 w-4 text-[#F5C451]" />
                  Serious
                </div>
                <p className="mt-1 text-[11px] text-[#929AA6]">
                  Без подсказок и отмен. Полный анализ после партии.
                </p>
              </button>
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-semibold tracking-wider text-[#929AA6] uppercase">
              Сложность AI
            </label>
            <div className="space-y-2">
              {DIFFICULTIES.map((d) => {
                const active = difficultyId === d.id;
                const isRec = recommendedDifficulty === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => setDifficultyId(d.id)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                      active
                        ? 'border-[#39D98A] bg-[#39D98A]/12'
                        : 'border-[#2C333F] bg-[#252B34]/50 hover:border-[#3A4352]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <span>{d.label}</span>
                        <span className="text-xs font-normal text-[#929AA6]">({d.labelRu})</span>
                        {isRec && <Badge color="#39D98A">Рекомендуем</Badge>}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#929AA6]">{d.description}</p>
                    </div>
                    <span className="ml-2 shrink-0 font-mono text-[11px] text-[#929AA6]">
                      d{d.depth}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <Button size="lg" className="w-full" onClick={() => startNewGame()}>
            Начать партию
          </Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,520px)_1fr] lg:items-start">
      {/* Left column: Board & Eval */}
      <div className="mx-auto w-full max-w-[520px] space-y-2">
        {/* Opponent bar */}
        <div className="flex items-center justify-between px-1 text-xs">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#252B34] text-sm font-bold text-[#39D98A]">
              SF
            </div>
            <div>
              <div className="font-semibold text-[#F5F7FA]">
                Stockfish 19 · {difficulty.label}
              </div>
              <div className="text-[11px] text-[#929AA6]">
                {thinking ? 'Думает...' : playerColor === 'w' ? 'Играет чёрными' : 'Играет белыми'}
              </div>
            </div>
          </div>
          <Badge color={diagnosticMode ? '#F5C451' : isTraining ? '#39D98A' : '#7AB8FF'}>
            {diagnosticMode
              ? `Диагностика ${diagnosticIndex ?? ''}/3`
              : isTraining
                ? 'Training'
                : 'Serious'}
          </Badge>
        </div>

        {isTraining && (
          <EvalBar
            scoreCp={liveEval?.scoreCp ?? 0}
            mate={liveEval?.mate ?? null}
            orientation={orientation}
            depth={liveEval?.depth}
          />
        )}

        <Board
          fen={fen}
          orientation={orientation}
          interactive={!isGameOver && !thinking}
          allowedColor={playerColor}
          lastMove={lastMove}
          arrows={arrows}
          onMove={handlePlayerMove}
        />

        {/* Player bar */}
        <div className="flex items-center justify-between px-1 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-base">{playerColor === 'w' ? '♔' : '♚'}</span>
            <span className="font-semibold">
              Вы ({playerColor === 'w' ? 'белые' : 'чёрные'})
            </span>
            {!isGameOver && currentTurn === playerColor && !thinking && (
              <Badge color="#39D98A">Ваш ход</Badge>
            )}
          </div>
          <span className="font-mono text-[11px] text-[#929AA6]">
            Ходов: {Math.ceil(movesSan.length / 2)}
          </span>
        </div>

        {engineError && (
          <div className="rounded-xl border border-[#FF5C6C]/40 bg-[#FF5C6C]/12 px-3 py-2 text-xs text-[#FF909B]">
            {engineError}
          </div>
        )}

        {isTraining && hintMove && (
          <div className="flex items-center justify-between rounded-xl border border-[#39D98A]/35 bg-[#39D98A]/10 px-3 py-2 text-xs">
            <span>
              Лучший ход Stockfish: <strong className="font-mono text-[#39D98A]">{hintMove.san}</strong>
            </span>
            <button
              type="button"
              onClick={() => setHintMove(null)}
              className="text-[#929AA6] hover:text-[#F5F7FA]"
            >
              Скрыть
            </button>
          </div>
        )}

        {/* Mobile-friendly action bar */}
        <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
          {isTraining && (
            <>
              <Button variant="secondary" size="sm" onClick={handleHint} disabled={hintLoading || thinking || isGameOver}>
                <Lightbulb className="h-3.5 w-3.5" />
                <span className="hidden xs:inline sm:inline">Подсказка</span>
              </Button>
              <Button variant="secondary" size="sm" onClick={handleUndo} disabled={thinking || isGameOver || movesSan.length === 0}>
                <Undo2 className="h-3.5 w-3.5" />
                <span className="hidden xs:inline sm:inline">Назад</span>
              </Button>
            </>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden xs:inline sm:inline">Поворот</span>
          </Button>
          {!isGameOver ? (
            <Button variant="danger" size="sm" onClick={handleResign}>
              <Flag className="h-3.5 w-3.5" />
              <span className="hidden xs:inline sm:inline">Сдаться</span>
            </Button>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setPhase('setup')}>
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Новая</span>
            </Button>
          )}
        </div>
      </div>

      {/* Right column: Game Over / Moves / Coach */}
      <div className="space-y-3">
        {isGameOver && (
          <Card className="border-[#39D98A]/40 bg-[#1B2229] p-4">
            <div className="text-xs font-semibold tracking-wider text-[#39D98A] uppercase">
              Партия завершена
            </div>
            <h2 className="mt-1 text-xl font-bold">
              {result === 'win' ? 'Победа!' : result === 'loss' ? 'Поражение' : 'Ничья'}
            </h2>
            <p className="mt-0.5 text-xs text-[#929AA6]">{termination}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => onAnalyzeGame(buildRecord(result, termination))}
              >
                <BarChart3 className="h-4 w-4" />
                Анализировать в Stockfish
              </Button>
              {!diagnosticMode && (
                <Button variant="secondary" size="sm" onClick={() => startNewGame(playerColor)}>
                  Реванш
                </Button>
              )}
            </div>
          </Card>
        )}

        <Card className="p-3.5">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold tracking-wider text-[#929AA6] uppercase">
              История ходов
            </h3>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleSaveManual}
                className="inline-flex items-center gap-1 rounded-lg bg-[#252B34] px-2 py-1 text-[11px] text-[#F5F7FA] hover:bg-[#2E3642]"
              >
                <Save className="h-3 w-3" />
                {savedNotice ? 'Сохранено' : 'Сохранить'}
              </button>
              <button
                type="button"
                onClick={handleExportPgn}
                className="inline-flex items-center gap-1 rounded-lg bg-[#252B34] px-2 py-1 text-[11px] text-[#F5F7FA] hover:bg-[#2E3642]"
              >
                <Download className="h-3 w-3" />
                PGN
              </button>
            </div>
          </div>

          {movePairs.length === 0 ? (
            <p className="py-4 text-center text-xs text-[#929AA6]">
              Сделайте первый ход на доске
            </p>
          ) : (
            <div className="max-h-52 overflow-y-auto pr-1">
              <div className="grid grid-cols-1 gap-0.5 font-mono text-xs">
                {movePairs.map((pair) => (
                  <div
                    key={pair.num}
                    className="grid grid-cols-[28px_1fr_1fr] items-center rounded-md px-1.5 py-1 odd:bg-[#252B34]/35"
                  >
                    <span className="text-[#929AA6]">{pair.num}.</span>
                    <span className="text-[#F5F7FA]">{pair.w}</span>
                    <span className="text-[#D4DCE6]">{pair.b ?? ''}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        {isTraining && (
          <Button variant="secondary" className="w-full" onClick={handleOpenCoach}>
            <BotMessageSquare className="h-4 w-4 text-[#39D98A]" />
            Разобрать позицию с AI-тренером
          </Button>
        )}

        {!diagnosticMode && !isGameOver && (
          <Button variant="ghost" size="sm" className="w-full" onClick={() => setPhase('setup')}>
            Изменить настройки партии
          </Button>
        )}
      </div>
    </div>
  );
}
