import { useState } from 'react';
import {
  Cloud,
  Download,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { RadarSkills } from '../components/RadarSkills';
import { Badge, Button, Card, StatTile } from '../components/UI';
import { OPENINGS } from '../data/openings';
import { PUZZLES } from '../data/puzzles';
import { computeSkillsFromGames } from '../engine/evaluator';
import {
  clearAllData,
  deleteGame,
  exportAllData,
  saveProfile,
} from '../storage/db';
import { isSupabaseConfigured } from '../storage/supabase';
import {
  DIFFICULTIES,
  type GameRecord,
  type OpeningProgress,
  type PuzzleProgress,
  type UserProfile,
} from '../types/chess';

interface ProfilePageProps {
  profile: UserProfile;
  games: GameRecord[];
  puzzleProgress: Record<string, PuzzleProgress>;
  openingProgress: Record<string, OpeningProgress>;
  coachConfigured: boolean;
  onProfileUpdated: (p: UserProfile) => void;
  onGameDeleted: (id: string) => void;
  onAnalyzeGame: (game: GameRecord) => void;
  onDataReset: () => void;
}

export function ProfilePage({
  profile,
  games,
  puzzleProgress,
  openingProgress,
  coachConfigured,
  onProfileUpdated,
  onGameDeleted,
  onAnalyzeGame,
  onDataReset,
}: ProfilePageProps) {
  const [nameInput, setNameInput] = useState(profile.name);
  const [savingName, setSavingName] = useState(false);

  const wins = games.filter((g) => g.result === 'win').length;
  const draws = games.filter((g) => g.result === 'draw').length;
  const losses = games.filter((g) => g.result === 'loss').length;
  const analyzedGames = games.filter((g) => g.analysis);
  const avgAccuracy = (() => {
    const accs = analyzedGames
      .map((g) => (g.playerColor === 'w' ? g.analysis?.whiteAccuracy : g.analysis?.blackAccuracy))
      .filter((x): x is number => typeof x === 'number');
    if (accs.length === 0) return null;
    return Math.round((accs.reduce((a, b) => a + b, 0) / accs.length) * 10) / 10;
  })();

  const solvedPuzzles = Object.values(puzzleProgress).filter((p) => p.solved).length;
  const studiedOpenings = Object.values(openingProgress).filter((o) => o.studied).length;

  const handleSaveName = async () => {
    const trimmed = nameInput.trim();
    if (!trimmed) return;
    setSavingName(true);
    const updated = { ...profile, name: trimmed };
    await saveProfile(updated);
    onProfileUpdated(updated);
    setSavingName(false);
  };

  const handleRecalculateSkills = async () => {
    if (analyzedGames.length === 0) return;
    const computed = computeSkillsFromGames(analyzedGames);
    const updated: UserProfile = {
      ...profile,
      diagnosticCompleted: true,
      diagnosticPreliminary: analyzedGames.length < 5,
      recommendedDifficulty: computed.recommendedDifficulty,
      skillScores: computed.scores,
      weakPatterns: computed.weakPatterns,
      strongPatterns: computed.strongPatterns,
      trainingPlan: computed.trainingPlan,
    };
    await saveProfile(updated);
    onProfileUpdated(updated);
  };

  const handleExport = async () => {
    const json = await exportAllData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chess-coach-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteGame = async (id: string) => {
    await deleteGame(id);
    onGameDeleted(id);
  };

  const handleResetAll = async () => {
    if (!window.confirm('Удалить все локальные партии, статистику и прогресс? Это действие необратимо.')) {
      return;
    }
    await clearAllData();
    onDataReset();
  };

  const recDiff = DIFFICULTIES.find((d) => d.id === profile.recommendedDifficulty)?.labelRu || 'Любитель';

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Шахматный профиль</h1>
        <p className="mt-0.5 text-sm text-[#929AA6]">
          Реальная статистика без выдуманного Elo — только расчёты на основе ваших партий и тренировок.
        </p>
      </div>

      {/* User card */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#39D98A]/16 text-lg font-bold text-[#39D98A]">
              {profile.name.slice(0, 1).toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <input
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  onBlur={handleSaveName}
                  className="w-40 rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-base font-bold text-[#F5F7FA] focus:border-[#39D98A] focus:bg-[#101216] focus:outline-none"
                />
                {savingName && <span className="text-[10px] text-[#39D98A]">...</span>}
              </div>
              <div className="text-xs text-[#929AA6]">
                Тренировочный уровень: <strong className="text-[#F5F7FA]">{recDiff}</strong>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Badge color={coachConfigured ? '#39D98A' : '#F5C451'}>
              <Sparkles className="h-3 w-3" />
              {coachConfigured ? 'AI Coach подключён' : 'AI Coach: нужен API-ключ'}
            </Badge>
            <Badge color={isSupabaseConfigured ? '#39D98A' : '#7AB8FF'}>
              <Cloud className="h-3 w-3" />
              {isSupabaseConfigured ? 'Supabase Cloud' : 'Гостевой режим (IndexedDB)'}
            </Badge>
          </div>
        </div>
      </Card>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <StatTile label="Всего партий" value={games.length} sub={`${wins}В / ${draws}Н / ${losses}П`} />
        <StatTile
          label="Средняя точность"
          value={avgAccuracy !== null ? `${avgAccuracy}%` : '—'}
          sub={analyzedGames.length ? `по ${analyzedGames.length} парт.` : 'нет анализа'}
          accent="#39D98A"
        />
        <StatTile label="Решено задач" value={`${solvedPuzzles}/${PUZZLES.length}`} />
        <StatTile label="Изучено дебютов" value={`${studiedOpenings}/${OPENINGS.length}`} />
      </div>

      {/* Skill Radar & Weekly report */}
      <div className="grid gap-3 lg:grid-cols-2">
        <Card className="p-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold tracking-wider text-[#929AA6] uppercase">
              Карта навыков
            </h3>
            {analyzedGames.length > 0 && (
              <button
                type="button"
                onClick={handleRecalculateSkills}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#39D98A]"
              >
                <RefreshCw className="h-3 w-3" />
                Обновить по анализам
              </button>
            )}
          </div>
          {profile.skillScores ? (
            <RadarSkills scores={profile.skillScores} />
          ) : (
            <p className="py-8 text-center text-xs text-[#929AA6]">
              Пройдите диагностику или проанализируйте сыгранную партию в Stockfish, чтобы построить график навыков.
            </p>
          )}
        </Card>

        <Card className="space-y-3 p-4 text-xs">
          <h3 className="text-xs font-semibold tracking-wider text-[#929AA6] uppercase">
            Персональные рекомендации и план
          </h3>
          <div>
            <div className="font-semibold text-[#39D98A]">Что изучать дальше</div>
            <ul className="mt-1 space-y-1 text-[#C8D0DA]">
              {profile.trainingPlan.map((item, i) => (
                <li key={i}>• {item}</li>
              ))}
            </ul>
          </div>
          {profile.weakPatterns.length > 0 && (
            <div>
              <div className="font-semibold text-[#F5C451]">Повторяющиеся ошибки</div>
              <ul className="mt-1 space-y-1 text-[#C8D0DA]">
                {profile.weakPatterns.map((item, i) => (
                  <li key={i}>• {item}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="rounded-xl bg-[#252B34]/50 p-3 text-[11px] text-[#929AA6]">
            <div className="flex items-center gap-1.5 font-semibold text-[#F5F7FA]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#39D98A]" />
              Безопасность ключей
            </div>
            <p className="mt-1">
              API-ключи LLM хранятся строго на сервере (`.env.local` или Vercel Environment Variables) и никогда не передаются в браузер.
            </p>
          </div>
        </Card>
      </div>

      {/* Game History */}
      <Card className="p-4">
        <h3 className="mb-3 text-xs font-semibold tracking-wider text-[#929AA6] uppercase">
          История партий ({games.length})
        </h3>
        {games.length === 0 ? (
          <p className="py-4 text-center text-xs text-[#929AA6]">Партий пока нет.</p>
        ) : (
          <div className="space-y-2">
            {games.map((g) => (
              <div
                key={g.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#252B34]/50 px-3 py-2.5 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2 font-semibold text-[#F5F7FA]">
                    <span>
                      {g.result === 'win'
                        ? 'Победа'
                        : g.result === 'loss'
                          ? 'Поражение'
                          : 'Ничья'}
                    </span>
                    <span className="font-normal text-[#929AA6]">
                      · {g.moveCount} х. · {g.playerColor === 'w' ? 'Белыми' : 'Чёрными'}
                    </span>
                    {g.analysis && <Badge color="#39D98A">✓ Анализ</Badge>}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#929AA6]">
                    {new Date(g.createdAt).toLocaleDateString('ru-RU')} · {g.difficulty} · {g.termination}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button variant="secondary" size="sm" onClick={() => onAnalyzeGame(g)}>
                    Анализ
                  </Button>
                  <button
                    type="button"
                    onClick={() => handleDeleteGame(g.id)}
                    className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#252B34] text-[#929AA6] hover:text-[#FF7B88]"
                    aria-label="Удалить партию"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Data Management */}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={handleExport}>
          <Download className="h-4 w-4" />
          Экспорт данных (JSON)
        </Button>
        <Button variant="danger" size="sm" onClick={handleResetAll}>
          <Trash2 className="h-4 w-4" />
          Сбросить локальные данные
        </Button>
      </div>
    </div>
  );
}
