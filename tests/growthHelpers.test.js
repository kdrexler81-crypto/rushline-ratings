// tests/growthHelpers.test.js
import { describe, it, expect } from 'vitest';
import {
  computeScoreDelta,
  computeNextMilestoneHint,
} from '../src/utils/ratingBenchmarks.js';
import { extractPublicCardData } from '../src/components/RatingCardGenerator.jsx';

describe('Pass 2 Growth Helpers — computeScoreDelta', () => {
  it('handles missing, empty, null, and invalid histories safely without NaN', () => {
    expect(computeScoreDelta(null, 5.4)).toEqual({
      hasHistory: false,
      delta: 0,
      previousScore: null,
      latestScore: 5.4,
      improved: false,
    });

    expect(computeScoreDelta([], null)).toEqual({
      hasHistory: false,
      delta: 0,
      previousScore: null,
      latestScore: null,
      improved: false,
    });

    expect(computeScoreDelta(undefined, NaN)).toEqual({
      hasHistory: false,
      delta: 0,
      previousScore: null,
      latestScore: null,
      improved: false,
    });

    expect(computeScoreDelta([{ date: '2026-10-01', dnaScore: 'bad' }], 5.5)).toEqual({
      hasHistory: false,
      delta: 0,
      previousScore: null,
      latestScore: 5.5,
      improved: false,
    });
  });

  it('treats a single recorded combine session as Baseline Established (hasHistory: false, delta: 0, improved: false)', () => {
    expect(
      computeScoreDelta([{ date: '2026-10-15', dnaScore: 5.4 }], 5.4)
    ).toEqual({
      hasHistory: false,
      delta: 0,
      previousScore: null,
      latestScore: 5.4,
      improved: false,
    });
  });

  it('calculates positive +0.5 improvement across sessions (including out-of-order dates and nested metrics.dnaScore)', () => {
    expect(
      computeScoreDelta(
        [
          { date: '2026-09-10', dnaScore: 5.4 },
          { date: '2026-11-15', dnaScore: 5.9 },
        ],
        5.9
      )
    ).toEqual({
      hasHistory: true,
      delta: 0.5,
      previousScore: 5.4,
      latestScore: 5.9,
      improved: true,
    });

    expect(
      computeScoreDelta(
        [
          { date: '2026-11-15', metrics: { dnaScore: 6.2 } },
          { date: '2026-09-10', metrics: { dnaScore: 5.7 } },
        ],
        6.2
      )
    ).toEqual({
      hasHistory: true,
      delta: 0.5,
      previousScore: 5.7,
      latestScore: 6.2,
      improved: true,
    });
  });

  it('returns improved: false when there is no improvement (flat or declined)', () => {
    expect(
      computeScoreDelta(
        [
          { date: '2026-09-10', dnaScore: 5.8 },
          { date: '2026-11-15', dnaScore: 5.8 },
        ],
        5.8
      )
    ).toEqual({
      hasHistory: true,
      delta: 0,
      previousScore: 5.8,
      latestScore: 5.8,
      improved: false,
    });

    expect(
      computeScoreDelta(
        [
          { date: '2026-09-10', dnaScore: 6.0 },
          { date: '2026-11-15', dnaScore: 5.7 },
        ],
        5.7
      )
    ).toEqual({
      hasHistory: true,
      delta: -0.3,
      previousScore: 6.0,
      latestScore: 5.7,
      improved: false,
    });
  });
});

describe('Pass 2 Growth Helpers — computeNextMilestoneHint & RatingCard softening', () => {
  it('returns a concrete single-station coaching hint for a < 6.0 athlete across recorded stations', () => {
    const verifiedBelowSix = {
      primaryPos: 'WR',
      grade: 10,
      gradYear: 2028,
      isVerified: true,
      dnaScore: 5.6,
      metrics: {
        sprint: '5.88s',
        shuttle: '5.12s',
        lDrill: '8.20s',
        vertical: '17.5',
        broad: '75',
      },
    };
    const hint = computeNextMilestoneHint(verifiedBelowSix, 5.6);
    expect(hint).toMatch(
      /(Dropping \d+\.\d{2}s on your (40-yd dash|5-10-5|L-drill)|Adding \d+(\.\d)? in to your (vertical jump|broad jump))/i
    );
    expect(hint).toMatch(/Good tier/i);

    // Works for jump-only recorded stations too
    const jumpOnly = {
      primaryPos: 'WR',
      grade: 10,
      isVerified: true,
      dnaScore: 5.5,
      metrics: {
        vertical: '17.5',
      },
    };
    const jumpHint = computeNextMilestoneHint(jumpOnly, 5.5);
    expect(jumpHint).toMatch(/Adding \d+(\.\d)? in to your vertical jump moves you into the Good tier/i);
  });

  it('returns a realistic fastest-step hint for early developing athletes well below 6.0', () => {
    const earlyDeveloping = {
      primaryPos: 'QB',
      grade: 10,
      isVerified: true,
      dnaScore: 3.5,
      metrics: {
        sprint: '6.35s',
        shuttle: '5.60s',
        lDrill: '8.80s',
        vertical: '14',
        broad: '66',
      },
    };
    const earlyHint = computeNextMilestoneHint(earlyDeveloping, 3.5);
    expect(earlyHint).toMatch(/(Dropping|Adding)/i);
    expect(earlyHint).toMatch(/Good tier/i);
  });

  it('returns a clean fallback when no measurables are recorded yet and a top-tier message for Elite', () => {
    expect(
      computeNextMilestoneHint({ primaryPos: 'WR', grade: 10, metrics: {} }, 5.2)
    ).toMatch(/upcoming camp/i);
    expect(computeNextMilestoneHint(null, null)).toMatch(/upcoming camp/i);
    expect(
      computeNextMilestoneHint(
        { primaryPos: 'WR', grade: 10, dnaScore: 9.2, metrics: { sprint: '5.05s' } },
        9.2
      )
    ).toMatch(/Elite tier/i);
  });

  it('flags RatingCardGenerator data with isBelowSix & nextMilestoneHint for < 6.0 while preserving 6.0+ index behavior', () => {
    const belowSixCard = extractPublicCardData({
      name: 'Morgan Baseline',
      primaryPos: 'WR',
      grade: 10,
      gradYear: 2028,
      isVerified: true,
      dnaScore: 5.4,
      metrics: { sprint: '5.88s', shuttle: '5.12s', lDrill: '8.20s' },
    });
    expect(belowSixCard.isBelowSix).toBe(true);
    expect(belowSixCard.nextMilestoneHint).toMatch(/Good tier/i);

    const aboveSixCard = extractPublicCardData({
      name: 'Taylor Varsity',
      primaryPos: 'WR',
      grade: 10,
      gradYear: 2028,
      isVerified: true,
      dnaScore: 6.7,
      metrics: { sprint: '5.62s', shuttle: '4.97s', lDrill: '7.92s' },
    });
    expect(aboveSixCard.isBelowSix).toBe(false);
    expect(aboveSixCard.nextMilestoneHint).toBeNull();
    expect(aboveSixCard.benchmarkScore).toBe(67);
  });
});
