// src/components/showcase/HeroPhoneShowcase.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Eye, ShieldCheck, MessageSquare } from 'lucide-react';
import { PhoneFrame } from './PhoneFrame';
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
      className="relative w-full bg-[#0A192F] text-white border-y border-[#132F4C] overflow-x-clip py-14 md:py-20"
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
          <div className="lg:col-span-5 space-y-5 min-w-0">
            <span className="inline-block text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
              {eyebrow}
            </span>
            <HeadingTag className="text-4xl sm:text-5xl font-bold uppercase tracking-tight text-white font-display leading-[1.05]">
              {headline}
            </HeadingTag>
            <p className="text-[15px] sm:text-base text-[#B8C4D0] leading-relaxed max-w-xl">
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

          {/* RIGHT COLUMN: SHARED 9:19.5 IPHONE MOCKUP + 3 UNOBSTRUCTING FLOATING STATUS PILLS */}
          <div className="lg:col-span-7 flex flex-col lg:flex-row items-center justify-center lg:justify-end min-w-0">
            <PhoneFrame
              testId="hero-phone-frame"
              badgeLabel="Sample Profile"
              filmLabel="Verified Event Reel"
            />

            {/* 3 Crisp-White Activity Pills: clean side-by-side clearance on desktop (>= lg), stacked below on mobile (< lg) */}
            <div className="mt-4 lg:mt-0 lg:ml-5 flex flex-col gap-2.5 w-full max-w-[310px] lg:w-[244px] shrink-0">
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
    </section>
  );
};
