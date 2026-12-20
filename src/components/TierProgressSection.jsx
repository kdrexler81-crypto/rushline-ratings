// src/components/TierProgressSection.jsx
// Crisp light-mode Share & Progress module displaying SpotlightBadge,
// Tier Progress Meter (Developing -> Good -> Excellent -> Elite),
// Age/Position Percentile line (only when sampleSize >= 5), and Rating Card trigger.

import React from 'react';
import {
  TIER_DEFINITIONS,
  toBenchmarkScore,
  getTierProgress,
  formatOrdinalPercentile,
} from '../utils/ratingBenchmarks';
import { getBestEverMetrics } from '../utils/bestMetrics';
import { SpotlightBadge } from './SpotlightBadge';

export const TierProgressSection = ({
  player,
  percentileResult = null,
  showPercentileLine = true,
  heading = 'Share & Progress',
  actionLabel = 'Generate Rating Card',
  showActionButton = true,
  onOpenRatingCard,
  compact = false,
  className = '',
}) => {
  if (!player) return null;

  const best = getBestEverMetrics(player);
  const rawScoreCandidate = best.dnaScore ?? player.dnaScore ?? player.overallRating ?? null;
  const numericRaw =
    rawScoreCandidate !== null && rawScoreCandidate !== '' && Number.isFinite(Number(rawScoreCandidate))
      ? Number(rawScoreCandidate)
      : null;
  const hasScore = numericRaw !== null && numericRaw > 0;
  const benchmarkScore = hasScore ? toBenchmarkScore(numericRaw) : null;
  const progress = getTierProgress(benchmarkScore ?? 0);

  const activeTierIdx = TIER_DEFINITIONS.findIndex((t) => t.name === progress.currentTier);
  const validPercentile =
    percentileResult &&
    typeof percentileResult === 'object' &&
    Number.isFinite(percentileResult.percentile) &&
    Number.isFinite(percentileResult.sampleSize) &&
    percentileResult.sampleSize >= 5
      ? percentileResult
      : null;

  return (
    <section
      data-testid="tier-progress-section"
      className={`w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200 shadow-xs ${
        compact ? 'p-4 sm:p-5' : 'p-4 sm:p-6'
      } ${className}`}
    >
      {/* Top Row: Heading, SpotlightBadge, and Action Trigger */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm sm:text-base font-extrabold uppercase tracking-tight text-[#0A192F]">
              {heading}
            </h3>
            <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-slate-100 text-[#0A192F] border border-slate-200">
              {progress.currentTier}
            </span>
          </div>
          {player.spotlightHonor && (
            <div>
              <SpotlightBadge spotlightHonor={player.spotlightHonor} compact={compact} />
            </div>
          )}
        </div>

        {showActionButton && onOpenRatingCard && (
          <button
            type="button"
            onClick={onOpenRatingCard}
            data-testid="open-rating-card-btn"
            className="min-h-[40px] w-full sm:w-auto justify-center bg-[#0A192F] hover:bg-[#132F4C] text-white text-xs font-extrabold uppercase tracking-wider px-4 py-2 rounded-xl transition-colors shrink-0"
          >
            {actionLabel}
          </button>
        )}
      </div>

      {/* Tier Progress Meter */}
      <div className="pt-4 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-xs font-bold text-slate-600">
            Tier Progress
            {benchmarkScore !== null && (
              <span className="ml-2 font-metric text-[#0A192F]">
                Index {benchmarkScore.toFixed(1)} / 100
              </span>
            )}
          </p>
          <p
            data-testid="tier-points-to-next"
            className="text-xs font-extrabold text-[#007A99] font-metric"
          >
            {progress.nextTier
              ? `${progress.pointsToNext.toFixed(1)} pts to ${progress.nextTier}`
              : 'Elite Tier Achieved (90+)'}
          </p>
        </div>

        {/* 4-Step Segmented Meter: Developing -> Good -> Excellent -> Elite */}
        <div
          className="grid grid-cols-4 gap-1.5 sm:gap-2"
          role="progressbar"
          aria-label={`Tier progress: ${progress.currentTier}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress.progressPct}
        >
          {TIER_DEFINITIONS.map((tier, idx) => {
            const isPast = idx < activeTierIdx;
            const isCurrent = idx === activeTierIdx;
            const fillPct = isPast
              ? 100
              : isCurrent
              ? tier.name === 'Elite'
                ? 100
                : Math.max(hasScore ? 6 : 0, progress.progressPct)
              : 0;

            return (
              <div key={tier.name} className="min-w-0">
                <div className="h-2.5 w-full rounded-full bg-slate-100 border border-slate-200/80 overflow-hidden">
                  <div
                    style={{ width: `${fillPct}%` }}
                    className={`h-full rounded-full transition-all duration-300 ${
                      isCurrent || isPast ? 'bg-[#007A99]' : 'bg-transparent'
                    }`}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-1">
                  <span
                    className={`text-[10px] sm:text-[11px] font-extrabold uppercase tracking-tight truncate ${
                      isCurrent ? 'text-[#0A192F]' : isPast ? 'text-slate-700' : 'text-slate-400'
                    }`}
                  >
                    {tier.name}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Clean Percentile Line (rendered strictly when enabled and calculatePercentile returns non-null) */}
        {showPercentileLine && validPercentile && (
          <div
            data-testid="percentile-callout"
            className="pt-2 border-t border-slate-100 text-xs"
          >
            <span className="font-bold text-[#0A192F]">
              {validPercentile.cohortLabel && validPercentile.percentile > 0
                ? `Rated higher than ${Math.round(validPercentile.percentile)}% of ${validPercentile.cohortLabel} athletes`
                : `${formatOrdinalPercentile(validPercentile.percentile)} percentile${
                    validPercentile.cohortLabel ? ` among ${validPercentile.cohortLabel} athletes` : ''
                  }`}
            </span>
          </div>
        )}
      </div>
    </section>
  );
};
