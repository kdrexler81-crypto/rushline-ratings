// src/utils/ratingBenchmarks.js
// Pure, deterministic benchmark helpers for Tier Progress and MileSplit-style Percentile Rankings.
// Never mutates inputs, performs no Firestore reads/writes, and keeps Max Speed excluded from dnaScore/tier math.

import {
  calculateDNAScore,
  extractMetricsFromPlayer,
  getGradeFromGradYear,
  isMiddleSchool,
} from './dnaScore';
import { getBestEverMetrics, parsePositiveNumber, parseBroadJumpInches } from './bestMetrics';
import {
  calculateSelfReportedDNAScore,
  hasVerifiedCombineMetrics,
} from './selfReportedMetrics';
import {
  isAthleteVerified,
  VERIFIED_BADGE_LABEL,
  UNVERIFIED_BADGE_LABEL,
} from '../config/verification';

/**
 * Locked Tier Thresholds (0–100 benchmark scale):
 * - Developing: < 60
 * - Good:       60–74 (60 <= score < 75)
 * - Excellent:  75–89 (75 <= score < 90)
 * - Elite:      90+   (score >= 90)
 */
export const TIER_DEFINITIONS = [
  { name: 'Developing', minScore: 0, nextTier: 'Good', nextThreshold: 60 },
  { name: 'Good', minScore: 60, nextTier: 'Excellent', nextThreshold: 75 },
  { name: 'Excellent', minScore: 75, nextTier: 'Elite', nextThreshold: 90 },
  { name: 'Elite', minScore: 90, nextTier: null, nextThreshold: null },
];

export const POSITIVE_TIER_LABELS = Object.freeze(
  TIER_DEFINITIONS.map((t) => t.name)
);

/**
 * Maps any positive RushLine Score (1.0–10.0 or 0–100 benchmark scale) strictly to one of the
 * four positive RushLine display tiers: Developing, Good, Excellent, or Elite.
 * Never returns "Average High School Player" / "Average HS Varsity" or negative phrasing.
 */
export function getPositiveTierLabel(rawScore) {
  const benchmark = toBenchmarkScore(rawScore);
  if (benchmark === null) return null;
  return getTierProgress(benchmark).currentTier;
}

export const BENCHMARK_METRICS = [
  {
    key: 'dnaScore',
    label: 'RushLine Score',
    shortLabel: 'RushLine Score',
    higherIsBetter: true,
    decimals: 1,
    placeholder: 'e.g. 8.6',
  },
  {
    key: 'sprint',
    label: '40-Yard Dash',
    shortLabel: '40-Yard Dash',
    higherIsBetter: false,
    decimals: 2,
    placeholder: 'e.g. 5.05',
  },
  {
    key: 'mph',
    label: '10m Fly (Max Speed)',
    shortLabel: 'Max Speed',
    higherIsBetter: true,
    decimals: 1,
    placeholder: 'e.g. 18.2',
  },
  {
    key: 'shuttle',
    label: '5-10-5 Shuttle',
    shortLabel: '5-10-5 Shuttle',
    higherIsBetter: false,
    decimals: 2,
    placeholder: 'e.g. 4.65',
  },
  {
    key: 'lDrill',
    label: '3-Cone Drill',
    shortLabel: '3-Cone Drill',
    higherIsBetter: false,
    decimals: 2,
    placeholder: 'e.g. 7.45',
  },
  {
    key: 'broad',
    label: 'Broad Jump',
    shortLabel: 'Broad Jump',
    higherIsBetter: true,
    decimals: 1,
    placeholder: 'e.g. 88 or 7\'4"',
  },
];

export const POSITION_FILTER_OPTIONS = [
  { value: 'all', label: 'All Positions', pluralLabel: 'athletes' },
  { value: 'QB', label: 'QB', pluralLabel: 'QBs' },
  { value: 'WR', label: 'WR', pluralLabel: 'WRs' },
  { value: 'DB', label: 'DB', pluralLabel: 'DBs' },
  { value: 'WR_DB', label: 'WR / DB', pluralLabel: 'WR / DBs' },
  { value: 'RUSHER', label: 'Rusher / LB', pluralLabel: 'Rushers / LBs' },
  { value: 'ATH', label: 'ATH', pluralLabel: 'ATHs' },
];

export const GRADE_FILTER_OPTIONS = [
  { value: 'all', label: 'All Grades', groupPhrase: 'all' },
  { value: 'ms', label: 'Middle School (6th–8th)', groupPhrase: 'Middle School' },
  { value: '9', label: 'Freshman', groupPhrase: 'Freshman' },
  { value: '10', label: 'Sophomore', groupPhrase: 'Sophomore' },
  { value: '11', label: 'Junior', groupPhrase: 'Junior' },
  { value: '12', label: 'Senior', groupPhrase: 'Senior' },
];

const POSITION_GROUP_MAP = {
  QB: 'QB',
  WR: 'WR_DB',
  DB: 'WR_DB',
  WR_DB: 'WR_DB',
  RB: 'WR_DB',
  TE: 'WR_DB',
  C: 'WR_DB',
  RUSH: 'RUSHER',
  RUSHER: 'RUSHER',
  LB: 'RUSHER',
  ATH: 'ATH',
};

const POSITION_GROUP_LABELS = {
  QB: 'QB',
  WR_DB: 'WR / DB',
  RUSHER: 'Rusher / LB',
  ATH: 'ATH',
};

function parseFiniteNumber(raw) {
  if (raw === null || raw === undefined || typeof raw === 'boolean') return null;
  if (typeof raw === 'string' && raw.trim() === '') return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}

/**
 * Converts a stored dnaScore into the 0–100 benchmark tier scale without altering dnaScore.js math.
 * - Live dnaScore.js scores live on 1.0–10.0 (e.g. 8.6 -> 86.0).
 * - Scores already on the 0–100 scale (> 10) pass through clamped to [0, 100].
 * - Blank, null, NaN, or non-positive scores return null.
 */
export function toBenchmarkScore(rawScore) {
  const num = parseFiniteNumber(rawScore);
  if (num === null || num <= 0) return null;
  if (num <= 10) {
    return Number((num * 10).toFixed(1));
  }
  return Number(Math.min(100, num).toFixed(1));
}

/**
 * Computes tier standing and progress toward the next tier using locked thresholds:
 * Developing (<60) -> Good (60–74) -> Excellent (75–89) -> Elite (90+).
 *
 * Safely handles null, undefined, "", NaN, and negative values without throwing or returning NaN.
 */
export function getTierProgress(dnaScore) {
  const parsed = parseFiniteNumber(dnaScore);
  const safeScore = parsed === null ? 0 : Math.max(0, parsed);

  if (safeScore >= 90) {
    return {
      currentTier: 'Elite',
      nextTier: null,
      minScore: 90,
      nextThreshold: null,
      pointsToNext: 0,
      progressPct: 100,
    };
  }

  let tier = TIER_DEFINITIONS[0];
  if (safeScore >= 75) {
    tier = TIER_DEFINITIONS[2];
  } else if (safeScore >= 60) {
    tier = TIER_DEFINITIONS[1];
  }

  const pointsToNext = Number(Math.max(0, tier.nextThreshold - safeScore).toFixed(1));
  const span = tier.nextThreshold - tier.minScore;
  const rawPct = span > 0 ? ((safeScore - tier.minScore) / span) * 100 : 0;
  const progressPct = Math.max(0, Math.min(99, Math.round(rawPct)));

  return {
    currentTier: tier.name,
    nextTier: tier.nextTier,
    minScore: tier.minScore,
    nextThreshold: tier.nextThreshold,
    pointsToNext,
    progressPct,
  };
}

/**
 * Computes an interpolated quantile value from an array sorted worst -> best.
 */
function interpolateQuantile(sortedWorstToBest, percentileStop) {
  const n = sortedWorstToBest.length;
  if (n === 0) return null;
  if (n === 1) return Number(sortedWorstToBest[0].toFixed(2));
  const clampedPct = Math.max(0, Math.min(100, percentileStop));
  const pos = (clampedPct / 100) * (n - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const frac = pos - lo;
  const rawVal = sortedWorstToBest[lo] + frac * (sortedWorstToBest[hi] - sortedWorstToBest[lo]);
  return Number(rawVal.toFixed(2));
}

/**
 * Builds compact neighboring percentile ladder rows around `percentileBetterThan`
 * (e.g. +4%, +2%, Your Position, -2%), ordered best-to-worst.
 * Contains strictly aggregate percentile numbers and numeric values — zero athlete PII.
 */
function buildNeighboringLadder(numericValue, sortedWorstToBest, percentileBetterThan) {
  const aboveStops = [];
  const belowStops = [];

  for (const offset of [4, 2]) {
    const candidate = percentileBetterThan + offset;
    if (candidate <= 99 && candidate > percentileBetterThan) {
      aboveStops.push(candidate);
    }
  }
  if (aboveStops.length === 0 && percentileBetterThan < 99) {
    aboveStops.push(99);
  }

  const desiredBelowCount = Math.max(1, 3 - aboveStops.length);
  for (let i = 1; i <= desiredBelowCount + 2 && belowStops.length < desiredBelowCount; i += 1) {
    const candidate = percentileBetterThan - i * 2;
    if (candidate >= 1 && candidate < percentileBetterThan) {
      belowStops.push(candidate);
    }
  }

  // If athlete is near the very bottom (e.g. 0% or 1%), pad above stops so ladder has 3-4 rows
  if (aboveStops.length + belowStops.length < 3) {
    for (const extraOffset of [6, 8]) {
      const candidate = percentileBetterThan + extraOffset;
      if (candidate <= 99 && !aboveStops.includes(candidate) && aboveStops.length + belowStops.length < 3) {
        aboveStops.unshift(candidate);
      }
    }
  }

  const rows = [];
  for (const pct of aboveStops) {
    rows.push({
      label: `${pct}%`,
      percentile: pct,
      value: interpolateQuantile(sortedWorstToBest, pct),
      isCurrent: false,
    });
  }

  rows.push({
    label: 'Your Position',
    percentile: percentileBetterThan,
    value: Number(numericValue.toFixed(2)),
    isCurrent: true,
  });

  for (const pct of belowStops) {
    rows.push({
      label: `${pct}%`,
      percentile: pct,
      value: interpolateQuantile(sortedWorstToBest, pct),
      isCurrent: false,
    });
  }

  return rows;
}

/**
 * MileSplit-style percentile rank & neighboring ladder calculator.
 *
 * Silently returns null if `value` is invalid or `cohortValues` has fewer than
 * `minCohortSize` (default 5) valid numeric values.
 */
export function calculatePercentileRank(
  value,
  cohortValues,
  { higherIsBetter = true, minCohortSize = 5 } = {}
) {
  const numericValue = parseFiniteNumber(value);
  if (numericValue === null) return null;
  if (!Array.isArray(cohortValues)) return null;

  const validCohort = [];
  for (const item of cohortValues) {
    const n = parseFiniteNumber(item);
    if (n !== null) {
      validCohort.push(n);
    }
  }

  const requiredSize =
    Number.isFinite(Number(minCohortSize)) && Number(minCohortSize) > 0
      ? Math.floor(Number(minCohortSize))
      : 5;

  if (validCohort.length < requiredSize) {
    return null;
  }

  let betterThanCount = 0;
  for (const peerVal of validCohort) {
    if (higherIsBetter ? numericValue > peerVal : numericValue < peerVal) {
      betterThanCount += 1;
    }
  }

  const rawPercentile = (betterThanCount / validCohort.length) * 100;
  const percentileBetterThan = Math.max(0, Math.min(99, Math.round(rawPercentile)));
  const topPercent = Math.max(1, 100 - percentileBetterThan);

  // Sort worst -> best so higher percentile stops always yield better metric values
  const sortedWorstToBest = [...validCohort].sort((a, b) =>
    higherIsBetter ? a - b : b - a
  );
  const ladder = buildNeighboringLadder(numericValue, sortedWorstToBest, percentileBetterThan);

  return {
    percentileBetterThan,
    topPercent,
    ladder,
  };
}

/**
 * Backwards-compatible wrapper around calculatePercentileRank returning `{ percentile, sampleSize }`.
 */
export function calculatePercentile(
  value,
  cohortValues,
  { minCohortSize = 5, lowerIsBetter = false } = {}
) {
  const ranked = calculatePercentileRank(value, cohortValues, {
    higherIsBetter: !lowerIsBetter,
    minCohortSize,
  });
  if (!ranked) return null;

  const validCount = Array.isArray(cohortValues)
    ? cohortValues.reduce((acc, item) => acc + (parseFiniteNumber(item) !== null ? 1 : 0), 0)
    : 0;

  return {
    percentile: ranked.percentileBetterThan,
    sampleSize: validCount,
  };
}

/**
 * Normalizes an athlete's primary position into RushLine's position groups.
 */
export function getPositionGroup(playerOrPos) {
  const raw =
    typeof playerOrPos === 'string'
      ? playerOrPos
      : playerOrPos?.primaryPos || playerOrPos?.pos || playerOrPos?.position || 'ATH';
  const normalized = String(raw || 'ATH').trim().toUpperCase();
  return POSITION_GROUP_MAP[normalized] || 'ATH';
}

export function getPositionGroupLabel(groupKey) {
  return POSITION_GROUP_LABELS[groupKey] || 'ATH';
}

/**
 * Resolves numeric grade (6–12) for an athlete, honoring Middle School (6th–8th) scaling.
 */
export function getPlayerGrade(player) {
  if (!player || typeof player !== 'object') return 10;
  if (player.grade !== undefined && player.grade !== null && player.grade !== '') {
    const g = Number(player.grade);
    if (Number.isFinite(g)) return Math.max(5, Math.min(12, g));
  }
  return getGradeFromGradYear(player.gradYear);
}

/**
 * Maps an athlete to their default Grade / Age Group dropdown value.
 */
export function getDefaultGradeFilterForPlayer(player) {
  const grade = getPlayerGrade(player);
  if (grade <= 8) return 'ms';
  if (grade === 9) return '9';
  if (grade === 10) return '10';
  if (grade === 11) return '11';
  return '12';
}

/**
 * Segments athletes by Middle School (6th–8th) vs High School (9th–12th) scaling band.
 */
export function getAgeGradeBand(player) {
  if (!player || typeof player !== 'object') {
    return { key: 'HS', label: 'High School', shortLabel: 'HS', grade: 10, isMS: false };
  }
  const grade = getPlayerGrade(player);
  const ms = isMiddleSchool({ ...player, grade });
  if (ms) {
    return {
      key: 'MS',
      label: 'Middle School (6th–8th)',
      shortLabel: 'Middle School',
      grade,
      isMS: true,
    };
  }
  return {
    key: 'HS',
    label: 'High School (9th–12th)',
    shortLabel: 'High School',
    grade,
    isMS: false,
  };
}

/**
 * Single shared resolver for athlete score, tier, and verification badge across
 * Tier Progress & Standing, Percentile Standing, and Share Rating Card.
 *
 * - Verified athletes (`isAthleteVerified(player)`): strictly preserve official verified score
 *   (never overridden by `selfReportedMetrics`).
 * - Unverified athletes with valid `selfReportedMetrics`: hand-timed adjusted score via
 *   `calculateSelfReportedDNAScore(player)` badged `Athlete Submitted` + `Hand-Timed Adjusted`.
 * - Neither: `{ source: 'none', score: null, tier: null, ... }`.
 */
export function resolveAthleteRatingForDisplay(player) {
  if (!player || typeof player !== 'object') {
    return {
      source: 'none',
      score: null,
      benchmarkScore: null,
      tier: null,
      tierProgress: getTierProgress(0),
      badgeLabel: UNVERIFIED_BADGE_LABEL,
      timingNote: null,
      isVerified: false,
      isSelfReported: false,
      weightCoverage: 0,
    };
  }

  const verified = isAthleteVerified(player);
  const best = getBestEverMetrics(player);
  const officialRaw = best.dnaScore ?? player.dnaScore ?? player.overallRating ?? null;
  const officialNum = parseFiniteNumber(officialRaw);
  const hasOfficialScore = officialNum !== null && officialNum > 0;

  if (verified) {
    let resolvedScore = hasOfficialScore ? officialNum : null;

    // Fallback: if a verified athlete has official clinic metrics on file (metrics,
    // verifiedMetrics, or combineHistory) but top-level dnaScore is missing/0, compute
    // their official v2.1 score from verified clinic metrics only (never selfReportedMetrics).
    if (resolvedScore === null) {
      const mergedVerifiedMetrics = {
        ...(player.metrics && typeof player.metrics === 'object' ? player.metrics : {}),
        ...(player.verifiedMetrics && typeof player.verifiedMetrics === 'object'
          ? player.verifiedMetrics
          : {}),
      };
      const recalc = calculateDNAScore({
        player: {
          ...player,
          metrics: mergedVerifiedMetrics,
        },
      });
      if (Number.isFinite(recalc?.score) && recalc.score > 0) {
        resolvedScore = recalc.score;
      }
    }

    if (resolvedScore !== null && resolvedScore > 0) {
      const score = Number(resolvedScore.toFixed(1));
      const benchmarkScore = toBenchmarkScore(score);
      const tierProgress = getTierProgress(benchmarkScore ?? 0);
      return {
        source: 'verified',
        score,
        benchmarkScore,
        tier: tierProgress.currentTier,
        tierProgress,
        badgeLabel: VERIFIED_BADGE_LABEL,
        timingNote: null,
        isVerified: true,
        isSelfReported: false,
        weightCoverage: 1,
      };
    }

    // If a profile was previously saved with `isVerified: true` and `dnaScore: 0`
    // (no valid verified combine metrics), fall back to `selfReportedMetrics` when present.
    if (!hasVerifiedCombineMetrics(player)) {
      const selfScore = calculateSelfReportedDNAScore(player);
      if (selfScore.isUnverifiedPreview && selfScore.score > 0) {
        const score = Number(selfScore.score.toFixed(1));
        const benchmarkScore = toBenchmarkScore(score);
        const tierProgress = getTierProgress(benchmarkScore ?? 0);
        return {
          source: 'self_reported',
          score,
          benchmarkScore,
          tier: tierProgress.currentTier,
          tierProgress,
          badgeLabel: UNVERIFIED_BADGE_LABEL,
          timingNote: 'Hand-Timed Adjusted',
          isVerified: false,
          isSelfReported: true,
          weightCoverage: selfScore.weightCoverage,
          divisionTierLabel: tierProgress.currentTier,
          isMS: selfScore.isMS,
          grade: selfScore.grade,
        };
      }
    }

    return {
      source: 'none',
      score: null,
      benchmarkScore: null,
      tier: null,
      tierProgress: getTierProgress(0),
      badgeLabel: VERIFIED_BADGE_LABEL,
      timingNote: null,
      isVerified: true,
      isSelfReported: false,
      weightCoverage: 0,
    };
  }

  const selfScore = calculateSelfReportedDNAScore(player);
  if (selfScore.isUnverifiedPreview && selfScore.score > 0) {
    const score = Number(selfScore.score.toFixed(1));
    const benchmarkScore = toBenchmarkScore(score);
    const tierProgress = getTierProgress(benchmarkScore ?? 0);
    return {
      source: 'self_reported',
      score,
      benchmarkScore,
      tier: tierProgress.currentTier,
      tierProgress,
      badgeLabel: UNVERIFIED_BADGE_LABEL,
      timingNote: 'Hand-Timed Adjusted',
      isVerified: false,
      isSelfReported: true,
      weightCoverage: selfScore.weightCoverage,
      divisionTierLabel: tierProgress.currentTier,
      isMS: selfScore.isMS,
      grade: selfScore.grade,
    };
  }

  if (hasOfficialScore) {
    const score = Number(officialNum.toFixed(1));
    const benchmarkScore = toBenchmarkScore(score);
    const tierProgress = getTierProgress(benchmarkScore ?? 0);
    return {
      source: 'unverified_legacy',
      score,
      benchmarkScore,
      tier: tierProgress.currentTier,
      tierProgress,
      badgeLabel: UNVERIFIED_BADGE_LABEL,
      timingNote: null,
      isVerified: false,
      isSelfReported: false,
      weightCoverage: 1,
    };
  }

  return {
    source: 'none',
    score: null,
    benchmarkScore: null,
    tier: null,
    tierProgress: getTierProgress(0),
    badgeLabel: UNVERIFIED_BADGE_LABEL,
    timingNote: null,
    isVerified: false,
    isSelfReported: false,
    weightCoverage: 0,
  };
}

/**
 * Returns the resolved positive RushLine Score (1-decimal number) or null if unrated.
 * Uses resolveAthleteRatingForDisplay as the single source of truth across
 * ProfilePage, Leaderboard, Featured Athletes, RecruiterPortal, and Roster views.
 */
export function getResolvedRushLineScore(player) {
  const { score } = resolveAthleteRatingForDisplay(player);
  return Number.isFinite(score) && score > 0 ? score : null;
}

/**
 * Formats an athlete's resolved RushLine Score to 1 decimal place (e.g. "8.6"),
 * rendering `fallback` ("—") instead of a misleading "0.0" when uncalculated.
 */
export function formatResolvedRushLineScore(player, fallback = '—') {
  const score = getResolvedRushLineScore(player);
  return score !== null ? score.toFixed(1) : fallback;
}

/**
 * Extracts a numeric metric value for a player without ever modifying dnaScore math.
 * - `dnaScore` reads from resolveAthleteRatingForDisplay(player) (never Max Speed).
 * - Other metrics read from getBestEverMetrics(player).numeric, falling back to
 *   selfReportedMetrics for unverified athletes when no verified clinic mark exists.
 */
export function extractPlayerMetricValue(player, metricKey) {
  if (!player || typeof player !== 'object') return null;

  if (metricKey === 'dnaScore') {
    return resolveAthleteRatingForDisplay(player).score;
  }

  const best = getBestEverMetrics(player);
  const verifiedVal =
    metricKey === 'broad'
      ? best.numeric.broadInches
      : metricKey === 'sprint'
      ? best.numeric.sprint
      : metricKey === 'mph'
      ? best.numeric.mph
      : metricKey === 'shuttle'
      ? best.numeric.shuttle
      : metricKey === 'lDrill'
      ? best.numeric.lDrill
      : null;

  if (verifiedVal !== null) return verifiedVal;

  if (
    (!isAthleteVerified(player) || !hasVerifiedCombineMetrics(player)) &&
    player.selfReportedMetrics &&
    typeof player.selfReportedMetrics === 'object'
  ) {
    const selfVal = parseFiniteNumber(player.selfReportedMetrics[metricKey]);
    if (selfVal !== null && selfVal > 0) {
      return selfVal;
    }
  }

  return null;
}

/**
 * Parses a user-entered "what-if" comparison input for a given metric key.
 */
export function parseMetricInputValue(metricKey, rawInput) {
  if (metricKey === 'broad') {
    return parseBroadJumpInches(rawInput);
  }
  return parsePositiveNumber(rawInput);
}

/**
 * Formats a metric value for clean display in summary copy and ladder rows.
 */
export function formatBenchmarkMetricValue(metricKey, value) {
  const num = parseFiniteNumber(value);
  if (num === null) return '—';

  if (metricKey === 'dnaScore') {
    return num.toFixed(1);
  }
  if (metricKey === 'sprint' || metricKey === 'shuttle' || metricKey === 'lDrill') {
    return `${num.toFixed(2)}s`;
  }
  if (metricKey === 'mph') {
    return `${num.toFixed(1)} mph`;
  }
  if (metricKey === 'broad') {
    if (num >= 36) {
      const feet = Math.floor(num / 12);
      const rem = Number((num - feet * 12).toFixed(1));
      return `${feet}'${rem}"`;
    }
    return `${Number(num.toFixed(1))}"`;
  }
  return String(Number(num.toFixed(2)));
}

function matchesGradeFilter(player, gradeFilter) {
  if (!gradeFilter || gradeFilter === 'all') return true;
  const grade = getPlayerGrade(player);
  if (gradeFilter === 'ms') return grade <= 8;
  return String(grade) === String(gradeFilter);
}

function matchesPositionFilter(player, positionFilter) {
  if (!positionFilter || positionFilter === 'all') return true;
  const rawPos = String(player?.primaryPos || player?.pos || player?.position || '')
    .trim()
    .toUpperCase();
  if (positionFilter === 'QB') return rawPos === 'QB';
  if (positionFilter === 'WR') return rawPos === 'WR';
  if (positionFilter === 'DB') return rawPos === 'DB';
  if (positionFilter === 'WR_DB') return getPositionGroup(player) === 'WR_DB';
  if (positionFilter === 'RUSHER') return getPositionGroup(player) === 'RUSHER';
  if (positionFilter === 'ATH') return rawPos === 'ATH';
  return rawPos === positionFilter;
}

/**
 * Builds a privacy-safe array of numeric metric values from `roster` filtered by
 * grade/age group (honoring Middle School 6th-8th scaling) and position.
 * Returns strictly numeric values — never names, IDs, or PII.
 */
export function getFilteredMetricCohort(
  roster,
  { metricKey = 'dnaScore', positionFilter = 'all', gradeFilter = 'all' } = {}
) {
  if (!Array.isArray(roster)) return [];

  const values = [];
  for (const candidate of roster) {
    if (!candidate || typeof candidate !== 'object') continue;
    if (candidate.isHidden === true || candidate.profileHidden === true) continue;
    if (!matchesGradeFilter(candidate, gradeFilter)) continue;
    if (!matchesPositionFilter(candidate, positionFilter)) continue;

    const val = extractPlayerMetricValue(candidate, metricKey);
    if (val !== null) {
      values.push(val);
    }
  }
  return values;
}

/**
 * Builds a clean, readable group phrase for summary copy (e.g., "Juniors", "Middle School QBs", "all athletes").
 */
export function buildSelectedGroupLabel(gradeFilter = 'all', positionFilter = 'all') {
  const posMeta = POSITION_FILTER_OPTIONS.find((p) => p.value === positionFilter);
  const posPlural = posMeta ? posMeta.pluralLabel : 'athletes';

  if (gradeFilter === 'all' && positionFilter === 'all') {
    return 'all athletes';
  }
  if (gradeFilter === 'all') {
    return `all ${posPlural}`;
  }
  if (positionFilter === 'all') {
    if (gradeFilter === 'ms') return 'Middle School athletes';
    if (gradeFilter === '9') return 'Freshmen';
    if (gradeFilter === '10') return 'Sophomores';
    if (gradeFilter === '11') return 'Juniors';
    if (gradeFilter === '12') return 'Seniors';
    return 'athletes';
  }

  const gradeMeta = GRADE_FILTER_OPTIONS.find((g) => g.value === gradeFilter);
  const gradePrefix = gradeMeta ? gradeMeta.groupPhrase : '';
  return `${gradePrefix} ${posPlural}`.trim();
}

/**
 * Extracts a player's benchmark score (0–100 scale) via resolveAthleteRatingForDisplay.
 * Explicitly ignores Max Speed (mph / maxSpeed / fly10m).
 */
function extractPlayerBenchmarkScore(player) {
  if (!player || typeof player !== 'object') return null;
  return resolveAthleteRatingForDisplay(player).benchmarkScore;
}

/**
 * Computes an athlete's RushLine Score percentile within their Middle School or High School cohort:
 * 1. First attempts age/grade band + position group cohort (requires >= minCohortSize).
 * 2. Falls back to overall age/grade band if position bucket < minCohortSize.
 * 3. Returns null if overall age/grade band < minCohortSize or score is missing.
 *
 * Strictly ignores Max Speed (mph / 10m fly).
 */
export function getPlayerPercentileBenchmark(player, roster, { minCohortSize = 5 } = {}) {
  if (!player || typeof player !== 'object' || !Array.isArray(roster)) return null;

  const playerScore = extractPlayerBenchmarkScore(player);
  if (playerScore === null) return null;

  const band = getAgeGradeBand(player);
  const posGroup = getPositionGroup(player);
  const posLabel = getPositionGroupLabel(posGroup);

  const bandPeers = [];
  const positionPeers = [];

  for (const candidate of roster) {
    if (!candidate || typeof candidate !== 'object') continue;
    if (candidate.isHidden === true || candidate.profileHidden === true) continue;

    const candidateScore = extractPlayerBenchmarkScore(candidate);
    if (candidateScore === null) continue;

    const candidateBand = getAgeGradeBand(candidate);
    if (candidateBand.key !== band.key) continue;

    bandPeers.push(candidateScore);
    if (getPositionGroup(candidate) === posGroup) {
      positionPeers.push(candidateScore);
    }
  }

  const posRank = calculatePercentileRank(playerScore, positionPeers, {
    higherIsBetter: true,
    minCohortSize,
  });
  if (posRank) {
    return {
      percentile: posRank.percentileBetterThan,
      percentileBetterThan: posRank.percentileBetterThan,
      topPercent: posRank.topPercent,
      sampleSize: positionPeers.length,
      scope: 'position',
      ageBand: band.key,
      positionGroup: posGroup,
      cohortLabel: `${band.shortLabel} ${posLabel}`,
    };
  }

  const bandRank = calculatePercentileRank(playerScore, bandPeers, {
    higherIsBetter: true,
    minCohortSize,
  });
  if (bandRank) {
    return {
      percentile: bandRank.percentileBetterThan,
      percentileBetterThan: bandRank.percentileBetterThan,
      topPercent: bandRank.topPercent,
      sampleSize: bandPeers.length,
      scope: 'ageBand',
      ageBand: band.key,
      positionGroup: null,
      cohortLabel: band.label,
    };
  }

  return null;
}

/**
 * Formats an integer percentile (0–99) as an ordinal string (e.g. 82 -> "82nd").
 */
export function formatOrdinalPercentile(percentile) {
  const n = parseFiniteNumber(percentile);
  if (n === null) return '';
  const rounded = Math.max(0, Math.min(99, Math.round(n)));
  const mod100 = rounded % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${rounded}th`;
  const mod10 = rounded % 10;
  if (mod10 === 1) return `${rounded}st`;
  if (mod10 === 2) return `${rounded}nd`;
  if (mod10 === 3) return `${rounded}rd`;
  return `${rounded}th`;
}

function extractCombineSessionScore(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const raw =
    entry.dnaScore ??
    entry.overallRating ??
    entry.score ??
    entry.metrics?.dnaScore ??
    entry.metrics?.overallRating ??
    entry.metrics?.score ??
    null;
  const parsed = parseFiniteNumber(raw);
  return parsed !== null && parsed > 0 ? Number(parsed.toFixed(1)) : null;
}

function parseSessionTimestamp(entry, fallbackIdx) {
  if (!entry || typeof entry !== 'object') return { valid: false, ts: fallbackIdx };
  const raw = entry.date ?? entry.timestamp ?? entry.combineDate ?? null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return { valid: true, ts: raw };
  }
  if (typeof raw === 'string' && raw.trim()) {
    const t = Date.parse(raw.trim());
    if (!Number.isNaN(t)) {
      return { valid: true, ts: t };
    }
  }
  return { valid: false, ts: fallbackIdx };
}

/**
 * Compares the latest verified/recorded score against the earliest session in `combineHistory`.
 * Handles missing, empty, or single-entry histories safely without NaN.
 */
export function computeScoreDelta(combineHistory, currentScore) {
  const currentParsed = parseFiniteNumber(currentScore);
  const cleanCurrent =
    currentParsed !== null && currentParsed > 0 ? Number(currentParsed.toFixed(1)) : null;

  const entries = Array.isArray(combineHistory)
    ? combineHistory
        .map((entry, idx) => ({
          score: extractCombineSessionScore(entry),
          idx,
          time: parseSessionTimestamp(entry, idx),
        }))
        .filter((item) => item.score !== null)
    : [];

  if (entries.length >= 2 && entries.every((e) => e.time.valid)) {
    entries.sort((a, b) => a.time.ts - b.time.ts || a.idx - b.idx);
  }

  if (entries.length === 0) {
    return {
      hasHistory: false,
      delta: 0,
      previousScore: null,
      latestScore: cleanCurrent,
      improved: false,
    };
  }

  if (entries.length === 1) {
    const firstScore = entries[0].score;
    // If currentScore differs from the single recorded history entry (e.g. newer top-level update),
    // treat the single history entry as previousScore; otherwise it is a single-session baseline.
    if (cleanCurrent !== null && cleanCurrent !== firstScore) {
      const rawDelta = Number((cleanCurrent - firstScore).toFixed(1));
      const delta = rawDelta === 0 ? 0 : rawDelta;
      return {
        hasHistory: true,
        delta,
        previousScore: firstScore,
        latestScore: cleanCurrent,
        improved: delta > 0,
      };
    }

    return {
      hasHistory: false,
      delta: 0,
      previousScore: null,
      latestScore: cleanCurrent ?? firstScore,
      improved: false,
    };
  }

  const previousScore = entries[0].score;
  const latestHistoryScore = entries[entries.length - 1].score;
  const latestScore = cleanCurrent !== null ? cleanCurrent : latestHistoryScore;
  const rawDelta = Number((latestScore - previousScore).toFixed(1));
  const delta = rawDelta === 0 ? 0 : rawDelta;

  return {
    hasHistory: true,
    delta,
    previousScore,
    latestScore,
    improved: delta > 0,
  };
}

const MILESTONE_STATIONS = [
  {
    key: 'forty',
    selfKey: 'sprint',
    label: '40-yd dash',
    lowerIsBetter: true,
    step: 0.01,
    realisticStep: 0.20,
    maxDelta: 1.50,
    scaleUnit: 0.20,
  },
  {
    key: 'shuttle',
    selfKey: 'shuttle',
    label: '5-10-5',
    lowerIsBetter: true,
    step: 0.01,
    realisticStep: 0.15,
    maxDelta: 1.20,
    scaleUnit: 0.15,
  },
  {
    key: 'threeCone',
    selfKey: 'lDrill',
    label: 'L-drill',
    lowerIsBetter: true,
    step: 0.01,
    realisticStep: 0.20,
    maxDelta: 1.80,
    scaleUnit: 0.20,
  },
  {
    key: 'vertical',
    selfKey: 'vertical',
    label: 'vertical jump',
    lowerIsBetter: false,
    step: 0.5,
    realisticStep: 2.0,
    maxDelta: 12.0,
    scaleUnit: 2.0,
  },
  {
    key: 'broad',
    selfKey: 'broad',
    label: 'broad jump',
    lowerIsBetter: false,
    step: 1.0,
    realisticStep: 4.0,
    maxDelta: 24.0,
    scaleUnit: 4.0,
  },
];

function formatJumpDeltaInches(delta) {
  const rounded = Number(delta.toFixed(1));
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function buildMilestoneMetrics(player) {
  const verified = isAthleteVerified(player);
  const mergedBaseMetrics = {
    ...(player.metrics && typeof player.metrics === 'object' ? player.metrics : {}),
    ...(player.verifiedMetrics && typeof player.verifiedMetrics === 'object'
      ? player.verifiedMetrics
      : {}),
  };

  const extracted = extractMetricsFromPlayer({
    ...player,
    metrics: mergedBaseMetrics,
  });

  let usedSelfReported = false;
  if (
    (!verified || !hasVerifiedCombineMetrics(player)) &&
    player.selfReportedMetrics &&
    typeof player.selfReportedMetrics === 'object'
  ) {
    for (const station of MILESTONE_STATIONS) {
      if (extracted[station.key] === '' || extracted[station.key] === undefined) {
        const selfVal = parseFiniteNumber(player.selfReportedMetrics[station.selfKey]);
        if (selfVal !== null && selfVal > 0) {
          extracted[station.key] = selfVal;
          usedSelfReported = true;
        }
      }
    }
  }

  return { metrics: extracted, isUnverified: !verified || usedSelfReported };
}

/**
 * Computes the smallest realistic single-station improvement (across recorded 40-yd, 5-10-5,
 * L-drill, vertical jump, and broad jump) needed to reach the next RushLine tier using
 * read-only dnaScore.js / ratingBenchmarks.js logic.
 */
export function computeNextMilestoneHint(player, effectiveScore) {
  const fallbackNoMetrics =
    'Record combine measurables at an upcoming camp to see your personalized next-tier target.';

  if (!player || typeof player !== 'object') {
    return fallbackNoMetrics;
  }

  const parsedInput = parseFiniteNumber(effectiveScore);
  const resolvedScore =
    parsedInput !== null && parsedInput > 0
      ? parsedInput > 10
        ? Number((parsedInput / 10).toFixed(1))
        : Number(parsedInput.toFixed(1))
      : resolveAthleteRatingForDisplay(player).score;

  const benchmarkScore = toBenchmarkScore(resolvedScore);
  const tierProgress = getTierProgress(benchmarkScore ?? 0);

  if (!tierProgress.nextTier || tierProgress.nextThreshold === null) {
    return "You've reached the Elite tier — keep sharpening your verified laser marks.";
  }

  const targetTenPoint = Number((tierProgress.nextThreshold / 10).toFixed(1));
  const { metrics, isUnverified } = buildMilestoneMetrics(player);

  const recordedStations = MILESTONE_STATIONS.filter((st) => {
    const val = parseFiniteNumber(metrics[st.key]);
    return val !== null && val > 0;
  });

  if (recordedStations.length === 0) {
    return fallbackNoMetrics;
  }

  const position = player.primaryPos || player.pos || 'ATH';
  const grade = getPlayerGrade(player);
  const scoreWith = (overrideMetrics) =>
    calculateDNAScore({
      metrics: overrideMetrics,
      position,
      grade,
      gradYear: player.gradYear,
      speedVerifications: isUnverified ? undefined : player.speedVerifications,
      isUnverified,
    }).score;

  const baseScore = scoreWith(metrics);

  let bestReaching = null;
  let bestImpact = null;

  for (const station of recordedStations) {
    const baseVal = parseFiniteNumber(metrics[station.key]);
    if (baseVal === null || baseVal <= 0) continue;

    // 1. Check if a single-station improvement within maxDelta reaches targetTenPoint
    const stepsCount = Math.round(station.maxDelta / station.step);
    let reachedDelta = null;
    for (let i = 1; i <= stepsCount; i += 1) {
      const candidateDelta = Number((i * station.step).toFixed(2));
      const candidateVal = station.lowerIsBetter
        ? Number((baseVal - candidateDelta).toFixed(2))
        : Number((baseVal + candidateDelta).toFixed(2));
      if (candidateVal <= 0) break;

      const candidateScore = scoreWith({ ...metrics, [station.key]: candidateVal });
      if (candidateScore >= targetTenPoint) {
        reachedDelta = candidateDelta;
        break;
      }
    }

    if (reachedDelta !== null) {
      const normalizedEffort = reachedDelta / station.scaleUnit;
      if (!bestReaching || normalizedEffort < bestReaching.normalizedEffort) {
        bestReaching = { station, delta: reachedDelta, normalizedEffort };
      }
    }

    // 2. Track best single-station gain from one realistic training step as fallback
    const stepVal = station.lowerIsBetter
      ? Math.max(0.5, Number((baseVal - station.realisticStep).toFixed(2)))
      : Number((baseVal + station.realisticStep).toFixed(2));
    const gain = Number((scoreWith({ ...metrics, [station.key]: stepVal }) - baseScore).toFixed(2));
    if (!bestImpact || gain > bestImpact.gain) {
      bestImpact = { station, delta: station.realisticStep, gain };
    }
  }

  if (bestReaching) {
    const { station, delta } = bestReaching;
    if (station.lowerIsBetter) {
      return `Dropping ${delta.toFixed(2)}s on your ${station.label} moves you into the ${tierProgress.nextTier} tier`;
    }
    return `Adding ${formatJumpDeltaInches(delta)} in to your ${station.label} moves you into the ${tierProgress.nextTier} tier`;
  }

  if (bestImpact) {
    const { station, delta } = bestImpact;
    if (station.lowerIsBetter) {
      return `Dropping ${delta.toFixed(2)}s on your ${station.label} is your fastest step toward the ${tierProgress.nextTier} tier`;
    }
    return `Adding ${formatJumpDeltaInches(delta)} in to your ${station.label} is your fastest step toward the ${tierProgress.nextTier} tier`;
  }

  return fallbackNoMetrics;
}

export {
  PUBLIC_LEADERBOARD_MIN_SCORE,
  PUBLIC_LEADERBOARD_MAX_ENTRIES,
  VERIFIED_BASELINE_LABEL,
  ATHLETE_SUBMITTED_LABEL,
  resolvePublicScoreVisibility,
  getHiddenPublicScoreLabel,
} from './scoreVisibility';
