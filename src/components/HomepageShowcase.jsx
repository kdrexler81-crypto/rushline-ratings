// src/components/HomepageShowcase.jsx
import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Zap, Shield, Video, Sparkles, Compass, Link2,
  ArrowRight, Trophy, GraduationCap, Globe, Flame
} from 'lucide-react';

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
    bg: 'bg-slate-100 border-pink-100',
  },
  {
    icon: Flame,
    value: '320+',
    label: 'Tracked College Programs',
    sub: 'NCAA DI–DIII, NAIA, NJCAA & 3C2A directory',
    accent: 'text-emerald-600',
    bg: 'bg-emerald-50 border-emerald-100',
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

const FEATURE_CARDS = [
  {
    icon: Zap,
    title: 'Laser-Verified RushLine Score',
    desc: 'Electronic 40-yard dash, shuttle, and skill ratings scaled by age—never self-reported.',
    color: 'text-[#007A99] bg-cyan-50 border-cyan-200',
  },
  {
    icon: Shield,
    title: '100% Parent-Safe Inbox',
    desc: 'Verified .edu coaches message your daughter only after a parent approves every thread.',
    color: 'text-emerald-600 bg-emerald-50 border-emerald-100',
  },
  {
    icon: Video,
    title: 'Playable Instagram Reels',
    desc: 'Pin up to 3 public highlight Reels directly on her profile right alongside her Hudl tape.',
    color: 'text-[#007A99] bg-slate-100 border-pink-100',
  },
  {
    icon: Sparkles,
    title: '8-Step Pro Graphic Studio',
    desc: 'Create commitment, offer, and profile cards with AI cutouts and a scannable QR code.',
    color: 'text-[#007A99] bg-slate-100 border-[#B8C4D0]',
  },
  {
    icon: Compass,
    title: 'College Match & 1-Click Email',
    desc: 'Match her RushLine Score and GPA to 320+ programs and pitch coaches in one click.',
    color: 'text-amber-600 bg-amber-50 border-amber-100',
  },
  {
    icon: Link2,
    title: 'One Profile. Every Link.',
    desc: 'Hudl, MaxPreps, Instagram, X, and verified clinic metrics—all in one shareable link.',
    color: 'text-slate-800 bg-slate-100 border-slate-200',
  },
];

const GRAPHIC_STEPS = [
  '1. Add your details',
  '2. Add your photo',
  '3. Remove background (AI)',
  '4. Add logo + QR code',
  '5. Choose school colors',
  '6. Pick pro background',
  '7. Customize headline',
  '8. Adjust & download HD',
];

export const HomepageShowcase = ({ collegeCount }) => {
  const navigate = useNavigate();

  const stats = LANDSCAPE_STATS.map((item) =>
    item.label === 'Tracked College Programs' && Number(collegeCount) > 0
      ? { ...item, value: `${collegeCount}+` }
      : item
  );

  return (
    <div className="space-y-16 md:space-y-20 mt-16 md:mt-20 mb-8">
      {/* BAND 1: THE SPORT IS EXPLODING */}
      <section className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-6 md:p-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div className="min-w-0">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#007A99]">
              The Landscape
            </span>
            <h2 className="text-3xl sm:text-4xl font-bold uppercase tracking-tight leading-tight text-[#0A192F] font-display mt-1.5">
              Women’s Flag Football Is Exploding. Be Verified.
            </h2>
          </div>
          <button
            type="button"
            onClick={() => navigate('/colleges')}
            className="self-start md:self-auto inline-flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[#007A99] hover:text-[#0A192F] transition-colors"
          >
            Browse College Directory <ArrowRight size={15} />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 md:gap-8">
          {stats.map((s) => {
            const Icon = s.icon;
            return (
              <div
                key={s.label}
                className="bg-white border border-slate-200/80 rounded-2xl p-6 md:p-8 shadow-2xs flex flex-col justify-between min-w-0"
              >
                <div className={`w-11 h-11 rounded-xl border flex items-center justify-center mb-5 ${s.bg} ${s.accent}`}>
                  <Icon size={19} />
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
      </section>

      {/* BAND 2: BUILT DIFFERENT FOR FLAG (6-CARD PUNCHY GRID) */}
      <section className="py-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#007A99]">
              Why RushLine Ratings
            </span>
            <h2 className="text-3xl sm:text-4xl font-bold uppercase tracking-tight text-[#0A192F] font-display mt-1.5">
              Built Different for Flag Recruiting
            </h2>
          </div>
          <button
            type="button"
            onClick={() => navigate('/about')}
            className="self-start md:self-auto inline-flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[#475569] hover:text-[#0A192F] transition-colors"
          >
            See All Features <ArrowRight size={15} />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
          {FEATURE_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="bg-white border border-slate-200/80 hover:border-[#007A99]/50 rounded-2xl p-6 md:p-8 transition-all shadow-2xs"
              >
                <div className={`w-11 h-11 rounded-xl border flex items-center justify-center mb-5 ${card.color}`}>
                  <Icon size={20} />
                </div>
                <h3 className="text-xl font-bold uppercase tracking-tight text-[#0A192F] font-display">
                  {card.title}
                </h3>
                <p className="text-sm sm:text-[15px] text-[#475569] font-normal mt-2 leading-relaxed">
                  {card.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* BAND 3: 8-STEP PRO GRAPHIC STUDIO TEASER */}
      <section className="bg-[#0A192F] text-white rounded-2xl p-6 md:p-10 border border-slate-700/60 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-[#00E5FF] via-[#007A99] to-[#00E5FF]" />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 min-w-0">
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF] mb-2.5">
              <Sparkles size={14} /> Free Inside Athlete Locker Room
            </span>
            <h2 className="text-3xl sm:text-4xl font-bold uppercase tracking-tight font-display leading-tight">
              8 Steps. Zero Design Skills. Pro Graphics.
            </h2>
            <p className="text-sm sm:text-[15px] text-[#B8C4D0] mt-3 leading-relaxed">
              Build commitment announcements, offer graphics, and RushLine Verified profile cards with 1-click AI background removal and a scannable QR code—ready for Instagram and X.
            </p>
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 mt-6">
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                className="min-h-[46px] w-full sm:w-auto justify-center px-6 py-3 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-sm font-bold uppercase tracking-wider text-[#0A192F] inline-flex items-center gap-2 transition-colors shadow-md"
              >
                Sign In to Open Studio <ArrowRight size={15} />
              </button>
              <button
                type="button"
                onClick={() => navigate('/about')}
                className="min-h-[46px] w-full sm:w-auto justify-center px-6 py-3 rounded-xl text-sm font-bold uppercase tracking-wider text-white bg-[#132F4C] hover:bg-[#132F4C]/80 border border-slate-700/60 transition-colors text-center"
              >
                How It Works
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            {GRAPHIC_STEPS.map((label) => (
              <div
                key={label}
                className="bg-[#132F4C]/80 border border-slate-700/60 rounded-2xl p-4 text-sm font-semibold text-white leading-snug"
              >
                {label}
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};