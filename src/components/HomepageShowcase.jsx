// src/components/HomepageShowcase.jsx
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight, Trophy, GraduationCap, Globe, Flame, X, CheckCircle2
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
    bg: 'bg-slate-100 border-slate-200',
  },
  {
    icon: Flame,
    value: '320+',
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

const STUDIO_HOW_IT_WORKS_STEPS = [
  '1. Add your details (name, position, grad year, GPA & RushLine Score)',
  '2. Upload your action or portrait photo',
  '3. Remove background in one click (AI cutout)',
  '4. Add college logo + scannable verified profile QR code',
  '5. Pick school or RushLine color palette',
  '6. Choose a stadium, turf, or clean lab background',
  '7. Customize commitment, offer, or rating card headline',
  '8. Fine-tune positioning & download HD for Instagram and X',
];

const GeometricQrPlaceholder = () => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
    className="w-14 h-14 shrink-0 rounded-lg bg-white p-1.5"
  >
    <rect x="4" y="4" width="18" height="18" rx="2" stroke="#0A192F" strokeWidth="4" />
    <rect x="10" y="10" width="6" height="6" fill="#0A192F" />
    <rect x="42" y="4" width="18" height="18" rx="2" stroke="#0A192F" strokeWidth="4" />
    <rect x="48" y="10" width="6" height="6" fill="#0A192F" />
    <rect x="4" y="42" width="18" height="18" rx="2" stroke="#0A192F" strokeWidth="4" />
    <rect x="10" y="48" width="6" height="6" fill="#0A192F" />
    <rect x="28" y="6" width="6" height="6" fill="#0A192F" />
    <rect x="28" y="18" width="6" height="12" fill="#007A99" />
    <rect x="6" y="28" width="12" height="6" fill="#0A192F" />
    <rect x="24" y="36" width="10" height="6" fill="#0A192F" />
    <rect x="38" y="28" width="10" height="6" fill="#0A192F" />
    <rect x="52" y="28" width="8" height="8" fill="#007A99" />
    <rect x="40" y="40" width="8" height="8" fill="#0A192F" />
    <rect x="52" y="42" width="8" height="18" fill="#0A192F" />
    <rect x="28" y="48" width="8" height="12" fill="#0A192F" />
    <rect x="40" y="54" width="8" height="6" fill="#007A99" />
  </svg>
);

export const HomepageShowcase = ({ collegeCount, onOpenLogin }) => {
  const navigate = useNavigate();
  const [howItWorksOpen, setHowItWorksOpen] = useState(false);

  useEffect(() => {
    if (!howItWorksOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setHowItWorksOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [howItWorksOpen]);

  const stats = LANDSCAPE_STATS.map((item) =>
    item.label === 'Tracked College Programs' && Number(collegeCount) > 0
      ? { ...item, value: `${collegeCount}+` }
      : item
  );

  const handleOpenStudio = () => {
    if (typeof onOpenLogin === 'function') {
      onOpenLogin('athlete_login');
      return;
    }
    navigate('/signup?role=athlete');
  };

  return (
    <div className="w-full">
      {/* BAND 1: THE LANDSCAPE (OPEN #F8FAFC BAND — NO OUTER BOX AROUND CARDS) */}
      <section
        data-testid="homepage-landscape-band"
        aria-labelledby="homepage-landscape-heading"
        className="w-full bg-[#F8FAFC] border-y border-slate-200/80 py-16 md:py-24"
      >
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div className="min-w-0">
              <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#007A99]">
                The Landscape
              </span>
              <h2
                id="homepage-landscape-heading"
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

      {/* BAND 2: GRAPHICS STUDIO — FULL-WIDTH OPEN 50/50 SPLIT BAND (#0A192F) */}
      <section
        data-testid="homepage-studio-band"
        aria-labelledby="homepage-studio-heading"
        className="w-full bg-[#0A192F] text-white py-16 md:py-24 border-b border-[#132F4C] overflow-x-clip relative"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_bottom_right,rgba(0,229,255,0.10),transparent_55%)]"
        />

        <div className="relative z-10 max-w-[1280px] mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 lg:gap-16 items-center">
            {/* LEFT COLUMN: OPEN TEXT (TEXT FIRST ON MOBILE) */}
            <div data-testid="homepage-studio-text" className="order-1 lg:order-1 space-y-5 min-w-0">
              <span className="inline-block text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
                Free Inside Locker Room
              </span>
              <h2
                id="homepage-studio-heading"
                className="text-4xl sm:text-5xl font-bold uppercase tracking-tight text-white font-display leading-[1.04]"
              >
                Pro Graphics in One Click.
              </h2>
              <p className="text-[15px] sm:text-lg text-[#B8C4D0] leading-relaxed max-w-xl">
                Create commitment announcements, offer edits, and RushLine Verified profile cards with a scannable QR code—ready for Instagram and X.
              </p>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={handleOpenStudio}
                  className="min-h-[48px] justify-center px-7 py-3.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-sm font-bold uppercase tracking-wider text-[#0A192F] inline-flex items-center gap-2 transition-colors shadow-lg cursor-pointer"
                >
                  Sign In to Open Studio <ArrowRight size={16} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  data-testid="studio-how-it-works-btn"
                  onClick={() => setHowItWorksOpen(true)}
                  className="min-h-[48px] justify-center px-4 py-3 text-sm font-bold uppercase tracking-wider text-[#00E5FF] hover:text-white transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  How It Works
                </button>
              </div>
            </div>

            {/* RIGHT COLUMN: FINISHED SYNTHETIC RUSHLINE RATING CARD GRAPHIC PREVIEW */}
            <div data-testid="homepage-studio-visual" className="order-2 lg:order-2 flex justify-center min-w-0">
              <div
                data-testid="studio-finished-card-preview"
                className="w-full max-w-[420px] rounded-2xl overflow-hidden bg-gradient-to-br from-[#132F4C] via-[#0A192F] to-[#06101F] border border-slate-700/80 shadow-[0_28px_70px_-15px_rgba(0,0,0,0.75)] p-6 sm:p-7 relative"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-20 -right-20 w-56 h-56 rounded-full bg-[#00E5FF]/15 blur-2xl"
                />

                {/* Top Graphic Header with Unaltered Wordmark & Verified Shield */}
                <div className="relative z-10 flex items-center justify-between gap-3 pb-5 border-b border-slate-700/70">
                  <img
                    src="/images/brand/logo-dark.webp"
                    alt="RushLine Ratings"
                    className="h-6 sm:h-7 w-auto object-contain"
                    loading="lazy"
                  />
                  <img
                    src="/images/brand/verified-badge.webp"
                    alt="RushLine Verified"
                    className="h-10 w-auto object-contain drop-shadow"
                    loading="lazy"
                  />
                </div>

                {/* Main Synthetic Athlete Graphic Body */}
                <div className="relative z-10 py-6 space-y-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
                        <CheckCircle2 size={13} aria-hidden="true" /> RushLine Verified Card
                      </span>
                      <p className="text-3xl sm:text-4xl font-bold uppercase tracking-tight text-white font-display leading-none mt-2">
                        Maya Brooks
                      </p>
                      <p className="text-sm font-semibold text-[#B8C4D0] mt-2 font-metric tabular-nums">
                        WR / DB • Class of 2028 • 5&apos;6&quot; • 3.88 GPA
                      </p>
                    </div>

                    <div className="shrink-0 bg-[#0A192F] border border-[#00E5FF]/40 rounded-xl px-3.5 py-2.5 text-center shadow-inner">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-[#B8C4D0]">
                        RushLine
                      </span>
                      <span className="block text-3xl font-bold text-[#00E5FF] font-metric tabular-nums leading-none mt-1">
                        8.8
                      </span>
                    </div>
                  </div>

                  {/* Verified Combine Splits Bar */}
                  <div className="grid grid-cols-3 gap-2.5 text-center">
                    {[
                      { label: '40-Yd Laser', val: '5.24s' },
                      { label: '5-10-5 Shuttle', val: '4.71s' },
                      { label: '3-Cone Drill', val: '7.56s' },
                    ].map((metric) => (
                      <div
                        key={metric.label}
                        className="bg-[#0A192F]/85 border border-slate-700/70 rounded-xl py-3 px-2"
                      >
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-[#B8C4D0]">
                          {metric.label}
                        </span>
                        <span className="block text-base sm:text-lg font-bold text-white font-metric tabular-nums mt-0.5">
                          {metric.val}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Bottom Scannable QR Code Strip */}
                <div className="relative z-10 pt-4 border-t border-slate-700/70 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <span className="block text-[11px] font-bold uppercase tracking-[0.18em] text-[#00E5FF]">
                      Scan for Verified Profile
                    </span>
                    <p className="text-xs font-medium text-[#B8C4D0] mt-1 leading-snug">
                      Laser-timed splits, game film &amp; .edu coach contact at rushlineratings.com
                    </p>
                  </div>
                  <GeometricQrPlaceholder />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS MODAL (PRESERVES FULL 8-STEP STUDIO WALKTHROUGH ON DEMAND) */}
      {howItWorksOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="studio-how-it-works-title"
          data-testid="studio-how-it-works-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) setHowItWorksOpen(false);
          }}
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white text-[#0A192F] rounded-2xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 mb-5">
              <div>
                <span className="block text-xs font-bold uppercase tracking-[0.2em] text-[#007A99]">
                  Inside Athlete Locker Room
                </span>
                <h3
                  id="studio-how-it-works-title"
                  className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-[#0A192F] font-display mt-1"
                >
                  8-Step Pro Graphic Studio
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close How It Works modal"
                onClick={() => setHowItWorksOpen(false)}
                className="p-2 rounded-full hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <ol className="space-y-2.5">
              {STUDIO_HOW_IT_WORKS_STEPS.map((stepText) => (
                <li
                  key={stepText}
                  className="border-l-2 border-[#00E5FF] pl-3.5 py-1 text-sm text-[#475569] font-medium leading-relaxed"
                >
                  {stepText}
                </li>
              ))}
            </ol>

            <div className="mt-6 pt-5 border-t border-slate-200 flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setHowItWorksOpen(false)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-sm font-bold uppercase tracking-wider text-[#0A192F] cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setHowItWorksOpen(false);
                  handleOpenStudio();
                }}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-sm font-bold uppercase tracking-wider text-[#0A192F] inline-flex items-center gap-2 cursor-pointer"
              >
                Sign In to Open Studio <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
