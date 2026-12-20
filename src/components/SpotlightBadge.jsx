// src/components/SpotlightBadge.jsx
import React from 'react';

function formatAwardedDate(raw) {
  if (raw === null || raw === undefined || raw === '') return '';
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }
    return '';
  }
  if (typeof raw === 'object' && typeof raw.toDate === 'function') {
    const d = raw.toDate();
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }
    return '';
  }
  const str = String(raw).trim();
  if (!str) return '';
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
  return str;
}

export function normalizeSpotlightHonor(spotlightHonor) {
  if (!spotlightHonor || typeof spotlightHonor !== 'object' || Array.isArray(spotlightHonor)) {
    return null;
  }
  const label = typeof spotlightHonor.label === 'string' ? spotlightHonor.label.trim() : '';
  if (!label) return null;

  const reason = typeof spotlightHonor.reason === 'string' ? spotlightHonor.reason.trim() : '';
  const awardedAt = formatAwardedDate(spotlightHonor.awardedAt);

  return { label, reason, awardedAt };
}

/**
 * Clean light-mode pill for admin-awarded Athlete Spotlight / Weekly Honors.
 * Zero emojis, zero decorative icons next to headings, high contrast.
 */
export const SpotlightBadge = ({ spotlightHonor, compact = false, className = '' }) => {
  const honor = normalizeSpotlightHonor(spotlightHonor);
  if (!honor) return null;

  if (compact) {
    return (
      <span
        data-testid="spotlight-badge"
        title={honor.reason || honor.label}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-50 border border-[#0A192F]/20 text-[#0A192F] text-[11px] font-bold tracking-tight max-w-full ${className}`}
      >
        <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#007A99] shrink-0">
          Honor
        </span>
        <span className="text-slate-300" aria-hidden="true">|</span>
        <span className="truncate">{honor.label}</span>
      </span>
    );
  }

  return (
    <div
      data-testid="spotlight-badge"
      className={`inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3 py-1.5 rounded-xl bg-slate-50 border border-[#0A192F]/20 text-[#0A192F] max-w-full ${className}`}
    >
      <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#007A99] shrink-0">
        Spotlight Honor
      </span>
      <span className="text-slate-300 hidden sm:inline" aria-hidden="true">|</span>
      <span className="text-xs font-extrabold text-[#0A192F] break-words">
        {honor.label}
      </span>
      {honor.reason && (
        <span className="text-xs font-medium text-slate-600 break-words">
          — {honor.reason}
        </span>
      )}
      {honor.awardedAt && (
        <span className="text-[11px] font-semibold text-slate-500 font-metric whitespace-nowrap">
          ({honor.awardedAt})
        </span>
      )}
    </div>
  );
};
