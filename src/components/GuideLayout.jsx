// src/components/GuideLayout.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { usePageMeta } from '../hooks/usePageMeta';
import { getSeoForPath } from '../config/seo';

export const ALL_GUIDES = [
  {
    slug: 'recruiting-timeline',
    path: '/guides/recruiting-timeline',
    title: '4-Year Recruiting Timeline',
    shortDesc: '9th–12th grade milestones for academics, testing, film, and outreach.',
  },
  {
    slug: 'film-guide',
    path: '/guides/film-guide',
    title: 'Recruiting Film Guide',
    shortDesc: 'Reel length, camera angles, clip order, and what coaches actually grade.',
  },
  {
    slug: 'eligibility',
    path: '/guides/eligibility',
    title: 'NCAA / NAIA / NJCAA Eligibility',
    shortDesc: 'Plain-English comparison of divisions, GPA baselines, and aid paths.',
  },
  {
    slug: 'verification-standards',
    path: '/guides/verification-standards',
    title: 'Verification Standards',
    shortDesc: 'Laser timing vs. clinic drills, middle school scaling, and auditing.',
  },
];

export const GuideLayout = ({
  currentSlug,
  metaTitle,
  metaDescription,
  eyebrow,
  title,
  lead,
  readTime,
  audience,
  sections = [],
  hubCta,
  children,
}) => {
  const guideSeo = getSeoForPath(`/guides/${currentSlug}`);
  usePageMeta({
    ...guideSeo,
    title: metaTitle || guideSeo.title,
    description: metaDescription || guideSeo.description,
    canonicalPath: `/guides/${currentSlug}`,
  });

  const otherGuides = ALL_GUIDES.filter((g) => g.slug !== currentSlug);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-white text-[#0A192F] pb-24">
      {/* FULL-BLEED MIDNIGHT NAVY GUIDE HEADER + BREADCRUMB */}
      <section className="bg-[#0A192F] text-white border-b border-[#132F4C] py-16 md:py-24">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
          <nav
            aria-label="Breadcrumb"
            className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#B8C4D0] mb-5"
          >
            <Link to="/" className="hover:text-[#00E5FF] transition-colors">
              Home
            </Link>
            <ChevronRight size={14} className="text-slate-500 shrink-0" />
            <Link
              to={hubCta?.to || '/for-parents'}
              className="hover:text-[#00E5FF] transition-colors"
            >
              {hubCta?.breadcrumbLabel || 'Recruiting Guides'}
            </Link>
            <ChevronRight size={14} className="text-slate-500 shrink-0" />
            <span className="text-white font-bold">{title}</span>
          </nav>

          <div className="max-w-3xl">
            <span className="block text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
              {eyebrow}
            </span>
            <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold uppercase tracking-tight text-white font-display mt-3 leading-[1.04]">
              {title}
            </h1>
            <p className="text-[15px] sm:text-lg text-[#B8C4D0] mt-4 leading-relaxed">
              {lead}
            </p>
            <div className="flex flex-wrap items-center gap-3 mt-6 text-sm font-semibold text-[#B8C4D0]">
              {audience && (
                <span className="bg-[#132F4C] border border-slate-700/60 px-3.5 py-1.5 rounded-xl text-white">
                  Audience: {audience}
                </span>
              )}
              {readTime && (
                <span className="font-metric tabular-nums bg-[#132F4C] border border-slate-700/60 px-3.5 py-1.5 rounded-xl text-[#00E5FF]">
                  {readTime}
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* BODY + JUMP ANCHORS */}
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16 md:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* JUMP-TO-SECTION NAV */}
          <aside className="lg:col-span-4 xl:col-span-3 lg:sticky lg:top-32 space-y-6 min-w-0">
            {sections.length > 0 && (
              <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-6">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#475569] mb-4">
                  On This Page
                </p>
                <ol className="space-y-2.5">
                  {sections.map((sec, idx) => (
                    <li key={sec.id}>
                      <a
                        href={`#${sec.id}`}
                        className="flex items-start gap-2.5 text-sm font-semibold text-[#0A192F] hover:text-[#007A99] transition-colors leading-snug"
                      >
                        <span className="font-metric tabular-nums text-xs font-bold text-[#007A99] pt-0.5 shrink-0">
                          0{idx + 1}
                        </span>
                        <span>{sec.label}</span>
                      </a>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            {hubCta && (
              <div className="bg-white border border-slate-200/80 rounded-2xl p-6 space-y-3.5">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#007A99]">
                  {hubCta.kicker || 'Next Step'}
                </p>
                <p className="text-lg font-bold text-[#0A192F] font-display uppercase leading-snug">
                  {hubCta.title}
                </p>
                <p className="text-sm text-[#475569] leading-relaxed">
                  {hubCta.body}
                </p>
                <Link
                  to={hubCta.to}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-white text-sm font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {hubCta.buttonLabel} <ArrowRight size={15} />
                </Link>
              </div>
            )}
          </aside>

          {/* MAIN ARTICLE */}
          <article className="lg:col-span-8 xl:col-span-9 min-w-0 space-y-14">
            {children}

            {/* CONTEXTUAL BOTTOM CTA BACK TO ROLE HUB */}
            {hubCta && (
              <section className="bg-[#0A192F] text-white border border-slate-700/60 rounded-2xl p-6 md:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                <div className="max-w-xl">
                  <span className="block text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
                    {hubCta.kicker || 'Continue Exploring'}
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-white font-display uppercase mt-1.5">
                    {hubCta.title}
                  </h2>
                  <p className="text-sm sm:text-[15px] text-[#B8C4D0] mt-2 leading-relaxed">
                    {hubCta.body}
                  </p>
                </div>
                <div className="flex flex-wrap gap-3 shrink-0">
                  <Link
                    to={hubCta.to}
                    className="min-h-[46px] px-6 py-3 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2 transition-colors"
                  >
                    {hubCta.buttonLabel} <ArrowRight size={15} />
                  </Link>
                  {hubCta.secondaryTo && (
                    <Link
                      to={hubCta.secondaryTo}
                      className="min-h-[46px] px-6 py-3 rounded-xl bg-[#132F4C] hover:bg-[#132F4C]/80 border border-slate-700/60 text-white text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2 transition-colors"
                    >
                      {hubCta.secondaryLabel}
                    </Link>
                  )}
                </div>
              </section>
            )}

            {/* OTHER RECRUITING GUIDES */}
            <section className="pt-6 border-t border-slate-200/80">
              <h2 className="text-2xl font-bold text-[#0A192F] font-display uppercase mb-6">
                More Girls Flag Football Recruiting Guides
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                {otherGuides.map((guide) => (
                  <Link
                    key={guide.slug}
                    to={guide.path}
                    className="group bg-white border border-slate-200/80 hover:border-[#007A99] rounded-2xl p-6 flex flex-col justify-between transition-colors"
                  >
                    <div>
                      <h3 className="text-lg font-bold text-[#0A192F] font-display uppercase group-hover:text-[#007A99] transition-colors">
                        {guide.title}
                      </h3>
                      <p className="text-sm text-[#475569] mt-2 leading-relaxed">
                        {guide.shortDesc}
                      </p>
                    </div>
                    <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-bold uppercase tracking-wider text-[#007A99]">
                      Read Guide <ArrowRight size={14} />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          </article>
        </div>
      </div>
    </div>
  );
};
