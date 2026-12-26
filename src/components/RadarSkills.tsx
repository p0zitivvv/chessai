import { PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer, Tooltip } from 'recharts';
import { SKILL_LABELS, type SkillScores } from '../types/chess';

export function RadarSkills({ scores }: { scores: SkillScores }) {
  const data = (Object.keys(SKILL_LABELS) as (keyof SkillScores)[]).map((key) => ({
    subject: SKILL_LABELS[key],
    score: scores[key],
    fullMark: 10,
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <RadarChart cx="50%" cy="50%" outerRadius="70%" data={data}>
          <PolarGrid stroke="#2C333F" />
          <PolarAngleAxis
            dataKey="subject"
            tick={{ fill: '#929AA6', fontSize: 10 }}
          />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload as { subject: string; score: number };
              return (
                <div className="rounded-lg border border-[#2C333F] bg-[#191D24] px-2.5 py-1.5 text-xs shadow-xl">
                  <div className="font-medium text-[#F5F7FA]">{d.subject}</div>
                  <div className="font-mono font-semibold text-[#39D98A]">{d.score} / 10</div>
                </div>
              );
            }}
          />
          <Radar
            name="Навыки"
            dataKey="score"
            stroke="#39D98A"
            strokeWidth={2}
            fill="#39D98A"
            fillOpacity={0.22}
          />
        </RadarChart>
      </ResponsiveContainer>
    </div>
  );
}
