// src/utils/selfReportedMetrics.js
// Schema, validation, sanity bounds, display formatting, and hand-timed
// RushLine Score calculation for athlete-submitted (self-reported, unverified) metrics.
// Strictly isolated from staff-verified combine metrics (`metrics`, `verifiedMetrics`,
// `combineHistory`) and official verified `dnaScore`.

import { calculateDNAScore, HAND_TIME_PENALTY, UNVERIFIED_JUMP_PENALTY } from './dnaScore';
import { parseBroadJumpInches } from './bestMetrics';
import { isAthleteVerified } from '../config/verification';

export { HAND_TIME_PENALTY, UNVERIFIED_JUMP_PENALTY };

export const SELF_REPORTED_METRIC_FIELDS = Object.freeze([
  {
    key: 'sprint',
    label: '40-Yd Dash',
    unit: 's',
    unitLabel: 'sec',
    category: 'speed',
    min: 4.2,
    max: 10.0,
    step: '0.01',
    decimals: 2,
    placeholder: 'e.g. 5.35',
    helper: '4.20 – 10.00 s',
  },
  {
    key: 'shuttle',
    label: '5-10-5 Shuttle',
    unit: 's',
    unitLabel: 'sec',
    category: 'speed',
    min: 3.5,
    max: 9.0,
    step: '0.01',
    decimals: 2,
    placeholder: 'e.g. 4.82',
    helper: '3.50 – 9.00 s',
  },
  {
    key: 'lDrill',
    label: 'L-Drill (3-Cone)',
    unit: 's',
    unitLabel: 'sec',
    category: 'speed',
    min: 5.5,
    max: 13.0,
    step: '0.01',
    decimals: 2,
    placeholder: 'e.g. 7.65',
    helper: '5.50 – 13.00 s',
  },
  {
    key: 'mph',
    label: 'Max Speed',
    unit: 'mph',
    unitLabel: 'mph',
    category: 'speed',
    min: 8.0,
    max: 26.0,
    step: '0.1',
    decimals: 1,
    placeholder: 'e.g. 17.4',
    helper: '8.0 – 26.0 mph (Display Only)',
  },
  {
    key: 'tenYd',
    label: '10-Yd Split',
    unit: 's',
    unitLabel: 'sec',
    category: 'speed',
    min: 1.2,
    max: 4.0,
    step: '0.01',
    decimals: 2,
    placeholder: 'e.g. 1.75',
    helper: '1.20 – 4.00 s',
  },
  {
    key: 'twentyYd',
    label: '20-Yd Split',
    unit: 's',
    unitLabel: 'sec',
    category: 'speed',
    min: 2.0,
    max: 6.0,
    step: '0.01',
    decimals: 2,
    placeholder: 'e.g. 2.98',
    helper: '2.00 – 6.00 s',
  },
  {
    key: 'broad',
    label: 'Broad Jump',
    unit: 'in',
    unitLabel: 'in',
    category: 'explosiveness',
    min: 36,
    max: 144,
    step: '0.5',
    decimals: 1,
    placeholder: 'e.g. 84',
    helper: '36 – 144 in (total inches)',
  },
  {
    key: 'vertical',
    label: 'Vertical Jump',
    unit: 'in',
    unitLabel: 'in',
    category: 'explosiveness',
    min: 6,
    max: 48,
    step: '0.5',
    decimals: 1,
    placeholder: 'e.g. 22.5',
    helper: '6 – 48 in',
  },
  {
    key: 'catching',
    label: 'Catching %',
    unit: '%',
    unitLabel: '%',
    category: 'skills',
    min: 0,
    max: 100,
    step: '1',
    decimals: 1,
    placeholder: 'e.g. 88',
    helper: '0 – 100%',
  },
  {
    key: 'throwing',
    label: 'Throwing %',
    unit: '%',
    unitLabel: '%',
    category: 'skills',
    min: 0,
    max: 100,
    step: '1',
    decimals: 1,
    placeholder: 'e.g. 82',
    helper: '0 – 100%',
  },
  {
    key: 'flag',
    label: 'Flag Pull %',
    unit: '%',
    unitLabel: '%',
    category: 'skills',
    min: 0,
    max: 100,
    step: '1',
    decimals: 1,
    placeholder: 'e.g. 80',
    helper: '0 – 100%',
  },
]);

export const SELF_REPORTED_METRIC_KEYS = Object.freeze(
  SELF_REPORTED_METRIC_FIELDS.map((f) => f.key)
);

export const SELF_REPORTED_FIELD_BY_KEY = Object.freeze(
  Object.fromEntries(SELF_REPORTED_METRIC_FIELDS.map((f) => [f.key, f]))
);

const STRICT_NUMBER_RE = /^-?\d+(?:\.\d+)?$/;

/**
 * Build controlled form state (all strings, empty string for null/missing).
 */
export function buildSelfReportedFormState(player) {
  const source =
    player?.selfReportedMetrics && typeof player.selfReportedMetrics === 'object'
      ? player.selfReportedMetrics
      : {};
  const form = {};
  for (const field of SELF_REPORTED_METRIC_FIELDS) {
    const val = source[field.key];
    if (typeof val === 'number' && Number.isFinite(val)) {
      form[field.key] = String(val);
    } else {
      form[field.key] = '';
    }
  }
  return form;
}

/**
 * Validate and normalize raw form inputs into a strictly allowlisted payload
 * where every value is either a bounded finite number or `null` (never `NaN`).
 */
export function validateSelfReportedMetricsForm(rawForm = {}) {
  const errors = {};
  const payload = {};

  for (const field of SELF_REPORTED_METRIC_FIELDS) {
    const raw = rawForm[field.key];
    if (raw === null || raw === undefined) {
      payload[field.key] = null;
      continue;
    }

    const trimmed = String(raw).trim();
    if (trimmed === '') {
      payload[field.key] = null;
      continue;
    }

    if (!STRICT_NUMBER_RE.test(trimmed)) {
      errors[field.key] = `Enter a numeric value in ${field.unitLabel} (e.g. ${field.placeholder.replace(/^e\.g\.\s*/i, '')}).`;
      continue;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      errors[field.key] = `Enter a valid number for ${field.label}.`;
      continue;
    }

    if (parsed < field.min || parsed > field.max) {
      errors[field.key] = `${field.label} must be between ${field.min} and ${field.max} ${field.unitLabel}.`;
      continue;
    }

    const factor = 10 ** field.decimals;
    payload[field.key] = Math.round((parsed + Number.EPSILON) * factor) / factor;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    payload,
  };
}

/**
 * Check whether an athlete has at least one numeric self-reported metric saved.
 */
export function hasAnySelfReportedMetrics(player) {
  const map = player?.selfReportedMetrics;
  if (!map || typeof map !== 'object') return false;
  return SELF_REPORTED_METRIC_KEYS.some(
    (key) => typeof map[key] === 'number' && Number.isFinite(map[key])
  );
}

const VERIFIED_METRIC_CHECK_KEYS = [
  'sprint',
  'forty',
  'fortyYd',
  'dash40',
  'shuttle',
  'proShuttle',
  'lDrill',
  'threeCone',
  'ldrill',
  'catching',
  'catchingPct',
  'throwing',
  'throwingPct',
  'flag',
  'flagPull',
  'flagPullPct',
  'flagPullingPct',
  'mph',
  'broad',
  'vertical',
  'tenYd',
  'twentyYd',
];

function hasPositiveVerifiedMetricMap(obj) {
  if (!obj || typeof obj !== 'object') return false;
  return VERIFIED_METRIC_CHECK_KEYS.some((key) => {
    const raw = obj[key];
    if (raw === null || raw === undefined || typeof raw === 'boolean') return false;
    const str = String(raw).trim();
    if (!str || /^n\/a$/i.test(str) || str === '—' || str === '-') return false;
    const num = Number(str.replace(/[^0-9.]/g, ''));
    return Number.isFinite(num) && num > 0;
  });
}

/**
 * Returns true only when the athlete actually has at least one non-empty, positive
 * official verified combine metric (in `metrics`, `verifiedMetrics`, or `combineHistory`)
 * or a positive verified `combineHistory[].dnaScore`.
 * Distinguishes true verified combine records from docs accidentally saved with
 * `isVerified: true`, `dnaScore: 0`, and empty `metrics`.
 */
export function hasVerifiedCombineMetrics(player) {
  if (!player || typeof player !== 'object') return false;
  if (hasPositiveVerifiedMetricMap(player.metrics)) return true;
  if (hasPositiveVerifiedMetricMap(player.verifiedMetrics)) return true;
  if (Array.isArray(player.combineHistory)) {
    for (const entry of player.combineHistory) {
      if (hasPositiveVerifiedMetricMap(entry?.metrics)) return true;
      const entryScore = Number(entry?.dnaScore);
      if (Number.isFinite(entryScore) && entryScore > 0) return true;
    }
  }
  return false;
}

/**
 * Returns true when an athlete has an active official verified rating/combine record
 * that must never be overridden by `selfReportedMetrics`.
 */
export function hasOfficialVerifiedRating(player) {
  if (!player || typeof player !== 'object') return false;
  if (!isAthleteVerified(player)) return false;
  const topScore = Number(player.dnaScore);
  if (Number.isFinite(topScore) && topScore > 0) return true;
  return hasVerifiedCombineMetrics(player);
}

/**
 * Format a numeric athlete-submitted metric with its unit for display.
 */
export function formatSelfReportedMetricValue(key, rawValue) {
  if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) {
    return '—';
  }
  const field = SELF_REPORTED_FIELD_BY_KEY[key];
  if (!field) return String(rawValue);

  if (field.unit === 's') {
    return `${rawValue.toFixed(2)}s`;
  }
  if (field.unit === 'mph') {
    return `${Number(rawValue.toFixed(1))} mph`;
  }
  if (key === 'broad') {
    const cleanIn = Number(rawValue.toFixed(1));
    if (cleanIn >= 36) {
      const feet = Math.floor(cleanIn / 12);
      const rem = Number((cleanIn - feet * 12).toFixed(1));
      return `${feet}'${rem}" (${cleanIn}")`;
    }
    return `${cleanIn}"`;
  }
  if (field.unit === 'in') {
    return `${Number(rawValue.toFixed(1))}"`;
  }
  if (field.unit === '%') {
    return `${Number(rawValue.toFixed(1))}%`;
  }
  return String(rawValue);
}

/**
 * Map self-reported metric keys (`sprint`, `shuttle`, `lDrill`, `vertical`, `broad`,
 * `flag`, `catching`, `throwing`) to the canonical v2.2 `calculateDNAScore` keys.
 * Max Speed (`mph`) is intentionally omitted — it remains strictly display-only.
 */
export function mapSelfReportedToScoringMetrics(rawMetrics = {}) {
  if (!rawMetrics || typeof rawMetrics !== 'object') {
    return {
      forty: null,
      shuttle: null,
      threeCone: null,
      vertical: null,
      broad: null,
      flagPull: null,
      catching: null,
      throwing: null,
    };
  }

  const toFiniteNum = (val, allowZero = false) => {
    if (val === null || val === undefined || val === '' || typeof val === 'boolean') {
      return null;
    }
    const n = Number(val);
    if (!Number.isFinite(n)) return null;
    if (allowZero ? n < 0 : n <= 0) return null;
    return n;
  };

  return {
    forty: toFiniteNum(rawMetrics.sprint ?? rawMetrics.forty ?? rawMetrics.fortyYd ?? rawMetrics.dash40),
    shuttle: toFiniteNum(rawMetrics.shuttle ?? rawMetrics.proShuttle),
    threeCone: toFiniteNum(rawMetrics.lDrill ?? rawMetrics.threeCone ?? rawMetrics.ldrill),
    vertical: toFiniteNum(rawMetrics.vertical ?? rawMetrics.vert ?? rawMetrics.verticalJump ?? rawMetrics.verticalInches),
    broad: parseBroadJumpInches(rawMetrics.broad ?? rawMetrics.broadJump ?? rawMetrics.broadInches),
    flagPull: toFiniteNum(rawMetrics.flag ?? rawMetrics.flagPull ?? rawMetrics.flagPullPct, true),
    catching: toFiniteNum(rawMetrics.catching ?? rawMetrics.catchingPct, true),
    throwing: toFiniteNum(rawMetrics.throwing ?? rawMetrics.throwingPct, true),
  };
}

/**
 * Calculate an unverified RushLine Score preview from athlete-submitted metrics
 * using v2.2 `calculateDNAScore` with unverified adjustment penalties explicitly applied
 * (+0.20s each on 40-yd, 5-10-5 shuttle, and L-drill / 3-cone; -1.5 in on Vertical Jump;
 * -3.0 in on Broad Jump).
 *
 * Never overrides or computes a replacement score for a RushLine Verified athlete
 * (`isVerified: true` or verified clinic history).
 */
export function calculateSelfReportedDNAScore(playerOrOptions = {}) {
  const looksLikePlayerDoc =
    Boolean(playerOrOptions) &&
    typeof playerOrOptions === 'object' &&
    !('player' in playerOrOptions) &&
    ('selfReportedMetrics' in playerOrOptions ||
      'isVerified' in playerOrOptions ||
      'combineHistory' in playerOrOptions ||
      'primaryPos' in playerOrOptions);

  const isOptionsObj =
    Boolean(playerOrOptions) &&
    typeof playerOrOptions === 'object' &&
    !looksLikePlayerDoc &&
    ('metrics' in playerOrOptions || 'player' in playerOrOptions);

  const player = isOptionsObj
    ? playerOrOptions.player || null
    : playerOrOptions && typeof playerOrOptions === 'object'
    ? playerOrOptions
    : null;

  if (player && hasOfficialVerifiedRating(player)) {
    return {
      score: 0,
      dnaScore: null,
      tier: 'Verified Official',
      tierLabel: 'Verified Official',
      grade: null,
      isMS: false,
      division: 'HS',
      weightCoverage: 0,
      subScores: {},
      timingMethod: 'laser',
      isUnverifiedPreview: false,
      isHandTimedAdjusted: false,
      skippedBecauseVerified: true,
    };
  }

  const rawSelfMetrics =
    (isOptionsObj
      ? playerOrOptions.metrics ?? player?.selfReportedMetrics
      : player?.selfReportedMetrics) || {};

  const mappedMetrics = mapSelfReportedToScoringMetrics(rawSelfMetrics);
  const position =
    (isOptionsObj
      ? playerOrOptions.position || player?.primaryPos || player?.pos
      : player?.primaryPos || player?.pos) || 'ATH';
  const gradYear = isOptionsObj
    ? playerOrOptions.gradYear ?? player?.gradYear
    : player?.gradYear;
  const grade = isOptionsObj
    ? playerOrOptions.grade ?? player?.grade
    : player?.grade;

  const result = calculateDNAScore({
    metrics: mappedMetrics,
    position,
    gradYear,
    ...(grade !== undefined && grade !== null ? { grade } : {}),
    timingMethod: 'hand',
    isHandTimed: true,
    isUnverified: true,
    speedVerifications: {
      sprint: 'stopwatch',
      shuttle: 'stopwatch',
      lDrill: 'stopwatch',
      vertical: 'unverified',
      broad: 'unverified',
    },
  });

  return {
    ...result,
    isUnverifiedPreview: result.score > 0,
    isHandTimedAdjusted: true,
    skippedBecauseVerified: false,
  };
}
