// src/pages/ForParentsPage.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { usePageMeta } from '../hooks/usePageMeta';
import { useCollegeCount } from '../hooks/useCollegeCount';
import { getSeoForPath } from '../config/seo';
import { AdvisoryCouncilSection } from '../components/AdvisoryCouncilSection';
import { LandscapeProofBand } from '../components/LandscapeProofBand';
import { HubScreenshotFrame } from '../components/hubs/HubScreenshotFrame';
import { FourYearTimelineGraphic } from '../components/hubs/FourYearTimelineGraphic';
import { VerificationBadge } from '../components/VerificationBadge';
import { VERIFIED_BADGE_LABEL, UNVERIFIED_BADGE_LABEL } from '../config/verification';

const buildRealityPoints = (collegeCountLabel) => [
  {
    stat: collegeCountLabel,
    label: 'College Programs Tracked',
    detail: 'NCAA D1–D3, NAIA, NJCAA, and 3C2A schools sponsoring or adding women’s flag football.',
  },
  {
    stat: '$0',
    label: 'To Claim a Profile & Browse',
    detail: `Athlete profiles, the national leaderboard, and the ${collegeCountLabel} school directory are free for families.`,
  },
  {
    stat: '100%',
    label: 'Parent-Moderated Inbox',
    detail: 'No unsupervised direct messages. Parents approve every coach message and athlete reply.',
  },
  {
    stat: '.EDU',
    label: 'Verified Recruiter Access',
    detail: 'New college scout accounts require an official university .edu email and admin approval.',
  },
];

const HYPE_VS_FACTS = [
  {
    topic: 'Recruiting Services & Lists',
    hype: 'High-pressure sales calls promising guaranteed scholarships or charging thousands to list self-reported stats.',
    reality: 'College flag coaches recruit off verified athletic metrics, honest game film, strong GPA, and direct athlete outreach—not paid rankings.',
  },
  {
    topic: 'Speed & Combine Times',
    hype: 'Hand-timed 40-yard dashes from social media that vary by 0.25–0.40 seconds depending on who clicks the thumb.',
    reality: 'Electronic laser gates produce consistent, repeatable numbers that coaches trust across every state and graduation class.',
  },
  {
    topic: 'Safety & Contact Privacy',
    hype: 'Public spreadsheets and open social DMs exposing a minor’s phone number, email, and address to strangers.',
    reality: 'Verified metrics and contact paths stay gated behind login, and every college coach message passes through parent approval first.',
  },
];

const PARENT_GUIDES = [
  {
    tag: 'Compliance & Aid',
    title: 'NCAA / NAIA / NJCAA Eligibility',
    summary: 'Plain-English comparison of eligibility centers, GPA and core-course rules, and athletic vs. academic scholarship pathways.',
    to: '/guides/eligibility',
  },
  {
    tag: 'Year-by-Year Plan',
    title: '4-Year Recruiting Timeline',
    summary: 'What matters in 9th, 10th, 11th, and 12th grade so your family spends money and weekends on the right steps.',
    to: '/guides/recruiting-timeline',
  },
  {
    tag: 'Highlight Video',
    title: 'Recruiting Film Guide',
    summary: 'How to film clean sideline footage and organize a 3-minute reel without hiring an expensive video agency.',
    to: '/guides/film-guide',
  },
  {
    tag: 'Data Integrity',
    title: 'Verification Standards',
    summary: 'How combine stations are timed, how hand-timed marks are adjusted, and why 6th–8th graders use scaled benchmarks.',
    to: '/guides/verification-standards',
  },
];

const buildParentFaqs = (collegeCountLabel) => [
  {
    q: 'How much does RushLine Ratings cost for families?',
    a: `Claiming your daughter’s profile, updating her GPA and highlight links, browsing all ${collegeCountLabel} college programs, and using the parent-moderated inbox are free. Families only pay if they choose to register for an in-person clinic or showcase event.`,
  },
  {
    q: 'How does the platform protect my daughter’s privacy?',
    a: 'Public visitors only see basic profile info (name, position, grad year, photo, and composite score). Full verified drill times, academic data, and direct contact pathways stay gated until login. Only admin-approved .edu coaches can initiate recruiting messages, and parents must approve every inbound and outbound message.',
  },
  {
    q: 'Are there real college scholarships in women’s flag football right now?',
    a: 'Yes—especially in the NAIA, NJCAA, and emerging NCAA D1/D2 programs, where athletic awards frequently stack with academic merit aid. NCAA D3 programs do not offer athletic scholarships, but many provide substantial merit and need-based packages. Strong grades multiply options at every level.',
  },
  {
    q: 'When should we start attending college prospect days or emailing coaches?',
    a: 'In 9th and 10th grade, focus on GPA, multi-sport speed, baseline verified testing, and building clean game film. By the spring of sophomore year and throughout junior year, start emailing target programs and attending specific campus prospect days for schools that fit academically and financially.',
  },
];

const PublicGatedFallback = () => (
  <div className="space-y-3 text-left">
    <div className="flex items-center justify-between pb-2 border-b border-slate-200">
      <div>
        <p className="text-sm font-extrabold text-slate-900">Maya Brooks (Demo)</p>
        <p className="text-xs text-slate-500">WR / DB • Class of 2028</p>
      </div>
      <span className="font-metric text-base font-extrabold text-[#007A99]">8.6</span>
    </div>
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center">
      <p className="text-xs font-extrabold text-slate-900">Verified Metrics &amp; Contact Locked</p>
      <p className="text-[11px] text-slate-500 mt-1">
        Laser-timed splits, clinic history, and guardian contact stay blurred to public visitors.
      </p>
    </div>
  </div>
);

const CoachUnlockedFallback = () => (
  <div className="space-y-3 text-left">
    <div className="flex items-center justify-between pb-2 border-b border-slate-200">
      <div>
        <p className="text-sm font-extrabold text-slate-900">Maya Brooks (Demo)</p>
        <p className="text-xs text-slate-500">WR / DB • Class of 2028 • GPA 3.88</p>
      </div>
      <span className="text-[10px] font-extrabold uppercase tracking-wider bg-[#0A192F] text-white px-2.5 py-1 rounded-lg">
        Message Athlete
      </span>
    </div>
    <div className="grid grid-cols-3 gap-2 text-center">
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-2">
        <span className="block text-[9px] font-bold text-slate-500 uppercase">40-Yd</span>
        <span className="font-metric text-xs font-extrabold text-[#007A99]">5.26s</span>
      </div>
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-2">
        <span className="block text-[9px] font-bold text-slate-500 uppercase">Shuttle</span>
        <span className="font-metric text-xs font-extrabold text-[#007A99]">4.72s</span>
      </div>
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-2">
        <span className="block text-[9px] font-bold text-slate-500 uppercase">L-Drill</span>
        <span className="font-metric text-xs font-extrabold text-slate-900">7.58s</span>
      </div>
    </div>
  </div>
);

export const ForParentsPage = ({ onOpenLogin }) => {
  const { collegeCount, collegeCountLabel } = useCollegeCount();
  usePageMeta(getSeoForPath('/for-parents', collegeCount));
  const realityPoints = buildRealityPoints(collegeCountLabel);
  const parentFaqs = buildParentFaqs(collegeCountLabel);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-white text-[#0A192F] pb-24">
      {/* FULL-BLEED MIDNIGHT NAVY HERO */}
      <section data-testid="for-parents-hero" className="bg-[#0A192F] text-white border-b border-[#132F4C] py-16 md:py-24">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
          <div className="max-w-3xl">
            <span className="block text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
              For Parents &amp; Families • Powered by DNA Athletics
            </span>
            <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold uppercase tracking-tight text-white font-display mt-3 leading-[1.04]">
              Straight Answers on College Girls Flag Football Recruiting
            </h1>
            <p className="text-[15px] sm:text-lg text-[#B8C4D0] mt-4 leading-relaxed max-w-2xl">
              An honest, coach-to-parent breakdown of what actually gets athletes recruited—protecting your time, your budget, and your daughter’s privacy.
            </p>
            <div className="flex flex-wrap items-center gap-4 mt-8">
              <button
                type="button"
                onClick={() => onOpenLogin && onOpenLogin('parent_signup')}
                className="min-h-[48px] px-7 py-3.5 rounded-xl text-sm font-bold uppercase tracking-wider text-[#0A192F] bg-[#00E5FF] hover:bg-[#33ECFF] shadow-md transition-colors inline-flex items-center gap-2"
              >
                Create Parent Account <ArrowRight size={16} />
              </button>
              <Link
                to="/colleges"
                className="min-h-[48px] px-6 py-3.5 rounded-xl bg-[#132F4C] hover:bg-[#132F4C]/80 border border-slate-700/60 text-sm font-bold uppercase tracking-wider text-white inline-flex items-center gap-2 transition-colors"
              >
                Browse {collegeCountLabel} College Programs
              </Link>
            </div>
          </div>

          {/* KEY FACTS BAR */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 md:gap-8 mt-12">
            {realityPoints.map((item) => (
              <div
                key={item.label}
                className="bg-[#132F4C]/90 border border-slate-700/60 rounded-2xl p-6 min-w-0"
              >
                <div className="font-metric tabular-nums text-3xl font-bold text-[#00E5FF]">
                  {item.stat}
                </div>
                <div className="text-sm font-bold uppercase tracking-wider text-white font-display mt-2">
                  {item.label}
                </div>
                <p className="text-sm text-[#B8C4D0] mt-2 leading-relaxed">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* THE LANDSCAPE — 4-CARD PROOF BAND DIRECTLY BELOW HERO */}
      <LandscapeProofBand collegeCount={collegeCount} />

      {/* MAIN CONTENT */}
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16 md:py-24 space-y-20">
        {/* SECTION 1: SIDE-BY-SIDE PRIVACY GATING COMPARISON */}
        <section data-testid="for-parents-privacy-section" aria-labelledby="parent-privacy-comparison-heading" className="space-y-6">
          <div className="max-w-3xl">
            <span className="block text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#059669]">
              Privacy &amp; Safety Built In
            </span>
            <h2
              id="parent-privacy-comparison-heading"
              className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1.5"
            >
              What the Public Sees vs. Verified .edu College Coaches
            </h2>
            <p className="text-sm sm:text-base text-slate-600 mt-2 leading-relaxed">
              Your daughter’s verified drill numbers and family contact pathways are never left open on the public internet. Compare the exact logged-out public view beside the approved `.edu` college coach view below.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <HubScreenshotFrame
              testId="hub-visual-parent-public-gated"
              label="Public Visitor View — Contact & Verified Data Gated"
              badge="Public View"
              src="/images/hubs/parent-public-gated.webp"
              alt="Demo public visitor profile view showing verified laser metrics, clinic history, and guardian contact blurred and locked behind login"
              caption="Logged-out visitors see basic overview info only. Verified laser metrics, clinic history, and contact pathways remain locked."
              fallbackPreview={<PublicGatedFallback />}
            />

            <HubScreenshotFrame
              testId="hub-visual-parent-coach-unlocked"
              label="Verified .edu Coach View"
              badge=".EDU Verified"
              src="/images/hubs/parent-coach-unlocked.webp"
              alt="Demo verified .edu college coach view showing laser-timed speed metrics, scouting notes, awards, and parent-moderated messaging"
              caption="Approved .edu college coaches view full combine metrics and scouting notes—and every message still routes through your parent inbox."
              fallbackPreview={<CoachUnlockedFallback />}
            />
          </div>

          {/* VERIFIED VS ATHLETE SUBMITTED BADGE CLARITY */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-2 max-w-3xl">
              <span className="block text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#007A99]">
                How RushLine Ratings Helps • Transparent Data Labels
              </span>
              <h3 className="text-lg font-extrabold text-slate-900">
                Clear Separation Between {VERIFIED_BADGE_LABEL} and {UNVERIFIED_BADGE_LABEL} Metrics
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Parents can build a free profile right away with {UNVERIFIED_BADGE_LABEL} GPA, film, and baseline info. Once your daughter tests on electronic laser gates at a clinic, her staff-locked combine metrics display the {VERIFIED_BADGE_LABEL} badge so college staffs trust the exact source of every number.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <VerificationBadge isVerified={true} size="md" />
                <span className="text-xs font-semibold text-slate-500">Laser-timed at official clinic</span>
                <span className="text-slate-300">|</span>
                <VerificationBadge isVerified={false} size="md" />
                <span className="text-xs font-semibold text-slate-500">Entered by athlete or family</span>
              </div>
            </div>
            <Link
              to="/guides/verification-standards"
              className="shrink-0 self-start lg:self-center min-h-[44px] px-5 py-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-xs font-extrabold uppercase tracking-wider text-slate-900 inline-flex items-center gap-2 transition-colors"
            >
              Read Verification Standards <ArrowRight size={14} />
            </Link>
          </div>
        </section>

        {/* SECTION 1B: PARENT OVERSIGHT & OUTREACH TOOLS */}
        <section aria-labelledby="parent-platform-tools-heading" className="space-y-10">
          <div className="max-w-3xl">
            <span className="block text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#007A99]">
              How RushLine Ratings Helps Families
            </span>
            <h2
              id="parent-platform-tools-heading"
              className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1.5"
            >
              Built-In Oversight for Messaging, Outreach, School Research &amp; Travel
            </h2>
            <p className="text-sm sm:text-base text-slate-600 mt-2 leading-relaxed">
              Instead of paying thousands for third-party recruiting packages, families get four practical tools that keep communication parent-moderated and spending focused on real college opportunities.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* 1. TWO-WAY COMPLIANCE INBOX */}
            <div className="space-y-3 min-w-0">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-2">
                <span className="block text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#059669]">
                  How RushLine Ratings Helps • Minor Safety
                </span>
                <h3 className="text-lg font-extrabold text-slate-900">
                  Two-Way Compliance Inbox With Parent Approval
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Every message from a verified .edu college coach routes to your Parent Dashboard first. You review and approve both incoming messages and your daughter&apos;s replies—leaving a clear, SafeSport-aligned record.
                </p>
              </div>
              <HubScreenshotFrame
                testId="hub-visual-parent-compliance-inbox"
                label="Two-Way Compliance Inbox"
                badge="Parent-Visible"
                src="/images/hubs/recruiter-compliance-inbox.webp"
                alt="Demo two-way compliance inbox showing active college coach conversations and the parent approval notice before delivery"
                caption="Demo compliance inbox: no unmonitored social DMs or exposed personal phone numbers."
                ctaLabel="Create Parent Account"
                onCtaClick={() => onOpenLogin && onOpenLogin('parent_signup')}
              />
            </div>

            {/* 2. EMAIL COACHES MODAL */}
            <div className="space-y-3 min-w-0">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-2">
                <span className="block text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#007A99]">
                  How RushLine Ratings Helps • Direct Outreach
                </span>
                <h3 className="text-lg font-extrabold text-slate-900">
                  Structured Coach Emails Without Paid Blast Services
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Review your daughter&apos;s coach outreach before it goes out. The Email Coaches modal formats verified laser times, GPA, highlight film, and her profile link into a clean message sent from your own email app.
                </p>
              </div>
              <HubScreenshotFrame
                testId="hub-visual-parent-email-coaches"
                label="Email Coaches Modal"
                badge="Family Controlled"
                src="/images/hubs/feature-email-coaches.webp"
                alt="Demo Email Coaches modal showing an auto-filled recruiting email with Maya Brooks verified combine metrics, GPA, highlight film, and profile link"
                caption="Demo coach email preview (fictional athlete and school): open directly in Gmail, Outlook, Yahoo, or Apple Mail."
                ctaLabel="Open College Directory"
                ctaTo="/colleges"
              />
            </div>

            {/* 3. COLLEGE DIRECTORY (VARSITY VS CLUB) */}
            <div className="space-y-3 min-w-0">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-2">
                <span className="block text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#007A99]">
                  How RushLine Ratings Helps • Cost &amp; Program Clarity
                </span>
                <h3 className="text-lg font-extrabold text-slate-900">
                  Separate Varsity Programs From Club Teams Up Front
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Filter all {collegeCountLabel} programs by NCAA D1–D3, NAIA, NJCAA, 3C2A, or Club status so your family knows whether a school offers varsity support and scholarships before scheduling visits.
                </p>
              </div>
              <HubScreenshotFrame
                testId="hub-visual-parent-college-directory"
                label="College Directory — Varsity vs. Club Filter"
                badge={`${collegeCountLabel} Programs`}
                src="/images/hubs/feature-college-directory.webp"
                alt="Demo College Directory showing Varsity and Club program filters across NCAA D1, D2, D3, NAIA, NJCAA, 3C2A, and Club teams"
                caption="Demo directory view (fictional schools): verify division, varsity vs. club status, and recruiting questionnaires."
                ctaLabel="Filter College Programs"
                ctaTo="/colleges"
              />
            </div>

            {/* 4. EVENTS TAB */}
            <div className="space-y-3 min-w-0">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-2">
                <span className="block text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#007A99]">
                  How RushLine Ratings Helps • Travel Budget Planning
                </span>
                <h3 className="text-lg font-extrabold text-slate-900">
                  Compare Official Verification Clinics &amp; Campus Prospect Days
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Filter upcoming camps by state, division, grade range, and posted price so you spend travel weekends on schools your daughter actually wants to attend—not overpriced national showcases.
                </p>
              </div>
              <HubScreenshotFrame
                testId="hub-visual-parent-events"
                label="Events & Prospect Days Tab"
                badge="Transparent Cost"
                src="/images/hubs/feature-events-calendar.webp"
                alt="Demo Events calendar showing upcoming RushLine Verification Clinics and NCAA/NAIA college prospect days with dates, locations, grade ranges, and prices"
                caption="Demo events calendar (fictional dates): official registration links with automatic past-event cleanup."
                ctaLabel="View Upcoming Events"
                ctaTo="/events"
              />
            </div>
          </div>
        </section>

        {/* SECTION 2: 4-YEAR TIMELINE VISUAL */}
        <section aria-labelledby="parent-timeline-heading" className="space-y-5">
          <div className="max-w-3xl">
            <span className="block text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#007A99]">
              When Things Actually Happen
            </span>
            <h2
              id="parent-timeline-heading"
              className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1.5"
            >
              The 4-Year Recruiting Timeline at a Glance
            </h2>
            <p className="text-sm sm:text-base text-slate-600 mt-2 leading-relaxed">
              Save your travel budget and weekend schedule by matching each grade to the right milestone.
            </p>
          </div>
          <FourYearTimelineGraphic />
        </section>

        {/* SECTION 3: PROTECTING FAMILIES FROM HYPE */}
        <section aria-labelledby="parent-reality-heading">
          <div className="max-w-2xl mb-6">
            <span className="block text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#007A99]">
              Cost, Safety &amp; Data Clarity
            </span>
            <h2
              id="parent-reality-heading"
              className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1.5"
            >
              How Verified Data Protects Families From Recruiting Hype
            </h2>
            <p className="text-sm sm:text-base text-slate-600 mt-2 leading-relaxed">
              You do not need a four-figure recruiting package to get noticed in women’s flag football. You need transparent benchmarks, safe communication, and a clear school list.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="hidden md:grid md:grid-cols-12 bg-slate-50 border-b border-slate-200 px-6 py-3 text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              <div className="col-span-3">Recruiting Area</div>
              <div className="col-span-4">What to Watch Out For</div>
              <div className="col-span-5">The RushLine Ratings Standard</div>
            </div>
            <div className="divide-y divide-slate-200">
              {HYPE_VS_FACTS.map((row) => (
                <div
                  key={row.topic}
                  className="px-5 sm:px-6 py-5 grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-5 items-start"
                >
                  <div className="md:col-span-3 text-sm font-extrabold text-slate-900">
                    {row.topic}
                  </div>
                  <div className="md:col-span-4 text-sm text-slate-600 leading-relaxed">
                    <span className="md:hidden block text-[10px] font-extrabold uppercase tracking-wider text-rose-600 mb-1">
                      What to Watch Out For
                    </span>
                    {row.hype}
                  </div>
                  <div className="md:col-span-5 text-sm text-slate-800 font-medium leading-relaxed">
                    <span className="md:hidden block text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 mb-1">
                      The RushLine Standard
                    </span>
                    {row.reality}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 4: ADVISORY COUNCIL MODULE (PARENTS VARIANT) */}
        <AdvisoryCouncilSection variant="parents" />

        {/* SECTION 5: ESSENTIAL GUIDES */}
        <section aria-labelledby="parent-guides-heading">
          <div className="max-w-2xl mb-6">
            <span className="block text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#007A99]">
              Family Reference Library
            </span>
            <h2
              id="parent-guides-heading"
              className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1.5"
            >
              Recruiting Guides Written in Plain English
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 md:gap-8">
            {PARENT_GUIDES.map((guide) => (
              <Link
                key={guide.to}
                to={guide.to}
                className="group bg-white border border-slate-200/80 hover:border-[#007A99] rounded-2xl p-6 md:p-8 flex flex-col justify-between transition-colors"
              >
                <div>
                  <span className="inline-block text-xs font-bold uppercase tracking-wider text-[#007A99] bg-[#F8FAFC] border border-slate-200/80 px-3 py-1 rounded-lg mb-4">
                    {guide.tag}
                  </span>
                  <h3 className="text-xl font-bold text-[#0A192F] font-display uppercase group-hover:text-[#007A99] transition-colors">
                    {guide.title}
                  </h3>
                  <p className="text-sm sm:text-[15px] text-[#475569] mt-2.5 leading-relaxed">
                    {guide.summary}
                  </p>
                </div>
                <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-bold uppercase tracking-wider text-[#007A99]">
                  Read Guide <ArrowRight size={15} />
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* SECTION 6: PARENT FAQ */}
        <section aria-labelledby="parent-faq-heading">
          <div className="max-w-2xl mb-8">
            <span className="block text-xs font-bold uppercase tracking-[0.2em] text-[#007A99]">
              Parent Questions
            </span>
            <h2
              id="parent-faq-heading"
              className="text-3xl sm:text-4xl font-bold tracking-tight text-[#0A192F] font-display uppercase mt-2"
            >
              Parent FAQ
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
            {parentFaqs.map((item) => (
              <div
                key={item.q}
                className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-6 md:p-8"
              >
                <h3 className="text-lg font-bold text-[#0A192F] font-display uppercase leading-snug">
                  {item.q}
                </h3>
                <p className="text-sm sm:text-[15px] text-[#475569] mt-3 leading-relaxed">
                  {item.a}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* BOTTOM CTA */}
        <section className="bg-[#0A192F] text-white border border-slate-700/60 rounded-2xl p-6 md:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="max-w-2xl">
            <span className="block text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
              Family Portal Access
            </span>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white font-display uppercase mt-2">
              Set Up Your Parent Account or Review Upcoming Events
            </h2>
            <p className="text-sm sm:text-[15px] text-[#B8C4D0] mt-2.5 leading-relaxed">
              Use your family access code to oversee your daughter’s profile, monitor verified college coach views, and moderate every recruiting message.
            </p>
          </div>
          <div className="flex flex-wrap gap-3.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenLogin && onOpenLogin('parent_signup')}
              className="min-h-[46px] px-6 py-3 rounded-xl text-sm font-bold uppercase tracking-wider text-[#0A192F] bg-[#00E5FF] hover:bg-[#33ECFF] transition-colors inline-flex items-center gap-2"
            >
              Create Parent Account <ArrowRight size={15} />
            </button>
            <Link
              to="/events"
              className="min-h-[46px] px-6 py-3 rounded-xl bg-[#132F4C] hover:bg-[#132F4C]/80 border border-slate-700/60 text-sm font-bold uppercase tracking-wider text-white inline-flex items-center gap-2 transition-colors"
            >
              View Upcoming Events
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
};
