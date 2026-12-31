// src/components/HeroSlideshow.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useCollegeCount } from '../hooks/useCollegeCount';

export const HeroSlideshow = () => {
  const { collegeCountLabel } = useCollegeCount();
  return (
    <section
      data-testid="homepage-hero"
      className="relative w-full py-6 sm:py-8 lg:py-10 flex items-center overflow-hidden bg-[#0A192F] border-b border-[#132F4C]"
    >
      {/* Static RushLine Branded Background (text-free WebP) */}
      <img
        data-testid="homepage-hero-bg"
        src="/images/brand/hero-bg.webp"
        alt=""
        aria-hidden="true"
        width={1600}
        height={760}
        sizes="100vw"
        loading="eager"
        fetchPriority="high"
        className="absolute inset-0 z-0 w-full h-full object-cover object-center select-none pointer-events-none"
      />

      {/* Subtle Midnight Navy Scrim for WCAG AA Foreground Contrast */}
      <div
        aria-hidden="true"
        className="absolute inset-0 z-[1] bg-gradient-to-b from-[#06101F]/65 via-[#0A192F]/45 to-[#06101F]/80"
      />

      {/* Centered Hero Logo Lockup, Subscript, Tagline & CTAs */}
      <div className="relative z-10 max-w-[1600px] mx-auto px-4 sm:px-6 flex flex-col items-center justify-center text-center">
        {/* Width-First Commanding Logo + Tight Subscript Lockup */}
        <div className="flex flex-col items-center">
          <h1 className="m-0 p-0 leading-none">
            <span className="sr-only">
              RushLine Ratings — Girls Flag Football Rankings &amp; College Recruiting
            </span>
            <img
              data-testid="hero-brand-logo"
              src="/images/brand/logo-dark.webp?v=2"
              alt="RushLine Ratings"
              width={2116}
              height={549}
              sizes="(max-width: 640px) 88vw, (max-width: 768px) 520px, 680px"
              loading="eager"
              fetchPriority="high"
              className="block w-[88vw] max-w-[350px] sm:w-[520px] sm:max-w-[92vw] md:w-[620px] lg:w-[680px] h-auto select-none"
            />
          </h1>
          <p
            data-testid="hero-subscript"
            className="mt-2 sm:mt-2.5 text-xs sm:text-sm font-medium tracking-wider uppercase text-cyan-300/90"
          >
            Powered by DNA Athletics
          </p>
        </div>

        {/* Deliberately Separated Narrower Tagline */}
        <p
          data-testid="hero-tagline"
          className="mt-3 sm:mt-3.5 text-sm sm:text-lg font-medium text-slate-100 max-w-[310px] sm:max-w-xl leading-snug"
        >
          The Standard for Verified Flag Football Rankings &amp; Recruiting.
        </p>

        {/* Primary Action Buttons */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 sm:gap-4 mt-4 sm:mt-5 w-full max-w-xs sm:max-w-none sm:w-auto">
          <Link
            to="/signup?role=athlete"
            data-testid="hero-cta-signup"
            className="min-h-[44px] w-full sm:w-auto justify-center px-6 py-2.5 sm:py-3 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-sm font-bold uppercase tracking-wider text-[#0A192F] inline-flex items-center gap-2 transition-colors shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
          >
            Create Free Profile <ArrowRight size={15} aria-hidden="true" />
          </Link>

          <Link
            to="/colleges"
            data-testid="hero-cta-colleges"
            className="min-h-[44px] w-full sm:w-auto justify-center px-6 py-2.5 sm:py-3 rounded-xl bg-[#132F4C]/90 hover:bg-[#132F4C] backdrop-blur-md border border-slate-700/60 hover:border-[#00E5FF]/60 text-white text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
          >
            Browse {collegeCountLabel} Colleges
          </Link>
        </div>

        {/* Compact Verification Microcopy */}
        <p
          data-testid="hero-cta-subcopy"
          className="mt-2.5 text-xs sm:text-sm font-medium text-[#B8C4D0] max-w-md leading-snug"
        >
          Free Athlete Submitted profiles live today &middot; Earn RushLine Verified status at any combine
        </p>
      </div>
    </section>
  );
};
