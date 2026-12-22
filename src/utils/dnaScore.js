// src/utils/dnaScore.js
// DNA Score v2.1 — Reliability-Weighted Matrix
// 70–75% Timed Measurables (5-10-5, 3-Cone, 40-Yard) | 25–30% Clinic Drills (3–4 reps)
// Scale: 1.0 (Novice) -> 5.0 (Avg for Grade) -> 10.0 (Generational / National-Team Track)

export const POSITION_WEIGHTS = {
  ATH:    { shuttle: 0.35, threeCone: 0.20, forty: 0.15, flagPull: 0.15, catching: 0.15, throwing: 0.00 },
  WR_DB:  { shuttle: 0.35, threeCone: 0.20, forty: 0.15, flagPull: 0.15, catching: 0.15, throwing: 0.00 },
  QB:     { shuttle: 0.30, threeCone: 0.15, forty: 0.15, throwing: 0.30, flagPull: 0.05, catching: 0.05 },
  RUSHER: { shuttle: 0.35, threeCone: 0.25, forty: 0.15, flagPull: 0.20, catching: 0.05, throwing: 0.00 },
};

// Maps Firestore/AdminPanel position codes to v2.1 weight buckets
const POSITION_BUCKET_MAP = {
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

// Anchor pairs: [rawValue, score]
// Timed drills: fastest -> slowest | Percentages: highest -> lowest
const ANCHORS = {
  shuttle:   [[4.50, 10], [4.65, 9], [4.84, 8], [4.97, 7], [5.09, 6], [5.25, 5], [5.40, 4], [5.65, 3], [6.10, 1]],
  threeCone: [[7.25, 10], [7.45, 9], [7.74, 8], [7.92, 7], [8.09, 6], [8.32, 5], [8.55, 4], [8.85, 3], [9.40, 1]],
  forty:     [[5.00, 10], [5.20, 9], [5.44, 8], [5.62, 7], [5.79, 6], [5.95, 5], [6.10, 4], [6.35, 3], [6.80, 1]],
  flagPull:  [[92, 10],   [85, 9],   [76, 8],   [69, 7],   [63, 6],   [56, 5],   [50, 4],   [40, 3],   [25, 1]],
  catching:  [[98, 10],   [95, 9],   [91, 8],   [87, 7],   [83, 6],   [79, 5],   [75, 4],   [65, 3],   [45, 1]],
  throwing:  [[93, 10],   [86, 9],   [79, 8],   [74, 7],   [69, 6],   [64, 5],   [60, 4],   [50, 3],   [30, 1]],
};

export const GRADE_OFFSETS = {
  6: { forty: -0.55, shuttle: -0.35, threeCone: -0.55, flagPull: 12, catching: 12, throwing: 12 },
  7: { forty: -0.40, shuttle: -0.25, threeCone: -0.40, flagPull: 8,  catching: 8,  throwing: 8  },
  8: { forty: -0.25, shuttle: -0.15, threeCone: -0.25, flagPull: 5,  catching: 5,  throwing: 5  },
};

export const HAND_TIME_PENALTY = { forty: 0.25, shuttle: 0.20, threeCone: 0.15 };
const LOWER_IS_BETTER = new Set(['shuttle', 'threeCone', 'forty']);

export function getGradeFromGradYear(gradYear) {
  const yr = Number(gradYear);
  if (!yr || Number.isNaN(yr)) return 10;
  const now = new Date();
  const schoolYearEnd = now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear();
  const grade = 12 - (yr - schoolYearEnd);
  return Math.max(5, Math.min(12, grade));
}

export function isMiddleSchool(player) {
  const grade = player?.grade ? Number(player.grade) : getGradeFromGradYear(player?.gradYear);
  return grade <= 8;
}

export function getTierLabel(score, grade = 10) {
  const s = Number(score) || 0;
  if (grade <= 8) {
    if (s >= 9.5) return 'Generational Youth Prospect';
    if (s >= 8.5) return 'Elite National-Track (MS)';
    if (s >= 7.5) return 'Varsity-Ready (MS)';
    if (s >= 6.5) return 'Advanced Club Starter (MS)';
    if (s >= 5.5) return 'Above-Average Middle Schooler';
    if (s >= 4.5) return 'Average Middle Schooler';
    return 'Developing / Foundational (MS)';
  }

  if (s >= 9.5) return 'Generational / National-Team Track';
  if (s >= 8.5) return 'Elite Tier-1 (Top D1 / Top-5 NAIA)';
  if (s >= 7.5) return 'Impact Scholarship (D1 / NAIA / Upper D2)';
  if (s >= 6.5) return 'Solid College Varsity (D2 / NAIA / Top D3 / JUCO)';
  if (s >= 5.5) return 'College-Track (D3 / JUCO / Dev. D2-NAIA)';
  if (s >= 4.5) return 'Average HS Varsity';
  if (s >= 3.5) return 'Below-Avg Varsity / Strong JV';
  return 'Developing / Foundational';
}

const parseNum = (v) => {
  if (v === '' || v === null || v === undefined) return '';
  const cleaned = String(v).replace(/[^0-9.]/g, '');
  if (!cleaned) return '';
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : '';
};

const EXCLUDED_LDRILL_DATES = new Set(['2026-10-17', '10/17/2026', '10/17/26']);

const isExcludedLDrillDate = (dateVal) => {
  if (!dateVal) return false;
  const normalized = String(dateVal).trim();
  return EXCLUDED_LDRILL_DATES.has(normalized);
};

export function extractMetricsFromPlayer(player = {}) {
  const records = [];

  // 1. Add all historical clinic records
  if (Array.isArray(player.combineHistory)) {
    for (const entry of player.combineHistory) {
      if (!entry) continue;
      records.push({
        date: entry.date || '',
        m: entry.metrics || entry,
      });
    }
  }

  // 2. Include top-level current metrics as a fallback/latest record
  records.push({
    date: player.combineEvent?.date || player.combineDate || player.metrics?.date || '',
    m: player.metrics || player,
  });

  const best = {
    forty: '',
    shuttle: '',
    threeCone: '',
    flagPull: '',
    catching: '',
    throwing: '',
  };

  const updateMin = (key, rawVal) => {
    const n = parseNum(rawVal);
    if (n === '') return;
    if (best[key] === '' || n < best[key]) best[key] = n;
  };

  const updateMax = (key, rawVal) => {
    const n = parseNum(rawVal);
    if (n === '') return;
    if (best[key] === '' || n > best[key]) best[key] = n;
  };

  for (const { date, m } of records) {
    if (!m) continue;
    updateMin('forty',     m.forty     ?? m.sprint     ?? m.fortyYd);
    updateMin('shuttle',   m.shuttle   ?? m.proShuttle);

    // Skip L-Drill from the 10/17/26 clinic only
    if (!isExcludedLDrillDate(date)) {
      updateMin('threeCone', m.threeCone ?? m.lDrill ?? m.ldrill);
    }

    updateMax('flagPull',  m.flagPull  ?? m.flag ?? m.flagPullingPct ?? m.flagPullPct);
    updateMax('catching',  m.catching  ?? m.catchingPct);
    updateMax('throwing',  m.throwing  ?? m.throwingPct);
  }

  return best;
}

function interpolateScore(metric, rawValue) {
  const points = ANCHORS[metric];
  const lowerBetter = LOWER_IS_BETTER.has(metric);

  if (lowerBetter ? rawValue <= points[0][0] : rawValue >= points[0][0]) return 10.0;
  const last = points[points.length - 1];
  if (lowerBetter ? rawValue >= last[0] : rawValue <= last[0]) return 1.0;

  for (let i = 0; i < points.length - 1; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[i + 1];
    const inRange = lowerBetter ? (rawValue >= x1 && rawValue <= x2) : (rawValue <= x1 && rawValue >= x2);

    if (inRange) {
      const ratio = (rawValue - x1) / (x2 - x1);
      return Number((y1 + ratio * (y2 - y1)).toFixed(2));
    }
  }
  return 1.0;
}

/**
 * Calculates the reliability-weighted DNA Score v2.1.
 * Supports both:
 *  - Object style (AdminPanel): calculateDNAScore({ player }) or calculateDNAScore({ metrics, position, gradYear, isHandTimed })
 *  - Positional style: calculateDNAScore(metrics, position, timingMethod, grade)
 */
export function calculateDNAScore(arg1 = {}, positionArg = 'ATH', timingMethodArg = 'laser', gradeArg = 10) {
  const isOptionsObj =
    arg1 &&
    typeof arg1 === 'object' &&
    ('player' in arg1 || 'metrics' in arg1 || 'gradYear' in arg1 || 'isHandTimed' in arg1 || 'timingMethod' in arg1);

  const player = isOptionsObj ? arg1.player || null : null;
  const resolvedMetrics = isOptionsObj
    ? (player ? extractMetricsFromPlayer(player) : (arg1.metrics || {}))
    : (arg1 || {});

  const rawPos = isOptionsObj
    ? (player?.primaryPos || player?.pos || arg1.position || 'ATH')
    : (positionArg || 'ATH');
  const posBucket = POSITION_BUCKET_MAP[String(rawPos).toUpperCase()] || 'ATH';

  const resolvedGradYear = isOptionsObj ? (player?.gradYear || arg1.gradYear) : null;
  const resolvedGrade = isOptionsObj
    ? (arg1.grade ? Number(arg1.grade) : getGradeFromGradYear(resolvedGradYear))
    : Number(gradeArg || 10);

  // Per-drill timing verification from Firestore (if available) or global timingMethod / isHandTimed
  const verifications = player?.speedVerifications || (isOptionsObj ? arg1.speedVerifications : null) || {};
  const globalTiming = isOptionsObj
    ? (arg1.timingMethod || (arg1.isHandTimed ? 'hand' : 'laser'))
    : (timingMethodArg || 'laser');

  const isMetricHandTimed = (metric) => {
    if (metric === 'forty' && verifications.sprint) return verifications.sprint === 'stopwatch';
    if (metric === 'shuttle' && verifications.shuttle) return verifications.shuttle === 'stopwatch';
    if (metric === 'threeCone' && verifications.lDrill) return verifications.lDrill === 'stopwatch';
    return globalTiming === 'hand';
  };

  const weights = POSITION_WEIGHTS[posBucket] || POSITION_WEIGHTS.ATH;
  const offsets = resolvedGrade <= 6 ? GRADE_OFFSETS[6] : (GRADE_OFFSETS[resolvedGrade] || {});
  const subScores = {};
  let weightedSum = 0;
  let totalWeightUsed = 0;

  for (const [metric, weight] of Object.entries(weights)) {
    const raw = resolvedMetrics[metric];
    const isBlank = raw === null || raw === undefined || String(raw).trim() === '';
    const numericVal = Number(raw);

    if (isBlank || Number.isNaN(numericVal) || weight === 0) continue;
    if (LOWER_IS_BETTER.has(metric) && numericVal <= 0) continue;

    let adjustedVal = numericVal;

    // 1. Apply hand-timing penalty before scoring
    if (HAND_TIME_PENALTY[metric] && isMetricHandTimed(metric)) {
      adjustedVal += HAND_TIME_PENALTY[metric];
    }

    // 2. Apply Middle School developmental offset (grades 6–8)
    if (offsets[metric]) {
      adjustedVal += offsets[metric];
    }

    const stationScore = interpolateScore(metric, adjustedVal);
    subScores[metric] = stationScore;
    weightedSum += stationScore * weight;
    totalWeightUsed += weight;
  }

  if (totalWeightUsed === 0) {
    return {
      score: 0,
      dnaScore: null,
      tier: 'Unrated',
      tierLabel: 'Unrated',
      grade: resolvedGrade,
      isMS: resolvedGrade <= 8,
      division: resolvedGrade <= 8 ? 'MS' : 'HS',
      weightCoverage: 0,
      subScores,
      timingMethod: globalTiming,
    };
  }

  // Automatic re-normalization to 100% across completed stations
  const finalScore = Number(Math.max(1.0, Math.min(10.0, weightedSum / totalWeightUsed)).toFixed(1));
  const tierLabel = getTierLabel(finalScore, resolvedGrade);
console.log(player?.name, { resolvedMetrics, verifications, resolvedGrade, finalScore });
  return {
    score: finalScore,
    dnaScore: finalScore,
    tier: tierLabel,
    tierLabel,
    grade: resolvedGrade,
    isMS: resolvedGrade <= 8,
    division: resolvedGrade <= 8 ? 'MS' : 'HS',
    weightCoverage: Number(totalWeightUsed.toFixed(2)),
    subScores,
    timingMethod: globalTiming,
  };
}

/**
 * Display-only helper: converts a 10m fly time (seconds) to Max Speed (mph).
 */
export function calculateMaxSpeedMph(fly10mSeconds) {
  const isBlank = fly10mSeconds === null || fly10mSeconds === undefined || String(fly10mSeconds).trim() === '';
  const seconds = Number(fly10mSeconds);

  if (isBlank || Number.isNaN(seconds) || seconds <= 0) return null;
  return Number((22.3694 / seconds).toFixed(1));
}