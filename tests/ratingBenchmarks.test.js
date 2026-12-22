import { describe, it, expect } from 'vitest';
import {
  getTierProgress,
  toBenchmarkScore,
  calculatePercentile,
  calculatePercentileRank,
  getPlayerPercentileBenchmark,
  getFilteredMetricCohort,
  buildSelectedGroupLabel,
  getAgeGradeBand,
  formatOrdinalPercentile,
} from '../src/utils/ratingBenchmarks.js';
import { extractPublicCardData } from '../src/components/RatingCardGenerator.jsx';

describe('ratingBenchmarks — getTierProgress locked thresholds', () => {
  it('classifies all 4 tier boundaries accurately (59.9, 60, 74.9, 75, 89.9, 90, 98)', () => {
    const devEdge = getTierProgress(59.9);
    expect(devEdge).toEqual({
      currentTier: 'Developing',
      nextTier: 'Good',
      minScore: 0,
      nextThreshold: 60,
      pointsToNext: 0.1,
      progressPct: 99,
    });

    const goodStart = getTierProgress(60);
    expect(goodStart).toEqual({
      currentTier: 'Good',
      nextTier: 'Excellent',
      minScore: 60,
      nextThreshold: 75,
      pointsToNext: 15,
      progressPct: 0,
    });

    const goodEdge = getTierProgress(74.9);
    expect(goodEdge).toEqual({
      currentTier: 'Good',
      nextTier: 'Excellent',
      minScore: 60,
      nextThreshold: 75,
      pointsToNext: 0.1,
      progressPct: 99,
    });

    const excellentStart = getTierProgress(75);
    expect(excellentStart).toEqual({
      currentTier: 'Excellent',
      nextTier: 'Elite',
      minScore: 75,
      nextThreshold: 90,
      pointsToNext: 15,
      progressPct: 0,
    });

    const excellentEdge = getTierProgress(89.9);
    expect(excellentEdge).toEqual({
      currentTier: 'Excellent',
      nextTier: 'Elite',
      minScore: 75,
      nextThreshold: 90,
      pointsToNext: 0.1,
      progressPct: 99,
    });

    const eliteStart = getTierProgress(90);
    expect(eliteStart).toEqual({
      currentTier: 'Elite',
      nextTier: null,
      minScore: 90,
      nextThreshold: null,
      pointsToNext: 0,
      progressPct: 100,
    });

    const eliteHigh = getTierProgress(98);
    expect(eliteHigh).toEqual({
      currentTier: 'Elite',
      nextTier: null,
      minScore: 90,
      nextThreshold: null,
      pointsToNext: 0,
      progressPct: 100,
    });
  });

  it('rounds pointsToNext to 1 decimal place and computes mid-tier progressPct accurately', () => {
    const midGood = getTierProgress(67.5);
    expect(midGood.currentTier).toBe('Good');
    expect(midGood.nextTier).toBe('Excellent');
    expect(midGood.pointsToNext).toBe(7.5);
    expect(midGood.progressPct).toBe(50);

    const fractional = getTierProgress(82.34);
    expect(fractional.currentTier).toBe('Excellent');
    expect(fractional.pointsToNext).toBe(7.7);
    expect(fractional.progressPct).toBe(49);
  });

  it('handles null, undefined, blank strings, NaN, negative, and non-numeric inputs safely without NaN', () => {
    const invalidInputs = [null, undefined, '', '   ', NaN, Infinity, -Infinity, 'abc', false, true, -12];

    for (const input of invalidInputs) {
      const res = getTierProgress(input);
      expect(res.currentTier).toBe('Developing');
      expect(res.nextTier).toBe('Good');
      expect(res.minScore).toBe(0);
      expect(res.nextThreshold).toBe(60);
      expect(res.pointsToNext).toBe(60);
      expect(res.progressPct).toBe(0);
      expect(Number.isNaN(res.pointsToNext)).toBe(false);
      expect(Number.isNaN(res.progressPct)).toBe(false);
    }
  });

  it('normalizes 1.0-10.0 dnaScore values to the 0-100 benchmark index via toBenchmarkScore', () => {
    expect(toBenchmarkScore(8.6)).toBe(86);
    expect(toBenchmarkScore('9.0')).toBe(90);
    expect(toBenchmarkScore(5.99)).toBe(59.9);
    expect(toBenchmarkScore(84.5)).toBe(84.5);
    expect(toBenchmarkScore(null)).toBeNull();
    expect(toBenchmarkScore('')).toBeNull();
    expect(toBenchmarkScore(0)).toBeNull();
    expect(toBenchmarkScore(NaN)).toBeNull();
  });
});

describe('ratingBenchmarks — calculatePercentile & Cohort Rules', () => {
  it('returns null when cohort has fewer than minCohortSize (default 5) valid numeric values', () => {
    expect(calculatePercentile(85, [60, 70, 80, 90])).toBeNull();
    expect(calculatePercentile(85, [60, 70, 80, null, undefined, '', NaN, 'bad'])).toBeNull();
    expect(calculatePercentile(85, [])).toBeNull();
    expect(calculatePercentile(85, null)).toBeNull();
  });

  it('returns null when target value is invalid', () => {
    const validCohort = [55, 65, 75, 85, 95];
    expect(calculatePercentile(null, validCohort)).toBeNull();
    expect(calculatePercentile(undefined, validCohort)).toBeNull();
    expect(calculatePercentile('', validCohort)).toBeNull();
    expect(calculatePercentile(NaN, validCohort)).toBeNull();
    expect(calculatePercentile(true, validCohort)).toBeNull();
  });

  it('ranks valid cohorts accurately and clamps percentile within 0–99 (never 100%)', () => {
    const cohort = [50, 60, 70, 80, 90];

    expect(calculatePercentile(50, cohort)).toEqual({ percentile: 0, sampleSize: 5 });
    expect(calculatePercentile(75, cohort)).toEqual({ percentile: 60, sampleSize: 5 });
    expect(calculatePercentile(90, cohort)).toEqual({ percentile: 80, sampleSize: 5 });
    // Even above every cohort member, caps at 99 rather than claiming 100%
    expect(calculatePercentile(99, cohort)).toEqual({ percentile: 99, sampleSize: 5 });

    // Ignores dirty entries in cohort array while preserving valid sampleSize
    const noisyCohort = [50, null, 60, '', 70, NaN, 80, undefined, 90, 95];
    expect(calculatePercentile(85, noisyCohort)).toEqual({ percentile: 67, sampleSize: 6 });
  });

  it('segments Middle School (6th-8th) vs High School cohorts and falls back from position to age/grade band when < 5', () => {
    const roster = [
      // 6 HS WR_DB athletes (position cohort >= 5)
      { id: 'hs-wr-1', primaryPos: 'WR', grade: 10, dnaScore: 6.0 },
      { id: 'hs-wr-2', primaryPos: 'DB', grade: 11, dnaScore: 6.8 },
      { id: 'hs-wr-3', primaryPos: 'WR', grade: 10, dnaScore: 7.4 },
      { id: 'hs-wr-4', primaryPos: 'WR', grade: 12, dnaScore: 8.1 },
      { id: 'hs-wr-5', primaryPos: 'DB', grade: 11, dnaScore: 8.6 },
      { id: 'hs-wr-6', primaryPos: 'WR', grade: 10, dnaScore: 9.2 },
      // Only 2 HS QB athletes (position cohort < 5 -> must fall back to HS overall)
      { id: 'hs-qb-1', primaryPos: 'QB', grade: 10, dnaScore: 7.9 },
      { id: 'hs-qb-2', primaryPos: 'QB', grade: 11, dnaScore: 8.8 },
      // 5 MS athletes across positions (MS band >= 5, MS QB < 5 -> falls back to MS band)
      { id: 'ms-1', primaryPos: 'QB', grade: 7, dnaScore: 6.2 },
      { id: 'ms-2', primaryPos: 'WR', grade: 8, dnaScore: 7.0 },
      { id: 'ms-3', primaryPos: 'WR', grade: 6, dnaScore: 7.5 },
      { id: 'ms-4', primaryPos: 'ATH', grade: 7, dnaScore: 8.0 },
      { id: 'ms-5', primaryPos: 'DB', grade: 8, dnaScore: 8.5 },
      // Hidden athlete should be ignored
      { id: 'ms-hidden', primaryPos: 'QB', grade: 7, dnaScore: 9.9, isHidden: true },
    ];

    // HS WR uses HS WR_DB position bucket (n = 6)
    const hsWrPct = getPlayerPercentileBenchmark(roster[4], roster);
    expect(hsWrPct).toEqual({
      percentile: 67,
      percentileBetterThan: 67,
      topPercent: 33,
      sampleSize: 6,
      scope: 'position',
      ageBand: 'HS',
      positionGroup: 'WR_DB',
      cohortLabel: 'High School WR / DB',
    });

    // HS QB only has 2 QBs -> falls back to overall HS band (n = 8; 3 of 8 strictly below 7.9 -> 38th)
    const hsQbPct = getPlayerPercentileBenchmark(roster[6], roster);
    expect(hsQbPct).toEqual({
      percentile: 38,
      percentileBetterThan: 38,
      topPercent: 62,
      sampleSize: 8,
      scope: 'ageBand',
      ageBand: 'HS',
      positionGroup: null,
      cohortLabel: 'High School (9th–12th)',
    });

    // MS QB is segmented strictly inside Middle School (6th-8th) band (n = 5, hidden excluded)
    expect(getAgeGradeBand(roster[8]).isMS).toBe(true);
    const msQbPct = getPlayerPercentileBenchmark(roster[11], roster);
    expect(msQbPct).toEqual({
      percentile: 60,
      percentileBetterThan: 60,
      topPercent: 40,
      sampleSize: 5,
      scope: 'ageBand',
      ageBand: 'MS',
      positionGroup: null,
      cohortLabel: 'Middle School (6th–8th)',
    });

    // Too few MS peers -> returns null
    expect(getPlayerPercentileBenchmark(roster[8], roster.slice(0, 10))).toBeNull();
  });

  it('keeps Max Speed (10m fly / mph) strictly display-only and separate from tier progress and percentile ranking', () => {
    const baseRoster = [
      { id: 'p1', primaryPos: 'WR', grade: 10, dnaScore: 6.5, metrics: { mph: '14.0 mph' } },
      { id: 'p2', primaryPos: 'WR', grade: 10, dnaScore: 7.2, metrics: { mph: '15.2 mph' } },
      { id: 'p3', primaryPos: 'WR', grade: 10, dnaScore: 7.8, metrics: { mph: '16.0 mph' } },
      { id: 'p4', primaryPos: 'WR', grade: 10, dnaScore: 8.4, metrics: { mph: '17.1 mph' } },
      { id: 'p5', primaryPos: 'WR', grade: 10, dnaScore: 9.1, metrics: { mph: '18.5 mph' } },
    ];

    const slowSpeedAthlete = {
      id: 'target',
      primaryPos: 'WR',
      grade: 10,
      dnaScore: 8.0,
      mph: '12.1 mph',
      maxSpeed: 12.1,
      fly10m: 1.85,
      metrics: { mph: '12.1 mph', fly10m: 1.85 },
    };

    const eliteSpeedAthlete = {
      id: 'target',
      primaryPos: 'WR',
      grade: 10,
      dnaScore: 8.0,
      mph: '22.4 mph',
      maxSpeed: 22.4,
      fly10m: 1.0,
      metrics: { mph: '22.4 mph', fly10m: 1.0 },
    };

    expect(getTierProgress(toBenchmarkScore(slowSpeedAthlete.dnaScore))).toEqual(
      getTierProgress(toBenchmarkScore(eliteSpeedAthlete.dnaScore))
    );

    expect(getPlayerPercentileBenchmark(slowSpeedAthlete, baseRoster)).toEqual(
      getPlayerPercentileBenchmark(eliteSpeedAthlete, baseRoster)
    );
  });

  it('formats ordinal percentiles cleanly', () => {
    expect(formatOrdinalPercentile(0)).toBe('0th');
    expect(formatOrdinalPercentile(1)).toBe('1st');
    expect(formatOrdinalPercentile(11)).toBe('11th');
    expect(formatOrdinalPercentile(12)).toBe('12th');
    expect(formatOrdinalPercentile(13)).toBe('13th');
    expect(formatOrdinalPercentile(22)).toBe('22nd');
    expect(formatOrdinalPercentile(83)).toBe('83rd');
    expect(formatOrdinalPercentile(99)).toBe('99th');
  });
});

describe('ratingBenchmarks — calculatePercentileRank & MileSplit Ladder', () => {
  it('returns null when cohort has fewer than minCohortSize (default 5) or value is invalid', () => {
    expect(calculatePercentileRank(8.5, [6.0, 7.0, 8.0, 9.0])).toBeNull();
    expect(calculatePercentileRank(5.1, [4.9, 5.0, null, '', NaN], { higherIsBetter: false })).toBeNull();
    expect(calculatePercentileRank(null, [6.0, 7.0, 8.0, 8.5, 9.0])).toBeNull();
    expect(calculatePercentileRank('', [6.0, 7.0, 8.0, 8.5, 9.0])).toBeNull();
  });

  it('computes higherIsBetter: true (dnaScore) rank, topPercent, and best-to-worst neighboring ladder', () => {
    const scoreCohort = [5.5, 6.0, 6.4, 6.8, 7.2, 7.6, 8.0, 8.4, 8.8, 9.2];
    const res = calculatePercentileRank(8.6, scoreCohort, { higherIsBetter: true });

    // 8 of 10 strictly below 8.6 -> 80th percentile, Top 20%
    expect(res.percentileBetterThan).toBe(80);
    expect(res.topPercent).toBe(20);
    expect(res.ladder.length).toBeGreaterThanOrEqual(3);
    expect(res.ladder.length).toBeLessThanOrEqual(4);

    // Ordered best -> worst with Your Position highlighted cleanly
    const currentRow = res.ladder.find((r) => r.isCurrent);
    expect(currentRow).toEqual({
      label: 'Your Position',
      percentile: 80,
      value: 8.6,
      isCurrent: true,
    });

    // Higher percentile stops have higher values for higherIsBetter: true
    const peerRows = res.ladder.filter((r) => !r.isCurrent);
    for (let i = 1; i < peerRows.length; i += 1) {
      expect(peerRows[i - 1].percentile).toBeGreaterThan(peerRows[i].percentile);
      expect(peerRows[i - 1].value).toBeGreaterThanOrEqual(peerRows[i].value);
    }

    // Strict privacy: ladder rows contain ONLY aggregate keys (zero names or PII)
    for (const row of res.ladder) {
      expect(Object.keys(row).sort()).toEqual(['isCurrent', 'label', 'percentile', 'value']);
    }
  });

  it('computes higherIsBetter: false (40-yd sprint) so faster (lower) times rank higher and appear at top of ladder', () => {
    const sprintCohort = [4.95, 5.10, 5.20, 5.30, 5.45, 5.60, 5.75, 5.90, 6.05, 6.25];
    const res = calculatePercentileRank(5.15, sprintCohort, { higherIsBetter: false });

    // 8 of 10 are slower (> 5.15s) -> better than 80%, Top 20%
    expect(res.percentileBetterThan).toBe(80);
    expect(res.topPercent).toBe(20);

    const currentRow = res.ladder.find((r) => r.isCurrent);
    expect(currentRow).toEqual({
      label: 'Your Position',
      percentile: 80,
      value: 5.15,
      isCurrent: true,
    });

    // For timed drills, higher percentile rows must have faster (lower or equal) times
    const peerRows = res.ladder.filter((r) => !r.isCurrent);
    for (let i = 1; i < peerRows.length; i += 1) {
      expect(peerRows[i - 1].percentile).toBeGreaterThan(peerRows[i].percentile);
      expect(peerRows[i - 1].value).toBeLessThanOrEqual(peerRows[i].value);
    }

    // Fastest possible mark clamps at 99% and Top 1% (never Top 0%)
    const eliteSprint = calculatePercentileRank(4.60, sprintCohort, { higherIsBetter: false });
    expect(eliteSprint.percentileBetterThan).toBe(99);
    expect(eliteSprint.topPercent).toBe(1);
  });

  it('filters numeric cohorts cleanly by grade (including MS 6th-8th) and position without leaking PII', () => {
    const roster = [
      { id: '1', name: 'Secret Name 1', primaryPos: 'QB', grade: 11, metrics: { sprint: '5.10s' } },
      { id: '2', name: 'Secret Name 2', primaryPos: 'WR', grade: 11, metrics: { sprint: '5.25s' } },
      { id: '3', name: 'Secret Name 3', primaryPos: 'QB', grade: 7, metrics: { sprint: '5.80s' } },
      { id: '4', name: 'Secret Name 4', primaryPos: 'WR', grade: 8, metrics: { sprint: '5.70s' } },
      { id: '5', name: 'Hidden', primaryPos: 'QB', grade: 11, isHidden: true, metrics: { sprint: '4.50s' } },
    ];

    expect(getFilteredMetricCohort(roster, { metricKey: 'sprint', gradeFilter: '11', positionFilter: 'all' })).toEqual([
      5.1,
      5.25,
    ]);
    expect(getFilteredMetricCohort(roster, { metricKey: 'sprint', gradeFilter: 'ms', positionFilter: 'all' })).toEqual([
      5.8,
      5.7,
    ]);
    expect(getFilteredMetricCohort(roster, { metricKey: 'sprint', gradeFilter: 'all', positionFilter: 'QB' })).toEqual([
      5.1,
      5.8,
    ]);
    expect(buildSelectedGroupLabel('11', 'all')).toBe('Juniors');
    expect(buildSelectedGroupLabel('ms', 'QB')).toBe('Middle School QBs');
    expect(buildSelectedGroupLabel('all', 'all')).toBe('all athletes');
  });
});

describe('RatingCardGenerator — Public-Safe Data Extraction', () => {
  it('excludes PII fields and separates display-only Max Speed cleanly', () => {
    const mergedAthleteWithPii = {
      id: 'player-1',
      name: 'Taylor Test',
      gradYear: 2028,
      primaryPos: 'QB',
      highSchool: 'Roxbury HS',
      state: 'NJ',
      dnaScore: 8.6,
      isVerified: true,
      verifiedEvent: 'Oct 2026 Combine',
      spotlightHonor: {
        label: 'Player of the Week',
        reason: 'Top shuttle split at NJ Fall Clinic',
        awardedAt: '2026-11-15',
      },
      metrics: { mph: '18.2 mph' },
      // Sensitive PII fields that MUST never surface in cardData
      athleteEmail: 'minor@example.com',
      guardianEmail: 'parent@example.com',
      athletePhone: '555-0199',
      guardianPhone: '555-0100',
      accessCode: 'SECRET99',
      dob: '2010-05-01',
      playerPii: { guardianEmail: 'parent@example.com', accessCode: 'SECRET99' },
    };

    const cardData = extractPublicCardData(mergedAthleteWithPii, {
      percentileResult: { percentile: 82, sampleSize: 14, cohortLabel: 'High School QB' },
      allowDisplaySpeed: true,
    });

    const serialized = JSON.stringify(cardData);
    expect(serialized).not.toContain('minor@example.com');
    expect(serialized).not.toContain('parent@example.com');
    expect(serialized).not.toContain('555-0199');
    expect(serialized).not.toContain('555-0100');
    expect(serialized).not.toContain('SECRET99');
    expect(serialized).not.toContain('2010-05-01');

    expect(cardData.name).toBe('Taylor Test');
    expect(cardData.verificationLabel).toBe('RushLine Verified');
    expect(cardData.tierProgress.currentTier).toBe('Excellent');
    expect(cardData.displayMaxSpeed).toBe('18.2 mph');

    // When gated (allowDisplaySpeed: false), Max Speed is omitted
    const gatedCard = extractPublicCardData(mergedAthleteWithPii, { allowDisplaySpeed: false });
    expect(gatedCard.displayMaxSpeed).toBeNull();
  });

  it('sanitizes public profile photo URLs and computes clean initials fallback', () => {
    const withHttpsPhoto = extractPublicCardData({
      name: 'Taylor Test',
      avatar: 'https://cdn.example.com/taylor.jpg',
    });
    expect(withHttpsPhoto.photoUrl).toBe('https://cdn.example.com/taylor.jpg');
    expect(withHttpsPhoto.initials).toBe('TT');

    const withUnsafePhoto = extractPublicCardData({
      name: 'Maya',
      avatar: 'javascript:alert(1)',
    });
    expect(withUnsafePhoto.photoUrl).toBe('');
    expect(withUnsafePhoto.initials).toBe('MA');

    const withDataImage = extractPublicCardData({
      name: 'Alex Jordan Lee',
      photo: 'data:image/png;base64,iVBORw0KGgo=',
    });
    expect(withDataImage.photoUrl).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(withDataImage.initials).toBe('AL');
  });

  it('resolves hand-timed self-reported score, tier, and ATHLETE SUBMITTED badge for unverified athletes without leaking cohort text', () => {
    const unverifiedSelfCard = extractPublicCardData(
      {
        name: 'Casey Prospect',
        gradYear: 2029,
        grade: 10,
        primaryPos: 'WR',
        state: 'NJ',
        isVerified: false,
        metrics: {},
        selfReportedMetrics: {
          sprint: 5.44,
          shuttle: 4.84,
          lDrill: 7.74,
          catching: 91,
          flag: 76,
          mph: 18.4,
        },
      },
      {
        percentileResult: { percentile: 70, sampleSize: 20, cohortLabel: 'High School WR / DB' },
        allowDisplaySpeed: true,
      }
    );

    expect(unverifiedSelfCard.ratingSource).toBe('self_reported');
    expect(unverifiedSelfCard.verified).toBe(false);
    expect(unverifiedSelfCard.verificationLabel).toBe('Athlete Submitted');
    expect(unverifiedSelfCard.timingNote).toBe('Hand-Timed Adjusted');
    expect(unverifiedSelfCard.rawScoreDisplay).toBe('7.1');
    expect(unverifiedSelfCard.benchmarkScore).toBe(71);
    expect(unverifiedSelfCard.tierProgress.currentTier).toBe('Good');
    expect(unverifiedSelfCard.displayMaxSpeed).toBe('18.4 mph');
    expect(unverifiedSelfCard.clinicCohort).toBe('');
    expect(unverifiedSelfCard.percentileResult).toBeNull();
  });
});
