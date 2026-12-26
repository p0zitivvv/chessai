// Vercel Serverless Function — Unified AI Chess Coach Adapter
// Keeps all LLM API keys strictly on the server (never exposed to frontend).

interface CoachRequestBody {
  messages: { role: 'user' | 'assistant'; content: string }[];
  systemPrompt: string;
}

type Provider = 'openai' | 'anthropic' | 'gemini' | 'openrouter';

function detectProvider(): { provider: Provider; apiKey: string; model: string } | null {
  const explicit = (process.env.LLM_PROVIDER || '').toLowerCase() as Provider;
  const genericKey = process.env.LLM_API_KEY || '';

  if (explicit === 'anthropic' || (!explicit && process.env.ANTHROPIC_API_KEY)) {
    const apiKey = genericKey || process.env.ANTHROPIC_API_KEY || '';
    if (!apiKey) return null;
    return {
      provider: 'anthropic',
      apiKey,
      model: process.env.LLM_MODEL || 'claude-3-5-sonnet-latest',
    };
  }

  if (explicit === 'gemini' || (!explicit && process.env.GEMINI_API_KEY)) {
    const apiKey = genericKey || process.env.GEMINI_API_KEY || '';
    if (!apiKey) return null;
    return {
      provider: 'gemini',
      apiKey,
      model: process.env.LLM_MODEL || 'gemini-2.0-flash',
    };
  }

  if (explicit === 'openrouter' || (!explicit && process.env.OPENROUTER_API_KEY)) {
    const apiKey = genericKey || process.env.OPENROUTER_API_KEY || '';
    if (!apiKey) return null;
    return {
      provider: 'openrouter',
      apiKey,
      model: process.env.LLM_MODEL || 'openai/gpt-4o-mini',
    };
  }

  const openaiKey = genericKey || process.env.OPENAI_API_KEY || '';
  if (!openaiKey) return null;
  return {
    provider: 'openai',
    apiKey: openaiKey,
    model: process.env.LLM_MODEL || 'gpt-4o-mini',
  };
}

export async function callLLM(body: CoachRequestBody): Promise<{ text: string; provider: string; model: string }> {
  const cfg = detectProvider();
  if (!cfg) {
    throw new Error('NO_API_KEY');
  }

  if (cfg.provider === 'openai' || cfg.provider === 'openrouter') {
    const url =
      cfg.provider === 'openrouter'
        ? 'https://openrouter.ai/api/v1/chat/completions'
        : 'https://api.openai.com/v1/chat/completions';

    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.4,
        max_tokens: 750,
        messages: [{ role: 'system', content: body.systemPrompt }, ...body.messages],
      }),
    });

    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`LLM HTTP ${resp.status}: ${errText.slice(0, 200)}`);
    }
    const data = (await resp.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    return {
      text: data.choices?.[0]?.message?.content?.trim() || 'Не удалось получить ответ от модели.',
      provider: cfg.provider,
      model: cfg.model,
    };
  }

  if (cfg.provider === 'anthropic') {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: cfg.model,
        max_tokens: 750,
        system: body.systemPrompt,
        messages: body.messages,
      }),
    });
    if (!resp.ok) {
      const errText = await resp.text();
      throw new Error(`Anthropic HTTP ${resp.status}: ${errText.slice(0, 200)}`);
    }
    const data = (await resp.json()) as { content?: { type: string; text?: string }[] };
    const text = data.content?.map((c) => c.text || '').join('').trim() || 'Пустой ответ.';
    return { text, provider: cfg.provider, model: cfg.model };
  }

  // Gemini
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${cfg.model}:generateContent?key=${cfg.apiKey}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: body.systemPrompt }] },
      contents: body.messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      generationConfig: { temperature: 0.4, maxOutputTokens: 750 },
    }),
  });
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Gemini HTTP ${resp.status}: ${errText.slice(0, 200)}`);
  }
  const data = (await resp.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim() || 'Пустой ответ.';
  return { text, provider: cfg.provider, model: cfg.model };
}

export default async function handler(req: any, res: any) {
  if (req.method === 'GET') {
    const cfg = detectProvider();
    return res.status(200).json({
      configured: Boolean(cfg),
      provider: cfg?.provider ?? null,
      model: cfg?.model ?? null,
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    if (!body?.messages || !Array.isArray(body.messages)) {
      return res.status(400).json({ error: 'Invalid messages payload' });
    }
    const result = await callLLM({
      messages: body.messages.slice(-12),
      systemPrompt: String(body.systemPrompt || ''),
    });
    return res.status(200).json(result);
  } catch (err: any) {
    if (err?.message === 'NO_API_KEY') {
      return res.status(503).json({
        configured: false,
        error: 'LLM API key is not configured on the server. Set LLM_API_KEY in .env.local or Vercel environment variables.',
      });
    }
    return res.status(500).json({
      error: err?.message || 'Internal AI Coach error',
    });
  }
}
