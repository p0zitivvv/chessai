import type { CoachContextPayload, CoachMessage } from '../types/chess';
import { buildCoachSystemPrompt } from './prompts';

export interface CoachStatus {
  configured: boolean;
  provider: string | null;
}

export async function checkCoachStatus(): Promise<CoachStatus> {
  try {
    const resp = await fetch('/api/coach', { method: 'GET' });
    if (!resp.ok) return { configured: false, provider: null };
    const data = (await resp.json()) as { configured?: boolean; provider?: string | null };
    return { configured: Boolean(data.configured), provider: data.provider ?? null };
  } catch {
    return { configured: false, provider: null };
  }
}

function buildEngineOnlyResponse(ctx: CoachContextPayload, reason?: string): string {
  const lines: string[] = [];

  if (reason) {
    lines.push(
      `Не удалось получить ответ от LLM-провайдера (ключ подключён, но сервер вернул ошибку). Ниже — объективные данные Stockfish 19 WASM:\n_${reason}_`,
    );
  } else {
    lines.push(
      'Я получил реальные данные от движка Stockfish 19 WASM, но **LLM API-ключ на сервере пока не подключён** (поэтому я показываю только объективные факты движка, без генерации текста нейросетью).',
    );
  }

  if (ctx.mistakeInfo) {
    lines.push(
      `\n**Разбор хода ${ctx.mistakeInfo.playedSan}**`,
      `• Классификация: ${ctx.mistakeInfo.classification} (потеря ~${Math.round(ctx.mistakeInfo.cpLoss)} с/п).`,
      `• Лучший ход по Stockfish: **${ctx.mistakeInfo.bestSan}**.`,
    );
  }

  if (ctx.evalSummary) {
    lines.push(`\n• Текущая оценка позиции: **${ctx.evalSummary}**`);
  }

  if (ctx.bestLines && ctx.bestLines.length > 0) {
    lines.push('\n**Основные линии Stockfish:**');
    for (const l of ctx.bestLines) {
      lines.push(`• \`${l.san}\` (${l.scoreText}) → ${l.pvSan.slice(0, 6).join(' ')}`);
    }
  }

  if (!reason) {
    lines.push(
      '\nЧтобы включить живые объяснения AI-тренера, добавьте `LLM_API_KEY` (OpenAI, Anthropic, Gemini или OpenRouter) в `.env.local` или в настройки переменных окружения Vercel и перезапустите сервер.',
    );
  }

  return lines.join('\n');
}

export async function askCoach(
  messages: CoachMessage[],
  context: CoachContextPayload,
): Promise<{ content: string; source: 'llm' | 'engine-fallback'; provider?: string }> {
  const systemPrompt = buildCoachSystemPrompt(context);
  const apiMessages = messages.map((m) => ({
    role: m.role,
    content: m.content,
  }));

  try {
    const resp = await fetch('/api/coach', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: apiMessages, systemPrompt }),
    });

    if (resp.status === 503) {
      return {
        content: buildEngineOnlyResponse(context),
        source: 'engine-fallback',
      };
    }

    if (!resp.ok) {
      const errData = (await resp.json().catch(() => ({}))) as { error?: string };
      return {
        content: buildEngineOnlyResponse(context, errData.error || `HTTP ${resp.status}`),
        source: 'engine-fallback',
      };
    }

    const data = (await resp.json()) as { text: string; provider?: string };
    return {
      content: data.text,
      source: 'llm',
      provider: data.provider,
    };
  } catch {
    return {
      content: buildEngineOnlyResponse(context),
      source: 'engine-fallback',
    };
  }
}
