// src/pages/AboutPage.jsx
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePageMeta } from '../hooks/usePageMeta';
import { useCollegeCount } from '../hooks/useCollegeCount';
import { getSeoForPath } from '../config/seo';
import {
  Shield, Lock, Edit3, TrendingUp, Compass, HeartHandshake,
  Building, ChevronRight, GraduationCap, Trophy, Key, CheckCircle2,
  ZoomIn, X, Sparkles, Video
} from 'lucide-react';

const buildSteps = (collegeCountLabel) => [
  {
    num: '01',
    icon: Trophy,
    title: 'Get Verified',
    desc: 'Compete at a RushLine Verified Clinic (or DNA Athletics event) for laser-timed 40-yard dash, shuttle, L-drill, and skill testing.',
  },
  {
    num: '02',
    icon: Key,
    title: 'Claim & Customize',
    desc: 'Use your family access code to activate her profile. Add Hudl film, GPA, and season stats anytime.',
  },
  {
    num: '03',
    icon: GraduationCap,
    title: 'Connect Safely',
    desc: `Track verified .edu coach views, email ${collegeCountLabel} programs in one click, and approve every message.`,
  },
];

// Make sure these filenames match your exact files in public/features/ (case-sensitive on Vercel)
const buildShowcaseItems = (collegeCountLabel) => [
  {
    badge: 'Live Recruiting Radar',
    title: 'See Exactly Which Colleges Are Viewing Her',
    desc: 'Stop guessing if coaches watched her film. Every time a verified .edu coach opens her profile, it logs right in your dashboard.',
    bullets: [
      'Real-time log of university name, coach, and timestamp',
      '14-day traffic chart to track spikes after clinics and outreach',
      'One-click "Pitch Coach Back" button to follow up immediately',
    ],
    image: '/features/analytics.webp',
    alt: 'RushLine Ratings Profile Analytics and Verified Coach Views',
    icon: TrendingUp,
  },
  {
    badge: `${collegeCountLabel} College Programs`,
    title: 'Smart College Match & 1-Click Outreach',
    desc: 'Instantly find NCAA, NAIA, and JuCo programs that fit her RushLine Score, GPA, and region—and contact head coaches in seconds.',
    bullets: [
      'Algorithmic match percentages based on her verified metrics',
      'Pre-written recruiting emails loaded with her stats and film link',
      'Launches directly in Gmail, Outlook, Yahoo, or copies to clipboard',
    ],
    image: '/features/college-match.webp',
    alt: 'RushLine Ratings College Match and One-Click Email Generator',
    icon: Compass,
  },
  {
    badge: 'SafeSport Aligned',
    title: '100% Parent-Moderated Messaging',
    desc: 'Zero unsupervised DMs. Every college coach message and every athlete reply passes through your Parent Inbox first.',
    bullets: [
      'Approve or reject inbound college coach messages before she sees them',
      'Proofread and approve her drafted replies before they go to a coach',
      'Full visibility and peace of mind for every recruiting conversation',
    ],
    image: '/features/parent-inbox.webp',
    alt: 'RushLine Ratings Parent Moderation Inbox',
    icon: HeartHandshake,
  },
];

const EXTRA_FEATURES = [
  {
    icon: Lock,
    badge: 'Privacy Gate',
    title: 'Blurred to the Public',
    desc: 'Random visitors only see her name, position, grad year, and RushLine Score. Full times, GPA, and film stay locked to verified .edu coaches and your family.',
  },
  {
    icon: Edit3,
    badge: 'Self-Service',
    title: 'Trusted Data, Fresh Film',
    desc: 'Update her photo, GPA, Hudl highlights, and season stats anytime—while RushLine staff locks her laser-timed clinic numbers so coaches know they are 100% real.',
  },
  {
    icon: Building,
    badge: '.EDU Scout Portal',
    title: 'Built for College Recruiters',
    desc: 'Verified coaching staffs filter by RushLine Score, speed, and GPA, compare up to 4 prospects side-by-side, and organize targets on recruiting boards.',
  },
];

export const AboutPage = () => {
  const { collegeCount, collegeCountLabel } = useCollegeCount();
  usePageMeta(getSeoForPath('/about', collegeCount));
  const navigate = useNavigate();
  const [lightboxImage, setLightboxImage] = useState(null);
  const steps = buildSteps(collegeCountLabel);
  const showcaseItems = buildShowcaseItems(collegeCountLabel);

  return (
    <div className="min-h-screen bg-white text-[#0A192F] pb-24 animate-in fade-in">
      {/* 1. FULL-BLEED MIDNIGHT NAVY HERO */}
      <section className="bg-[#0A192F] text-white border-b border-[#132F4C] py-16 md:py-24">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 text-center">
          <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF] mb-4">
            <Shield size={14} /> RushLine Ratings • Powered by DNA Athletics
          </span>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold uppercase tracking-tight text-white leading-[1.04] max-w-4xl mx-auto font-display">
            Verified Metrics.
            <span className="block text-[#00E5FF]">Direct College Access.</span>
          </h1>

          <p className="text-[15px] sm:text-lg text-[#B8C4D0] max-w-2xl mx-auto mt-4 leading-relaxed">
            Everything your family needs to turn clinic testing into college flag football opportunities—with complete parent control over privacy and communication.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4 mt-8">
            <button
              type="button"
              onClick={() => navigate('/leaderboard')}
              className="min-h-[48px] px-7 py-3.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-sm font-bold uppercase tracking-wider text-[#0A192F] flex items-center gap-2 transition-colors shadow-md"
            >
              Explore Leaderboard <ChevronRight size={16} />
            </button>
            <button
              type="button"
              onClick={() => navigate('/colleges')}
              className="min-h-[48px] px-7 py-3.5 rounded-xl bg-[#132F4C] hover:bg-[#132F4C]/80 border border-slate-700/60 text-white text-sm font-bold uppercase tracking-wider flex items-center gap-2 transition-colors"
            >
              <GraduationCap size={16} className="text-[#00E5FF]" /> Browse {collegeCountLabel} Colleges
            </button>
          </div>
        </div>
      </section>

      {/* 2. HOW IT WORKS (3-STEP ROW) */}
      <section className="max-w-[1600px] mx-auto px-4 sm:px-6 py-16 md:py-24">
        <div className="mb-10">
          <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#007A99]">
            How It Works
          </span>
          <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#0A192F] font-display uppercase mt-2">
            From Clinic Day to College Offers in 3 Steps
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.num}
                className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-6 md:p-8"
              >
                <div className="flex items-center justify-between mb-5">
                  <div className="w-11 h-11 rounded-xl bg-white border border-slate-200/80 text-[#007A99] flex items-center justify-center shadow-2xs">
                    <Icon size={20} />
                  </div>
                  <span className="text-2xl font-bold text-slate-300 font-metric tabular-nums">
                    {step.num}
                  </span>
                </div>
                <h3 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight font-display text-[#0A192F] leading-tight mb-3">
                  {step.title}
                </h3>
                <p className="text-sm sm:text-[15px] text-[#475569] leading-relaxed">
                  {step.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. INSIDE THE PLATFORM (3 REAL SCREENSHOTS) */}
      <section className="max-w-[1600px] mx-auto px-4 sm:px-6 py-12 space-y-16">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#007A99]">
            Inside The Platform
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 mt-1">
            Built For Transparency, Speed &amp; Safety
          </h2>
        </div>

        {showcaseItems.map((item, idx) => {
          const Icon = item.icon;
          const isReversed = idx % 2 === 1;
          return (
            <div
              key={item.title}
              className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center"
            >
              {/* Text Column */}
              <div className={`lg:col-span-5 space-y-4 ${isReversed ? 'lg:order-2' : ''}`}>
                <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest px-3 py-1 rounded-full bg-slate-100 text-[#007A99]">
                  <Icon size={12} /> {item.badge}
                </span>

                <h3 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 leading-tight">
                  {item.title}
                </h3>

                <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                  {item.desc}
                </p>

                <ul className="space-y-2.5 pt-1">
                  {item.bullets.map((bullet) => (
                    <li
                      key={bullet}
                      className="flex items-start gap-2.5 text-xs sm:text-sm font-medium text-slate-700"
                    >
                      <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Screenshot Column */}
              <div className={`lg:col-span-7 ${isReversed ? 'lg:order-1' : ''}`}>
                <div
                  onClick={() => setLightboxImage({ src: item.image, alt: item.alt, title: item.title })}
                  className="group cursor-pointer bg-slate-50 border border-slate-200 hover:border-[#007A99]/60 rounded-2xl overflow-hidden shadow-sm hover:shadow-lg transition-all"
                >
                  {/* Clean Browser Top Bar */}
                  <div className="bg-white border-b border-slate-200 px-4 py-2.5 flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full bg-slate-200" />
                      <span className="w-2.5 h-2.5 rounded-full bg-slate-200" />
                      <span className="w-2.5 h-2.5 rounded-full bg-slate-200" />
                    </div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 group-hover:text-[#007A99] flex items-center gap-1 transition-colors">
                      <ZoomIn size={12} /> Click to Enlarge
                    </span>
                  </div>

                  {/* Actual Screenshot */}
                  <div className="bg-white p-2 sm:p-3">
                    <img
                      src={item.image}
                      alt={item.alt || item.title || 'RushLine Ratings platform screenshot'}
                      loading="lazy"
                      className="w-full h-auto rounded-xl border border-slate-100 object-cover group-hover:scale-[1.01] transition-transform duration-300"
                    />
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* 4. REMAINING CORE FEATURES (3-CARD ROW) */}
      <section className="max-w-[1600px] mx-auto px-4 sm:px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
          {EXTRA_FEATURES.map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="bg-[#F8FAFC] border border-slate-200/80 hover:border-[#007A99]/60 hover:bg-white hover:shadow-md rounded-2xl p-6 md:p-8 transition-all"
              >
                <div className="flex items-center justify-between mb-5">
                  <div className="w-11 h-11 rounded-xl bg-white border border-slate-200/80 text-[#007A99] flex items-center justify-center shadow-2xs">
                    <Icon size={20} />
                  </div>
                  <span className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-lg bg-white border border-slate-200/80 text-[#475569]">
                    {feat.badge}
                  </span>
                </div>
                <h3 className="text-2xl font-bold uppercase tracking-tight font-display text-[#0A192F] leading-tight mb-3">
                  {feat.title}
                </h3>
                <p className="text-sm sm:text-[15px] text-[#475569] leading-relaxed">
                  {feat.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>
{/* 4.5. ATHLETE BRAND & SOCIAL BAND */}
      <section className="max-w-[1600px] mx-auto px-4 sm:px-6 py-10">
        <div className="bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-white rounded-3xl p-6 sm:p-10 border border-slate-800 shadow-lg relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-[#0A192F] via-[#132F4C] to-[#007A99]" />

          <div className="max-w-2xl mb-8">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#00E5FF] mb-2">
              <Sparkles size={13} /> Built For Athletes
            </span>
            <h2 className="text-2xl sm:text-4xl font-extrabold uppercase tracking-tight font-display leading-tight">
              Own Your Social Brand
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 mt-2 leading-relaxed">
              Stand out on Instagram and X with pro-level recruiting graphics and embedded highlight Reels—free inside your Athlete Locker Room.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Card 1: 8-Step Pro Graphic Studio */}
            <div className="bg-white/5 hover:bg-white/10 border border-white/10 rounded-2xl p-6 transition-colors flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="w-11 h-11 rounded-xl bg-[#132F4C] border border-[#007A99]/40 text-[#00E5FF] flex items-center justify-center">
                    <Sparkles size={20} />
                  </div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    New • Free Tool
                  </span>
                </div>
                <h3 className="text-xl sm:text-2xl font-extrabold uppercase tracking-tight font-display text-white mb-2">
                  8-Step Pro Graphic Studio
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-4">
                  Build commitment, offer, top-schools, and profile cards in minutes—no design skills required.
                </p>
                <ul className="space-y-2 text-xs text-slate-200 font-medium">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                    1-click AI background removal &amp; pro stadium themes
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                    Custom school colors, club logos &amp; RushLine Verified Score stamp
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                    Scannable QR code linked straight to your verified profile
                  </li>
                </ul>
              </div>
            </div>

            {/* Card 2: Playable Instagram Reels */}
            <div className="bg-white/5 hover:bg-white/10 border border-white/10 rounded-2xl p-6 transition-colors flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="w-11 h-11 rounded-xl bg-[#132F4C] border border-[#007A99]/40 text-pink-400 flex items-center justify-center">
                    <Video size={20} />
                  </div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full bg-slate-1000/20 text-[#00E5FF] border border-pink-500/30">
                    Playable Video
                  </span>
                </div>
                <h3 className="text-xl sm:text-2xl font-extrabold uppercase tracking-tight font-display text-white mb-2">
                  Playable Instagram Reels
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed mb-4">
                  Turn your best social clips into an interactive recruiting reel right on your profile page.
                </p>
                <ul className="space-y-2 text-xs text-slate-200 font-medium">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-pink-400 shrink-0" />
                    Pin up to 3 public Instagram Reels right below your Hudl film
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-pink-400 shrink-0" />
                    Plays natively on your profile—coaches never have to leave
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-pink-400 shrink-0" />
                    Update or swap clips anytime from Customize Profile
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>
      {/* 5. BOTTOM CTA */}
      <section className="max-w-[1600px] mx-auto px-4 sm:px-6 pt-10">
        <div className="bg-[#0A192F] text-white rounded-2xl p-8 md:p-12 text-center border border-slate-700/60">
          <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF] mb-3">
            <CheckCircle2 size={14} /> Ready To Get Started?
          </span>
          <h2 className="text-3xl sm:text-4xl font-bold uppercase tracking-tight font-display mb-3">
            Claim Your Daughter&apos;s Profile Today
          </h2>
          <p className="text-sm sm:text-[15px] text-[#B8C4D0] max-w-xl mx-auto mb-8 leading-relaxed">
            Have your 6-digit family code ready? Open <strong className="text-white">Menu</strong> in the top right, choose <strong className="text-white">Parent</strong> or <strong className="text-white">Athlete</strong>, and unlock her full recruiting dashboard.
          </p>
          <div className="flex flex-wrap justify-center gap-4">
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="min-h-[46px] px-7 py-3.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-sm font-bold uppercase tracking-wider text-[#0A192F] transition-colors"
            >
              Open Menu to Sign In
            </button>
            <button
              type="button"
              onClick={() => navigate('/leaderboard')}
              className="min-h-[46px] px-7 py-3.5 rounded-xl bg-[#132F4C] hover:bg-[#132F4C]/80 border border-slate-700/60 text-white text-sm font-bold uppercase tracking-wider transition-colors"
            >
              View National Leaderboard
            </button>
          </div>
        </div>
      </section>

      {/* LIGHTBOX MODAL FOR ENLARGED SCREENSHOTS */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-5xl w-full bg-white rounded-2xl overflow-hidden shadow-2xl border border-slate-200"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-slate-50">
              <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                {lightboxImage.title}
              </span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-1.5 rounded-lg bg-white hover:bg-slate-200 text-slate-600 border border-slate-200 transition-colors"
                aria-label="Close preview"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-2 sm:p-4 bg-white max-h-[82vh] overflow-y-auto">
              <img
                src={lightboxImage.src}
                alt={lightboxImage.alt || lightboxImage.title || 'RushLine Ratings platform screenshot'}
                className="w-full h-auto rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};