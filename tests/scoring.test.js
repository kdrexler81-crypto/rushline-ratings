import { describe, it, expect } from 'vitest';
import {
  POSITION_WEIGHTS,
  GRADE_OFFSETS,
  HAND_TIME_PENALTY,
  calculateDNAScore,
  calculateMaxSpeedMph,
  extractMetricsFromPlayer,
  getTierLabel,
  isMiddleSchool,
} from '../src/utils/dnaScore.js';
import { getBestEverMetrics } from '../src/utils/bestMetrics.js';
import { calculateSelfReportedDNAScore } from '../src/utils/selfReportedMetrics.js';
import {
  resolveAthleteRatingForDisplay,
  getResolvedRushLineScore,
  formatResolvedRushLineScore,
} from '../src/utils/ratingBenchmarks.js';

describe('DNA Score v2.1 — Weighting & Scale Invariants', () => {
  it('weights timed measurables at 70-75% and clinic drills at 25-30% for standard positions (ATH, WR_DB, RUSHER)', () => {
    for (const bucket of ['ATH', 'WR_DB', 'RUSHER']) {
      const w = POSITION_WEIGHTS[bucket];
      const measurableWeight = Number((w.shuttle + w.threeCone + w.forty).toFixed(4));
      const drillWeight = Number((w.flagPull + w.catching + w.throwing).toFixed(4));

      expect(measurableWeight).toBeGreaterThanOrEqual(0.7);
      expect(measurableWeight).toBeLessThanOrEqual(0.75);
      expect(drillWeight).toBeGreaterThanOrEqual(0.25);
      expect(drillWeight).toBeLessThanOrEqual(0.3);
      expect(Number((measurableWeight + drillWeight).toFixed(4))).toBe(1.0);
    }
  });

  it('sums all position weights to 1.0 across every bucket including QB', () => {
    for (const weights of Object.values(POSITION_WEIGHTS)) {
      const total = Object.values(weights).reduce((sum, val) => sum + val, 0);
      expect(Number(total.toFixed(4))).toBe(1.0);
    }
  });

  it('returns scores clamped between 1.0 and 10.0 for valid high school inputs', () => {
    // Anchor values corresponding to exact 5.0 average HS varsity benchmarks
    const avgHS = calculateDNAScore(
      { shuttle: 5.25, threeCone: 8.32, forty: 5.95, flagPull: 56, catching: 79 },
      'ATH',
      'laser',
      10
    );
    expect(avgHS.score).toBe(5.0);
    expect(avgHS.dnaScore).toBe(5.0);
    expect(avgHS.weightCoverage).toBe(1.0);
    expect(avgHS.isMS).toBe(false);
    expect(avgHS.division).toBe('HS');

    // Elite inputs above top anchors clamp cleanly at 10.0
    const eliteHS = calculateDNAScore(
      { shuttle: 4.1, threeCone: 6.9, forty: 4.6, flagPull: 100, catching: 100 },
      'WR',
      'laser',
      11
    );
    expect(eliteHS.score).toBe(10.0);

    // Novice inputs below bottom anchors clamp cleanly at 1.0
    const noviceHS = calculateDNAScore(
      { shuttle: 7.0, threeCone: 10.5, forty: 7.8, flagPull: 10, catching: 20 },
      'ATH',
      'laser',
      10
    );
    expect(noviceHS.score).toBe(1.0);
  });

  it('computes exact 70/30 (ATH/WR_DB) and 75/25 (RUSHER) weighted averages from measurable vs drill anchors', () => {
    // Timed measurables at exact 8.0 anchor; clinic drills at exact 4.0 anchor
    const mixedMetrics = {
      shuttle: 4.84,    // 8.0
      threeCone: 7.74,  // 8.0
      forty: 5.44,      // 8.0
      flagPull: 50,     // 4.0
      catching: 75,     // 4.0
    };

    const athResult = calculateDNAScore(mixedMetrics, 'ATH', 'laser', 10);
    // 0.70 * 8.0 + 0.30 * 4.0 = 5.6 + 1.2 = 6.8
    expect(athResult.score).toBe(6.8);

    const wrResult = calculateDNAScore(mixedMetrics, 'WR', 'laser', 10);
    expect(wrResult.score).toBe(6.8);

    const rusherResult = calculateDNAScore(mixedMetrics, 'RUSHER', 'laser', 10);
    // 0.75 * 8.0 + 0.25 * 4.0 = 6.0 + 1.0 = 7.0
    expect(rusherResult.score).toBe(7.0);
  });

  it('applies uniform +0.20s hand-timed penalty across 40-yd, 5-10-5 shuttle, and L-drill so hand times score lower than identical laser times', () => {
    expect(HAND_TIME_PENALTY).toEqual({ forty: 0.2, shuttle: 0.2, threeCone: 0.2 });

    // Raw hand times 0.20s faster than exact 8.0 laser anchors must resolve to exact 8.0 station subScores
    const offsetAligned = calculateDNAScore(
      { forty: 5.24, shuttle: 4.64, threeCone: 7.54, flagPull: 76, catching: 91 },
      'ATH',
      'hand',
      10
    );
    expect(offsetAligned.subScores.forty).toBe(8.0);
    expect(offsetAligned.subScores.shuttle).toBe(8.0);
    expect(offsetAligned.subScores.threeCone).toBe(8.0);
    expect(offsetAligned.score).toBe(8.0);

    const metrics = { shuttle: 4.84, threeCone: 7.74, forty: 5.44, flagPull: 76, catching: 91 };
    const laserRes = calculateDNAScore(metrics, 'ATH', 'laser', 10);
    const handRes = calculateDNAScore(metrics, 'ATH', 'hand', 10);

    expect(handRes.score).toBeLessThan(laserRes.score);
    expect(handRes.score).toBeGreaterThanOrEqual(1.0);
  });
});

describe('DNA Score v2.1 — Display-Only Max Speed Invariant', () => {
  it('does NOT alter the final DNA Score when Max Speed (10m fly / mph) changes', () => {
    const baseMetrics = {
      shuttle: 4.97,
      threeCone: 7.92,
      forty: 5.62,
      flagPull: 69,
      catching: 87,
    };

    const withoutSpeed = calculateDNAScore(baseMetrics, 'WR', 'laser', 10);
    const slowSpeed = calculateDNAScore(
      { ...baseMetrics, mph: 12.1, maxSpeed: 12.1, fly10m: 1.85 },
      'WR',
      'laser',
      10
    );
    const eliteSpeed = calculateDNAScore(
      { ...baseMetrics, mph: 21.8, maxSpeed: 21.8, fly10m: 1.02 },
      'WR',
      'laser',
      10
    );

    expect(slowSpeed.score).toBe(withoutSpeed.score);
    expect(eliteSpeed.score).toBe(withoutSpeed.score);
    expect(eliteSpeed.subScores).toEqual(withoutSpeed.subScores);

    // Also verify object/player call style used by AdminPanel & ProfilePage
    const playerSlow = calculateDNAScore({
      player: {
        primaryPos: 'WR',
        gradYear: 2028,
        metrics: { sprint: '5.62s', shuttle: '4.97s', lDrill: '7.92s', flag: '69%', catching: '87%', mph: '13.5 mph' },
      },
      grade: 10,
    });
    const playerFast = calculateDNAScore({
      player: {
        primaryPos: 'WR',
        gradYear: 2028,
        metrics: { sprint: '5.62s', shuttle: '4.97s', lDrill: '7.92s', flag: '69%', catching: '87%', mph: '21.5 mph' },
      },
      grade: 10,
    });

    expect(playerFast.score).toBe(playerSlow.score);
  });

  it('converts 10m fly seconds to mph cleanly via calculateMaxSpeedMph and rejects invalid inputs', () => {
    expect(calculateMaxSpeedMph(1.25)).toBe(17.9);
    expect(calculateMaxSpeedMph('')).toBeNull();
    expect(calculateMaxSpeedMph(null)).toBeNull();
    expect(calculateMaxSpeedMph(0)).toBeNull();
    expect(calculateMaxSpeedMph(-1.2)).toBeNull();
    expect(calculateMaxSpeedMph('abc')).toBeNull();
  });
});

describe('DNA Score v2.1 — Middle School Scaling (Grades 6–8)', () => {
  it('defines developmental offsets for 6th, 7th, and 8th grades', () => {
    expect(GRADE_OFFSETS[6]).toBeDefined();
    expect(GRADE_OFFSETS[7]).toBeDefined();
    expect(GRADE_OFFSETS[8]).toBeDefined();
    expect(GRADE_OFFSETS[6].forty).toBeLessThan(GRADE_OFFSETS[7].forty);
    expect(GRADE_OFFSETS[7].forty).toBeLessThan(GRADE_OFFSETS[8].forty);
  });

  it('applies scaled middle school benchmarks so 6th-8th grade athletes score higher than HS for identical raw marks', () => {
    const rawMetrics = {
      shuttle: 5.25,
      threeCone: 8.32,
      forty: 5.95,
      flagPull: 56,
      catching: 79,
    };

    const grade6 = calculateDNAScore(rawMetrics, 'ATH', 'laser', 6);
    const grade7 = calculateDNAScore(rawMetrics, 'ATH', 'laser', 7);
    const grade8 = calculateDNAScore(rawMetrics, 'ATH', 'laser', 8);
    const grade10 = calculateDNAScore(rawMetrics, 'ATH', 'laser', 10);

    expect(grade6.isMS).toBe(true);
    expect(grade7.isMS).toBe(true);
    expect(grade8.isMS).toBe(true);
    expect(grade10.isMS).toBe(false);

    expect(grade6.division).toBe('MS');
    expect(grade7.division).toBe('MS');
    expect(grade8.division).toBe('MS');
    expect(grade10.division).toBe('HS');

    // Younger grades receive larger developmental offsets -> strictly higher scaled scores
    expect(grade6.score).toBeGreaterThan(grade7.score);
    expect(grade7.score).toBeGreaterThan(grade8.score);
    expect(grade8.score).toBeGreaterThan(grade10.score);

    // Tier labels also differentiate MS vs HS
    expect(getTierLabel(8.0, 7)).toContain('MS');
    expect(getTierLabel(8.0, 10)).not.toContain('(MS)');
    expect(isMiddleSchool({ grade: 7 })).toBe(true);
    expect(isMiddleSchool({ grade: 9 })).toBe(false);
  });
});

describe('DNA Score v2.1 — Scoring Parity Across Positions & Grade Tiers', () => {
  it('produces identical fair scores for equivalent percentile anchor marks across ATH, WR_DB, QB, and RUSHER', () => {
    const anchorLevels = [
      { expected: 9.0, metrics: { shuttle: 4.65, threeCone: 7.45, forty: 5.20, flagPull: 85, catching: 95, throwing: 86 } },
      { expected: 8.0, metrics: { shuttle: 4.84, threeCone: 7.74, forty: 5.44, flagPull: 76, catching: 91, throwing: 79 } },
      { expected: 6.0, metrics: { shuttle: 5.09, threeCone: 8.09, forty: 5.79, flagPull: 63, catching: 83, throwing: 69 } },
      { expected: 5.0, metrics: { shuttle: 5.25, threeCone: 8.32, forty: 5.95, flagPull: 56, catching: 79, throwing: 64 } },
    ];

    for (const { expected, metrics } of anchorLevels) {
      for (const pos of ['ATH', 'WR', 'DB', 'QB', 'RUSHER']) {
        const res = calculateDNAScore(metrics, pos, 'laser', 10);
        expect(res.score, `Expected parity score ${expected} for ${pos}`).toBe(expected);
      }
    }
  });

  it('interpolates smoothly across timed measurable increments with no sudden cliff drops', () => {
    const base = { threeCone: 7.92, forty: 5.62, flagPull: 69, catching: 87 };
    let prevScore = null;

    // Sweep 5-10-5 shuttle from elite (4.50s) to novice (6.10s) in 0.05s steps
    for (let s = 4.5; s <= 6.101; s += 0.05) {
      const res = calculateDNAScore({ ...base, shuttle: Number(s.toFixed(2)) }, 'ATH', 'laser', 10);
      expect(Number.isFinite(res.score)).toBe(true);
      if (prevScore !== null) {
        // Monotonically non-increasing as time gets slower, with bounded step delta (no cliff drop)
        expect(res.score).toBeLessThanOrEqual(prevScore);
        expect(Number((prevScore - res.score).toFixed(2))).toBeLessThanOrEqual(0.3);
      }
      prevScore = res.score;
    }
  });

  it('maintains smooth parity progression across grade tiers (6th -> 7th -> 8th -> HS) without sudden cliffs', () => {
    const raw = { shuttle: 5.25, threeCone: 8.32, forty: 5.95, flagPull: 56, catching: 79 };
    const scores = [6, 7, 8, 9, 10, 11, 12].map((grade) => calculateDNAScore(raw, 'WR', 'laser', grade).score);

    // Adjacent grade-tier differences remain gradual (<= 1.2 points per grade step) and HS grades 9–12 match
    for (let i = 1; i < scores.length; i++) {
      const diff = Number(Math.abs(scores[i - 1] - scores[i]).toFixed(2));
      expect(diff).toBeLessThanOrEqual(1.2);
    }
    expect(scores[3]).toBe(scores[4]);
    expect(scores[4]).toBe(scores[5]);
    expect(scores[5]).toBe(scores[6]);
  });
});

describe('DNA Score v2.1 — Edge Cases, Missing Stations & Safeguards', () => {
  it('handles null, undefined, blank strings, NaN, and non-positive timed inputs without throwing or returning NaN/Infinity', () => {
    const cases = [
      calculateDNAScore(),
      calculateDNAScore({}),
      calculateDNAScore(null, 'ATH', 'laser', 10),
      calculateDNAScore({ shuttle: '', threeCone: null, forty: undefined, flagPull: '', catching: '' }, 'WR', 'laser', 10),
      calculateDNAScore({ shuttle: 0, threeCone: -7.5, forty: -5.2, flagPull: 'abc', catching: NaN }, 'ATH', 'laser', 10),
      calculateDNAScore({ player: { primaryPos: 'UNKNOWN_POS', metrics: {} } }),
    ];

    for (const res of cases) {
      expect(Number.isNaN(res.score)).toBe(false);
      expect(Number.isFinite(res.score)).toBe(true);
      expect(res.score).toBe(0);
      expect(res.dnaScore).toBeNull();
      expect(res.weightCoverage).toBe(0);
      expect(res.tier).toBe('Unrated');
    }
  });

  it('re-normalizes cleanly when stations are missing without NaN or Infinity', () => {
    // Only 2 timed stations recorded (shuttle: 0.35 weight @ 8.0, forty: 0.15 weight @ 6.0)
    // Expected re-normalized average: (0.35*8 + 0.15*6) / 0.50 = (2.8 + 0.9) / 0.50 = 7.4
    const partial = calculateDNAScore(
      { shuttle: 4.84, forty: 5.79, threeCone: '', flagPull: null, catching: undefined },
      'ATH',
      'laser',
      10
    );

    expect(Number.isFinite(partial.score)).toBe(true);
    expect(partial.weightCoverage).toBe(0.5);
    expect(partial.score).toBe(7.4);
    expect(Object.keys(partial.subScores)).toEqual(['shuttle', 'forty']);
  });

  it('extracts best-ever PRs across combine history and excludes 10/17/26 L-Drill safely', () => {
    const player = {
      primaryPos: 'WR',
      combineHistory: [
        { date: '2026-10-17', metrics: { sprint: '5.50s', lDrill: '7.10s', catching: '80%' } },
        { date: '2026-11-01', metrics: { sprint: '5.35s', lDrill: '7.85s', catching: '92%', mph: '17.4 mph' } },
      ],
      metrics: { sprint: '', lDrill: null, catching: '0' },
    };

    const extracted = extractMetricsFromPlayer(player);
    expect(extracted.forty).toBe(5.35);
    expect(extracted.threeCone).toBe(7.85);
    expect(extracted.catching).toBe(92);

    const best = getBestEverMetrics(player);
    expect(best.sprint).toBe('5.35s');
    expect(best.lDrill).toBe('7.85s');
    expect(best.catching).toBe('92%');
    expect(best.mph).toBe('17.4 mph');
  });
});

describe('DNA Score v2.1 — Athlete-Submitted (Hand-Timed Adjusted) Scoring', () => {
  it('scores identical raw times lower when athlete-submitted (hand-timed) than when laser-timed verified', () => {
    const rawMetrics = {
      sprint: 5.44,
      shuttle: 4.84,
      lDrill: 7.74,
      flag: 76,
      catching: 91,
    };

    const laserVerified = calculateDNAScore(
      { forty: 5.44, shuttle: 4.84, threeCone: 7.74, flagPull: 76, catching: 91 },
      'WR',
      'laser',
      10
    );
    const handExpected = calculateDNAScore(
      { forty: 5.44, shuttle: 4.84, threeCone: 7.74, flagPull: 76, catching: 91 },
      'WR',
      'hand',
      10
    );
    const athleteSubmitted = calculateSelfReportedDNAScore({
      isVerified: false,
      primaryPos: 'WR',
      grade: 10,
      metrics: {}, // Real Firestore self-signup docs include empty `metrics: {}`
      combineHistory: [],
      selfReportedMetrics: rawMetrics,
    });

    expect(laserVerified.score).toBe(8.0);
    expect(athleteSubmitted.isUnverifiedPreview).toBe(true);
    expect(athleteSubmitted.isHandTimedAdjusted).toBe(true);
    expect(athleteSubmitted.timingMethod).toBe('hand');
    expect(athleteSubmitted.score).toBeLessThan(laserVerified.score);
    expect(athleteSubmitted.score).toBe(handExpected.score);
  });

  it('keeps Max Speed strictly display-only for athlete-submitted metrics', () => {
    const base = {
      isVerified: false,
      primaryPos: 'ATH',
      grade: 10,
      selfReportedMetrics: { sprint: 5.62, shuttle: 4.97, lDrill: 7.92, flag: 69, catching: 87 },
    };

    const noSpeed = calculateSelfReportedDNAScore(base);
    const slowSpeed = calculateSelfReportedDNAScore({
      ...base,
      selfReportedMetrics: { ...base.selfReportedMetrics, mph: 11.5 },
    });
    const fastSpeed = calculateSelfReportedDNAScore({
      ...base,
      selfReportedMetrics: { ...base.selfReportedMetrics, mph: 22.4 },
    });

    expect(slowSpeed.score).toBe(noSpeed.score);
    expect(fastSpeed.score).toBe(noSpeed.score);
    expect(fastSpeed.subScores).toEqual(noSpeed.subScores);
  });

  it('re-normalizes missing/blank athlete-submitted stations cleanly without NaN and handles empty/non-weighted inputs', () => {
    // Partial stations (shuttle + sprint only; rest null/blank)
    const partial = calculateSelfReportedDNAScore({
      isVerified: false,
      primaryPos: 'ATH',
      grade: 10,
      selfReportedMetrics: {
        sprint: 5.59, // +0.20 -> 5.79 (6.0)
        shuttle: 4.64, // +0.20 -> 4.84 (8.0)
        lDrill: null,
        flag: null,
        catching: null,
        throwing: null,
        mph: 18.2,
      },
    });
    expect(Number.isFinite(partial.score)).toBe(true);
    expect(Number.isNaN(partial.score)).toBe(false);
    expect(partial.weightCoverage).toBe(0.5);
    expect(partial.score).toBe(7.4);

    // Only non-weighted fields (mph, broad, vertical) or all-null -> safe 0 / null, never NaN
    for (const emptyCase of [
      calculateSelfReportedDNAScore({ isVerified: false, selfReportedMetrics: {} }),
      calculateSelfReportedDNAScore({
        isVerified: false,
        selfReportedMetrics: { sprint: null, shuttle: null, mph: 18.5, broad: 84, vertical: 24 },
      }),
      calculateSelfReportedDNAScore(null),
    ]) {
      expect(Number.isNaN(emptyCase.score)).toBe(false);
      expect(emptyCase.score).toBe(0);
      expect(emptyCase.dnaScore).toBeNull();
      expect(emptyCase.isUnverifiedPreview).toBe(false);
      expect(emptyCase.weightCoverage).toBe(0);
    }
  });

  it('preserves 6th-8th grade middle school scaling for unverified athlete-submitted metrics and never overrides verified athletes', () => {
    const raw = { sprint: 5.95, shuttle: 5.25, lDrill: 8.32, flag: 56, catching: 79 };
    const msGrade7 = calculateSelfReportedDNAScore({
      isVerified: false,
      primaryPos: 'ATH',
      grade: 7,
      selfReportedMetrics: raw,
    });
    const hsGrade10 = calculateSelfReportedDNAScore({
      isVerified: false,
      primaryPos: 'ATH',
      grade: 10,
      selfReportedMetrics: raw,
    });

    expect(msGrade7.isMS).toBe(true);
    expect(msGrade7.score).toBeGreaterThan(hsGrade10.score);

    // Verified athlete must NEVER have official dnaScore overridden by selfReportedMetrics
    const verifiedSkip = calculateSelfReportedDNAScore({
      isVerified: true,
      dnaScore: 8.6,
      primaryPos: 'QB',
      grade: 10,
      selfReportedMetrics: { sprint: 4.5, shuttle: 4.2, lDrill: 6.8, throwing: 98, catching: 98, flag: 98 },
    });
    expect(verifiedSkip.skippedBecauseVerified).toBe(true);
    expect(verifiedSkip.isUnverifiedPreview).toBe(false);
    expect(verifiedSkip.dnaScore).toBeNull();
  });

  it('resolveAthleteRatingForDisplay returns verified data when verified, hand-timed self-reported data when unverified, and null when neither exists', () => {
    // 1. Verified athlete (even with selfReportedMetrics present) -> strictly verified score & badge
    const verifiedRes = resolveAthleteRatingForDisplay({
      isVerified: true,
      dnaScore: 8.6,
      primaryPos: 'QB',
      grade: 10,
      metrics: { sprint: '4.92s', shuttle: '4.35s' },
      selfReportedMetrics: { sprint: 4.5, shuttle: 4.2, lDrill: 6.8, throwing: 99, catching: 99, flag: 99 },
    });
    expect(verifiedRes.source).toBe('verified');
    expect(verifiedRes.score).toBe(8.6);
    expect(verifiedRes.benchmarkScore).toBe(86);
    expect(verifiedRes.tier).toBe('Excellent');
    expect(verifiedRes.badgeLabel).toBe('RushLine Verified');
    expect(verifiedRes.timingNote).toBeNull();
    expect(verifiedRes.isVerified).toBe(true);

    // 2. Unverified athlete with populated selfReportedMetrics -> hand-timed adjusted score & tier
    const selfRes = resolveAthleteRatingForDisplay({
      isVerified: false,
      primaryPos: 'WR',
      grade: 10,
      metrics: {},
      combineHistory: [],
      selfReportedMetrics: { sprint: 5.44, shuttle: 4.84, lDrill: 7.74, catching: 91, flag: 76, mph: 19.2 },
    });
    expect(selfRes.source).toBe('self_reported');
    expect(selfRes.score).toBe(7.1);
    expect(selfRes.benchmarkScore).toBe(71);
    expect(selfRes.tier).toBe('Good');
    expect(selfRes.badgeLabel).toBe('Athlete Submitted');
    expect(selfRes.timingNote).toBe('Hand-Timed Adjusted');
    expect(selfRes.isVerified).toBe(false);

    // 3. Athlete with neither verified score nor scoreable selfReportedMetrics -> source: 'none', null score/tier
    const noneRes = resolveAthleteRatingForDisplay({
      isVerified: false,
      primaryPos: 'WR',
      grade: 10,
      metrics: {},
      selfReportedMetrics: { sprint: null, mph: 18.0 },
    });
    expect(noneRes.source).toBe('none');
    expect(noneRes.score).toBeNull();
    expect(noneRes.benchmarkScore).toBeNull();
    expect(noneRes.tier).toBeNull();
    expect(getResolvedRushLineScore({ isVerified: false, dnaScore: 0, metrics: {} })).toBeNull();
    expect(formatResolvedRushLineScore({ isVerified: false, dnaScore: 0, metrics: {} })).toBe('—');
  });

  it('resolves identical non-zero RushLine Scores for Athlete Verified records across combineHistory, verifiedMetrics, and fallback calculation (never 0.0)', () => {
    // 1. Verified athlete with top-level dnaScore: 0 / missing, score stored in combineHistory
    const historyScoreAthlete = {
      id: 'ver-hist-1',
      isVerified: true,
      dnaScore: 0,
      primaryPos: 'WR',
      grade: 10,
      combineHistory: [{ date: '2026-11-10', dnaScore: 8.7, metrics: { sprint: '5.18s' } }],
    };
    expect(getResolvedRushLineScore(historyScoreAthlete)).toBe(8.7);
    expect(formatResolvedRushLineScore(historyScoreAthlete)).toBe('8.7');

    // 2. Verified athlete with nested metrics.dnaScore and missing top-level dnaScore
    const nestedMetricsScoreAthlete = {
      id: 'ver-nested-1',
      isVerified: true,
      dnaScore: null,
      primaryPos: 'DB',
      grade: 11,
      combineHistory: [{ date: '2026-11-12', metrics: { dnaScore: 8.4, sprint: '5.22s' } }],
    };
    expect(getResolvedRushLineScore(nestedMetricsScoreAthlete)).toBe(8.4);
    expect(formatResolvedRushLineScore(nestedMetricsScoreAthlete)).toBe('8.4');

    // 3. Verified athlete with verified clinic metrics (e.g. redeemClinicCode verifiedMetrics) but missing/0 stored dnaScore
    const metricsOnlyVerifiedAthlete = {
      id: 'ver-metrics-only-1',
      isVerified: true,
      dnaScore: 0,
      primaryPos: 'ATH',
      grade: 10,
      verifiedMetrics: {
        sprint: '5.44s',
        shuttle: '4.84s',
        lDrill: '7.74s',
        flag: '76%',
        catching: '91%',
      },
      // Self-reported metrics must NEVER override a verified athlete's official score
      selfReportedMetrics: {
        sprint: 4.5,
        shuttle: 4.1,
        lDrill: 6.7,
        flag: 99,
        catching: 99,
      },
    };
    const expectedVerified = calculateDNAScore({
      player: {
        primaryPos: 'ATH',
        grade: 10,
        metrics: metricsOnlyVerifiedAthlete.verifiedMetrics,
      },
    }).score;
    expect(expectedVerified).toBe(8.0);
    const resolved = resolveAthleteRatingForDisplay(metricsOnlyVerifiedAthlete);
    expect(resolved.source).toBe('verified');
    expect(resolved.score).toBe(expectedVerified);
    expect(formatResolvedRushLineScore(metricsOnlyVerifiedAthlete)).toBe('8.0');

    // 4. Sanitized preview entry with overallRating: 0 formats as "—" rather than "0.0"
    expect(formatResolvedRushLineScore({ playerId: 'p0', overallRating: 0, isVerified: true })).toBe('—');
    expect(formatResolvedRushLineScore({ playerId: 'p1', overallRating: 9.3, isVerified: true })).toBe('9.3');
  });
});
