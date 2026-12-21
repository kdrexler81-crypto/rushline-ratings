// src/components/showcase/WhyJoinRushLineBand.jsx
import React from 'react';
import { ArrowDown } from 'lucide-react';
import { useCollegeCount } from '../../hooks/useCollegeCount';

const VerifiedMetricsIcon = () => (
  <svg
    viewBox="0 0 48 48"
    fill="none"
    aria-hidden="true"
    className="w-12 h-12"
  >
    <rect x="2" y="2" width="44" height="44" rx="12" fill="#0A192F" />
    <circle cx="24" cy="25" r="11" stroke="#00E5FF" strokeWidth="2.5" />
    <path d="M20 11H28" stroke="#00E5FF" strokeWidth="2.5" strokeLinecap="round" />
    <path d="M24 25L30 20" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
    <circle cx="24" cy="25" r="2.25" fill="#00E5FF" />
  </svg>
);

const CollegeProgramsIcon = () => (
  <svg
    viewBox="0 0 48 48"
    fill="none"
    aria-hidden="true"
    className="w-12 h-12"
  >
    <rect x="2" y="2" width="44" height="44" rx="12" fill="#0A192F" />
    <path d="M12 20L24 13L36 20H12Z" stroke="#00E5FF" strokeWidth="2.4" strokeLinejoin="round" />
    <path d="M16 24V33M24 24V33M32 24V33" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" />
    <path d="M12 35H36" stroke="#00E5FF" strokeWidth="2.4" strokeLinecap="round" />
  </svg>
);

const ParentSafetyIcon = () => (
  <svg
    viewBox="0 0 48 48"
    fill="none"
    aria-hidden="true"
    className="w-12 h-12"
  >
    <rect x="2" y="2" width="44" height="44" rx="12" fill="#0A192F" />
    <path
      d="M24 11L35 15.5V23.5C35 30.2 30.3 35.4 24 37.5C17.7 35.4 13 30.2 13 23.5V15.5L24 11Z"
      stroke="#00E5FF"
      strokeWidth="2.4"
      strokeLinejoin="round"
    />
    <path
      d="M19.5 24.5L22.5 27.5L29 21"
      stroke="#FFFFFF"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const buildPillars = (collegeCountLabel) => [
  {
    id: 'verified-metrics',
    title: 'Verified Metrics',
    icon: VerifiedMetricsIcon,
    copy: 'Every combine 40-yard dash, 5-10-5 shuttle, and 3-cone mark is captured on electronic laser gates—giving college flag staffs numbers they trust without guesswork.',
    href: '#rushline-phone-showcase',
  },
  {
    id: 'college-programs',
    title: `${collegeCountLabel} College Programs`,
    icon: CollegeProgramsIcon,
    copy: 'Filter NCAA D1–D3, NAIA, NJCAA, and 3C2A women’s flag programs by region, division, and GPA fit so your family reaches the right staffs faster.',
    href: '#dream-school-card',
  },
  {
    id: 'parent-safety',
    title: 'Parent-Gated Safety',
    icon: ParentSafetyIcon,
    copy: 'Public profiles never expose phone numbers or personal contact info. Verified .edu college coaches connect only through a parent-approved recruiting inbox.',
    href: '#maximize-efforts-card',
  },
];

export const WhyJoinRushLineBand = () => {
  const { collegeCountLabel } = useCollegeCount();
  const pillars = buildPillars(collegeCountLabel);

  return (
  <section
    data-testid="why-join-band"
    aria-labelledby="why-join-heading"
    className="w-full bg-[#F8FAFC] border-y border-slate-200/80 py-16 md:py-24"
  >
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
      <div className="text-center max-w-2xl mx-auto mb-12 md:mb-16">
        <span className="inline-block text-xs font-bold uppercase tracking-[0.2em] text-[#007A99]">
          Built for Flag Football Families &amp; Staffs
        </span>
        <h2
          id="why-join-heading"
          className="text-3xl sm:text-4xl md:text-5xl font-bold uppercase tracking-tight text-[#0A192F] font-display mt-2 leading-tight"
        >
          Why Join RushLine Ratings?
        </h2>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-12">
        {pillars.map((item) => {
          const IconComponent = item.icon;
          return (
            <div
              key={item.id}
              data-testid={`why-join-col-${item.id}`}
              className="bg-white border border-slate-200/80 rounded-2xl p-6 md:p-8 flex flex-col justify-between shadow-2xs"
            >
              <div>
                <div className="mb-6">
                  <IconComponent />
                </div>
                <h3 className="text-2xl font-bold uppercase tracking-tight text-[#0A192F] font-display">
                  {item.title}
                </h3>
                <p className="text-[15px] text-[#475569] leading-relaxed mt-3">
                  {item.copy}
                </p>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100">
                <a
                  href={item.href}
                  className="inline-flex items-center gap-1.5 text-sm font-bold uppercase tracking-wider text-[#007A99] hover:text-[#0A192F] transition-colors"
                >
                  Learn more <ArrowDown size={15} aria-hidden="true" />
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  </section>
  );
};
