import { useState } from 'react';
import { CheckCircle2, Cpu, Crosshair, Play } from 'lucide-react';
import { RadarSkills } from '../components/RadarSkills';
import { Badge, Button, Card } from '../components/UI';
import { analyzeFullGame, computeSkillsFromGames } from '../engine/evaluator';
import { saveGame, saveProfile } from '../storage/db';
import {
  DIFFICULTIES,
  SKILL_LABELS,
  type Color,
  type GameRecord,
  type SkillScores,
  type UserProfile,
} from '../types/chess';
import { PlayPage } from './Play';

interface DiagnosticPageProps {
  profile: UserProfile;
  onProfileUpdated: (p: UserProfile) => void;
  onGameSaved: (g: GameRecord) => void;
  onAnalyzeGame: (g: GameRecord) => void;
}

const SLOTS: { index: number; label: string; color: Color | 'random' }[] = [
  { index: 1, label: 'Партия 1 — Белыми', color: 'w' },
  { index: 2, label: 'Партия 2 — Чёрными', color: 'b' },
  { index: 3, label: 'Партия 3 — Случайный цвет', color: 'random' },
];

export function DiagnosticPage({
  profile,
  onProfileUpdated,
  onGameSaved,
  onAnalyzeGame,
}: DiagnosticPageProps) {
  const [diagGames, setDiagGames] = useState<GameRecord[]>([]);
  const [activeSlot, setActiveSlot] = useState<number | null>(null);
  const [forcedColor, setForcedColor] = useState<Color>('w');
  const [evaluating, setEvaluating] = useState(false);
  const [progressText, setProgressText] = useState('');

  const startSlot = (slotIndex: number) => {
    const slot = SLOTS.find((s) => s.index === slotIndex)!;
    const color: Color =
      slot.color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : slot.color;
    setForcedColor(color);
    setActiveSlot(slotIndex);
  };

  const handleDiagnosticFinished = async (game: GameRecord) => {
    onGameSaved(game);
    const updatedList = [...diagGames.filter((g) => g.diagnosticIndex !== game.diagnosticIndex), game].sort(
      (a, b) => (a.diagnosticIndex || 0) - (b.diagnosticIndex || 0),
    );
    setDiagGames(updatedList);
    setActiveSlot(null);

    if (updatedList.length >= 3) {
      await runFinalAssessment(updatedList);
    }
  };

  const runFinalAssessment = async (gamesToAnalyze: GameRecord[]) => {
    setEvaluating(true);
    try {
      const analyzedGames: GameRecord[] = [];
      for (let i = 0; i < gamesToAnalyze.length; i++) {
        const g = gamesToAnalyze[i];
        setProgressText(`Анализ партии ${i + 1} из ${gamesToAnalyze.length} в Stockfish 19...`);
        const analysis = await analyzeFullGame(g.pgn, g.id, { depth: 9, moveTimeMs: 260 });
        const updated = { ...g, analysis, updatedAt: Date.now() };
        await saveGame(updated);
        onGameSaved(updated);
        analyzedGames.push(updated);
      }

      const computed = computeSkillsFromGames(analyzedGames);
      const nextProfile: UserProfile = {
        ...profile,
        diagnosticCompleted: true,
        diagnosticPreliminary: true,
        recommendedDifficulty: computed.recommendedDifficulty,
        skillScores: computed.scores,
        weakPatterns: computed.weakPatterns,
        strongPatterns: computed.strongPatterns,
        trainingPlan: computed.trainingPlan,
      };
      await saveProfile(nextProfile);
      onProfileUpdated(nextProfile);
    } finally {
      setEvaluating(false);
      setProgressText('');
    }
  };

  if (activeSlot !== null) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Badge color="#F5C451">Диагностика · без подсказок</Badge>
          <button
            type="button"
            onClick={() => setActiveSlot(null)}
            className="text-xs text-[#929AA6] hover:text-[#F5F7FA]"
          >
            Назад к списку
          </button>
        </div>
        <PlayPage
          recommendedDifficulty={profile.recommendedDifficulty}
          diagnosticMode
          diagnosticIndex={activeSlot}
          forcedColor={forcedColor}
          onGameSaved={onGameSaved}
          onAnalyzeGame={onAnalyzeGame}
          onAskCoach={() => {}}
          onDiagnosticGameFinished={handleDiagnosticFinished}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Первичная диагностика</h1>
        <p className="mt-1 text-sm text-[#929AA6]">
          Сыграйте 3 партии без подсказок: белыми, чёрными и случайным цветом. После этого Stockfish 19 проанализирует каждый ход и сформирует предварительный профиль из 10 навыков.
        </p>
      </div>

      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wider text-[#929AA6] uppercase">
            Прогресс диагностики
          </span>
          <span className="font-mono text-xs text-[#39D98A]">{diagGames.length} / 3</span>
        </div>

        <div className="space-y-2">
          {SLOTS.map((slot) => {
            const done = diagGames.find((g) => g.diagnosticIndex === slot.index);
            return (
              <div
                key={slot.index}
                className="flex items-center justify-between rounded-xl border border-[#2C333F] bg-[#252B34]/50 px-3.5 py-3"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                      done ? 'bg-[#39D98A]/18 text-[#39D98A]' : 'bg-[#191D24] text-[#929AA6]'
                    }`}
                  >
                    {done ? <CheckCircle2 className="h-4 w-4" /> : <Crosshair className="h-4 w-4" />}
                  </div>
                  <div>
                    <div className="text-sm font-medium text-[#F5F7FA]">{slot.label}</div>
                    <div className="text-[11px] text-[#929AA6]">
                      {done
                        ? `Завершена (${done.result === 'win' ? 'Победа' : done.result === 'loss' ? 'Поражение' : 'Ничья'}, ${done.moveCount} х.)`
                        : 'Без подсказок и отмен ходов'}
                    </div>
                  </div>
                </div>
                {!done && (
                  <Button size="sm" onClick={() => startSlot(slot.index)}>
                    <Play className="h-3.5 w-3.5" />
                    <span>Играть</span>
                  </Button>
                )}
              </div>
            );
          })}
        </div>

        {evaluating && (
          <div className="flex items-center gap-2.5 rounded-xl border border-[#39D98A]/35 bg-[#39D98A]/10 px-3.5 py-3 text-xs text-[#39D98A]">
            <Cpu className="h-4 w-4 animate-pulse shrink-0" />
            <span>{progressText || 'Выполняется расчёт...'}</span>
          </div>
        )}
      </Card>

      {profile.skillScores && (
        <Card className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <Badge color="#F5C451">Предварительный профиль</Badge>
              <h2 className="mt-1.5 text-lg font-bold">Ваши 10 шахматных навыков</h2>
            </div>
            <div className="text-right text-xs">
              <div className="text-[#929AA6]">Рекомендованная сложность</div>
              <div className="font-semibold text-[#39D98A]">
                {DIFFICULTIES.find((d) => d.id === profile.recommendedDifficulty)?.labelRu}
              </div>
            </div>
          </div>

          <RadarSkills scores={profile.skillScores} />

          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
            {(Object.keys(SKILL_LABELS) as (keyof SkillScores)[]).map((k) => (
              <div key={k} className="rounded-lg bg-[#252B34]/60 p-2 text-center">
                <div className="truncate text-[10px] text-[#929AA6]">{SKILL_LABELS[k]}</div>
                <div className="mt-0.5 font-mono text-sm font-bold text-[#F5F7FA]">
                  {profile.skillScores![k]}/10
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-3 text-xs sm:grid-cols-2">
            <div className="rounded-xl bg-[#252B34]/50 p-3">
              <h4 className="font-semibold text-[#39D98A]">Сильные стороны</h4>
              <ul className="mt-1.5 space-y-1 text-[#C8D0DA]">
                {profile.strongPatterns.map((p, i) => (
                  <li key={i}>• {p}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl bg-[#252B34]/50 p-3">
              <h4 className="font-semibold text-[#F5C451]">Зоны роста</h4>
              <ul className="mt-1.5 space-y-1 text-[#C8D0DA]">
                {profile.weakPatterns.map((p, i) => (
                  <li key={i}>• {p}</li>
                ))}
              </ul>
            </div>
          </div>

          <p className="text-[11px] text-[#929AA6]">
            Примечание: оценка по трём партиям носит предварительный характер и уточняется после каждой новой проанализированной партии.
          </p>
        </Card>
      )}
    </div>
  );
}
