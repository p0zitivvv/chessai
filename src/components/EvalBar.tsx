import { evalToWinPercent, formatEval } from '../engine/evaluator';
import type { Color } from '../types/chess';

interface EvalBarProps {
  scoreCp: number | null;
  mate: number | null;
  orientation?: Color;
  depth?: number;
  className?: string;
}

export function EvalBar({ scoreCp, mate, orientation = 'w', depth, className = '' }: EvalBarProps) {
  const whitePct = evalToWinPercent(scoreCp, mate);
  const label = formatEval(scoreCp, mate);
  const isWhiteWinning = whitePct >= 50;

  return (
    <div
      className={`relative flex w-full items-center gap-2 rounded-lg border border-[#262C36] bg-[#191D24] px-2.5 py-1.5 ${className}`}
    >
      <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-[#1C2129]">
        <div
          className="h-full transition-all duration-300 ease-out"
          style={{
            width: `${orientation === 'w' ? whitePct : 100 - whitePct}%`,
            backgroundColor: orientation === 'w' ? '#EAEFF5' : '#323A46',
          }}
        />
        <div className="pointer-events-none absolute top-0 left-1/2 h-full w-px bg-[#39D98A]/60" />
      </div>
      <div className="flex shrink-0 items-center gap-1.5 font-mono text-xs font-semibold tabular-nums">
        <span className={isWhiteWinning ? 'text-[#F5F7FA]' : 'text-[#929AA6]'}>{label}</span>
        {typeof depth === 'number' && depth > 0 && (
          <span className="rounded bg-[#252B34] px-1.5 py-0.5 text-[10px] font-medium text-[#929AA6]">
            d{depth}
          </span>
        )}
      </div>
    </div>
  );
}
