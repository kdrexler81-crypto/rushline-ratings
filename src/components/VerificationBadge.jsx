// src/components/VerificationBadge.jsx
import React from 'react';
import {
  VERIFIED_BADGE_LABEL,
  UNVERIFIED_BADGE_LABEL,
  VERIFIED_TOOLTIP,
  UNVERIFIED_TOOLTIP,
  isAthleteVerified,
} from '../config/verification';
import { InfoTooltip } from './InfoTooltip';

/**
 * Perfect Game-style light-mode verification pill:
 * - Verified: high-contrast navy/cyan checkmark pill
 * - Unverified: muted neutral slate outline pill
 */
export const VerificationBadge = ({
  player,
  isVerified,
  eventLabel = '',
  size = 'sm',
  variant = 'pill',
  showTooltip = true,
  className = '',
}) => {
  const verified =
    typeof isVerified === 'boolean' ? isVerified : isAthleteVerified(player);

  const label = verified ? VERIFIED_BADGE_LABEL : UNVERIFIED_BADGE_LABEL;
  const tooltip = verified ? VERIFIED_TOOLTIP : UNVERIFIED_TOOLTIP;
  const cleanEvent = verified && typeof eventLabel === 'string' ? eventLabel.trim() : '';

  // Compact shield image for landing page leaderboard rows (verified athletes only)
  if (verified && variant === 'shield-compact') {
    const titleText = cleanEvent ? `RushLine Verified — ${cleanEvent}` : 'RushLine Verified';
    return (
      <img
        data-testid="verification-badge-verified"
        src="/images/brand/verified-badge.webp"
        alt="RushLine Verified"
        title={titleText}
        width={644}
        height={768}
        loading="lazy"
        className={`h-7 sm:h-8 w-auto object-contain select-none shrink-0 inline-block ${className}`}
      />
    );
  }

  // Profile header shield image for verified athletes only (transparent, no pill box)
  if (verified && variant === 'shield') {
    const titleText = cleanEvent ? `RushLine Verified — ${cleanEvent}` : 'RushLine Verified';
    return (
      <span
        data-testid="verification-badge-verified"
        title={titleText}
        className={`inline-flex items-center gap-1.5 shrink-0 ${className}`}
      >
        <img
          src="/images/brand/verified-badge.webp"
          alt="RushLine Verified"
          title={titleText}
          width={644}
          height={768}
          loading="eager"
          className="h-12 sm:h-14 md:h-16 w-auto object-contain select-none shrink-0"
        />
        {cleanEvent ? <span className="sr-only">{cleanEvent}</span> : null}
      </span>
    );
  }

  const sizeClasses =
    size === 'md'
      ? 'text-[11px] px-2.5 py-1 gap-1.5'
      : 'text-[10px] px-2 py-0.5 gap-1';

  const pillClasses = verified
    ? 'bg-[#0A192F] text-[#00E5FF] border border-[#00E5FF]/50 shadow-2xs'
    : 'bg-white text-slate-600 border border-[#B8C4D0]';

  return (
    <span className={`inline-flex items-center gap-1 max-w-full ${className}`}>
      <span
        data-testid={verified ? 'verification-badge-verified' : 'verification-badge-unverified'}
        title={tooltip}
        aria-label={`${label}${cleanEvent ? ` \u2014 ${cleanEvent}` : ''}. ${tooltip}`}
        className={`inline-flex items-center font-extrabold uppercase tracking-wider rounded-full whitespace-nowrap leading-none select-none max-w-full ${sizeClasses} ${pillClasses}`}
      >
        {verified && (
          <svg
            viewBox="0 0 16 16"
            width={size === 'md' ? 13 : 11}
            height={size === 'md' ? 13 : 11}
            aria-hidden="true"
            className="text-[#00E5FF] shrink-0"
            fill="none"
          >
            <circle cx="8" cy="8" r="7" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.5" />
            <path
              d="M4.8 8.2L7 10.4L11.4 5.8"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
        <span className="truncate">
          {label}
          {cleanEvent ? (
            <span className="font-semibold normal-case tracking-normal text-[#B8C4D0]">
              {' \u2022 '}
              {cleanEvent}
            </span>
          ) : null}
        </span>
      </span>
      {!verified && showTooltip && (
        <InfoTooltip
          text={UNVERIFIED_TOOLTIP}
          label="About Unverified badge"
          testId="tooltip-unverified"
        />
      )}
    </span>
  );
};
