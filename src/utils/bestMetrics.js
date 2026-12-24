// src/utils/bestMetrics.js
// Computes an athlete's all-time best (PR) verified metrics across all recorded
// combine/clinic history entries and top-level/legacy metric fields.

const EXCLUDED_LDRILL_DATES = new Set(['2026-10-17', '10/17/2026', '10/17/26']);

const isExcludedLDrillDate = (dateVal) =>
  Boolean(dateVal && EXCLUDED_LDRILL_DATES.has(String(dateVal).trim()));

/**
 * Strictly parses a positive finite number from raw input.
 * Rejects null, undefined, "", NaN, non-finite values, and values <= 0.
 */
export function parsePositiveNumber(raw) {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') {
    return null;
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  }
  const str = String(raw).trim();
  if (!str) return null;
  // Reject explicit negative values (e.g. "-4.5s")
  if (/^-/.test(str)) return null;
  const match = str.match(/\d+(?:\.\d+)?/);
  if (!match) return null;
  const num = Number(match[0]);
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Parses broad jump measurements in either feet-and-inches (e.g. `7'4"`, `7' 4.5"`)
 * or plain total inches (e.g. `88`, `88"`). Returns positive total inches or null.
 */
export function parseBroadJumpInches(raw) {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') {
    return null;
  }
  if (typeof raw === 'number') {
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

  return parsePositiveNumber(str);
}

const formatSeconds = (num) => `${num.toFixed(2)}s`;

const formatPercent = (num) =>
  Number.isInteger(num) ? `${num}%` : `${Number(num.toFixed(1))}%`;

const formatInches = (num) =>
  Number.isInteger(num) ? `${num}"` : `${Number(num.toFixed(1))}"`;

const formatMph = (num) => `${Number(num.toFixed(1))} mph`;

const formatBroadJump = (totalInches) => {
  if (!Number.isFinite(totalInches) || totalInches <= 0) return null;
  if (totalInches >= 36) {
    const feet = Math.floor(totalInches / 12);
    const rem = Number((totalInches - feet * 12).toFixed(1));
    return `${feet}'${rem}"`;
  }
  return formatInches(totalInches);
};

const pickFirstDefined = (obj, keys) => {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const key of keys) {
    const val = obj[key];
    if (val !== undefined && val !== null && val !== '') return val;
  }
  return undefined;
};

/**
 * Field direction reference:
 * - Lower is better (timed): sprint (40-yd), tenYd, twentyYd, shuttle (5-10-5), lDrill (3-cone)
 * - Higher is better: mph (max speed), vertical, broad (total inches), catching %, throwing %, flag %, dnaScore
 */
export const LOWER_IS_BETTER_FIELDS = ['sprint', 'tenYd', 'twentyYd', 'shuttle', 'lDrill'];
export const HIGHER_IS_BETTER_FIELDS = ['mph', 'vertical', 'broad', 'catching', 'throwing', 'flag', 'dnaScore'];

export function getBestEverMetrics(athlete) {
  const emptyNumeric = {
    sprint: null,
    tenYd: null,
    twentyYd: null,
    shuttle: null,
    lDrill: null,
    mph: null,
    vertical: null,
    broadInches: null,
    catching: null,
    throwing: null,
    flag: null,
    dnaScore: null,
  };

  if (!athlete || typeof athlete !== 'object') {
    return {
      sprint: null,
      tenYd: null,
      twentyYd: null,
      shuttle: null,
      lDrill: null,
      mph: null,
      vertical: null,
      broad: null,
      catching: null,
      throwing: null,
      flag: null,
      dnaScore: null,
      numeric: emptyNumeric,
    };
  }

  const records = [];

  // 1. Scan all historical combine/event entries
  const historyArrays = [athlete.combineHistory, athlete.eventHistory, athlete.events];
  for (const arr of historyArrays) {
    if (!Array.isArray(arr)) continue;
    for (const entry of arr) {
      if (!entry || typeof entry !== 'object') continue;
      records.push({
        date: entry.date || '',
        entry,
        m: entry.metrics && typeof entry.metrics === 'object' ? entry.metrics : entry,
      });
    }
  }

  // 2. Include top-level current metrics & legacy root fields as a fallback/latest record
  const topDate =
    athlete.combineEvent?.date ||
    athlete.combineDate ||
    athlete.metrics?.date ||
    '';
  if (athlete.verifiedMetrics && typeof athlete.verifiedMetrics === 'object') {
    records.push({ date: topDate, entry: athlete, m: athlete.verifiedMetrics });
  }
  if (athlete.metrics && typeof athlete.metrics === 'object') {
    records.push({ date: topDate, entry: athlete, m: athlete.metrics });
  }
  records.push({ date: topDate, entry: athlete, m: athlete });

  const best = { ...emptyNumeric };

  const updateMin = (field, rawVal) => {
    const n = parsePositiveNumber(rawVal);
    if (n === null) return;
    if (best[field] === null || n < best[field]) {
      best[field] = n;
    }
  };

  const updateMax = (field, rawVal) => {
    const n = parsePositiveNumber(rawVal);
    if (n === null) return;
    if (best[field] === null || n > best[field]) {
      best[field] = n;
    }
  };

  const updateMaxBroad = (rawVal) => {
    const inches = parseBroadJumpInches(rawVal);
    if (inches === null) return;
    if (best.broadInches === null || inches > best.broadInches) {
      best.broadInches = inches;
    }
  };

  for (const { date, entry, m } of records) {
    // Lower is better (timed measurables)
    updateMin('sprint', pickFirstDefined(m, ['sprint', 'forty', 'fortyYd', 'dash40', 'fortyYard']));
    updateMin('tenYd', pickFirstDefined(m, ['tenYd', 'tenYard', 'split10', 'dash10']));
    updateMin('twentyYd', pickFirstDefined(m, ['twentyYd', 'twentyYard', 'split20', 'dash20']));
    updateMin('shuttle', pickFirstDefined(m, ['shuttle', 'proShuttle', 'proAgility', 'shuttle5105']));

    if (!isExcludedLDrillDate(date)) {
      updateMin('lDrill', pickFirstDefined(m, ['lDrill', 'ldrill', 'threeCone', 'cone3']));
    }

    // Higher is better (speed, explosiveness, skills, ratings)
    updateMax('mph', pickFirstDefined(m, ['mph', 'maxSpeed', 'topSpeed']));
    updateMax('vertical', pickFirstDefined(m, ['vertical', 'vert', 'verticalJump', 'verticalInches']));
    updateMaxBroad(pickFirstDefined(m, ['broad', 'broadJump', 'broadInches']));
    updateMax('catching', pickFirstDefined(m, ['catching', 'catchingPct']));
    updateMax('throwing', pickFirstDefined(m, ['throwing', 'throwingPct']));
    updateMax('flag', pickFirstDefined(m, ['flag', 'flagPull', 'flagPullingPct', 'flagPullPct']));

    const scoreCandidate =
      pickFirstDefined(entry, ['dnaScore', 'overallRating', 'score']) ??
      pickFirstDefined(m, ['dnaScore', 'overallRating', 'score']);
    updateMax('dnaScore', scoreCandidate);
  }

  return {
    sprint: best.sprint !== null ? formatSeconds(best.sprint) : null,
    tenYd: best.tenYd !== null ? formatSeconds(best.tenYd) : null,
    twentyYd: best.twentyYd !== null ? formatSeconds(best.twentyYd) : null,
    shuttle: best.shuttle !== null ? formatSeconds(best.shuttle) : null,
    lDrill: best.lDrill !== null ? formatSeconds(best.lDrill) : null,
    mph: best.mph !== null ? formatMph(best.mph) : null,
    vertical: best.vertical !== null ? formatInches(best.vertical) : null,
    broad: best.broadInches !== null ? formatBroadJump(best.broadInches) : null,
    catching: best.catching !== null ? formatPercent(best.catching) : null,
    throwing: best.throwing !== null ? formatPercent(best.throwing) : null,
    flag: best.flag !== null ? formatPercent(best.flag) : null,
    dnaScore: best.dnaScore !== null ? best.dnaScore.toFixed(1) : null,
    numeric: best,
  };
}
