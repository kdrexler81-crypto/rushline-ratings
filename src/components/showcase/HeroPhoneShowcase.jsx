// src/components/showcase/HeroPhoneShowcase.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Play, CheckCircle2, Eye, ShieldCheck, MessageSquare } from 'lucide-react';
import { AthleteAvatar } from '../AthleteAvatar';
import { useCollegeCount } from '../../hooks/useCollegeCount';

const OVERLAY_PILLS = [
  {
    id: 'profile-viewed',
    title: 'Profile viewed',
    sub: 'NCAA D1 Coach • 4m ago',
    icon: Eye,
    iconBg: 'bg-cyan-50 text-[#007A99] border-cyan-200',
  },
  {
    id: 'metrics-viewed',
    title: 'Verified metrics viewed',
    sub: '40-Yd & 5-10-5 laser splits',
    icon: ShieldCheck,
    iconBg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  {
    id: 'message-received',
    title: 'Message received',
    sub: 'Parent-approved .edu thread',
    icon: MessageSquare,
    iconBg: 'bg-[#0A192F] text-[#00E5FF] border-[#132F4C]',
  },
];

export const HeroPhoneShowcase = ({
  eyebrow = 'Verified Flag Football Recruiting',
  headline = 'Get Discovered With Verified Speed & Film',
  subcopy,
  primaryCtaLabel = 'Create Free Profile',
  primaryCtaTo = '/signup',
  secondaryCtaLabel,
  secondaryCtaTo = '/colleges',
  headingTag = 'h2',
}) => {
  const { collegeCountLabel } = useCollegeCount();
  const resolvedSubcopy =
    subcopy ||
    `Put laser-timed combine marks, academics, and game film into one parent-safe recruiting profile built for ${collegeCountLabel} college women’s flag programs.`;
  const resolvedSecondaryLabel = secondaryCtaLabel || `Browse ${collegeCountLabel} Colleges`;
  const HeadingTag = headingTag === 'h1' ? 'h1' : 'h2';

  return (
    <section
      data-testid="hero-phone-showcase"
      className="relative w-full bg-[#0A192F] text-white border-y border-[#132F4C] overflow-x-clip py-16 md:py-24"
    >
      {/* Existing full-bleed girls' flag football background (unchanged) */}
      <img
        src="/images/brand/hero-flag-bg.webp"
        alt=""
        aria-hidden="true"
        loading="eager"
        className="absolute inset-0 w-full h-full object-cover object-center select-none pointer-events-none"
      />

      {/* Dark Midnight Navy gradient scrim for crisp WCAG contrast */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-[#0A192F] via-[#0A192F]/90 to-[#0A192F]/55"
      />

      <div className="relative z-10 max-w-[1280px] mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
          {/* LEFT COLUMN: NATIVE REACT COPY & CTAS */}
          <div className="lg:col-span-6 space-y-5 min-w-0">
            <span className="inline-block text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
              {eyebrow}
            </span>
            <HeadingTag className="text-4xl sm:text-5xl md:text-6xl font-bold uppercase tracking-tight text-white font-display leading-[1.03]">
              {headline}
            </HeadingTag>
            <p className="text-[15px] sm:text-lg text-[#B8C4D0] leading-relaxed max-w-xl">
              {resolvedSubcopy}
            </p>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3.5 pt-3">
              <Link
                to={primaryCtaTo}
                data-testid="hero-phone-primary-cta"
                className="min-h-[48px] justify-center px-7 py-3.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-sm font-bold uppercase tracking-wider text-[#0A192F] inline-flex items-center gap-2 transition-colors shadow-lg"
              >
                {primaryCtaLabel} <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link
                to={secondaryCtaTo}
                data-testid="hero-phone-secondary-cta"
                className="min-h-[48px] justify-center px-6 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/25 text-sm font-bold uppercase tracking-wider text-white inline-flex items-center gap-2 transition-colors backdrop-blur-xs"
              >
                {resolvedSecondaryLabel}
              </Link>
            </div>
          </div>

          {/* RIGHT COLUMN: SYNTHETIC PHONE MOCKUP + 3 CRISP WHITE ACTIVITY OVERLAY PILLS */}
          <div className="lg:col-span-6 flex justify-center lg:justify-end min-w-0">
            <div className="relative w-full max-w-[320px] lg:max-w-[496px] flex flex-col items-center lg:items-start">
              {/* Mobile Phone Frame */}
              <div
                data-testid="hero-phone-frame"
                className="w-full max-w-[320px] rounded-[2.4rem] bg-[#132F4C] p-2.5 border border-slate-700/80 shadow-[0_28px_70px_-15px_rgba(0,0,0,0.7)]"
              >
                <div className="rounded-[1.95rem] bg-white text-[#0A192F] overflow-hidden border border-slate-200/80">
                  {/* Top Bar with Unaltered logo-dark.webp */}
                  <div className="bg-[#0A192F] px-5 pt-3 pb-3.5 text-white">
                    <div className="w-14 h-1.5 rounded-full bg-slate-700 mx-auto mb-2.5" />
                    <div className="flex items-center justify-between gap-2">
                      <img
                        src="/images/brand/logo-dark.webp"
                        alt="RushLine Ratings"
                        className="h-5 w-auto object-contain"
                        loading="lazy"
                      />
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#00E5FF] font-metric tabular-nums">
                        Sample Profile
                      </span>
                    </div>
                  </div>

                  {/* Synthetic Athlete Header */}
                  <div className="p-4 space-y-3.5">
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative shrink-0">
                          <AthleteAvatar
                            surface="dark"
                            sizeClass="w-12 h-12"
                            className="border-2 border-[#00E5FF]"
                          />
                          <img
                            src="/images/brand/verified-badge.webp"
                            alt="RushLine Verified"
                            className="w-6 h-7 object-contain absolute -bottom-1.5 -right-1.5 drop-shadow"
                            loading="lazy"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-base font-bold text-[#0A192F] leading-tight truncate">
                            Maya Brooks
                          </p>
                          <p className="text-xs font-semibold text-[#475569] mt-0.5 truncate">
                            WR / DB • Class of <span className="font-metric tabular-nums">2028</span>
                          </p>
                          <p className="text-xs font-semibold text-[#007A99] font-metric tabular-nums mt-0.5">
                            5&apos;6&quot; • 3.88 GPA
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 bg-[#F8FAFC] border border-slate-200/80 rounded-xl px-2.5 py-1.5 text-center">
                        <span className="block text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                          Score
                        </span>
                        <span className="text-xl font-bold text-[#007A99] font-metric tabular-nums leading-none">
                          8.8
                        </span>
                      </div>
                    </div>

                    {/* Verified Laser Splits */}
                    <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-2.5">
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#0A192F]">
                          Laser Combine Splits
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700">
                          <CheckCircle2 size={12} aria-hidden="true" /> Verified
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 text-center">
                        {[
                          { label: '40-Yd', val: '5.24s' },
                          { label: '5-10-5', val: '4.71s' },
                          { label: '3-Cone', val: '7.56s' },
                        ].map((m) => (
                          <div
                            key={m.label}
                            className="bg-white border border-slate-200/80 rounded-lg py-1.5 px-1"
                          >
                            <span className="block text-[10px] font-bold uppercase text-[#475569]">
                              {m.label}
                            </span>
                            <span className="block text-sm font-bold text-[#0A192F] font-metric tabular-nums">
                              {m.val}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Existing Film Thumbnail with Play Button */}
                    <div className="rounded-xl overflow-hidden border border-slate-200/80 bg-[#0A192F]">
                      <div className="relative aspect-video">
                        <img
                          src="/images/hubs/film-card-action.webp"
                          alt="Girls flag football highlight film thumbnail"
                          className="w-full h-full object-cover opacity-90"
                          loading="lazy"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0A192F]/80 via-[#0A192F]/20 to-transparent flex items-center justify-center">
                          <span className="w-10 h-10 rounded-full bg-[#00E5FF] text-[#0A192F] flex items-center justify-center shadow-lg">
                            <Play size={16} className="ml-0.5 fill-current" aria-hidden="true" />
                          </span>
                        </div>
                        <div className="absolute bottom-2 left-2.5 right-2.5">
                          <div className="flex items-center justify-between text-[10px] font-bold text-white mb-1">
                            <span>Verified Event Reel</span>
                            <span className="font-metric tabular-nums text-[#00E5FF]">02:14</span>
                          </div>
                          <div className="h-1 w-full bg-white/25 rounded-full overflow-hidden">
                            <div className="h-full w-3/5 bg-[#00E5FF] rounded-full" />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3 Stacked Crisp-White Activity Pills (overlapping right edge on desktop, stacked cleanly on mobile) */}
              <div className="w-full max-w-[320px] mt-4 space-y-2.5 lg:mt-0 lg:w-[238px] lg:absolute lg:right-0 lg:top-1/2 lg:-translate-y-1/2 z-20">
                {OVERLAY_PILLS.map((pill) => {
                  const Icon = pill.icon;
                  return (
                    <div
                      key={pill.id}
                      data-testid="hero-phone-pill"
                      className="bg-white border border-slate-200/90 rounded-xl px-3.5 py-3 shadow-xl flex items-center gap-3 text-left"
                    >
                      <span
                        className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${pill.iconBg}`}
                      >
                        <Icon size={16} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#0A192F] leading-tight truncate">
                          {pill.title}
                        </p>
                        <p className="text-xs font-medium text-[#475569] mt-0.5 truncate font-metric tabular-nums">
                          {pill.sub}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
