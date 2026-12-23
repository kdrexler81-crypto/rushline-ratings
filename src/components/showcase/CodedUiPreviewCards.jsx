// src/components/showcase/CodedUiPreviewCards.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import {
  Search, X, CheckCircle2, Play, ArrowRight,
  Clock, Send, Eye, MessageSquare
} from 'lucide-react';
import { AthleteAvatar } from '../AthleteAvatar';
import { useCollegeCount } from '../../hooks/useCollegeCount';

const buildDreamSchoolBullets = (collegeCountLabel) => [
  `Filter ${collegeCountLabel} NCAA, NAIA, NJCAA, and 3C2A flag programs by region, division, and GPA fit.`,
  'Compare your verified RushLine Score against roster benchmarks before emailing coaches.',
  'Save target schools to your shortlist and launch coach emails in one click.',
  'Track every outreach touchpoint and profile view without messy spreadsheets.',
];

const MAXIMIZE_EFFORTS_BULLETS = [
  'Tag college programs that fit your athlete’s verified speed, position, and academic profile.',
  'Keep athlete outreach, parent approvals, and .edu coach replies organized in one timeline.',
  'Stop guessing whether a college staff opened film—see verified activity timestamps.',
  'Coordinate club coaches, high school coaches, and parents around real milestones.',
];

const SEARCH_PILLS = ['Northeast', '3.0–4.0 GPA', 'D1 / NAIA'];

const MINI_COLLEGES = [
  {
    name: 'Eastern Metro Univ.',
    meta: 'NCAA D1 • Northeast',
    status: 'Message sent',
    icon: Send,
  },
  {
    name: 'Harborview College',
    meta: 'NAIA • Scholarship',
    status: 'Profile viewed',
    icon: Eye,
  },
  {
    name: 'Keystone State Univ.',
    meta: 'NCAA D2 • Northeast',
    status: 'Message received',
    icon: MessageSquare,
  },
];

const ACTIVITY_TIMELINE = [
  {
    time: '3:02 PM',
    title: 'You tagged State University',
    detail: 'Added to Athlete’s Target Board with verified 40-yd & 5-10-5 splits.',
    badge: 'Coach Tag',
    badgeClass: 'bg-[#0A192F] text-[#00E5FF]',
  },
  {
    time: '3:43 PM',
    title: 'Athlete messaged State University',
    detail: 'Parent-approved intro sent with RushLine profile link & 3-minute film.',
    badge: 'Parent Approved',
    badgeClass: 'bg-cyan-50 text-[#007A99] border border-cyan-200',
  },
  {
    time: '6:27 PM',
    title: 'State University replied',
    detail: 'Verified .edu coaching staff invited athlete to Fall Prospect Day.',
    badge: '.EDU Verified Reply',
    badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  },
];

const StylizedMapBackdrop = () => (
  <svg
    viewBox="0 0 420 210"
    fill="none"
    aria-hidden="true"
    className="w-full h-full object-cover opacity-80"
  >
    {/* Subtle stylized regional grid & contour silhouette */}
    <path
      d="M28 148C56 122 86 116 118 124C149 132 178 106 212 96C245 86 276 96 306 72C332 52 364 46 394 58V184H28V148Z"
      fill="#E2E8F0"
      fillOpacity="0.65"
    />
    <path
      d="M52 162C96 144 134 148 176 126C218 104 252 114 294 90C328 70 360 72 388 80"
      stroke="#CBD5E1"
      strokeWidth="1.5"
      strokeDasharray="4 4"
    />
    {/* Regional college pins */}
    {[
      { cx: 118, cy: 118 },
      { cx: 224, cy: 92 },
      { cx: 318, cy: 68 },
      { cx: 356, cy: 96 },
    ].map((pin, idx) => (
      <g key={idx}>
        <circle cx={pin.cx} cy={pin.cy} r="9" fill="#00E5FF" fillOpacity="0.18" />
        <circle cx={pin.cx} cy={pin.cy} r="4" fill="#007A99" />
      </g>
    ))}
  </svg>
);

export const CodedUiPreviewCards = () => {
  const { collegeCountLabel } = useCollegeCount();
  const dreamSchoolBullets = buildDreamSchoolBullets(collegeCountLabel);

  return (
  <div className="space-y-12 md:space-y-16">
    {/* CARD A — 01. STUDENT-ATHLETES: FIND YOUR DREAM SCHOOL */}
    <section
      id="dream-school-card"
      data-testid="preview-card-dream-school"
      aria-labelledby="dream-school-heading"
      className="bg-white border border-slate-200/80 rounded-2xl p-6 md:p-10 shadow-2xs"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* Left: Numbered pill + uppercase title + cyan vertical left-accent bullets */}
        <div className="lg:col-span-5 space-y-5 min-w-0">
          <span className="inline-flex items-center px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-[0.16em] bg-[#0A192F] text-[#00E5FF] font-metric tabular-nums">
            01. Student-Athletes
          </span>
          <h2
            id="dream-school-heading"
            className="text-3xl sm:text-4xl font-bold uppercase tracking-tight text-[#0A192F] font-display leading-tight"
          >
            Find Your Dream School
          </h2>
          <ul className="space-y-3.5">
            {dreamSchoolBullets.map((item) => (
              <li
                key={item}
                className="border-l-2 border-[#00E5FF] pl-3.5 text-sm sm:text-[15px] text-[#475569] leading-relaxed"
              >
                {item}
              </li>
            ))}
          </ul>
          <div className="pt-2">
            <Link
              to="/colleges"
              className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[#007A99] hover:text-[#0A192F] transition-colors"
            >
              Explore {collegeCountLabel} College Programs <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Right: Coded Light-Surface UI Frame (Search Pills + Stylized Map + Mini College Cards) */}
        <div className="lg:col-span-7 min-w-0">
          <div className="bg-[#F1F5F9] border border-slate-200/80 rounded-2xl p-4 sm:p-6 relative overflow-hidden">
            {/* Search Pill Bar */}
            <div className="bg-white border border-slate-200/80 rounded-xl p-3 shadow-2xs flex flex-wrap items-center gap-2 relative z-10">
              <Search size={16} className="text-[#007A99] shrink-0 ml-1" aria-hidden="true" />
              {SEARCH_PILLS.map((pill) => (
                <span
                  key={pill}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F8FAFC] border border-slate-200 text-xs sm:text-sm font-semibold text-[#0A192F] font-metric tabular-nums"
                >
                  {pill}
                  <X size={13} className="text-slate-400" aria-hidden="true" />
                </span>
              ))}
              <span className="ml-auto text-xs font-bold uppercase tracking-wider text-[#007A99] font-metric tabular-nums hidden sm:inline">
                42 Matches
              </span>
            </div>

            {/* Stylized Map Backdrop + Floating Mini College Cards */}
            <div className="mt-4 relative rounded-xl bg-[#F8FAFC] border border-slate-200/80 p-4 sm:p-5 overflow-hidden">
              <div className="absolute inset-0 pointer-events-none">
                <StylizedMapBackdrop />
              </div>

              <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {MINI_COLLEGES.map((school) => {
                  const StatusIcon = school.icon;
                  return (
                    <div
                      key={school.name}
                      className="bg-white/95 backdrop-blur-xs border border-slate-200/80 rounded-xl p-4 shadow-xs flex flex-col justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-bold text-[#0A192F] leading-snug">
                          {school.name}
                        </p>
                        <p className="text-xs font-medium text-[#475569] mt-0.5">
                          {school.meta}
                        </p>
                      </div>
                      <div className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 w-fit">
                        <CheckCircle2 size={13} className="shrink-0" aria-hidden="true" />
                        <span>{school.status}</span>
                        <StatusIcon size={11} className="text-emerald-600/80 shrink-0 hidden xl:inline" aria-hidden="true" />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    {/* CARD B — 02. CLUB & HS COACHES: MAXIMIZE YOUR EFFORTS */}
    <section
      id="maximize-efforts-card"
      data-testid="preview-card-maximize-efforts"
      aria-labelledby="maximize-efforts-heading"
      className="bg-white border border-slate-200/80 rounded-2xl p-6 md:p-10 shadow-2xs"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* Left: Numbered pill + uppercase title + cyan vertical left-accent bullets */}
        <div className="lg:col-span-5 space-y-5 min-w-0">
          <span className="inline-flex items-center px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-[0.16em] bg-[#0A192F] text-[#00E5FF] font-metric tabular-nums">
            02. Club &amp; HS Coaches
          </span>
          <h2
            id="maximize-efforts-heading"
            className="text-3xl sm:text-4xl font-bold uppercase tracking-tight text-[#0A192F] font-display leading-tight"
          >
            Maximize Your Efforts
          </h2>
          <ul className="space-y-3.5">
            {MAXIMIZE_EFFORTS_BULLETS.map((item) => (
              <li
                key={item}
                className="border-l-2 border-[#00E5FF] pl-3.5 text-sm sm:text-[15px] text-[#475569] leading-relaxed"
              >
                {item}
              </li>
            ))}
          </ul>
          <div className="pt-2">
            <Link
              to="/for-parents"
              className="inline-flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[#007A99] hover:text-[#0A192F] transition-colors"
            >
              See Parent-Moderated Safety <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </div>

        {/* Right: Light Rounded Frame with Vertical 3-Step Dotted Timeline Feed */}
        <div className="lg:col-span-7 min-w-0">
          <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-5 sm:p-7">
            <div className="flex items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-200/80">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-[#0A192F]">
                <Clock size={14} className="text-[#007A99]" aria-hidden="true" />
                Live Recruiting Activity Feed
              </div>
              <span className="text-xs font-semibold text-[#475569]">Synthetic Demo</span>
            </div>

            <ol className="relative space-y-5">
              {ACTIVITY_TIMELINE.map((step, idx) => (
                <li key={step.time} className="relative pl-8">
                  {/* Dotted vertical connector between steps */}
                  {idx < ACTIVITY_TIMELINE.length - 1 && (
                    <span
                      aria-hidden="true"
                      className="absolute left-[11px] top-6 bottom-[-26px] border-l-2 border-dotted border-[#007A99]/45"
                    />
                  )}
                  <span
                    aria-hidden="true"
                    className={`absolute left-0 top-1.5 w-6 h-6 rounded-full flex items-center justify-center border-2 ${
                      idx === ACTIVITY_TIMELINE.length - 1
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-700'
                        : 'bg-white border-[#00E5FF] text-[#0A192F]'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        idx === ACTIVITY_TIMELINE.length - 1 ? 'bg-emerald-600' : 'bg-[#0A192F]'
                      }`}
                    />
                  </span>

                  <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-2xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#007A99] font-metric tabular-nums">
                        {step.time}
                      </span>
                      <span className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${step.badgeClass}`}>
                        {step.badge}
                      </span>
                    </div>
                    <p className="text-[15px] font-bold text-[#0A192F] leading-snug">
                      {step.title}
                    </p>
                    <p className="text-sm text-[#475569] mt-1 leading-relaxed">
                      {step.detail}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>

    {/* CARD C — TAKE CONTROL OF VIDEO (SPLIT FILM + PROFILE CARD) */}
    <section
      id="take-control-video-card"
      data-testid="preview-card-video"
      aria-labelledby="take-control-video-heading"
      className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-6 md:p-10 shadow-2xs"
    >
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
        <div className="max-w-2xl min-w-0">
          <span className="inline-flex items-center px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-[0.16em] bg-[#0A192F] text-[#00E5FF] font-metric tabular-nums">
            03. Film &amp; Verification
          </span>
          <h2
            id="take-control-video-heading"
            className="text-3xl sm:text-4xl font-bold uppercase tracking-tight text-[#0A192F] font-display mt-3 leading-tight"
          >
            Take Control of Video
          </h2>
          <p className="text-[15px] text-[#475569] mt-2 leading-relaxed">
            Pair clean midfield game film directly beside your daughter’s verified measurements, GPA, and RushLine Score so college coaches evaluate tape in seconds.
          </p>
        </div>

        <Link
          to="/guides/film-guide"
          className="self-start md:self-auto inline-flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-[#007A99] hover:text-[#0A192F] transition-colors shrink-0"
        >
          Read Film Guide <ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>

      {/* Seamless Split Film + Profile Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl overflow-hidden border border-slate-200/80 bg-white shadow-sm">
        {/* Left: Clean Synthetic Player Card */}
        <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between gap-6 border-b lg:border-b-0 lg:border-r border-slate-200/80">
          <div className="space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <AthleteAvatar
                  surface="dark"
                  sizeClass="w-14 h-14"
                  className="border-2 border-[#00E5FF]"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-xl font-bold text-[#0A192F] font-display uppercase tracking-tight truncate">
                    Jordan Alvarez
                  </p>
                  <p className="text-sm font-semibold text-[#475569] mt-0.5">
                    Class of <span className="font-metric tabular-nums">2028</span> • WR / DB
                  </p>
                  <p className="text-sm font-bold text-[#0A192F] font-metric tabular-nums mt-1">
                    5&apos;6&quot; <span className="text-slate-300 mx-1">|</span> 3.85 GPA
                  </p>
                </div>
              </div>

              <img
                src="/images/brand/verified-badge.webp"
                alt="RushLine Verified"
                className="w-10 h-12 object-contain shrink-0"
                loading="lazy"
              />
            </div>

            <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-4 flex items-center justify-between gap-4">
              <div>
                <span className="block text-xs font-bold uppercase tracking-wider text-[#475569]">
                  RushLine Score
                </span>
                <span className="text-sm font-semibold text-emerald-700 inline-flex items-center gap-1 mt-0.5">
                  <CheckCircle2 size={14} aria-hidden="true" /> Laser-Verified Combine
                </span>
              </div>
              <span className="text-3xl sm:text-4xl font-bold text-[#007A99] font-metric tabular-nums">
                8.9
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-center">
            {[
              { label: '40-Yd', val: '5.21s' },
              { label: '5-10-5', val: '4.68s' },
              { label: '3-Cone', val: '7.51s' },
            ].map((m) => (
              <div
                key={m.label}
                className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl py-2.5 px-2"
              >
                <span className="block text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                  {m.label}
                </span>
                <span className="block text-sm sm:text-base font-bold text-[#0A192F] font-metric tabular-nums mt-0.5">
                  {m.val}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Seamlessly Fused 16:9 Girls' Flag Football Film Thumbnail */}
        <div className="lg:col-span-7 bg-[#0A192F] relative flex flex-col justify-center">
          <div className="relative aspect-video w-full h-full">
            <img
              src="/images/hubs/film-card-action.webp"
              alt="Girls flag football highlight film showing ball carrier with flag belt evading a defender"
              className="w-full h-full object-cover object-[50%_20%]"
              loading="lazy"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0A192F]/85 via-[#0A192F]/20 to-[#0A192F]/20" />

            {/* Top Label */}
            <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-2">
              <span className="px-3 py-1 rounded-full bg-[#0A192F]/85 border border-slate-700/70 text-xs font-bold uppercase tracking-wider text-white">
                Midfield Game Film • HD
              </span>
              <span className="px-2.5 py-1 rounded-full bg-[#0A192F]/85 border border-[#00E5FF]/40 text-xs font-bold text-[#00E5FF] font-metric tabular-nums">
                Synthetic Preview
              </span>
            </div>

            {/* Centered Play Button */}
            <div className="absolute inset-0 flex items-center justify-center">
              <span
                aria-hidden="true"
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#00E5FF] text-[#0A192F] flex items-center justify-center shadow-2xl ring-8 ring-[#00E5FF]/25"
              >
                <Play size={28} className="ml-1 fill-current" />
              </span>
            </div>

            {/* Bottom Electric Cyan Scrub Bar */}
            <div className="absolute bottom-4 left-4 right-4 sm:left-6 sm:right-6">
              <div className="flex items-center justify-between text-xs font-bold text-white mb-2">
                <span>WR / DB Fall Highlight Reel</span>
                <span className="font-metric tabular-nums text-[#00E5FF]">01:48 / 03:12</span>
              </div>
              <div className="h-2 w-full bg-white/25 rounded-full relative overflow-visible">
                <div className="h-full w-[58%] bg-[#00E5FF] rounded-full relative">
                  <span className="w-3.5 h-3.5 rounded-full bg-white border-2 border-[#00E5FF] absolute -right-1.5 top-1/2 -translate-y-1/2 shadow" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
  );
};
