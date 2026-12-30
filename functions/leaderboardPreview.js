// functions/leaderboardPreview.js
// Pure aggregation & strict allow-list sanitizer for /artifacts/{appId}/public/data/public_leaderboard/preview.

const { assertSafeId } = require("./securityHelpers");
const { calculateDNAScore } = require("./dnaScoreServer");

const MIN_LEADERBOARD_SCORE = 6.0;
const MAX_PREVIEW_ENTRIES = 25;
const MAX_TOP_FIVE_ENTRIES = 5;

const PREVIEW_TOP_LEVEL_KEYS = Object.freeze([
  "totalActive",
  "verifiedCount",
  "gradYears",
  "updatedAt",
  "topFive",
  "topPerformers",
]);

const PREVIEW_ENTRY_KEYS = Object.freeze([
  "rank",
  "playerId",
  "displayName",
  "gradYear",
  "position",
  "state",
  "photoUrl",
  "overallRating",
  "isVerified",
  "verifiedEvent",
  "spotlightHonor",
]);

/**
 * Strict boolean normalization matching frontend src/config/verification.js.
 */
function isAthleteVerified(player) {
  return Boolean(player && player.isVerified === true);
}

/**
 * Resolve public score visibility matching frontend src/utils/scoreVisibility.js.
 * - Explicit `player.showPublicScore === true` -> true
 * - Explicit `player.showPublicScore === false` -> false
 * - Undefined / null -> defaults to `effectiveScore >= 6.0`
 */
function resolvePublicScoreVisibility(player, effectiveScore) {
  if (player && typeof player === "object") {
    if (player.showPublicScore === true) return true;
    if (player.showPublicScore === false) return false;
  }
  const num = parseRating(effectiveScore);
  return num !== null && num >= MIN_LEADERBOARD_SCORE;
}

/**
 * Parse a positive finite numeric rating or return null.
 */
function parseRating(raw) {
  if (raw === null || raw === undefined || raw === "" || typeof raw === "boolean") {
    return null;
  }
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Resolve an athlete's overall rating consistently with authenticated views
 * (max across top-level dnaScore, metrics/verifiedMetrics, and combine/event history,
 * with a v2.1 calculateDNAScore fallback for verified athletes whose stored dnaScore is missing/0).
 */
function extractOverallRating(player) {
  if (!player || typeof player !== "object") return 0;

  let best = null;
  const consider = (raw) => {
    const candidate = parseRating(raw);
    if (candidate !== null && (best === null || candidate > best)) {
      best = candidate;
    }
  };

  consider(player.dnaScore ?? player.overallRating ?? player.score);
  if (player.metrics && typeof player.metrics === "object") {
    consider(player.metrics.dnaScore ?? player.metrics.overallRating ?? player.metrics.score);
  }
  if (player.verifiedMetrics && typeof player.verifiedMetrics === "object") {
    consider(
      player.verifiedMetrics.dnaScore ??
        player.verifiedMetrics.overallRating ??
        player.verifiedMetrics.score
    );
  }

  for (const historyArr of [player.combineHistory, player.eventHistory, player.events]) {
    if (!Array.isArray(historyArr)) continue;
    for (const entry of historyArr) {
      if (!entry || typeof entry !== "object") continue;
      consider(entry.dnaScore ?? entry.overallRating ?? entry.score);
      if (entry.metrics && typeof entry.metrics === "object") {
        consider(entry.metrics.dnaScore ?? entry.metrics.overallRating ?? entry.metrics.score);
      }
    }
  }

  // Fallback for verified athletes with verified combine metrics on file but missing/0 stored dnaScore
  if (best === null && isAthleteVerified(player)) {
    const mergedVerifiedMetrics = {
      ...(player.metrics && typeof player.metrics === "object" ? player.metrics : {}),
      ...(player.verifiedMetrics && typeof player.verifiedMetrics === "object"
        ? player.verifiedMetrics
        : {}),
    };
    const recalc = calculateDNAScore({
      player: {
        ...player,
        metrics: mergedVerifiedMetrics,
      },
    });
    if (recalc && Number.isFinite(recalc.score) && recalc.score > 0) {
      best = recalc.score;
    }
  }

  return best !== null ? Number(best.toFixed(1)) : 0;
}

const PREVIEW_RELEVANT_FIELDS = Object.freeze([
  "name",
  "gradYear",
  "grade",
  "primaryPos",
  "state",
  "avatar",
  "photo",
  "dnaScore",
  "overallRating",
  "score",
  "metrics",
  "verifiedMetrics",
  "speedVerifications",
  "combineHistory",
  "eventHistory",
  "events",
  "isVerified",
  "verifiedEvent",
  "spotlightHonor",
  "combineEvent",
  "combineLocation",
  "combineDate",
  "isHidden",
  "profileHidden",
  "showPublicScore",
]);

const MAX_INLINE_DATA_URL_CHARS = 65000;

/**
 * Deterministic canonical JSON serialization for deep equality checks on preview-relevant fields.
 */
function stableSerialize(value) {
  if (value === null || value === undefined) return "null";
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item)).join(",")}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableSerialize(value[k])}`).join(",")}}`;
}

/**
 * Return true iff any preview-relevant field changed between beforeData and afterData.
 * Allows syncPublicLeaderboardPreview to short-circuit writes like view-count increments or GPA edits.
 */
function hasPreviewRelevantChange(beforeData, afterData) {
  if (!beforeData || !afterData) return true;
  for (const field of PREVIEW_RELEVANT_FIELDS) {
    if (stableSerialize(beforeData[field]) !== stableSerialize(afterData[field])) {
      return true;
    }
  }
  return false;
}

/**
 * Sanitize optional photo URL:
 * - Allows https: URLs ONLY (rejects http:, javascript:, etc.)
 * - Caps inline data:image/ base64 payloads at <= 65,000 chars so 5 entries cannot exceed Firestore's 1 MiB doc limit
 */
function sanitizePhotoUrl(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(trimmed)) {
    return trimmed.length <= MAX_INLINE_DATA_URL_CHARS ? trimmed : null;
  }
  if (trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Extract an optional verified event label (e.g. "Nov 2026 Combine") when verified.
 */
function extractVerifiedEvent(player) {
  if (!isAthleteVerified(player)) return null;

  if (typeof player.verifiedEvent === "string" && player.verifiedEvent.trim()) {
    return player.verifiedEvent.trim().slice(0, 120);
  }

  const location =
    (typeof player.combineEvent?.name === "string" && player.combineEvent.name.trim()) ||
    (typeof player.combineEvent?.location === "string" && player.combineEvent.location.trim()) ||
    (typeof player.combineLocation === "string" && player.combineLocation.trim()) ||
    "";

  const rawDate =
    (typeof player.combineEvent?.date === "string" && player.combineEvent.date.trim()) ||
    (typeof player.combineDate === "string" && player.combineDate.trim()) ||
    (Array.isArray(player.combineHistory) && player.combineHistory.length > 0
      ? String(player.combineHistory[player.combineHistory.length - 1]?.date || "").trim()
      : "");

  let formattedDate = "";
  if (rawDate) {
    const parsed = new Date(rawDate);
    if (!Number.isNaN(parsed.getTime())) {
      formattedDate = parsed.toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      });
    } else {
      formattedDate = rawDate.slice(0, 32);
    }
  }

  if (formattedDate && location) {
    if (location.toLowerCase().includes(formattedDate.toLowerCase())) {
      return location.slice(0, 120);
    }
    return `${formattedDate} \u2022 ${location}`.slice(0, 120);
  }

  const result = (location || formattedDate).trim();
  return result ? result.slice(0, 120) : null;
}

/**
 * Strictly sanitize optional admin-awarded spotlightHonor to public-safe { label, reason, awardedAt } only.
 * Strips any unknown/extra keys and returns null if missing or invalid.
 */
function sanitizeSpotlightHonor(rawHonor) {
  if (!rawHonor || typeof rawHonor !== "object" || Array.isArray(rawHonor)) {
    return null;
  }
  const label = typeof rawHonor.label === "string" ? rawHonor.label.trim().slice(0, 80) : "";
  if (!label) return null;

  const reason =
    typeof rawHonor.reason === "string" && rawHonor.reason.trim()
      ? rawHonor.reason.trim().slice(0, 160)
      : null;

  let awardedAt = null;
  const rawDate = rawHonor.awardedAt;
  if (typeof rawDate === "string" && rawDate.trim()) {
    awardedAt = rawDate.trim().slice(0, 40);
  } else if (typeof rawDate === "number" && Number.isFinite(rawDate)) {
    awardedAt = rawDate;
  } else if (rawDate && typeof rawDate === "object" && typeof rawDate.toDate === "function") {
    const d = rawDate.toDate();
    if (d instanceof Date && !Number.isNaN(d.getTime())) {
      awardedAt = d.toISOString();
    }
  }

  return { label, reason, awardedAt };
}

/**
 * Parse a valid 4-digit graduation year (2020-2040) or return null.
 */
function normalizeGradYear(raw) {
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 2020 || num > 2040) return null;
  return num;
}

/**
 * Pure aggregation & strict allow-list sanitizer for public_leaderboard/preview.
 * Accepts an array of raw player records ({ id / playerId, ...data }).
 * Scopes public Top Performers strictly to verified athletes (isVerified === true),
 * !isHidden, !profileHidden, overallRating >= 6.0, and resolved public score visibility === true,
 * sorted descending and capped at Top 25 (with topFive as the first 5 entries).
 * Strips all PII, combine splits, drill sub-scores, scoutNotes, and ineligible athletes.
 */
function buildLeaderboardPreview(rawPlayers = [], { now = new Date() } = {}) {
  const list = Array.isArray(rawPlayers) ? rawPlayers : [];
  let totalActive = 0;
  const eligibleTopPerformers = [];
  const gradYearSet = new Set();
  let verifiedCount = 0;

  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    if (raw.isHidden === true || raw.profileHidden === true) continue;

    const playerId = String(raw.id ?? raw.playerId ?? "").trim();
    if (!playerId) continue;

    totalActive += 1;

    const displayName =
      typeof raw.name === "string" && raw.name.trim()
        ? raw.name.trim().slice(0, 120)
        : "Athlete";
    const gradYear = normalizeGradYear(raw.gradYear);
    if (gradYear !== null) {
      gradYearSet.add(gradYear);
    }

    const overallRating = extractOverallRating(raw);
    const isVerified = isAthleteVerified(raw);

    if (isVerified) {
      verifiedCount += 1;
    }

    // Top Performers public leaderboard eligibility:
    // 1) Strictly RushLine Verified (isVerified === true)
    // 2) RushLine Score >= 6.0
    // 3) Public score visibility resolved to true (excludes showPublicScore === false)
    if (
      !isVerified ||
      overallRating < MIN_LEADERBOARD_SCORE ||
      !resolvePublicScoreVisibility(raw, overallRating)
    ) {
      continue;
    }

    const position =
      typeof raw.primaryPos === "string" && raw.primaryPos.trim()
        ? raw.primaryPos.trim().slice(0, 30)
        : "ATH";
    const state =
      typeof raw.state === "string" && raw.state.trim()
        ? raw.state.trim().toUpperCase().slice(0, 20)
        : "";
    const photoUrl = sanitizePhotoUrl(raw.avatar || raw.photo || null);
    const verifiedEvent = extractVerifiedEvent(raw);
    const spotlightHonor = sanitizeSpotlightHonor(raw.spotlightHonor);

    eligibleTopPerformers.push({
      playerId,
      displayName,
      gradYear,
      position,
      state,
      photoUrl,
      overallRating,
      isVerified,
      verifiedEvent,
      spotlightHonor,
    });
  }

  // Sort identically to Top Performers leaderboard:
  // 1) overallRating desc, 2) displayName asc, 3) playerId asc
  eligibleTopPerformers.sort((a, b) => {
    if (b.overallRating !== a.overallRating) {
      return b.overallRating - a.overallRating;
    }
    const nameDiff = a.displayName.localeCompare(b.displayName, "en", { sensitivity: "base" });
    if (nameDiff !== 0) return nameDiff;
    return a.playerId.localeCompare(b.playerId);
  });

  // Strict allow-list output (max 25 entries, 11 exact keys each)
  const topPerformers = eligibleTopPerformers
    .slice(0, MAX_PREVIEW_ENTRIES)
    .map((entry, idx) => ({
      rank: idx + 1,
      playerId: entry.playerId,
      displayName: entry.displayName,
      gradYear: entry.gradYear,
      position: entry.position,
      state: entry.state,
      photoUrl: entry.photoUrl,
      overallRating: entry.overallRating,
      isVerified: entry.isVerified,
      verifiedEvent: entry.verifiedEvent,
      spotlightHonor: entry.spotlightHonor,
    }));

  const topFive = topPerformers.slice(0, MAX_TOP_FIVE_ENTRIES);

  const gradYears = Array.from(gradYearSet).sort((a, b) => a - b);
  const updatedAt =
    now instanceof Date && !Number.isNaN(now.getTime())
      ? now.toISOString()
      : new Date().toISOString();

  return {
    totalActive,
    verifiedCount,
    gradYears,
    updatedAt,
    topFive,
    topPerformers,
  };
}

/**
 * Recompute and write /artifacts/{appId}/public/data/public_leaderboard/preview from /players.
 */
async function syncLeaderboardPreviewForApp(db, rawAppId, { now = new Date() } = {}) {
  const cleanAppId = assertSafeId(rawAppId, "appId");
  const playersSnap = await db
    .collection(`artifacts/${cleanAppId}/public/data/players`)
    .get();

  const rawPlayers = playersSnap.docs.map((docSnap) => ({
    id: docSnap.id,
    ...docSnap.data(),
  }));

  const preview = buildLeaderboardPreview(rawPlayers, { now });

  await db
    .doc(`artifacts/${cleanAppId}/public/data/public_leaderboard/preview`)
    .set(preview);

  return preview;
}

module.exports = {
  MIN_LEADERBOARD_SCORE,
  MAX_PREVIEW_ENTRIES,
  MAX_TOP_FIVE_ENTRIES,
  MAX_INLINE_DATA_URL_CHARS,
  PREVIEW_TOP_LEVEL_KEYS,
  PREVIEW_ENTRY_KEYS,
  PREVIEW_RELEVANT_FIELDS,
  isAthleteVerified,
  resolvePublicScoreVisibility,
  hasPreviewRelevantChange,
  sanitizePhotoUrl,
  extractOverallRating,
  extractVerifiedEvent,
  sanitizeSpotlightHonor,
  buildLeaderboardPreview,
  syncLeaderboardPreviewForApp,
};
