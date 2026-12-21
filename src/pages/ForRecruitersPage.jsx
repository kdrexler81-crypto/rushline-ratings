// src/pages/ForRecruitersPage.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { usePageMeta } from '../hooks/usePageMeta';
import { useCollegeCount } from '../hooks/useCollegeCount';
import { getSeoForPath } from '../config/seo';
import { AdvisoryCouncilSection } from '../components/AdvisoryCouncilSection';
import { HubScreenshotFrame } from '../components/hubs/HubScreenshotFrame';

const buildRecruiterCapabilities = (collegeCountLabel) => [
  {
    code: '01',
    title: 'Laser-Timed Verified Measurables',
    body: 'Filter prospects by verified 5-10-5 shuttle, 3-cone L-drill, 40-yard dash, and staff-graded clinic drills. Hand-timed entries carry standardized adjustments so your board stays apples-to-apples.',
  },
  {
    code: '02',
    title: `National Context Across ${collegeCountLabel} Programs`,
    body: 'Evaluate high school (Grades 9–12) and middle school (Grades 6–8) talent pools side-by-side with position-weighted RushLine Scores, graduation class, state, and GPA filters.',
  },
  {
    code: '03',
    title: 'Two-Way Compliance Inbox',
    body: 'Message prospective student-athletes with documented parent moderation. Every inbound and outbound thread passes through the guardian account so communication stays SafeSport-aligned.',
  },
  {
    code: '04',
    title: 'Recruiting Boards & Side-by-Side Compare',
    body: 'Organize targets into Priority, Interested, and Pass lists, compare up to four prospects on one screen, and post your campus prospect days on the national Events calendar at zero cost.',
  },
];

const buildEduFlow = (collegeCountLabel) => [
  {
    step: 'Step 1',
    title: 'Register With Your .edu Email',
    detail: `Create a scout account using your official university .edu address and claim your exact college program from our ${collegeCountLabel} school directory.`,
  },
  {
    step: 'Step 2',
    title: 'Fast Staff Verification',
    detail: 'RushLine Ratings administrators verify active coaching staff credentials before activating full database access—keeping athlete contact details secure.',
  },
  {
    step: 'Step 3',
    title: 'Scout, Compare & Connect',
    detail: 'View full combine breakdowns, GPA, Hudl film, Instagram Reels, recruiting boards, and the parent-moderated two-way inbox.',
  },
];

const RECRUITER_FAQS = [
  {
    q: 'Why does recruiter registration require a .edu email address?',
    a: 'Requiring an official .edu domain and admin approval ensures that only legitimate college coaching staffs can view gated athlete metrics and initiate contact through the parent-moderated inbox.',
  },
  {
    q: 'What does recruiter access cost for college programs?',
    a: 'Scout accounts for verified college coaching staffs are free. Posting your campus prospect day or ID camp to the national Events calendar is also free.',
  },
  {
    q: 'How are combine times verified and scored?',
    a: 'Verification staff record electronic laser-timed 40-yard, 5-10-5 shuttle, and 3-cone marks alongside positional skill reps. Measurables account for 70–75% of the RushLine Score and clinic drills 25–30%. Max Speed is displayed separately for scouting context and excluded from the composite score.',
  },
  {
    q: 'How does the two-way compliance inbox work?',
    a: 'When your staff sends a message to a prospect, her parent or guardian reviews and approves the thread first. Any reply drafted by the athlete is also parent-approved before delivery, creating a clean, documented communication trail.',
  },
];

const RecruiterLeaderboardFallback = () => (
  <div className="space-y-2 text-left text-xs">
    <div className="grid grid-cols-4 font-extrabold uppercase tracking-wider text-slate-500 pb-2 border-b border-slate-200">
      <span>Athlete</span>
      <span>RushLine</span>
      <span>Shuttle</span>
      <span>GPA</span>
    </div>
    {[
      { name: 'Elena Carter (QB)', score: '8.9', shuttle: '4.68s', gpa: '3.95' },
      { name: 'Maya Brooks (WR)', score: '8.6', shuttle: '4.72s', gpa: '3.88' },
      { name: 'Jordan Hayes (RUSH)', score: '8.4', shuttle: '4.76s', gpa: '3.72' },
    ].map((row) => (
      <div key={row.name} className="grid grid-cols-4 py-1.5 border-b border-slate-100 items-center">
        <span className="font-bold text-slate-900 truncate pr-2">{row.name}</span>
        <span className="font-metric font-extrabold text-[#007A99]">{row.score}</span>
        <span className="font-metric text-slate-700">{row.shuttle}</span>
        <span className="font-metric text-slate-700">{row.gpa}</span>
      </div>
    ))}
  </div>
);

const ComplianceInboxFallback = () => (
  <div className="space-y-2.5 text-left text-xs">
    <div className="flex items-center justify-between pb-2 border-b border-slate-200">
      <span className="font-extrabold text-slate-900">Maya Brooks • WR • Class of 2028</span>
      <span className="font-metric font-extrabold text-[#007A99]">8.6</span>
    </div>
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-slate-700 leading-relaxed">
      Compliance Engine Active: outbound college coach messages route through the athlete’s Parent/Guardian Dashboard for approval before delivery.
    </div>
  </div>
);

export const ForRecruitersPage = ({ onOpenLogin }) => {
  const { collegeCount, collegeCountLabel } = useCollegeCount();
  usePageMeta(getSeoForPath('/for-recruiters', collegeCount));
  const recruiterCapabilities = buildRecruiterCapabilities(collegeCountLabel);
  const eduFlow = buildEduFlow(collegeCountLabel);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-white text-[#0A192F] pb-24">
      {/* FULL-BLEED MIDNIGHT NAVY HERO */}
      <section className="bg-[#0A192F] text-white border-b border-[#132F4C] py-16 md:py-24">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
          <div className="max-w-3xl">
            <span className="block text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
              For College Recruiters &amp; Staffs • Powered by DNA Athletics
            </span>
            <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold uppercase tracking-tight text-white font-display mt-3 leading-[1.04]">
              Verified Speed, Agility, and Film—Built for College Flag Staffs
            </h1>
            <p className="text-[15px] sm:text-lg text-[#B8C4D0] mt-4 leading-relaxed max-w-2xl">
              Laser-timed combine data, position-weighted RushLine Scores, film, and a parent-moderated compliance inbox—free for verified .edu college staffs.
            </p>
            <div className="flex flex-wrap items-center gap-4 mt-8">
              <button
                type="button"
                onClick={() => onOpenLogin && onOpenLogin('recruiter_signup')}
                className="min-h-[48px] px-7 py-3.5 rounded-xl text-sm font-bold uppercase tracking-wider text-[#0A192F] bg-[#00E5FF] hover:bg-[#33ECFF] shadow-md transition-colors inline-flex items-center gap-2"
              >
                Request .edu Scout Access <ArrowRight size={16} />
              </button>
              <button
                type="button"
                onClick={() => onOpenLogin && onOpenLogin('recruiter_login')}
                className="min-h-[48px] px-6 py-3.5 rounded-xl bg-[#132F4C] hover:bg-[#132F4C]/80 border border-slate-700/60 text-sm font-bold uppercase tracking-wider text-white transition-colors"
              >
                Scout Sign In
              </button>
              <Link
                to="/guides/verification-standards"
                className="min-h-[48px] px-4 py-3 text-sm font-bold uppercase tracking-wider text-[#00E5FF] hover:underline inline-flex items-center gap-1.5"
              >
                Review Verification Standards <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* MAIN CONTENT */}
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16 md:py-24 space-y-20">
        {/* SECTION 1: ALTERNATING SPLIT — TEXT LEFT, RECRUITER LEADERBOARD RIGHT */}
        <section aria-labelledby="recruiter-tools-heading" className="space-y-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-5 space-y-4 min-w-0">
              <span className="block text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#007A99]">
                Verified Prospect Database
              </span>
              <h2
                id="recruiter-tools-heading"
                className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 leading-tight"
              >
                Filter Verified Speed, Agility, and GPA in Seconds
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Sort the national pool by position, graduation year, state, minimum RushLine Score, GPA, and exact laser-timed thresholds. Export your filtered shortlist to CSV or drag prospects straight onto your Priority, Interested, and Pass boards.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {recruiterCapabilities.slice(0, 2).map((item) => (
                  <div key={item.code} className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                    <span className="font-metric text-[11px] font-bold text-[#007A99]">{item.code}</span>
                    <h3 className="text-sm font-extrabold text-slate-900 mt-1">{item.title}</h3>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{item.body}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7 min-w-0">
              <HubScreenshotFrame
                testId="hub-visual-recruiter-leaderboard"
                label="Recruiter Leaderboard"
                badge="Verified Database"
                src="/images/hubs/recruiter-leaderboard.webp"
                alt="Demo college recruiter database showing advanced metric sliders and a sortable table of verified girls flag football prospects with RushLine Scores, 40-yard dash, shuttle, max speed, and GPA"
                caption="Demo scout database (fictional prospects): filter by laser-timed marks, RushLine Score, position, graduation class, state, and GPA."
                fallbackPreview={<RecruiterLeaderboardFallback />}
              />
            </div>
          </div>

          {/* ALTERNATING SPLIT 2 — COMPLIANCE INBOX LEFT, WORKFLOW RIGHT */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-7 lg:order-1 order-2 min-w-0">
              <HubScreenshotFrame
                testId="hub-visual-recruiter-compliance-inbox"
                label="Compliance Inbox"
                badge="Parent-Moderated"
                src="/images/hubs/recruiter-compliance-inbox.webp"
                alt="Demo two-way recruiter compliance inbox showing active prospect conversations and the parent approval compliance engine notice"
                caption="Demo compliance inbox: verified .edu staffs initiate outreach inside a documented, parent-moderated thread."
                fallbackPreview={<ComplianceInboxFallback />}
              />
            </div>

            <div className="lg:col-span-5 lg:order-2 order-1 space-y-4 min-w-0">
              <span className="block text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#007A99]">
                Two-Way Compliance Inbox
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 leading-tight">
                Direct Outreach With Parent Moderation Built In
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Keep recruiting communication clean, transparent, and compliant. When your staff messages a prospect, her parent or guardian reviews and approves the conversation before delivery—eliminating unmonitored direct messages.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {recruiterCapabilities.slice(2, 4).map((item) => (
                  <div key={item.code} className="bg-slate-50 border border-slate-200 rounded-xl p-4">
                    <span className="font-metric text-[11px] font-bold text-[#007A99]">{item.code}</span>
                    <h3 className="text-sm font-extrabold text-slate-900 mt-1">{item.title}</h3>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{item.body}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2: .EDU ACCESS FLOW */}
        <section aria-labelledby="edu-access-heading">
          <div className="max-w-2xl mb-6">
            <span className="block text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#007A99]">
              Account Verification
            </span>
            <h2
              id="edu-access-heading"
              className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1.5"
            >
              How .edu Recruiter Access Works
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
            {eduFlow.map((item) => (
              <div
                key={item.step}
                className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-6 md:p-8"
              >
                <span className="font-metric tabular-nums text-xs font-bold uppercase tracking-wider text-[#007A99]">
                  {item.step}
                </span>
                <h3 className="text-xl font-bold text-[#0A192F] font-display uppercase mt-2">
                  {item.title}
                </h3>
                <p className="text-sm sm:text-[15px] text-[#475569] mt-2.5 leading-relaxed">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 3: ADVISORY COUNCIL MODULE (RECRUITERS VARIANT) */}
        <AdvisoryCouncilSection variant="recruiters" />

        {/* SECTION 4: QUICK STAFF RESOURCES */}
        <section aria-labelledby="recruiter-resources-heading">
          <div className="max-w-2xl mb-6">
            <span className="block text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#007A99]">
              Documentation &amp; Tools
            </span>
            <h2
              id="recruiter-resources-heading"
              className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1.5"
            >
              Standards, Directory &amp; Prospect Days
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <Link
              to="/guides/verification-standards"
              className="group bg-white border border-slate-200 hover:border-[#007A99] rounded-2xl p-6 transition-colors"
            >
              <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider text-[#007A99] bg-slate-100 border border-[#B8C4D0] px-2.5 py-0.5 rounded-md mb-3">
                Methodology
              </span>
              <h3 className="text-lg font-extrabold text-slate-900 group-hover:text-[#007A99] transition-colors">
                Verification Standards
              </h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Full breakdown of laser-timed weighting, clinic drill percentages, hand-timing penalties, and profile auditing.
              </p>
              <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#007A99]">
                Read Standards <ArrowRight size={14} />
              </span>
            </Link>

            <Link
              to="/events"
              className="group bg-white border border-slate-200 hover:border-[#007A99] rounded-2xl p-6 transition-colors"
            >
              <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider text-[#007A99] bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-md mb-3">
                Free Listing
              </span>
              <h3 className="text-lg font-extrabold text-slate-900 group-hover:text-[#007A99] transition-colors">
                Post Your Campus Prospect Day
              </h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                List your NCAA, NAIA, or NJCAA ID camp on the national Events calendar where families filter by state and division.
              </p>
              <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#007A99]">
                Open Events Calendar <ArrowRight size={14} />
              </span>
            </Link>

            <Link
              to="/colleges"
              className="group bg-white border border-slate-200 hover:border-[#007A99] rounded-2xl p-6 transition-colors"
            >
              <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider text-slate-700 bg-slate-100 border border-slate-200 px-2.5 py-0.5 rounded-md mb-3">
                {collegeCountLabel} Schools
              </span>
              <h3 className="text-lg font-extrabold text-slate-900 group-hover:text-[#007A99] transition-colors">
                Verify Your Program Listing
              </h3>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">
                Confirm your school’s division, head coach contact, and recruiting details in the national College Directory.
              </p>
              <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#007A99]">
                View College Directory <ArrowRight size={14} />
              </span>
            </Link>
          </div>
        </section>

        {/* SECTION 5: RECRUITER FAQ */}
        <section aria-labelledby="recruiter-faq-heading">
          <div className="max-w-2xl mb-6">
            <span className="block text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#007A99]">
              Staff Questions
            </span>
            <h2
              id="recruiter-faq-heading"
              className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1.5"
            >
              Recruiter FAQ
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {RECRUITER_FAQS.map((item) => (
              <div
                key={item.q}
                className="bg-slate-50 border border-slate-200 rounded-2xl p-6"
              >
                <h3 className="text-base font-extrabold text-slate-900 leading-snug">
                  {item.q}
                </h3>
                <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">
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
              Free .edu Scout Account
            </span>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white font-display uppercase mt-2">
              Claim Your Program and Start Evaluating Verified Prospects
            </h2>
            <p className="text-sm sm:text-[15px] text-[#B8C4D0] mt-2.5 leading-relaxed">
              Register with your university .edu email in under two minutes. Questions about staff access or data standards? Email{' '}
              <a href="mailto:support@rushlineratings.com" className="font-bold text-[#00E5FF] hover:underline">
                support@rushlineratings.com
              </a>.
            </p>
          </div>
          <div className="flex flex-wrap gap-3.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenLogin && onOpenLogin('recruiter_signup')}
              className="min-h-[46px] px-6 py-3 rounded-xl text-sm font-bold uppercase tracking-wider text-[#0A192F] bg-[#00E5FF] hover:bg-[#33ECFF] transition-colors inline-flex items-center gap-2"
            >
              Request .edu Access <ArrowRight size={15} />
            </button>
            <button
              type="button"
              onClick={() => onOpenLogin && onOpenLogin('recruiter_login')}
              className="min-h-[46px] px-6 py-3 rounded-xl bg-[#132F4C] hover:bg-[#132F4C]/80 border border-slate-700/60 text-sm font-bold uppercase tracking-wider text-white transition-colors"
            >
              Sign In
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
