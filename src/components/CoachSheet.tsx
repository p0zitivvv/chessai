import { useEffect, useRef, useState } from 'react';
import { BotMessageSquare, Send, Sparkles, Trash2 } from 'lucide-react';
import { askCoach } from '../coach/adapter';
import { Modal } from './Modal';
import { Badge } from './UI';
import { clearCoachMessages, saveCoachMessage } from '../storage/db';
import type { CoachContextPayload, CoachMessage } from '../types/chess';

interface CoachViewProps {
  messages: CoachMessage[];
  context: CoachContextPayload;
  coachConfigured: boolean;
  onMessageAdded: (msg: CoachMessage) => void;
  onCleared: () => void;
  autoSendPrompt?: string | null;
  onAutoSendConsumed?: () => void;
}

const QUICK_PROMPTS = [
  'Объясни текущую позицию простым языком',
  'Какая главная угроза соперника сейчас?',
  'Составь план тренировок на неделю',
  'Назови 3 правила, чтобы меньше зевать фигуры',
];

export function CoachChatView({
  messages,
  context,
  coachConfigured,
  onMessageAdded,
  onCleared,
  autoSendPrompt,
  onAutoSendConsumed,
}: CoachViewProps) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const autoSentRef = useRef<string | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading]);

  const sendText = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const userMsg: CoachMessage = {
      id: `m-${Date.now()}-u`,
      role: 'user',
      content: trimmed,
      createdAt: Date.now(),
      fen: context.fen,
    };
    await saveCoachMessage(userMsg);
    onMessageAdded(userMsg);
    setInput('');
    setLoading(true);

    try {
      const history = [...messages, userMsg];
      const res = await askCoach(history, context);
      const botMsg: CoachMessage = {
        id: `m-${Date.now()}-a`,
        role: 'assistant',
        content: res.content,
        createdAt: Date.now(),
        fen: context.fen,
        source: res.source,
        provider: res.provider,
      };
      await saveCoachMessage(botMsg);
      onMessageAdded(botMsg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (autoSendPrompt && autoSentRef.current !== autoSendPrompt) {
      autoSentRef.current = autoSendPrompt;
      onAutoSendConsumed?.();
      void sendText(autoSendPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSendPrompt]);

  const handleClear = async () => {
    await clearCoachMessages();
    onCleared();
  };

  return (
    <div className="flex h-full min-h-[380px] flex-col">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge color={coachConfigured ? '#39D98A' : '#F5C451'}>
            <Sparkles className="h-3 w-3" />
            {coachConfigured ? 'LLM API подключён' : 'Режим Stockfish (без LLM ключа)'}
          </Badge>
          {context.fen && (
            <Badge color="#7AB8FF">Позиция прикреплена</Badge>
          )}
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 text-[11px] text-[#929AA6] hover:text-[#FF7B88]"
          >
            <Trash2 className="h-3 w-3" />
            Очистить
          </button>
        )}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto pr-1 pb-3">
        {messages.length === 0 && (
          <div className="rounded-2xl border border-[#262C36] bg-[#14181E] p-4 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[#F5F7FA]">
              <BotMessageSquare className="h-4 w-4 text-[#39D98A]" />
              <span>Ваш персональный AI-тренер</span>
            </div>
            <p className="mt-1.5 leading-relaxed text-[#929AA6]">
              Я использую реальные расчёты Stockfish 19 WASM для проверки ходов и оценок, а затем объясняю идеи, угрозы и планы понятным языком.
            </p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  onClick={() => void sendText(qp)}
                  className="rounded-xl border border-[#2C333F] bg-[#252B34]/70 px-2.5 py-1.5 text-left text-[11px] text-[#E4E9EF] transition hover:border-[#39D98A]"
                >
                  {qp}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                m.role === 'user'
                  ? 'bg-[#39D98A] font-medium text-[#0B1210]'
                  : 'border border-[#262C36] bg-[#252B34] text-[#EDF1F5]'
              }`}
            >
              {m.content}
              {m.role === 'assistant' && (
                <div className="mt-1.5 text-[10px] text-[#929AA6]">
                  {m.source === 'llm'
                    ? `AI Coach · ${m.provider || 'LLM'}`
                    : 'Объективная сводка Stockfish 19'}
                </div>
              )}
            </div>
          </div>
        ))}

        {loading && (
          <div className="flex justify-start">
            <div className="rounded-2xl border border-[#262C36] bg-[#252B34] px-3.5 py-2.5 text-xs text-[#929AA6]">
              Тренер анализирует позицию...
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendText(input);
        }}
        className="mt-2 flex items-center gap-2 border-t border-[#262C36] pt-3"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Спросите о ходе, плане или ошибке..."
          className="flex-1 rounded-xl border border-[#2C333F] bg-[#101216] px-3.5 py-2.5 text-xs text-[#F5F7FA] placeholder:text-[#647080] focus:border-[#39D98A] focus:outline-none"
        />
        <button
          type="submit"
          disabled={!input.trim() || loading}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#39D98A] text-[#0B1210] transition disabled:opacity-40"
          aria-label="Отправить"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}

export function CoachSheet(
  props: CoachViewProps & { open: boolean; onClose: () => void },
) {
  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      title="AI Chess Coach"
      subtitle="Разбор на основе реальных данных Stockfish 19"
    >
      <div className="h-[62dvh]">
        <CoachChatView {...props} />
      </div>
    </Modal>
  );
}
