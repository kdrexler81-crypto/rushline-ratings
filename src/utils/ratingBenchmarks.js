// src/utils/ratingBenchmarks.js
// Pure, deterministic benchmark helpers for Tier Progress and Age/Position Percentiles.
// Never mutates inputs, performs no Firestore reads/writes, and keeps Max Speed display-only.

import { getGradeFromGradYear, isMiddleSchool } from './dnaScore';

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
  // Cap at 99% while below nextThreshold so non-Elite tiers never display 100% full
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
 * Calculates whole-number percentile (0–99) of `value` within `cohortValues`.
 * Returns null if `value` is invalid or valid cohort size < `minCohortSize` (default 5).
 */
export function calculatePercentile(value, cohortValues, { minCohortSize = 5, lowerIsBetter = false } = {}) {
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

  const requiredSize = Number.isFinite(Number(minCohortSize)) && Number(minCohortSize) > 0
    ? Math.floor(Number(minCohortSize))
    : 5;

  if (validCohort.length < requiredSize) {
    return null;
  }

  let betterThanCount = 0;
  for (const peerVal of validCohort) {
    if (lowerIsBetter ? numericValue < peerVal : numericValue > peerVal) {
      betterThanCount += 1;
    }
  }

  const rawPercentile = (betterThanCount / validCohort.length) * 100;
  const percentile = Math.max(0, Math.min(99, Math.round(rawPercentile)));

  return {
    percentile,
    sampleSize: validCohort.length,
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
 * Segments athletes by Middle School (6th–8th) vs High School (9th–12th) scaling band.
 */
export function getAgeGradeBand(player) {
  if (!player || typeof player !== 'object') {
    return { key: 'HS', label: 'High School', shortLabel: 'HS', grade: 10, isMS: false };
  }
  const grade = player.grade ? Number(player.grade) : getGradeFromGradYear(player.gradYear);
  const ms = isMiddleSchool(player);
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
 * Extracts a player's benchmark score (0–100 scale) strictly from dnaScore / overallRating.
 * Explicitly ignores display-only Max Speed (mph / maxSpeed / fly10m).
 */
function extractPlayerBenchmarkScore(player) {
  if (!player || typeof player !== 'object') return null;
  const raw = player.dnaScore ?? player.overallRating;
  return toBenchmarkScore(raw);
}

/**
 * Computes an athlete's percentile within their Middle School or High School cohort:
 * 1. First attempts age/grade band + position group cohort (requires >= minCohortSize).
 * 2. Falls back to overall age/grade band if position bucket < minCohortSize.
 * 3. Returns null if overall age/grade band < minCohortSize or score is missing.
 *
 * Strictly ignores display-only Max Speed (mph / 10m fly).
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
    if (candidate.isHidden === true) continue;

    const candidateScore = extractPlayerBenchmarkScore(candidate);
    if (candidateScore === null) continue;

    const candidateBand = getAgeGradeBand(candidate);
    if (candidateBand.key !== band.key) continue;

    bandPeers.push(candidateScore);
    if (getPositionGroup(candidate) === posGroup) {
      positionPeers.push(candidateScore);
    }
  }

  const posResult = calculatePercentile(playerScore, positionPeers, { minCohortSize });
  if (posResult) {
    return {
      ...posResult,
      scope: 'position',
      ageBand: band.key,
      positionGroup: posGroup,
      cohortLabel: `${band.shortLabel} ${posLabel}`,
    };
  }

  const bandResult = calculatePercentile(playerScore, bandPeers, { minCohortSize });
  if (bandResult) {
    return {
      ...bandResult,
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
