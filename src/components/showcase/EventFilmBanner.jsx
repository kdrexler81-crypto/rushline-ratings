// src/components/showcase/EventFilmBanner.jsx
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

export const EventFilmBanner = ({ onSeeEvents, ctaLabel = 'See Events' }) => {
  const navigate = useNavigate();

  const handleAction = () => {
    if (typeof onSeeEvents === 'function') {
      onSeeEvents();
      return;
    }
    navigate('/events');
  };

  return (
    <section
      data-testid="event-film-banner"
      aria-labelledby="event-film-banner-heading"
      className="relative w-full rounded-2xl overflow-hidden border border-slate-700/60 bg-[#0A192F] shadow-lg"
    >
      {/* Full-bleed atmospheric girls' flag football sideline photo tinted toward cool navy/cyan */}
      <img
        src="/images/hubs/events-sideline-banner.webp"
        alt="Girls flag football athletes on the sideline under stadium lights"
        className="absolute inset-0 w-full h-full object-cover object-center"
        loading="lazy"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-[#0A192F]/90 via-[#0A192F]/55 to-[#007A99]/25"
      />

      {/* Foreground crisp white rectangular card overlapping the left half */}
      <div className="relative z-10 px-4 sm:px-8 md:px-12 py-12 sm:py-16 md:py-20">
        <div className="max-w-xl bg-white rounded-2xl p-6 sm:p-8 md:p-10 shadow-2xl border border-slate-200/80">
          <span className="inline-block text-xs font-bold uppercase tracking-[0.2em] text-[#007A99]">
            RushLine Verified Events
          </span>
          <h2
            id="event-film-banner-heading"
            className="text-3xl sm:text-4xl font-bold uppercase tracking-tight text-[#0A192F] font-display mt-2 leading-[1.06]"
          >
            ACCESS TO VERIFIED EVENT FILM &amp; COMBINES
          </h2>
          <p className="text-[15px] sm:text-base text-[#475569] mt-3.5 leading-relaxed">
            Skip unverified showcase hype and wasted travel weekends. Every RushLine Verified combine records electronic laser-timed splits and clean game film that college staffs can trust—synced straight to your daughter’s profile.
          </p>
          <div className="mt-6">
            <button
              type="button"
              onClick={handleAction}
              className="min-h-[48px] inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-sm font-bold uppercase tracking-wider shadow-md transition-colors"
            >
              {ctaLabel} <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
