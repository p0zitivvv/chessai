import { Chess } from 'chess.js';
import type { Color, DifficultyConfig, EngineLine, PositionEval } from '../types/chess';

const STOCKFISH_SCRIPT = '/stockfish/stockfish-19-lite-single.js';

interface ActiveSearch {
  fen: string;
  turn: Color;
  multipv: number;
  lines: Map<number, EngineLine>;
  maxDepth: number;
  resolve: (ev: PositionEval) => void;
  onProgress?: (ev: PositionEval) => void;
}

function uciLineToSan(fen: string, uciMoves: string[]): string[] {
  const chess = new Chess(fen);
  const san: string[] = [];
  for (const uci of uciMoves) {
    if (!uci || uci.length < 4) break;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    try {
      const m = chess.move({ from, to, promotion });
      if (!m) break;
      san.push(m.san);
    } catch {
      break;
    }
  }
  return san;
}

function getTurnFromFen(fen: string): Color {
  const parts = fen.split(' ');
  return parts[1] === 'b' ? 'b' : 'w';
}

function parseInfoLine(line: string, turn: Color): EngineLine | null {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  if (line.includes('bound')) return null;

  const depthMatch = line.match(/\bdepth\s+(\d+)/);
  const multipvMatch = line.match(/\bmultipv\s+(\d+)/);
  const scoreCpMatch = line.match(/\bscore\s+cp\s+(-?\d+)/);
  const scoreMateMatch = line.match(/\bscore\s+mate\s+(-?\d+)/);
  const nodesMatch = line.match(/\bnodes\s+(\d+)/);
  const pvMatch = line.match(/\bpv\s+(.+)$/);

  if (!pvMatch) return null;

  const sign = turn === 'w' ? 1 : -1;
  const depth = depthMatch ? parseInt(depthMatch[1], 10) : 0;
  const multipv = multipvMatch ? parseInt(multipvMatch[1], 10) : 1;
  const scoreCp = scoreCpMatch ? parseInt(scoreCpMatch[1], 10) * sign : null;
  const mate = scoreMateMatch ? parseInt(scoreMateMatch[1], 10) * sign : null;
  const nodes = nodesMatch ? parseInt(nodesMatch[1], 10) : undefined;
  const pv = pvMatch[1].trim().split(/\s+/).filter(Boolean);

  return { multipv, depth, scoreCp, mate, pv, nodes };
}

class StockfishEngine {
  private worker: Worker | null = null;
  private ready = false;
  private initPromise: Promise<void> | null = null;
  private activeSearch: ActiveSearch | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private readyResolvers: Array<() => void> = [];
  private currentMultiPv = 1;
  private currentSkill = 20;
  private currentLimitStrength = false;
  private currentUciElo = 1500;
  private engineError: string | null = null;
  private lastBestMoveWaiter: ((bestMove: string | null) => void) | null = null;

  getError(): string | null {
    return this.engineError;
  }

  isReady(): boolean {
    return this.ready;
  }

  async init(): Promise<void> {
    if (this.ready && this.worker) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise<void>((resolve, reject) => {
      try {
        const worker = new Worker(STOCKFISH_SCRIPT);
        this.worker = worker;

        let uciOk = false;
        const timeout = setTimeout(() => {
          if (!this.ready) {
            this.engineError = 'Stockfish WASM timeout';
            reject(new Error('Stockfish initialization timed out'));
          }
        }, 25000);

        worker.onmessage = (event: MessageEvent) => {
          const text = typeof event.data === 'string' ? event.data : String(event.data ?? '');
          const lines = text.split(/\r?\n/);

          for (const raw of lines) {
            const line = raw.trim();
            if (!line) continue;

            if (line === 'uciok') {
              uciOk = true;
              worker.postMessage('setoption name Hash value 32');
              worker.postMessage('isready');
              continue;
            }

            if (line === 'readyok') {
              if (!this.ready && uciOk) {
                this.ready = true;
                this.engineError = null;
                clearTimeout(timeout);
                resolve();
              }
              const waiters = this.readyResolvers.splice(0);
              for (const w of waiters) w();
              continue;
            }

            if (line.startsWith('info ')) {
              if (this.activeSearch) {
                const parsed = parseInfoLine(line, this.activeSearch.turn);
                if (parsed) {
                  parsed.pvSan = uciLineToSan(this.activeSearch.fen, parsed.pv.slice(0, 10));
                  const prev = this.activeSearch.lines.get(parsed.multipv);
                  if (!prev || parsed.depth >= prev.depth) {
                    this.activeSearch.lines.set(parsed.multipv, parsed);
                  }
                  if (parsed.depth > this.activeSearch.maxDepth) {
                    this.activeSearch.maxDepth = parsed.depth;
                  }
                  if (this.activeSearch.onProgress) {
                    this.activeSearch.onProgress(this.buildEval(this.activeSearch, null));
                  }
                }
              }
              continue;
            }

            if (line.startsWith('bestmove ')) {
              const parts = line.split(/\s+/);
              const bm = parts[1] && parts[1] !== '(none)' ? parts[1] : null;
              if (this.activeSearch) {
                const s = this.activeSearch;
                this.activeSearch = null;
                s.resolve(this.buildEval(s, bm));
              }
              if (this.lastBestMoveWaiter) {
                const waiter = this.lastBestMoveWaiter;
                this.lastBestMoveWaiter = null;
                waiter(bm);
              }
            }
          }
        };

        worker.onerror = (err) => {
          clearTimeout(timeout);
          this.engineError = err.message || 'Stockfish worker error';
          this.initPromise = null;
          reject(err);
        };

        worker.postMessage('uci');
      } catch (err) {
        this.engineError = err instanceof Error ? err.message : 'Failed to create Stockfish worker';
        this.initPromise = null;
        reject(err);
      }
    });

    return this.initPromise;
  }

  private buildEval(search: ActiveSearch, bestMoveFromCmd: string | null): PositionEval {
    const sorted = Array.from(search.lines.values()).sort((a, b) => a.multipv - b.multipv);
    const top = sorted[0];
    const bestMoveUci = bestMoveFromCmd || top?.pv[0] || null;
    const bestMoveSan =
      bestMoveUci && top?.pv[0] === bestMoveUci && top.pvSan?.[0]
        ? top.pvSan[0]
        : bestMoveUci
          ? uciLineToSan(search.fen, [bestMoveUci])[0] ?? null
          : null;

    return {
      fen: search.fen,
      depth: Math.max(search.maxDepth, top?.depth ?? 0),
      scoreCp: top?.scoreCp ?? null,
      mate: top?.mate ?? null,
      bestMoveUci,
      bestMoveSan,
      lines: sorted.slice(0, search.multipv),
    };
  }

  private waitReady(): Promise<void> {
    if (!this.worker) return Promise.resolve();
    return new Promise<void>((resolve) => {
      this.readyResolvers.push(resolve);
      this.worker!.postMessage('isready');
    });
  }

  stop(): void {
    if (this.worker && this.activeSearch) {
      this.worker.postMessage('stop');
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => {});
    return next;
  }

  private applyStrengthOptions(skill: number, limitStrength: boolean, uciElo?: number): void {
    if (!this.worker) return;
    if (this.currentSkill !== skill) {
      this.worker.postMessage(`setoption name Skill Level value ${skill}`);
      this.currentSkill = skill;
    }
    if (this.currentLimitStrength !== limitStrength) {
      this.worker.postMessage(`setoption name UCI_LimitStrength value ${limitStrength ? 'true' : 'false'}`);
      this.currentLimitStrength = limitStrength;
    }
    if (limitStrength && uciElo && this.currentUciElo !== uciElo) {
      const clamped = Math.max(1320, Math.min(3190, uciElo));
      this.worker.postMessage(`setoption name UCI_Elo value ${clamped}`);
      this.currentUciElo = clamped;
    }
  }

  private setMultiPv(multipv: number): void {
    if (!this.worker) return;
    if (this.currentMultiPv !== multipv) {
      this.worker.postMessage(`setoption name MultiPV value ${multipv}`);
      this.currentMultiPv = multipv;
    }
  }

  private handleTerminalPosition(fen: string): PositionEval | null {
    const chess = new Chess(fen);
    if (!chess.isGameOver()) return null;
    const isCheckmate = chess.isCheckmate();
    const loserIsWhite = chess.turn() === 'w';
    return {
      fen,
      depth: 0,
      scoreCp: null,
      mate: isCheckmate ? (loserIsWhite ? -0 : 0) : null,
      bestMoveUci: null,
      bestMoveSan: null,
      lines: [],
    };
  }

  async analyzePosition(
    fen: string,
    options: {
      depth?: number;
      moveTimeMs?: number;
      multipv?: number;
      onProgress?: (ev: PositionEval) => void;
    } = {},
  ): Promise<PositionEval> {
    const terminal = this.handleTerminalPosition(fen);
    if (terminal) return terminal;

    await this.init();

    return this.enqueue(async () => {
      if (!this.worker) throw new Error('Stockfish worker not available');
      const multipv = options.multipv ?? 3;
      const depth = options.depth ?? 12;
      const moveTimeMs = options.moveTimeMs;

      this.applyStrengthOptions(20, false);
      this.setMultiPv(multipv);
      await this.waitReady();

      return new Promise<PositionEval>((resolve) => {
        const turn = getTurnFromFen(fen);
        this.activeSearch = {
          fen,
          turn,
          multipv,
          lines: new Map(),
          maxDepth: 0,
          resolve,
          onProgress: options.onProgress,
        };

        this.worker!.postMessage(`position fen ${fen}`);
        if (moveTimeMs) {
          this.worker!.postMessage(`go depth ${depth} movetime ${moveTimeMs}`);
        } else {
          this.worker!.postMessage(`go depth ${depth}`);
        }
      });
    });
  }

  async getBestMove(fen: string, difficulty: DifficultyConfig): Promise<PositionEval> {
    const terminal = this.handleTerminalPosition(fen);
    if (terminal) return terminal;

    await this.init();

    return this.enqueue(async () => {
      if (!this.worker) throw new Error('Stockfish worker not available');

      // Note: Stockfish 19 UCI_Elo minimum is 1320, so for beginner/casual we use Skill Level + shallow depth
      const useEloLimit = Boolean(difficulty.limitStrength && difficulty.uciElo && difficulty.uciElo >= 1320);
      this.applyStrengthOptions(difficulty.skillLevel, useEloLimit, difficulty.uciElo);
      this.setMultiPv(1);
      await this.waitReady();

      return new Promise<PositionEval>((resolve) => {
        const turn = getTurnFromFen(fen);
        this.activeSearch = {
          fen,
          turn,
          multipv: 1,
          lines: new Map(),
          maxDepth: 0,
          resolve,
        };

        this.worker!.postMessage(`position fen ${fen}`);
        this.worker!.postMessage(`go depth ${difficulty.depth} movetime ${difficulty.moveTimeMs}`);
      });
    });
  }
}

export const stockfish = new StockfishEngine();
