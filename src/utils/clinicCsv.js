// src/utils/clinicCsv.js
// Pure CSV template generator, RFC-4180 parser, validator, and Firestore payload builder
// for the Admin "Upload Clinic CSV" importer.
//
// Enforces:
// - Exact 14 RushLine Ratings profile & combine headers (no Catching %, Throwing %, Flag Pull %)
// - Strict playerPii isolation (emails NEVER appear on public players/{playerId} payloads)
// - Blank-input safety (blanks stay null/omitted — never 0 or NaN)
// - Preservation of historical drill metrics and non-CSV profile fields on updates
// - DNA Score v2.1 calculation via dnaScore.js (Max Speed display-only, MS scaling preserved)

import { calculateDNAScore } from './dnaScore';
import { parseBroadJumpInches } from './bestMetrics';

export const MAX_CLINIC_CSV_BATCH_ROWS = 250;

export const CLINIC_CSV_TEMPLATE_FILENAME = 'rushline-clinic-import-template.csv';

export const CLINIC_CSV_TEMPLATE_HEADERS = Object.freeze([
  'Athlete Name',
  'Athlete Email',
  'Parent Email',
  'City',
  'Club/High School',
  'Graduation Year',
  'Primary Position',
  'Secondary Position',
  '40-Yd',
  '5-10-5',
  'L-Drill',
  'Max Speed',
  'Broad Jump',
  'Vertical',
]);

// Forbidden PII keys that must NEVER be written to public players/{playerId} documents.
export const FORBIDDEN_PUBLIC_PII_KEYS = Object.freeze([
  'accessCode',
  'athleteEmail',
  'guardianEmail',
  'parentEmail',
  'email',
  'athletePhone',
  'guardianPhone',
  'parentPhone',
  'guardianName',
  'familyAddress',
]);

// Explicitly excluded drill % headers — stripped from template, required checks, preview, and writes.
const EXCLUDED_DRILL_NORMALIZED_KEYS = new Set([
  'catching',
  'catching_pct',
  'catchingpct',
  'catching_percent',
  'throwing',
  'throwing_pct',
  'throwingpct',
  'throwing_accuracy',
  'throwing_accuracy_pct',
  'flag',
  'flag_pull',
  'flagpull',
  'flag_pull_pct',
  'flagpullpct',
  'flag_pulling',
  'flag_pulling_pct',
]);

const HEADER_ALIASES = Object.freeze({
  athlete_name: 'athleteName',
  athletename: 'athleteName',
  name: 'athleteName',
  player_name: 'athleteName',
  playername: 'athleteName',

  athlete_email: 'athleteEmail',
  athleteemail: 'athleteEmail',
  player_email: 'athleteEmail',
  playeremail: 'athleteEmail',

  parent_email: 'parentEmail',
  parentemail: 'parentEmail',
  guardian_email: 'parentEmail',
  guardianemail: 'parentEmail',
  email: 'parentEmail',

  city: 'city',
  hometown: 'city',

  club_high_school: 'externalClub',
  clubhighschool: 'externalClub',
  club_school: 'externalClub',
  club: 'externalClub',
  high_school: 'externalClub',
  highschool: 'externalClub',
  school: 'externalClub',
  external_club: 'externalClub',
  externalclub: 'externalClub',

  graduation_year: 'gradYear',
  graduationyear: 'gradYear',
  grad_year: 'gradYear',
  gradyear: 'gradYear',
  class_year: 'gradYear',
  classyear: 'gradYear',
  class: 'gradYear',

  primary_position: 'primaryPos',
  primaryposition: 'primaryPos',
  primary_pos: 'primaryPos',
  primarypos: 'primaryPos',
  position: 'primaryPos',
  pos: 'primaryPos',

  secondary_position: 'secondaryPos',
  secondaryposition: 'secondaryPos',
  secondary_pos: 'secondaryPos',
  secondarypos: 'secondaryPos',
  sec_pos: 'secondaryPos',
  pos2: 'secondaryPos',

  '40_yd': 'forty',
  '40yd': 'forty',
  '40_yard': 'forty',
  '40yard': 'forty',
  '40_yd_dash': 'forty',
  forty: 'forty',
  forty_yd: 'forty',
  sprint: 'forty',
  dash_40: 'forty',

  '5_10_5': 'shuttle',
  '5105': 'shuttle',
  '5_10_5_shuttle': 'shuttle',
  shuttle: 'shuttle',
  pro_shuttle: 'shuttle',
  proshuttle: 'shuttle',

  l_drill: 'lDrill',
  ldrill: 'lDrill',
  l_drill_3_cone: 'lDrill',
  three_cone: 'lDrill',
  threecone: 'lDrill',
  '3_cone': 'lDrill',
  '3cone': 'lDrill',

  max_speed: 'mph',
  maxspeed: 'mph',
  mph: 'mph',
  top_speed: 'mph',
  '10m_fly_mph': 'mph',

  broad_jump: 'broadJump',
  broadjump: 'broadJump',
  broad: 'broadJump',

  vertical: 'vertical',
  vertical_jump: 'vertical',
  verticaljump: 'vertical',
  vert: 'vertical',
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const BLANK_SENTINEL_RE = /^(?:n\/?a|none|null|[-—–]+)$/i;

export function normalizeClinicHeaderKey(rawHeader) {
  const cleaned = String(rawHeader || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s\u00A0/\\–—-]+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');

  if (!cleaned) return { key: null, excluded: false };
  if (EXCLUDED_DRILL_NORMALIZED_KEYS.has(cleaned)) {
    return { key: null, excluded: true };
  }
  return { key: HEADER_ALIASES[cleaned] || null, excluded: false };
}

/**
 * Generates the exact 14-header downloadable CSV template with zero Catching %,
 * Throwing %, or Flag Pull % columns.
 */
export function buildClinicCsvTemplateContent() {
  return `${CLINIC_CSV_TEMPLATE_HEADERS.join(',')}\r\n`;
}

/**
 * RFC-4180 CSV parser returning raw header metadata + canonical row objects
 * (strictly excluding Catching %, Throwing %, and Flag Pull %).
 */
export function parseClinicCsvDocument(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const matrix = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      matrix.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      matrix.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    matrix.push(row);
  }

  const nonEmptyRows = matrix.filter((r) => r.some((v) => v !== ''));
  if (nonEmptyRows.length === 0) {
    return {
      rawHeaders: [],
      mappedHeaders: [],
      missingRequiredHeaders: ['Athlete Name', 'Parent Email or Athlete Email'],
      ignoredDrillHeaders: [],
      rows: [],
    };
  }

  const rawHeaders = nonEmptyRows[0];
  const mappedHeaders = [];
  const ignoredDrillHeaders = [];
  const presentKeys = new Set();

  for (const rawHeader of rawHeaders) {
    const { key, excluded } = normalizeClinicHeaderKey(rawHeader);
    mappedHeaders.push(key);
    if (excluded) {
      ignoredDrillHeaders.push(String(rawHeader || '').trim());
    } else if (key) {
      presentKeys.add(key);
    }
  }

  const missingRequiredHeaders = [];
  if (!presentKeys.has('athleteName')) missingRequiredHeaders.push('Athlete Name');
  if (!presentKeys.has('parentEmail') && !presentKeys.has('athleteEmail')) {
    missingRequiredHeaders.push('Parent Email or Athlete Email');
  }

  const rows = [];
  for (let r = 1; r < nonEmptyRows.length; r++) {
    const values = nonEmptyRows[r];
    const obj = {};
    let hasValue = false;
    for (let c = 0; c < mappedHeaders.length; c++) {
      const key = mappedHeaders[c];
      if (!key) continue;
      const val = values[c] !== undefined ? values[c].trim() : '';
      if (val !== '') {
        obj[key] = val;
        hasValue = true;
      }
    }
    if (hasValue) rows.push(obj);
  }

  return {
    rawHeaders,
    mappedHeaders,
    missingRequiredHeaders,
    ignoredDrillHeaders,
    rows,
  };
}

/**
 * Convenience wrapper returning just the parsed row array (canonical keys).
 */
export function parseClinicCsvText(rawText) {
  return parseClinicCsvDocument(rawText).rows;
}

export function normalizeEmailValue(raw) {
  if (raw === null || raw === undefined) return { email: '', valid: true, provided: false };
  const trimmed = String(raw).trim().toLowerCase();
  if (!trimmed || BLANK_SENTINEL_RE.test(trimmed)) {
    return { email: '', valid: true, provided: false };
  }
  const valid = trimmed.length <= 254 && EMAIL_RE.test(trimmed);
  return { email: valid ? trimmed : '', raw: trimmed, valid, provided: true };
}

export function normalizePositionCode(raw) {
  if (raw === null || raw === undefined) return '';
  const trimmed = String(raw).trim().toUpperCase().slice(0, 30);
  if (!trimmed || BLANK_SENTINEL_RE.test(trimmed)) return '';
  if (trimmed === 'RUSHER') return 'RUSH';
  return trimmed;
}

export function parseGradYearCell(raw) {
  if (raw === null || raw === undefined) return { value: null, valid: true };
  const trimmed = String(raw).trim();
  if (!trimmed || BLANK_SENTINEL_RE.test(trimmed)) return { value: null, valid: true };
  if (!/^\d{4}$/.test(trimmed)) return { value: null, valid: false, raw: trimmed };
  const yr = Number(trimmed);
  if (!Number.isInteger(yr) || yr < 2020 || yr > 2040) {
    return { value: null, valid: false, raw: trimmed };
  }
  return { value: yr, valid: true };
}

/**
 * Parses a positive finite numeric combine cell (optionally carrying units like `s`, `sec`, `mph`, `in`, `"`).
 * Blank cells return `{ value: null, valid: true }` — NEVER `0` or `NaN`.
 */
export function parseCombineNumericCell(raw, { allowUnitsRegex = /^(?:s|sec|secs|mph|in|inch|inches|")?$/i } = {}) {
  if (raw === null || raw === undefined) return { value: null, valid: true };
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return { value: null, valid: false, raw: String(raw) };
    return { value: raw, valid: true };
  }
  const trimmed = String(raw).trim();
  if (!trimmed || BLANK_SENTINEL_RE.test(trimmed)) return { value: null, valid: true };
  if (/^-/.test(trimmed)) return { value: null, valid: false, raw: trimmed };

  const match = trimmed.match(/^(\d+(?:\.\d+)?)\s*([a-zA-Z"]*)$/);
  if (!match || !allowUnitsRegex.test(match[2] || '')) {
    return { value: null, valid: false, raw: trimmed };
  }
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num <= 0) {
    return { value: null, valid: false, raw: trimmed };
  }
  return { value: num, valid: true };
}

/**
 * Parses Broad Jump in either total inches (`84`, `84"`, `84 in`) or feet-and-inches (`7'0"`, `7' 2.5"`).
 * Blank cells return `{ value: null, valid: true }` — NEVER `0` or `NaN`.
 */
export function parseBroadJumpCell(raw) {
  if (raw === null || raw === undefined) return { value: null, valid: true };
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return { value: null, valid: false, raw: String(raw) };
    return { value: raw, valid: true };
  }
  const trimmed = String(raw).trim();
  if (!trimmed || BLANK_SENTINEL_RE.test(trimmed)) return { value: null, valid: true };
  if (/^-/.test(trimmed)) return { value: null, valid: false, raw: trimmed };

  const strictPattern =
    /^(?:\d+(?:\.\d+)?\s*(?:'|ft\.?)\s*(?:\d+(?:\.\d+)?)?\s*(?:"|in\.?)?|\d+(?:\.\d+)?\s*(?:"|in\.?|inches?)?)$/i;
  if (!strictPattern.test(trimmed)) {
    return { value: null, valid: false, raw: trimmed };
  }
  const inches = parseBroadJumpInches(trimmed);
  if (inches === null || !Number.isFinite(inches) || inches <= 0) {
    return { value: null, valid: false, raw: trimmed };
  }
  return { value: Number(inches.toFixed(1)), valid: true };
}

export function formatBroadJumpMetric(totalInches) {
  if (typeof totalInches !== 'number' || !Number.isFinite(totalInches) || totalInches <= 0) {
    return null;
  }
  if (totalInches >= 36) {
    const feet = Math.floor(totalInches / 12);
    const rem = Number((totalInches - feet * 12).toFixed(1));
    return `${feet}'${rem}"`;
  }
  return `${Number(totalInches.toFixed(1))}"`;
}

export function formatSecondsMetric(val) {
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) return null;
  return `${val.toFixed(2)}s`;
}

export function formatMphMetric(val) {
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) return null;
  return `${Number(val.toFixed(1))} mph`;
}

export function formatVerticalMetric(val) {
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) return null;
  return `${Number(val.toFixed(1))}"`;
}

export function normalizeComparableName(raw) {
  return String(raw || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseMetricComparableNum(raw, isBroad = false) {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return null;
  if (isBroad) {
    const inches = parseBroadJumpInches(raw);
    return inches !== null && Number.isFinite(inches) && inches > 0 ? inches : null;
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  }
  const str = String(raw).trim();
  if (!str || /^-/.test(str)) return null;
  const cleaned = str.replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) && n > 0 ? n : null;
}

const LOWER_IS_BETTER_METRIC_KEYS = new Set(['sprint', 'shuttle', 'lDrill', 'tenYd', 'twentyYd']);

/**
 * Merge incoming clinic metrics into existing verified metrics while keeping
 * all-time best marks per event (lower time for 40-Yd / 5-10-5 / L-Drill,
 * higher mark for Vertical / Broad Jump / Max Speed) and preserving historical drill %.
 */
export function mergeBestVerifiedMetricsForCsv(existingMetrics = {}, incomingMetrics = {}) {
  const merged = existingMetrics && typeof existingMetrics === 'object' ? { ...existingMetrics } : {};
  const incoming = incomingMetrics && typeof incomingMetrics === 'object' ? incomingMetrics : {};

  for (const [key, incomingVal] of Object.entries(incoming)) {
    if (incomingVal === null || incomingVal === undefined || incomingVal === '') continue;
    const existingVal = merged[key];
    if (existingVal === null || existingVal === undefined || existingVal === '') {
      merged[key] = incomingVal;
      continue;
    }

    const isBroad = key === 'broad';
    const existingNum = parseMetricComparableNum(existingVal, isBroad);
    const incomingNum = parseMetricComparableNum(incomingVal, isBroad);

    if (existingNum === null) {
      merged[key] = incomingVal;
      continue;
    }
    if (incomingNum === null) {
      continue;
    }

    const lowerBetter = LOWER_IS_BETTER_METRIC_KEYS.has(key);
    if (lowerBetter ? incomingNum < existingNum : incomingNum > existingNum) {
      merged[key] = incomingVal;
    }
  }

  return merged;
}

function buildUpdatedClinicHistory(existingPlayer, { clinicCohortId, event, date, location }) {
  const entries = [];
  const indexByCohort = new Map();
  const seenNoCohort = new Set();

  const addEntry = (item) => {
    if (!item) return;
    const cohort = String(item.clinicCohortId || item.clinicId || item.id || '').trim();
    const ev = String(item.event || item.name || cohort || '').trim();
    const dt = String(item.date || '').trim();
    const loc = String(item.location || '').trim();
    if (!cohort && !ev && !dt) return;

    if (cohort) {
      const cohortKey = cohort.toLowerCase();
      if (indexByCohort.has(cohortKey)) {
        const existing = entries[indexByCohort.get(cohortKey)];
        if (!existing.date && dt) existing.date = dt;
        if (!existing.location && loc) existing.location = loc;
        if ((!existing.event || existing.event === existing.clinicCohortId) && ev) existing.event = ev;
        return;
      }
      indexByCohort.set(cohortKey, entries.length);
      entries.push({
        clinicCohortId: cohort,
        ...(ev ? { event: ev } : {}),
        ...(dt ? { date: dt } : {}),
        ...(loc ? { location: loc } : {}),
      });
      return;
    }

    const fallbackKey = `${ev.toLowerCase()}|${dt.toLowerCase()}`;
    if (seenNoCohort.has(fallbackKey)) return;
    seenNoCohort.add(fallbackKey);
    entries.push({
      ...(ev ? { event: ev } : {}),
      ...(dt ? { date: dt } : {}),
      ...(loc ? { location: loc } : {}),
    });
  };

  if (Array.isArray(existingPlayer?.clinicHistory)) {
    for (const item of existingPlayer.clinicHistory) {
      if (typeof item === 'string') addEntry({ clinicCohortId: item, event: item });
      else addEntry(item);
    }
  }
  if (Array.isArray(existingPlayer?.combineHistory)) {
    for (const item of existingPlayer.combineHistory) {
      addEntry(item);
    }
  }
  if (existingPlayer?.clinicCohortId || existingPlayer?.combineDate) {
    addEntry({
      clinicCohortId: existingPlayer.clinicCohortId || '',
      event: existingPlayer.verifiedEvent || existingPlayer.clinicCohortId || '',
      date: existingPlayer.combineDate || existingPlayer.combineEvent?.date || '',
      location: existingPlayer.combineLocation || existingPlayer.combineEvent?.location || '',
    });
  }

  addEntry({ clinicCohortId, event, date, location });
  return entries;
}

/**
 * Safely matches an imported row against existing athlete records without colliding siblings:
 * 1. Exact match on normalized athleteEmail
 * 2. Exact match on normalized parentEmail when normalized Athlete Name also matches (sibling-safe)
 * 3. Fallback match on normalized firstName + lastName (ignoring case/whitespace/punctuation) + gradYear
 */
export function matchExistingAthlete(parsedFields, players = [], playerPiiById = {}) {
  if (!Array.isArray(players) || players.length === 0) return null;

  const cleanAthleteEmail = (parsedFields.athleteEmail || '').trim().toLowerCase();
  const cleanParentEmail = (parsedFields.parentEmail || '').trim().toLowerCase();
  const normalizedName = normalizeComparableName(parsedFields.athleteName);
  const gradYear = parsedFields.gradYear;

  // 1. Exact match on normalized athleteEmail
  if (cleanAthleteEmail) {
    const byAthleteEmail = players.find((p) => {
      const pii = playerPiiById?.[p.id] || {};
      const existingEmail = String(pii.athleteEmail || p.athleteEmail || '').trim().toLowerCase();
      return existingEmail && existingEmail === cleanAthleteEmail;
    });
    if (byAthleteEmail) return byAthleteEmail;
  }

  // 2. Exact match on normalized parentEmail when Athlete Name also matches (prevents sibling collisions)
  if (normalizedName && cleanParentEmail) {
    const byNameAndParent = players.find((p) => {
      const pName = normalizeComparableName(p.name);
      if (!pName || pName !== normalizedName) return false;
      const pii = playerPiiById?.[p.id] || {};
      const existingParent = String(pii.guardianEmail || pii.parentEmail || p.guardianEmail || p.parentEmail || '')
        .trim()
        .toLowerCase();
      return existingParent && existingParent === cleanParentEmail;
    });
    if (byNameAndParent) return byNameAndParent;
  }

  // 3. Fallback match on normalized firstName + lastName (ignoring case/whitespace/punctuation) + gradYear
  if (normalizedName && gradYear) {
    const byNameAndGrad = players.find((p) => {
      const pName = normalizeComparableName(p.name);
      const pGrad = Number(p.gradYear);
      return pName && pName === normalizedName && pGrad === gradYear;
    });
    if (byNameAndGrad) return byNameAndGrad;
  }

  return null;
}

/**
 * Evaluates a single parsed CSV row: validates all 14 standardized columns, calculates
 * laser-verified RushLine Score via `dnaScore.js` (Max Speed display-only, MS scaling
 * preserved, historical drills untouched on updates), and constructs strictly isolated
 * public (`players/{id}`) and private (`playerPii/{id}`) payloads.
 */
export function buildClinicImportRowPlan(
  rawRow = {},
  rowNumber = 1,
  {
    players = [],
    playerPiiById = {},
    clinicCohortId = '',
    clinicDate = new Date().toISOString().slice(0, 10),
    clinicEvent = '',
    clinicLocation = 'RushLine Verified Clinic',
    now = Date.now(),
  } = {}
) {
  const errors = [];
  const warnings = [];

  const athleteName = String(rawRow.athleteName || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 120);
  if (!athleteName) {
    errors.push('Missing Athlete Name');
  }

  const parentEmailRes = normalizeEmailValue(rawRow.parentEmail);
  if (parentEmailRes.provided && !parentEmailRes.valid) {
    errors.push(`Invalid Parent Email ("${parentEmailRes.raw}")`);
  }

  const athleteEmailRes = normalizeEmailValue(rawRow.athleteEmail);
  if (athleteEmailRes.provided && !athleteEmailRes.valid) {
    errors.push(`Invalid Athlete Email ("${athleteEmailRes.raw}")`);
  }

  if (!parentEmailRes.email && !athleteEmailRes.email) {
    if (!parentEmailRes.provided && !athleteEmailRes.provided) {
      errors.push('Missing both Athlete Email and Parent Email — at least one valid email is required');
    }
  }

  if (
    athleteEmailRes.email &&
    parentEmailRes.email &&
    athleteEmailRes.email === parentEmailRes.email
  ) {
    warnings.push('Parent Email matches Athlete Email — parent email should differ from athlete email.');
  }

  if (!parentEmailRes.email && athleteEmailRes.email) {
    warnings.push('Parent Email is blank — profile will be marked parentLinkPending and code will send to Athlete Email only.');
  }

  const city = String(rawRow.city || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 100);
  const externalClub = String(rawRow.externalClub || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 150);

  const gradYearRes = parseGradYearCell(rawRow.gradYear);
  if (!gradYearRes.valid) {
    errors.push(`Invalid Graduation Year ("${gradYearRes.raw}") — use a 4-digit year (2020–2040)`);
  }

  const primaryPos = normalizePositionCode(rawRow.primaryPos);
  const secondaryPos = normalizePositionCode(rawRow.secondaryPos);

  const fortyRes = parseCombineNumericCell(rawRow.forty);
  if (!fortyRes.valid) warnings.push(`Ignored invalid 40-Yd value ("${fortyRes.raw}")`);

  const shuttleRes = parseCombineNumericCell(rawRow.shuttle);
  if (!shuttleRes.valid) warnings.push(`Ignored invalid 5-10-5 value ("${shuttleRes.raw}")`);

  const lDrillRes = parseCombineNumericCell(rawRow.lDrill);
  if (!lDrillRes.valid) warnings.push(`Ignored invalid L-Drill value ("${lDrillRes.raw}")`);

  const mphRes = parseCombineNumericCell(rawRow.mph);
  if (!mphRes.valid) warnings.push(`Ignored invalid Max Speed value ("${mphRes.raw}")`);

  const broadRes = parseBroadJumpCell(rawRow.broadJump);
  if (!broadRes.valid) warnings.push(`Ignored invalid Broad Jump value ("${broadRes.raw}")`);

  const verticalRes = parseCombineNumericCell(rawRow.vertical);
  if (!verticalRes.valid) warnings.push(`Ignored invalid Vertical value ("${verticalRes.raw}")`);

  const parsedMetrics = {
    forty: fortyRes.value,
    shuttle: shuttleRes.value,
    lDrill: lDrillRes.value,
    mph: mphRes.value,
    broadJump: broadRes.value,
    vertical: verticalRes.value,
  };

  const parsedFields = {
    athleteName,
    athleteEmail: athleteEmailRes.email,
    parentEmail: parentEmailRes.email,
    city,
    externalClub,
    gradYear: gradYearRes.value,
    primaryPos,
    secondaryPos,
  };

  const existingPlayer = errors.length === 0
    ? matchExistingAthlete(parsedFields, players, playerPiiById)
    : null;
  const existingPii = existingPlayer ? (playerPiiById?.[existingPlayer.id] || null) : null;
  const isUpdate = Boolean(existingPlayer);

  // Build formatted combine metrics from ONLY non-null parsed CSV cells (never 0, never NaN, zero drill % keys)
  const incomingFormattedMetrics = {};
  const formattedSprint = formatSecondsMetric(parsedMetrics.forty);
  const formattedShuttle = formatSecondsMetric(parsedMetrics.shuttle);
  const formattedLDrill = formatSecondsMetric(parsedMetrics.lDrill);
  const formattedMph = formatMphMetric(parsedMetrics.mph);
  const formattedBroad = formatBroadJumpMetric(parsedMetrics.broadJump);
  const formattedVertical = formatVerticalMetric(parsedMetrics.vertical);

  if (formattedSprint) incomingFormattedMetrics.sprint = formattedSprint;
  if (formattedShuttle) incomingFormattedMetrics.shuttle = formattedShuttle;
  if (formattedLDrill) incomingFormattedMetrics.lDrill = formattedLDrill;
  if (formattedMph) incomingFormattedMetrics.mph = formattedMph;
  if (formattedBroad) incomingFormattedMetrics.broad = formattedBroad;
  if (formattedVertical) incomingFormattedMetrics.vertical = formattedVertical;

  const hasAnyIncomingMetric = Object.keys(incomingFormattedMetrics).length > 0;

  // Preserve ALL existing metrics (including historical catching, throwing, flag) and keep
  // all-time best verified marks per event when updating a returning athlete
  const existingMetrics =
    existingPlayer?.metrics && typeof existingPlayer.metrics === 'object'
      ? { ...existingPlayer.metrics }
      : {};
  const mergedMetrics = isUpdate
    ? mergeBestVerifiedMetricsForCsv(existingMetrics, incomingFormattedMetrics)
    : { ...incomingFormattedMetrics };

  const resolvedPos = primaryPos || existingPlayer?.primaryPos || 'ATH';
  const resolvedGradYear = gradYearRes.value ?? existingPlayer?.gradYear ?? null;
  const cleanCohort = String(clinicCohortId || '').trim();
  const resolvedEventName = String(clinicEvent || cleanCohort || 'RushLine Verified Clinic').trim().slice(0, 120);
  const resolvedLocation = String(clinicLocation || 'RushLine Verified Clinic').trim().slice(0, 120);
  const resolvedDate = String(clinicDate || new Date(now).toISOString().slice(0, 10)).trim().slice(0, 32);

  const speedVerifications = {
    ...(existingPlayer?.speedVerifications && typeof existingPlayer.speedVerifications === 'object'
      ? existingPlayer.speedVerifications
      : {}),
    sprint: 'laser',
    shuttle: 'laser',
    lDrill: 'laser',
    mph: 'laser',
  };

  const existingHistory = Array.isArray(existingPlayer?.combineHistory)
    ? [...existingPlayer.combineHistory]
    : [];

  // Build provisional history entry for DNA Score v2.1 calculation (keeps historical drills + PRs intact)
  const newHistoryMetrics = { ...incomingFormattedMetrics };
  const scoringHistory = hasAnyIncomingMetric
    ? [
        ...existingHistory.filter(
          (entry) => !(entry?.date === resolvedDate && entry?.clinicCohortId === cleanCohort && cleanCohort)
        ),
        {
          date: resolvedDate,
          event: resolvedEventName,
          location: resolvedLocation,
          ...(cleanCohort ? { clinicCohortId: cleanCohort } : {}),
          verified: true,
          metrics: newHistoryMetrics,
        },
      ]
    : existingHistory;

  const scoreResult = calculateDNAScore({
    player: {
      name: athleteName,
      primaryPos: resolvedPos,
      gradYear: resolvedGradYear || undefined,
      grade: existingPlayer?.grade || undefined,
      speedVerifications,
      combineHistory: scoringHistory,
      combineDate: resolvedDate,
      metrics: mergedMetrics,
    },
    timingMethod: 'laser',
  });

  const computedScore = scoreResult.score > 0 ? scoreResult.score : null;

  const nextCombineHistory = hasAnyIncomingMetric
    ? [
        ...existingHistory.filter(
          (entry) => !(entry?.date === resolvedDate && entry?.clinicCohortId === cleanCohort && cleanCohort)
        ),
        {
          date: resolvedDate,
          event: resolvedEventName,
          location: resolvedLocation,
          ...(cleanCohort ? { clinicCohortId: cleanCohort } : {}),
          verified: true,
          ...(computedScore !== null ? { dnaScore: computedScore } : {}),
          speedVerifications,
          metrics: newHistoryMetrics,
        },
      ]
    : existingHistory;

  const hasEffectiveParentEmail = isUpdate
    ? Boolean(parentEmailRes.email || existingPii?.guardianEmail || existingPlayer?.hasGuardianEmail)
    : Boolean(parentEmailRes.email);
  const parentLinkPending = !hasEffectiveParentEmail;

  const nextClinicHistory = buildUpdatedClinicHistory(existingPlayer, {
    clinicCohortId: cleanCohort,
    event: resolvedEventName,
    date: resolvedDate,
    location: resolvedLocation,
  });

  // Strictly public players/{playerId} payload (ZERO PII keys; never overwrites non-CSV fields with blanks)
  let publicPlayerPayload;
  if (isUpdate) {
    publicPlayerPayload = {
      name: athleteName,
      ...(city ? { city } : {}),
      ...(externalClub ? { externalClub } : {}),
      ...(gradYearRes.value !== null ? { gradYear: gradYearRes.value } : {}),
      ...(primaryPos ? { primaryPos } : {}),
      ...(secondaryPos ? { secondaryPos } : {}),
      hasGuardianEmail: hasEffectiveParentEmail,
      parentLinkPending,
      isVerified: true,
      speedVerifications,
      metrics: mergedMetrics,
      combineHistory: nextCombineHistory,
      ...(nextClinicHistory.length > 0 ? { clinicHistory: nextClinicHistory } : {}),
      ...(hasAnyIncomingMetric
        ? {
            combineEvent: { location: resolvedLocation, date: resolvedDate },
            combineLocation: resolvedLocation,
            combineDate: resolvedDate,
          }
        : {}),
      ...(cleanCohort ? { clinicCohortId: cleanCohort } : {}),
      ...(computedScore !== null
        ? {
            dnaScore: computedScore,
            dnaTier: scoreResult.tier,
            divisionScale: scoreResult.division,
          }
        : {}),
      updatedAt: now,
    };
  } else {
    publicPlayerPayload = {
      name: athleteName,
      primaryPos: resolvedPos,
      secondaryPos: secondaryPos || '',
      gradYear: gradYearRes.value,
      city: city || '',
      externalClub: externalClub || '',
      hasGuardianEmail: hasEffectiveParentEmail,
      parentLinkPending,
      isVerified: true,
      speedVerifications,
      metrics: mergedMetrics,
      combineHistory: nextCombineHistory,
      ...(nextClinicHistory.length > 0 ? { clinicHistory: nextClinicHistory } : {}),
      ...(hasAnyIncomingMetric
        ? {
            combineEvent: { location: resolvedLocation, date: resolvedDate },
            combineLocation: resolvedLocation,
            combineDate: resolvedDate,
          }
        : {}),
      ...(cleanCohort ? { clinicCohortId: cleanCohort } : {}),
      ...(computedScore !== null
        ? {
            dnaScore: computedScore,
            dnaTier: scoreResult.tier,
            divisionScale: scoreResult.division,
          }
        : {}),
      isHidden: false,
      views: 0,
      createdAt: now,
      updatedAt: now,
    };
  }

  // Strictly private private/data/playerPii/{playerId} payload
  // When Parent Email is blank on a new athlete (or existing athlete without a parent email),
  // explicitly store parentEmail: null / guardianEmail: null; never wipe an existing guardianEmail.
  const playerPiiPayload = {
    ...(parentEmailRes.email
      ? { guardianEmail: parentEmailRes.email }
      : !hasEffectiveParentEmail
      ? { guardianEmail: null, parentEmail: null }
      : {}),
    ...(athleteEmailRes.email ? { athleteEmail: athleteEmailRes.email } : {}),
    updatedAt: now,
  };

  // Clean row payload for adminImportClinicCodes callable (no blank/NaN metrics, no drill % keys)
  const backendCodeRow = {
    athlete_name: athleteName,
    guardian_email: parentEmailRes.email || '',
    ...(athleteEmailRes.email ? { athlete_email: athleteEmailRes.email } : {}),
    parentLinkPending,
    primaryPos: resolvedPos,
    ...(secondaryPos ? { secondaryPos } : {}),
    ...(resolvedGradYear !== null ? { gradYear: resolvedGradYear } : {}),
    ...(city ? { city } : {}),
    ...(externalClub ? { externalClub } : {}),
    clinicDate: resolvedDate,
    clinicEvent: resolvedEventName,
    clinicLocation: resolvedLocation,
    ...(formattedSprint ? { sprint: formattedSprint, forty: formattedSprint } : {}),
    ...(formattedShuttle ? { shuttle: formattedShuttle } : {}),
    ...(formattedLDrill ? { lDrill: formattedLDrill } : {}),
    ...(formattedMph ? { mph: formattedMph } : {}),
    ...(parsedMetrics.broadJump !== null ? { broadJump: parsedMetrics.broadJump } : {}),
    ...(parsedMetrics.vertical !== null ? { vertical: parsedMetrics.vertical } : {}),
  };

  return {
    rowNumber,
    valid: errors.length === 0,
    errors,
    warnings,
    action: isUpdate ? 'update' : 'create',
    existingPlayerId: existingPlayer?.id || null,
    existingPlayer,
    parsedFields,
    parsedMetrics,
    formattedMetrics: {
      sprint: formattedSprint,
      shuttle: formattedShuttle,
      lDrill: formattedLDrill,
      mph: formattedMph,
      broad: formattedBroad,
      vertical: formattedVertical,
    },
    scoreResult,
    computedScore,
    publicPlayerPayload,
    playerPiiPayload,
    backendCodeRow,
  };
}

function escapeCsvCell(value) {
  const str = String(value ?? '').replace(/[\r\n]+/g, ' ');
  const neutralized = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildMailerLiteCsvContent(mailerliteRows = []) {
  const header = ['email', 'athlete_name', 'clinic_access_code', 'clinic_cohort_id'].join(',');
  const lines = mailerliteRows.map((r) =>
    [
      escapeCsvCell(r.email),
      escapeCsvCell(r.athlete_name),
      escapeCsvCell(r.clinic_access_code),
      escapeCsvCell(r.clinic_cohort_id),
    ].join(',')
  );
  return [header, ...lines].join('\r\n');
}
