// src/components/showcase/PhoneFrame.jsx
// Single shared iPhone (9:19.5) mockup component with slimmer bezels, Dynamic Island,
// and strictly synthetic Maya Brooks preview data.
import React from 'react';
import { Play, CheckCircle2, ShieldCheck } from 'lucide-react';
import { AthleteAvatar } from '../AthleteAvatar';

const COMBINE_SPLITS = [
  { label: '40-YD', value: '5.24s' },
  { label: '5-10-5', value: '4.71s' },
  { label: '3-CONE', value: '7.56s' },
];

export const PhoneFrame = ({
  testId = 'phone-frame',
  badgeLabel = 'Sample Profile',
  filmLabel = 'Verified Event Reel',
  tilted = false,
  className = '',
}) => (
  <div
    data-testid={testId}
    className={`w-[290px] sm:w-[300px] md:w-[310px] aspect-[9/19.5] min-h-[600px] rounded-[44px] p-[8px] border-[2px] border-slate-600/50 bg-[#071120] shadow-[0_28px_70px_-15px_rgba(0,0,0,0.72)] shrink-0 transition-transform duration-300 ${
      tilted ? 'rotate-0 lg:rotate-[6deg]' : 'rotate-0'
    } ${className}`.trim()}
  >
    <div className="w-full h-full rounded-[36px] overflow-hidden bg-white text-[#0A192F] flex flex-col justify-between border border-slate-200/80">
      {/* Top iPhone Status Bar + Dynamic Island + Brand Header */}
      <div className="bg-[#0A192F] px-3.5 pt-2.5 pb-3 text-white shrink-0">
        <div
          aria-hidden="true"
          className="w-20 h-5 rounded-full bg-black mx-auto mb-2.5 flex items-center justify-end pr-2"
        >
          <span className="w-2 h-2 rounded-full bg-slate-800 border border-slate-700" />
        </div>
        <div className="flex items-center justify-between gap-2">
          <img
            src="/images/brand/logo-dark.webp"
            alt="RushLine Ratings"
            className="h-4 w-auto object-contain"
            loading="lazy"
          />
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#00E5FF] font-metric tabular-nums whitespace-nowrap">
            {badgeLabel}
          </span>
        </div>
      </div>

      {/* Main Screen Content */}
      <div className="px-3.5 py-3 flex-1 flex flex-col justify-between gap-3">
        {/* Synthetic Athlete Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative shrink-0">
              <AthleteAvatar
                surface="dark"
                sizeClass="w-11 h-11"
                className="border-2 border-[#00E5FF]"
                aria-hidden="true"
              />
              <img
                src="/images/brand/verified-badge.webp"
                alt="RushLine Verified"
                className="w-5 h-6 object-contain absolute -bottom-1 -right-1 drop-shadow"
                loading="lazy"
              />
            </div>
            <div className="min-w-0">
              <p className="text-[15px] font-bold text-[#0A192F] leading-tight whitespace-nowrap">
                Maya Brooks
              </p>
              <p className="text-[11px] font-semibold text-[#475569] mt-0.5 whitespace-nowrap">
                WR / DB • Class of <span className="font-metric tabular-nums">2028</span>
              </p>
              <p className="text-[11px] font-semibold text-[#007A99] font-metric tabular-nums mt-0.5 whitespace-nowrap">
                5&apos;6&quot; • 3.88 GPA
              </p>
            </div>
          </div>

          <div
            data-testid="phone-score-badge"
            className="shrink-0 bg-[#F8FAFC] border border-slate-200/80 rounded-xl px-2 py-1.5 text-center"
          >
            <span className="block text-[9px] font-bold uppercase tracking-wider text-[#475569] leading-none">
              Score
            </span>
            <span className="block text-lg font-bold text-[#007A99] font-metric tabular-nums leading-tight mt-0.5">
              8.8
            </span>
          </div>
        </div>

        {/* Verified Laser Splits Grid */}
        <div
          data-testid="phone-splits-box"
          className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-2.5"
        >
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#0A192F] whitespace-nowrap">
              Laser Combine Splits
            </span>
            <span
              data-testid="phone-verified-pill"
              className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 whitespace-nowrap"
            >
              <CheckCircle2 size={11} aria-hidden="true" /> Verified
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-center">
            {COMBINE_SPLITS.map((stat) => (
              <div
                key={stat.label}
                className="bg-white border border-slate-200/80 rounded-lg py-1.5 px-1"
              >
                <span className="block text-[9px] font-bold uppercase tracking-wider text-[#475569] whitespace-nowrap">
                  {stat.label}
                </span>
                <span className="block text-[13px] font-bold text-[#0A192F] font-metric tabular-nums mt-0.5 whitespace-nowrap">
                  {stat.value}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Verification & Privacy Strip */}
        <div className="bg-[#0A192F] text-white rounded-xl px-3 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck size={14} className="text-[#00E5FF] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-white truncate">
                Staff-Locked Laser Gates
              </p>
              <p className="text-[10px] text-[#B8C4D0] truncate">
                Parent-moderated .edu inbox
              </p>
            </div>
          </div>
          <span className="text-[10px] font-bold text-[#00E5FF] font-metric tabular-nums shrink-0">
            2026
          </span>
        </div>

        {/* Embedded 16:9 Highlight Film Thumbnail */}
        <div className="rounded-xl overflow-hidden border border-slate-200/80 bg-[#0A192F]">
          <div className="relative aspect-video">
            <img
              src="/images/hubs/film-card-action.webp"
              alt="Girls flag football highlight film thumbnail"
              className="w-full h-full object-cover object-[50%_20%] opacity-95"
              loading="lazy"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0A192F]/80 via-[#0A192F]/20 to-transparent flex items-center justify-center">
              <span className="w-10 h-10 rounded-full bg-[#00E5FF] text-[#0A192F] flex items-center justify-center shadow-lg">
                <Play size={16} className="ml-0.5 fill-current" aria-hidden="true" />
              </span>
            </div>
            <div className="absolute bottom-2 left-2.5 right-2.5">
              <div className="flex items-center justify-between text-[10px] font-bold text-white mb-1">
                <span>{filmLabel}</span>
                <span className="font-metric tabular-nums text-[#00E5FF]">02:14</span>
              </div>
              <div className="h-1 w-full bg-white/25 rounded-full overflow-hidden">
                <div className="h-full w-3/5 bg-[#00E5FF] rounded-full" />
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Home Indicator Pill */}
        <div aria-hidden="true" className="pt-0.5 pb-0.5">
          <div className="w-24 h-1 rounded-full bg-slate-300 mx-auto" />
        </div>
      </div>
    </div>
  </div>
);
