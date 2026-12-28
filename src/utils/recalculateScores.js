// src/utils/recalculateScores.js
// Admin batch recalculation helper for RushLine / DNA Score v2.2.
// Fetches the full unfiltered `players` collection (no `.where()` / `.orderBy()` filters),
// evaluates verified combine profiles and unverified/self-reported profiles explicitly,
// prevents `0.0` or `NaN` writes, isolates per-doc errors, and reports exact totals.

import { collection, doc, getDocs, updateDoc } from 'firebase/firestore';
import { calculateDNAScore, DNA_SCORE_VERSION } from './dnaScore';
import { calculateSelfReportedDNAScore } from './selfReportedMetrics';

export const RECALC_SKIP_REASONS = Object.freeze([
  'no_metrics',
  'missing_verified_metrics',
  'missing_position',
  'error',
]);

const parsePositiveScore = (raw) => {
  if (raw === null || raw === undefined || raw === '' || typeof raw === 'boolean') return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? Number(n.toFixed(1)) : null;
};

/**
 * Recalculates per-entry `combineHistory[].dnaScore` values under v2.2 so
 * `getBestEverMetrics()` and `leaderboardPreview.js` never stay pinned to a
 * higher stale v2.1 history entry score.
 */
function recalculateCombineHistoryEntries(player) {
  if (!Array.isArray(player?.combineHistory) || player.combineHistory.length === 0) {
    return { nextCombineHistory: null, changed: false };
  }

  let changed = false;
  const nextCombineHistory = player.combineHistory.map((entry) => {
    if (!entry || typeof entry !== 'object') return entry;
    const entryMetrics =
      entry.metrics && typeof entry.metrics === 'object' ? entry.metrics : null;
    if (!entryMetrics) return entry;

    const entryRes = calculateDNAScore({
      player: {
        primaryPos: player.primaryPos || player.pos,
        gradYear: player.gradYear,
        grade: player.grade,
        speedVerifications: entry.speedVerifications || player.speedVerifications,
        combineDate: entry.date,
        metrics: entryMetrics,
      },
      ...(player.grade !== undefined && player.grade !== null ? { grade: player.grade } : {}),
    });

    if (!Number.isFinite(entryRes.score) || entryRes.score <= 0) {
      return entry;
    }

    const prevEntryScore = parsePositiveScore(entry.dnaScore);
    if (prevEntryScore !== entryRes.score || entry.dnaScoreVersion !== DNA_SCORE_VERSION) {
      changed = true;
      return {
        ...entry,
        dnaScore: entryRes.score,
        dnaScoreVersion: DNA_SCORE_VERSION,
      };
    }

    return entry;
  });

  return { nextCombineHistory, changed };
}

/**
 * Evaluates a single athlete document for v2.2 recalculation without mutating Firestore.
 *
 * - Verified/combine athletes (`isVerified !== false` with scoreable verified combine
 *   metrics in `metrics`, `verifiedMetrics`, or `combineHistory`): recalculates official
 *   `dnaScore`, `dnaScoreVersion`, `dnaTier`, `divisionScale`, and per-entry `combineHistory`.
 * - Unverified / self-reported athletes: recalculates `unverifiedPreviewScore`,
 *   `unverifiedPreviewTier`, `unverifiedPreviewVersion`, and `divisionScale` using v2.2
 *   unverified penalties (+0.20s runs, -1.5 in Vertical, -3.0 in Broad), never touching
 *   official `dnaScore` or setting `isVerified: true`.
 * - Zero-metric or display-only (`mph` / splits only) athletes: skipped cleanly with
 *   never writing `0.0` or `NaN`.
 */
export function evaluatePlayerRecalculation(player, { cleanupPatch = {} } = {}) {
  const id = player?.id || '';
  const name = player?.name || 'Unnamed Athlete';
  const hasCleanup = cleanupPatch && Object.keys(cleanupPatch).length > 0;
  const hasExplicitPosition = Boolean(String(player?.primaryPos || player?.pos || '').trim());
  const defaultedPosition = !hasExplicitPosition;

  if (!player || typeof player !== 'object') {
    return {
      id,
      name,
      category: 'skipped',
      action: 'skip',
      reason: 'no_metrics',
      patch: null,
      previousScore: null,
      nextScore: null,
      scoreValueChanged: false,
      defaultedPosition: true,
    };
  }

  // Merge all verified combine sources (combineHistory + verifiedMetrics + metrics)
  // without letting empty strings in one source clobber populated values in another.
  const verifiedHistory = Array.isArray(player.combineHistory) ? [...player.combineHistory] : [];
  if (player.verifiedMetrics && typeof player.verifiedMetrics === 'object') {
    verifiedHistory.push({
      date: player.combineEvent?.date || player.combineDate || '',
      metrics: player.verifiedMetrics,
    });
  }

  const verifiedInput = {
    ...player,
    combineHistory: verifiedHistory,
    metrics: player.metrics && typeof player.metrics === 'object' ? player.metrics : {},
  };

  const verifiedResult = calculateDNAScore({
    player: verifiedInput,
    ...(player.grade !== undefined && player.grade !== null ? { grade: player.grade } : {}),
  });
  const hasValidVerifiedScore =
    Number.isFinite(verifiedResult.score) && verifiedResult.score > 0;

  // 1. Official Verified Combine Recalculation
  if (player.isVerified !== false && hasValidVerifiedScore) {
    const nextScore = verifiedResult.score;
    const nextTier = verifiedResult.tier;
    const nextDivision = verifiedResult.isMS ? 'MS' : 'HS';
    const prevScore = parsePositiveScore(player.dnaScore);
    const { nextCombineHistory, changed: historyChanged } = recalculateCombineHistoryEntries(player);

    const scoreValueChanged = prevScore !== nextScore;
    const metadataChanged =
      player.dnaTier !== nextTier ||
      player.divisionScale !== nextDivision ||
      player.dnaScoreVersion !== DNA_SCORE_VERSION ||
      historyChanged ||
      hasCleanup;

    if (!scoreValueChanged && !metadataChanged) {
      return {
        id,
        name,
        category: 'verified',
        action: 'unchanged',
        reason: null,
        patch: null,
        previousScore: prevScore,
        nextScore,
        scoreValueChanged: false,
        defaultedPosition,
      };
    }

    return {
      id,
      name,
      category: 'verified',
      action: 'update',
      reason: null,
      patch: {
        ...cleanupPatch,
        dnaScore: nextScore,
        dnaScoreVersion: DNA_SCORE_VERSION,
        dnaTier: nextTier,
        divisionScale: nextDivision,
        ...(historyChanged ? { combineHistory: nextCombineHistory } : {}),
      },
      previousScore: prevScore,
      nextScore,
      scoreValueChanged,
      defaultedPosition,
    };
  }

  // 2. Unverified / Self-Reported Preview Recalculation (never touches official `dnaScore` or `isVerified`)
  let selfResult = calculateSelfReportedDNAScore(player);
  let hasValidSelfScore =
    selfResult?.isUnverifiedPreview &&
    Number.isFinite(selfResult.score) &&
    selfResult.score > 0;

  // Fallback for explicitly unverified (`isVerified: false`) profiles whose metrics
  // were stored on `metrics` rather than `selfReportedMetrics`
  if (!hasValidSelfScore && player.isVerified === false && hasValidVerifiedScore) {
    const unverifiedLegacy = calculateDNAScore({
      player: verifiedInput,
      ...(player.grade !== undefined && player.grade !== null ? { grade: player.grade } : {}),
      timingMethod: 'hand',
      isHandTimed: true,
      isUnverified: true,
    });
    if (Number.isFinite(unverifiedLegacy.score) && unverifiedLegacy.score > 0) {
      selfResult = {
        ...unverifiedLegacy,
        isUnverifiedPreview: true,
      };
      hasValidSelfScore = true;
    }
  }

  if (hasValidSelfScore) {
    const nextScore = selfResult.score;
    const nextTier = selfResult.tier;
    const nextDivision = selfResult.isMS ? 'MS' : 'HS';
    const prevPreviewScore = parsePositiveScore(player.unverifiedPreviewScore);

    const scoreValueChanged = prevPreviewScore !== nextScore;
    const metadataChanged =
      player.unverifiedPreviewTier !== nextTier ||
      player.unverifiedPreviewVersion !== DNA_SCORE_VERSION ||
      player.divisionScale !== nextDivision ||
      hasCleanup;

    if (!scoreValueChanged && !metadataChanged) {
      return {
        id,
        name,
        category: 'self_reported',
        action: 'unchanged',
        reason: null,
        patch: null,
        previousScore: prevPreviewScore,
        nextScore,
        scoreValueChanged: false,
        defaultedPosition,
      };
    }

    return {
      id,
      name,
      category: 'self_reported',
      action: 'update',
      reason: null,
      patch: {
        ...cleanupPatch,
        unverifiedPreviewScore: nextScore,
        unverifiedPreviewTier: nextTier,
        unverifiedPreviewVersion: DNA_SCORE_VERSION,
        divisionScale: nextDivision,
      },
      previousScore: prevPreviewScore,
      nextScore,
      scoreValueChanged,
      defaultedPosition,
    };
  }

  // 3. No scoreable metrics (e.g. blank profile or display-only Max Speed / splits only).
  // Never write 0.0 or NaN.
  const skipReason =
    player.isVerified === true ? 'missing_verified_metrics' : 'no_metrics';

  return {
    id,
    name,
    category: 'skipped',
    action: 'skip',
    reason: skipReason,
    patch: null,
    previousScore: null,
    nextScore: null,
    scoreValueChanged: false,
    defaultedPosition,
  };
}

/**
 * Fetches the full unfiltered `players` collection (when `players` is not injected)
 * and recalculates all eligible athlete records under RushLine Score v2.2.
 *
 * Guarantees: `updatedCount + unchangedCount + skippedCount === totalFetched`.
 */
export async function recalculateAllPlayerScores({
  db = null,
  appId = '',
  players = null,
  dryRun = false,
  buildCleanupPatch = null,
  updatePlayerDoc = null,
  logger = console,
} = {}) {
  let allPlayers = Array.isArray(players) ? players : null;

  if (!allPlayers) {
    if (!db || !appId) {
      throw new Error('Firestore db and appId are required to fetch the full players collection.');
    }
    // Unfiltered full-collection read: zero .where() or .orderBy() clauses so docs
    // missing isVerified, isHidden, dnaScore, or primaryPos are never silently dropped.
    const snap = await getDocs(
      collection(db, 'artifacts', appId, 'public', 'data', 'players')
    );
    allPlayers = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  const summary = {
    scoreVersion: DNA_SCORE_VERSION,
    dryRun: Boolean(dryRun),
    totalFetched: allPlayers.length,
    updatedCount: 0,
    verifiedUpdated: 0,
    selfReportedUpdated: 0,
    scoreValueChangedCount: 0,
    metadataOnlyUpdatedCount: 0,
    unchangedCount: 0,
    verifiedUnchanged: 0,
    selfReportedUnchanged: 0,
    skippedCount: 0,
    skippedReasons: {
      no_metrics: 0,
      missing_verified_metrics: 0,
      missing_position: 0,
      error: 0,
    },
    defaultedPositionCount: 0,
    errors: [],
    details: [],
  };

  const writeDoc =
    updatePlayerDoc ||
    (async (playerId, patch) => {
      await updateDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'players', playerId),
        patch
      );
    });

  for (const player of allPlayers) {
    try {
      const cleanupPatch =
        typeof buildCleanupPatch === 'function' ? buildCleanupPatch(player) || {} : {};
      const evaluation = evaluatePlayerRecalculation(player, { cleanupPatch });

      if (evaluation.defaultedPosition && evaluation.action !== 'skip') {
        summary.defaultedPositionCount += 1;
      }

      if (evaluation.action === 'update') {
        if (!dryRun) {
          await writeDoc(evaluation.id, evaluation.patch);
        }
        summary.updatedCount += 1;
        if (evaluation.category === 'verified') {
          summary.verifiedUpdated += 1;
        } else if (evaluation.category === 'self_reported') {
          summary.selfReportedUpdated += 1;
        }
        if (evaluation.scoreValueChanged) {
          summary.scoreValueChangedCount += 1;
        } else {
          summary.metadataOnlyUpdatedCount += 1;
        }
      } else if (evaluation.action === 'unchanged') {
        summary.unchangedCount += 1;
        if (evaluation.category === 'verified') {
          summary.verifiedUnchanged += 1;
        } else if (evaluation.category === 'self_reported') {
          summary.selfReportedUnchanged += 1;
        }
      } else {
        summary.skippedCount += 1;
        const reasonKey = Object.prototype.hasOwnProperty.call(
          summary.skippedReasons,
          evaluation.reason
        )
          ? evaluation.reason
          : 'no_metrics';
        summary.skippedReasons[reasonKey] += 1;
      }

      summary.details.push({
        id: evaluation.id,
        name: evaluation.name,
        category: evaluation.category,
        action: evaluation.action,
        reason: evaluation.reason,
        previousScore: evaluation.previousScore,
        nextScore: evaluation.nextScore,
        scoreValueChanged: evaluation.scoreValueChanged,
        defaultedPosition: evaluation.defaultedPosition,
      });
    } catch (err) {
      summary.skippedCount += 1;
      summary.skippedReasons.error += 1;
      const errEntry = {
        id: player?.id || '',
        name: player?.name || 'Unnamed Athlete',
        code: err?.code || 'unknown',
        message: err?.message || String(err),
      };
      summary.errors.push(errEntry);
      summary.details.push({
        id: errEntry.id,
        name: errEntry.name,
        category: 'skipped',
        action: 'skip',
        reason: 'error',
        previousScore: null,
        nextScore: null,
        scoreValueChanged: false,
        defaultedPosition: false,
      });
      if (logger && typeof logger.error === 'function') {
        logger.error(
          `[RecalculateScores v${DNA_SCORE_VERSION}] Error updating ${errEntry.id}:`,
          errEntry.code,
          errEntry.message
        );
      }
    }
  }

  if (logger && typeof logger.info === 'function') {
    logger.info(`[RecalculateScores v${DNA_SCORE_VERSION}] Complete`, {
      dryRun: summary.dryRun,
      totalFetched: summary.totalFetched,
      updatedCount: summary.updatedCount,
      verifiedUpdated: summary.verifiedUpdated,
      selfReportedUpdated: summary.selfReportedUpdated,
      scoreValueChangedCount: summary.scoreValueChangedCount,
      metadataOnlyUpdatedCount: summary.metadataOnlyUpdatedCount,
      unchangedCount: summary.unchangedCount,
      verifiedUnchanged: summary.verifiedUnchanged,
      selfReportedUnchanged: summary.selfReportedUnchanged,
      skippedCount: summary.skippedCount,
      skippedReasons: summary.skippedReasons,
      defaultedPositionCount: summary.defaultedPositionCount,
    });
  }

  return summary;
}
