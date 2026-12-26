import type { ReactNode } from 'react';
import {
  BarChart3,
  BookOpen,
  BotMessageSquare,
  Crosshair,
  Home,
  Swords,
  Target,
  User,
} from 'lucide-react';
import type { NavTab } from '../types/chess';

interface NavShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenCoach: () => void;
  engineStatus: 'loading' | 'ready' | 'error';
  children: ReactNode;
}

const MOBILE_TABS: { id: NavTab; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Главная', icon: Home },
  { id: 'play', label: 'Игра', icon: Swords },
  { id: 'train', label: 'Тренинг', icon: Target },
  { id: 'analysis', label: 'Анализ', icon: BarChart3 },
  { id: 'profile', label: 'Профиль', icon: User },
];

const DESKTOP_TABS: { id: NavTab; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Главная', icon: Home },
  { id: 'play', label: 'Игра против AI', icon: Swords },
  { id: 'analysis', label: 'Анализ партий', icon: BarChart3 },
  { id: 'train', label: 'Тренировки', icon: Target },
  { id: 'openings', label: 'Дебюты', icon: BookOpen },
  { id: 'diagnostic', label: 'Диагностика', icon: Crosshair },
  { id: 'coach', label: 'AI Тренер', icon: BotMessageSquare },
  { id: 'profile', label: 'Профиль', icon: User },
];

export function NavShell({
  activeTab,
  onSelectTab,
  onOpenCoach,
  engineStatus,
  children,
}: NavShellProps) {
  return (
    <div className="flex min-h-[100dvh] w-full bg-[#101216] text-[#F5F7FA]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-[#222730] lg:bg-[#13161C]">
        <div className="flex items-center gap-3 border-b border-[#222730] px-5 py-5">
          <img src="/icon.svg" alt="CHESS COACH AI" className="h-9 w-9 rounded-xl" />
          <div className="min-w-0">
            <div className="truncate text-sm font-bold tracking-tight">CHESS COACH AI</div>
            <div className="flex items-center gap-1.5 text-[11px] text-[#929AA6]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  engineStatus === 'ready'
                    ? 'bg-[#39D98A]'
                    : engineStatus === 'error'
                      ? 'bg-[#FF5C6C]'
                      : 'animate-pulse bg-[#F5C451]'
                }`}
              />
              <span>
                {engineStatus === 'ready'
                  ? 'Stockfish 19 WASM'
                  : engineStatus === 'error'
                    ? 'Ошибка движка'
                    : 'Загрузка движка...'}
              </span>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {DESKTOP_TABS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex w-full cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-[#39D98A]/14 text-[#39D98A]'
                    : 'text-[#929AA6] hover:bg-[#1F252E] hover:text-[#F5F7FA]'
                }`}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#222730] p-3">
          <button
            type="button"
            onClick={onOpenCoach}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#39D98A] px-4 py-2.5 text-sm font-semibold text-[#0B1210] transition hover:bg-[#4AE398]"
          >
            <BotMessageSquare className="h-4 w-4" />
            <span>Спросить AI-тренера</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Mobile Top Header */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[#222730] bg-[#101216]/90 px-4 py-2.5 backdrop-blur-md pt-safe lg:hidden">
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="flex items-center gap-2.5"
          >
            <img src="/icon.svg" alt="CHESS COACH AI" className="h-7 w-7 rounded-lg" />
            <div className="text-left leading-tight">
              <div className="text-xs font-bold tracking-tight">CHESS COACH AI</div>
              <div className="flex items-center gap-1 text-[10px] text-[#929AA6]">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    engineStatus === 'ready'
                      ? 'bg-[#39D98A]'
                      : engineStatus === 'error'
                        ? 'bg-[#FF5C6C]'
                        : 'animate-pulse bg-[#F5C451]'
                  }`}
                />
                {engineStatus === 'ready'
                  ? 'Stockfish 19'
                  : engineStatus === 'error'
                    ? 'Ошибка движка'
                    : 'Загрузка...'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenCoach}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#39D98A]/30 bg-[#39D98A]/14 px-3 py-1.5 text-xs font-semibold text-[#39D98A] transition active:scale-95"
          >
            <BotMessageSquare className="h-3.5 w-3.5" />
            <span>Тренер</span>
          </button>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 px-3.5 pt-3 pb-24 sm:px-6 sm:pt-6 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-[#222730] bg-[#13161C]/95 backdrop-blur-md pb-safe lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-5 px-1 pt-1.5">
          {MOBILE_TABS.map((item) => {
            const Icon = item.icon;
            const active =
              activeTab === item.id ||
              (item.id === 'train' && (activeTab === 'openings' || activeTab === 'diagnostic'));
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-medium transition active:scale-95 ${
                  active ? 'text-[#39D98A]' : 'text-[#929AA6]'
                }`}
              >
                <div
                  className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
                    active ? 'bg-[#39D98A]/16' : 'bg-transparent'
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" />
                </div>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
