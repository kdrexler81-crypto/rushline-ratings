// tests/scoreVisibility.test.js
import { describe, it, expect } from 'vitest';
import {
  PUBLIC_LEADERBOARD_MIN_SCORE,
  PUBLIC_LEADERBOARD_MAX_ENTRIES,
  VERIFIED_BASELINE_LABEL,
  ATHLETE_SUBMITTED_LABEL,
  resolvePublicScoreVisibility,
  getHiddenPublicScoreLabel,
} from '../src/utils/scoreVisibility';
import { resolvePublicScoreVisibility as resolveFromBenchmarks } from '../src/utils/ratingBenchmarks';

describe('resolvePublicScoreVisibility (Pass 1 public score visibility)', () => {
  it('exports the locked 6.0 threshold and Top 25 cap constants and re-exports from ratingBenchmarks', () => {
    expect(PUBLIC_LEADERBOARD_MIN_SCORE).toBe(6.0);
    expect(PUBLIC_LEADERBOARD_MAX_ENTRIES).toBe(25);
    expect(resolveFromBenchmarks).toBe(resolvePublicScoreVisibility);
  });

  it('defaults to false when showPublicScore is undefined/null and effectiveScore < 6.0', () => {
    expect(resolvePublicScoreVisibility({}, 5.9)).toBe(false);
    expect(resolvePublicScoreVisibility({ showPublicScore: undefined }, 5.4)).toBe(false);
    expect(resolvePublicScoreVisibility({ showPublicScore: null }, 4.2)).toBe(false);
    expect(resolvePublicScoreVisibility({}, 0)).toBe(false);
    expect(resolvePublicScoreVisibility({}, null)).toBe(false);
    expect(resolvePublicScoreVisibility({}, undefined)).toBe(false);
    expect(resolvePublicScoreVisibility({}, '')).toBe(false);
    expect(resolvePublicScoreVisibility({}, NaN)).toBe(false);
    expect(resolvePublicScoreVisibility(null, 5.5)).toBe(false);
  });

  it('defaults to true when showPublicScore is undefined/null and effectiveScore >= 6.0', () => {
    expect(resolvePublicScoreVisibility({}, 6.0)).toBe(true);
    expect(resolvePublicScoreVisibility({ showPublicScore: undefined }, 6.0)).toBe(true);
    expect(resolvePublicScoreVisibility({ showPublicScore: null }, 7.8)).toBe(true);
    expect(resolvePublicScoreVisibility({}, '8.4')).toBe(true);
    expect(resolvePublicScoreVisibility(null, 6.0)).toBe(true);
  });

  it('honors explicit boolean showPublicScore overrides regardless of score', () => {
    // Explicit true overrides < 6.0 default
    expect(resolvePublicScoreVisibility({ showPublicScore: true }, 5.2)).toBe(true);
    expect(resolvePublicScoreVisibility({ showPublicScore: true }, 0)).toBe(true);
    expect(resolvePublicScoreVisibility({ showPublicScore: true }, null)).toBe(true);

    // Explicit false overrides >= 6.0 default
    expect(resolvePublicScoreVisibility({ showPublicScore: false }, 9.4)).toBe(false);
    expect(resolvePublicScoreVisibility({ showPublicScore: false }, 6.0)).toBe(false);
  });

  it('ignores non-boolean showPublicScore values and falls back to the 6.0 threshold', () => {
    expect(resolvePublicScoreVisibility({ showPublicScore: 'true' }, 5.5)).toBe(false);
    expect(resolvePublicScoreVisibility({ showPublicScore: 'false' }, 7.5)).toBe(true);
    expect(resolvePublicScoreVisibility({ showPublicScore: 1 }, 5.0)).toBe(false);
    expect(resolvePublicScoreVisibility({ showPublicScore: 0 }, 8.0)).toBe(true);
  });

  it('returns plainspoken hidden-score labels for verified vs unverified athletes', () => {
    expect(getHiddenPublicScoreLabel({ isVerified: true })).toBe(VERIFIED_BASELINE_LABEL);
    expect(getHiddenPublicScoreLabel({ isVerified: false })).toBe(ATHLETE_SUBMITTED_LABEL);
    expect(getHiddenPublicScoreLabel({})).toBe(ATHLETE_SUBMITTED_LABEL);
  });
});
