// src/components/hubs/ScoringWeightVisual.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

const POSITION_GROUPS = [
  { group: 'WR / DB / ATH', timed: '70%', drills: '30%', focus: 'Shuttle, 3-Cone, 40-Yd + Flag Pull & Catching' },
  { group: 'Rusher', timed: '75%', drills: '25%', focus: 'Shuttle, 3-Cone, 40-Yd + Flag Pull & Catching' },
  { group: 'Quarterback', timed: '60–70%*', drills: '30–40%*', focus: 'Shuttle, 3-Cone, 40-Yd + Throwing Accuracy' },
];

export const ScoringWeightVisual = ({
  testId = 'hub-visual-scoring-weights',
  showGuideLink = true,
} = {}) => {
  return (
    <div
      data-testid={testId}
      className="w-full max-w-full min-w-0 bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden"
    >
      <div className="bg-[#F8FAFC] border-b border-slate-200/80 px-6 py-4 flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-[0.16em] text-[#0A192F]">
          RushLine Score Breakdown
        </span>
        <span className="font-metric tabular-nums text-xs font-bold uppercase tracking-wider text-[#007A99] bg-white border border-slate-200/80 px-2.5 py-0.5 rounded-md">
          1.0 – 10.0 Scale
        </span>
      </div>

      <div className="p-6 md:p-8 space-y-6">
        <div>
          <p className="text-lg font-bold text-[#0A192F] font-display uppercase">
            Reliability-Weighted Formula
          </p>
          <p className="text-sm text-[#475569] mt-1.5 leading-relaxed">
            Repeatable electronic timing carries the primary weight so combine rankings stay consistent across states and events.
          </p>
        </div>

        {/* Horizontal Stacked Bar */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs sm:text-sm font-bold">
            <span className="text-[#007A99]">Laser-Timed Measurables (70–75%)</span>
            <span className="text-[#0A192F]">Clinic Drills (25–30%)</span>
          </div>

          <div
            className="w-full h-10 rounded-xl overflow-hidden border border-slate-200/80 flex"
            role="img"
            aria-label="RushLine Score weighting bar: 70 to 75 percent laser-timed measurables and 25 to 30 percent clinic drills"
          >
            <div className="w-[72%] bg-[#0A192F] text-[#00E5FF] flex items-center justify-center px-2">
              <span className="font-metric tabular-nums text-sm font-bold whitespace-nowrap">70–75%</span>
            </div>
            <div className="w-[28%] bg-[#132F4C] text-white flex items-center justify-center px-2 border-l border-[#00E5FF]/40">
              <span className="font-metric tabular-nums text-sm font-bold whitespace-nowrap">25–30%</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-5">
              <span className="block font-metric tabular-nums text-xs font-bold text-[#007A99] uppercase tracking-wider">
                70–75% Timed Measurables
              </span>
              <p className="text-sm text-[#475569] mt-1.5 leading-relaxed">
                5-10-5 Pro Shuttle, 3-Cone L-Drill, and 40-Yard Dash recorded on electronic laser gates.
              </p>
            </div>
            <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-5">
              <span className="block font-metric tabular-nums text-xs font-bold text-[#007A99] uppercase tracking-wider">
                25–30% Clinic Drills
              </span>
              <p className="text-sm text-[#475569] mt-1.5 leading-relaxed">
                Staff-graded flag pulling, catching consistency, and QB throwing accuracy reps.
              </p>
            </div>
          </div>
        </div>

        {/* Position Parity Summary */}
        <div className="border-t border-slate-200/80 pt-5 space-y-2.5">
          <span className="block text-xs font-bold uppercase tracking-[0.14em] text-[#475569]">
            Position-Adjusted Parity
          </span>
          <div className="divide-y divide-slate-200/60 border border-slate-200/80 rounded-2xl overflow-hidden">
            {POSITION_GROUPS.map((row) => (
              <div
                key={row.group}
                className="px-4 py-3 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-sm"
              >
                <span className="font-bold text-[#0A192F]">{row.group}</span>
                <span className="text-[#475569]">{row.focus}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Key Invariants Callouts */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-5">
            <span className="block font-metric text-xs font-bold uppercase tracking-wider text-[#475569]">
              Display-Only Metric
            </span>
            <p className="text-sm font-bold text-[#0A192F] mt-1">
              Max Speed (10m Fly)
            </p>
            <p className="text-sm text-[#475569] mt-1 leading-relaxed">
              Shown for top-end speed context on your profile—excluded from composite RushLine Score math.
            </p>
          </div>
          <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-5">
            <span className="block font-metric text-xs font-bold uppercase tracking-wider text-[#475569]">
              Youth Scaling
            </span>
            <p className="text-sm font-bold text-[#0A192F] mt-1">
              Grades 6–8 Benchmarks
            </p>
            <p className="text-sm text-[#475569] mt-1 leading-relaxed">
              Middle school athletes use scaled developmental benchmarks on their own leaderboard.
            </p>
          </div>
        </div>

        {showGuideLink && (
          <div className="pt-1 flex justify-end">
            <Link
              to="/guides/verification-standards"
              className="inline-flex items-center gap-1.5 text-sm font-bold uppercase tracking-wider text-[#007A99] hover:underline"
            >
              Full Verification Standards <ArrowRight size={14} />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
};
