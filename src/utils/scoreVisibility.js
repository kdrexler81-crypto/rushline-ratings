// src/utils/scoreVisibility.js
// Pure, deterministic visibility helper separating college-coach data accuracy
// from public numeric score visibility without touching dnaScore.js math.

import { isAthleteVerified } from '../config/verification';

export const PUBLIC_LEADERBOARD_MIN_SCORE = 6.0;
export const PUBLIC_LEADERBOARD_MAX_ENTRIES = 25;

export const VERIFIED_BASELINE_LABEL = 'RushLine Verified — Baseline Recorded';
export const ATHLETE_SUBMITTED_LABEL = 'Athlete Submitted';

function parseEffectiveScore(raw) {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') {
    return 0;
  }
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

/**
 * Resolves whether an athlete's numeric RushLine Score should be visible publicly.
 * - Explicit `player.showPublicScore === true` -> true
 * - Explicit `player.showPublicScore === false` -> false
 * - Undefined / null (legacy or untouched docs) -> defaults to `effectiveScore >= 6.0`
 */
export function resolvePublicScoreVisibility(player, effectiveScore) {
  if (player && typeof player === 'object') {
    if (player.showPublicScore === true) return true;
    if (player.showPublicScore === false) return false;
  }
  const numericScore = parseEffectiveScore(effectiveScore);
  return numericScore >= PUBLIC_LEADERBOARD_MIN_SCORE;
}

/**
 * Returns the plainspoken public status label shown instead of a hidden numeric score.
 */
export function getHiddenPublicScoreLabel(player) {
  return isAthleteVerified(player) ? VERIFIED_BASELINE_LABEL : ATHLETE_SUBMITTED_LABEL;
}
