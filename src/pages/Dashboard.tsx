import {
  ArrowRight,
  BarChart3,
  BookOpen,
  BotMessageSquare,
  Crosshair,
  Flame,
  Swords,
  Target,
} from 'lucide-react';
import { Badge, Button, Card, StatTile } from '../components/UI';
import {
  DIFFICULTIES,
  SKILL_LABELS,
  type GameRecord,
  type NavTab,
  type PuzzleProgress,
  type SkillScores,
  type UserProfile,
} from '../types/chess';

interface DashboardProps {
  profile: UserProfile;
  games: GameRecord[];
  puzzleProgress: Record<string, PuzzleProgress>;
  onNavigate: (tab: NavTab) => void;
  onAnalyzeGame: (game: GameRecord) => void;
  onOpenCoach: () => void;
}

export function Dashboard({
  profile,
  games,
  puzzleProgress,
  onNavigate,
  onAnalyzeGame,
  onOpenCoach,
}: DashboardProps) {
  const wins = games.filter((g) => g.result === 'win').length;
  const draws = games.filter((g) => g.result === 'draw').length;
  const losses = games.filter((g) => g.result === 'loss').length;
  const solvedCount = Object.values(puzzleProgress).filter((p) => p.solved).length;

  const diffObj =
    DIFFICULTIES.find((d) => d.id === profile.recommendedDifficulty) || DIFFICULTIES[1];

  const weakSkills = profile.skillScores
    ? (Object.keys(profile.skillScores) as (keyof SkillScores)[])
        .map((k) => ({ key: k, label: SKILL_LABELS[k], score: profile.skillScores![k] }))
        .sort((a, b) => a.score - b.score)
        .slice(0, 3)
    : [];

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Greeting & Streak */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Привет, {profile.name}
          </h1>
          <p className="mt-0.5 text-xs text-[#929AA6] sm:text-sm">
            Уровень подготовки: <span className="font-medium text-[#F5F7FA]">{diffObj.labelRu}</span>
            {profile.diagnosticPreliminary && !profile.diagnosticCompleted
              ? ' (диагностика не пройдена)'
              : ' (предварительная оценка)'}
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-full border border-[#F5C451]/30 bg-[#F5C451]/12 px-3 py-1.5 text-xs font-semibold text-[#F5C451]">
          <Flame className="h-3.5 w-3.5" />
          <span>Серия: {profile.streakDays} дн.</span>
        </div>
      </div>

      {/* Primary Hero Recommendation Card */}
      <Card className="relative overflow-hidden border-[#39D98A]/35 bg-gradient-to-br from-[#192320] via-[#191D24] to-[#15181E] p-4 sm:p-5">
        <div className="max-w-lg">
          <Badge color="#39D98A">
            {profile.diagnosticCompleted ? 'Рекомендация на сегодня' : 'Первый шаг'}
          </Badge>
          <h2 className="mt-2.5 text-lg font-bold tracking-tight sm:text-xl">
            {profile.diagnosticCompleted
              ? 'Закрепите слабые места и сыграйте партию'
              : 'Пройдите диагностику из 3 партий'}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#B6BFC9] sm:text-sm">
            {profile.diagnosticCompleted
              ? profile.trainingPlan[0] ||
                'Сыграйте партию против Stockfish и разберите критические моменты с AI-тренером.'
              : 'Белыми, чёрными и случайным цветом без подсказок. Stockfish 19 оценит 10 ваших навыков и подберёт оптимальную сложность.'}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              size="md"
              onClick={() => onNavigate(profile.diagnosticCompleted ? 'train' : 'diagnostic')}
            >
              <span>{profile.diagnosticCompleted ? 'Продолжить обучение' : 'Начать диагностику'}</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
            <Button variant="secondary" size="md" onClick={() => onNavigate('play')}>
              <Swords className="h-4 w-4 text-[#39D98A]" />
              <span>Играть</span>
            </Button>
          </div>
        </div>
      </Card>

      {/* Real Stats Grid */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <StatTile label="Партий сыграно" value={games.length} />
        <StatTile label="Победы / Ничьи / Пораж." value={`${wins}/${draws}/${losses}`} accent="#39D98A" />
        <StatTile label="Решено задач" value={solvedCount} />
        <StatTile label="Минут в тренинге" value={profile.totalTrainingMinutes} />
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          { id: 'train' as const, label: 'Тактика и эндшпиль', sub: 'Интерактивные задачи', icon: Target },
          { id: 'openings' as const, label: 'Дебюты', sub: '100 систем (50 + 50)', icon: BookOpen },
          { id: 'analysis' as const, label: 'Анализ PGN', sub: 'Stockfish 19 MultiPV', icon: BarChart3 },
          { id: 'coach' as const, label: 'AI Тренер', sub: 'Разбор идей и ошибок', icon: BotMessageSquare },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => (item.id === 'coach' ? onOpenCoach() : onNavigate(item.id))}
              className="flex flex-col items-start rounded-2xl border border-[#262C36] bg-[#191D24] p-3.5 text-left transition active:scale-[0.98] hover:border-[#39D98A]/40"
            >
              <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-xl bg-[#252B34] text-[#39D98A]">
                <Icon className="h-[18px] w-[18px]" />
              </div>
              <div className="text-xs font-semibold text-[#F5F7FA]">{item.label}</div>
              <div className="mt-0.5 text-[11px] text-[#929AA6]">{item.sub}</div>
            </button>
          );
        })}
      </div>

      {/* Weak skills & Recent games */}
      <div className="grid gap-3 lg:grid-cols-2">
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[#929AA6] uppercase">
              <Crosshair className="h-3.5 w-3.5 text-[#F5C451]" />
              Зоны роста
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('diagnostic')}
              className="text-[11px] font-medium text-[#39D98A]"
            >
              Обновить
            </button>
          </div>
          {weakSkills.length > 0 ? (
            <div className="space-y-2.5">
              {weakSkills.map((s) => (
                <div key={s.key}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-[#F5F7FA]">{s.label}</span>
                    <span className="font-mono text-[#F5C451]">{s.score}/10</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#252B34]">
                    <div
                      className="h-full rounded-full bg-[#F5C451]"
                      style={{ width: `${s.score * 10}%` }}
                    />
                  </div>
                </div>
              ))}
              {profile.weakPatterns.slice(0, 2).map((w, i) => (
                <div key={i} className="rounded-lg bg-[#252B34]/60 px-2.5 py-1.5 text-[11px] text-[#C8D0DA]">
                  • {w}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#929AA6]">
              Пока нет объективных данных. Сыграйте хотя бы 1–3 партии с анализом Stockfish, чтобы увидеть слабые стороны.
            </p>
          )}
        </Card>

        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold tracking-wider text-[#929AA6] uppercase">
              Последние партии
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="text-[11px] font-medium text-[#39D98A]"
            >
              Все
            </button>
          </div>
          {games.length === 0 ? (
            <div className="py-3 text-xs text-[#929AA6]">
              Вы ещё не сыграли ни одной партии. Нажмите «Играть», чтобы начать!
            </div>
          ) : (
            <div className="space-y-2">
              {games.slice(0, 4).map((g) => (
                <div
                  key={g.id}
                  className="flex items-center justify-between rounded-xl bg-[#252B34]/55 px-3 py-2 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2 font-medium text-[#F5F7FA]">
                      <span>
                        {g.result === 'win'
                          ? 'Победа'
                          : g.result === 'loss'
                            ? 'Поражение'
                            : 'Ничья'}
                      </span>
                      <span className="text-[#929AA6]">· {g.moveCount} х.</span>
                    </div>
                    <div className="text-[11px] text-[#929AA6]">
                      {g.playerColor === 'w' ? 'Белыми' : 'Чёрными'} · {g.difficulty}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onAnalyzeGame(g)}
                    className="rounded-lg bg-[#39D98A]/14 px-2.5 py-1 text-[11px] font-medium text-[#39D98A]"
                  >
                    Анализ
                  </button>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
