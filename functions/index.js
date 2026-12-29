// functions/index.js
const { setGlobalOptions } = require("firebase-functions/v2");
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");
const logger = require("firebase-functions/logger");
const admin = require("firebase-admin");
const Parser = require("rss-parser");
const { defineSecret } = require("firebase-functions/params");
const { GoogleGenAI } = require("@google/genai");
const {
  ALLOWED_ORIGINS,
  assertApprovedMessageForRead,
  assertSafeId,
  isCallerAdmin,
  assertAdmin,
  getVerifiedAuthEmail,
  isVerifiedEmailMatch,
  resolvePlayerPii,
  safeStringEqual,
  safeCodeEquals,
  sanitizeOptionalString,
  escapeHtml,
  sanitizeEmailSubject,
  enforceRateLimit,
  assertSafeExternalUrl,
  safeFetch,
  sanitizeExternalHttpUrl,
  assertAllowedImageProxyUrl,
  extractClientIp,
  validatePublicFormHeaders,
  hashClientIp,
  parseJsonBody,
  validateEmailInput,
  validateBriefingPayload,
  validateContactPayload,
  buildContactEmailPayload,
  generateServerAccessCode,
  validateSelfSignupPayload,
  buildWelcomeEmailPayload,
} = require("./securityHelpers");
const {
  hasPreviewRelevantChange,
  syncLeaderboardPreviewForApp,
} = require("./leaderboardPreview");
const {
  DNA_SCORE_VERSION,
  calculateDNAScore,
} = require("./dnaScoreServer");
const {
  CLINIC_LINK_MAX_FAILED_15M,
  CLINIC_LINK_FAILED_WINDOW_MS,
  CLINIC_LINK_MAX_TOTAL_24H,
  CLINIC_LINK_TOTAL_WINDOW_MS,
  sha256Hex,
  hashClinicCode,
  normalizeClinicAccessCode,
  prepareClinicImportBatch,
  toEpochMillis,
  isStrictPlayerRecordOwner,
  detectMetricAnomalies,
  sanitizeVerifiedMetricsMap,
  buildSanitizedPlayerAuditMeta,
  buildMergeConfirmationEmailPayload,
} = require("./clinicVerificationHelpers");
const {
  executeDispatchClinicAccessCodesRequest,
  redactSensitiveText,
} = require("./clinicDispatchHelpers");
const {
  DEFAULT_APP_ID: SCANNER_DEFAULT_APP_ID,
  runNewsScan,
} = require("./newsScanner");
const {
  runCollegeScan,
} = require("./collegeScanner");
const geminiApiKey = defineSecret("GEMINI_API_KEY");
const mailerliteApiKey = defineSecret("MAILERLITE_API_KEY");
const mailerliteBriefingGroupId = defineSecret("MAILERLITE_BRIEFING_GROUP_ID");
const mailerliteClinicGroupId = defineSecret("MAILERLITE_CLINIC_GROUP_ID");
const resendApiKey = defineSecret("RESEND_API_KEY");
const clinicCodePepper = defineSecret("CLINIC_CODE_PEPPER");

setGlobalOptions({ maxInstances: 10 });

const IMAGE_PROXY_ALLOWED_HOSTS = [
  "firebasestorage.googleapis.com",
  "storage.googleapis.com",
];
const IMAGE_PROXY_ALLOWED_CONTENT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
];
const PROFILE_IMPORT_ALLOWED_HOSTS = [
  ".hudl.com",
  ".maxpreps.com",
  ".ncsasports.org",
  ".sportsrecruits.com",
  ".youtube.com",
  "youtu.be",
  ".twitter.com",
  ".x.com",
  ".instagram.com",
  ".tiktok.com",
];
const SEASON_STATS_ALLOWED_HOSTS = [
  ".hudl.com",
  ".maxpreps.com",
  ".nj.com",
];
const SEASON_STATS_RATE_LIMIT_MAX = 10;
const SEASON_STATS_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const LINK_FAMILY_MAX_FAILED_ATTEMPTS = 5;
const LINK_FAMILY_WINDOW_MS = 15 * 60 * 1000;
const LINK_FAMILY_ATHLETE_MAX_FAILED_ATTEMPTS = 10;
const LINK_FAMILY_ATHLETE_WINDOW_MS = 60 * 60 * 1000;
const MODERATE_RATE_LIMIT_MAX = 30;
const MODERATE_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const READ_RECEIPT_RATE_LIMIT_MAX = 120;
const READ_RECEIPT_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const PROXY_RATE_LIMIT_MAX = 30;
const PROXY_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const PUBLIC_FORM_RATE_LIMIT_MAX = 5;
const PUBLIC_FORM_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

if (admin.apps.length === 0) {
  admin.initializeApp();
}
const db = admin.firestore();
const getPlayerPiiRef = (appId, playerId) =>
  db.doc(`artifacts/${appId}/private/data/playerPii/${playerId}`);
const parser = new Parser({
  headers: {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  },
});


exports.importExternalProfile = onCall({ cors: ALLOWED_ORIGINS, maxInstances: 5 }, async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Sign in required to import profile links.");
  }

  const rawUrl = (request.data?.url || "").trim();
  const validatedUrl = await assertSafeExternalUrl(rawUrl, PROFILE_IMPORT_ALLOWED_HOSTS);
  const safeUrl = validatedUrl.toString();

  await enforceRateLimit(db, `importExternalProfile_${request.auth.uid}`, {
    maxRequests: PROXY_RATE_LIMIT_MAX,
    windowMs: PROXY_RATE_LIMIT_WINDOW_MS,
    uid: request.auth.uid,
    message: "Hourly profile import limit reached (30/hour). Please try again later.",
  });
  const host = validatedUrl.hostname.toLowerCase();
  const pathnameLower = validatedUrl.pathname.toLowerCase();

  const imported = {};

  // 1. Direct URL pattern matching (works even if a site blocks scraping)
  if (
    ((host === "hudl.com" || host.endsWith(".hudl.com")) && pathnameLower.includes("/video/")) ||
    ((host === "youtube.com" || host.endsWith(".youtube.com")) && pathnameLower.includes("/watch")) ||
    host === "youtu.be"
  ) {
    imported.hudlLink = safeUrl;
  } else if (host === "twitter.com" || host.endsWith(".twitter.com") || host === "x.com" || host.endsWith(".x.com")) {
    imported.twitter = safeUrl;
  } else if ((host === "instagram.com" || host.endsWith(".instagram.com")) && /\/(reel|reels|p)\//i.test(validatedUrl.pathname)) {
    imported.instagramReelsUrl = safeUrl;
  } else if (host === "instagram.com" || host.endsWith(".instagram.com")) {
    imported.instagram = safeUrl;
  } else if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
    imported.tiktok = safeUrl;
  } else if ((host === "youtube.com" || host.endsWith(".youtube.com")) && (/^\/@|^\/channel\//i.test(validatedUrl.pathname))) {
    imported.youtube = safeUrl;
  }

  // 2. Fetch public HTML & OpenGraph metadata server-side with SSRF + byte cap protection
  try {
    const { buffer } = await safeFetch(safeUrl, {
      allowedHosts: PROFILE_IMPORT_ALLOWED_HOSTS,
      maxBytes: 2 * 1024 * 1024,
      timeoutMs: 8000,
      maxRedirects: 3,
      allowedContentTypes: ["text/html", "application/xhtml+xml"],
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml"
      },
    });

    const html = buffer.toString("utf8");

    const getMeta = (prop) => {
      const match =
        html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, "i")) ||
        html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, "i"));
      return match ? match[1].replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim() : "";
    };

    const ogTitle = getMeta("og:title") || (html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] || "").trim();
    const ogImage = getMeta("og:image");
    const ogDesc = getMeta("og:description") || getMeta("description");

    // Extract Athlete Name from title (strips "- Hudl", "| MaxPreps", etc.)
    if (ogTitle && !imported.hudlLink) {
      const cleanName = ogTitle
        .replace(/\s*[-|•]\s*(Hudl|MaxPreps|NCSA|SportsRecruits|YouTube|Instagram|X|Twitter).*$/i, "")
        .replace(/'s\s+(Football|Flag Football|Profile|Highlights).*$/i, "")
        .trim();
      if (
        cleanName &&
        cleanName.length >= 3 &&
        cleanName.length <= 50 &&
        !/^(instagram|tiktok|youtube|twitter|x|maxpreps|ncsa|hudl|facebook)$/i.test(cleanName) &&
        !/hudl|login|sign in|instagram|log in|page not found/i.test(cleanName)
      ) {
        imported.name = cleanName;
      }
    }

    // Extract Profile Photo (skip generic site logos)
    if (ogImage && /^https:\/\//i.test(ogImage) && !/default-avatar|hudl-logo|maxpreps-logo/i.test(ogImage)) {
      imported.avatar = ogImage;
    }

    // Extract Grad Year (e.g., "Class of 2027" or "2028")
    const combinedText = `${ogTitle} ${ogDesc}`;
    const gradMatch = combinedText.match(/\b(202[6-9]|203[0-5])\b/);
    if (gradMatch) {
      imported.gradYear = gradMatch[1];
    }

    // Extract 2-Letter State Code (e.g., ", NJ" or "(NJ)")
    const stateMatch = combinedText.match(/(?:,\s*|\()([A-Z]{2})(?:\)|\s|\.|,|$)/);
    if (stateMatch) {
      imported.state = stateMatch[1];
    }

    // Extract Primary Position
    const posMatch = combinedText.match(/\b(QB|WR|RB|DB|LB|RUSH|RUSHER|ATH)\b/);
    if (posMatch) {
      imported.primaryPos = posMatch[1];
    }

    // If it's a Hudl profile page, grab the first public highlight video URL if present
    if ((host === "hudl.com" || host.endsWith(".hudl.com")) && pathnameLower.includes("/profile/") && !imported.hudlLink) {
      const videoMatch = html.match(/https:\/\/(?:www\.)?hudl\.com\/video\/[a-zA-Z0-9/_-]+/i);
      if (videoMatch) {
        imported.hudlLink = videoMatch[0];
      }
    }
  } catch (err) {
    if (err instanceof HttpsError && err.code === "invalid-argument") {
      throw err;
    }
    // If the external site blocks server fetches, still return any direct link fields we matched above
    logger.warn("External metadata fetch skipped/blocked:", err.message);
  }

  return {
    imported,
    foundFields: Object.keys(imported)
  };
});

// --- 2. IDENTITY VERIFICATION: LINK ACCOUNTS ---
exports.linkFamilyAccount = onCall({ cors: ALLOWED_ORIGINS, maxInstances: 10 }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Must be logged in to link account.");

  try {
    const data = request.data || {};
    const cleanAppId = assertSafeId(data.appId, "appId");
    const rawAthleteId = data.athleteId !== undefined ? data.athleteId : data.playerId;
    const cleanAthleteId = assertSafeId(rawAthleteId, "athleteId");

    const role = data.role;
    if (role !== "parent" && role !== "athlete") {
      throw new HttpsError("invalid-argument", "Invalid role. Expected 'parent' or 'athlete'.");
    }

    if (typeof data.accessCode !== "string") {
      throw new HttpsError("invalid-argument", "Access code must be a non-empty string.");
    }
    const trimmedCode = data.accessCode.trim();
    if (!trimmedCode || trimmedCode.length > 32) {
      throw new HttpsError("invalid-argument", "Access code must be 1-32 characters.");
    }

    const fullName = sanitizeOptionalString(data.fullName, "fullName", 120);
    const phone = sanitizeOptionalString(data.phone, "phone", 40);
    const address = sanitizeOptionalString(data.address, "address", 200);
    const city = sanitizeOptionalString(data.city, "city", 100);
    const state = sanitizeOptionalString(data.state, "state", 20);
    const zip = sanitizeOptionalString(data.zip, "zip", 20);

    // Derive caller identity strictly from Firebase Auth token (never client payload)
    const uid = request.auth.uid;
    const callerEmail =
      typeof request.auth.token?.email === "string"
        ? request.auth.token.email.trim().toLowerCase()
        : "";
    if (!callerEmail) {
      throw new HttpsError(
        "failed-precondition",
        "Authenticated account must have an email address."
      );
    }

    const rateLimitDocId = assertSafeId(`linkFamily_${uid}`, "rateLimitId");
    const rateLimitRef = db.doc(`_rateLimits/${rateLimitDocId}`);
    const athleteRateLimitDocId = assertSafeId(`linkFamilyAthlete_${cleanAthleteId}`, "athleteRateLimitId");
    const athleteRateLimitRef = db.doc(`_rateLimits/${athleteRateLimitDocId}`);
    const playerRef = db.doc(`artifacts/${cleanAppId}/public/data/players/${cleanAthleteId}`);
    const playerPiiRef = getPlayerPiiRef(cleanAppId, cleanAthleteId);
    const collectionName = role === "parent" ? "parents" : "athletes";
    const userDocRef = db.doc(`artifacts/${cleanAppId}/public/data/${collectionName}/${uid}`);
    const callerEmailVerified = request.auth.token?.email_verified === true;

    const txResult = await db.runTransaction(async (tx) => {
      const now = Date.now();

      // 1. Check BOTH per-UID and per-athlete failed-attempt lockouts FIRST
      const [rateSnap, athleteRateSnap] = await Promise.all([
        tx.get(rateLimitRef),
        tx.get(athleteRateLimitRef),
      ]);
      const rateData = rateSnap.exists ? rateSnap.data() || {} : {};
      const recentTimestamps = Array.isArray(rateData.timestamps)
        ? rateData.timestamps.filter((ts) => typeof ts === "number" && now - ts < LINK_FAMILY_WINDOW_MS)
        : [];

      if (recentTimestamps.length >= LINK_FAMILY_MAX_FAILED_ATTEMPTS) {
        return { outcome: "rate-limited" };
      }

      const athleteRateData = athleteRateSnap.exists ? athleteRateSnap.data() || {} : {};
      const athleteRecentTimestamps = Array.isArray(athleteRateData.timestamps)
        ? athleteRateData.timestamps.filter(
            (ts) => typeof ts === "number" && now - ts < LINK_FAMILY_ATHLETE_WINDOW_MS
          )
        : [];

      if (athleteRecentTimestamps.length >= LINK_FAMILY_ATHLETE_MAX_FAILED_ATTEMPTS) {
        return { outcome: "athlete-rate-limited" };
      }

      // 2. Read public player doc and private playerPii doc atomically
      const [playerSnap, playerPiiSnap] = await Promise.all([
        tx.get(playerRef),
        tx.get(playerPiiRef),
      ]);
      const player = playerSnap.exists ? playerSnap.data() || {} : null;
      const piiDoc = playerPiiSnap.exists ? playerPiiSnap.data() || {} : null;

      // Read accessCode from private playerPii (temporary read-only fallback to public player ONLY if playerPii missing)
      const storedCode = piiDoc
        ? (typeof piiDoc.accessCode === "string" ? piiDoc.accessCode : "")
        : (typeof player?.accessCode === "string" ? player.accessCode : "");

      // 3. Verify access code BEFORE checking claim status (prevents enumeration & rate-limit bypass)
      if (!player || !safeCodeEquals(trimmedCode, storedCode)) {
        recentTimestamps.push(now);
        athleteRecentTimestamps.push(now);
        tx.set(rateLimitRef, {
          uid,
          timestamps: recentTimestamps,
          updatedAt: now,
        });
        tx.set(athleteRateLimitRef, {
          athleteId: cleanAthleteId,
          timestamps: athleteRecentTimestamps,
          updatedAt: now,
        });
        return { outcome: "invalid-code" };
      }

      // 4. Block hijacking an already-claimed athlete slot, even with a valid accessCode
      //    (Multiple parents/guardians are allowed to link to the same athlete via guardianUids)
      if (role === "athlete") {
        const existingAthleteUid = player.athleteUid || piiDoc?.athleteUid || "";
        if (
          typeof existingAthleteUid === "string" &&
          existingAthleteUid.trim() !== "" &&
          existingAthleteUid !== uid
        ) {
          return { outcome: "already-claimed" };
        }
      }

      // 5. Atomically claim the slot:
      //    - Public players doc receives ONLY non-PII UID link, updatedAt (and hasGuardianEmail flag for parent)
      //    - For parent role, preserve existing guardianUid (never overwrite first parent) and append to guardianUids
      //    - Private playerPii doc receives mirrored UID + contact PII (never overwrite existing email with unverified caller email)
      const publicUpdates = { updatedAt: now };
      const piiUpdates = { updatedAt: now };

      if (role === "parent") {
        const existingGuardianUid =
          typeof player.guardianUid === "string" && player.guardianUid.trim() !== ""
            ? player.guardianUid.trim()
            : "";
        publicUpdates.guardianUids =
          existingGuardianUid && existingGuardianUid !== uid
            ? FieldValue.arrayUnion(existingGuardianUid, uid)
            : FieldValue.arrayUnion(uid);
        if (!existingGuardianUid) {
          publicUpdates.guardianUid = uid;
        }
        const existingPiiGuardianUid =
          typeof piiDoc?.guardianUid === "string" && piiDoc.guardianUid.trim() !== ""
            ? piiDoc.guardianUid.trim()
            : "";
        if (!existingPiiGuardianUid) {
          piiUpdates.guardianUid = existingGuardianUid || uid;
        }
        const isPrimaryParent = !existingGuardianUid || existingGuardianUid === uid;
        const existingGuardianEmail =
          typeof piiDoc?.guardianEmail === "string" ? piiDoc.guardianEmail.trim() : "";
        if (!existingGuardianEmail || (callerEmailVerified && isPrimaryParent)) {
          piiUpdates.guardianEmail = callerEmail;
        }
        publicUpdates.hasGuardianEmail = Boolean(piiUpdates.guardianEmail || existingGuardianEmail);
        if (isPrimaryParent) {
          if (fullName) piiUpdates.guardianName = fullName;
          if (phone) piiUpdates.guardianPhone = phone;
          if (address || city || state || zip) {
            piiUpdates.familyAddress = { address, city, state, zip };
          }
        }
      } else {
        publicUpdates.athleteUid = uid;
        piiUpdates.athleteUid = uid;
        const existingAthleteEmail =
          typeof piiDoc?.athleteEmail === "string" ? piiDoc.athleteEmail.trim() : "";
        if (callerEmailVerified || !existingAthleteEmail) {
          piiUpdates.athleteEmail = callerEmail;
        }
        if (phone) piiUpdates.athletePhone = phone;
      }

      tx.update(playerRef, publicUpdates);
      tx.set(playerPiiRef, piiUpdates, { merge: true });
      tx.set(userDocRef, {
        email: callerEmail,
        uid,
        role,
        fullName,
        phone,
        address: { address, city, state, zip },
        linkedAthleteId: cleanAthleteId,
        linkedAt: now,
      });

      return { outcome: "linked" };
    });

    if (txResult.outcome === "rate-limited" || txResult.outcome === "athlete-rate-limited") {
      throw new HttpsError(
        "resource-exhausted",
        "Too many failed access code attempts. Please try again later."
      );
    }

    if (txResult.outcome === "invalid-code") {
      throw new HttpsError("permission-denied", "Invalid Access Code");
    }

    if (txResult.outcome === "already-claimed") {
      throw new HttpsError("already-exists", "This account role has already been claimed.");
    }

    return { success: true };
  } catch (err) {
    logger.error("Link Account Error:", err);
    if (err instanceof HttpsError) throw err;
    throw new HttpsError("internal", "Unable to link family account.");
  }
});

// --- 3. SEND TWO-WAY MESSAGE ---
exports.sendMessage = onCall({ cors: ALLOWED_ORIGINS, maxInstances: 10 }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "You must be logged in.");

  try {
    const data = request.data || {};
    const cleanAppId = assertSafeId(data.appId, "appId");
    const rawAthleteId = data.athleteId !== undefined ? data.athleteId : data.playerId;
    const cleanAthleteId = assertSafeId(rawAthleteId, "athleteId");
    const cleanScoutId = assertSafeId(data.scoutId, "scoutId");

    let requestedRole = null;
    if (data.senderRole !== undefined && data.senderRole !== null) {
      if (
        typeof data.senderRole !== "string" ||
        !["scout", "athlete", "parent"].includes(data.senderRole)
      ) {
        throw new HttpsError(
          "invalid-argument",
          "Invalid senderRole. Expected 'scout', 'athlete', or 'parent'."
        );
      }
      requestedRole = data.senderRole;
    }

    const threadId = `${cleanScoutId}_${cleanAthleteId}`;
    if (data.threadId !== undefined && data.threadId !== null && data.threadId !== "") {
      const cleanThreadId = assertSafeId(data.threadId, "threadId");
      if (cleanThreadId !== threadId) {
        throw new HttpsError("invalid-argument", "threadId does not match scoutId and athleteId.");
      }
    }

    if (typeof data.content !== "string") {
      throw new HttpsError("invalid-argument", "Message content must be a string.");
    }
    const trimmedContent = data.content.trim();
    if (!trimmedContent || trimmedContent.length > 2000) {
      throw new HttpsError(
        "invalid-argument",
        "Message content must be a non-empty string of at most 2,000 characters."
      );
    }

    const uid = request.auth.uid;

    const athleteRef = db.doc(`artifacts/${cleanAppId}/public/data/players/${cleanAthleteId}`);
    const athletePiiRef = getPlayerPiiRef(cleanAppId, cleanAthleteId);
    const [athleteSnap, athletePiiSnap] = await Promise.all([
      athleteRef.get(),
      athletePiiRef.get(),
    ]);
    const athlete = athleteSnap.exists ? athleteSnap.data() || {} : null;
    const pii = resolvePlayerPii(athlete, athletePiiSnap.exists ? athletePiiSnap.data() : null);
    if (!athleteSnap.exists || !pii.guardianEmail) {
      throw new HttpsError("failed-precondition", "Athlete has no verified Parent/Guardian email to receive messages.");
    }

    const scoutRef = db.doc(`artifacts/${cleanAppId}/public/data/recruiters/${cleanScoutId}`);
    const scoutSnap = await scoutRef.get();
    if (!scoutSnap.exists) {
      throw new HttpsError("failed-precondition", "Scout not found.");
    }
    const scout = scoutSnap.data() || {};

    // Strict sender ownership authorization (never trust unverified email or client role/status)
    const callerIsAdmin = await isCallerAdmin(request, db, cleanAppId);
    const isApprovedThreadScout = uid === cleanScoutId && scout.approved === true;
    const isAuthorizedAthlete =
      (typeof pii.athleteUid === "string" && pii.athleteUid === uid) ||
      (!pii.athleteUid && isVerifiedEmailMatch(request, pii.athleteEmail));
    const isAuthorizedParent =
      (typeof pii.guardianUid === "string" && pii.guardianUid === uid) ||
      (!pii.guardianUid && isVerifiedEmailMatch(request, pii.guardianEmail));

    let derivedSenderRole = "";
    let status = "";
    let senderName = "";
    let emailTarget = "";
    let emailSubject = "";
    let emailBody = "";

    const safeScoutName = escapeHtml(scout.name || "College Coach");
    const safeScoutSchool = escapeHtml(scout.school || "College Program");
    const safeAthleteName = escapeHtml(athlete.name || "Athlete");

    if (
      (requestedRole === "scout" && isApprovedThreadScout) ||
      (requestedRole === null && isApprovedThreadScout) ||
      (isApprovedThreadScout && !isAuthorizedAthlete && !isAuthorizedParent)
    ) {
      derivedSenderRole = "scout";
      status = "pending"; // Family moderation enforced server-side
      senderName = scout.name || "College Coach";
      emailTarget = pii.guardianEmail;
      emailSubject = sanitizeEmailSubject(
        `New Recruiting Message for ${athlete.name || "your athlete"}`
      );
      emailBody = `<strong>Coach ${safeScoutName}</strong> from <strong style="color: #1c7ed6;">${safeScoutSchool}</strong> sent a new message to ${safeAthleteName}. Log in to the Family Dashboard to approve it.`;
    } else if (
      (requestedRole === "athlete" && isAuthorizedAthlete) ||
      (requestedRole !== "parent" && isAuthorizedAthlete)
    ) {
      derivedSenderRole = "athlete";
      status = "draft"; // Family moderation enforced server-side
      senderName = athlete.name || "Athlete";
      emailTarget = pii.guardianEmail;
      emailSubject = sanitizeEmailSubject(
        `Action Required: ${athlete.name || "Athlete"} drafted a reply to ${scout.school || "a college"}`
      );
      emailBody = `<strong>${safeAthleteName}</strong> drafted a reply to Coach ${safeScoutName}. Per NCAA compliance guidelines, log in to your Family Dashboard to approve this message before it is released to the college.`;
    } else if (isAuthorizedParent) {
      derivedSenderRole = "parent";
      status = "approved";
      senderName = pii.guardianName || "Parent/Guardian";
    } else if (callerIsAdmin) {
      derivedSenderRole = "admin";
      status = "approved";
      senderName = "DNA Athletics Admin";
    } else {
      throw new HttpsError("permission-denied", "You are not authorized to send messages in this thread.");
    }

    // Per-UID rate limit (max 30 messages/hour) using a Firestore transaction
    await enforceRateLimit(db, `sendMessage_${uid}`, {
      maxRequests: 30,
      windowMs: 60 * 60 * 1000,
      uid,
      message: "Hourly message limit reached (30/hour). Please try again later.",
    });

    const timestamp = Date.now();
    const messageData = {
      threadId,
      athleteId: cleanAthleteId,
      scoutId: cleanScoutId,
      athleteName: athlete.name || "",
      athleteUid: pii.athleteUid || null,
      athleteEmail: pii.athleteEmail || null,
      guardianUid: pii.guardianUid || null,
      guardianEmail: pii.guardianEmail,
      senderName,
      senderSchool: scout.school || "",
      senderId: uid,
      senderRole: derivedSenderRole,
      content: trimmedContent,
      status,
      timestamp,
      readAt: null,
    };

    const msgRef = await db.collection(`artifacts/${cleanAppId}/public/data/messages`).add(messageData);

    const threadRef = db.doc(`artifacts/${cleanAppId}/public/data/threads/${threadId}`);
    const threadPreview =
      status === "approved"
        ? trimmedContent.substring(0, 60) + (trimmedContent.length > 60 ? "..." : "")
        : "Pending parent approval";
    await threadRef.set({
      threadId,
      scoutId: cleanScoutId,
      athleteId: cleanAthleteId,
      scoutName: scout.name || "",
      scoutSchool: scout.school || "",
      athleteName: athlete.name || "",
      athleteUid: pii.athleteUid || null,
      athleteEmail: pii.athleteEmail || null,
      guardianUid: pii.guardianUid || null,
      guardianEmail: pii.guardianEmail,
      lastUpdate: timestamp,
      lastMessagePreview: threadPreview,
    }, { merge: true });

    if (emailTarget) {
      try {
        const safePreview = escapeHtml(trimmedContent.substring(0, 100)).replace(/\r?\n/g, "<br>");
        await db.collection("mail").add({
          to: emailTarget,
          message: {
            subject: sanitizeEmailSubject(emailSubject),
            html: `
              <div style="font-family: 'Inter', sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px;">
                <h2 style="color: #0f172a; margin-top: 0; text-transform: uppercase;">Compliance Alert</h2>
                <p style="color: #475569; line-height: 1.6;">${emailBody}</p>
                <div style="background-color: #f8fafc; padding: 16px; margin: 24px 0; border-radius: 8px; border-left: 4px solid #1c7ed6;">
                  <p style="color: #334155; margin: 0; font-style: italic;">"${safePreview}..."</p>
                </div>
                <a href="https://www.rushlineratings.com" style="display: inline-block; padding: 14px 24px; background-color: #059669; color: white; text-decoration: none; font-weight: bold; border-radius: 8px; text-transform: uppercase;">Review in Dashboard</a>
              </div>
            `,
          },
        });
      } catch (e) { logger.error("Email queue failed:", e); }
    }

    return { success: true, messageId: msgRef.id, status, senderRole: derivedSenderRole };
  } catch (err) {
    logger.error("sendMessage Error:", err);
    if (err instanceof HttpsError) throw err;
    throw new HttpsError("internal", "Unable to send message.");
  }
});

// --- 4. TWO-WAY MODERATION ---
exports.moderateMessage = onCall({ cors: ALLOWED_ORIGINS, maxInstances: 10 }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "You must be logged in.");

  try {
    const data = request.data || {};
    const cleanAppId = assertSafeId(data.appId, "appId");
    const cleanMessageId = assertSafeId(data.messageId, "messageId");

    let cleanThreadId = null;
    if (data.threadId !== undefined && data.threadId !== null && data.threadId !== "") {
      cleanThreadId = assertSafeId(data.threadId, "threadId");
    }

    const rawAction = data.action;
    if (
      typeof rawAction !== "string" ||
      !["approve", "approved", "reject", "rejected"].includes(rawAction)
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid moderation action. Expected 'approve', 'approved', 'reject', or 'rejected'."
      );
    }
    const decision = rawAction === "approve" || rawAction === "approved" ? "approved" : "rejected";

    const msgRef = db.doc(`artifacts/${cleanAppId}/public/data/messages/${cleanMessageId}`);
    const uid = request.auth.uid;
    const callerIsAdmin = await isCallerAdmin(request, db, cleanAppId);

    // Per-UID rate limit on moderation actions (30/hr)
    await enforceRateLimit(db, `moderateMessage_${uid}`, {
      maxRequests: MODERATE_RATE_LIMIT_MAX,
      windowMs: MODERATE_RATE_LIMIT_WINDOW_MS,
      uid,
      message: "Hourly moderation limit reached (30/hour). Please try again later.",
    });

    const moderatedAt = Date.now();
    await db.runTransaction(async (tx) => {
      const msgSnap = await tx.get(msgRef);
      if (!msgSnap.exists) {
        throw new HttpsError("not-found", "Message not found.");
      }

      const msgData = msgSnap.data() || {};
      if (cleanThreadId && msgData.threadId !== cleanThreadId) {
        throw new HttpsError("invalid-argument", "threadId does not match message.");
      }

      // Fetch player & private playerPii docs after validating msgData.athleteId to prevent path traversal
      let playerData = null;
      let playerPiiData = null;
      if (msgData.athleteId !== undefined && msgData.athleteId !== null && msgData.athleteId !== "") {
        const safeMsgAthleteId = assertSafeId(msgData.athleteId, "message.athleteId");
        const [playerSnap, playerPiiSnap] = await Promise.all([
          tx.get(db.doc(`artifacts/${cleanAppId}/public/data/players/${safeMsgAthleteId}`)),
          tx.get(getPlayerPiiRef(cleanAppId, safeMsgAthleteId)),
        ]);
        if (playerSnap.exists) {
          playerData = playerSnap.data() || {};
        }
        if (playerPiiSnap.exists) {
          playerPiiData = playerPiiSnap.data() || {};
        }
      }
      const pii = resolvePlayerPii(playerData, playerPiiData);

      // Authorize ONLY owning guardian (UID or verified guardianEmail) or allowlisted Admin
      const isAuthorizedGuardian =
        (typeof pii.guardianUid === "string" && pii.guardianUid === uid) ||
        (typeof msgData.guardianUid === "string" && msgData.guardianUid === uid) ||
        isVerifiedEmailMatch(request, msgData.guardianEmail) ||
        isVerifiedEmailMatch(request, pii.guardianEmail);

      if (!callerIsAdmin && !isAuthorizedGuardian) {
        throw new HttpsError("permission-denied", "Not authorized to moderate this message.");
      }

      // Enforce one-time state transition from draft/pending only (prevents duplicate email bombing)
      if (msgData.status !== "draft" && msgData.status !== "pending") {
        throw new HttpsError(
          "failed-precondition",
          "Message has already been moderated."
        );
      }

      // Read scout doc inside transaction before writes if scout notification email is needed
      let scoutEmail = "";
      if (
        decision === "approved" &&
        msgData.senderRole === "athlete" &&
        typeof msgData.scoutId === "string" &&
        msgData.scoutId.trim()
      ) {
        const safeScoutId = assertSafeId(msgData.scoutId, "message.scoutId");
        const scoutRef = db.doc(`artifacts/${cleanAppId}/public/data/recruiters/${safeScoutId}`);
        const scoutSnap = await tx.get(scoutRef);
        if (scoutSnap.exists && typeof scoutSnap.data()?.email === "string") {
          scoutEmail = scoutSnap.data().email.trim();
        }
      }

      tx.update(msgRef, {
        status: decision,
        moderatedBy: uid,
        moderatedAt,
      });

      if (decision === "approved" && typeof msgData.threadId === "string" && msgData.threadId.trim()) {
        const safeThreadId = assertSafeId(msgData.threadId, "message.threadId");
        const rawContent = String(msgData.content || "");
        const approvedPreview = rawContent.substring(0, 60) + (rawContent.length > 60 ? "..." : "");
        tx.set(
          db.doc(`artifacts/${cleanAppId}/public/data/threads/${safeThreadId}`),
          {
            lastUpdate: moderatedAt,
            lastMessagePreview: approvedPreview,
          },
          { merge: true }
        );
      }

      if (scoutEmail) {
        const safeAthleteName = escapeHtml(msgData.athleteName || "Prospect");
        const safeContentPreview = escapeHtml(
          String(msgData.content || "").substring(0, 200)
        ).replace(/\r?\n/g, "<br>");
        const previewHtml = safeContentPreview
          ? `
                  <div style="background-color: #f8fafc; padding: 16px; margin: 20px 0; border-radius: 8px; border-left: 4px solid #1c7ed6;">
                    <p style="color: #334155; margin: 0; font-style: italic;">"${safeContentPreview}"</p>
                  </div>`
          : "";
        const mailRef = db.collection("mail").doc();
        tx.set(mailRef, {
          to: scoutEmail,
          message: {
            subject: sanitizeEmailSubject(
              `New Message from ${msgData.athleteName || "Prospect"}`
            ),
            html: `
                <div style="font-family: 'Inter', sans-serif; max-width: 500px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px;">
                  <h2 style="color: #0f172a; margin-top: 0; text-transform: uppercase;">New Prospect Message</h2>
                  <p style="color: #475569; line-height: 1.6;"><strong>${safeAthleteName}</strong> has sent you a secure message.</p>${previewHtml}
                  <a href="https://www.rushlineratings.com" style="display: inline-block; padding: 14px 24px; background-color: #0e7490; color: white; text-decoration: none; font-weight: bold; border-radius: 8px; text-transform: uppercase;">Open Scout Portal</a>
                </div>
              `,
          },
        });
      }
    });

    return { success: true, status: decision, moderatedBy: uid, moderatedAt };
  } catch (err) {
    logger.error("moderateMessage Error:", err);
    if (err instanceof HttpsError) throw err;
    throw new HttpsError("internal", "Unable to moderate message.");
  }
});

// --- 5. MARK MESSAGE AS READ ---
exports.markMessageRead = onCall({ cors: ALLOWED_ORIGINS, maxInstances: 10 }, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "You must be logged in.");

  try {
    const data = request.data || {};
    const cleanAppId = assertSafeId(data.appId, "appId");
    const cleanMessageId = assertSafeId(data.messageId, "messageId");

    let cleanThreadId = null;
    if (data.threadId !== undefined && data.threadId !== null && data.threadId !== "") {
      cleanThreadId = assertSafeId(data.threadId, "threadId");
    }

    const msgRef = db.doc(`artifacts/${cleanAppId}/public/data/messages/${cleanMessageId}`);
    const msgSnap = await msgRef.get();
    if (!msgSnap.exists) throw new HttpsError("not-found", "Message not found.");

    const msgData = msgSnap.data() || {};
    if (cleanThreadId && msgData.threadId !== cleanThreadId) {
      throw new HttpsError("invalid-argument", "threadId does not match message.");
    }

    const uid = request.auth.uid;
    let isIntendedRecipient = false;

    if (msgData.senderRole === "athlete" || msgData.senderRole === "parent") {
      // Sent by athlete/family to scout: ONLY the thread's APPROVED scout may mark an APPROVED message as read
      if (
        typeof msgData.scoutId === "string" &&
        msgData.scoutId === uid &&
        msgData.status === "approved"
      ) {
        const scoutSnap = await db
          .doc(`artifacts/${cleanAppId}/public/data/recruiters/${uid}`)
          .get();
        isIntendedRecipient = scoutSnap.exists && scoutSnap.data()?.approved === true;
      }
    } else if (msgData.senderRole === "scout") {
      // Sent by scout to athlete/family: ONLY the linked athlete or guardian may mark as read
      let playerData = null;
      let playerPiiData = null;
      if (msgData.athleteId !== undefined && msgData.athleteId !== null && msgData.athleteId !== "") {
        const safeMsgAthleteId = assertSafeId(msgData.athleteId, "message.athleteId");
        const [playerSnap, playerPiiSnap] = await Promise.all([
          db.doc(`artifacts/${cleanAppId}/public/data/players/${safeMsgAthleteId}`).get(),
          getPlayerPiiRef(cleanAppId, safeMsgAthleteId).get(),
        ]);
        if (playerSnap.exists) {
          playerData = playerSnap.data() || {};
        }
        if (playerPiiSnap.exists) {
          playerPiiData = playerPiiSnap.data() || {};
        }
      }
      const pii = resolvePlayerPii(playerData, playerPiiData);

      isIntendedRecipient =
        (typeof pii.athleteUid === "string" && pii.athleteUid === uid) ||
        (typeof pii.guardianUid === "string" && pii.guardianUid === uid) ||
        (typeof msgData.athleteUid === "string" && msgData.athleteUid === uid) ||
        (typeof msgData.guardianUid === "string" && msgData.guardianUid === uid) ||
        isVerifiedEmailMatch(request, pii.athleteEmail) ||
        isVerifiedEmailMatch(request, msgData.athleteEmail) ||
        isVerifiedEmailMatch(request, pii.guardianEmail) ||
        isVerifiedEmailMatch(request, msgData.guardianEmail);
    }

    if (!isIntendedRecipient) {
      throw new HttpsError("permission-denied", "Not authorized to mark this message as read.");
    }

    // Require moderation approval before mutating read state (rejects pending/rejected/draft/missing)
    assertApprovedMessageForRead(msgData);

    await enforceRateLimit(db, `markMessageRead_${uid}`, {
      maxRequests: READ_RECEIPT_RATE_LIMIT_MAX,
      windowMs: READ_RECEIPT_RATE_LIMIT_WINDOW_MS,
      uid,
      message: "Hourly read-receipt limit reached (120/hour). Please try again later.",
    });

    // Strictly restrict Firestore write to read-state fields only
    const readAt = Date.now();
    await msgRef.update({ readAt, readBy: uid });
    return { success: true, readAt };
  } catch (err) {
    logger.error("markMessageRead Error:", err);
    if (err instanceof HttpsError) throw err;
    throw new HttpsError("internal", "Unable to mark message as read.");
  }
});


// --- 7. AUTOMATED NEWS & COLLEGE SCANNERS (SHARED HELPERS + ADMIN CALLABLES) ---
const COLLEGE_APP_ID = SCANNER_DEFAULT_APP_ID;

// Daily scheduled News Scanner (6:00 AM ET)
exports.scheduledNewsScan = onSchedule(
  {
    schedule: "0 6 * * *",
    timeZone: "America/New_York",
    maxInstances: 1,
    timeoutSeconds: 120,
  },
  async () => {
    const appId = process.env.DNA_APP_ID || COLLEGE_APP_ID;
    const result = await runNewsScan({ db, appId, parser, lastRunBy: "scheduled", logger });
    logger.info("scheduledNewsScan completed", result);
  }
);

// Admin-only on-demand News Scanner trigger
exports.scanNewsNow = onCall(
  { cors: ALLOWED_ORIGINS, maxInstances: 2, timeoutSeconds: 120 },
  async (request) => {
    const targetAppId = request.data?.appId !== undefined ? request.data.appId : COLLEGE_APP_ID;
    const { appId, uid } = await assertAdmin(request, db, targetAppId);
    const lastRunBy = request.auth?.token?.email || uid || "admin";
    try {
      return await runNewsScan({ db, appId, parser, lastRunBy, logger });
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      logger.error("scanNewsNow failed:", err);
      throw new HttpsError("internal", err?.message || "News scan failed.");
    }
  }
);

// Weekly scheduled College Scanner (Mondays at 7:00 AM ET)
exports.scheduledCollegeScan = onSchedule(
  {
    schedule: "0 7 * * 1",
    timeZone: "America/New_York",
    maxInstances: 1,
    timeoutSeconds: 180,
    secrets: [geminiApiKey],
  },
  async () => {
    const appId = process.env.DNA_APP_ID || COLLEGE_APP_ID;
    const key = geminiApiKey.value();
    const aiClient = key ? new GoogleGenAI({ apiKey: key }) : null;
    const result = await runCollegeScan({ db, appId, parser, aiClient, lastRunBy: "scheduled", logger });
    logger.info("scheduledCollegeScan completed", result);
  }
);

// Admin-only on-demand College Scanner trigger
exports.scanCollegesNow = onCall(
  { cors: ALLOWED_ORIGINS, maxInstances: 2, timeoutSeconds: 180, secrets: [geminiApiKey] },
  async (request) => {
    const targetAppId = request.data?.appId !== undefined ? request.data.appId : COLLEGE_APP_ID;
    const { appId, uid } = await assertAdmin(request, db, targetAppId);
    const lastRunBy = request.auth?.token?.email || uid || "admin";
    try {
      const key = geminiApiKey.value();
      const aiClient = key ? new GoogleGenAI({ apiKey: key }) : null;
      return await runCollegeScan({ db, appId, parser, aiClient, lastRunBy, logger });
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      logger.error("scanCollegesNow failed:", err);
      throw new HttpsError("internal", err?.message || "College scan failed.");
    }
  }
);

// Backward-compatible alias for legacy AdminPanel callers / security tests
exports.triggerCollegeScan = onCall(
  { cors: ALLOWED_ORIGINS, maxInstances: 2, timeoutSeconds: 180, secrets: [geminiApiKey] },
  async (request) => {
    const targetAppId = request.data?.appId !== undefined ? request.data.appId : COLLEGE_APP_ID;
    const { appId, uid } = await assertAdmin(request, db, targetAppId);
    const lastRunBy = request.auth?.token?.email || uid || "admin";
    const key = geminiApiKey.value();
    const aiClient = key ? new GoogleGenAI({ apiKey: key }) : null;
    const result = await runCollegeScan({ db, appId, parser, aiClient, lastRunBy, logger });
    return { ...result, added: result.newStagedCount };
  }
);
// --- 9. BATCH AUTO-FIND COLLEGE DOMAINS & LOGOS ---
exports.batchFindCollegeDomains = onCall(
  { cors: ALLOWED_ORIGINS, secrets: [geminiApiKey], timeoutSeconds: 120, maxInstances: 2 },
  async (request) => {
    await assertAdmin(request, db, request.data?.appId);

    const rawSchools = request.data?.schools;
    if (!Array.isArray(rawSchools) || rawSchools.length < 1 || rawSchools.length > 50) {
      throw new HttpsError(
        "invalid-argument",
        "schools must be a non-empty array of at most 50 entries."
      );
    }

    const sanitizedSchools = rawSchools.map((s) => {
      const id = assertSafeId(s?.id, "school.id");
      if (typeof s?.name !== "string" || !s.name.trim() || s.name.trim().length > 150) {
        throw new HttpsError(
          "invalid-argument",
          "Each school name must be a non-empty string of at most 150 characters."
        );
      }
      const state = typeof s?.state === "string" ? s.state.trim().slice(0, 20) : "";
      return { id, name: s.name.trim(), state };
    });

    const ai = new GoogleGenAI({ apiKey: geminiApiKey.value() });

    const schoolListText = sanitizedSchools
      .map((s) => `${s.id} | ${s.name}${s.state ? ` (${s.state})` : ""}`)
      .join("\n");

    const prompt = `For each US college or university below (formatted as "ID | School Name (State)"), return its official primary domain name (for example "keiseruniversity.edu", "montclair.edu", "fiu.edu").
Return ONLY a valid JSON object mapping each ID to its bare domain string (no https://, no www., no paths). If you are unsure of a school's domain, map it to an empty string "".
No markdown, no backticks, no extra text.

${schoolListText}`;

    try {
      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents: prompt,
      });

      const rawText = (response.text || "").trim();
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        throw new Error("Could not parse domain map from Gemini response.");
      }

      const domains = JSON.parse(jsonMatch[0]);
      return { success: true, domains };
    } catch (err) {
      logger.error("batchFindCollegeDomains error:", err);
      throw new HttpsError("internal", err.message || "Batch domain lookup failed.");
    }
  }
);
// --- 10. CORS-SAFE IMAGE PROXY FOR GRAPHIC STUDIO ---
exports.fetchImageAsDataUrl = onCall({ cors: ALLOWED_ORIGINS, maxInstances: 5 }, async (request) => {
  if (!request.auth) {
    throw new HttpsError("unauthenticated", "Sign in required to proxy profile images.");
  }

  const imageUrl = (request.data?.url || "").trim();
  const validatedImageUrl = assertAllowedImageProxyUrl(imageUrl, {
    allowEmulatorBucket: process.env.FUNCTIONS_EMULATOR === "true",
  });

  await enforceRateLimit(db, `fetchImageAsDataUrl_${request.auth.uid}`, {
    maxRequests: PROXY_RATE_LIMIT_MAX,
    windowMs: PROXY_RATE_LIMIT_WINDOW_MS,
    uid: request.auth.uid,
    message: "Hourly image proxy limit reached (30/hour). Please try again later.",
  });

  try {
    const { buffer, contentType } = await safeFetch(validatedImageUrl.toString(), {
      allowedHosts: IMAGE_PROXY_ALLOWED_HOSTS,
      maxBytes: 5 * 1024 * 1024,
      timeoutMs: 10000,
      maxRedirects: 3,
      allowedContentTypes: IMAGE_PROXY_ALLOWED_CONTENT_TYPES,
    });
    return { dataUrl: `data:${contentType};base64,${buffer.toString("base64")}` };
  } catch (err) {
    if (err instanceof HttpsError) throw err;
    logger.error("fetchImageAsDataUrl error:", err);
    throw new HttpsError("internal", "Could not load remote image.");
  }
});
// --- 11. AUTOMATED WEEKLY FLAG FOOTBALL CAMP & PROSPECT DAY RADAR ---
async function runFlagCampScan(overrideAppId) {
  const db = getFirestore();
  const appId = overrideAppId || process.env.DNA_APP_ID || "default-app-id";
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

  const todayStr = new Date().toISOString().split("T")[0];
  const prompt = `Today is ${todayStr}. Search the web for upcoming women's and girls' college flag football prospect days, ID camps, and major college recruiting showcases in the United States scheduled between ${todayStr} and 120 days from now.
Focus on NCAA, NAIA, NJCAA, and 3C2A college programs as well as major national showcases (e.g. NFL FLAG, UA Next, USA Football).
Return ONLY a valid JSON array (no markdown fences) of up to 8 verified upcoming events with these exact keys:
[
  {
    "title": "Event Name (e.g., Keiser University Flag Football Prospect Day)",
    "host": "College or Organization Name",
    "date": "YYYY-MM-DD",
    "city": "City",
    "state": "2-letter State Code (e.g., FL, NJ, CA)",
    "division": "NCAA D1 | NCAA D2 | NCAA D3 | NAIA | NJCAA | Showcase",
    "grades": "e.g., Grades 9-12 or Classes 2027-2030",
    "cost": "e.g., $75 or Free",
    "registrationUrl": "https://..."
  }
]
Only include events with a confirmed future date and a real URL.`;

  const response = await ai.models.generateContent({
    model: "gemini-3.8-flash",
    contents: prompt,
    config: { tools: [{ googleSearch: {} }] },
  });

  const rawText = (response.text || "").replace(/```json|```/gi, "").trim();
  const match = rawText.match(/\[[\s\S]*\]/);
  if (!match) return { added: 0, skipped: 0 };

  const foundEvents = JSON.parse(match[0]);
  const liveCol = db.collection(`artifacts/${appId}/public/data/camps`);
  const pendingCol = db.collection(`artifacts/${appId}/public/data/pendingCamps`);

  // Build deduplication set from live + pending camps
  const [liveSnap, pendingSnap] = await Promise.all([liveCol.get(), pendingCol.get()]);
  const existingKeys = new Set();
  const makeKey = (ev) =>
    `${(ev.host || "").toLowerCase().trim()}|${(ev.date || "").trim()}`;

  liveSnap.forEach((d) => existingKeys.add(makeKey(d.data())));
  pendingSnap.forEach((d) => existingKeys.add(makeKey(d.data())));

  let added = 0;
  let skipped = 0;

  for (const ev of foundEvents) {
    if (!ev.title || !ev.date || ev.date < todayStr) {
      skipped++;
      continue;
    }
    const key = makeKey(ev);
    if (existingKeys.has(key)) {
      skipped++;
      continue;
    }
    existingKeys.add(key);

    await pendingCol.add({
      title: String(ev.title).trim(),
      host: String(ev.host || "").trim(),
      date: String(ev.date).trim(),
      city: String(ev.city || "").trim(),
      state: String(ev.state || "").toUpperCase().slice(0, 2),
      division: String(ev.division || "Showcase").trim(),
      grades: String(ev.grades || "Grades 9-12").trim(),
      cost: String(ev.cost || "See Link").trim(),
      registrationUrl: sanitizeExternalHttpUrl(String(ev.registrationUrl || "")),
      source: "ai_radar",
      isDnaFeatured: false,
      createdAt: Date.now(),
    });
    added++;
  }

  return { added, skipped };
}

exports.triggerCampScan = onCall(
  { cors: ALLOWED_ORIGINS, timeoutSeconds: 180, memory: "512MiB", maxInstances: 1, secrets: ["GEMINI_API_KEY"] },
  async (request) => {
    const { appId } = await assertAdmin(request, db, request.data?.appId);
    try {
      return await runFlagCampScan(appId);
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      logger.error("triggerCampScan failed:", err);
      throw new HttpsError("internal", err.message || "Camp scan failed.");
    }
  }
);
// --- 12. TARGETED COLLEGE DIRECTORY ENRICHMENT (FILL MISSING FIELDS) ---
async function runCollegeEnrichment({ overrideAppId, batchSize = 8 } = {}) {
  const db = getFirestore();
  const appId = overrideAppId || process.env.DNA_APP_ID || "default-app-id";
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

  const collegesCol = db.collection(`artifacts/${appId}/public/data/colleges`);
  const snap = await collegesCol.get();

  const fourteenDaysAgo = Date.now() - 14 * 24 * 60 * 60 * 1000;
  const isMissing = (val) =>
    !val || String(val).trim() === "" || /^(tba|tbd|n\/a|none|unknown)$/i.test(String(val).trim());

  // 1. Find colleges missing key contact/recruiting fields that haven't been checked recently
  const candidates = [];
  snap.forEach((docSnap) => {
    const data = docSnap.data();
    const needsInfo =
      isMissing(data.coach) ||
      isMissing(data.email) ||
      isMissing(data.questionnaireUrl) ||
      isMissing(data.website);

    const recentlyChecked = data.lastEnrichedAt && data.lastEnrichedAt > fourteenDaysAgo;
    if (needsInfo && !recentlyChecked && data.name) {
      candidates.push({ id: docSnap.id, ...data });
    }
  });

  const batch = candidates.slice(0, Math.min(batchSize, 12));
  let updatedCount = 0;
  const results = [];

  // 2. Run focused Google-grounded Gemini lookups 2 at a time (avoids rate-limit queueing)
  const CONCURRENCY = 2;
  for (let i = 0; i < batch.length; i += CONCURRENCY) {
    const chunk = batch.slice(i, i + CONCURRENCY);
    await Promise.allSettled(
      chunk.map(async (school) => {
        try {
          const prompt = `Search the official athletics website and staff directory for "${school.name}" (${school.state || "US"}, ${school.division || "College"}) women's flag football program.
Find the following details if publicly available:
- Head Coach full name
- Head Coach official university email (.edu)
- Official women's flag football team webpage URL
- Official recruiting questionnaire URL
- Conference name

Return ONLY a valid JSON object (no markdown fences) with these exact keys. Use "" for any field you cannot verify from a real source:
{
  "coach": "",
  "email": "",
  "website": "",
  "questionnaireUrl": "",
  "conference": ""
}`;

          const timeoutPromise = new Promise((_, reject) =>
            setTimeout(() => reject(new Error("School lookup timed out (60s)")), 60000)
          );

          const response = await Promise.race([
            ai.models.generateContent({
              model: "gemini-3.8-flash",
              contents: prompt,
              config: { tools: [{ googleSearch: {} }] },
            }),
            timeoutPromise,
          ]);

          const rawText = (response.text || "").replace(/```json|```/gi, "").trim();
          const match = rawText.match(/\{[\s\S]*\}/);
          const found = match ? JSON.parse(match[0]) : {};

          const updates = { lastEnrichedAt: Date.now() };
          const filledFields = [];

          if (isMissing(school.coach) && !isMissing(found.coach)) {
            updates.coach = String(found.coach).trim();
            filledFields.push("coach");
          }
          if (
            isMissing(school.email) &&
            typeof found.email === "string" &&
            /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(found.email.trim()) &&
            !/example\.com|school\.edu/i.test(found.email)
          ) {
            updates.email = found.email.trim().toLowerCase();
            filledFields.push("email");
          }
          if (
            isMissing(school.website) &&
            typeof found.website === "string" &&
            /^https?:\/\//i.test(found.website.trim())
          ) {
            updates.website = found.website.trim();
            filledFields.push("website");
          }
          if (
            isMissing(school.questionnaireUrl) &&
            typeof found.questionnaireUrl === "string" &&
            /^https?:\/\//i.test(found.questionnaireUrl.trim())
          ) {
            updates.questionnaireUrl = found.questionnaireUrl.trim();
            filledFields.push("questionnaireUrl");
          }
          if (isMissing(school.conference) && !isMissing(found.conference)) {
            updates.conference = String(found.conference).trim();
            filledFields.push("conference");
          }

          if (filledFields.length > 0) {
            updates.updatedAt = Date.now();
            updatedCount++;
          }

          await collegesCol.doc(school.id).update(updates);
          results.push({ name: school.name, filledFields });
        } catch (err) {
          logger.warn(`Enrichment failed for ${school.name}:`, err.message);
          results.push({ name: school.name, error: err.message });
        }
      })
    );
  }
      

  return {
    processed: batch.length,
    updated: updatedCount,
    remaining: Math.max(0, candidates.length - batch.length),
    results,
  };
}

// On-demand callable for AdminCollegeManager
exports.enrichMissingColleges = onCall(
  { cors: ALLOWED_ORIGINS, timeoutSeconds: 300, memory: "512MiB", maxInstances: 1, secrets: ["GEMINI_API_KEY"] },
  async (request) => {
    const { appId } = await assertAdmin(request, db, request.data?.appId);
    const requestedBatch = Number(request.data?.batchSize);
    const batchSize = Number.isFinite(requestedBatch) && requestedBatch > 0
      ? Math.min(Math.floor(requestedBatch), 12)
      : 8;
    try {
      return await runCollegeEnrichment({
        overrideAppId: appId,
        batchSize,
      });
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      logger.error("enrichMissingColleges failed:", err);
      throw new HttpsError("failed-precondition", err?.message || "Enrichment failed.");
    }
  }
);

// --- 13. DIRECT URL STAT IMPORTER (MAXPREPS, HUDL, NJ.COM) ---
exports.importSeasonStats = onCall(
  { cors: ALLOWED_ORIGINS, timeoutSeconds: 60, memory: "512MiB", maxInstances: 3, secrets: ["GEMINI_API_KEY"] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in required to import stats.");
    }

    const rawUrl = (request.data?.url || "").trim();
    const seasonYear = String(request.data?.seasonYear || new Date().getFullYear()).trim().slice(0, 10);
    const athleteName = (request.data?.athleteName || "").trim().slice(0, 120);

    // Mandatory appId + playerId validation and strict Admin/Owner authorization
    const cleanAppId = assertSafeId(request.data?.appId, "appId");
    const cleanPlayerId = assertSafeId(request.data?.playerId, "playerId");
    const callerUid = request.auth.uid;
    const hasAdminClaim = request.auth.token?.admin === true;
    let isAuthorized = hasAdminClaim;

    if (!isAuthorized) {
      const [adminSnap, playerSnap, playerPiiSnap] = await Promise.all([
        db.doc(`artifacts/${cleanAppId}/public/data/admins/${callerUid}`).get(),
        db.doc(`artifacts/${cleanAppId}/public/data/players/${cleanPlayerId}`).get(),
        getPlayerPiiRef(cleanAppId, cleanPlayerId).get(),
      ]);
      if (adminSnap.exists) {
        isAuthorized = true;
      } else if (playerSnap.exists) {
        const pii = resolvePlayerPii(
          playerSnap.data() || {},
          playerPiiSnap.exists ? playerPiiSnap.data() : null
        );
        isAuthorized =
          pii.athleteUid === callerUid ||
          pii.guardianUid === callerUid ||
          isVerifiedEmailMatch(request, pii.athleteEmail) ||
          isVerifiedEmailMatch(request, pii.guardianEmail);
      }
    }

    if (!isAuthorized) {
      throw new HttpsError("permission-denied", "Not authorized to import stats for this athlete.");
    }

    const validatedUrl = await assertSafeExternalUrl(rawUrl, SEASON_STATS_ALLOWED_HOSTS);
    const safeUrl = validatedUrl.toString();
    const host = validatedUrl.hostname.toLowerCase();

    // Server-side per-UID rate limit (max 10 calls / hour in server-only _rateLimits)
    const rateLimitRef = db.doc(`_rateLimits/importSeasonStats_${request.auth.uid}`);
    const now = Date.now();
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(rateLimitRef);
      const data = snap.exists ? snap.data() : {};
      const recentTimestamps = Array.isArray(data.timestamps)
        ? data.timestamps.filter((ts) => typeof ts === "number" && now - ts < SEASON_STATS_RATE_LIMIT_WINDOW_MS)
        : [];
      if (recentTimestamps.length >= SEASON_STATS_RATE_LIMIT_MAX) {
        throw new HttpsError(
          "resource-exhausted",
          "Hourly stat import limit reached (10/hour). Please try again later."
        );
      }
      recentTimestamps.push(now);
      tx.set(rateLimitRef, {
        uid: request.auth.uid,
        timestamps: recentTimestamps,
        updatedAt: now,
      });
    });

    // 1. Attempt direct HTML fetch via SSRF-safe fetcher (strips scripts/styles)
    let pageSnippet = "";
    try {
      const { buffer } = await safeFetch(safeUrl, {
        allowedHosts: SEASON_STATS_ALLOWED_HOSTS,
        maxBytes: 2 * 1024 * 1024,
        timeoutMs: 10000,
        maxRedirects: 3,
        allowedContentTypes: ["text/html", "application/xhtml+xml"],
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "text/html,application/xhtml+xml",
        },
      });
      const html = buffer.toString("utf8");
      pageSnippet = html
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .slice(0, 18000);
    } catch (err) {
      if (err instanceof HttpsError && err.code === "invalid-argument") {
        throw err;
      }
      logger.warn("Direct stat fetch blocked/skipped, falling back to Search:", err.message);
    }

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

    const prompt = `Extract girls' flag football statistics for the ${seasonYear} season${
      athleteName ? ` for athlete "${athleteName}"` : ""
    } from this URL: ${safeUrl}

${pageSnippet ? `PAGE TEXT EXCERPT:\n${pageSnippet}\n` : "Use Google Search to look up the stats on that URL."}

Return ONLY a valid JSON object (no markdown fences) with these exact numeric keys. Use 0 for any stat not listed:
{
  "team": "High School or Club Name if found, else empty string",
  "gp": 0,
  "passComp": 0,
  "passAtt": 0,
  "passYds": 0,
  "passTd": 0,
  "passInt": 0,
  "rushAtt": 0,
  "rushYds": 0,
  "rushTd": 0,
  "rushLong": 0,
  "rec": 0,
  "recYds": 0,
  "recTd": 0,
  "tries": 0,
  "pts": 0,
  "flagPulls": 0,
  "sacks": 0,
  "defInt": 0,
  "pbu": 0,
  "defTd": 0,
  "safeties": 0
}`;

    try {
      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents: prompt,
        config: { tools: [{ googleSearch: {} }] },
      });

      const rawText = (response.text || "").replace(/```json|```/gi, "").trim();
      const match = rawText.match(/\{[\s\S]*\}/);
      if (!match) {
        throw new Error("Could not parse statistics from that page.");
      }

      const stats = JSON.parse(match[0]);
      const sourceLabel =
        host === "maxpreps.com" || host.endsWith(".maxpreps.com")
          ? "MaxPreps"
          : host === "hudl.com" || host.endsWith(".hudl.com")
          ? "Hudl"
          : "NJ.com";

      return {
        success: true,
        seasonYear,
        source: sourceLabel,
        sourceUrl: safeUrl,
        stats,
      };
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      logger.error("importSeasonStats error:", err);
      throw new HttpsError("internal", err.message || "Stat import failed.");
    }
  }
);

// --- ADMIN USER & ATHLETE PROFILE DELETION (CLOSES ORPHAN AUTH GAP) ---
exports.adminDeleteUser = onCall({ cors: ALLOWED_ORIGINS }, async (request) => {
  const { uid: callerUid, appId: rawAppId } = await assertAdmin(request, db, request.data?.appId);

  const hasPlayerId =
    request.data?.playerId !== undefined &&
    request.data?.playerId !== null &&
    request.data?.playerId !== "";
  const hasTargetUid =
    request.data?.targetUid !== undefined &&
    request.data?.targetUid !== null &&
    request.data?.targetUid !== "";

  const rawPlayerId = hasPlayerId ? assertSafeId(request.data.playerId, "playerId") : "";
  const rawTargetUid = hasTargetUid ? assertSafeId(request.data.targetUid, "targetUid") : "";

  if (!rawPlayerId && !rawTargetUid) {
    throw new HttpsError("invalid-argument", "Either playerId or targetUid must be provided.");
  }

  // Resolve target Auth UID from request, public player doc, or private playerPii doc
  let resolvedUid = rawTargetUid;
  const playerRef = rawPlayerId
    ? db.doc(`artifacts/${rawAppId}/public/data/players/${rawPlayerId}`)
    : null;
  const playerPiiRef = rawPlayerId ? getPlayerPiiRef(rawAppId, rawPlayerId) : null;

  let playerData = null;
  let playerPiiData = null;
  if (playerRef && playerPiiRef) {
    const [playerSnap, playerPiiSnap] = await Promise.all([
      playerRef.get(),
      playerPiiRef.get(),
    ]);
    if (playerSnap.exists) {
      playerData = playerSnap.data() || {};
    }
    if (playerPiiSnap.exists) {
      playerPiiData = playerPiiSnap.data() || {};
    }
    const pii = resolvePlayerPii(playerData, playerPiiData);
    if (!resolvedUid && pii.athleteUid) {
      resolvedUid = pii.athleteUid;
    }

    // Fallback: look up Auth UID by athleteEmail from playerPii (fallback to legacy player doc)
    if (!resolvedUid && pii.athleteEmail) {
      try {
        const userRecord = await getAuth().getUserByEmail(pii.athleteEmail);
        resolvedUid = userRecord.uid;
      } catch (lookupErr) {
        if (lookupErr?.code !== "auth/user-not-found") {
          logger.error("adminDeleteUser email lookup error:", lookupErr);
          throw new HttpsError("internal", "Failed to resolve linked Auth account.");
        }
      }
    }
  }

  // Self-Delete Guard: never let an Admin lock themselves out
  if (resolvedUid && resolvedUid === callerUid) {
    throw new HttpsError("failed-precondition", "Admins cannot delete their own account.");
  }

  // Delete Firebase Auth record (treat auth/user-not-found as non-fatal for manually added athletes)
  let authDeleted = false;
  if (resolvedUid) {
    try {
      await getAuth().deleteUser(resolvedUid);
      authDeleted = true;
    } catch (authErr) {
      if (authErr?.code === "auth/user-not-found") {
        authDeleted = false;
      } else {
        logger.error("adminDeleteUser auth delete error:", authErr);
        throw new HttpsError("internal", authErr?.message || "Failed to delete Auth account.");
      }
    }

    // Clean up auxiliary athlete/family/parent account docs if present
    await Promise.all([
      db.doc(`artifacts/${rawAppId}/public/data/athletes/${resolvedUid}`).delete().catch(() => {}),
      db.doc(`artifacts/${rawAppId}/public/data/parents/${resolvedUid}`).delete().catch(() => {}),
      db.doc(`artifacts/${rawAppId}/public/data/families/${resolvedUid}`).delete().catch(() => {}),
    ]);
  }

  // Delete BOTH public player profile and private playerPii documents (zero orphaned PII)
  if (playerRef && playerPiiRef) {
    await Promise.all([
      playerRef.delete(),
      playerPiiRef.delete().catch(() => {}),
    ]);
  }

  return { deleted: true, authDeleted };
});

// --- SANITIZED PUBLIC LEADERBOARD PREVIEW SYNC (FIRESTORE TRIGGER + ADMIN BACKFILL) ---
exports.syncPublicLeaderboardPreview = onDocumentWritten(
  {
    document: "artifacts/{appId}/public/data/players/{playerId}",
    maxInstances: 5,
  },
  async (event) => {
    try {
      const beforeSnap = event.data?.before;
      const afterSnap = event.data?.after;
      if (beforeSnap?.exists && afterSnap?.exists) {
        if (!hasPreviewRelevantChange(beforeSnap.data(), afterSnap.data())) {
          return;
        }
      }

      const cleanAppId = assertSafeId(event.params?.appId, "appId");
      await syncLeaderboardPreviewForApp(db, cleanAppId);
    } catch (err) {
      logger.error("syncPublicLeaderboardPreview failed", {
        code: err?.code || "internal",
        message: err?.message || "Failed to sync public leaderboard preview.",
      });
    }
  }
);

exports.backfillLeaderboardPreview = onCall(
  { cors: ALLOWED_ORIGINS, maxInstances: 2 },
  async (request) => {
    const { appId } = await assertAdmin(request, db, request.data?.appId);
    try {
      const preview = await syncLeaderboardPreviewForApp(db, appId);
      return {
        success: true,
        appId,
        totalActive: preview.totalActive,
        verifiedCount: preview.verifiedCount,
        gradYears: preview.gradYears,
        topFiveCount: preview.topFive.length,
        updatedAt: preview.updatedAt,
      };
    } catch (err) {
      if (err instanceof HttpsError) throw err;
      logger.error("backfillLeaderboardPreview failed", {
        code: err?.code || "internal",
        message: err?.message || "Backfill failed.",
      });
      throw new HttpsError("internal", "Unable to backfill public leaderboard preview.");
    }
  }
);

// --- 14. FOOTER WEEKLY FLAG BRIEFING (MAILERLITE) ---
exports.subscribeBriefing = onRequest(
  {
    cors: ALLOWED_ORIGINS,
    maxInstances: 10,
    secrets: [mailerliteApiKey, mailerliteBriefingGroupId],
  },
  async (req, res) => {
    if (req.method !== "POST") {
      res.set("Allow", "POST");
      return res.status(405).json({ ok: false, error: "Method not allowed." });
    }

    const headerCheck = validatePublicFormHeaders(req, ALLOWED_ORIGINS);
    if (!headerCheck.ok) {
      return res.status(headerCheck.status).json({ ok: false, error: headerCheck.error });
    }

    const body = parseJsonBody(req);
    if (!body) {
      return res.status(400).json({ ok: false, error: "Invalid JSON request body." });
    }

    const validation = validateBriefingPayload(body);
    if (validation.honeypot) {
      return res.status(200).json({ ok: true });
    }
    if (validation.error) {
      return res.status(400).json({ ok: false, error: validation.error });
    }

    const ipHash = hashClientIp(req);
    try {
      await enforceRateLimit(db, `subscribeBriefing_${ipHash}`, {
        maxRequests: PUBLIC_FORM_RATE_LIMIT_MAX,
        windowMs: PUBLIC_FORM_RATE_LIMIT_WINDOW_MS,
        message: "Too many subscription attempts. Please try again in 15 minutes.",
      });
    } catch (err) {
      if (err instanceof HttpsError && err.code === "resource-exhausted") {
        return res.status(429).json({
          ok: false,
          error: "Too many subscription attempts. Please try again in 15 minutes.",
        });
      }
      logger.error("subscribeBriefing rate limit error", { message: err?.message });
      return res.status(500).json({
        ok: false,
        error: "Unable to complete subscription right now. Please try again later.",
      });
    }

    const apiKey = String(mailerliteApiKey.value() || "").trim();
    const groupId = String(mailerliteBriefingGroupId.value() || "").trim();
    if (!apiKey || !groupId) {
      logger.error("subscribeBriefing configuration error: missing required secret");
      return res.status(500).json({
        ok: false,
        error: "Unable to complete subscription right now. Please try again later.",
      });
    }

    try {
      const upstream = await fetch("https://connect.mailerlite.com/api/subscribers", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          email: validation.email,
          groups: [groupId],
          status: "active",
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (upstream.ok || upstream.status === 409) {
        return res.status(200).json({ ok: true });
      }

      let upstreamText = "";
      try {
        upstreamText = await upstream.text();
      } catch {
        upstreamText = "";
      }
      if (upstream.status === 422 && /already|exists|subscribed/i.test(upstreamText)) {
        return res.status(200).json({ ok: true });
      }

      logger.error("subscribeBriefing upstream failure", { status: upstream.status });
      return res.status(502).json({
        ok: false,
        error: "Unable to complete subscription right now. Please try again later.",
      });
    } catch (err) {
      logger.error("subscribeBriefing request error", {
        name: err?.name,
        message: err?.message,
      });
      return res.status(502).json({
        ok: false,
        error: "Unable to complete subscription right now. Please try again later.",
      });
    }
  }
);

// --- 15. FOOTER CONTACT MODAL (RESEND) ---
exports.sendContactEmail = onRequest(
  {
    cors: ALLOWED_ORIGINS,
    maxInstances: 10,
    secrets: [resendApiKey],
  },
  async (req, res) => {
    if (req.method !== "POST") {
      res.set("Allow", "POST");
      return res.status(405).json({ ok: false, error: "Method not allowed." });
    }

    const headerCheck = validatePublicFormHeaders(req, ALLOWED_ORIGINS);
    if (!headerCheck.ok) {
      return res.status(headerCheck.status).json({ ok: false, error: headerCheck.error });
    }

    const body = parseJsonBody(req);
    if (!body) {
      return res.status(400).json({ ok: false, error: "Invalid JSON request body." });
    }

    const validation = validateContactPayload(body);
    if (validation.honeypot) {
      return res.status(200).json({ ok: true });
    }
    if (validation.error) {
      return res.status(400).json({ ok: false, error: validation.error });
    }

    const ipHash = hashClientIp(req);
    try {
      await enforceRateLimit(db, `sendContactEmail_${ipHash}`, {
        maxRequests: PUBLIC_FORM_RATE_LIMIT_MAX,
        windowMs: PUBLIC_FORM_RATE_LIMIT_WINDOW_MS,
        message: "Too many messages sent recently. Please try again in 15 minutes.",
      });
    } catch (err) {
      if (err instanceof HttpsError && err.code === "resource-exhausted") {
        return res.status(429).json({
          ok: false,
          error: "Too many messages sent recently. Please try again in 15 minutes.",
        });
      }
      logger.error("sendContactEmail rate limit error", { message: err?.message });
      return res.status(500).json({
        ok: false,
        error: "Unable to send your message right now. Please email support@rushlineratings.com directly.",
      });
    }

    const apiKey = String(resendApiKey.value() || "").trim();
    if (!apiKey) {
      logger.error("sendContactEmail configuration error: missing required secret");
      return res.status(500).json({
        ok: false,
        error: "Unable to send your message right now. Please email support@rushlineratings.com directly.",
      });
    }

    try {
      const payload = buildContactEmailPayload(validation.data);
      const upstream = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000),
      });

      if (upstream.ok) {
        return res.status(200).json({ ok: true });
      }

      logger.error("sendContactEmail upstream failure", { status: upstream.status });
      return res.status(502).json({
        ok: false,
        error: "Unable to send your message right now. Please email support@rushlineratings.com directly.",
      });
    } catch (err) {
      logger.error("sendContactEmail request error", {
        name: err?.name,
        message: err?.message,
      });
      return res.status(502).json({
        ok: false,
        error: "Unable to send your message right now. Please email support@rushlineratings.com directly.",
      });
    }
  }
);

// --- 16. SELF-REGISTRATION FOR FREE ATHLETE / PARENT PROFILES ---
exports.registerSelfSignupProfile = onCall(
  { cors: ALLOWED_ORIGINS, maxInstances: 10 },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required to create a profile.");
    }

    const uid = request.auth.uid;
    const callerEmail =
      typeof request.auth.token?.email === "string"
        ? request.auth.token.email.trim().toLowerCase()
        : "";
    if (!callerEmail) {
      throw new HttpsError(
        "failed-precondition",
        "Authenticated account must have an email address."
      );
    }

    const validated = validateSelfSignupPayload(request.data || {});

    await enforceRateLimit(db, `selfSignup_${uid}`, {
      maxRequests: 5,
      windowMs: 60 * 60 * 1000,
      uid,
      message: "Too many registration attempts. Please try again later.",
    });

    const collectionName = validated.role === "parent" ? "parents" : "athletes";
    const userDocRef = db.doc(`artifacts/${validated.appId}/public/data/${collectionName}/${uid}`);
    const athleteUserRef = db.doc(`artifacts/${validated.appId}/public/data/athletes/${uid}`);
    const parentUserRef = db.doc(`artifacts/${validated.appId}/public/data/parents/${uid}`);
    const recruiterUserRef = db.doc(`artifacts/${validated.appId}/public/data/recruiters/${uid}`);
    const playersColRef = db.collection(`artifacts/${validated.appId}/public/data/players`);
    const now = Date.now();
    const generatedAccessCode = generateServerAccessCode();

    try {
      const result = await db.runTransaction(async (tx) => {
        const [athleteUserSnap, parentUserSnap, recruiterUserSnap] = await Promise.all([
          tx.get(athleteUserRef),
          tx.get(parentUserRef),
          tx.get(recruiterUserRef),
        ]);

        if (recruiterUserSnap.exists) {
          throw new HttpsError(
            "failed-precondition",
            "Recruiter accounts cannot self-register an athlete profile."
          );
        }

        for (const existingSnap of [athleteUserSnap, parentUserSnap]) {
          if (existingSnap.exists) {
            const existing = existingSnap.data() || {};
            if (typeof existing.linkedAthleteId === "string" && existing.linkedAthleteId.trim()) {
              return {
                athleteId: existing.linkedAthleteId.trim(),
                alreadyRegistered: true,
              };
            }
          }
        }

        const newPlayerRef = playersColRef.doc();
        const newPiiRef = getPlayerPiiRef(validated.appId, newPlayerRef.id);

        // Public player doc: strictly NON-PII fields, explicit isVerified: false
        const publicPlayerDoc = {
          name: validated.athleteName,
          primaryPos: validated.primaryPos,
          gradYear: validated.gradYear,
          city: validated.city,
          state: validated.state,
          externalClub: validated.externalClub,
          isVerified: false,
          isHidden: false,
          profileHidden: false,
          metrics: {},
          combineHistory: [],
          views: 0,
          athleteUid: validated.role === "athlete" ? uid : null,
          guardianUid: validated.role === "parent" ? uid : null,
          guardianUids: validated.role === "parent" ? [uid] : [],
          hasGuardianEmail: Boolean(
            validated.role === "parent" ? callerEmail : validated.guardianEmail
          ),
          createdAt: now,
          updatedAt: now,
        };

        // Private minor PII doc: contact details & family access code isolated here ONLY
        const privatePiiDoc = {
          accessCode: generatedAccessCode,
          athleteUid: validated.role === "athlete" ? uid : null,
          guardianUid: validated.role === "parent" ? uid : null,
          athleteEmail: validated.role === "athlete" ? callerEmail : "",
          guardianEmail:
            validated.role === "parent" ? callerEmail : validated.guardianEmail,
          guardianName:
            validated.role === "parent" ? validated.fullName : validated.guardianName,
          athletePhone: validated.role === "athlete" ? validated.phone : "",
          guardianPhone: validated.role === "parent" ? validated.phone : "",
          updatedAt: now,
        };
        if (
          validated.role === "parent" &&
          (validated.address || validated.city || validated.state || validated.zip)
        ) {
          privatePiiDoc.familyAddress = {
            address: validated.address,
            city: validated.city,
            state: validated.state,
            zip: validated.zip,
          };
        }

        tx.set(newPlayerRef, publicPlayerDoc);
        tx.set(newPiiRef, privatePiiDoc);
        tx.set(userDocRef, {
          email: callerEmail,
          uid,
          role: validated.role,
          fullName: validated.fullName,
          phone: validated.phone,
          linkedAthleteId: newPlayerRef.id,
          linkedAt: now,
          selfRegistered: true,
        });

        return {
          athleteId: newPlayerRef.id,
          alreadyRegistered: false,
        };
      });

      return {
        success: true,
        athleteId: result.athleteId,
        role: validated.role,
        alreadyRegistered: result.alreadyRegistered,
      };
    } catch (err) {
      logger.error("registerSelfSignupProfile Error:", err);
      if (err instanceof HttpsError) throw err;
      throw new HttpsError("internal", "Unable to create your profile right now.");
    }
  }
);

// --- 17. BRANDED WELCOME / CONFIRMATION EMAIL (RESEND) ---
exports.sendWelcomeEmail = onCall(
  {
    cors: ALLOWED_ORIGINS,
    maxInstances: 10,
    secrets: [resendApiKey],
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    const uid = request.auth.uid;
    const callerEmail =
      typeof request.auth.token?.email === "string"
        ? request.auth.token.email.trim().toLowerCase()
        : "";
    if (!callerEmail) {
      return { ok: false, skipped: true };
    }

    const rawRole = typeof request.data?.role === "string" ? request.data.role.trim().toLowerCase() : "athlete";
    const role = ["athlete", "parent", "recruiter"].includes(rawRole) ? rawRole : "athlete";
    const name = sanitizeOptionalString(request.data?.name, "name", 120);

    try {
      await enforceRateLimit(db, `welcomeEmail_${uid}`, {
        maxRequests: 2,
        windowMs: 24 * 60 * 60 * 1000,
        uid,
        message: "Welcome email already sent recently.",
      });
    } catch (err) {
      if (err instanceof HttpsError && err.code === "resource-exhausted") {
        return { ok: true, deduplicated: true };
      }
      logger.error("sendWelcomeEmail rate limit error", { message: err?.message });
      return { ok: false };
    }

    let apiKey = "";
    try {
      apiKey = String(resendApiKey.value() || "").trim();
    } catch {
      apiKey = "";
    }
    if (!apiKey) {
      logger.warn("sendWelcomeEmail skipped: RESEND_API_KEY secret unavailable");
      return { ok: false, skipped: true };
    }

    try {
      const payload = buildWelcomeEmailPayload({
        role,
        name,
        email: callerEmail,
      });

      const upstream = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000),
      });

      if (upstream.ok) {
        return { ok: true };
      }

      logger.error("sendWelcomeEmail upstream failure", { status: upstream.status });
      return { ok: false };
    } catch (err) {
      logger.error("sendWelcomeEmail request error", {
        name: err?.name,
        message: err?.message,
      });
      return { ok: false };
    }
  }
);

// --- 18. LINK CLINIC ACCESS CODE (UPGRADE FREE ATHLETE TO VERIFIED WITHOUT DUPLICATES) ---
exports.linkClinicAccessCode = onCall(
  {
    enforceAppCheck: true,
    cors: ALLOWED_ORIGINS,
    maxInstances: 10,
    secrets: [clinicCodePepper],
  },
  async (request) => {
    if (!request.auth || !request.auth.uid) {
      throw new HttpsError("unauthenticated", "Authentication required.");
    }

    try {
      const data = request.data || {};
      const cleanAppId = assertSafeId(data.appId, "appId");
      const cleanPlayerId = assertSafeId(data.playerId, "playerId");
      const normalizedCode = normalizeClinicAccessCode(data.accessCode);

      let pepper = "";
      try {
        pepper = String(clinicCodePepper.value() || "").trim();
      } catch {
        pepper = String(process.env.CLINIC_CODE_PEPPER || "").trim();
      }
      if (!pepper) {
        logger.error("linkClinicAccessCode configuration error: missing CLINIC_CODE_PEPPER");
        throw new HttpsError("internal", "Unable to verify clinic code right now.");
      }

      const uid = request.auth.uid;
      const uidHash = sha256Hex(uid).slice(0, 32);
      const rawIp = extractClientIp(request.rawRequest);
      const ipHash = hashClientIp(request.rawRequest);
      const hasRealIp = rawIp !== "unknown";
      const codeHash = hashClinicCode(normalizedCode, pepper);

      const rateLimitRef = db.doc(
        `artifacts/${cleanAppId}/public/data/rateLimits/clinic_link_${uidHash}`
      );
      const ipRateLimitRef = hasRealIp
        ? db.doc(`artifacts/${cleanAppId}/public/data/rateLimits/clinic_link_ip_${ipHash}`)
        : null;
      const codeRef = db.doc(`artifacts/${cleanAppId}/public/data/clinicCodes/${codeHash}`);
      const playerRef = db.doc(`artifacts/${cleanAppId}/public/data/players/${cleanPlayerId}`);
      const auditRef = db.collection(`artifacts/${cleanAppId}/public/data/auditLogs`).doc();
      const mergeCandidateRef = db
        .collection(`artifacts/${cleanAppId}/public/data/mergeCandidates`)
        .doc();

      const txResult = await db.runTransaction(async (tx) => {
        const now = Date.now();

        const reads = [tx.get(rateLimitRef), tx.get(codeRef), tx.get(playerRef)];
        if (ipRateLimitRef) reads.push(tx.get(ipRateLimitRef));
        const snaps = await Promise.all(reads);

        const rateSnap = snaps[0];
        const codeSnap = snaps[1];
        const playerSnap = snaps[2];
        const ipRateSnap = ipRateLimitRef ? snaps[3] : null;

        const pruneBucket = (snap) => {
          const raw = snap && snap.exists ? snap.data() || {} : {};
          const failedTimestamps = Array.isArray(raw.failedTimestamps)
            ? raw.failedTimestamps.filter(
                (ts) => typeof ts === "number" && now - ts < CLINIC_LINK_FAILED_WINDOW_MS
              )
            : [];
          const attemptTimestamps = Array.isArray(raw.attemptTimestamps)
            ? raw.attemptTimestamps.filter(
                (ts) => typeof ts === "number" && now - ts < CLINIC_LINK_TOTAL_WINDOW_MS
              )
            : [];
          return { failedTimestamps, attemptTimestamps };
        };

        const uidBucket = pruneBucket(rateSnap);
        const ipBucket = ipRateSnap ? pruneBucket(ipRateSnap) : null;

        const uidExceeded =
          uidBucket.failedTimestamps.length >= CLINIC_LINK_MAX_FAILED_15M ||
          uidBucket.attemptTimestamps.length >= CLINIC_LINK_MAX_TOTAL_24H;
        const ipExceeded =
          ipBucket !== null &&
          (ipBucket.failedTimestamps.length >= CLINIC_LINK_MAX_FAILED_15M ||
            ipBucket.attemptTimestamps.length >= CLINIC_LINK_MAX_TOTAL_24H);

        if (uidExceeded || ipExceeded) {
          return { outcome: "rate-limited" };
        }

        const recordAttempt = (isFailure) => {
          uidBucket.attemptTimestamps.push(now);
          if (isFailure) uidBucket.failedTimestamps.push(now);
          tx.set(rateLimitRef, {
            uidHash,
            ipHash,
            failedTimestamps: uidBucket.failedTimestamps,
            attemptTimestamps: uidBucket.attemptTimestamps,
            updatedAt: now,
          });
          if (ipRateLimitRef && ipBucket) {
            ipBucket.attemptTimestamps.push(now);
            if (isFailure) ipBucket.failedTimestamps.push(now);
            tx.set(ipRateLimitRef, {
              ipHash,
              failedTimestamps: ipBucket.failedTimestamps,
              attemptTimestamps: ipBucket.attemptTimestamps,
              updatedAt: now,
            });
          }
        };

        // IDOR Guard: caller must strictly own the target athlete record
        if (!playerSnap.exists) {
          recordAttempt(true);
          return { outcome: "permission-denied" };
        }
        const playerData = playerSnap.data() || {};
        if (!isStrictPlayerRecordOwner(uid, playerData)) {
          recordAttempt(true);
          return { outcome: "permission-denied" };
        }
        if (typeof playerData.mergedIntoId === "string" && playerData.mergedIntoId.trim()) {
          recordAttempt(true);
          return { outcome: "already-merged" };
        }

        // Code validation (uniform error for nonexistent, redeemed, revoked, or expired codes)
        if (!codeSnap.exists) {
          recordAttempt(true);
          return { outcome: "invalid-code" };
        }
        const codeData = codeSnap.data() || {};
        const expiresAtMs = toEpochMillis(codeData.expiresAt);
        if (codeData.status !== "unused" || expiresAtMs === null || expiresAtMs <= now) {
          recordAttempt(true);
          return { outcome: "invalid-code" };
        }

        // Optional expectedGuardianEmailHash check (requires verified Auth email)
        if (
          typeof codeData.expectedGuardianEmailHash === "string" &&
          codeData.expectedGuardianEmailHash.trim() !== ""
        ) {
          const verifiedEmail = getVerifiedAuthEmail(request);
          const expectedHash = codeData.expectedGuardianEmailHash.trim().toLowerCase();
          if (!verifiedEmail || !safeStringEqual(sha256Hex(verifiedEmail), expectedHash)) {
            recordAttempt(true);
            return { outcome: "invalid-code" };
          }
        }

        // Recompute DNA Score using v2.1 parity rules (70-75% measurables / 25-30% drills,
        // Max Speed display-only, 6th-8th grade MS scaling preserved)
        const verifiedMetrics = sanitizeVerifiedMetricsMap(
          codeData.verifiedMetrics || codeData.metrics || {}
        );
        const verifiedSpeedFlags =
          codeData.speedVerifications && typeof codeData.speedVerifications === "object"
            ? codeData.speedVerifications
            : { sprint: "laser", shuttle: "laser", lDrill: "laser" };
        const clinicCohortId =
          typeof codeData.clinicCohortId === "string" && codeData.clinicCohortId.trim()
            ? codeData.clinicCohortId.trim().slice(0, 128)
            : "default-clinic";

        const clinicEntry = {
          date:
            typeof codeData.clinicDate === "string" && codeData.clinicDate.trim()
              ? codeData.clinicDate.trim().slice(0, 32)
              : new Date(now).toISOString().slice(0, 10),
          event:
            typeof codeData.clinicEvent === "string" && codeData.clinicEvent.trim()
              ? codeData.clinicEvent.trim().slice(0, 120)
              : clinicCohortId,
          location:
            typeof codeData.clinicLocation === "string" && codeData.clinicLocation.trim()
              ? codeData.clinicLocation.trim().slice(0, 120)
              : "",
          clinicCohortId,
          verified: true,
          metrics: verifiedMetrics,
        };

        const existingHistory = Array.isArray(playerData.combineHistory)
          ? playerData.combineHistory
          : [];
        const nextCombineHistory = [...existingHistory, clinicEntry];

        const scoringPlayer = {
          primaryPos: playerData.primaryPos || codeData.primaryPos || "ATH",
          gradYear: playerData.gradYear || codeData.gradYear || null,
          grade: playerData.grade || codeData.grade || null,
          metrics: verifiedMetrics,
          combineHistory: nextCombineHistory,
          speedVerifications: verifiedSpeedFlags,
        };
        const scoreResult = calculateDNAScore({
          player: scoringPlayer,
          timingMethod: "laser",
        });

        // Silent anomaly check against cohort clinic-verified distribution
        const selfReportedMetrics =
          (playerData.selfReportedMetrics && typeof playerData.selfReportedMetrics === "object"
            ? playerData.selfReportedMetrics
            : playerData.metrics) || {};
        const anomaly = detectMetricAnomalies({
          selfReportedMetrics,
          verifiedMetrics,
          cohortDistribution: codeData.cohortDistribution || null,
        });

        const existingPublicMetrics =
          playerData.metrics && typeof playerData.metrics === "object"
            ? playerData.metrics
            : {};

        const playerUpdates = {
          isVerified: true,
          verifiedMetrics,
          metrics: { ...existingPublicMetrics, ...verifiedMetrics },
          speedVerifications: verifiedSpeedFlags,
          combineHistory: nextCombineHistory,
          dnaScore: scoreResult.dnaScore,
          dnaScoreVersion: DNA_SCORE_VERSION,
          dnaTier: scoreResult.tier,
          divisionScale: scoreResult.division,
          clinicCohortId,
          verifiedAt: now,
          mergeAnomalyFlag: anomaly.isAnomaly,
          updatedAt: now,
        };

        recordAttempt(false);
        tx.update(playerRef, playerUpdates);
        tx.update(codeRef, {
          status: "redeemed",
          redeemedByUid: uid,
          redeemedPlayerId: cleanPlayerId,
          redeemedAt: now,
        });

        if (anomaly.isAnomaly) {
          tx.set(mergeCandidateRef, {
            type: "verification_anomaly",
            status: "pending_review",
            playerId: cleanPlayerId,
            clinicCohortId,
            flaggedMetrics: anomaly.flaggedMetrics,
            createdAt: now,
          });
        }

        tx.set(auditRef, {
          action: "linkClinicAccessCode",
          actorUid: uid,
          playerId: cleanPlayerId,
          clinicCohortId,
          codeHashPrefix: codeHash.slice(0, 12),
          previousDnaScore: typeof playerData.dnaScore === "number" ? playerData.dnaScore : null,
          newDnaScore: scoreResult.dnaScore,
          dnaScoreVersion: DNA_SCORE_VERSION,
          mergeAnomalyFlag: anomaly.isAnomaly,
          createdAt: now,
        });

        return {
          outcome: "linked",
          dnaScore: scoreResult.dnaScore,
          clinicCohortId,
          verifiedAt: now,
        };
      });

      if (txResult.outcome === "rate-limited") {
        throw new HttpsError("resource-exhausted", "Too many attempts. Please try again later.");
      }
      if (txResult.outcome === "permission-denied") {
        throw new HttpsError(
          "permission-denied",
          "You do not have permission to verify this athlete profile."
        );
      }
      if (txResult.outcome === "already-merged") {
        throw new HttpsError(
          "failed-precondition",
          "This athlete profile has already been merged."
        );
      }
      if (txResult.outcome === "invalid-code") {
        throw new HttpsError("invalid-argument", "Invalid or expired code.");
      }

      return {
        success: true,
        playerId: cleanPlayerId,
        isVerified: true,
        dnaScore: txResult.dnaScore,
        dnaScoreVersion: DNA_SCORE_VERSION,
        clinicCohortId: txResult.clinicCohortId,
        verifiedAt: txResult.verifiedAt,
      };
    } catch (err) {
      logger.error("linkClinicAccessCode error", {
        code: err?.code || "internal",
        message: err?.message || "Unexpected error",
      });
      if (err instanceof HttpsError) throw err;
      throw new HttpsError("internal", "Unable to link clinic access code right now.");
    }
  }
);

// --- 19. ADMIN MERGE ATHLETE RECORDS (HUMAN-APPROVED DUPLICATE RESOLUTION) ---
exports.adminMergeAthleteRecords = onCall(
  {
    enforceAppCheck: true,
    cors: ALLOWED_ORIGINS,
    maxInstances: 10,
    secrets: [resendApiKey],
  },
  async (request) => {
    try {
      const data = request.data || {};
      const { uid: adminUid, appId: cleanAppId } = await assertAdmin(request, db, data.appId);
      const sourcePlayerId = assertSafeId(data.sourcePlayerId, "sourcePlayerId");
      const targetPlayerId = assertSafeId(data.targetPlayerId, "targetPlayerId");

      if (sourcePlayerId === targetPlayerId) {
        throw new HttpsError(
          "invalid-argument",
          "Source and target athlete records must be different."
        );
      }

      const mergeCandidateId =
        data.mergeCandidateId !== undefined &&
        data.mergeCandidateId !== null &&
        data.mergeCandidateId !== ""
          ? assertSafeId(data.mergeCandidateId, "mergeCandidateId")
          : null;
      const reason = sanitizeOptionalString(data.reason, "reason", 300);

      const sourceRef = db.doc(`artifacts/${cleanAppId}/public/data/players/${sourcePlayerId}`);
      const targetRef = db.doc(`artifacts/${cleanAppId}/public/data/players/${targetPlayerId}`);
      const sourcePiiRef = getPlayerPiiRef(cleanAppId, sourcePlayerId);
      const targetPiiRef = getPlayerPiiRef(cleanAppId, targetPlayerId);
      const candidateRef = mergeCandidateId
        ? db.doc(`artifacts/${cleanAppId}/public/data/mergeCandidates/${mergeCandidateId}`)
        : null;
      const auditRef = db.collection(`artifacts/${cleanAppId}/public/data/auditLogs`).doc();

      const txResult = await db.runTransaction(async (tx) => {
        const now = Date.now();

        const baseReads = [
          tx.get(sourceRef),
          tx.get(targetRef),
          tx.get(sourcePiiRef),
          tx.get(targetPiiRef),
        ];
        if (candidateRef) baseReads.push(tx.get(candidateRef));

        const baseSnaps = await Promise.all(baseReads);
        const sourceSnap = baseSnaps[0];
        const targetSnap = baseSnaps[1];
        const sourcePiiSnap = baseSnaps[2];
        const targetPiiSnap = baseSnaps[3];
        const candidateSnap = candidateRef ? baseSnaps[4] : null;

        if (!sourceSnap.exists || !targetSnap.exists) {
          throw new HttpsError("not-found", "Source or target athlete record not found.");
        }

        const sourceData = sourceSnap.data() || {};
        const targetData = targetSnap.data() || {};
        const sourcePiiData = sourcePiiSnap.exists ? sourcePiiSnap.data() || {} : null;
        const targetPiiData = targetPiiSnap.exists ? targetPiiSnap.data() || {} : null;

        if (typeof sourceData.mergedIntoId === "string" && sourceData.mergedIntoId.trim()) {
          throw new HttpsError(
            "failed-precondition",
            "Source athlete record has already been merged."
          );
        }
        if (typeof targetData.mergedIntoId === "string" && targetData.mergedIntoId.trim()) {
          throw new HttpsError(
            "failed-precondition",
            "Target athlete record has already been merged into another profile."
          );
        }

        // Read linked role docs for any UIDs on the source profile BEFORE writes
        const sourceUids = Array.from(
          new Set(
            [sourceData.ownerUid, sourceData.athleteUid, sourceData.guardianUid].filter(
              (v) => typeof v === "string" && v.trim() !== ""
            )
          )
        );
        const roleDocRefs = [];
        for (const linkedUid of sourceUids) {
          const safeLinkedUid = assertSafeId(linkedUid, "linkedUid");
          roleDocRefs.push(
            db.doc(`artifacts/${cleanAppId}/public/data/athletes/${safeLinkedUid}`),
            db.doc(`artifacts/${cleanAppId}/public/data/parents/${safeLinkedUid}`),
            db.doc(`artifacts/${cleanAppId}/public/data/families/${safeLinkedUid}`)
          );
        }
        const roleDocSnaps = roleDocRefs.length > 0 ? await Promise.all(roleDocRefs.map((r) => tx.get(r))) : [];

        // Preserve targetPlayerId as canonical verified record (keep clinic dnaScore & verified metrics intact)
        const targetUpdates = {
          isVerified: true,
          updatedAt: now,
        };

        const backfillStringFields = [
          "ownerUid",
          "athleteUid",
          "guardianUid",
          "avatar",
          "hudlLink",
          "hudlProfileUrl",
          "maxPrepsUrl",
          "ncsaUrl",
          "instagramReelsUrl",
          "twitter",
          "instagram",
          "youtube",
          "tiktok",
          "gpa",
          "sat",
          "satAct",
          "externalClub",
          "city",
          "state",
        ];
        for (const field of backfillStringFields) {
          const targetVal = targetData[field];
          const sourceVal = sourceData[field];
          const targetMissing =
            targetVal === undefined ||
            targetVal === null ||
            (typeof targetVal === "string" && targetVal.trim() === "");
          const sourcePresent =
            typeof sourceVal === "string" && sourceVal.trim() !== "";
          if (targetMissing && sourcePresent) {
            targetUpdates[field] = sourceVal;
          }
        }
        if (targetData.hasGuardianEmail || sourceData.hasGuardianEmail) {
          targetUpdates.hasGuardianEmail = true;
        }

        // Merge private minor PII onto targetPiiRef without touching public players doc
        const sourceResolvedPii = resolvePlayerPii(sourceData, sourcePiiData);
        const targetResolvedPii = resolvePlayerPii(targetData, targetPiiData);
        const targetPiiUpdates = { updatedAt: now };
        if (!targetPiiData?.ownerUid && (sourcePiiData?.ownerUid || sourceData.ownerUid)) {
          targetPiiUpdates.ownerUid = sourcePiiData?.ownerUid || sourceData.ownerUid;
        }
        if (!targetResolvedPii.athleteUid && sourceResolvedPii.athleteUid) {
          targetPiiUpdates.athleteUid = sourceResolvedPii.athleteUid;
        }
        if (!targetResolvedPii.guardianUid && sourceResolvedPii.guardianUid) {
          targetPiiUpdates.guardianUid = sourceResolvedPii.guardianUid;
        }
        if (!targetResolvedPii.athleteEmail && sourceResolvedPii.athleteEmail) {
          targetPiiUpdates.athleteEmail = sourceResolvedPii.athleteEmail;
        }
        if (!targetResolvedPii.guardianEmail && sourceResolvedPii.guardianEmail) {
          targetPiiUpdates.guardianEmail = sourceResolvedPii.guardianEmail;
        }
        if (!targetResolvedPii.guardianName && sourceResolvedPii.guardianName) {
          targetPiiUpdates.guardianName = sourceResolvedPii.guardianName;
        }

        // Soft-archive sourcePlayerId (preserves audit trail & DeleteAccountModal cleanup parity)
        const sourceUpdates = {
          isHidden: true,
          mergedIntoId: targetPlayerId,
          mergedAt: now,
          mergedByAdminUid: adminUid,
          updatedAt: now,
        };

        tx.update(targetRef, targetUpdates);
        if (Object.keys(targetPiiUpdates).length > 1) {
          tx.set(targetPiiRef, targetPiiUpdates, { merge: true });
        }
        tx.update(sourceRef, sourceUpdates);

        // Repoint any family/athlete role docs pointing to sourcePlayerId -> targetPlayerId
        for (let i = 0; i < roleDocSnaps.length; i++) {
          const roleSnap = roleDocSnaps[i];
          if (roleSnap.exists && roleSnap.data()?.linkedAthleteId === sourcePlayerId) {
            tx.update(roleDocRefs[i], {
              linkedAthleteId: targetPlayerId,
              updatedAt: now,
            });
          }
        }

        if (candidateRef && candidateSnap && candidateSnap.exists) {
          tx.update(candidateRef, {
            status: "merged",
            resolvedByAdminUid: adminUid,
            resolvedAt: now,
            sourcePlayerId,
            targetPlayerId,
          });
        }

        // PII-free pre/post metadata diff in auditLogs
        const preSourceMeta = buildSanitizedPlayerAuditMeta(sourceData);
        const preTargetMeta = buildSanitizedPlayerAuditMeta(targetData);
        const postSourceMeta = buildSanitizedPlayerAuditMeta({ ...sourceData, ...sourceUpdates });
        const postTargetMeta = buildSanitizedPlayerAuditMeta({ ...targetData, ...targetUpdates });

        tx.set(auditRef, {
          action: "adminMergeAthleteRecords",
          actorUid: adminUid,
          sourcePlayerId,
          targetPlayerId,
          mergeCandidateId,
          reason,
          preState: {
            source: preSourceMeta,
            target: preTargetMeta,
          },
          postState: {
            source: postSourceMeta,
            target: postTargetMeta,
          },
          createdAt: now,
        });

        // Resolve confirmation email recipients (deduplicated, never written to auditLogs)
        const candidateEmails = [
          targetPiiUpdates.guardianEmail || targetResolvedPii.guardianEmail,
          targetPiiUpdates.athleteEmail || targetResolvedPii.athleteEmail,
        ];
        const recipientEmails = Array.from(
          new Set(candidateEmails.map((e) => validateEmailInput(e)).filter(Boolean))
        );

        return {
          mergedAt: now,
          auditLogId: auditRef.id,
          athleteName: targetData.name || sourceData.name || "your athlete",
          recipientEmails,
        };
      });

      // Send plainspoken confirmation email via Resend AFTER commit
      let emailSent = false;
      let apiKey = "";
      try {
        apiKey = String(resendApiKey.value() || "").trim();
      } catch {
        apiKey = "";
      }

      if (apiKey && txResult.recipientEmails.length > 0) {
        for (const recipientEmail of txResult.recipientEmails) {
          try {
            const payload = buildMergeConfirmationEmailPayload({
              email: recipientEmail,
              athleteName: txResult.athleteName,
              targetPlayerId,
            });
            const upstream = await fetch("https://api.resend.com/emails", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json",
                Accept: "application/json",
              },
              body: JSON.stringify(payload),
              signal: AbortSignal.timeout(10000),
            });
            if (upstream.ok) {
              emailSent = true;
            } else {
              logger.error("adminMergeAthleteRecords confirmation email upstream failure", {
                status: upstream.status,
              });
            }
          } catch (mailErr) {
            logger.error("adminMergeAthleteRecords confirmation email request error", {
              name: mailErr?.name,
              message: mailErr?.message,
            });
          }
        }
      }

      return {
        success: true,
        sourcePlayerId,
        targetPlayerId,
        mergedAt: txResult.mergedAt,
        auditLogId: txResult.auditLogId,
        emailSent,
      };
    } catch (err) {
      logger.error("adminMergeAthleteRecords error", {
        code: err?.code || "internal",
        message: err?.message || "Unexpected error",
      });
      if (err instanceof HttpsError) throw err;
      throw new HttpsError("internal", "Unable to merge athlete records right now.");
    }
  }
);

// --- 20. ADMIN BULK CLINIC ACCESS CODE CSV IMPORT ---
exports.adminImportClinicCodes = onCall(
  {
    enforceAppCheck: true,
    cors: ALLOWED_ORIGINS,
    maxInstances: 10,
    secrets: [clinicCodePepper],
  },
  async (request) => {
    try {
      const data = request.data || {};
      const { uid: adminUid, appId: cleanAppId } = await assertAdmin(request, db, data.appId);

      let pepper = "";
      try {
        pepper = String(clinicCodePepper.value() || "").trim();
      } catch {
        pepper = String(process.env.CLINIC_CODE_PEPPER || "").trim();
      }
      if (!pepper) {
        logger.error("adminImportClinicCodes configuration error: missing CLINIC_CODE_PEPPER");
        throw new HttpsError("internal", "Unable to import clinic codes right now.");
      }

      const clinicDate = sanitizeOptionalString(data.clinicDate, "clinicDate", 32);
      const clinicEvent = sanitizeOptionalString(data.clinicEvent, "clinicEvent", 120);
      const clinicLocation = sanitizeOptionalString(data.clinicLocation, "clinicLocation", 120);

      const batchPlan = prepareClinicImportBatch({
        rows: data.rows,
        clinicCohortId: data.clinicCohortId,
        expiresDays: data.expiresDays,
        clinicDate,
        clinicEvent,
        clinicLocation,
        pepper,
        actorUid: adminUid,
        now: Date.now(),
      });

      const batch = db.batch();
      for (const item of batchPlan.codeWrites) {
        const codeRef = db.doc(
          `artifacts/${cleanAppId}/public/data/clinicCodes/${item.codeHash}`
        );
        batch.set(codeRef, item.docData);
      }

      const auditRef = db.collection(`artifacts/${cleanAppId}/public/data/auditLogs`).doc();
      batch.set(auditRef, batchPlan.auditLog);

      await batch.commit();

      return {
        success: true,
        clinicCohortId: batchPlan.clinicCohortId,
        createdCount: batchPlan.codeWrites.length,
        skippedRows: batchPlan.skippedRows,
        mailerliteRows: batchPlan.mailerliteRows,
      };
    } catch (err) {
      logger.error("adminImportClinicCodes error", {
        code: err?.code || "internal",
        message: err?.message || "Unexpected error",
      });
      if (err instanceof HttpsError) throw err;
      throw new HttpsError("internal", "Unable to import clinic codes right now.");
    }
  }
);

// --- 20B. ADMIN DISPATCH CLINIC ACCESS CODES (RESEND PRIMARY + NON-BLOCKING MAILERLITE SYNC) ---
exports.dispatchClinicAccessCodes = onCall(
  {
    enforceAppCheck: true,
    cors: ALLOWED_ORIGINS,
    maxInstances: 10,
    timeoutSeconds: 540,
    secrets: [resendApiKey, mailerliteApiKey, mailerliteClinicGroupId],
  },
  async (request) => {
    try {
      let resolvedResendKey = "";
      try {
        resolvedResendKey = String(resendApiKey.value() || "").trim();
      } catch {
        resolvedResendKey = String(process.env.RESEND_API_KEY || "").trim();
      }

      let resolvedMailerLiteKey = "";
      try {
        resolvedMailerLiteKey = String(mailerliteApiKey.value() || "").trim();
      } catch {
        resolvedMailerLiteKey = String(process.env.MAILERLITE_API_KEY || "").trim();
      }

      let resolvedMailerLiteClinicGroupId = "";
      try {
        resolvedMailerLiteClinicGroupId = String(mailerliteClinicGroupId.value() || "").trim();
      } catch {
        resolvedMailerLiteClinicGroupId = String(
          process.env.MAILERLITE_CLINIC_GROUP_ID || ""
        ).trim();
      }

      return await executeDispatchClinicAccessCodesRequest({
        request,
        db,
        resendApiKey: resolvedResendKey,
        mailerliteApiKey: resolvedMailerLiteKey,
        mailerliteClinicGroupId: resolvedMailerLiteClinicGroupId,
        logger,
      });
    } catch (err) {
      logger.error("dispatchClinicAccessCodes error", {
        code: err?.code || "internal",
        message: redactSensitiveText(err?.message || "Unexpected error"),
      });
      if (err instanceof HttpsError) {
        throw new HttpsError(err.code, redactSensitiveText(err.message));
      }
      throw new HttpsError("internal", "Unable to dispatch clinic access codes right now.");
    }
  }
);

// --- SHARED SERVER-SIDE VERCEL DEPLOY HOOK TRIGGER (NEVER EXPOSED AS VITE_*) ---
async function triggerVercelDeployHookServer({ reason = "admin_approval", entityId = "" } = {}) {
  const hookUrl = String(process.env.VERCEL_DEPLOY_HOOK_URL || "").trim();
  if (!hookUrl) {
    logger.info("triggerVercelDeployHookServer skipped: VERCEL_DEPLOY_HOOK_URL not configured", {
      reason,
      entityId,
    });
    return { success: true, triggered: false, reason: "hook_not_configured" };
  }

  if (!/^https:\/\/api\.vercel\.com\/v1\/integrations\/deploy\/[a-zA-Z0-9/_-]+$/.test(hookUrl)) {
    logger.error("triggerVercelDeployHookServer invalid deploy hook URL format");
    throw new HttpsError("failed-precondition", "Invalid Vercel deploy hook configuration.");
  }

  const upstream = await fetch(hookUrl, {
    method: "POST",
    signal: AbortSignal.timeout(10000),
  });

  if (!upstream.ok) {
    logger.error("triggerVercelDeployHookServer upstream failure", {
      status: upstream.status,
      entityId,
      reason,
    });
    throw new HttpsError("unavailable", "Unable to trigger deploy hook right now.");
  }

  logger.info("triggerVercelDeployHookServer triggered successfully", {
    status: upstream.status,
    entityId,
    reason,
  });

  return { success: true, triggered: true };
}

// --- 21. ADMIN-ONLY SERVER-SIDE VERCEL DEPLOY HOOK ON APPROVAL (EVENTS, COLLEGES, SANCTIONING) ---
exports.adminTriggerEventDeployHook = onCall(
  {
    enforceAppCheck: true,
    cors: ALLOWED_ORIGINS,
    maxInstances: 10,
    secrets: ["VERCEL_DEPLOY_HOOK_URL"],
  },
  async (request) => {
    try {
      const data = request.data || {};
      await assertAdmin(request, db, data.appId);

      const entityId = sanitizeOptionalString(data.eventId || data.entityId, "eventId", 128);
      const reason = sanitizeOptionalString(data.reason, "reason", 64) || "event_approved";
      return await triggerVercelDeployHookServer({ reason, entityId });
    } catch (err) {
      logger.error("adminTriggerEventDeployHook error", {
        code: err?.code || "internal",
        message: err?.message || "Unexpected error",
      });
      if (err instanceof HttpsError) throw err;
      throw new HttpsError("internal", "Unable to trigger deploy hook right now.");
    }
  }
);

// --- 22. NIGHTLY STEP 2.8 EVENT LINK-HEALTH & AUTO-ARCHIVE JOB ---
exports.scheduledEventLinkHealth = onSchedule(
  {
    schedule: "0 3 * * *",
    timeZone: "America/New_York",
    maxInstances: 1,
    timeoutSeconds: 180,
    secrets: ["VERCEL_DEPLOY_HOOK_URL"],
  },
  async () => {
    const appId = process.env.DNA_APP_ID || COLLEGE_APP_ID;
    const baseRef = db.collection("artifacts").doc(appId).collection("public").doc("data");
    const campsSnap = await baseRef.collection("camps").get();
    const todayStr = new Date().toISOString().split("T")[0];
    const now = Date.now();

    let archivedCount = 0;
    let flaggedBrokenCount = 0;
    let checkedCount = 0;

    for (const docSnap of campsSnap.docs) {
      const ev = docSnap.data() || {};
      const status = String(ev.status || "active").trim().toLowerCase();
      if (status === "archived") continue;

      const cutoff = String(ev.endDate || ev.date || "").trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(cutoff) && cutoff < todayStr) {
        await docSnap.ref.update({
          status: "archived",
          archivedAt: now,
          updatedAt: now,
        });
        archivedCount++;
        continue;
      }

      const regUrl = sanitizeExternalHttpUrl(ev.registrationUrl || "");
      if (!regUrl) continue;
      checkedCount++;
      try {
        const res = await fetch(regUrl, {
          method: "HEAD",
          redirect: "follow",
          signal: AbortSignal.timeout(7000),
        });
        if (res.status === 404 || res.status === 410 || res.status >= 500) {
          await docSnap.ref.update({
            status: "needs_review",
            linkHealthStatus: res.status,
            lastHealthCheckAt: now,
            updatedAt: now,
          });
          flaggedBrokenCount++;
        }
      } catch {
        // Ignore transient network errors during nightly HEAD probe
      }
    }

    await baseRef.collection("scannerMeta").doc("events").set(
      {
        lastRunAt: now,
        lastRunStatus: "success",
        archivedCount,
        flaggedBrokenCount,
        checkedCount,
        updatedAt: now,
      },
      { merge: true }
    );

    if (archivedCount > 0 || flaggedBrokenCount > 0) {
      try {
        await triggerVercelDeployHookServer({
          reason: "nightly_event_health",
          entityId: `archived:${archivedCount},flagged:${flaggedBrokenCount}`,
        });
      } catch (hookErr) {
        logger.error("scheduledEventLinkHealth deploy hook error", {
          message: hookErr?.message || String(hookErr),
        });
      }
    }

    logger.info("scheduledEventLinkHealth completed", {
      archivedCount,
      flaggedBrokenCount,
      checkedCount,
    });
  }
);
