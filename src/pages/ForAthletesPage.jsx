// src/pages/ForAthletesPage.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { usePageMeta } from '../hooks/usePageMeta';
import { getSeoForPath } from '../config/seo';
import { HubScreenshotFrame } from '../components/hubs/HubScreenshotFrame';
import { ScoringWeightVisual } from '../components/hubs/ScoringWeightVisual';
import { VerificationBadge } from '../components/VerificationBadge';
import { VERIFIED_BADGE_LABEL, UNVERIFIED_BADGE_LABEL } from '../config/verification';

const VERIFIED_METRICS = [
  {
    metric: '5-10-5 Pro Shuttle',
    standard: 'Electronic laser gates',
    why: 'Shows short-area change of direction—the single most tested trait on a flag field.',
  },
  {
    metric: '3-Cone L-Drill',
    standard: 'Electronic laser gates',
    why: 'Measures hip fluidity, bend, and deceleration in tight coverage or route breaks.',
  },
  {
    metric: '40-Yard Dash',
    standard: 'Electronic laser gates',
    why: 'Gives college staffs a verified straight-line speed benchmark across regions.',
  },
  {
    metric: 'Clinic Skill Stations',
    standard: 'Staff-graded reps',
    why: 'Evaluates flag pulling, catching consistency, and quarterback throwing accuracy.',
  },
  {
    metric: 'Max Speed (10m Fly)',
    standard: 'Display-only metric',
    why: 'Shown on your profile for top-end speed context without distorting your composite RushLine Score.',
  },
];

const THREE_STEPS = [
  {
    num: '01',
    title: 'Record Verified Numbers',
    body: 'Attend a RushLine Verification Event or approved DNA Athletics combine. Electronic timing gates capture your 40-yard dash, 5-10-5 shuttle, and 3-cone L-drill alongside staff-graded skill reps.',
  },
  {
    num: '02',
    title: 'Claim Your Athlete Profile',
    body: 'Use your family access code to activate your account. Your verified testing metrics stay staff-locked for credibility, while you update your GPA, Hudl film, Instagram Reels, and season stats anytime.',
  },
  {
    num: '03',
    title: 'Get Seen by College Staffs',
    body: 'Share one clean recruiting link with coaches across 320+ NCAA, NAIA, and NJCAA programs. Track verified .edu coach views and reply through your parent-moderated inbox.',
  },
];

const ATHLETE_GUIDES = [
  {
    tag: 'Planning',
    title: '4-Year Recruiting Timeline',
    summary: 'Grade-by-grade milestones from 9th through 12th grade for GPA, combine testing, highlight film, and coach outreach.',
    to: '/guides/recruiting-timeline',
  },
  {
    tag: 'Film',
    title: 'Recruiting Film Guide',
    summary: 'Exact reel length, camera angles, and position-by-position clip order that college flag coaches expect to see.',
    to: '/guides/film-guide',
  },
  {
    tag: 'Testing',
    title: 'Verification Standards',
    summary: 'How laser timing, clinic drills (25–30%), timed measurables (70–75%), and middle school scaling work.',
    to: '/guides/verification-standards',
  },
];

const ATHLETE_FAQS = [
  {
    q: 'Do I need a verified combine before college coaches will take my email seriously?',
    a: 'Game film comes first, but verified numbers back up what coaches see on tape. When a college coach reviews 200 emails from different states, laser-timed shuttle and 40-yard marks prove your speed is real and not a generous stopwatch estimate.',
  },
  {
    q: 'What if I am in 6th, 7th, or 8th grade?',
    a: 'Middle school athletes compete on a dedicated Middle School Leaderboard (Grades 6–8) with developmental benchmarks scaled to their grade level. You can track your year-over-year progress long before high school recruiting begins.',
  },
  {
    q: 'Can I edit my own GPA, highlight links, and bio after claiming my profile?',
    a: 'Yes. Once your family claims your profile, you can update your photo, GPA, Hudl links, playable Instagram Reels, and season stats whenever they change. Only verified combine scores remain locked by verification staff so recruiters trust the data.',
  },
  {
    q: 'Who can see my full combine times and contact information?',
    a: 'Public visitors only see your name, position, graduation year, basic overview, and RushLine Score. Verified drill breakdowns, academic details, and coach contact paths stay locked behind account login—and college coach messages require parent approval.',
  },
];

const AthleteProfileFallback = () => (
  <div className="space-y-3 text-left">
    <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200">
      <div>
        <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
          RushLine Verified Prospect
        </span>
        <p className="text-base font-extrabold text-slate-900 mt-1">Maya Brooks (Demo)</p>
        <p className="text-xs text-slate-500">WR / DB • Class of 2028 • GPA 3.88</p>
      </div>
      <div className="text-right bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
        <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-400">RushLine Score</span>
        <span className="font-metric text-xl font-extrabold text-[#007A99]">8.6</span>
      </div>
    </div>
    <div className="grid grid-cols-3 gap-2">
      {[
        { label: '40-Yd Laser', val: '5.26s' },
        { label: '5-10-5 Laser', val: '4.72s' },
        { label: 'L-Drill Laser', val: '7.58s' },
      ].map((m) => (
        <div key={m.label} className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-center">
          <span className="block text-[10px] font-bold uppercase text-slate-500">{m.label}</span>
          <span className="font-metric text-sm font-extrabold text-[#007A99]">{m.val}</span>
        </div>
      ))}
    </div>
  </div>
);

export const ForAthletesPage = ({ onOpenLogin }) => {
  usePageMeta(getSeoForPath('/for-athletes'));

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-white text-[#0A192F] pb-24">
      {/* FULL-BLEED MIDNIGHT NAVY HERO */}
      <section className="bg-[#0A192F] text-white border-b border-[#132F4C] py-16 md:py-24">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
          <div className="max-w-3xl">
            <span className="block text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
              For Athletes • Powered by DNA Athletics
            </span>
            <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold uppercase tracking-tight text-white font-display mt-3 leading-[1.04]">
              Verified Numbers College Flag Coaches Actually Trust
            </h1>
            <p className="text-[15px] sm:text-lg text-[#B8C4D0] mt-4 leading-relaxed max-w-2xl">
              Every athlete says she is fast—laser-timed combine marks and clean game film prove it. Put your verified times, RushLine Score, academics, and highlights in one link built for college flag recruiting.
            </p>
            <div className="flex flex-wrap items-center gap-4 mt-8">
              <button
                type="button"
                onClick={() => onOpenLogin && onOpenLogin('athlete_signup')}
                className="min-h-[48px] px-7 py-3.5 rounded-xl text-sm font-bold uppercase tracking-wider text-[#0A192F] bg-[#00E5FF] hover:bg-[#33ECFF] shadow-md transition-colors inline-flex items-center gap-2"
              >
                Claim Your Athlete Profile <ArrowRight size={16} />
              </button>
              <Link
                to="/events"
                className="min-h-[48px] px-6 py-3.5 rounded-xl bg-[#132F4C] hover:bg-[#132F4C]/80 border border-slate-700/60 text-sm font-bold uppercase tracking-wider text-white inline-flex items-center gap-2 transition-colors"
              >
                Find a Verification Event
              </Link>
              <Link
                to="/"
                className="min-h-[48px] px-4 py-3 text-sm font-bold uppercase tracking-wider text-[#00E5FF] hover:underline inline-flex items-center gap-1.5"
              >
                View National Leaderboard <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* MAIN CONTENT */}
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16 md:py-24 space-y-20">
        {/* SECTION 1: ALTERNATING SPLIT — TEXT LEFT, PROFILE SCREENSHOT RIGHT */}
        <section aria-labelledby="athlete-steps-heading" className="space-y-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-5 space-y-4 min-w-0">
              <span className="block text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#007A99]">
                Your Verified Recruiting Card
              </span>
              <h2
                id="athlete-steps-heading"
                className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 leading-tight"
              >
                One Verified Link for Times, Film, and Academics
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Coaches evaluate dozens of prospects in a single sitting. Instead of burying your numbers across social bios and emails, your RushLine profile displays staff-locked laser splits right beside your GPA, clinic history, and highlight links.
              </p>
              <ul className="space-y-2 text-sm text-slate-700 pt-1">
                <li className="flex items-start gap-2.5">
                  <span className="font-metric text-xs font-bold text-[#007A99] pt-0.5">01</span>
                  <span>Electronic laser badges verify each timed combine station.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-metric text-xs font-bold text-[#007A99] pt-0.5">02</span>
                  <span>Best verified marks carry forward automatically across events.</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="font-metric text-xs font-bold text-[#007A99] pt-0.5">03</span>
                  <span>Update your GPA, Hudl tape, and Instagram Reels anytime.</span>
                </li>
              </ul>
            </div>

            <div className="lg:col-span-7 min-w-0">
              <HubScreenshotFrame
                testId="hub-visual-athlete-profile"
                label="Verified Athlete Profile"
                badge={VERIFIED_BADGE_LABEL}
                src="/images/hubs/athlete-profile-verified.webp"
                alt="Demo verified RushLine Ratings athlete profile showing laser-timed 40-yard dash, 5-10-5 shuttle, L-drill, catching percentage, flag pull percentage, and clinic history"
                caption="Demo profile (fictional athlete): electronic laser-timed splits stay staff-locked while athletes keep academics, awards, and film updated."
                ctaLabel="Claim Athlete Profile"
                onCtaClick={() => onOpenLogin && onOpenLogin('athlete_signup')}
                fallbackPreview={<AthleteProfileFallback />}
              />
            </div>
          </div>

          {/* 3-STEP WORKFLOW ROW */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
            {THREE_STEPS.map((step) => (
              <div
                key={step.num}
                className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-6 md:p-8 flex flex-col justify-between"
              >
                <div>
                  <span className="inline-block font-metric tabular-nums text-xs font-bold text-[#007A99] bg-white border border-slate-200/80 px-3 py-1 rounded-lg mb-4">
                    STEP {step.num}
                  </span>
                  <h3 className="text-xl font-bold text-[#0A192F] font-display uppercase leading-snug">
                    {step.title}
                  </h3>
                  <p className="text-sm sm:text-[15px] text-[#475569] mt-3 leading-relaxed">
                    {step.body}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 2: ALTERNATING SPLIT — SCORING WEIGHT DIAGRAM LEFT, STATION BREAKDOWN RIGHT */}
        <section aria-labelledby="athlete-metrics-heading">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            <div className="lg:col-span-6 min-w-0">
              <ScoringWeightVisual />
            </div>

            <div className="lg:col-span-6 space-y-5 min-w-0">
              <div>
                <span className="block text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#007A99]">
                  Combine Standards
                </span>
                <h2
                  id="athlete-metrics-heading"
                  className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1.5"
                >
                  What Gets Tested on Clinic Day
                </h2>
                <p className="text-sm sm:text-base text-slate-600 mt-2 leading-relaxed">
                  Every station has a clear purpose on a college recruiting board. Timed measurables drive <span className="font-metric font-bold text-slate-900">70–75%</span> of your RushLine Score, and clinic drills contribute <span className="font-metric font-bold text-slate-900">25–30%</span>.
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden divide-y divide-slate-200">
                {VERIFIED_METRICS.map((row) => (
                  <div key={row.metric} className="px-5 py-4 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-sm text-slate-900">{row.metric}</span>
                      <span className="font-metric text-[11px] font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
                        {row.standard}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                      {row.why}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 2B: PLATFORM WORKSPACE SHOWCASE FOR ATHLETES */}
        <section aria-labelledby="athlete-platform-tools-heading" className="space-y-12">
          <div className="max-w-3xl">
            <span className="block text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#007A99]">
              How RushLine Ratings Helps
            </span>
            <h2
              id="athlete-platform-tools-heading"
              className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1.5"
            >
              Every Tool You Need From First Combine to College Commitment
            </h2>
            <p className="text-sm sm:text-base text-slate-600 mt-2 leading-relaxed">
              Your athlete account connects verified testing directly to 320+ college programs, pre-written coach outreach, live .edu coach view analytics, shareable social graphics, and the national Events calendar.
            </p>
            <div className="mt-4 inline-flex flex-wrap items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
                Profile Badges:
              </span>
              <VerificationBadge isVerified={true} />
              <span className="text-xs text-slate-500">vs.</span>
              <VerificationBadge isVerified={false} />
              <span className="text-xs text-slate-600">
                ({VERIFIED_BADGE_LABEL} marks are laser-timed by staff; {UNVERIFIED_BADGE_LABEL} fields are updated by your family.)
              </span>
            </div>
          </div>

          {/* 1. EMAIL COACHES MODAL + COLLEGE DIRECTORY */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <div className="space-y-3 min-w-0">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-2">
                <span className="block text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#007A99]">
                  How RushLine Ratings Helps • Coach Outreach
                </span>
                <h3 className="text-lg font-extrabold text-slate-900">
                  Email Coaches With Verified Times &amp; Film Pre-Filled
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Click any school in the directory to launch the Email Coaches modal. It pulls your laser-timed 40-yard dash, 5-10-5 shuttle, GPA, RushLine Score, Hudl link, and verified profile URL directly into Gmail, Outlook, Yahoo, or Apple Mail.
                </p>
              </div>
              <HubScreenshotFrame
                testId="hub-visual-athlete-email-coaches"
                label="Email Coaches Modal"
                badge="1-Click Outreach"
                src="/images/hubs/feature-email-coaches.webp"
                alt="Demo RushLine Ratings Email Coaches modal showing an auto-filled recruiting email with Maya Brooks verified laser times, GPA, Hudl film link, and verified profile URL"
                caption="Demo outreach preview (fictional athlete and college): send from your own email address with zero paid blast services."
                ctaLabel="Open College Directory"
                ctaTo="/colleges"
              />
            </div>

            <div className="space-y-3 min-w-0">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-2">
                <span className="block text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#007A99]">
                  How RushLine Ratings Helps • School Research
                </span>
                <h3 className="text-lg font-extrabold text-slate-900">
                  Filter 320+ College Flag Programs by Division &amp; State
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Narrow NCAA D1–D3, NAIA, NJCAA, 3C2A, and Club programs by state, active recruiting status, and live recruiting questionnaires—then save your top 20–30 target schools in one place.
                </p>
              </div>
              <HubScreenshotFrame
                testId="hub-visual-athlete-college-directory"
                label="College Directory Filters"
                badge="320+ Programs"
                src="/images/hubs/feature-college-directory.webp"
                alt="Demo RushLine Ratings College Directory showing division filter pills for NCAA D1, D2, D3, NAIA, NJCAA, 3C2A, and Club alongside Varsity and Club program cards"
                caption="Demo directory cards (fictional schools): filter Varsity vs. Club programs, check roster needs, and open questionnaires."
                ctaLabel="Browse College Directory"
                ctaTo="/colleges"
              />
            </div>
          </div>

          {/* 2. ANALYTICS & 4-YEAR ROADMAP */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <div className="space-y-3 min-w-0">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-2">
                <span className="block text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#007A99]">
                  How RushLine Ratings Helps • Recruiting Analytics
                </span>
                <h3 className="text-lg font-extrabold text-slate-900">
                  See Which Verified .edu Coaches Viewed Your Profile
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Stop guessing whether coaches opened your link. The Analytics tab tracks 14-day .edu recruiter activity, distinct college programs visiting your profile, and lets you follow up directly.
                </p>
              </div>
              <HubScreenshotFrame
                testId="hub-visual-athlete-analytics"
                label="Profile Analytics Tab"
                badge=".EDU Radar"
                src="/images/hubs/feature-analytics-tab.webp"
                alt="Demo RushLine Ratings Analytics tab showing 14-day verified .edu college coach activity chart, total profile views, and list of visiting college staffs"
                caption="Demo analytics view (fictional schools): monitor real .edu recruiter traffic and pitch interested staffs back."
                ctaLabel="Create Athlete Profile"
                onCtaClick={() => onOpenLogin && onOpenLogin('athlete_signup')}
              />
            </div>

            <div className="space-y-3 min-w-0">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-2">
                <span className="block text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#059669]">
                  How RushLine Ratings Helps • 4-Year Roadmap
                </span>
                <h3 className="text-lg font-extrabold text-slate-900">
                  Follow a Grade-by-Grade Recruiting Checklist
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Keep 9th through 12th grade simple. Your Roadmap tab tracks profile setup, laser combine benchmarks, highlight film, target school lists, and NCAA/NAIA registration in order.
                </p>
              </div>
              <HubScreenshotFrame
                testId="hub-visual-athlete-roadmap"
                label="4-Year Recruiting Roadmap Tab"
                badge="Grades 9–12"
                src="/images/hubs/feature-roadmap-tab.webp"
                alt="Demo RushLine Ratings 4-Year Recruiting Roadmap tab showing completion progress bar and grade-by-grade recruiting milestones from 9th through 12th grade"
                caption="Demo roadmap checklist: stay on schedule for testing, film, eligibility registration, and prospect days."
                ctaLabel="Read 4-Year Timeline"
                ctaTo="/guides/recruiting-timeline"
              />
            </div>
          </div>

          {/* 3. SOCIAL BIO TOOLKIT + EVENTS TAB */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <div className="space-y-3 min-w-0">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-2">
                <span className="block text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#007A99]">
                  How RushLine Ratings Helps • Social Bio Toolkit
                </span>
                <h3 className="text-lg font-extrabold text-slate-900">
                  Turn Instagram &amp; X Into a Clean Coach Landing Strip
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Copy a ready-to-paste Instagram and X bio linking straight to your verified profile, and export verified combine stat graphics for Stories and posts without hiring a designer.
                </p>
              </div>
              <HubScreenshotFrame
                testId="hub-visual-athlete-social-toolkit"
                label="Social Bio Toolkit & Shareable Graphics"
                badge="IG & X Ready"
                src="/images/hubs/feature-social-bio-toolkit.webp"
                alt="Demo RushLine Ratings Social Bio Toolkit showing a copy-paste Instagram recruiting bio with verified profile link beside a shareable verified stat graphic card"
                caption="Demo toolkit preview (fictional athlete): put your class year, position, GPA, verified metrics, and film link in one tap."
                ctaLabel="Claim Profile for Toolkit"
                onCtaClick={() => onOpenLogin && onOpenLogin('athlete_signup')}
              />
            </div>

            <div className="space-y-3 min-w-0">
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-5 space-y-2">
                <span className="block text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#007A99]">
                  How RushLine Ratings Helps • Events Calendar
                </span>
                <h3 className="text-lg font-extrabold text-slate-900">
                  Find Verification Clinics &amp; College Prospect Days
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Filter upcoming RushLine laser verification clinics and college-hosted ID camps by state and division. Expired dates drop off automatically so every listing is current.
                </p>
              </div>
              <HubScreenshotFrame
                testId="hub-visual-athlete-events"
                label="Events & Prospect Days Calendar"
                badge="Updated Weekly"
                src="/images/hubs/feature-events-calendar.webp"
                alt="Demo RushLine Ratings Events calendar showing upcoming RushLine Verification Clinics and NCAA/NAIA campus prospect days with state and division filters"
                caption="Demo events calendar (fictional upcoming dates): compare clinic costs, grade ranges, and direct registration links."
                ctaLabel="View Verification Clinics"
                ctaTo="/events"
              />
            </div>
          </div>
        </section>

        {/* SECTION 3: GUIDES FOR ATHLETES */}
        <section aria-labelledby="athlete-guides-heading">
          <div className="max-w-2xl mb-6">
            <span className="block text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#007A99]">
              Recruiting Playbook
            </span>
            <h2
              id="athlete-guides-heading"
              className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1.5"
            >
              Start With the Guides Every Prospect Needs
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
            {ATHLETE_GUIDES.map((guide) => (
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

        {/* SECTION 4: ATHLETE FAQ */}
        <section aria-labelledby="athlete-faq-heading">
          <div className="max-w-2xl mb-8">
            <span className="block text-xs font-bold uppercase tracking-[0.2em] text-[#007A99]">
              Common Questions
            </span>
            <h2
              id="athlete-faq-heading"
              className="text-3xl sm:text-4xl font-bold tracking-tight text-[#0A192F] font-display uppercase mt-2"
            >
              Athlete FAQ
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
            {ATHLETE_FAQS.map((item) => (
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
              Ready to Build Your Profile?
            </span>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-white font-display uppercase mt-2">
              Claim Your Profile or Sign Up for an Upcoming Event
            </h2>
            <p className="text-sm sm:text-[15px] text-[#B8C4D0] mt-2.5 leading-relaxed">
              Already attended a RushLine or DNA Athletics verification clinic? Grab your family access code and sign in now. Need verified times first? Check the national Events calendar.
            </p>
          </div>
          <div className="flex flex-wrap gap-3.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenLogin && onOpenLogin('athlete_signup')}
              className="min-h-[46px] px-6 py-3 rounded-xl text-sm font-bold uppercase tracking-wider text-[#0A192F] bg-[#00E5FF] hover:bg-[#33ECFF] transition-colors inline-flex items-center gap-2"
            >
              Claim Profile <ArrowRight size={15} />
            </button>
            <Link
              to="/events"
              className="min-h-[46px] px-6 py-3 rounded-xl bg-[#132F4C] hover:bg-[#132F4C]/80 border border-slate-700/60 text-sm font-bold uppercase tracking-wider text-white inline-flex items-center gap-2 transition-colors"
            >
              Browse Events
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
};
