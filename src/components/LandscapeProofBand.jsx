// src/components/LandscapeProofBand.jsx
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Trophy, GraduationCap, Globe, Flame } from 'lucide-react';
import { useCollegeCount } from '../hooks/useCollegeCount';

const LANDSCAPE_STATS = [
  {
    icon: GraduationCap,
    value: 'NCAA',
    label: 'Emerging Sport',
    sub: 'Added Jan 2026 • Championship vote ahead',
    accent: 'text-[#007A99]',
    bg: 'bg-slate-100 border-[#B8C4D0]',
  },
  {
    icon: Trophy,
    value: '2027',
    label: 'First NAIA Nat’l Champ',
    sub: '80+ NAIA programs offering scholarships now',
    accent: 'text-[#007A99]',
    bg: 'bg-slate-100 border-slate-200',
  },
  {
    icon: Flame,
    value: '',
    label: 'Tracked College Programs',
    sub: 'NCAA DI–DIII, NAIA, NJCAA & 3C2A directory',
    accent: 'text-emerald-600',
    bg: 'bg-emerald-50 border-emerald-200',
  },
  {
    icon: Globe,
    value: 'LA 2028',
    label: 'Olympic Debut',
    sub: 'Fastest-growing girls sport in America',
    accent: 'text-[#007A99]',
    bg: 'bg-slate-100 border-[#B8C4D0]',
  },
];

export const LandscapeProofBand = ({ collegeCount }) => {
  const navigate = useNavigate();
  const { collegeCountLabel } = useCollegeCount(collegeCount);

  const stats = LANDSCAPE_STATS.map((item) =>
    item.label === 'Tracked College Programs'
      ? { ...item, value: collegeCountLabel }
      : item
  );

  return (
    <section
      data-testid="landscape-proof-band"
      aria-labelledby="landscape-proof-heading"
      className="w-full bg-[#F8FAFC] border-b border-slate-200/80 py-16 md:py-24"
    >
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div className="min-w-0">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#007A99]">
              The Landscape
            </span>
            <h2
              id="landscape-proof-heading"
              className="text-3xl sm:text-4xl font-bold uppercase tracking-tight leading-tight text-[#0A192F] font-display mt-1.5"
            >
              Women’s Flag Football Is Exploding. Be Verified.
            </h2>
          </div>
          <button
            type="button"
            onClick={() => navigate('/colleges')}
            className="self-start md:self-auto inline-flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[#007A99] hover:text-[#0A192F] transition-colors cursor-pointer"
          >
            Browse College Directory <ArrowRight size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 md:gap-8">
          {stats.map((s) => {
            const Icon = s.icon;
            return (
              <div
                key={s.label}
                data-testid="landscape-stat-card"
                className="bg-white border border-slate-200/80 rounded-2xl p-6 shadow-2xs flex flex-col justify-between min-w-0"
              >
                <div className={`w-11 h-11 rounded-xl border flex items-center justify-center mb-5 ${s.bg} ${s.accent}`}>
                  <Icon size={19} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <div className={`text-3xl sm:text-4xl font-bold font-metric tabular-nums tracking-tight ${s.accent}`}>
                    {s.value}
                  </div>
                  <div className="text-base font-bold text-[#0A192F] font-display uppercase tracking-tight mt-1.5 break-words">
                    {s.label}
                  </div>
                  <p className="text-sm text-[#475569] font-medium mt-1.5 leading-relaxed">
                    {s.sub}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
