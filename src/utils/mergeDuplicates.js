// src/utils/mergeDuplicates.js
// Pure client-side helpers for auto-detecting likely duplicate athlete profiles
// and computing live side-by-side merge previews in AdminMergeProfilesCard.

import { calculateDNAScore } from './dnaScore';
import { normalizeComparableName, mergeBestVerifiedMetricsForCsv } from './clinicCsv';

function levenshteinDistance(a, b) {
  if (a === b) return 0;
  if (!a) return b.length;
  if (!b) return a.length;
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 3;

  const prev = new Array(n + 1);
  const curr = new Array(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;

  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > 2) return 3;
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j];
  }
  return prev[n];
}

function getLastName(normalizedName) {
  const parts = normalizedName.split(' ').filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 1] : '';
}

function getFirstName(normalizedName) {
  const parts = normalizedName.split(' ').filter(Boolean);
  return parts.length >= 1 ? parts[0] : '';
}

function scorePrimaryPriority(player) {
  let weight = 0;
  if (player.guardianUid || player.athleteUid || player.ownerUid) weight += 100;
  if (player.isVerified === true) weight += 40;
  if (Number(player.dnaScore) > 0) weight += 10;
  if (player._guardianEmail) weight += 5;
  if (player._athleteEmail) weight += 2;
  return weight;
}

/**
 * Scan loaded players and return likely duplicate pairs with human-readable match reasons
 * and recommended Primary (Keep) vs Duplicate (Remove) ordering.
 */
export function findLikelyDuplicatePairs(players = [], playerPiiById = {}, excludedIds = new Set()) {
  const list = (Array.isArray(players) ? players : [])
    .filter((p) => p && p.id && !excludedIds.has(p.id) && !p.mergedIntoId)
    .map((p) => {
      const pii = playerPiiById?.[p.id] || {};
      const normName = normalizeComparableName(p.name);
      return {
        ...p,
        _normName: normName,
        _firstName: getFirstName(normName),
        _lastName: getLastName(normName),
        _city: normalizeComparableName(p.city),
        _gradYear: Number(p.gradYear) || null,
        _athleteEmail: String(pii.athleteEmail || '').trim().toLowerCase(),
        _guardianEmail: String(pii.guardianEmail || pii.parentEmail || '').trim().toLowerCase(),
      };
    });

  const pairs = [];

  for (let i = 0; i < list.length; i += 1) {
    const a = list[i];
    for (let j = i + 1; j < list.length; j += 1) {
      const b = list[j];
      const reasons = [];

      // 1. Same normalized athleteEmail
      if (a._athleteEmail && b._athleteEmail && a._athleteEmail === b._athleteEmail) {
        reasons.push('Same Athlete Email');
      }

      // 2. Exact normalized name match
      const exactName = Boolean(a._normName && b._normName && a._normName === b._normName);
      if (exactName) {
        reasons.push('Exact Name Match');
      } else if (
        a._normName &&
        b._normName &&
        a._lastName &&
        a._lastName === b._lastName &&
        a._firstName &&
        b._firstName &&
        levenshteinDistance(a._firstName, b._firstName) <= 2
      ) {
        reasons.push('Fuzzy Name Match');
      }

      // 3. Same normalized parentEmail (only flag when names or gradYear also align, to reduce sibling noise)
      if (
        a._guardianEmail &&
        b._guardianEmail &&
        a._guardianEmail === b._guardianEmail &&
        (exactName ||
          reasons.includes('Fuzzy Name Match') ||
          (a._gradYear && b._gradYear && a._gradYear === b._gradYear && a._firstName[0] === b._firstName[0]))
      ) {
        reasons.push('Same Parent Email');
      }

      // 4. Matching last name + grad year + city
      if (
        !exactName &&
        a._lastName &&
        b._lastName &&
        a._lastName === b._lastName &&
        a._gradYear &&
        b._gradYear &&
        a._gradYear === b._gradYear &&
        a._city &&
        b._city &&
        a._city === b._city
      ) {
        reasons.push('Last Name + Grad Year + City');
      }

      if (reasons.length === 0) continue;

      const aPriority = scorePrimaryPriority(a);
      const bPriority = scorePrimaryPriority(b);
      const primary = aPriority >= bPriority ? a : b;
      const duplicate = aPriority >= bPriority ? b : a;

      pairs.push({
        key: `${primary.id}::${duplicate.id}`,
        primary,
        duplicate,
        reasons,
        confidence:
          reasons.includes('Same Athlete Email') || reasons.includes('Exact Name Match')
            ? 'high'
            : 'medium',
      });
    }
  }

  return pairs.sort((x, y) => {
    if (x.confidence !== y.confidence) return x.confidence === 'high' ? -1 : 1;
    return y.reasons.length - x.reasons.length;
  });
}

/**
 * Compute live side-by-side merged preview values (metrics, verification, account links,
 * emails, and projected RushLine Score v2.2) before committing adminMergeAthleteRecords.
 */
export function buildMergePreviewState(targetPlayer, sourcePlayer, overrides = {}) {
  if (!targetPlayer || !sourcePlayer) return null;

  const targetIsVerified = targetPlayer.isVerified === true;
  const sourceIsVerified = sourcePlayer.isVerified === true;
  const mergedIsVerified = targetIsVerified || sourceIsVerified;

  let mergedMetrics = {};
  if (targetIsVerified && sourceIsVerified) {
    mergedMetrics = mergeBestVerifiedMetricsForCsv(targetPlayer.metrics, sourcePlayer.metrics);
  } else if (sourceIsVerified) {
    mergedMetrics = { ...(sourcePlayer.metrics || {}) };
  } else if (targetIsVerified) {
    mergedMetrics = { ...(targetPlayer.metrics || {}) };
  } else {
    mergedMetrics = { ...(sourcePlayer.selfReportedMetrics || {}), ...(targetPlayer.selfReportedMetrics || {}) };
  }

  const effectivePos =
    String(overrides.primaryPos || targetPlayer.primaryPos || sourcePlayer.primaryPos || 'ATH')
      .trim()
      .toUpperCase();
  const effectiveGradYear =
    overrides.gradYear && !Number.isNaN(Number(overrides.gradYear))
      ? Number(overrides.gradYear)
      : targetPlayer.gradYear ?? sourcePlayer.gradYear ?? null;

  const scoreRes = mergedIsVerified
    ? calculateDNAScore({
        player: {
          primaryPos: effectivePos,
          gradYear: effectiveGradYear || undefined,
          grade: targetPlayer.grade ?? sourcePlayer.grade,
          metrics: mergedMetrics,
          speedVerifications: { sprint: 'laser', shuttle: 'laser', lDrill: 'laser' },
        },
        timingMethod: 'laser',
      })
    : null;

  const mergedGuardianEmail =
    targetPlayer._guardianEmail || sourcePlayer._guardianEmail || '';
  const mergedAthleteEmail =
    targetPlayer._athleteEmail || sourcePlayer._athleteEmail || '';
  const hasClaimedAccount = Boolean(
    targetPlayer.guardianUid ||
      targetPlayer.athleteUid ||
      targetPlayer.ownerUid ||
      sourcePlayer.guardianUid ||
      sourcePlayer.athleteUid ||
      sourcePlayer.ownerUid
  );

  return {
    isVerified: mergedIsVerified,
    hasClaimedAccount,
    mergedMetrics,
    projectedScore: scoreRes?.score > 0 ? scoreRes.score : null,
    projectedTier: scoreRes?.score > 0 ? scoreRes.tier : null,
    mergedGuardianEmail,
    mergedAthleteEmail,
    parentLinkPending: !mergedGuardianEmail,
  };
}
