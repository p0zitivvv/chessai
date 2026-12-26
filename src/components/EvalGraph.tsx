import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { evalToWinPercent, formatEval } from '../engine/evaluator';
import type { AnalyzedMove } from '../types/chess';

interface EvalGraphProps {
  moves: AnalyzedMove[];
  selectedPly: number;
  onSelectPly: (ply: number) => void;
}

export function EvalGraph({ moves, selectedPly, onSelectPly }: EvalGraphProps) {
  const data = moves.map((m) => {
    const winPct = evalToWinPercent(m.evalAfter.scoreCp, m.evalAfter.mate);
    // Shift to [-50, +50] for centered chart around 0
    return {
      ply: m.ply,
      label: `${m.moveNumber}${m.color === 'w' ? '.' : '...'} ${m.san}`,
      adv: Math.round((winPct - 50) * 10) / 10,
      evalText: formatEval(m.evalAfter.scoreCp, m.evalAfter.mate),
      classification: m.classification,
    };
  });

  if (data.length === 0) return null;

  return (
    <div className="h-36 w-full select-none rounded-xl border border-[#262C36] bg-[#14181E] p-2">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 6, right: 6, left: -26, bottom: 0 }}
          onClick={(state) => {
            if (state && typeof state.activeLabel === 'number') {
              onSelectPly(state.activeLabel);
            } else if (state && state.activeTooltipIndex != null) {
              const idx = Number(state.activeTooltipIndex);
              if (data[idx]) onSelectPly(data[idx].ply);
            }
          }}
        >
          <defs>
            <linearGradient id="evalFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#39D98A" stopOpacity={0.45} />
              <stop offset="95%" stopColor="#39D98A" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <XAxis dataKey="ply" hide />
          <YAxis domain={[-50, 50]} tick={{ fill: '#647080', fontSize: 10 }} tickCount={3} />
          <ReferenceLine y={0} stroke="#36404E" strokeDasharray="3 3" />
          {selectedPly > 0 && (
            <ReferenceLine x={selectedPly} stroke="#39D98A" strokeWidth={1.5} />
          )}
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as (typeof data)[number];
              return (
                <div className="rounded-lg border border-[#2C333F] bg-[#191D24] px-2.5 py-1.5 text-xs shadow-xl">
                  <div className="font-semibold text-[#F5F7FA]">{d.label}</div>
                  <div className="font-mono text-[#39D98A]">Оценка: {d.evalText}</div>
                </div>
              );
            }}
          />
          <Area
            type="monotone"
            dataKey="adv"
            stroke="#39D98A"
            strokeWidth={2}
            fill="url(#evalFill)"
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
