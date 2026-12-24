import { describe, it, expect } from 'vitest';
import {
  SELF_REPORTED_METRIC_KEYS,
  buildSelfReportedFormState,
  validateSelfReportedMetricsForm,
  hasAnySelfReportedMetrics,
  formatSelfReportedMetricValue,
  calculateSelfReportedDNAScore,
  hasVerifiedCombineMetrics,
  hasOfficialVerifiedRating,
} from '../src/utils/selfReportedMetrics.js';
import {
  resolveAthleteRatingForDisplay,
  getResolvedRushLineScore,
  formatResolvedRushLineScore,
} from '../src/utils/ratingBenchmarks.js';
import {
  ADMIN_EDITABLE_SELF_REPORTED_FIELDS,
  buildAdminSelfReportedFormState,
  createEmptyAdminSelfReportedForm,
  validateAdminSelfReportedForm,
  buildAdminSelfReportedUpdatePayload,
} from '../src/components/admin/AdminSelfReportedMetricsModal.jsx';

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

  it('AdminSelfReportedMetricsModal helpers exclude verified-only skills, validate bounds, support Clear All, and strip protected fields', () => {
    const editableKeys = ADMIN_EDITABLE_SELF_REPORTED_FIELDS.map((f) => f.key);
    expect(editableKeys).toEqual(['sprint', 'shuttle', 'lDrill', 'mph', 'tenYd', 'twentyYd', 'broad', 'vertical']);
    expect(editableKeys).not.toContain('catching');
    expect(editableKeys).not.toContain('throwing');
    expect(editableKeys).not.toContain('flag');

    // Hydrates editable fields cleanly from existing athlete doc while ignoring skill % fields
    const form = buildAdminSelfReportedFormState({
      selfReportedMetrics: { sprint: 5.32, mph: 17.8, broad: 86, catching: 92, flag: 84 },
    });
    expect(form.sprint).toBe('5.32');
    expect(form.mph).toBe('17.8');
    expect(form.broad).toBe('86');
    expect(form.shuttle).toBe('');
    expect('catching' in form).toBe(false);
    expect('flag' in form).toBe(false);

    // Validates bounds & normalizes blank/verified-only skill keys to null without mutating protected fields
    const editRes = validateAdminSelfReportedForm({
      ...form,
      sprint: '5.25',
      mph: '',
      isVerified: false,
      dnaScore: 9.9,
      verifiedMetrics: { sprint: '4.99s' },
    });
    expect(editRes.valid).toBe(true);
    expect(editRes.payload.sprint).toBe(5.25);
    expect(editRes.payload.mph).toBeNull();
    expect(editRes.payload.broad).toBe(86);
    expect(editRes.payload.catching).toBeNull();
    expect(editRes.payload.throwing).toBeNull();
    expect(editRes.payload.flag).toBeNull();
    expect('isVerified' in editRes.payload).toBe(false);
    expect('dnaScore' in editRes.payload).toBe(false);
    expect('verifiedMetrics' in editRes.payload).toBe(false);

    // Rejects invalid out-of-range values
    const badRes = validateAdminSelfReportedForm({ sprint: '1.5', shuttle: 'fast' });
    expect(badRes.valid).toBe(false);
    expect(badRes.errors.sprint).toBeTruthy();
    expect(badRes.errors.shuttle).toBeTruthy();

    // Clear All resets every self-reported metric key cleanly to null
    const clearedRes = validateAdminSelfReportedForm(createEmptyAdminSelfReportedForm());
    expect(clearedRes.valid).toBe(true);
    for (const key of SELF_REPORTED_METRIC_KEYS) {
      expect(clearedRes.payload[key]).toBeNull();
    }
  });

  it('buildAdminSelfReportedUpdatePayload writes strictly selfReportedMetrics + updatedAt + legacy PII deleteField cleanup', () => {
    const rawLegacyPlayer = {
      id: 'player-legacy',
      name: 'Legacy Athlete',
      dnaScore: 7.4,
      isVerified: true,
      metrics: { sprint: '4.95s' },
      combineHistory: [{ date: '2026-04-01' }],
      accessCode: 'OLD-123',
      guardianEmail: 'parent@example.com',
    };
    const { payload } = validateAdminSelfReportedForm({ sprint: '5.10', mph: '17.2' });
    const updatePayload = buildAdminSelfReportedUpdatePayload(rawLegacyPlayer, payload);

    expect(updatePayload.selfReportedMetrics).toEqual(payload);
    expect(typeof updatePayload.updatedAt).toBe('number');
    // Strips legacy forbidden public PII keys
    expect('accessCode' in updatePayload).toBe(true);
    expect('guardianEmail' in updatePayload).toBe(true);
    expect(updatePayload.accessCode).not.toBe('OLD-123');
    expect(updatePayload.guardianEmail).not.toBe('parent@example.com');
    // Never touches protected verified / profile fields
    expect('dnaScore' in updatePayload).toBe(false);
    expect('isVerified' in updatePayload).toBe(false);
    expect('metrics' in updatePayload).toBe(false);
    expect('combineHistory' in updatePayload).toBe(false);
    expect('name' in updatePayload).toBe(false);
  });

  it('calculates & displays unverified RushLine Score when doc has isVerified: true, dnaScore: 0, empty verified metrics, and valid selfReportedMetrics', () => {
    const legacyAccidentalVerifiedDoc = {
      id: 'ava-lewis-regression',
      name: 'Ava Lewis',
      primaryPos: 'WR',
      gradYear: 2028,
      grade: 10,
      isVerified: true,
      dnaScore: 0,
      combineLocation: 'RushLine Verified Clinic',
      combineDate: '2026-04-12',
      speedVerifications: { sprint: 'laser', shuttle: 'stopwatch', lDrill: 'stopwatch', mph: 'laser' },
      metrics: {
        sprint: '',
        shuttle: '',
        lDrill: '',
        mph: '',
        broad: '',
        vertical: '',
        catching: '',
        throwing: '',
        flag: '',
      },
      combineHistory: [
        {
          location: 'RushLine Verified Clinic',
          date: '2026-04-12',
          dnaScore: 0,
          metrics: { sprint: '', shuttle: '', lDrill: '', mph: '', broad: '', vertical: '', catching: '', throwing: '', flag: '' },
        },
      ],
      selfReportedMetrics: {
        sprint: 5.35,
        shuttle: 4.82,
        lDrill: 7.65,
        mph: 17.4,
        tenYd: null,
        twentyYd: null,
        broad: 84,
        vertical: 22,
        catching: null,
        throwing: null,
        flag: null,
      },
    };

    expect(hasVerifiedCombineMetrics(legacyAccidentalVerifiedDoc)).toBe(false);
    expect(hasOfficialVerifiedRating(legacyAccidentalVerifiedDoc)).toBe(false);

    const selfCalc = calculateSelfReportedDNAScore(legacyAccidentalVerifiedDoc);
    expect(selfCalc.skippedBecauseVerified).toBe(false);
    expect(selfCalc.isUnverifiedPreview).toBe(true);
    expect(selfCalc.score).toBeGreaterThan(0);

    const resolved = resolveAthleteRatingForDisplay(legacyAccidentalVerifiedDoc);
    expect(resolved.source).toBe('self_reported');
    expect(resolved.score).toBeGreaterThan(0);
    expect(resolved.score).toBe(Number(selfCalc.score.toFixed(1)));
    expect(resolved.isSelfReported).toBe(true);
    expect(resolved.isVerified).toBe(false);
    expect(resolved.timingNote).toBe('Hand-Timed Adjusted');
    expect(getResolvedRushLineScore(legacyAccidentalVerifiedDoc)).toBe(resolved.score);
    expect(formatResolvedRushLineScore(legacyAccidentalVerifiedDoc)).toBe(resolved.score.toFixed(1));

    // Confirm a true verified athlete with real verified metrics/score is still never overridden
    const trueVerifiedDoc = {
      ...legacyAccidentalVerifiedDoc,
      dnaScore: 8.4,
      metrics: { ...legacyAccidentalVerifiedDoc.metrics, sprint: '4.92s', shuttle: '4.45s' },
    };
    expect(hasVerifiedCombineMetrics(trueVerifiedDoc)).toBe(true);
    expect(hasOfficialVerifiedRating(trueVerifiedDoc)).toBe(true);
    expect(calculateSelfReportedDNAScore(trueVerifiedDoc).skippedBecauseVerified).toBe(true);
    expect(resolveAthleteRatingForDisplay(trueVerifiedDoc)).toMatchObject({
      source: 'verified',
      score: 8.4,
      isVerified: true,
      isSelfReported: false,
    });
  });
});
