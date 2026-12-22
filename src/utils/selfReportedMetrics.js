// src/utils/selfReportedMetrics.js
// Schema, validation, sanity bounds, and display formatting for athlete-submitted
// (self-reported, unverified) metrics. Strictly isolated from staff-verified combine
// metrics (`metrics`, `verifiedMetrics`, `combineHistory`) and `dnaScore`.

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
