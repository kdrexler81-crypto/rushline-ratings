// src/components/hubs/FourYearTimelineGraphic.jsx
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

const TIMELINE_STAGES = [
  {
    grade: '9th Grade',
    tag: 'Foundation',
    accent: 'border-[#007A99] text-[#007A99]',
    bullets: [
      'Protect GPA & college-prep core classes',
      'Build multi-sport speed & agility habits',
      'Optional baseline combine to learn drills',
    ],
  },
  {
    grade: '10th Grade',
    tag: 'Baseline & Film',
    accent: 'border-[#007A99] text-[#007A99]',
    bullets: [
      'Record verified laser combine times',
      'Cut first 2.5–3 min varsity highlight reel',
      'Shortlist 25–30 realistic college programs',
    ],
  },
  {
    grade: '11th Grade',
    tag: 'Active Outreach',
    accent: 'border-[#007A99] text-[#007A99]',
    bullets: [
      'Register with NCAA / PlayNAIA centers',
      'Email coaches with verified data & film',
      'Attend targeted campus prospect days',
    ],
  },
  {
    grade: '12th Grade',
    tag: 'Fit & Commit',
    accent: 'border-emerald-600 text-emerald-700',
    bullets: [
      'Compare total aid (athletic + merit)',
      'Confirm varsity status & roster depth',
      'Submit applications, FAFSA & commit',
    ],
  },
];

export const FourYearTimelineGraphic = ({
  testId = 'hub-visual-four-year-timeline',
  showGuideLink = true,
} = {}) => {
  return (
    <div
      data-testid={testId}
      className="w-full max-w-full min-w-0 bg-white border border-slate-200/80 rounded-2xl shadow-xs overflow-hidden"
    >
      <div className="bg-[#F8FAFC] border-b border-slate-200/80 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <span className="block text-xs font-bold uppercase tracking-[0.16em] text-[#0A192F]">
            4-Year Recruiting Roadmap (Grades 9–12)
          </span>
        </div>
        {showGuideLink ? (
          <Link
            to="/guides/recruiting-timeline"
            className="inline-flex items-center gap-1.5 text-sm font-bold uppercase tracking-wider text-[#007A99] hover:underline shrink-0"
          >
            Read Full Timeline Guide <ArrowRight size={14} />
          </Link>
        ) : (
          <span className="font-metric text-xs font-bold uppercase tracking-wider text-[#007A99] bg-white border border-slate-200/80 px-2.5 py-0.5 rounded-md self-start sm:self-auto">
            At-a-Glance Overview
          </span>
        )}
      </div>

      <div className="p-6 md:p-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 relative">
          {TIMELINE_STAGES.map((stage, idx) => (
            <div
              key={stage.grade}
              className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-6 flex flex-col justify-between min-w-0"
            >
              <div>
                <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-200/80">
                  <span
                    className={`font-metric tabular-nums text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-md bg-white border ${stage.accent}`}
                  >
                    0{idx + 1} • {stage.grade}
                  </span>
                </div>
                <p className="text-lg font-bold text-[#0A192F] font-display uppercase">
                  {stage.tag}
                </p>
                <ul className="mt-3 space-y-2 text-sm text-[#475569] leading-relaxed">
                  {stage.bullets.map((bullet) => (
                    <li key={bullet} className="flex items-start gap-2">
                      <span className="font-metric text-[#007A99] select-none">—</span>
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>

        {showGuideLink && (
          <div className="mt-6 pt-5 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-[#475569]">
              Every stage breaks down exact academic, athletic testing, highlight film, and coach outreach steps.
            </p>
            <Link
              to="/guides/recruiting-timeline"
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-white text-sm font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors shrink-0"
            >
              Open 4-Year Recruiting Timeline <ArrowRight size={14} />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
};
