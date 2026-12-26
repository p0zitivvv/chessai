import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import { callLLM } from './api/coach.ts';

function coachApiMiddleware(): Plugin {
  return {
    name: 'chess-coach-api',
    configureServer(server) {
      server.middlewares.use('/api/coach', (req, res) => {
        const env = loadEnv(server.config.mode, process.cwd(), '');
        for (const k of [
          'LLM_PROVIDER',
          'LLM_API_KEY',
          'LLM_MODEL',
          'OPENAI_API_KEY',
          'ANTHROPIC_API_KEY',
          'GEMINI_API_KEY',
          'OPENROUTER_API_KEY',
        ]) {
          if (env[k]) process.env[k] = env[k];
        }

        res.setHeader('Content-Type', 'application/json');

        if (req.method === 'GET') {
          const configured = Boolean(
            process.env.LLM_API_KEY ||
              process.env.OPENAI_API_KEY ||
              process.env.ANTHROPIC_API_KEY ||
              process.env.GEMINI_API_KEY ||
              process.env.OPENROUTER_API_KEY,
          );
          const provider = configured ? process.env.LLM_PROVIDER || 'auto' : null;
          res.statusCode = 200;
          res.end(JSON.stringify({ configured, provider }));
          return;
        }

        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end(JSON.stringify({ error: 'Method not allowed' }));
          return;
        }

        let raw = '';
        req.on('data', (chunk) => (raw += chunk));
        req.on('end', async () => {
          try {
            const body = JSON.parse(raw || '{}');
            if (!Array.isArray(body.messages)) {
              res.statusCode = 400;
              res.end(JSON.stringify({ error: 'Invalid messages payload' }));
              return;
            }
            const result = await callLLM({
              messages: body.messages.slice(-12),
              systemPrompt: String(body.systemPrompt || ''),
            });
            res.statusCode = 200;
            res.end(JSON.stringify(result));
          } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : 'Internal error';
            if (msg === 'NO_API_KEY') {
              res.statusCode = 503;
              res.end(
                JSON.stringify({
                  configured: false,
                  error: 'LLM API key is not configured on the server.',
                }),
              );
            } else {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: msg }));
            }
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), coachApiMiddleware()],
  server: {
    host: true,
    port: 5173,
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1200,
  },
});
