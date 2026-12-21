// src/components/AdvisoryCouncilSection.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import {
  ADVISORY_COUNCIL_MEMBERS,
  ADVISORY_COUNCIL_META,
} from '../data/advisoryCouncil';

const VARIANT_COPY = {
  homepage: {
    eyebrow: 'College Coach Oversight',
    heading: 'Founding College Coach Advisory Council',
    lead: 'RushLine Ratings (powered by DNA Athletics) is built to match how college staffs actually evaluate athletes. Our Founding Advisory Council brings sitting NAIA and NCAA head coaches into the room to review testing protocols, film expectations, and family communication standards.',
    footerNote: 'Founding NAIA and NCAA coach announcements roll out as each seat completes onboarding.',
    ctaLabel: 'See How Verification Works',
    ctaTo: '/guides/verification-standards',
  },
  parents: {
    eyebrow: 'Why Families Can Trust the Standard',
    heading: 'Recruiting Standards Reviewed With College Coaches',
    lead: 'Parents should not have to guess which numbers or highlight clips college coaches care about. The Founding College Coach Advisory Council keeps our combine metrics, film guidelines, and parent-moderated inbox aligned with active NAIA and NCAA staffs.',
    footerNote: 'No pay-to-play rankings. Every published standard is designed around real college recruiting boards.',
    ctaLabel: 'Read Verification Standards',
    ctaTo: '/guides/verification-standards',
  },
  recruiters: {
    eyebrow: 'Peer Validation for College Staffs',
    heading: 'Shaped Alongside NAIA & NCAA Head Coaches',
    lead: 'Recruiting tools only save your staff time when the underlying measurements hold up on campus. Our Founding Advisory Council advises on laser-timing rules, positional drills, and compliant parent-approved outreach across NCAA and NAIA divisions.',
    footerNote: 'Sitting NAIA or NCAA head coach interested in advising on national girls flag standards?',
    ctaLabel: 'Inquire About a Founding Seat',
    ctaMailto: `mailto:${ADVISORY_COUNCIL_META.contactEmail}?subject=Founding%20College%20Coach%20Advisory%20Council%20Inquiry`,
  },
};

const getDivisionBadgeClass = (division) => {
  switch (division) {
    case 'NCAA D1':
      return 'bg-slate-100 text-[#007A99] border-[#B8C4D0]';
    case 'NAIA':
      return 'bg-rose-50 text-[#007A99] border-rose-200';
    case 'NCAA D2':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
};

export const AdvisoryCouncilSection = ({ variant = 'homepage' }) => {
  const copy = VARIANT_COPY[variant] || VARIANT_COPY.homepage;
  const isCompact = variant === 'homepage';

  return (
    <section
      data-testid="advisory-council-section"
      data-variant={variant}
      aria-labelledby={`advisory-council-heading-${variant}`}
      className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-6 md:p-10"
    >
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-slate-200/80">
        <div className="max-w-3xl min-w-0">
          <span className="block text-xs font-bold uppercase tracking-[0.2em] text-[#007A99]">
            {copy.eyebrow}
          </span>
          <h2
            id={`advisory-council-heading-${variant}`}
            className="text-3xl sm:text-4xl font-bold tracking-tight text-[#0A192F] font-display uppercase mt-2 leading-tight"
          >
            {copy.heading}
          </h2>
          <p className="text-[15px] sm:text-base text-[#475569] mt-3 leading-relaxed">
            {copy.lead}
          </p>
        </div>

        <div className="shrink-0">
          {copy.ctaMailto ? (
            <a
              href={copy.ctaMailto}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white hover:bg-[#0A192F] hover:text-white border border-slate-200/80 text-sm font-bold uppercase tracking-wider text-[#0A192F] transition-colors"
            >
              {copy.ctaLabel} <ArrowRight size={15} className="text-[#007A99]" />
            </a>
          ) : (
            <Link
              to={copy.ctaTo}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-white hover:bg-[#0A192F] hover:text-white border border-slate-200/80 text-sm font-bold uppercase tracking-wider text-[#0A192F] transition-colors"
            >
              {copy.ctaLabel} <ArrowRight size={15} className="text-[#007A99]" />
            </Link>
          )}
        </div>
      </div>

      {/* Mandate strip for non-compact variants */}
      {!isCompact && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-8">
          {ADVISORY_COUNCIL_META.mandate.map((item, idx) => (
            <div
              key={item}
              className="bg-white border border-slate-200/80 rounded-2xl p-6 flex items-start gap-3"
            >
              <span className="font-metric tabular-nums text-sm font-bold text-[#007A99] pt-0.5 shrink-0">
                0{idx + 1}
              </span>
              <p className="text-sm font-medium text-[#0A192F] leading-relaxed">{item}</p>
            </div>
          ))}
        </div>
      )}

      {/* Council Member Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 md:gap-8 mt-8">
        {ADVISORY_COUNCIL_MEMBERS.map((member) => {
          const isPlaceholder = member.status === 'founding_placeholder';
          return (
            <article
              key={member.id}
              className="bg-white border border-slate-200/80 rounded-2xl p-6 flex flex-col justify-between gap-5 min-w-0"
            >
              <div>
                <div className="flex items-start justify-between gap-3 mb-5">
                  {/* Crisp typographic monogram badge — zero heavy image assets */}
                  <div
                    className="w-12 h-12 rounded-xl bg-[#0A192F] text-[#00E5FF] font-metric text-sm font-bold flex items-center justify-center tracking-wider shrink-0"
                    aria-hidden="true"
                  >
                    {member.monogram}
                  </div>
                  <div className="flex flex-col items-end gap-1 min-w-0">
                    <span
                      className={`text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md border ${getDivisionBadgeClass(
                        member.division
                      )}`}
                    >
                      {member.division}
                    </span>
                    {isPlaceholder && (
                      <span className="text-xs font-medium text-[#475569]">
                        Founding Seat • Pending Bio
                      </span>
                    )}
                  </div>
                </div>

                <h3 className="text-xl font-bold text-[#0A192F] font-display uppercase leading-snug">
                  {member.name}
                </h3>
                <p className="text-sm font-semibold text-[#0A192F] mt-1">{member.title}</p>
                <p className="text-sm text-[#475569] mt-0.5">{member.school}</p>

                <div className="mt-4 pt-4 border-t border-slate-200/80">
                  <span className="block text-xs font-bold uppercase tracking-wider text-[#475569]">
                    Advisory Focus
                  </span>
                  <p className="text-sm font-semibold text-[#0A192F] mt-1 leading-snug">
                    {member.focusArea}
                  </p>
                </div>
              </div>

              {!isCompact && (
                <p className="text-sm text-[#475569] leading-relaxed bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-4">
                  {member.quote}
                </p>
              )}
            </article>
          );
        })}
      </div>

      <div className="mt-6 pt-5 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-[#475569]">
        <p>{copy.footerNote}</p>
        <a
          href={`mailto:${ADVISORY_COUNCIL_META.contactEmail}?subject=Advisory%20Council%20Inquiry`}
          className="font-bold text-[#007A99] hover:underline whitespace-nowrap"
        >
          {ADVISORY_COUNCIL_META.contactEmail}
        </a>
      </div>
    </section>
  );
};
