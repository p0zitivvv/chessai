import { useEffect, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { checkCoachStatus } from './coach/adapter';
import { CoachChatView, CoachSheet } from './components/CoachSheet';
import { NavShell } from './components/NavShell';
import { Card } from './components/UI';
import { stockfish } from './engine/stockfish';
import { AnalysisPage } from './pages/Analysis';
import { Dashboard } from './pages/Dashboard';
import { DiagnosticPage } from './pages/Diagnostic';
import { OpeningsPage } from './pages/Openings';
import { PlayPage } from './pages/Play';
import { ProfilePage } from './pages/Profile';
import { TrainPage } from './pages/Train';
import {
  createDefaultProfile,
  listCoachMessages,
  listGames,
  listOpeningProgress,
  listPuzzleProgress,
  loadProfile,
} from './storage/db';
import type {
  CoachContextPayload,
  CoachMessage,
  GameRecord,
  NavTab,
  OpeningProgress,
  PuzzleProgress,
  UserProfile,
} from './types/chess';

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [engineStatus, setEngineStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [coachConfigured, setCoachConfigured] = useState(false);

  const [profile, setProfile] = useState<UserProfile>(createDefaultProfile);
  const [games, setGames] = useState<GameRecord[]>([]);
  const [puzzleProgress, setPuzzleProgress] = useState<Record<string, PuzzleProgress>>({});
  const [openingProgress, setOpeningProgress] = useState<Record<string, OpeningProgress>>({});
  const [coachMessages, setCoachMessages] = useState<CoachMessage[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [analysisTarget, setAnalysisTarget] = useState<GameRecord | null>(null);
  const [coachOpen, setCoachOpen] = useState(false);
  const [coachContext, setCoachContext] = useState<CoachContextPayload>({});
  const [autoSendPrompt, setAutoSendPrompt] = useState<string | null>(null);

  const reloadLocalData = async () => {
    const [p, g, pp, op, cm] = await Promise.all([
      loadProfile(),
      listGames(),
      listPuzzleProgress(),
      listOpeningProgress(),
      listCoachMessages(),
    ]);
    setProfile(p);
    setGames(g);
    setPuzzleProgress(pp);
    setOpeningProgress(op);
    setCoachMessages(cm);
    setLoaded(true);
  };

  useEffect(() => {
    void reloadLocalData();
    void checkCoachStatus().then((st) => setCoachConfigured(st.configured));

    stockfish
      .init()
      .then(() => setEngineStatus('ready'))
      .catch(() => setEngineStatus('error'));
  }, []);

  const handleGameSaved = (game: GameRecord) => {
    setGames((prev) => {
      const idx = prev.findIndex((x) => x.id === game.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = game;
        return next;
      }
      return [game, ...prev];
    });
  };

  const handleAnalyzeGame = (game: GameRecord) => {
    setAnalysisTarget(game);
    setActiveTab('analysis');
  };

  const handleAskCoach = (ctx: CoachContextPayload, prompt?: string) => {
    setCoachContext({
      ...ctx,
      userProfile: {
        name: profile.name,
        recommendedDifficulty: profile.recommendedDifficulty,
        weakPatterns: profile.weakPatterns,
        strongPatterns: profile.strongPatterns,
        skillScores: profile.skillScores,
      },
    });
    if (prompt) setAutoSendPrompt(prompt);
    setCoachOpen(true);
  };

  if (!loaded) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#101216] text-sm text-[#929AA6]">
        Загрузка CHESS COACH AI...
      </div>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <NavShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenCoach={() =>
          handleAskCoach({
            taskType: 'chat',
          })
        }
        engineStatus={engineStatus}
      >
        {activeTab === 'home' && (
          <Dashboard
            profile={profile}
            games={games}
            puzzleProgress={puzzleProgress}
            onNavigate={setActiveTab}
            onAnalyzeGame={handleAnalyzeGame}
            onOpenCoach={() => handleAskCoach({ taskType: 'chat' })}
          />
        )}

        {activeTab === 'play' && (
          <PlayPage
            recommendedDifficulty={profile.recommendedDifficulty}
            onGameSaved={handleGameSaved}
            onAnalyzeGame={handleAnalyzeGame}
            onAskCoach={handleAskCoach}
          />
        )}

        {activeTab === 'analysis' && (
          <AnalysisPage
            games={games}
            initialGame={analysisTarget}
            onGameUpdated={handleGameSaved}
            onAskCoach={handleAskCoach}
          />
        )}

        {activeTab === 'train' && (
          <TrainPage
            puzzleProgress={puzzleProgress}
            onProgressUpdated={(p) =>
              setPuzzleProgress((prev) => ({ ...prev, [p.puzzleId]: p }))
            }
            onMinutesUpdated={(mins) =>
              setProfile((prev) => ({ ...prev, totalTrainingMinutes: mins }))
            }
            onNavigate={setActiveTab}
            onAskCoach={handleAskCoach}
          />
        )}

        {activeTab === 'openings' && (
          <OpeningsPage
            openingProgress={openingProgress}
            onProgressUpdated={(p) =>
              setOpeningProgress((prev) => ({ ...prev, [p.openingId]: p }))
            }
            onMinutesUpdated={(mins) =>
              setProfile((prev) => ({ ...prev, totalTrainingMinutes: mins }))
            }
            onAskCoach={handleAskCoach}
          />
        )}

        {activeTab === 'diagnostic' && (
          <DiagnosticPage
            profile={profile}
            onProfileUpdated={setProfile}
            onGameSaved={handleGameSaved}
            onAnalyzeGame={handleAnalyzeGame}
          />
        )}

        {activeTab === 'coach' && (
          <div className="space-y-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">AI Chess Coach</h1>
              <p className="mt-0.5 text-sm text-[#929AA6]">
                Персональный диалог с тренером на основе ваших партий и расчётов Stockfish 19.
              </p>
            </div>
            <Card className="h-[calc(100dvh-220px)] min-h-[420px] p-4">
              <CoachChatView
                messages={coachMessages}
                context={{
                  ...coachContext,
                  userProfile: {
                    name: profile.name,
                    recommendedDifficulty: profile.recommendedDifficulty,
                    weakPatterns: profile.weakPatterns,
                    strongPatterns: profile.strongPatterns,
                    skillScores: profile.skillScores,
                  },
                }}
                coachConfigured={coachConfigured}
                onMessageAdded={(m) => setCoachMessages((prev) => [...prev, m])}
                onCleared={() => setCoachMessages([])}
              />
            </Card>
          </div>
        )}

        {activeTab === 'profile' && (
          <ProfilePage
            profile={profile}
            games={games}
            puzzleProgress={puzzleProgress}
            openingProgress={openingProgress}
            coachConfigured={coachConfigured}
            onProfileUpdated={setProfile}
            onGameDeleted={(id) => setGames((prev) => prev.filter((g) => g.id !== id))}
            onAnalyzeGame={handleAnalyzeGame}
            onDataReset={() => void reloadLocalData()}
          />
        )}
      </NavShell>

      <CoachSheet
        open={coachOpen}
        onClose={() => setCoachOpen(false)}
        messages={coachMessages}
        context={coachContext}
        coachConfigured={coachConfigured}
        onMessageAdded={(m) => setCoachMessages((prev) => [...prev, m])}
        onCleared={() => setCoachMessages([])}
        autoSendPrompt={autoSendPrompt}
        onAutoSendConsumed={() => setAutoSendPrompt(null)}
      />
    </MotionConfig>
  );
}
