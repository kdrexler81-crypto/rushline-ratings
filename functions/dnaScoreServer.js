// functions/dnaScoreServer.js
// Server-side CommonJS parity mirror of src/utils/dnaScore.js (RushLine / DNA Score v2.2).
// Invariants:
//  - 85% objective measurables (40-Yard, 5-10-5, L-Drill, Vertical Jump, Broad Jump)
//  - 15% clinic drills (flag pull, catching, throwing)
//  - Unverified penalties: +0.20s timed runs, -1.5 in Vertical, -3.0 in Broad
//  - Max Speed (10m fly / mph) is strictly display-only and NEVER factored into calculateDNAScore
//  - 6th-8th grade middle school developmental scaling + missing-station re-normalization (no NaN)

const DNA_SCORE_VERSION = "2.2";

const POSITION_WEIGHTS = {
  WR:     { forty: 0.28, shuttle: 0.17, threeCone: 0.15, vertical: 0.16, broad: 0.09, catching: 0.10, flagPull: 0.05, throwing: 0.00 },
  DB:     { forty: 0.24, shuttle: 0.20, threeCone: 0.16, vertical: 0.15, broad: 0.10, flagPull: 0.10, catching: 0.05, throwing: 0.00 },
  LB:     { forty: 0.14, shuttle: 0.26, threeCone: 0.22, vertical: 0.08, broad: 0.15, flagPull: 0.10, catching: 0.05, throwing: 0.00 },
  RUSHER: { forty: 0.20, shuttle: 0.20, threeCone: 0.22, vertical: 0.07, broad: 0.16, flagPull: 0.12, catching: 0.03, throwing: 0.00 },
  QB:     { forty: 0.15, shuttle: 0.25, threeCone: 0.25, vertical: 0.08, broad: 0.12, throwing: 0.11, flagPull: 0.02, catching: 0.02 },
  ATH:    { forty: 0.22, shuttle: 0.20, threeCone: 0.18, vertical: 0.12, broad: 0.13, flagPull: 0.075, catching: 0.075, throwing: 0.00 },
};

const POSITION_BUCKET_MAP = {
  QB: "QB",
  WR: "WR",
  DB: "DB",
  CB: "DB",
  S: "DB",
  FS: "DB",
  SS: "DB",
  SAFETY: "DB",
  LB: "LB",
  MLB: "LB",
  OLB: "LB",
  LINEBACKER: "LB",
  RUSH: "RUSHER",
  RUSHER: "RUSHER",
  BLITZ: "RUSHER",
  BLITZER: "RUSHER",
  "RUSHER/BLITZ": "RUSHER",
  RB: "ATH",
  SLOT: "ATH",
  ATH: "ATH",
  "RB/SLOT/ATH": "ATH",
  WR_DB: "ATH",
  TE: "ATH",
  C: "ATH",
  CENTER: "ATH",
};

const ANCHORS = {
  shuttle:   [[4.50, 10], [4.65, 9], [4.84, 8], [4.97, 7], [5.09, 6], [5.25, 5], [5.40, 4], [5.65, 3], [6.10, 1]],
  threeCone: [[7.25, 10], [7.45, 9], [7.74, 8], [7.92, 7], [8.09, 6], [8.32, 5], [8.55, 4], [8.85, 3], [9.40, 1]],
  forty:     [[5.00, 10], [5.20, 9], [5.44, 8], [5.62, 7], [5.79, 6], [5.95, 5], [6.10, 4], [6.35, 3], [6.80, 1]],
  vertical:  [[26.0, 10], [24.0, 9], [22.0, 8], [20.0, 7], [18.5, 6], [16.5, 5], [15.0, 4], [13.5, 3], [12.0, 2], [10.0, 1]],
  broad:     [[92.0, 10], [88.5, 9], [85.0, 8], [82.0, 7], [78.0, 6], [74.0, 5], [70.0, 4], [66.0, 3], [62.0, 2], [58.0, 1]],
  flagPull:  [[92, 10],   [85, 9],   [76, 8],   [69, 7],   [63, 6],   [56, 5],   [50, 4],   [40, 3],   [25, 1]],
  catching:  [[98, 10],   [95, 9],   [91, 8],   [87, 7],   [83, 6],   [79, 5],   [75, 4],   [65, 3],   [45, 1]],
  throwing:  [[93, 10],   [86, 9],   [79, 8],   [74, 7],   [69, 6],   [64, 5],   [60, 4],   [50, 3],   [30, 1]],
};

const GRADE_OFFSETS = {
  6: { forty: -0.55, shuttle: -0.35, threeCone: -0.55, vertical: 3.0, broad: 6.0, flagPull: 12, catching: 12, throwing: 12 },
  7: { forty: -0.40, shuttle: -0.25, threeCone: -0.40, vertical: 2.5, broad: 5.0, flagPull: 8,  catching: 8,  throwing: 8  },
  8: { forty: -0.25, shuttle: -0.15, threeCone: -0.25, vertical: 2.0, broad: 4.0, flagPull: 5,  catching: 5,  throwing: 5  },
};

const HAND_TIME_PENALTY = { forty: 0.20, shuttle: 0.20, threeCone: 0.20 };
const UNVERIFIED_JUMP_PENALTY = { vertical: -1.5, broad: -3.0 };

const LOWER_IS_BETTER = new Set(["shuttle", "threeCone", "forty"]);
const POSITIVE_ONLY_METRICS = new Set(["shuttle", "threeCone", "forty", "vertical", "broad"]);
const UNVERIFIED_FLAGS = new Set(["unverified", "self", "self_reported", "hand", "stopwatch"]);
const VERIFIED_FLAGS = new Set(["verified", "laser", "official", "clinic"]);

function getGradeFromGradYear(gradYear) {
  const yr = Number(gradYear);
  if (!yr || Number.isNaN(yr)) return 10;
  const now = new Date();
  const schoolYearEnd = now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear();
  const grade = 12 - (yr - schoolYearEnd);
  return Math.max(5, Math.min(12, grade));
}

function isMiddleSchool(player) {
  const grade = player?.grade ? Number(player.grade) : getGradeFromGradYear(player?.gradYear);
  return grade <= 8;
}

function getTierLabel(score, grade = 10) {
  const s = Number(score) || 0;
  if (grade <= 8) {
    if (s >= 9.5) return "Generational Youth Prospect";
    if (s >= 8.5) return "Elite National-Track (MS)";
    if (s >= 7.5) return "Varsity-Ready (MS)";
    if (s >= 6.5) return "Advanced Club Starter (MS)";
    if (s >= 5.5) return "Above-Average Middle Schooler";
    if (s >= 4.5) return "Average Middle Schooler";
    return "Developing / Foundational (MS)";
  }

  if (s >= 9.5) return "Generational / National-Team Track";
  if (s >= 8.5) return "Elite Tier-1 (Top D1 / Top-5 NAIA)";
  if (s >= 7.5) return "Impact Scholarship (D1 / NAIA / Upper D2)";
  if (s >= 6.5) return "Solid College Varsity (D2 / NAIA / Top D3 / JUCO)";
  if (s >= 5.5) return "College-Track (D3 / JUCO / Dev. D2-NAIA)";
  if (s >= 4.5) return "Average HS Varsity";
  if (s >= 3.5) return "Below-Avg Varsity / Strong JV";
  return "Developing / Foundational";
}

function parseNum(v) {
  if (v === "" || v === null || v === undefined || typeof v === "boolean") return "";
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? v : "";
  const trimmed = String(v).trim();
  if (!trimmed || /^-/.test(trimmed)) return "";
  const cleaned = trimmed.replace(/[^0-9.]/g, "");
  if (!cleaned) return "";
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : "";
}

function parseBroadJumpInches(raw) {
  if (raw === null || raw === undefined || raw === "" || typeof raw === "boolean") {
    return null;
  }
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  }
  const str = String(raw).trim();
  if (!str || /^-/.test(str)) return null;

  const ftInMatch = str.match(/^(\d+(?:\.\d+)?)\s*(?:'|ft\.?)\s*(\d+(?:\.\d+)?)?\s*(?:"|in\.?)?$/i);
  if (ftInMatch) {
    const feet = Number(ftInMatch[1]) || 0;
    const inches = Number(ftInMatch[2]) || 0;
    const total = feet * 12 + inches;
    return Number.isFinite(total) && total > 0 ? total : null;
  }

  const parsed = parseNum(str);
  return parsed === "" ? null : parsed;
}

function parseMetricValue(metric, raw) {
  if (raw === null || raw === undefined || typeof raw === "boolean") return null;
  if (metric === "broad") {
    return parseBroadJumpInches(raw);
  }
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return null;
    if (POSITIVE_ONLY_METRICS.has(metric) && raw <= 0) return null;
    return raw;
  }
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  if (metric === "vertical") {
    const parsed = parseNum(trimmed);
    return parsed === "" ? null : parsed;
  }
  const numericVal = Number(trimmed);
  if (Number.isNaN(numericVal) || !Number.isFinite(numericVal)) return null;
  if (POSITIVE_ONLY_METRICS.has(metric) && numericVal <= 0) return null;
  return numericVal;
}

const EXCLUDED_LDRILL_DATES = new Set(["2026-10-17", "10/17/2026", "10/17/26"]);

function isExcludedLDrillDate(dateVal) {
  if (!dateVal) return false;
  return EXCLUDED_LDRILL_DATES.has(String(dateVal).trim());
}

function extractMetricsFromPlayer(player = {}) {
  const records = [];

  if (Array.isArray(player.combineHistory)) {
    for (const entry of player.combineHistory) {
      if (!entry) continue;
      records.push({
        date: entry.date || "",
        m: entry.metrics || entry,
      });
    }
  }

  records.push({
    date: player.combineEvent?.date || player.combineDate || player.metrics?.date || "",
    m: player.metrics || player,
  });

  const best = {
    forty: "",
    shuttle: "",
    threeCone: "",
    vertical: "",
    broad: "",
    flagPull: "",
    catching: "",
    throwing: "",
  };

  const updateMin = (key, rawVal) => {
    const n = parseNum(rawVal);
    if (n === "") return;
    if (best[key] === "" || n < best[key]) best[key] = n;
  };

  const updateMax = (key, rawVal) => {
    const n = parseNum(rawVal);
    if (n === "") return;
    if (best[key] === "" || n > best[key]) best[key] = n;
  };

  const updateMaxBroad = (rawVal) => {
    const inches = parseBroadJumpInches(rawVal);
    if (inches === null) return;
    if (best.broad === "" || inches > best.broad) best.broad = inches;
  };

  for (const { date, m } of records) {
    if (!m) continue;
    updateMin("forty",     m.forty     ?? m.sprint     ?? m.fortyYd);
    updateMin("shuttle",   m.shuttle   ?? m.proShuttle);

    if (!isExcludedLDrillDate(date)) {
      updateMin("threeCone", m.threeCone ?? m.lDrill ?? m.ldrill);
    }

    updateMax("vertical",  m.vertical  ?? m.vert ?? m.verticalJump ?? m.verticalInches);
    updateMaxBroad(        m.broad     ?? m.broadJump ?? m.broadInches);
    updateMax("flagPull",  m.flagPull  ?? m.flag ?? m.flagPullingPct ?? m.flagPullPct);
    updateMax("catching",  m.catching  ?? m.catchingPct);
    updateMax("throwing",  m.throwing  ?? m.throwingPct);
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
    const inRange = lowerBetter
      ? (rawValue >= x1 && rawValue <= x2)
      : (rawValue <= x1 && rawValue >= x2);

    if (inRange) {
      const ratio = (rawValue - x1) / (x2 - x1);
      return Number((y1 + ratio * (y2 - y1)).toFixed(2));
    }
  }
  return 1.0;
}

function calculateDNAScore(arg1 = {}, positionArg = "ATH", timingMethodArg = "laser", gradeArg = 10) {
  const isOptionsObj =
    arg1 &&
    typeof arg1 === "object" &&
    ("player" in arg1 ||
      "metrics" in arg1 ||
      "gradYear" in arg1 ||
      "isHandTimed" in arg1 ||
      "timingMethod" in arg1 ||
      "isUnverified" in arg1);

  const player = isOptionsObj ? arg1.player || null : null;
  const resolvedMetrics = isOptionsObj
    ? (player ? extractMetricsFromPlayer(player) : (arg1.metrics || {}))
    : (arg1 || {});

  const rawPos = isOptionsObj
    ? (player?.primaryPos || player?.pos || arg1.position || "ATH")
    : (positionArg || "ATH");
  const posBucket = POSITION_BUCKET_MAP[String(rawPos || "ATH").trim().toUpperCase()] || "ATH";

  const resolvedGradYear = isOptionsObj ? (player?.gradYear || arg1.gradYear) : null;
  const resolvedGrade = isOptionsObj
    ? (arg1.grade ? Number(arg1.grade) : getGradeFromGradYear(resolvedGradYear))
    : Number(gradeArg || 10);

  const verifications = player?.speedVerifications || (isOptionsObj ? arg1.speedVerifications : null) || {};
  const globalTiming = isOptionsObj
    ? (arg1.timingMethod || (arg1.isHandTimed ? "hand" : "laser"))
    : (timingMethodArg || "laser");

  const isMetricHandTimed = (metric) => {
    if (metric === "forty" && verifications.sprint) return verifications.sprint === "stopwatch";
    if (metric === "shuttle" && verifications.shuttle) return verifications.shuttle === "stopwatch";
    if (metric === "threeCone" && verifications.lDrill) return verifications.lDrill === "stopwatch";
    if (isOptionsObj && arg1.isUnverified !== undefined) return Boolean(arg1.isUnverified);
    return globalTiming === "hand" || globalTiming === "unverified";
  };

  const isJumpUnverified = (metric) => {
    const flag = verifications[metric];
    if (flag) {
      const normalized = String(flag).toLowerCase();
      if (VERIFIED_FLAGS.has(normalized)) return false;
      if (UNVERIFIED_FLAGS.has(normalized)) return true;
    }
    if (isOptionsObj && arg1.isUnverified !== undefined) {
      return Boolean(arg1.isUnverified);
    }
    return globalTiming === "hand" || globalTiming === "unverified";
  };

  const resolveRawMetric = (metric) => {
    if (resolvedMetrics[metric] !== undefined) return resolvedMetrics[metric];
    if (metric === "broad") return resolvedMetrics.broadJump ?? resolvedMetrics.broadInches;
    if (metric === "vertical") return resolvedMetrics.vert ?? resolvedMetrics.verticalJump ?? resolvedMetrics.verticalInches;
    return undefined;
  };

  const weights = POSITION_WEIGHTS[posBucket] || POSITION_WEIGHTS.ATH;
  const offsets = resolvedGrade <= 6 ? GRADE_OFFSETS[6] : (GRADE_OFFSETS[resolvedGrade] || {});
  const subScores = {};
  let weightedSum = 0;
  let totalWeightUsed = 0;

  for (const [metric, weight] of Object.entries(weights)) {
    if (weight === 0) continue;

    const raw = resolveRawMetric(metric);
    const numericVal = parseMetricValue(metric, raw);
    if (numericVal === null) continue;

    let adjustedVal = numericVal;

    if (HAND_TIME_PENALTY[metric] && isMetricHandTimed(metric)) {
      adjustedVal += HAND_TIME_PENALTY[metric];
    } else if (UNVERIFIED_JUMP_PENALTY[metric] && isJumpUnverified(metric)) {
      adjustedVal += UNVERIFIED_JUMP_PENALTY[metric];
    }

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
      tier: "Unrated",
      tierLabel: "Unrated",
      grade: resolvedGrade,
      isMS: resolvedGrade <= 8,
      division: resolvedGrade <= 8 ? "MS" : "HS",
      weightCoverage: 0,
      subScores,
      timingMethod: globalTiming,
    };
  }

  const finalScore = Number(Math.max(1.0, Math.min(10.0, weightedSum / totalWeightUsed)).toFixed(1));
  const tierLabel = getTierLabel(finalScore, resolvedGrade);

  return {
    score: finalScore,
    dnaScore: finalScore,
    tier: tierLabel,
    tierLabel,
    grade: resolvedGrade,
    isMS: resolvedGrade <= 8,
    division: resolvedGrade <= 8 ? "MS" : "HS",
    weightCoverage: Number(totalWeightUsed.toFixed(2)),
    subScores,
    timingMethod: globalTiming,
  };
}

function calculateMaxSpeedMph(fly10mSeconds) {
  const isBlank = fly10mSeconds === null || fly10mSeconds === undefined || String(fly10mSeconds).trim() === "";
  const seconds = Number(fly10mSeconds);

  if (isBlank || Number.isNaN(seconds) || seconds <= 0) return null;
  return Number((22.3694 / seconds).toFixed(1));
}

module.exports = {
  DNA_SCORE_VERSION,
  POSITION_WEIGHTS,
  ANCHORS,
  GRADE_OFFSETS,
  HAND_TIME_PENALTY,
  UNVERIFIED_JUMP_PENALTY,
  getGradeFromGradYear,
  isMiddleSchool,
  getTierLabel,
  extractMetricsFromPlayer,
  calculateDNAScore,
  calculateMaxSpeedMph,
};
