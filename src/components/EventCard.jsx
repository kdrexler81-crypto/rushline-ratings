// src/components/EventCard.jsx
// 3-Tier Visual EventCard for the unified /events Hub:
// - Tier 1: College directory logo & primary color via collegeId, or director-uploaded logo/16:9 banner
// - Tier 2: Validated ogImageUrl (gracefully falls back to Tier 3 on image error)
// - Tier 3: Programmatic midnight-navy / electric-cyan CSS header color-coded by categorySlug
//           with crisp Date Block, State Badge, and Format Tag (5v5 / 7v7).

import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  MapPin,
  ExternalLink,
  GraduationCap,
  DollarSign,
  Users,
  Flag,
  Check,
  AlertTriangle,
  Pencil,
} from 'lucide-react';
import { CollegeLogo } from './CollegeLogo';
import { safeHttpUrl } from '../utils/safeUrl';
import {
  resolveEventVisualTier,
  parseEventDateParts,
  isEventRegistrationHealthy,
  isEventRushLineVerified,
  isOfficialRushlineEvent,
  normalizeEventFormat,
} from '../utils/eventsHub';

export const EventCard = ({
  event,
  colleges = [],
  onReportBrokenLink,
  reported = false,
  reporting = false,
  onEdit,
}) => {
  const visual = useMemo(() => resolveEventVisualTier(event, colleges), [event, colleges]);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [event?.id, visual.bannerUrl, visual.ogImageUrl, visual.logoUrl]);

  const dateParts = useMemo(() => parseEventDateParts(event?.date), [event?.date]);
  const formatTag = useMemo(() => normalizeEventFormat(event), [event]);
  const verified = isEventRushLineVerified(event);
  const isOfficial = isOfficialRushlineEvent(event);
  const registrationHealthy = isEventRegistrationHealthy(event);
  const safeRegUrl = registrationHealthy ? safeHttpUrl(event?.registrationUrl) : null;
  const stateCode = String(event?.state || '').trim().toUpperCase() || 'US';

  // Automatic degradation: if a Tier 1 banner or Tier 2 ogImage fails to load, fall back cleanly to Tier 3
  const effectiveTier =
    (visual.tier === 'tier1' && visual.mode === 'uploaded_banner' && imageFailed) ||
    (visual.tier === 'tier2' && imageFailed)
      ? 'tier3'
      : visual.tier;

  const effectiveMode =
    effectiveTier === 'tier3'
      ? 'programmatic'
      : visual.mode === 'uploaded_logo' && imageFailed
      ? 'programmatic'
      : visual.mode;

  const renderDateAndTagsOverlay = () => (
    <>
      {/* Top-left crisp Date Block */}
      <div className="absolute top-3 left-3 bg-white/95 text-[#0A192F] rounded-xl px-2.5 py-1.5 text-center shadow-sm border border-slate-200/80 min-w-[50px] leading-none">
        <span className="block text-[9px] font-extrabold uppercase tracking-wider text-[#007A99]">
          {dateParts.monthShort}
        </span>
        <span className="block text-lg font-extrabold font-metric text-[#0A192F] mt-0.5">
          {dateParts.day}
        </span>
      </div>

      {/* Top-right State Badge & Format Tag (5v5 / 7v7) */}
      <div className="absolute top-3 right-3 flex items-center gap-1.5">
        <span
          data-testid="event-format-tag"
          className="px-2 py-1 rounded-lg bg-[#0A192F]/90 text-[#00E5FF] border border-[#00E5FF]/40 text-[10px] font-extrabold uppercase tracking-wider font-metric"
        >
          {formatTag}
        </span>
        <span
          data-testid="event-state-badge"
          className="px-2 py-1 rounded-lg bg-white/95 text-[#0A192F] border border-slate-200/80 text-[10px] font-extrabold uppercase tracking-wider font-metric"
        >
          {stateCode}
        </span>
      </div>
    </>
  );

  return (
    <article
      data-testid="event-card"
      data-visual-tier={effectiveTier}
      data-category-slug={visual.categorySlug}
      data-official-rushline={isOfficial ? 'true' : 'false'}
      className={`w-full max-w-full rounded-2xl overflow-hidden flex flex-col justify-between transition-all ${
        isOfficial
          ? 'bg-[#0A192F] text-white border-2 border-[#00E5FF] shadow-[0_0_20px_-4px_rgba(0,229,255,0.35)] hover:shadow-[0_0_26px_-2px_rgba(0,229,255,0.5)]'
          : 'bg-white text-[#0A192F] border border-slate-200/80 hover:border-[#007A99]/60 hover:shadow-md shadow-xs'
      }`}
    >
      <div>
        {/* 3-TIER VISUAL HEADER (16:9 proportion with safe minimum height for wrapped titles) */}
        <div className="relative w-full aspect-[16/9] min-h-[196px] overflow-hidden bg-[#0A192F]">
          {effectiveTier === 'tier1' && effectiveMode === 'uploaded_banner' && visual.bannerUrl ? (
            <>
              <img
                src={visual.bannerUrl}
                alt={`${event.title || 'Event'} banner`}
                loading="lazy"
                onError={() => setImageFailed(true)}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0A192F]/75 via-[#0A192F]/15 to-[#0A192F]/30" />
              {renderDateAndTagsOverlay()}
            </>
          ) : effectiveTier === 'tier1' &&
            (effectiveMode === 'college_brand' || effectiveMode === 'uploaded_logo') ? (
            <div
              className={`w-full h-full min-h-[196px] relative flex flex-col items-center justify-center px-5 pt-7 ${
                verified ? 'pb-10' : 'pb-4'
              } text-center`}
              style={{
                background: `linear-gradient(135deg, ${visual.primaryColor} 0%, #0A192F 100%)`,
              }}
            >
              <div
                className="absolute inset-x-0 top-0 h-1"
                style={{ backgroundColor: visual.categoryMeta.tier3Accent }}
              />
              {renderDateAndTagsOverlay()}
              <div className="mt-4 flex flex-col items-center gap-2 max-w-full">
                {visual.logoUrl && !imageFailed ? (
                  <div className="w-14 h-14 rounded-2xl bg-white border border-white/20 p-1.5 shadow-md flex items-center justify-center overflow-hidden">
                    <img
                      src={visual.logoUrl}
                      alt={`${event.host || event.title || 'Event'} logo`}
                      loading="lazy"
                      onError={() => setImageFailed(true)}
                      className="w-full h-full object-contain"
                    />
                  </div>
                ) : visual.matchedCollege ? (
                  <CollegeLogo school={visual.matchedCollege} size="lg" />
                ) : null}
                <p className="text-xs font-extrabold uppercase tracking-wider text-white/95 truncate max-w-full px-2">
                  {visual.matchedCollege?.name || event.host}
                </p>
                {visual.matchedCollege?.division && (
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#00E5FF]">
                    {visual.matchedCollege.division}
                  </span>
                )}
              </div>
            </div>
          ) : effectiveTier === 'tier2' && visual.ogImageUrl ? (
            <>
              <img
                src={visual.ogImageUrl}
                alt={`${event.title || 'Event'} preview`}
                loading="lazy"
                onError={() => setImageFailed(true)}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0A192F]/80 via-[#0A192F]/20 to-[#0A192F]/35" />
              {renderDateAndTagsOverlay()}
            </>
          ) : (
            /* TIER 3: Programmatic Midnight-Navy / Electric-Cyan CSS Header color-coded by categorySlug */
            <div
              className="w-full h-full min-h-[196px] relative flex flex-col justify-end px-4 pt-16 pb-3.5"
              style={{ background: visual.categoryMeta.tier3Gradient }}
            >
              {/* Subtle architectural yard-line accent */}
              <div
                className="absolute inset-0 opacity-15 pointer-events-none"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(90deg, rgba(0,229,255,0.28) 0px, rgba(0,229,255,0.28) 1px, transparent 1px, transparent 44px)',
                }}
              />
              <div
                className="absolute inset-x-0 top-0 h-1"
                style={{ backgroundColor: visual.categoryMeta.tier3Accent }}
              />
              {renderDateAndTagsOverlay()}

              <div
                data-testid="event-tier3-overlay"
                className="relative z-10 mt-auto flex items-end justify-between gap-3 min-w-0 max-w-full"
              >
                <div className="flex flex-col items-start gap-1.5 min-w-0 flex-1">
                  <span
                    data-testid="event-tier3-category"
                    className="inline-block text-[10px] font-extrabold uppercase tracking-[0.16em] leading-tight"
                    style={{ color: visual.categoryMeta.tier3Accent }}
                  >
                    {visual.categoryMeta.tier3Badge}
                  </span>
                  <p
                    data-testid="event-tier3-host"
                    className="text-sm font-extrabold uppercase tracking-tight text-white leading-snug line-clamp-2 break-words max-w-full font-display"
                  >
                    {event.host || 'Girls Flag Football Event'}
                  </p>
                  {verified && (
                    <span
                      data-testid="event-verified-badge"
                      className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#0A192F]/95 text-[#00E5FF] border border-[#00E5FF]/50 text-[10px] font-extrabold uppercase tracking-wider shadow-xs"
                    >
                      RushLine Verified
                    </span>
                  )}
                </div>

                {isOfficial && (
                  <img
                    src="/images/brand/rl-monogram-dark.webp"
                    alt=""
                    aria-hidden="true"
                    width={40}
                    height={40}
                    loading="lazy"
                    data-testid="event-official-monogram"
                    className="w-10 h-10 object-contain shrink-0 rounded-lg opacity-90 select-none pointer-events-none"
                  />
                )}
              </div>
            </div>
          )}

          {/* Bottom-left RushLine Verified ribbon on Tier 1 / Tier 2 headers */}
          {verified && effectiveTier !== 'tier3' && (
            <div className="absolute bottom-2.5 left-3 right-3 z-10 flex flex-col items-start gap-1.5 min-w-0 pointer-events-none">
              <span
                data-testid="event-verified-badge"
                className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#0A192F]/95 text-[#00E5FF] border border-[#00E5FF]/50 text-[10px] font-extrabold uppercase tracking-wider shadow-xs"
              >
                RushLine Verified
              </span>
            </div>
          )}
        </div>

        {/* CARD BODY */}
        <div className="p-6 md:p-7">
          {/* Category, Official & Division Pills */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span
                className={`px-3 py-1 rounded-full border text-xs font-bold uppercase tracking-wider ${
                  isOfficial
                    ? 'bg-[#132F4C] text-[#00E5FF] border-[#00E5FF]/40'
                    : visual.categoryMeta.pillClasses
                }`}
              >
                {visual.categoryMeta.label}
              </span>
              {isOfficial && (
                <span
                  data-testid="event-official-badge"
                  className="px-2.5 py-1 rounded-full bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/45 text-[11px] font-extrabold uppercase tracking-wider"
                >
                  Official Event
                </span>
              )}
            </div>

            {event.division && (
              <span
                className={`text-xs font-bold uppercase tracking-wider ${
                  isOfficial ? 'text-[#B8C4D0]' : 'text-[#475569]'
                }`}
              >
                {event.division}
              </span>
            )}
          </div>

          {/* Title & Host */}
          <h3
            data-testid="event-card-title"
            className={`text-xl sm:text-2xl font-bold leading-snug tracking-tight break-words font-display uppercase ${
              isOfficial ? 'text-white' : 'text-[#0A192F]'
            }`}
          >
            {event.title}
          </h3>
          <p
            className={`text-sm font-semibold mt-1.5 flex items-center gap-2 min-w-0 ${
              isOfficial ? 'text-[#B8C4D0]' : 'text-[#475569]'
            }`}
          >
            <GraduationCap
              size={15}
              className={`shrink-0 ${isOfficial ? 'text-[#00E5FF]' : 'text-[#007A99]'}`}
            />
            <span className="truncate">{event.host || 'Host TBA'}</span>
          </p>

          {/* Meta Grid */}
          <div
            className={`mt-5 pt-4 border-t grid grid-cols-2 gap-3 text-sm ${
              isOfficial
                ? 'border-[#132F4C] text-[#B8C4D0]'
                : 'border-slate-200/80 text-[#475569]'
            }`}
          >
            <div
              className={`col-span-2 flex items-center gap-2 font-bold ${
                isOfficial ? 'text-white' : 'text-[#0A192F]'
              }`}
            >
              <Calendar
                size={15}
                className={`shrink-0 ${isOfficial ? 'text-[#00E5FF]' : 'text-[#007A99]'}`}
              />
              <span className="font-metric tabular-nums truncate">
                {dateParts.full}
                {event.endDate && event.endDate !== event.date ? ` – ${event.endDate}` : ''}
              </span>
            </div>
            <div className="col-span-2 flex items-center gap-2 min-w-0">
              <MapPin
                size={15}
                className={`shrink-0 ${isOfficial ? 'text-[#00E5FF]/80' : 'text-slate-400'}`}
              />
              <span className="truncate">
                {event.city ? `${event.city}, ` : ''}
                {stateCode}
              </span>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <Users
                size={15}
                className={`shrink-0 ${isOfficial ? 'text-[#00E5FF]/80' : 'text-slate-400'}`}
              />
              <span className="truncate">{event.grades || 'Grades 9-12'}</span>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <DollarSign
                size={15}
                className={`shrink-0 ${isOfficial ? 'text-[#00E5FF]/80' : 'text-slate-400'}`}
              />
              <span className="truncate font-metric tabular-nums">{event.cost || 'See Link'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* FOOTER ACTIONS */}
      <div className="px-6 md:px-7 pb-6 md:pb-7 pt-1 space-y-3">
        {safeRegUrl ? (
          <a
            href={safeRegUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="event-register-link"
            className={`w-full min-h-[44px] py-3 px-4 rounded-xl text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition-colors ${
              isOfficial
                ? 'bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] font-extrabold shadow-sm'
                : 'bg-[#0A192F] hover:bg-[#132F4C] text-white font-bold'
            }`}
          >
            Register / Event Details <ExternalLink size={14} />
          </a>
        ) : (
          <button
            type="button"
            disabled
            aria-disabled="true"
            data-testid="event-registration-updating"
            className={`w-full min-h-[44px] py-3 px-4 rounded-xl border text-sm font-bold uppercase tracking-wider flex items-center justify-center gap-2 cursor-not-allowed ${
              isOfficial
                ? 'bg-[#132F4C] text-[#B8C4D0] border-slate-700/60'
                : 'bg-slate-100 text-[#475569] border-slate-200/80'
            }`}
          >
            <AlertTriangle size={14} className="text-amber-500 shrink-0" />
            Registration Link Updating
          </button>
        )}

        {(onEdit || (onReportBrokenLink && safeRegUrl)) && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {onEdit ? (
              <button
                type="button"
                onClick={() => onEdit(event)}
                data-testid="event-edit-btn"
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-bold uppercase tracking-wider transition-colors ${
                  isOfficial
                    ? 'bg-[#132F4C] hover:bg-[#00E5FF] text-white hover:text-[#0A192F] border-[#00E5FF]/40'
                    : 'bg-[#F8FAFC] hover:bg-[#0A192F] text-[#0A192F] hover:text-white border-slate-200/80 hover:border-[#0A192F]'
                }`}
              >
                <Pencil size={13} /> Edit Event
              </button>
            ) : (
              <span />
            )}

            {onReportBrokenLink && safeRegUrl && (
              <button
                type="button"
                disabled={reported || reporting}
                onClick={() => onReportBrokenLink(event)}
                data-testid="report-broken-link-btn"
                className={`text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                  reported
                    ? isOfficial
                      ? 'text-emerald-400 cursor-default'
                      : 'text-emerald-700 cursor-default'
                    : isOfficial
                    ? 'text-[#B8C4D0] hover:text-rose-400'
                    : 'text-[#475569] hover:text-rose-600'
                }`}
              >
                {reported ? (
                  <>
                    <Check size={13} /> Link Reported for Review
                  </>
                ) : (
                  <>
                    <Flag size={12} /> {reporting ? 'Reporting...' : 'Report Broken Link'}
                  </>
                )}
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
};
