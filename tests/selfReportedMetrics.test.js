import { describe, it, expect } from 'vitest';
import {
  SELF_REPORTED_METRIC_KEYS,
  buildSelfReportedFormState,
  validateSelfReportedMetricsForm,
  hasAnySelfReportedMetrics,
  formatSelfReportedMetricValue,
} from '../src/utils/selfReportedMetrics.js';

describe('Athlete Self-Reported Metrics — Schema, Validation & Formatting', () => {
  it('saves blank inputs as null and never returns NaN', () => {
    const res = validateSelfReportedMetricsForm({
      sprint: '',
      shuttle: '   ',
      lDrill: null,
      mph: undefined,
      catching: '90',
    });

    expect(res.valid).toBe(true);
    expect(res.errors).toEqual({});
    expect(res.payload.sprint).toBeNull();
    expect(res.payload.shuttle).toBeNull();
    expect(res.payload.lDrill).toBeNull();
    expect(res.payload.mph).toBeNull();
    expect(res.payload.catching).toBe(90);

    for (const key of SELF_REPORTED_METRIC_KEYS) {
      const val = res.payload[key];
      expect(val === null || (typeof val === 'number' && Number.isFinite(val))).toBe(true);
      expect(Number.isNaN(val)).toBe(false);
    }
  });

  it('rejects non-numeric strings and out-of-range sanity values', () => {
    const res = validateSelfReportedMetricsForm({
      sprint: '2.1',
      shuttle: 'abc',
      lDrill: '15.0',
      mph: '30',
      broad: '20',
      vertical: '60',
      catching: '105',
      throwing: '-5',
    });

    expect(res.valid).toBe(false);
    expect(res.errors.sprint).toBeTruthy();
    expect(res.errors.shuttle).toBeTruthy();
    expect(res.errors.lDrill).toBeTruthy();
    expect(res.errors.mph).toBeTruthy();
    expect(res.errors.broad).toBeTruthy();
    expect(res.errors.vertical).toBeTruthy();
    expect(res.errors.catching).toBeTruthy();
    expect(res.errors.throwing).toBeTruthy();
  });

  it('ignores extraneous non-allowlisted keys and builds clean form state', () => {
    const res = validateSelfReportedMetricsForm({
      sprint: '5.185',
      isVerified: true,
      dnaScore: 9.9,
      accessCode: 'HACK',
    });

    expect(res.valid).toBe(true);
    expect(res.payload.sprint).toBe(5.19);
    expect('isVerified' in res.payload).toBe(false);
    expect('dnaScore' in res.payload).toBe(false);
    expect('accessCode' in res.payload).toBe(false);

    const form = buildSelfReportedFormState({
      selfReportedMetrics: { sprint: 5.18, shuttle: null },
    });
    expect(form.sprint).toBe('5.18');
    expect(form.shuttle).toBe('');
    expect(hasAnySelfReportedMetrics({ selfReportedMetrics: { sprint: 5.18 } })).toBe(true);
    expect(hasAnySelfReportedMetrics({ selfReportedMetrics: { sprint: null } })).toBe(false);
  });

  it('formats units cleanly for display', () => {
    expect(formatSelfReportedMetricValue('sprint', 5.2)).toBe('5.20s');
    expect(formatSelfReportedMetricValue('mph', 17.6)).toBe('17.6 mph');
    expect(formatSelfReportedMetricValue('broad', 84)).toBe(`7'0" (84")`);
    expect(formatSelfReportedMetricValue('vertical', 22.5)).toBe('22.5"');
    expect(formatSelfReportedMetricValue('catching', 90)).toBe('90%');
    expect(formatSelfReportedMetricValue('sprint', null)).toBe('—');
  });
});
