// src/components/TierProgressSection.jsx
// Single, compact light-mode "Tier Progress & Standing" card for FamilyDashboard Overview.
// Combines SpotlightBadge, thin 4-segment Tier bar (0-100 Index), and interactive PercentileRankBody
// with exact 0-100 scale parity and zero standalone Share Card header button.

import React from 'react';
import {
  TIER_DEFINITIONS,
  resolveAthleteRatingForDisplay,
  computeScoreDelta,
  computeNextMilestoneHint,
} from '../utils/ratingBenchmarks';
import { SpotlightBadge } from './SpotlightBadge';
import { usePercentileRankState, PercentileRankBody } from './PercentileRankCard';

export const TierProgressSection = ({
  player,
  roster = [],
  isOwnProfile = true,
  heading = 'Tier Progress & Standing',
  className = '',
}) => {
  const rankState = usePercentileRankState({
    player,
    roster,
    isLocked: false,
  });

  if (!player) return null;

  const rating = resolveAthleteRatingForDisplay(player);
  const hasScore = rating.score !== null && rating.score > 0;
  const isBelowSix = hasScore && rating.score < 6.0;
  const benchmarkScore = rating.benchmarkScore;
  const progress = rating.tierProgress;
  const isSelfReported = rating.source === 'self_reported';
  const activeTierIdx = TIER_DEFINITIONS.findIndex((t) => t.name === progress.currentTier);
  const scoreDelta = computeScoreDelta(player.combineHistory, rating.score);
  const showBaselineEstablished =
    hasScore &&
    !scoreDelta.improved &&
    (!scoreDelta.hasHistory || (Array.isArray(player.combineHistory) && player.combineHistory.length <= 1));
  const nextMilestoneHint = isBelowSix
    ? computeNextMilestoneHint(player, rating.score)
    : null;

  const activeTopPercent = rankState.rankResult?.topPercent ?? null;

  return (
    <section
      data-testid="tier-progress-section"
      data-rating-source={rating.source}
      className={`w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 md:p-7 flex flex-col justify-between gap-4 ${className}`}
    >
      {/* Compact Single Header Row: Title + Tier Pill + Source Indicator + Top X% Pill */}
      <div className="space-y-2.5 pb-3 border-b border-slate-200/80">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h3 className="text-lg font-bold uppercase tracking-tight text-[#0A192F] font-display">
              {heading}
            </h3>
            <span
              data-testid="tier-progress-current-tier"
              className="text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#F8FAFC] text-[#0A192F] border border-slate-200/80"
            >
              {progress.currentTier}
            </span>
            {showBaselineEstablished && (
              <span
                data-testid="tier-baseline-established-badge"
                className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#F8FAFC] text-[#0A192F] border border-[#0A192F]/20"
              >
                Baseline Established
              </span>
            )}
            {scoreDelta.improved && (
              <span
                data-testid="tier-score-delta-pill"
                className="text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#00E5FF] text-[#0A192F] font-metric tabular-nums"
              >
                +{scoreDelta.delta.toFixed(1)} Improvement
              </span>
            )}
            {isSelfReported && (
              <span
                data-testid="tier-progress-source-badge"
                className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-[#B8C4D0]"
              >
                {rating.badgeLabel} &bull; {rating.timingNote}
              </span>
            )}
          </div>

          {!isBelowSix && activeTopPercent !== null && (
            <span
              data-testid="header-top-percent-pill"
              className={`text-xs font-bold uppercase tracking-wider px-3 py-0.5 rounded-full font-metric tabular-nums shrink-0 ${
                isSelfReported
                  ? 'bg-slate-100 text-[#0A192F] border border-[#B8C4D0]'
                  : 'bg-[#0A192F] text-[#00E5FF]'
              }`}
            >
              {isSelfReported ? `Est. Top ${activeTopPercent}%` : `Top ${activeTopPercent}%`}
            </span>
          )}
        </div>

        {player.spotlightHonor && (
          <div>
            <SpotlightBadge spotlightHonor={player.spotlightHonor} compact />
          </div>
        )}
      </div>

      {/* Compact Tier Bar: Score & Index on left (softened when < 6.0), target on right */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span className="text-sm font-semibold text-[#475569]">
            {benchmarkScore !== null ? (
              isBelowSix ? (
                <span className="inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-metric tabular-nums text-[#0A192F] font-bold">
                  <span data-testid="tier-progress-score-value">{rating.score.toFixed(1)}</span>
                  <span className="text-slate-300 font-normal">&middot;</span>
                  <span
                    data-testid="tier-progress-foundation-label"
                    className="text-[#475569] font-semibold"
                  >
                    {progress.currentTier} &mdash; Foundation Stage
                  </span>
                </span>
              ) : (
                <span className="inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5 font-metric tabular-nums text-[#0A192F] font-bold">
                  <span data-testid="tier-progress-score-value">{rating.score.toFixed(1)}</span>
                  <span className="text-slate-300 font-normal">&middot;</span>
                  <span data-testid="tier-progress-index-value" className="text-[#475569] font-semibold">
                    Index {benchmarkScore.toFixed(1)} / 100
                  </span>
                </span>
              )
            ) : (
              'Tier Progress'
            )}
          </span>
          <span
            data-testid="tier-points-to-next"
            className="text-sm font-bold text-[#007A99] font-metric tabular-nums"
          >
            {isBelowSix
              ? `Building toward ${progress.nextTier || 'Good'} (6.0+)`
              : progress.nextTier
              ? `${progress.pointsToNext.toFixed(1)} pts to ${progress.nextTier}`
              : 'Elite Tier Achieved (90+)'}
          </span>
        </div>

        <div
          className="grid grid-cols-4 gap-2"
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
                <span
                  className={`mt-1.5 block text-xs font-bold uppercase tracking-tight truncate ${
                    isCurrent ? 'text-[#0A192F]' : isPast ? 'text-[#475569]' : 'text-slate-400'
                  }`}
                >
                  {tier.name}
                </span>
              </div>
            );
          })}
        </div>

        {nextMilestoneHint && (
          <div
            data-testid="tier-next-milestone-callout"
            className="mt-3 rounded-xl bg-[#F8FAFC] border border-slate-200/80 border-l-4 border-l-[#00E5FF] px-4 py-3 text-xs sm:text-sm font-medium text-[#0A192F] leading-relaxed"
          >
            <span className="font-extrabold text-[#007A99]">Next Milestone:</span>{' '}
            <span>{nextMilestoneHint}</span>
          </div>
        )}
      </div>

      {/* Embedded Compact Percentile Standing + Ladder + Filters + Inline Compare */}
      {isSelfReported && (
        <p className="text-xs font-medium text-[#475569] leading-relaxed">
          Calculated from Athlete Submitted metrics with hand-timed adjustments &mdash; attend a RushLine Verified combine for an official verified clinic ranking.
        </p>
      )}
      <PercentileRankBody
        player={player}
        state={rankState}
        isOwnProfile={isOwnProfile}
        isSelfReported={isSelfReported}
      />
    </section>
  );
};
