// functions/clinicVerificationHelpers.js
// Pure server-side helpers for clinic access code verification, cohort outlier detection,
// PII-free audit log serialization, and plainspoken Resend merge confirmation emails.

const crypto = require("node:crypto");
const { HttpsError } = require("firebase-functions/v2/https");
const {
  escapeHtml,
  sanitizeEmailSubject,
  validateEmailInput,
} = require("./securityHelpers");
const {
  extractMetricsFromPlayer,
} = require("./dnaScoreServer");

const CLINIC_CODE_MIN_LEN = 8;
const CLINIC_CODE_MAX_LEN = 24;

// Rate limit caps for clinic access code linking
const CLINIC_LINK_MAX_FAILED_15M = 5;
const CLINIC_LINK_FAILED_WINDOW_MS = 15 * 60 * 1000;
const CLINIC_LINK_MAX_TOTAL_24H = 10;
const CLINIC_LINK_TOTAL_WINDOW_MS = 24 * 60 * 60 * 1000;

// Default cohort clinic-verified distributions (mean & stdDev) used for silent anomaly flagging
// Never exposed to clients.
const DEFAULT_COHORT_DISTRIBUTION = Object.freeze({
  forty:     { mean: 5.85, stdDev: 0.35, maxSelfDiff: 0.45 },
  shuttle:   { mean: 5.20, stdDev: 0.28, maxSelfDiff: 0.35 },
  threeCone: { mean: 8.25, stdDev: 0.40, maxSelfDiff: 0.55 },
  flagPull:  { mean: 60,   stdDev: 14,   maxSelfDiff: 25 },
  catching:  { mean: 80,   stdDev: 10,   maxSelfDiff: 20 },
  throwing:  { mean: 66,   stdDev: 12,   maxSelfDiff: 22 },
});

const ANOMALY_Z_THRESHOLD = 2.75;

/**
 * Compute full lowercase SHA-256 hex digest of a UTF-8 string.
 */
function sha256Hex(value) {
  return crypto
    .createHash("sha256")
    .update(String(value ?? ""), "utf8")
    .digest("hex");
}

/**
 * Hash a normalized clinic access code using the server CLINIC_CODE_PEPPER secret.
 */
function hashClinicCode(normalizedCode, pepper) {
  if (typeof pepper !== "string" || !pepper.trim()) {
    throw new HttpsError("internal", "Verification service is temporarily unavailable.");
  }
  return crypto
    .createHash("sha256")
    .update(`${pepper.trim()}:${normalizedCode}`, "utf8")
    .digest("hex");
}

/**
 * Validate and normalize a clinic access code (8-24 chars).
 * Rejects invalid formats with the uniform invalid-argument error to avoid enumeration/oracle leakage.
 */
function normalizeClinicAccessCode(rawCode) {
  if (typeof rawCode !== "string") {
    throw new HttpsError("invalid-argument", "Invalid or expired code.");
  }
  const normalized = rawCode.trim().toUpperCase();
  if (
    normalized.length < CLINIC_CODE_MIN_LEN ||
    normalized.length > CLINIC_CODE_MAX_LEN ||
    !/^[A-Z0-9-]+$/.test(normalized)
  ) {
    throw new HttpsError("invalid-argument", "Invalid or expired code.");
  }
  return normalized;
}

/**
 * Resolve Firestore Timestamp, epoch milliseconds, or ISO string to epoch ms (or null).
 */
function toEpochMillis(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (typeof raw === "object" && typeof raw.toMillis === "function") {
    const ms = raw.toMillis();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof raw === "object" && typeof raw._seconds === "number") {
    return raw._seconds * 1000;
  }
  if (typeof raw === "string" && raw.trim()) {
    const ms = Date.parse(raw);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

/**
 * Check whether the caller owns the athlete profile (supports ownerUid, athleteUid, and guardianUid).
 * Strict IDOR guard: never relies on unverified email matching.
 */
function isStrictPlayerRecordOwner(uid, playerData) {
  if (typeof uid !== "string" || !uid.trim() || !playerData || typeof playerData !== "object") {
    return false;
  }
  if (typeof playerData.ownerUid === "string" && playerData.ownerUid.trim() !== "") {
    return playerData.ownerUid === uid;
  }
  return (
    (typeof playerData.athleteUid === "string" && playerData.athleteUid === uid) ||
    (typeof playerData.guardianUid === "string" && playerData.guardianUid === uid)
  );
}

/**
 * Compare self-reported metrics against clinic-verified metrics and cohort distribution.
 * Flags statistical outliers or large self-reported discrepancies for AdminPanel review
 * without exposing thresholds to the client.
 */
function detectMetricAnomalies({
  selfReportedMetrics = {},
  verifiedMetrics = {},
  cohortDistribution = null,
} = {}) {
  const selfNums = extractMetricsFromPlayer({ metrics: selfReportedMetrics || {} });
  const verifiedNums = extractMetricsFromPlayer({ metrics: verifiedMetrics || {} });
  const dist =
    cohortDistribution && typeof cohortDistribution === "object"
      ? cohortDistribution
      : DEFAULT_COHORT_DISTRIBUTION;

  const flaggedMetrics = [];
  const reasons = [];

  for (const metricKey of Object.keys(DEFAULT_COHORT_DISTRIBUTION)) {
    const defaultStats = DEFAULT_COHORT_DISTRIBUTION[metricKey];
    const customStats = dist[metricKey] && typeof dist[metricKey] === "object" ? dist[metricKey] : {};
    const mean = Number.isFinite(Number(customStats.mean)) ? Number(customStats.mean) : defaultStats.mean;
    const stdDev =
      Number.isFinite(Number(customStats.stdDev)) && Number(customStats.stdDev) > 0
        ? Number(customStats.stdDev)
        : defaultStats.stdDev;
    const maxSelfDiff =
      Number.isFinite(Number(customStats.maxSelfDiff)) && Number(customStats.maxSelfDiff) > 0
        ? Number(customStats.maxSelfDiff)
        : defaultStats.maxSelfDiff;

    const selfVal = selfNums[metricKey];
    const verVal = verifiedNums[metricKey];

    // 1. Check self-reported metric against cohort clinic-verified distribution
    if (typeof selfVal === "number" && Number.isFinite(selfVal)) {
      const zScore = Math.abs(selfVal - mean) / stdDev;
      if (zScore >= ANOMALY_Z_THRESHOLD) {
        if (!flaggedMetrics.includes(metricKey)) flaggedMetrics.push(metricKey);
        reasons.push(`self_${metricKey}_cohort_outlier`);
      }
    }

    // 2. Check large discrepancy between self-reported and laser/clinic verified mark
    if (
      typeof selfVal === "number" &&
      Number.isFinite(selfVal) &&
      typeof verVal === "number" &&
      Number.isFinite(verVal)
    ) {
      if (Math.abs(selfVal - verVal) >= maxSelfDiff) {
        if (!flaggedMetrics.includes(metricKey)) flaggedMetrics.push(metricKey);
        reasons.push(`self_vs_verified_${metricKey}_delta`);
      }
    }
  }

  return {
    isAnomaly: flaggedMetrics.length > 0,
    flaggedMetrics,
    reasons,
  };
}

/**
 * Sanitize verified metrics map for public player doc storage (strictly drops any PII keys).
 */
function sanitizeVerifiedMetricsMap(rawMetrics) {
  if (!rawMetrics || typeof rawMetrics !== "object" || Array.isArray(rawMetrics)) {
    return {};
  }
  const allowedMetricKeys = [
    "sprint",
    "forty",
    "fortyYd",
    "shuttle",
    "proShuttle",
    "lDrill",
    "threeCone",
    "flag",
    "flagPull",
    "catching",
    "throwing",
    "mph",
    "maxSpeed",
    "fly10m",
    "broadJump",
    "vertical",
    "date",
  ];
  const out = {};
  for (const key of allowedMetricKeys) {
    if (rawMetrics[key] === undefined || rawMetrics[key] === null) continue;
    const val = rawMetrics[key];
    if (typeof val === "number" && Number.isFinite(val)) {
      out[key] = val;
    } else if (typeof val === "string" && val.trim().length <= 40) {
      out[key] = val.trim();
    }
  }
  return out;
}

/**
 * Build a PII-free metadata snapshot of a player document for auditLogs.
 * Never includes emails, phone numbers, addresses, guardianName, or accessCodes.
 */
function buildSanitizedPlayerAuditMeta(playerData = {}) {
  const data = playerData && typeof playerData === "object" ? playerData : {};
  return {
    isVerified: data.isVerified === true,
    isHidden: data.isHidden === true,
    dnaScore: typeof data.dnaScore === "number" ? data.dnaScore : null,
    dnaScoreVersion: typeof data.dnaScoreVersion === "string" ? data.dnaScoreVersion : null,
    clinicCohortId: typeof data.clinicCohortId === "string" ? data.clinicCohortId : null,
    mergedIntoId: typeof data.mergedIntoId === "string" ? data.mergedIntoId : null,
    mergedAt: typeof data.mergedAt === "number" ? data.mergedAt : null,
    mergeAnomalyFlag: data.mergeAnomalyFlag === true,
    gradYear: data.gradYear ?? null,
    primaryPos: typeof data.primaryPos === "string" ? data.primaryPos : null,
    hasOwnerUid: Boolean(typeof data.ownerUid === "string" && data.ownerUid.trim()),
    hasAthleteUid: Boolean(typeof data.athleteUid === "string" && data.athleteUid.trim()),
    hasGuardianUid: Boolean(typeof data.guardianUid === "string" && data.guardianUid.trim()),
  };
}

/**
 * Build a plainspoken, light-theme, coach-to-parent Resend confirmation email
 * sent after an Admin merges a duplicate athlete profile into the canonical verified record.
 */
function buildMergeConfirmationEmailPayload({ email, athleteName, targetPlayerId }) {
  const normalizedEmail = validateEmailInput(email);
  if (!normalizedEmail) {
    throw new HttpsError("invalid-argument", "A valid recipient email is required.");
  }

  const cleanAthleteName = String(athleteName || "your athlete")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, 120);
  const safeAthleteName = escapeHtml(cleanAthleteName);
  const safeProfileUrl = `https://www.rushlineratings.com/athlete/${encodeURIComponent(
    String(targetPlayerId || "").trim()
  )}`;

  const subject = sanitizeEmailSubject(
    `Profile Update: ${cleanAthleteName}'s Verified RushLine Profile Is Ready`
  );

  const html = `<!doctype html>
<html lang="en">
  <body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0A192F;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 560px; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
            <tr>
              <td style="padding: 24px 28px; border-bottom: 1px solid #e2e8f0; background-color: #ffffff;">
                <p style="margin: 0 0 4px 0; font-size: 11px; font-weight: 700; letter-spacing: 0.1em; color: #007A99; text-transform: uppercase;">RushLine Ratings</p>
                <h1 style="margin: 0; font-size: 20px; line-height: 1.3; font-weight: 700; color: #0A192F;">Duplicate Profiles Combined</h1>
              </td>
            </tr>
            <tr>
              <td style="padding: 24px 28px;">
                <p style="margin: 0 0 14px 0; font-size: 14px; line-height: 1.6; color: #334155;">Hi there,</p>
                <p style="margin: 0 0 14px 0; font-size: 14px; line-height: 1.6; color: #334155;">Our coaching staff finished combining duplicate profiles for <strong>${safeAthleteName}</strong> into one single RushLine Verified profile.</p>
                <p style="margin: 0 0 20px 0; font-size: 14px; line-height: 1.6; color: #334155;">Your official clinic times, verified rating, and account access are all connected to one record now, and the extra duplicate listing has been hidden from the leaderboard.</p>
                <p style="margin: 0 0 22px 0;">
                  <a href="${safeProfileUrl}" style="display: inline-block; background-color: #007A99; color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 700; padding: 12px 20px; border-radius: 8px;">View Verified Profile</a>
                </p>
                <p style="margin: 0; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 12px; line-height: 1.6; color: #64748b;">
                  If anything looks off or you have questions, just reply to this email or write to <a href="mailto:support@rushlineratings.com" style="color: #007A99; font-weight: 600; text-decoration: none;">support@rushlineratings.com</a>.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    "Hi there,",
    "",
    `Our coaching staff finished combining duplicate profiles for ${cleanAthleteName} into one single RushLine Verified profile.`,
    "",
    "Your official clinic times, verified rating, and account access are all connected to one record now, and the extra duplicate listing has been hidden from the leaderboard.",
    "",
    `View Verified Profile: ${safeProfileUrl}`,
    "",
    "If anything looks off or you have questions, email support@rushlineratings.com.",
    "-- RushLine Ratings Coaching Staff",
  ].join("\n");

  return {
    from: "RushLine Ratings <noreply@rushlineratings.com>",
    to: [normalizedEmail],
    reply_to: "support@rushlineratings.com",
    subject,
    html,
    text,
  };
}

module.exports = {
  CLINIC_CODE_MIN_LEN,
  CLINIC_CODE_MAX_LEN,
  CLINIC_LINK_MAX_FAILED_15M,
  CLINIC_LINK_FAILED_WINDOW_MS,
  CLINIC_LINK_MAX_TOTAL_24H,
  CLINIC_LINK_TOTAL_WINDOW_MS,
  DEFAULT_COHORT_DISTRIBUTION,
  ANOMALY_Z_THRESHOLD,
  sha256Hex,
  hashClinicCode,
  normalizeClinicAccessCode,
  toEpochMillis,
  isStrictPlayerRecordOwner,
  detectMetricAnomalies,
  sanitizeVerifiedMetricsMap,
  buildSanitizedPlayerAuditMeta,
  buildMergeConfirmationEmailPayload,
};
