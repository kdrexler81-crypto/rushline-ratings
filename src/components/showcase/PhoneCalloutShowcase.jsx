// src/components/showcase/PhoneCalloutShowcase.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { PhoneFrame } from './PhoneFrame';

const CALLOUTS = [
  {
    id: 'evaluate',
    eyebrow: '01 • Complete Recruiting Snapshot',
    label: 'Everything college coaches need to evaluate recruits in one spot',
    detail: 'Grad year, position, GPA, and composite RushLine Score formatted the way college staffs read boards.',
  },
  {
    id: 'metrics',
    eyebrow: '02 • Electronic Laser Gates',
    label: 'Verified laser-timed metrics front and center',
    detail: '40-yard dash, 5-10-5 pro shuttle, and 3-cone L-drill marks locked by verification staff alongside the Verified shield.',
  },
  {
    id: 'film',
    eyebrow: '03 • Watch Tape Instantly',
    label: 'Built-in access to showcase film',
    detail: 'Clean highlight clips and event film sit directly on the athlete card—zero hunting across social links.',
  },
];

export const PhoneCalloutShowcase = () => (
  <section
    id="rushline-phone-showcase"
    data-testid="phone-callout-showcase"
    aria-labelledby="phone-showcase-heading"
    className="w-full bg-[#0A192F] text-white py-16 md:py-24 overflow-x-clip relative border-y border-[#132F4C]"
  >
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(0,229,255,0.10),transparent_55%)]"
    />

    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 relative z-10">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
        {/* LEFT SIDE: DISPLAY HEADLINE + 2-LINE VALUE PROP + CTA + 3 NATIVE REACT CALLOUT LABELS */}
        <div className="lg:col-span-7 space-y-8 min-w-0">
          <div className="max-w-2xl">
            <span className="inline-block text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
              The Mobile Recruiting Card
            </span>
            <h2
              id="phone-showcase-heading"
              className="text-3xl sm:text-4xl md:text-5xl font-bold uppercase tracking-tight text-white font-display mt-2 leading-tight"
            >
              One Verified Profile. Built for Coach Evaluation.
            </h2>
            <p className="text-[15px] sm:text-base text-[#B8C4D0] mt-3 leading-relaxed">
              Synthetic athlete preview showing how RushLine puts laser-verified combine times, academics, and game film into one scannable mobile card.
            </p>
            <div className="mt-6">
              <Link
                to="/signup"
                data-testid="phone-showcase-cta"
                className="min-h-[48px] inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-sm font-bold uppercase tracking-wider text-[#0A192F] shadow-lg transition-colors"
              >
                Get Started Free <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="space-y-5 lg:space-y-6">
            {CALLOUTS.map((callout, idx) => (
              <div
                key={callout.id}
                data-testid="phone-callout-item"
                className="relative flex items-start lg:items-center gap-4"
              >
                {/* Mobile clean hairline left indicator */}
                <div
                  aria-hidden="true"
                  className="lg:hidden flex flex-col items-center pt-1.5 shrink-0"
                >
                  <span className="w-2.5 h-2.5 rounded-full bg-[#00E5FF] ring-4 ring-[#00E5FF]/20" />
                  {idx < CALLOUTS.length - 1 && (
                    <span className="w-px h-14 bg-[#00E5FF]/35 mt-2" />
                  )}
                </div>

                <div className="flex-1 min-w-0 bg-[#132F4C]/65 border border-slate-700/60 rounded-2xl p-5 sm:p-6">
                  <span className="block text-xs font-bold uppercase tracking-[0.18em] text-[#00E5FF] font-metric tabular-nums">
                    {callout.eyebrow}
                  </span>
                  <h3 className="text-xl sm:text-2xl font-bold uppercase tracking-tight text-white font-display mt-1.5 leading-snug">
                    {callout.label}
                  </h3>
                  <p className="text-sm sm:text-[15px] text-[#B8C4D0] mt-2 leading-relaxed">
                    {callout.detail}
                  </p>
                </div>

                {/* Desktop SVG hairline connector pointing right from native React label into phone UI */}
                <svg
                  viewBox="0 0 84 24"
                  fill="none"
                  aria-hidden="true"
                  className="hidden lg:block w-20 h-6 shrink-0 -mr-4"
                >
                  <circle cx="2" cy="12" r="2" fill="#00E5FF" />
                  <line
                    x1="4"
                    y1="12"
                    x2="74"
                    y2="12"
                    stroke="#00E5FF"
                    strokeWidth="1.25"
                    strokeDasharray={idx === 1 ? undefined : '3 3'}
                  />
                  <circle cx="79" cy="12" r="3.5" fill="#00E5FF" />
                  <circle cx="79" cy="12" r="6.5" stroke="#00E5FF" strokeOpacity="0.35" strokeWidth="1" />
                </svg>
              </div>
            ))}
          </div>
        </div>

        {/* RIGHT SIDE: SHARED TILTED 9:19.5 IPHONE MOCKUP */}
        <div className="lg:col-span-5 flex justify-center py-2 lg:py-6">
          <PhoneFrame
            testId="phone-mockup-frame"
            badgeLabel="Sample Card"
            filmLabel="Spring Showcase Reel"
            tilted={true}
          />
        </div>
      </div>
    </div>
  </section>
);
