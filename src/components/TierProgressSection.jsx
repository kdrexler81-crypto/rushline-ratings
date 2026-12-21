// src/components/TierProgressSection.jsx
// Single, compact light-mode "Tier Progress & Standing" card for FamilyDashboard Overview.
// Combines SpotlightBadge, thin 4-segment Tier bar (0-100 Index), and interactive PercentileRankBody
// with exact 0-100 scale parity and zero standalone Share Card header button.

import React from 'react';
import {
  TIER_DEFINITIONS,
  toBenchmarkScore,
  getTierProgress,
} from '../utils/ratingBenchmarks';
import { getBestEverMetrics } from '../utils/bestMetrics';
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

  const activeTopPercent = rankState.rankResult?.topPercent ?? null;

  return (
    <section
      data-testid="tier-progress-section"
      className={`w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 md:p-7 flex flex-col justify-between gap-4 ${className}`}
    >
      {/* Compact Single Header Row: Title + Tier Pill + Top X% Pill */}
      <div className="space-y-2.5 pb-3 border-b border-slate-200/80">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h3 className="text-lg font-bold uppercase tracking-tight text-[#0A192F] font-display">
              {heading}
            </h3>
            <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#F8FAFC] text-[#0A192F] border border-slate-200/80">
              {progress.currentTier}
            </span>
          </div>

          {activeTopPercent !== null && (
            <span
              data-testid="header-top-percent-pill"
              className="text-xs font-bold uppercase tracking-wider px-3 py-0.5 rounded-full bg-[#0A192F] text-[#00E5FF] font-metric tabular-nums shrink-0"
            >
              Top {activeTopPercent}%
            </span>
          )}
        </div>

        {player.spotlightHonor && (
          <div>
            <SpotlightBadge spotlightHonor={player.spotlightHonor} compact />
          </div>
        )}
      </div>

      {/* Compact Tier Bar: Index X.X / 100 on left, X.X pts to Next on right */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span className="text-sm font-semibold text-[#475569]">
            {benchmarkScore !== null ? (
              <span className="font-metric tabular-nums text-[#0A192F] font-bold">
                Index {benchmarkScore.toFixed(1)} / 100
              </span>
            ) : (
              'Tier Progress'
            )}
          </span>
          <span
            data-testid="tier-points-to-next"
            className="text-sm font-bold text-[#007A99] font-metric tabular-nums"
          >
            {progress.nextTier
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
      </div>

      {/* Embedded Compact Percentile Standing + Ladder + Filters + Inline Compare */}
      <PercentileRankBody player={player} state={rankState} isOwnProfile={isOwnProfile} />
    </section>
  );
};
