import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { Config } from 'chessground/config';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import type { Color } from '../types/chess';

interface BoardProps {
  fen: string;
  orientation?: Color;
  interactive?: boolean;
  allowedColor?: Color | 'both';
  lastMove?: [string, string] | null;
  arrows?: { from: string; to: string; color?: string }[];
  onMove?: (move: { from: string; to: string; promotion?: string }) => void;
  className?: string;
}

const PROMO_PIECES: { id: 'q' | 'r' | 'b' | 'n'; label: string; symbol: Record<Color, string> }[] = [
  { id: 'q', label: 'Ферзь', symbol: { w: '♕', b: '♛' } },
  { id: 'r', label: 'Ладья', symbol: { w: '♖', b: '♜' } },
  { id: 'b', label: 'Слон', symbol: { w: '♗', b: '♝' } },
  { id: 'n', label: 'Конь', symbol: { w: '♘', b: '♞' } },
];

export function computeDests(fen: string): Map<Key, Key[]> {
  const dests = new Map<Key, Key[]>();
  try {
    const chess = new Chess(fen);
    const moves = chess.moves({ verbose: true });
    for (const m of moves) {
      const from = m.from as Key;
      const to = m.to as Key;
      const list = dests.get(from) || [];
      if (!list.includes(to)) list.push(to);
      dests.set(from, list);
    }
  } catch {
    // ignore invalid fen
  }
  return dests;
}

export function Board({
  fen,
  orientation = 'w',
  interactive = true,
  allowedColor = 'both',
  lastMove = null,
  arrows = [],
  onMove,
  className = '',
}: BoardProps) {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<Api | null>(null);
  const onMoveRef = useRef(onMove);
  const fenRef = useRef(fen);
  const [pendingPromo, setPendingPromo] = useState<{ from: string; to: string; color: Color } | null>(null);

  onMoveRef.current = onMove;
  fenRef.current = fen;

  const chessState = useMemo(() => {
    try {
      const c = new Chess(fen);
      return {
        turn: c.turn() as Color,
        inCheck: c.inCheck(),
        dests: computeDests(fen),
      };
    } catch {
      return {
        turn: 'w' as Color,
        inCheck: false,
        dests: new Map<Key, Key[]>(),
      };
    }
  }, [fen]);

  const shapes = useMemo<DrawShape[]>(() => {
    return arrows
      .filter((a) => a.from && a.to)
      .map((a) => ({
        orig: a.from as Key,
        dest: a.to as Key,
        brush: a.color || 'green',
      }));
  }, [arrows]);

  const handleMoveAttempt = (orig: Key, dest: Key) => {
    try {
      const c = new Chess(fenRef.current);
      const legal = c.moves({ square: orig as Square, verbose: true });
      const matching = legal.filter((m) => m.to === dest);
      if (matching.length === 0) return;

      const isPromo = matching.some((m) => Boolean(m.promotion));
      if (isPromo) {
        setPendingPromo({ from: orig, to: dest, color: c.turn() as Color });
        return;
      }

      onMoveRef.current?.({ from: orig, to: dest });
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!boardRef.current) return;
    if (apiRef.current) return;

    const api = Chessground(boardRef.current, {
      fen,
      orientation: orientation === 'w' ? 'white' : 'black',
      coordinates: true,
      animation: { enabled: true, duration: 180 },
      highlight: { lastMove: true, check: true },
      draggable: { enabled: interactive, showGhost: true },
      selectable: { enabled: interactive },
      drawable: {
        enabled: true,
        visible: true,
        brushes: {
          green: { key: 'g', color: '#39D98A', opacity: 0.85, lineWidth: 9 },
          blue: { key: 'b', color: '#7AB8FF', opacity: 0.8, lineWidth: 8 },
          yellow: { key: 'y', color: '#F5C451', opacity: 0.85, lineWidth: 8 },
          red: { key: 'r', color: '#FF5C6C', opacity: 0.85, lineWidth: 9 },
        },
      },
      events: {
        move: (orig, dest) => {
          handleMoveAttempt(orig, dest);
        },
      },
    });
    apiRef.current = api;

    return () => {
      api.destroy();
      apiRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;

    const turnColor = chessState.turn === 'w' ? 'white' : 'black';
    const movableColor = !interactive
      ? undefined
      : allowedColor === 'both'
        ? turnColor
        : allowedColor === chessState.turn
          ? turnColor
          : undefined;

    const config: Config = {
      fen,
      orientation: orientation === 'w' ? 'white' : 'black',
      turnColor,
      check: chessState.inCheck,
      lastMove: lastMove ? [lastMove[0] as Key, lastMove[1] as Key] : undefined,
      movable: {
        free: false,
        color: movableColor,
        dests: movableColor ? chessState.dests : new Map(),
        showDests: true,
      },
      draggable: {
        enabled: Boolean(movableColor),
        showGhost: true,
      },
      selectable: {
        enabled: Boolean(movableColor),
      },
      drawable: {
        autoShapes: shapes,
      },
    };
    api.set(config);
  }, [fen, orientation, interactive, allowedColor, lastMove, chessState, shapes]);

  return (
    <div className={`relative aspect-square w-full select-none ${className}`}>
      <div className="h-full w-full overflow-hidden rounded-xl border border-[#2C333F] shadow-2xl shadow-black/45">
        <div ref={boardRef} className="h-full w-full" />
      </div>

      {pendingPromo && (
        <div className="absolute inset-0 z-30 flex items-center justify-center rounded-xl bg-black/65 backdrop-blur-xs">
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-[#2C333F] bg-[#191D24] p-4 shadow-2xl">
            <p className="text-xs font-medium text-[#929AA6]">Выберите фигуру для превращения</p>
            <div className="grid grid-cols-4 gap-2">
              {PROMO_PIECES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    onMoveRef.current?.({
                      from: pendingPromo.from,
                      to: pendingPromo.to,
                      promotion: p.id,
                    });
                    setPendingPromo(null);
                  }}
                  className="flex h-14 w-14 flex-col items-center justify-center rounded-xl border border-[#2C333F] bg-[#252B34] text-2xl transition active:scale-95 hover:border-[#39D98A]"
                  aria-label={p.label}
                >
                  <span>{p.symbol[pendingPromo.color]}</span>
                  <span className="mt-0.5 text-[10px] text-[#929AA6]">{p.label}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromo(null)}
              className="text-xs text-[#929AA6] hover:text-[#F5F7FA]"
            >
              Отмена
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
