import { describe, it, expect } from 'vitest';
import {
  DNA_SCORE_VERSION,
  POSITION_WEIGHTS,
  GRADE_OFFSETS,
  HAND_TIME_PENALTY,
  UNVERIFIED_JUMP_PENALTY,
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

describe('RushLine / DNA Score v2.2 — Weighting Matrix & Scale Invariants', () => {
  it('exports v2.2 version and enforces 85% objective measurables / 15% clinic drills across all 6 position buckets', () => {
    expect(DNA_SCORE_VERSION).toBe('2.2');
    expect(Object.keys(POSITION_WEIGHTS).sort()).toEqual(['ATH', 'DB', 'LB', 'QB', 'RUSHER', 'WR']);

    const expectedMeasurables = {
      WR:     { forty: 0.28, shuttle: 0.17, threeCone: 0.15, vertical: 0.16, broad: 0.09 },
      DB:     { forty: 0.24, shuttle: 0.20, threeCone: 0.16, vertical: 0.15, broad: 0.10 },
      LB:     { forty: 0.14, shuttle: 0.26, threeCone: 0.22, vertical: 0.08, broad: 0.15 },
      RUSHER: { forty: 0.20, shuttle: 0.20, threeCone: 0.22, vertical: 0.07, broad: 0.16 },
      QB:     { forty: 0.15, shuttle: 0.25, threeCone: 0.25, vertical: 0.08, broad: 0.12 },
      ATH:    { forty: 0.22, shuttle: 0.20, threeCone: 0.18, vertical: 0.12, broad: 0.13 },
    };

    for (const [bucket, expected] of Object.entries(expectedMeasurables)) {
      const w = POSITION_WEIGHTS[bucket];
      expect(w.forty).toBe(expected.forty);
      expect(w.shuttle).toBe(expected.shuttle);
      expect(w.threeCone).toBe(expected.threeCone);
      expect(w.vertical).toBe(expected.vertical);
      expect(w.broad).toBe(expected.broad);

      const measurableWeight = Number(
        (w.forty + w.shuttle + w.threeCone + w.vertical + w.broad).toFixed(4)
      );
      const drillWeight = Number((w.flagPull + w.catching + w.throwing).toFixed(4));

      expect(measurableWeight).toBe(0.85);
      expect(drillWeight).toBe(0.15);
      expect(Number((measurableWeight + drillWeight).toFixed(4))).toBe(1.0);
    }
  });

  it('sums all position weights to 1.00 across every bucket and routes position aliases accurately', () => {
    for (const weights of Object.values(POSITION_WEIGHTS)) {
      const total = Object.values(weights).reduce((sum, val) => sum + val, 0);
      expect(Number(total.toFixed(4))).toBe(1.0);
    }

    // Verify alias routing (Blitz -> RUSHER, RB/Slot/unknown -> ATH fallback, LB -> LB)
    const diffMetrics = { forty: 5.00, shuttle: 5.25, threeCone: 8.32, vertical: 26, broad: 74 };
    expect(calculateDNAScore(diffMetrics, 'Blitz', 'laser', 10).score).toBe(
      calculateDNAScore(diffMetrics, 'RUSHER', 'laser', 10).score
    );
    expect(calculateDNAScore(diffMetrics, 'RB', 'laser', 10).score).toBe(
      calculateDNAScore(diffMetrics, 'ATH', 'laser', 10).score
    );
    expect(calculateDNAScore(diffMetrics, 'Slot', 'laser', 10).score).toBe(
      calculateDNAScore(diffMetrics, 'ATH', 'laser', 10).score
    );
    expect(calculateDNAScore(diffMetrics, 'UNKNOWN_POS', 'laser', 10).score).toBe(
      calculateDNAScore(diffMetrics, 'ATH', 'laser', 10).score
    );
    // WR weights 40yd + vertical much higher than LB, so elite 40yd + vertical should score higher for WR than LB
    expect(calculateDNAScore(diffMetrics, 'WR', 'laser', 10).score).toBeGreaterThan(
      calculateDNAScore(diffMetrics, 'LB', 'laser', 10).score
    );
  });

  it('returns scores clamped between 1.0 and 10.0 for valid high school inputs including jumps', () => {
    // Anchor values corresponding to exact 5.0 average HS varsity benchmarks
    const avgHS = calculateDNAScore(
      { shuttle: 5.25, threeCone: 8.32, forty: 5.95, vertical: 16.5, broad: 74, flagPull: 56, catching: 79 },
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
      { shuttle: 4.1, threeCone: 6.9, forty: 4.6, vertical: 30, broad: 98, flagPull: 100, catching: 100 },
      'WR',
      'laser',
      11
    );
    expect(eliteHS.score).toBe(10.0);

    // Novice inputs below bottom anchors clamp cleanly at 1.0
    const noviceHS = calculateDNAScore(
      { shuttle: 7.0, threeCone: 10.5, forty: 7.8, vertical: 9, broad: 50, flagPull: 10, catching: 20 },
      'ATH',
      'laser',
      10
    );
    expect(noviceHS.score).toBe(1.0);
  });

  it('computes exact 85/15 weighted averages from measurable vs clinic drill anchors across every position', () => {
    // All 5 objective measurables at exact 8.0 anchor; all clinic drills at exact 4.0 anchor
    const mixedMetrics = {
      forty: 5.44,      // 8.0
      shuttle: 4.84,    // 8.0
      threeCone: 7.74,  // 8.0
      vertical: 22.0,   // 8.0
      broad: 85.0,      // 8.0
      flagPull: 50,     // 4.0
      catching: 75,     // 4.0
      throwing: 60,     // 4.0
    };

    // 0.85 * 8.0 + 0.15 * 4.0 = 6.8 + 0.6 = 7.4 across ALL positions
    for (const pos of ['WR', 'DB', 'LB', 'RUSHER', 'QB', 'ATH']) {
      const res = calculateDNAScore(mixedMetrics, pos, 'laser', 10);
      expect(res.score, `Expected 85/15 weighted score 7.4 for ${pos}`).toBe(7.4);
      expect(res.weightCoverage).toBe(1.0);
    }
  });
});

describe('RushLine / DNA Score v2.2 — Jump Anchor Scales & Unverified Penalties', () => {
  it('interpolates High School Broad Jump anchors accurately (<=62 -> 1-2, 74 -> 5, 82-85 -> 7-8, >=92 -> 10)', () => {
    const scoreBroad = (val) => calculateDNAScore({ broad: val }, 'ATH', 'laser', 10).subScores.broad;

    expect(scoreBroad(50)).toBe(1.0);
    expect(scoreBroad(58)).toBe(1.0);
    expect(scoreBroad(60)).toBeGreaterThanOrEqual(1.0);
    expect(scoreBroad(60)).toBeLessThanOrEqual(2.0);
    expect(scoreBroad(62)).toBe(2.0);
    expect(scoreBroad(74)).toBe(5.0);
    expect(scoreBroad(82)).toBe(7.0);
    expect(scoreBroad(83.5)).toBe(7.5);
    expect(scoreBroad(85)).toBe(8.0);
    expect(scoreBroad(92)).toBe(10.0);
    expect(scoreBroad(96)).toBe(10.0);

    // Supports feet-and-inches strings seamlessly (7'0" = 84 in, 7'8" = 92 in)
    expect(scoreBroad(`7'0"`)).toBeGreaterThan(7.0);
    expect(scoreBroad(`7'0"`)).toBeLessThan(8.0);
    expect(scoreBroad(`7'8"`)).toBe(10.0);
  });

  it('interpolates High School Vertical Jump anchors accurately (<=12 -> 1-2, 16-17 -> 5, 20-22 -> 7-8, >=26 -> 10)', () => {
    const scoreVert = (val) => calculateDNAScore({ vertical: val }, 'WR', 'laser', 10).subScores.vertical;

    expect(scoreVert(8)).toBe(1.0);
    expect(scoreVert(10)).toBe(1.0);
    expect(scoreVert(11)).toBeGreaterThanOrEqual(1.0);
    expect(scoreVert(11)).toBeLessThanOrEqual(2.0);
    expect(scoreVert(12)).toBe(2.0);
    expect(scoreVert(16.5)).toBe(5.0);
    expect(scoreVert(16)).toBeGreaterThanOrEqual(4.5);
    expect(scoreVert(17)).toBeLessThanOrEqual(5.5);
    expect(scoreVert(20)).toBe(7.0);
    expect(scoreVert(21)).toBe(7.5);
    expect(scoreVert(22)).toBe(8.0);
    expect(scoreVert(26)).toBe(10.0);
    expect(scoreVert(30)).toBe(10.0);
  });

  it('interpolates smoothly across Vertical and Broad Jump increments with no sudden cliff drops', () => {
    let prevVert = null;
    for (let v = 10; v <= 26.01; v += 0.5) {
      const s = calculateDNAScore({ vertical: Number(v.toFixed(1)) }, 'WR', 'laser', 10).subScores.vertical;
      expect(Number.isFinite(s)).toBe(true);
      if (prevVert !== null) {
        expect(s).toBeGreaterThanOrEqual(prevVert);
        expect(Number((s - prevVert).toFixed(2))).toBeLessThanOrEqual(0.4);
      }
      prevVert = s;
    }

    let prevBroad = null;
    for (let b = 58; b <= 92.01; b += 1.0) {
      const s = calculateDNAScore({ broad: b }, 'LB', 'laser', 10).subScores.broad;
      expect(Number.isFinite(s)).toBe(true);
      if (prevBroad !== null) {
        expect(s).toBeGreaterThanOrEqual(prevBroad);
        expect(Number((s - prevBroad).toFixed(2))).toBeLessThanOrEqual(0.4);
      }
      prevBroad = s;
    }
  });

  it('applies +0.20s to unverified timed runs ONLY while Vertical and Broad Jump carry zero unverified penalty', () => {
    expect(HAND_TIME_PENALTY).toEqual({ forty: 0.2, shuttle: 0.2, threeCone: 0.2 });
    expect(UNVERIFIED_JUMP_PENALTY).toEqual({ vertical: 0, broad: 0 });

    // Timed runs still take +0.20s (-0.20s faster raw runs -> 8.0), while unverified jumps at exact 8.0 anchors score 8.0 with zero penalty
    const offsetAligned = calculateDNAScore(
      {
        forty: 5.24,      // +0.20 -> 5.44 (8.0)
        shuttle: 4.64,    // +0.20 -> 4.84 (8.0)
        threeCone: 7.54,  // +0.20 -> 7.74 (8.0)
        vertical: 22.0,   // 0 penalty -> 22.0 (8.0)
        broad: 85.0,      // 0 penalty -> 85.0 (8.0)
        flagPull: 76,
        catching: 91,
      },
      'ATH',
      'hand',
      10
    );
    expect(offsetAligned.subScores.forty).toBe(8.0);
    expect(offsetAligned.subScores.shuttle).toBe(8.0);
    expect(offsetAligned.subScores.threeCone).toBe(8.0);
    expect(offsetAligned.subScores.vertical).toBe(8.0);
    expect(offsetAligned.subScores.broad).toBe(8.0);
    expect(offsetAligned.score).toBe(8.0);

    // Unverified profile with Vertical + Broad scores identically to verified profile with the same jump values
    const verifiedJump = calculateDNAScore({ vertical: 22.0, broad: 85.0 }, 'WR', 'laser', 10);
    const unverifiedJump = calculateDNAScore({ vertical: 22.0, broad: 85.0 }, 'WR', 'hand', 10);
    const explicitlyUnverifiedJump = calculateDNAScore({
      metrics: { vertical: 22.0, broad: 85.0 },
      position: 'WR',
      grade: 10,
      timingMethod: 'hand',
      isHandTimed: true,
      isUnverified: true,
      speedVerifications: { vertical: 'unverified', broad: 'unverified' },
    });
    expect(verifiedJump.subScores.vertical).toBe(8.0);
    expect(verifiedJump.subScores.broad).toBe(8.0);
    expect(unverifiedJump.subScores.vertical).toBe(8.0);
    expect(unverifiedJump.subScores.broad).toBe(8.0);
    expect(unverifiedJump.score).toBe(verifiedJump.score);
    expect(explicitlyUnverifiedJump.score).toBe(verifiedJump.score);
    expect(explicitlyUnverifiedJump.subScores).toEqual(verifiedJump.subScores);

    // When timed runs are present alongside jumps, ONLY timed runs take +0.20s penalties (jumps remain unchanged)
    const verifiedRunsAndJumps = calculateDNAScore(
      { forty: 5.44, shuttle: 4.84, threeCone: 7.74, vertical: 22.0, broad: 85.0 },
      'WR',
      'laser',
      10
    );
    const unverifiedRunsAndJumps = calculateDNAScore(
      { forty: 5.44, shuttle: 4.84, threeCone: 7.74, vertical: 22.0, broad: 85.0 },
      'WR',
      'hand',
      10
    );
    expect(verifiedRunsAndJumps.score).toBe(8.0);
    expect(unverifiedRunsAndJumps.subScores.forty).toBe(6.88);
    expect(unverifiedRunsAndJumps.subScores.shuttle).toBe(6.42);
    expect(unverifiedRunsAndJumps.subScores.threeCone).toBe(6.88);
    expect(unverifiedRunsAndJumps.subScores.vertical).toBe(8.0);
    expect(unverifiedRunsAndJumps.subScores.broad).toBe(8.0);
    expect(unverifiedRunsAndJumps.score).toBe(7.1);
    expect(unverifiedRunsAndJumps.score).toBeLessThan(verifiedRunsAndJumps.score);
  });
});

describe('RushLine / DNA Score v2.2 — Display-Only Max Speed Invariant', () => {
  it('does NOT alter the final DNA Score when Max Speed (10m fly / mph) changes', () => {
    const baseMetrics = {
      shuttle: 4.97,
      threeCone: 7.92,
      forty: 5.62,
      vertical: 20.0,
      broad: 82.0,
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
        metrics: {
          sprint: '5.62s',
          shuttle: '4.97s',
          lDrill: '7.92s',
          vertical: '20"',
          broad: `6'10"`,
          flag: '69%',
          catching: '87%',
          mph: '13.5 mph',
        },
      },
      grade: 10,
    });
    const playerFast = calculateDNAScore({
      player: {
        primaryPos: 'WR',
        gradYear: 2028,
        metrics: {
          sprint: '5.62s',
          shuttle: '4.97s',
          lDrill: '7.92s',
          vertical: '20"',
          broad: `6'10"`,
          flag: '69%',
          catching: '87%',
          mph: '21.5 mph',
        },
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

describe('RushLine / DNA Score v2.2 — Middle School Scaling (Grades 6–8)', () => {
  it('defines developmental offsets for 6th, 7th, and 8th grades including 2-3 in Vertical and 4-6 in Broad', () => {
    expect(GRADE_OFFSETS[6]).toBeDefined();
    expect(GRADE_OFFSETS[7]).toBeDefined();
    expect(GRADE_OFFSETS[8]).toBeDefined();

    // Timed offsets (more negative for younger grades)
    expect(GRADE_OFFSETS[6].forty).toBeLessThan(GRADE_OFFSETS[7].forty);
    expect(GRADE_OFFSETS[7].forty).toBeLessThan(GRADE_OFFSETS[8].forty);

    // Jump offsets (equivalent to -2 to -3 in Vertical, -4 to -6 in Broad MS benchmark shifts)
    for (const grade of [6, 7, 8]) {
      expect(GRADE_OFFSETS[grade].vertical).toBeGreaterThanOrEqual(2.0);
      expect(GRADE_OFFSETS[grade].vertical).toBeLessThanOrEqual(3.0);
      expect(GRADE_OFFSETS[grade].broad).toBeGreaterThanOrEqual(4.0);
      expect(GRADE_OFFSETS[grade].broad).toBeLessThanOrEqual(6.0);
    }
    expect(GRADE_OFFSETS[6].vertical).toBeGreaterThan(GRADE_OFFSETS[7].vertical);
    expect(GRADE_OFFSETS[7].vertical).toBeGreaterThan(GRADE_OFFSETS[8].vertical);
    expect(GRADE_OFFSETS[6].broad).toBeGreaterThan(GRADE_OFFSETS[7].broad);
    expect(GRADE_OFFSETS[7].broad).toBeGreaterThan(GRADE_OFFSETS[8].broad);
  });

  it('applies scaled middle school benchmarks so 6th-8th grade athletes score higher than HS for identical raw marks including jumps', () => {
    const rawMetrics = {
      shuttle: 5.25,
      threeCone: 8.32,
      forty: 5.95,
      vertical: 16.5,
      broad: 74,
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

    // Jump-only MS benchmark verification: MS athlete jumping the grade-offset average hits exact 5.0
    expect(calculateDNAScore({ vertical: 13.5, broad: 68 }, 'WR', 'laser', 6).score).toBe(5.0);
    expect(calculateDNAScore({ vertical: 14.0, broad: 69 }, 'WR', 'laser', 7).score).toBe(5.0);
    expect(calculateDNAScore({ vertical: 14.5, broad: 70 }, 'WR', 'laser', 8).score).toBe(5.0);

    // Tier labels differentiate MS vs HS
    expect(getTierLabel(8.0, 7)).toContain('MS');
    expect(getTierLabel(8.0, 10)).not.toContain('(MS)');
    expect(isMiddleSchool({ grade: 7 })).toBe(true);
    expect(isMiddleSchool({ grade: 9 })).toBe(false);
  });
});

describe('RushLine / DNA Score v2.2 — Scoring Parity Across Positions & Grade Tiers', () => {
  it('produces identical fair scores for equivalent percentile anchor marks across WR, DB, LB, RUSHER, QB, and ATH', () => {
    const anchorLevels = [
      { expected: 9.0, metrics: { shuttle: 4.65, threeCone: 7.45, forty: 5.20, vertical: 24.0, broad: 88.5, flagPull: 85, catching: 95, throwing: 86 } },
      { expected: 8.0, metrics: { shuttle: 4.84, threeCone: 7.74, forty: 5.44, vertical: 22.0, broad: 85.0, flagPull: 76, catching: 91, throwing: 79 } },
      { expected: 6.0, metrics: { shuttle: 5.09, threeCone: 8.09, forty: 5.79, vertical: 18.5, broad: 78.0, flagPull: 63, catching: 83, throwing: 69 } },
      { expected: 5.0, metrics: { shuttle: 5.25, threeCone: 8.32, forty: 5.95, vertical: 16.5, broad: 74.0, flagPull: 56, catching: 79, throwing: 64 } },
    ];

    for (const { expected, metrics } of anchorLevels) {
      for (const pos of ['WR', 'DB', 'LB', 'RUSHER', 'QB', 'ATH']) {
        const res = calculateDNAScore(metrics, pos, 'laser', 10);
        expect(res.score, `Expected parity score ${expected} for ${pos}`).toBe(expected);
      }
    }
  });

  it('interpolates smoothly across timed measurable increments with no sudden cliff drops', () => {
    const base = { threeCone: 7.92, forty: 5.62, vertical: 20.0, broad: 82.0, flagPull: 69, catching: 87 };
    let prevScore = null;

    // Sweep 5-10-5 shuttle from elite (4.50s) to novice (6.10s) in 0.05s steps
    for (let s = 4.5; s <= 6.101; s += 0.05) {
      const res = calculateDNAScore({ ...base, shuttle: Number(s.toFixed(2)) }, 'ATH', 'laser', 10);
      expect(Number.isFinite(res.score)).toBe(true);
      if (prevScore !== null) {
        expect(res.score).toBeLessThanOrEqual(prevScore);
        expect(Number((prevScore - res.score).toFixed(2))).toBeLessThanOrEqual(0.3);
      }
      prevScore = res.score;
    }
  });

  it('maintains smooth parity progression across grade tiers (6th -> 7th -> 8th -> HS) without sudden cliffs', () => {
    const raw = { shuttle: 5.25, threeCone: 8.32, forty: 5.95, vertical: 16.5, broad: 74, flagPull: 56, catching: 79 };
    const scores = [6, 7, 8, 9, 10, 11, 12].map((grade) => calculateDNAScore(raw, 'WR', 'laser', grade).score);

    for (let i = 1; i < scores.length; i++) {
      const diff = Number(Math.abs(scores[i - 1] - scores[i]).toFixed(2));
      expect(diff).toBeLessThanOrEqual(1.2);
    }
    expect(scores[3]).toBe(scores[4]);
    expect(scores[4]).toBe(scores[5]);
    expect(scores[5]).toBe(scores[6]);
  });
});

describe('RushLine / DNA Score v2.2 — Missing-Station Re-Normalization & Safeguards', () => {
  it('handles null, undefined, blank strings, NaN, and non-positive timed/jump inputs without throwing or returning NaN/Infinity', () => {
    const cases = [
      calculateDNAScore(),
      calculateDNAScore({}),
      calculateDNAScore(null, 'ATH', 'laser', 10),
      calculateDNAScore({ shuttle: '', threeCone: null, forty: undefined, vertical: '', broad: null, flagPull: '', catching: '' }, 'WR', 'laser', 10),
      calculateDNAScore({ shuttle: 0, threeCone: -7.5, forty: -5.2, vertical: 0, broad: -60, flagPull: 'abc', catching: NaN }, 'ATH', 'laser', 10),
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

  it('never penalizes or returns NaN for athletes missing Vertical Jump and/or Broad Jump', () => {
    const runsAndDrillsAt8 = {
      forty: 5.44,
      shuttle: 4.84,
      threeCone: 7.74,
      flagPull: 76,
      catching: 91,
      throwing: 79,
    };

    // Missing BOTH jumps across every position -> still scores exact 8.0 with exact weightCoverage
    const expectedCoverageNoJumps = {
      WR: 0.75,
      DB: 0.75,
      LB: 0.77,
      RUSHER: 0.77,
      QB: 0.80,
      ATH: 0.75,
    };

    for (const [pos, expectedCov] of Object.entries(expectedCoverageNoJumps)) {
      const noJumps = calculateDNAScore({ ...runsAndDrillsAt8, vertical: null, broad: '' }, pos, 'laser', 10);
      expect(Number.isNaN(noJumps.score)).toBe(false);
      expect(noJumps.score).toBe(8.0);
      expect(noJumps.weightCoverage).toBe(expectedCov);
      expect(noJumps.subScores.vertical).toBeUndefined();
      expect(noJumps.subScores.broad).toBeUndefined();
    }

    // Missing ONLY Broad Jump (WR: vertical 0.16 included, broad 0.09 omitted -> coverage 0.91)
    const missingBroad = calculateDNAScore({ ...runsAndDrillsAt8, vertical: 22.0, broad: null }, 'WR', 'laser', 10);
    expect(missingBroad.score).toBe(8.0);
    expect(missingBroad.weightCoverage).toBe(0.91);

    // Missing ONLY Vertical Jump (LB: broad 0.15 included, vertical 0.08 omitted -> coverage 0.92)
    const missingVertical = calculateDNAScore({ ...runsAndDrillsAt8, vertical: '', broad: 85.0 }, 'LB', 'laser', 10);
    expect(missingVertical.score).toBe(8.0);
    expect(missingVertical.weightCoverage).toBe(0.92);
  });

  it('re-normalizes partial station subsets cleanly without NaN or Infinity', () => {
    // ATH: shuttle (0.20 @ 8.0) + forty (0.22 @ 6.0) -> (0.20*8 + 0.22*6) / 0.42 = 2.92 / 0.42 = 6.952... -> 7.0
    const partialAth = calculateDNAScore(
      { shuttle: 4.84, forty: 5.79, threeCone: '', vertical: null, broad: undefined, flagPull: null, catching: undefined },
      'ATH',
      'laser',
      10
    );
    expect(Number.isFinite(partialAth.score)).toBe(true);
    expect(partialAth.weightCoverage).toBe(0.42);
    expect(partialAth.score).toBe(7.0);
    expect(Object.keys(partialAth.subScores).sort()).toEqual(['forty', 'shuttle']);

    // WR: forty (0.28 @ 8.0) + vertical (0.16 @ 5.0) -> (0.28*8 + 0.16*5) / 0.44 = 3.04 / 0.44 = 6.909... -> 6.9
    const partialWr = calculateDNAScore(
      { forty: 5.44, vertical: 16.5 },
      'WR',
      'laser',
      10
    );
    expect(partialWr.weightCoverage).toBe(0.44);
    expect(partialWr.score).toBe(6.9);
  });

  it('extracts best-ever PRs including Vertical & Broad Jump across combine history and excludes 10/17/26 L-Drill safely', () => {
    const player = {
      primaryPos: 'WR',
      combineHistory: [
        { date: '2026-10-17', metrics: { sprint: '5.50s', lDrill: '7.10s', vertical: '19"', broad: `6'8"`, catching: '80%' } },
        { date: '2026-11-01', metrics: { sprint: '5.35s', lDrill: '7.85s', vertical: '22.5"', broad: `7'2"`, catching: '92%', mph: '17.4 mph' } },
      ],
      metrics: { sprint: '', lDrill: null, vertical: '', broad: '', catching: '0' },
    };

    const extracted = extractMetricsFromPlayer(player);
    expect(extracted.forty).toBe(5.35);
    expect(extracted.threeCone).toBe(7.85);
    expect(extracted.vertical).toBe(22.5);
    expect(extracted.broad).toBe(86);
    expect(extracted.catching).toBe(92);

    const best = getBestEverMetrics(player);
    expect(best.sprint).toBe('5.35s');
    expect(best.lDrill).toBe('7.85s');
    expect(best.vertical).toBe('22.5"');
    expect(best.broad).toBe(`7'2"`);
    expect(best.catching).toBe('92%');
    expect(best.mph).toBe('17.4 mph');
  });
});

describe('RushLine / DNA Score v2.2 — Athlete-Submitted (Unverified Penalized) Scoring', () => {
  it('applies +0.20s hand-time penalties to timed runs only (zero jump penalty) for athlete-submitted metrics', () => {
    const rawMetrics = {
      sprint: 5.44,
      shuttle: 4.84,
      lDrill: 7.74,
      vertical: 22.0,
      broad: 85.0,
      flag: 76,
      catching: 91,
    };

    const laserVerified = calculateDNAScore(
      { forty: 5.44, shuttle: 4.84, threeCone: 7.74, vertical: 22.0, broad: 85.0, flagPull: 76, catching: 91 },
      'WR',
      'laser',
      10
    );
    const unverifiedExpected = calculateDNAScore(
      { forty: 5.44, shuttle: 4.84, threeCone: 7.74, vertical: 22.0, broad: 85.0, flagPull: 76, catching: 91 },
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
    expect(athleteSubmitted.subScores.vertical).toBe(8.0); // 0 unverified jump penalty
    expect(athleteSubmitted.subScores.broad).toBe(8.0);    // 0 unverified jump penalty
    expect(athleteSubmitted.score).toBe(7.2);
    expect(athleteSubmitted.score).toBeLessThan(laserVerified.score);
    expect(athleteSubmitted.score).toBe(unverifiedExpected.score);
  });

  it('keeps Max Speed strictly display-only for athlete-submitted metrics', () => {
    const base = {
      isVerified: false,
      primaryPos: 'ATH',
      grade: 10,
      selfReportedMetrics: { sprint: 5.62, shuttle: 4.97, lDrill: 7.92, vertical: 20, broad: 82, flag: 69, catching: 87 },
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

  it('re-normalizes missing/blank athlete-submitted stations cleanly without NaN and scores jump-only submissions with penalties', () => {
    // Partial stations (shuttle + sprint only; jumps and drills null/blank)
    const partial = calculateSelfReportedDNAScore({
      isVerified: false,
      primaryPos: 'ATH',
      grade: 10,
      selfReportedMetrics: {
        sprint: 5.59, // +0.20 -> 5.79 (6.0), weight 0.22
        shuttle: 4.64, // +0.20 -> 4.84 (8.0), weight 0.20
        lDrill: null,
        vertical: null,
        broad: null,
        flag: null,
        catching: null,
        throwing: null,
        mph: 18.2,
      },
    });
    expect(Number.isFinite(partial.score)).toBe(true);
    expect(Number.isNaN(partial.score)).toBe(false);
    expect(partial.weightCoverage).toBe(0.42);
    expect(partial.score).toBe(7.0);

    // Jump-only self-reported metrics score identically to verified jumps (zero jump penalty)
    const jumpsOnly = calculateSelfReportedDNAScore({
      isVerified: false,
      primaryPos: 'ATH',
      grade: 10,
      selfReportedMetrics: { sprint: null, shuttle: null, mph: 18.5, broad: 88, vertical: 23.5 },
    });
    const verifiedJumpsOnly = calculateDNAScore({ broad: 88, vertical: 23.5 }, 'ATH', 'laser', 10);
    expect(jumpsOnly.isUnverifiedPreview).toBe(true);
    expect(jumpsOnly.subScores.vertical).toBe(8.75); // 23.5 in, 0 penalty
    expect(jumpsOnly.subScores.broad).toBe(8.86);    // 88.0 in, 0 penalty
    expect(jumpsOnly.weightCoverage).toBe(0.25);     // 0.12 + 0.13
    expect(jumpsOnly.score).toBe(8.8);
    expect(jumpsOnly.score).toBe(verifiedJumpsOnly.score);

    // Only strictly non-weighted fields (mph, tenYd, twentyYd) or all-null -> safe 0 / null, never NaN
    for (const emptyCase of [
      calculateSelfReportedDNAScore({ isVerified: false, selfReportedMetrics: {} }),
      calculateSelfReportedDNAScore({
        isVerified: false,
        selfReportedMetrics: { sprint: null, shuttle: null, mph: 18.5, tenYd: 1.75, twentyYd: 2.98 },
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
    const raw = { sprint: 5.95, shuttle: 5.25, lDrill: 8.32, vertical: 16.5, broad: 74, flag: 56, catching: 79 };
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
      selfReportedMetrics: { sprint: 4.5, shuttle: 4.2, lDrill: 6.8, vertical: 30, broad: 98, throwing: 98, catching: 98, flag: 98 },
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
      selfReportedMetrics: { sprint: 4.5, shuttle: 4.2, lDrill: 6.8, vertical: 30, broad: 98, throwing: 99, catching: 99, flag: 99 },
    });
    expect(verifiedRes.source).toBe('verified');
    expect(verifiedRes.score).toBe(8.6);
    expect(verifiedRes.benchmarkScore).toBe(86);
    expect(verifiedRes.tier).toBe('Excellent');
    expect(verifiedRes.badgeLabel).toBe('RushLine Verified');
    expect(verifiedRes.timingNote).toBeNull();
    expect(verifiedRes.isVerified).toBe(true);

    // 2. Unverified athlete with populated selfReportedMetrics -> unverified penalized score & tier
    const selfRes = resolveAthleteRatingForDisplay({
      isVerified: false,
      primaryPos: 'WR',
      grade: 10,
      metrics: {},
      combineHistory: [],
      selfReportedMetrics: { sprint: 5.44, shuttle: 4.84, lDrill: 7.74, catching: 91, flag: 76, mph: 19.2 },
    });
    expect(selfRes.source).toBe('self_reported');
    expect(selfRes.score).toBe(7.0);
    expect(selfRes.benchmarkScore).toBe(70);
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
        vertical: '22"',
        broad: `7'1"`,
        flag: '76%',
        catching: '91%',
      },
      // Self-reported metrics must NEVER override a verified athlete's official score
      selfReportedMetrics: {
        sprint: 4.5,
        shuttle: 4.1,
        lDrill: 6.7,
        vertical: 30,
        broad: 98,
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
