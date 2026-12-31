// functions/profileClaimHelpers.js
// Pass 1 server-side helpers for:
//   Flow 1: Verified-email auto-claim (checkUnclaimedProfileByEmail, claimVerifiedProfileByEmail)
//   Flow 2: Athlete-to-parent invite (createParentInvite, acceptParentInvite)
//   Deletion parity: revokePendingParentInvitesForAccount
//
// Security & privacy invariants:
// - Every callable enforces request.auth != null AND request.auth.token.email_verified === true.
// - Raw invite tokens and backup codes are NEVER stored in Firestore (SHA-256 hashes only).
// - Emails, tokens, and backup codes are NEVER logged or exposed in public player docs or auditLogs.
// - All Firestore transaction reads strictly precede writes.

const crypto = require("node:crypto");
const { HttpsError } = require("firebase-functions/v2/https");
const {
  assertAdmin,
  assertSafeId,
  escapeHtml,
  getVerifiedAuthEmail,
  hashClientIp,
  sanitizeEmailSubject,
  validateEmailInput,
} = require("./securityHelpers");
const {
  buildSanitizedPlayerAuditMeta,
} = require("./clinicVerificationHelpers");

const PARENT_INVITE_TTL_MS = 72 * 60 * 60 * 1000; // 72 hours
const PARENT_INVITE_MAX_24H = 3; // 3 parent invites per 24h per athlete UID
const PARENT_INVITE_WINDOW_MS = 24 * 60 * 60 * 1000;
const FALLBACK_CODE_MAX_FAILED_15M = 5; // 5 failed fallbackCode attempts per 15 min per UID
const FALLBACK_CODE_FAILED_WINDOW_MS = 15 * 60 * 1000;
const PROFILE_CLAIM_REQ_MAX_1H = 5; // 5 public claim requests per hour per client/email
const PROFILE_CLAIM_REQ_WINDOW_MS = 60 * 60 * 1000;
const PROFILE_CLAIM_NEUTRAL_MESSAGE =
  "If your email matches our clinic records, you'll receive an invite right away. Otherwise, our team will review your request and follow up.";
const INVITE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function sha256Hex(value) {
  return crypto
    .createHash("sha256")
    .update(String(value ?? ""), "utf8")
    .digest("hex");
}

function generateInviteToken(randomBytesFn = crypto.randomBytes) {
  return randomBytesFn(32).toString("base64url");
}

function generateInviteFallbackCode(randomIntFn = crypto.randomInt) {
  const pick = (n) => {
    let out = "";
    for (let i = 0; i < n; i += 1) {
      out += INVITE_CODE_ALPHABET[randomIntFn(0, INVITE_CODE_ALPHABET.length)];
    }
    return out;
  };
  return `PR-${pick(4)}-${pick(4)}`;
}

function normalizeInviteFallbackCode(raw) {
  if (typeof raw !== "string") return "";
  return raw.trim().toUpperCase();
}

function isNonEmptyString(v) {
  return typeof v === "string" && v.trim() !== "";
}

function isBlankValue(v) {
  return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
}

function parseValidGradYear(raw) {
  if (raw === undefined || raw === null || raw === "") return null;
  const str = String(raw).trim();
  if (!/^\d{4}$/.test(str)) return null;
  const num = Number(str);
  if (!Number.isInteger(num) || num < 2020 || num > 2045) return null;
  return String(num);
}

/**
 * Shared Pass 1 / Pass 2 helper:
 * Backfill non-verified profile fields from a caller's unverified free-signup profile
 * into the target verified clinic profile (never overwriting verified metrics or dnaScore).
 * Returns the free profile ID to delete if the caller owns it and it is unverified, else null.
 */
function applyFreeProfileUpgradeBackfill({
  uid,
  targetData,
  targetUpdates,
  targetPiiUpdates,
  piiAthleteEmail,
  piiGuardianEmail,
  freePlayerSnap,
  freePiiSnap,
}) {
  if (!freePlayerSnap?.exists) return null;
  const freeData = freePlayerSnap.data() || {};
  const freePii = freePiiSnap?.exists ? freePiiSnap.data() || {} : {};
  const callerOwnsFree =
    freeData.isVerified !== true &&
    (freeData.athleteUid === uid ||
      freeData.guardianUid === uid ||
      freeData.ownerUid === uid);

  if (!callerOwnsFree) return null;

  const safeBackfillFields = [
    "avatar",
    "bio",
    "city",
    "state",
    "externalClub",
    "gpa",
    "sat",
    "satAct",
    "height",
    "weight",
    "hudlLink",
    "hudlProfileUrl",
    "maxPrepsUrl",
    "ncsaUrl",
    "instagramReelsUrl",
    "twitter",
    "instagram",
    "youtube",
    "tiktok",
    "secondaryPos",
  ];
  for (const field of safeBackfillFields) {
    if (isBlankValue(targetData[field]) && isNonEmptyString(freeData[field])) {
      targetUpdates[field] = freeData[field];
    }
  }
  for (const arrField of ["targetSchools", "offers", "awards", "coachReferences"]) {
    const targetArr = Array.isArray(targetData[arrField]) ? targetData[arrField] : [];
    const freeArr = Array.isArray(freeData[arrField]) ? freeData[arrField] : [];
    if (targetArr.length === 0 && freeArr.length > 0) {
      targetUpdates[arrField] = freeArr;
    }
  }
  if (
    freeData.recruitingChecklist &&
    typeof freeData.recruitingChecklist === "object" &&
    !targetData.recruitingChecklist
  ) {
    targetUpdates.recruitingChecklist = freeData.recruitingChecklist;
  }
  if (
    freeData.selfReportedMetrics &&
    typeof freeData.selfReportedMetrics === "object" &&
    !targetData.selfReportedMetrics
  ) {
    targetUpdates.selfReportedMetrics = freeData.selfReportedMetrics;
  }
  if (isBlankValue(targetData.guardianUid) && isNonEmptyString(freeData.guardianUid)) {
    targetUpdates.guardianUid = freeData.guardianUid;
    targetPiiUpdates.guardianUid = freeData.guardianUid;
  }
  if (isBlankValue(targetData.athleteUid) && isNonEmptyString(freeData.athleteUid)) {
    targetUpdates.athleteUid = freeData.athleteUid;
    targetPiiUpdates.athleteUid = freeData.athleteUid;
  }
  if (Array.isArray(freeData.guardianUids) && freeData.guardianUids.length > 0) {
    const existingG = Array.isArray(targetUpdates.guardianUids)
      ? targetUpdates.guardianUids
      : Array.isArray(targetData.guardianUids)
      ? targetData.guardianUids
      : [];
    targetUpdates.guardianUids = Array.from(new Set([...existingG, ...freeData.guardianUids]));
  }
  if (isBlankValue(piiGuardianEmail) && validateEmailInput(freePii.guardianEmail)) {
    const gEmail = validateEmailInput(freePii.guardianEmail);
    targetPiiUpdates.guardianEmail = gEmail;
    targetPiiUpdates.parentEmail = gEmail;
    targetUpdates.hasGuardianEmail = true;
    targetUpdates.parentLinkPending = false;
  }
  if (isBlankValue(piiAthleteEmail) && validateEmailInput(freePii.athleteEmail)) {
    targetPiiUpdates.athleteEmail = validateEmailInput(freePii.athleteEmail);
  }

  return freePlayerSnap.id;
}

/**
 * Strictly enforce authenticated user + verified email token claim.
 */
function requireVerifiedAuth(request) {
  if (!request?.auth?.uid) {
    throw new HttpsError("unauthenticated", "Please sign in to continue.");
  }
  const verifiedEmail = getVerifiedAuthEmail(request);
  if (!verifiedEmail) {
    throw new HttpsError(
      "failed-precondition",
      "Please verify your email address before continuing."
    );
  }
  return {
    uid: assertSafeId(request.auth.uid, "uid"),
    verifiedEmail,
  };
}

/**
 * Find an unclaimed verified clinic profile matching the caller's verified email
 * via server-only private/data/playerPii lookups. Never exposes raw emails to caller.
 */
async function findUnclaimedVerifiedMatchByEmail({ db, appId, uid, verifiedEmail }) {
  const piiCol = db.collection(`artifacts/${appId}/private/data/playerPii`);
  const playersCol = db.collection(`artifacts/${appId}/public/data/players`);

  // Check if user already owns/links a verified profile
  const [alreadyAthSnap, alreadyGuardSnap, alreadyGuardListSnap] = await Promise.all([
    playersCol.where("athleteUid", "==", uid).get().catch(() => ({ docs: [] })),
    playersCol.where("guardianUid", "==", uid).get().catch(() => ({ docs: [] })),
    playersCol.where("guardianUids", "array-contains", uid).get().catch(() => ({ docs: [] })),
  ]);

  const linkedExistingDocs = new Map();
  for (const snap of [alreadyAthSnap, alreadyGuardSnap, alreadyGuardListSnap]) {
    for (const d of snap?.docs || []) {
      linkedExistingDocs.set(d.id, d.data() || {});
    }
  }
  for (const [, pData] of linkedExistingDocs.entries()) {
    if (pData.isVerified === true && !isNonEmptyString(pData.mergedIntoId)) {
      return { found: false, alreadyVerified: true };
    }
  }

  // Query private playerPii by verified email (athleteEmail, guardianEmail, parentEmail)
  const [athPiiSnap, guardPiiSnap, parentPiiSnap] = await Promise.all([
    piiCol.where("athleteEmail", "==", verifiedEmail).get().catch(() => ({ docs: [] })),
    piiCol.where("guardianEmail", "==", verifiedEmail).get().catch(() => ({ docs: [] })),
    piiCol.where("parentEmail", "==", verifiedEmail).get().catch(() => ({ docs: [] })),
  ]);

  const candidates = [];
  const seenIds = new Set();

  for (const d of athPiiSnap?.docs || []) {
    if (seenIds.has(d.id)) continue;
    seenIds.add(d.id);
    candidates.push({ playerId: d.id, matchRole: "athlete", piiData: d.data() || {} });
  }
  for (const snap of [guardPiiSnap, parentPiiSnap]) {
    for (const d of snap?.docs || []) {
      if (seenIds.has(d.id)) continue;
      seenIds.add(d.id);
      candidates.push({ playerId: d.id, matchRole: "parent", piiData: d.data() || {} });
    }
  }

  for (const cand of candidates) {
    const pSnap = await db.doc(`artifacts/${appId}/public/data/players/${cand.playerId}`).get();
    if (!pSnap.exists) continue;
    const pData = pSnap.data() || {};
    if (pData.isVerified !== true || isNonEmptyString(pData.mergedIntoId)) continue;

    if (cand.matchRole === "athlete") {
      if (isNonEmptyString(pData.athleteUid) && pData.athleteUid !== uid) continue;
    } else {
      const existingGuardUids = Array.isArray(pData.guardianUids) ? pData.guardianUids : [];
      if (
        (isNonEmptyString(pData.guardianUid) && pData.guardianUid !== uid) ||
        existingGuardUids.includes(uid)
      ) {
        continue;
      }
    }

    return {
      found: true,
      alreadyVerified: false,
      playerId: cand.playerId,
      matchRole: cand.matchRole,
      athleteName: pData.name || "Verified Athlete",
      gradYear: pData.gradYear ?? null,
      primaryPos: pData.primaryPos || "ATH",
      dnaScore: typeof pData.dnaScore === "number" && pData.dnaScore > 0 ? pData.dnaScore : null,
    };
  }

  return { found: false, alreadyVerified: false };
}

/**
 * Callable 1: checkUnclaimedProfileByEmail
 */
async function executeCheckUnclaimedProfileByEmail({ request, db } = {}) {
  const { uid, verifiedEmail } = requireVerifiedAuth(request);
  const cleanAppId = assertSafeId(request?.data?.appId, "appId");

  return await findUnclaimedVerifiedMatchByEmail({
    db,
    appId: cleanAppId,
    uid,
    verifiedEmail,
  });
}

/**
 * Callable 2: claimVerifiedProfileByEmail
 * Atomically links the verified clinic profile to the authenticated user and merges/removes
 * any unverified free-signup duplicate so zero duplicate `players` docs exist.
 */
async function executeClaimVerifiedProfileByEmail({
  request,
  db,
  nowFn = Date.now,
  logger = null,
} = {}) {
  const { uid, verifiedEmail } = requireVerifiedAuth(request);
  const data = request?.data || {};
  const cleanAppId = assertSafeId(data.appId, "appId");
  const requestedPlayerId = isNonEmptyString(data.playerId)
    ? assertSafeId(data.playerId, "playerId")
    : "";

  // Resolve target verified profile first (re-validated inside transaction)
  let targetPlayerId = requestedPlayerId;
  let inferredRole = null;
  if (!targetPlayerId) {
    const match = await findUnclaimedVerifiedMatchByEmail({
      db,
      appId: cleanAppId,
      uid,
      verifiedEmail,
    });
    if (!match.found || !match.playerId) {
      throw new HttpsError(
        "not-found",
        "No unclaimed verified RushLine profile matched your verified email address."
      );
    }
    targetPlayerId = match.playerId;
    inferredRole = match.matchRole;
  }

  const targetPlayerRef = db.doc(`artifacts/${cleanAppId}/public/data/players/${targetPlayerId}`);
  const targetPiiRef = db.doc(`artifacts/${cleanAppId}/private/data/playerPii/${targetPlayerId}`);
  const athleteRoleRef = db.doc(`artifacts/${cleanAppId}/public/data/athletes/${uid}`);
  const parentRoleRef = db.doc(`artifacts/${cleanAppId}/public/data/parents/${uid}`);
  const familyRoleRef = db.doc(`artifacts/${cleanAppId}/public/data/families/${uid}`);
  const auditRef = db.collection(`artifacts/${cleanAppId}/public/data/auditLogs`).doc();

  const txResult = await db.runTransaction(async (tx) => {
    const now = nowFn();

    // --- PHASE 1: ALL READS BEFORE WRITES ---
    const [targetSnap, targetPiiSnap, athRoleSnap, parRoleSnap, famRoleSnap] = await Promise.all([
      tx.get(targetPlayerRef),
      tx.get(targetPiiRef),
      tx.get(athleteRoleRef),
      tx.get(parentRoleRef),
      tx.get(familyRoleRef),
    ]);

    if (!targetSnap.exists || !targetPiiSnap.exists) {
      throw new HttpsError("not-found", "Verified profile not found.");
    }

    const targetData = targetSnap.data() || {};
    const targetPiiData = targetPiiSnap.data() || {};

    if (targetData.isVerified !== true || isNonEmptyString(targetData.mergedIntoId)) {
      throw new HttpsError("failed-precondition", "This profile is not eligible for verified email claiming.");
    }

    const piiAthleteEmail = validateEmailInput(targetPiiData.athleteEmail) || "";
    const piiGuardianEmail =
      validateEmailInput(targetPiiData.guardianEmail) ||
      validateEmailInput(targetPiiData.parentEmail) ||
      "";

    const matchesAthlete = piiAthleteEmail === verifiedEmail;
    const matchesParent = piiGuardianEmail === verifiedEmail;

    if (!matchesAthlete && !matchesParent) {
      throw new HttpsError(
        "permission-denied",
        "Your verified email address does not match this clinic profile."
      );
    }

    // Determine role (prefer explicit role doc if user matches both, else athlete > parent)
    let matchRole = inferredRole;
    if (!matchRole) {
      if (matchesAthlete && matchesParent) {
        matchRole = parRoleSnap.exists && !athRoleSnap.exists ? "parent" : "athlete";
      } else {
        matchRole = matchesAthlete ? "athlete" : "parent";
      }
    }

    if (matchRole === "athlete") {
      if (isNonEmptyString(targetData.athleteUid) && targetData.athleteUid !== uid) {
        throw new HttpsError("failed-precondition", "This verified profile has already been claimed.");
      }
    } else {
      if (isNonEmptyString(targetData.guardianUid) && targetData.guardianUid !== uid) {
        throw new HttpsError("failed-precondition", "This verified profile already has a linked parent.");
      }
    }

    // Check if caller currently has a separate free-signup unverified profile so we upgrade without duplicating
    const candidateFreeIds = Array.from(
      new Set(
        [
          athRoleSnap.exists ? athRoleSnap.data()?.linkedAthleteId : null,
          parRoleSnap.exists ? parRoleSnap.data()?.linkedAthleteId : null,
          famRoleSnap.exists ? famRoleSnap.data()?.linkedAthleteId : null,
        ].filter((id) => isNonEmptyString(id) && id !== targetPlayerId)
      )
    );

    let freePlayerRef = null;
    let freePiiRef = null;
    let freePlayerSnap = null;
    let freePiiSnap = null;

    if (candidateFreeIds.length > 0) {
      const freeId = assertSafeId(candidateFreeIds[0], "freePlayerId");
      freePlayerRef = db.doc(`artifacts/${cleanAppId}/public/data/players/${freeId}`);
      freePiiRef = db.doc(`artifacts/${cleanAppId}/private/data/playerPii/${freeId}`);
      [freePlayerSnap, freePiiSnap] = await Promise.all([
        tx.get(freePlayerRef),
        tx.get(freePiiRef),
      ]);
    }

    // Also find any pending profileInvites referencing the free profile so we repoint them
    let freeInviteSnaps = [];
    if (freePlayerSnap?.exists && freePlayerSnap.data()?.isVerified !== true) {
      const invitesCol = db.collection(`artifacts/${cleanAppId}/public/data/profileInvites`);
      if (invitesCol && typeof invitesCol.where === "function") {
        const invQSnap = await tx.get(invitesCol.where("playerId", "==", freePlayerSnap.id));
        freeInviteSnaps = Array.isArray(invQSnap?.docs) ? invQSnap.docs : [];
      }
    }

    // --- PHASE 2: COMPUTE UPGRADED TARGET UPDATES (NEVER OVERWRITING VERIFIED METRICS/SCORE) ---
    const targetUpdates = {
      isHidden: false,
      updatedAt: now,
    };
    const targetPiiUpdates = {
      updatedAt: now,
    };

    if (matchRole === "athlete") {
      targetUpdates.athleteUid = uid;
      if (isBlankValue(targetData.ownerUid)) targetUpdates.ownerUid = uid;
      targetPiiUpdates.athleteUid = uid;
      if (isBlankValue(targetPiiData.ownerUid)) targetPiiUpdates.ownerUid = uid;
    } else {
      const mergedGuardianUids = Array.from(
        new Set([
          uid,
          ...(Array.isArray(targetData.guardianUids) ? targetData.guardianUids : []),
          ...(isNonEmptyString(targetData.guardianUid) ? [targetData.guardianUid] : []),
        ])
      );
      targetUpdates.guardianUid = targetData.guardianUid || uid;
      targetUpdates.guardianUids = mergedGuardianUids;
      targetUpdates.hasGuardianEmail = true;
      targetUpdates.parentLinkPending = false;
      targetPiiUpdates.guardianUid = targetPiiData.guardianUid || uid;
      targetPiiUpdates.guardianEmail = verifiedEmail;
      targetPiiUpdates.parentEmail = verifiedEmail;
    }

    const upgradedFromFreeProfileId = applyFreeProfileUpgradeBackfill({
      uid,
      targetData,
      targetUpdates,
      targetPiiUpdates,
      piiAthleteEmail,
      piiGuardianEmail,
      freePlayerSnap,
      freePiiSnap,
    });

    // --- PHASE 3: EXECUTE WRITES ---
    tx.update(targetPlayerRef, targetUpdates);
    tx.set(targetPiiRef, targetPiiUpdates, { merge: true });

    const rolePayload = {
      uid,
      email: verifiedEmail,
      role: matchRole,
      linkedAthleteId: targetPlayerId,
      updatedAt: now,
    };
    if (matchRole === "athlete") {
      tx.set(athleteRoleRef, rolePayload, { merge: true });
    } else {
      tx.set(parentRoleRef, rolePayload, { merge: true });
    }
    tx.set(familyRoleRef, rolePayload, { merge: true });

    // Remove the unverified free-signup duplicate so zero duplicate players docs remain
    if (upgradedFromFreeProfileId && freePlayerRef) {
      tx.delete(freePlayerRef);
      if (freePiiSnap?.exists && freePiiRef) {
        tx.delete(freePiiRef);
      }
      for (const invDoc of freeInviteSnaps) {
        if (invDoc.exists && invDoc.data()?.status === "pending") {
          tx.update(invDoc.ref, { playerId: targetPlayerId, updatedAt: now });
        }
      }
    }

    tx.set(auditRef, {
      action: "claimVerifiedProfileByEmail",
      actorUid: uid,
      playerId: targetPlayerId,
      matchRole,
      upgradedFromFreeProfileId,
      postTargetMeta: buildSanitizedPlayerAuditMeta({ ...targetData, ...targetUpdates }),
      createdAt: now,
    });

    return {
      playerId: targetPlayerId,
      matchRole,
      upgradedFromFreeProfileId,
      athleteName: targetData.name || "Verified Athlete",
      dnaScore: typeof targetData.dnaScore === "number" ? targetData.dnaScore : null,
      isVerified: true,
    };
  });

  logger?.info?.("claimVerifiedProfileByEmail completed", {
    playerId: txResult.playerId,
    matchRole: txResult.matchRole,
    upgradedFromFreeProfile: Boolean(txResult.upgradedFromFreeProfileId),
  });

  return {
    success: true,
    ...txResult,
  };
}

/**
 * Build plainspoken coach-to-parent invite email payload for Resend
 * (Midnight Navy #0A192F, Crisp White #FFFFFF, Electric Cyan #00E5FF, Inter font).
 */
function buildParentInviteEmailPayload({
  to,
  athleteName,
  magicLinkUrl,
  fallbackCode,
  expiresHours = 72,
}) {
  const normalizedTo = validateEmailInput(to);
  if (!normalizedTo) {
    throw new HttpsError("invalid-argument", "Invalid parent email address.");
  }

  const cleanAthleteName = String(athleteName || "your athlete")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, 120);
  const safeName = escapeHtml(cleanAthleteName);
  const safeLink = escapeHtml(magicLinkUrl);
  const safeCode = escapeHtml(fallbackCode);
  const subject = sanitizeEmailSubject(
    `${cleanAthleteName} invited you to connect on RushLine Ratings`
  );

  const html = `<!doctype html>
<html lang="en">
  <body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0A192F;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 560px; background-color: #FFFFFF; border: 1px solid #cbd5e1; border-radius: 16px; overflow: hidden;">
            <tr>
              <td style="background-color: #0A192F; padding: 22px 28px; border-bottom: 3px solid #00E5FF;">
                <p style="margin: 0 0 4px 0; font-size: 11px; font-weight: 700; letter-spacing: 0.12em; color: #00E5FF; text-transform: uppercase;">RushLine Ratings</p>
                <h1 style="margin: 0; font-size: 20px; line-height: 1.3; font-weight: 700; color: #FFFFFF;">Connect as Parent / Guardian</h1>
              </td>
            </tr>
            <tr>
              <td style="padding: 26px 28px; background-color: #FFFFFF;">
                <p style="margin: 0 0 14px 0; font-size: 14px; line-height: 1.6; color: #0A192F;">Hi there,</p>
                <p style="margin: 0 0 14px 0; font-size: 14px; line-height: 1.6; color: #334155;"><strong style="color: #0A192F;">${safeName}</strong> invited you to connect your parent account on RushLine Ratings. Linking your account unlocks college coach messaging and gives you full oversight through the Family Compliance Inbox.</p>
                <p style="margin: 0 0 20px 0;">
                  <a href="${safeLink}" style="display: inline-block; background-color: #00E5FF; color: #0A192F; text-decoration: none; font-size: 13px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; padding: 13px 24px; border-radius: 10px;">Accept Parent Invite</a>
                </p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin: 0 0 20px 0; background-color: #f8fafc; border-radius: 12px; border: 1px solid #cbd5e1;">
                  <tr>
                    <td style="padding: 16px 20px; text-align: center;">
                      <p style="margin: 0 0 6px 0; font-size: 11px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: #475569;">Backup Code (Valid ${expiresHours} Hours)</p>
                      <p style="margin: 0; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 22px; font-weight: 800; letter-spacing: 0.08em; color: #0A192F;">${safeCode}</p>
                    </td>
                  </tr>
                </table>
                <p style="margin: 0 0 14px 0; font-size: 13px; line-height: 1.6; color: #475569;">Make sure to sign in or create a free parent account using <strong>this exact email address</strong>. This link and backup code are single-use and expire in ${expiresHours} hours.</p>
                <p style="margin: 0; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 12px; line-height: 1.6; color: #64748b;">
                  Didn't expect this invite? You can safely ignore this email or reach us at <a href="mailto:support@rushlineratings.com" style="color: #0A192F; font-weight: 600; text-decoration: none;">support@rushlineratings.com</a>.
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
    `${cleanAthleteName} invited you to connect your parent account on RushLine Ratings.`,
    "Linking your account unlocks college coach messaging and gives you oversight through the Family Compliance Inbox.",
    "",
    `Accept your invite here: ${magicLinkUrl}`,
    `Or enter backup code: ${fallbackCode}`,
    "",
    `Sign in using this exact email address. Single-use; expires in ${expiresHours} hours.`,
    "— RushLine Ratings Coaching Staff",
  ].join("\n");

  return {
    from: "RushLine Ratings <noreply@rushlineratings.com>",
    to: [normalizedTo],
    reply_to: "support@rushlineratings.com",
    subject,
    html,
    text,
  };
}

/**
 * Callable 3: createParentInvite
 * Enforces verified email, strict athlete ownership, blocks self-invite, enforces 3-per-24h
 * rate limit, stores hashed token + backup code in server-only `profileInvites`, and emails parent via Resend.
 */
async function executeCreateParentInvite({
  request,
  db,
  resendApiKey = "",
  appOrigin = "https://www.rushlineratings.com",
  fetchFn = fetch,
  randomBytesFn = crypto.randomBytes,
  randomIntFn = crypto.randomInt,
  nowFn = Date.now,
  logger = null,
} = {}) {
  const { uid, verifiedEmail } = requireVerifiedAuth(request);
  const data = request?.data || {};
  const cleanAppId = assertSafeId(data.appId, "appId");
  const cleanPlayerId = assertSafeId(data.playerId, "playerId");
  const targetParentEmail = validateEmailInput(data.parentEmail);

  if (!targetParentEmail) {
    throw new HttpsError("invalid-argument", "Please enter a valid parent or guardian email address.");
  }
  if (targetParentEmail === verifiedEmail) {
    throw new HttpsError(
      "invalid-argument",
      "Please enter your parent or guardian's email address, not your own."
    );
  }

  const uidHash = sha256Hex(uid).slice(0, 32);
  const playerRef = db.doc(`artifacts/${cleanAppId}/public/data/players/${cleanPlayerId}`);
  const rateLimitRef = db.doc(
    `artifacts/${cleanAppId}/public/data/rateLimits/parent_invite_${uidHash}`
  );
  const auditRef = db.collection(`artifacts/${cleanAppId}/public/data/auditLogs`).doc();

  const plainToken = generateInviteToken(randomBytesFn);
  const tokenHash = sha256Hex(plainToken);
  const plainFallbackCode = generateInviteFallbackCode(randomIntFn);
  const fallbackCodeHash = sha256Hex(plainFallbackCode);
  const inviteRef = db.doc(`artifacts/${cleanAppId}/public/data/profileInvites/${tokenHash}`);

  const txResult = await db.runTransaction(async (tx) => {
    const now = nowFn();

    // --- PHASE 1: ALL READS BEFORE WRITES ---
    const [playerSnap, rateSnap] = await Promise.all([
      tx.get(playerRef),
      tx.get(rateLimitRef),
    ]);

    if (!playerSnap.exists) {
      throw new HttpsError("not-found", "Athlete profile not found.");
    }
    const playerData = playerSnap.data() || {};

    // Strict ownership guard: only the owning athlete can invite a parent
    const isOwningAthlete =
      playerData.athleteUid === uid || playerData.ownerUid === uid;
    if (!isOwningAthlete) {
      throw new HttpsError(
        "permission-denied",
        "Only the owning athlete can send a parent invite for this profile."
      );
    }

    // 3-per-24h rate limit enforcement
    const rateRaw = rateSnap.exists ? rateSnap.data() || {} : {};
    const recentTimestamps = Array.isArray(rateRaw.timestamps)
      ? rateRaw.timestamps.filter(
          (ts) => typeof ts === "number" && now - ts < PARENT_INVITE_WINDOW_MS
        )
      : [];
    if (recentTimestamps.length >= PARENT_INVITE_MAX_24H) {
      throw new HttpsError(
        "resource-exhausted",
        "You have reached the limit of 3 parent invites in 24 hours. Please try again tomorrow."
      );
    }

    const expiresAt = now + PARENT_INVITE_TTL_MS;
    const athleteName = String(playerData.name || "Your Athlete").trim().slice(0, 120);

    // --- PHASE 2: ALL WRITES ---
    tx.set(inviteRef, {
      playerId: cleanPlayerId,
      athleteUid: uid,
      athleteName,
      targetParentEmail,
      tokenHash,
      fallbackCodeHash,
      status: "pending",
      expiresAt,
      createdAt: now,
      updatedAt: now,
    });

    tx.set(rateLimitRef, {
      uidHash,
      timestamps: [...recentTimestamps, now],
      updatedAt: now,
    });

    tx.set(auditRef, {
      action: "createParentInvite",
      actorUid: uid,
      playerId: cleanPlayerId,
      inviteIdPrefix: tokenHash.slice(0, 12),
      expiresAt,
      createdAt: now,
    });

    return {
      athleteName,
      expiresAt,
      inviteIdPrefix: tokenHash.slice(0, 12),
    };
  });

  // Deliver magic link + backup code via Resend AFTER commit
  const cleanOrigin = String(appOrigin || "https://www.rushlineratings.com").replace(/\/+$/, "");
  const magicLinkUrl = `${cleanOrigin}/claim?token=${encodeURIComponent(plainToken)}`;
  const emailPayload = buildParentInviteEmailPayload({
    to: targetParentEmail,
    athleteName: txResult.athleteName,
    magicLinkUrl,
    fallbackCode: plainFallbackCode,
  });

  let emailSent = false;
  const cleanKey = typeof resendApiKey === "string" ? resendApiKey.trim() : "";
  if (cleanKey) {
    try {
      const upstream = await fetchFn("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cleanKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(emailPayload),
        signal: AbortSignal.timeout(10000),
      });
      emailSent = Boolean(upstream?.ok);
      if (!emailSent) {
        logger?.warn?.("createParentInvite Resend delivery returned non-2xx", {
          status: upstream?.status || 0,
        });
      }
    } catch {
      logger?.warn?.("createParentInvite Resend delivery failed");
    }
  }

  logger?.info?.("createParentInvite completed", {
    playerId: cleanPlayerId,
    inviteIdPrefix: txResult.inviteIdPrefix,
    emailSent,
  });

  return {
    success: true,
    inviteId: txResult.inviteIdPrefix,
    expiresAt: txResult.expiresAt,
    emailSent,
  };
}

/**
 * Callable 4: acceptParentInvite / acceptProfileInvite
 * Accepts either `{ appId, token }` or `{ appId, fallbackCode }`.
 * Supports both Pass 1 parent invites AND Pass 2 `inviteType === 'profile_claim'` invites
 * (for either `athlete` or `parent` roles).
 * Enforces verified email, per-UID failed-attempt throttling on fallbackCode,
 * 72h expiry, targetEmail/targetParentEmail match, single-use status transition,
 * and atomic free-signup duplicate upgrade/deletion inside a Firestore transaction.
 */
async function executeAcceptParentInvite({
  request,
  db,
  nowFn = Date.now,
  logger = null,
} = {}) {
  const { uid, verifiedEmail } = requireVerifiedAuth(request);
  const data = request?.data || {};
  const cleanAppId = assertSafeId(data.appId, "appId");

  const rawToken = typeof data.token === "string" ? data.token.trim() : "";
  const normalizedFallbackCode = normalizeInviteFallbackCode(data.fallbackCode);

  if (!rawToken && !normalizedFallbackCode) {
    throw new HttpsError(
      "invalid-argument",
      "Please provide an invite link token or backup code."
    );
  }

  const isFallbackFlow = !rawToken && Boolean(normalizedFallbackCode);
  const uidHash = sha256Hex(uid).slice(0, 32);
  const rateLimitRef = db.doc(
    `artifacts/${cleanAppId}/public/data/rateLimits/parent_invite_accept_${uidHash}`
  );
  const athleteRoleRef = db.doc(`artifacts/${cleanAppId}/public/data/athletes/${uid}`);
  const parentRoleRef = db.doc(`artifacts/${cleanAppId}/public/data/parents/${uid}`);
  const familyRoleRef = db.doc(`artifacts/${cleanAppId}/public/data/families/${uid}`);
  const auditRef = db.collection(`artifacts/${cleanAppId}/public/data/auditLogs`).doc();

  const txOutcome = await db.runTransaction(async (tx) => {
    const now = nowFn();

    // --- PHASE 1: ALL READS BEFORE WRITES ---
    const [rateSnap, athRoleSnap, parRoleSnap, famRoleSnap] = await Promise.all([
      tx.get(rateLimitRef),
      tx.get(athleteRoleRef),
      tx.get(parentRoleRef),
      tx.get(familyRoleRef),
    ]);
    const rateRaw = rateSnap.exists ? rateSnap.data() || {} : {};
    const failedTimestamps = Array.isArray(rateRaw.failedTimestamps)
      ? rateRaw.failedTimestamps.filter(
          (ts) => typeof ts === "number" && now - ts < FALLBACK_CODE_FAILED_WINDOW_MS
        )
      : [];

    if (isFallbackFlow && failedTimestamps.length >= FALLBACK_CODE_MAX_FAILED_15M) {
      return { outcome: "rate-limited" };
    }

    const recordFailedAttempt = () => {
      if (!isFallbackFlow) return;
      tx.set(rateLimitRef, {
        uidHash,
        failedTimestamps: [...failedTimestamps, now],
        updatedAt: now,
      });
    };

    let inviteSnap = null;
    let inviteRef = null;
    if (rawToken) {
      const tokenHash = sha256Hex(rawToken);
      inviteRef = db.doc(`artifacts/${cleanAppId}/public/data/profileInvites/${tokenHash}`);
      inviteSnap = await tx.get(inviteRef);
    } else {
      const codeHash = sha256Hex(normalizedFallbackCode);
      const invitesCol = db.collection(`artifacts/${cleanAppId}/public/data/profileInvites`);
      const qSnap = await tx.get(invitesCol.where("fallbackCodeHash", "==", codeHash));
      const matchedDoc = Array.isArray(qSnap?.docs) && qSnap.docs.length > 0 ? qSnap.docs[0] : null;
      if (matchedDoc && matchedDoc.exists) {
        inviteSnap = matchedDoc;
        inviteRef = matchedDoc.ref;
      }
    }

    if (!inviteSnap || !inviteSnap.exists) {
      recordFailedAttempt();
      return { outcome: "invalid" };
    }

    const inviteData = inviteSnap.data() || {};
    const targetPlayerId = isNonEmptyString(inviteData.playerId)
      ? assertSafeId(inviteData.playerId, "playerId")
      : "";
    if (!targetPlayerId) {
      recordFailedAttempt();
      return { outcome: "invalid" };
    }

    const targetRole = inviteData.targetRole === "athlete" ? "athlete" : "parent";
    const playerRef = db.doc(`artifacts/${cleanAppId}/public/data/players/${targetPlayerId}`);
    const playerPiiRef = db.doc(`artifacts/${cleanAppId}/private/data/playerPii/${targetPlayerId}`);
    const [playerSnap, playerPiiSnap] = await Promise.all([
      tx.get(playerRef),
      tx.get(playerPiiRef),
    ]);

    // Also read caller's existing unverified free-signup profile (if any) before any writes
    const candidateFreeIds = Array.from(
      new Set(
        [
          athRoleSnap.exists ? athRoleSnap.data()?.linkedAthleteId : null,
          parRoleSnap.exists ? parRoleSnap.data()?.linkedAthleteId : null,
          famRoleSnap.exists ? famRoleSnap.data()?.linkedAthleteId : null,
        ].filter((id) => isNonEmptyString(id) && id !== targetPlayerId)
      )
    );
    let freePlayerRef = null;
    let freePiiRef = null;
    let freePlayerSnap = null;
    let freePiiSnap = null;
    let freeInviteSnaps = [];

    if (candidateFreeIds.length > 0) {
      const freeId = assertSafeId(candidateFreeIds[0], "freePlayerId");
      freePlayerRef = db.doc(`artifacts/${cleanAppId}/public/data/players/${freeId}`);
      freePiiRef = db.doc(`artifacts/${cleanAppId}/private/data/playerPii/${freeId}`);
      [freePlayerSnap, freePiiSnap] = await Promise.all([
        tx.get(freePlayerRef),
        tx.get(freePiiRef),
      ]);
      if (freePlayerSnap?.exists && freePlayerSnap.data()?.isVerified !== true) {
        const invitesCol = db.collection(`artifacts/${cleanAppId}/public/data/profileInvites`);
        if (invitesCol && typeof invitesCol.where === "function") {
          const invQSnap = await tx.get(invitesCol.where("playerId", "==", freePlayerSnap.id));
          freeInviteSnaps = Array.isArray(invQSnap?.docs) ? invQSnap.docs : [];
        }
      }
    }

    if (inviteData.status === "claimed") {
      return { outcome: "already-claimed" };
    }
    if (inviteData.status !== "pending") {
      return { outcome: "revoked" };
    }
    if (typeof inviteData.expiresAt !== "number" || now >= inviteData.expiresAt) {
      return { outcome: "expired" };
    }

    const expectedEmail = String(
      inviteData.targetEmail || inviteData.targetParentEmail || ""
    )
      .trim()
      .toLowerCase();
    if (!expectedEmail || expectedEmail !== verifiedEmail) {
      recordFailedAttempt();
      return { outcome: "email-mismatch", targetRole };
    }

    if (!playerSnap.exists) {
      return { outcome: "player-missing" };
    }

    const playerData = playerSnap.data() || {};
    const playerPiiData = playerPiiSnap.exists ? playerPiiSnap.data() || {} : {};

    if (targetRole === "athlete") {
      if (isNonEmptyString(playerData.athleteUid) && playerData.athleteUid !== uid) {
        return { outcome: "athlete-already-claimed" };
      }
    } else {
      // Prevent the athlete themselves from accepting their own parent invite
      if (playerData.athleteUid === uid || inviteData.athleteUid === uid) {
        return { outcome: "self-accept" };
      }
    }

    const piiAthleteEmail = validateEmailInput(playerPiiData.athleteEmail) || "";
    const piiGuardianEmail =
      validateEmailInput(playerPiiData.guardianEmail) ||
      validateEmailInput(playerPiiData.parentEmail) ||
      "";

    const playerUpdates = {
      isHidden: false,
      updatedAt: now,
    };
    const piiUpdates = {
      updatedAt: now,
    };

    if (targetRole === "athlete") {
      playerUpdates.athleteUid = uid;
      if (isBlankValue(playerData.ownerUid)) playerUpdates.ownerUid = uid;
      piiUpdates.athleteUid = uid;
      if (isBlankValue(playerPiiData.ownerUid)) piiUpdates.ownerUid = uid;
      piiUpdates.athleteEmail = verifiedEmail;
    } else {
      const mergedGuardianUids = Array.from(
        new Set([
          uid,
          ...(Array.isArray(playerData.guardianUids) ? playerData.guardianUids : []),
          ...(isNonEmptyString(playerData.guardianUid) ? [playerData.guardianUid] : []),
        ])
      );
      playerUpdates.guardianUid = playerData.guardianUid || uid;
      playerUpdates.guardianUids = mergedGuardianUids;
      playerUpdates.hasGuardianEmail = true;
      playerUpdates.parentLinkPending = false;
      piiUpdates.guardianUid = playerPiiData.guardianUid || uid;
      piiUpdates.guardianEmail = verifiedEmail;
      piiUpdates.parentEmail = verifiedEmail;
    }

    const upgradedFromFreeProfileId = applyFreeProfileUpgradeBackfill({
      uid,
      targetData: playerData,
      targetUpdates: playerUpdates,
      targetPiiUpdates: piiUpdates,
      piiAthleteEmail,
      piiGuardianEmail,
      freePlayerSnap,
      freePiiSnap,
    });

    // --- PHASE 2: ALL WRITES ---
    tx.update(playerRef, playerUpdates);
    tx.set(playerPiiRef, piiUpdates, { merge: true });

    const rolePayload = {
      uid,
      email: verifiedEmail,
      role: targetRole,
      linkedAthleteId: targetPlayerId,
      updatedAt: now,
    };
    if (targetRole === "athlete") {
      tx.set(athleteRoleRef, rolePayload, { merge: true });
    } else {
      tx.set(parentRoleRef, rolePayload, { merge: true });
    }
    tx.set(familyRoleRef, rolePayload, { merge: true });

    // Remove unverified free-signup duplicate if caller had one (zero duplicate players docs)
    if (upgradedFromFreeProfileId && freePlayerRef) {
      tx.delete(freePlayerRef);
      if (freePiiSnap?.exists && freePiiRef) {
        tx.delete(freePiiRef);
      }
      for (const invDoc of freeInviteSnaps) {
        if (
          invDoc.exists &&
          invDoc.id !== inviteSnap.id &&
          invDoc.data()?.status === "pending"
        ) {
          tx.update(invDoc.ref, { playerId: targetPlayerId, updatedAt: now });
        }
      }
    }

    // Strictly single-use invite consumption
    tx.update(inviteRef, {
      status: "claimed",
      claimedByUid: uid,
      claimedAt: now,
      updatedAt: now,
    });

    tx.set(auditRef, {
      action:
        inviteData.inviteType === "profile_claim"
          ? "acceptProfileClaimInvite"
          : "acceptParentInvite",
      actorUid: uid,
      playerId: targetPlayerId,
      targetRole,
      via: rawToken ? "magic_link" : "fallback_code",
      upgradedFromFreeProfileId,
      createdAt: now,
    });

    return {
      outcome: "ok",
      playerId: targetPlayerId,
      athleteName: playerData.name || inviteData.athleteName || "Your Athlete",
      role: targetRole,
      upgradedFromFreeProfileId,
    };
  });

  if (txOutcome.outcome === "rate-limited") {
    throw new HttpsError(
      "resource-exhausted",
      "Too many failed backup code attempts. Please wait 15 minutes and try again."
    );
  }
  if (txOutcome.outcome === "invalid") {
    throw new HttpsError(
      "not-found",
      "Invalid invite link or backup code. Check the code from your email and try again."
    );
  }
  if (txOutcome.outcome === "already-claimed") {
    throw new HttpsError(
      "failed-precondition",
      "This invite has already been claimed."
    );
  }
  if (txOutcome.outcome === "revoked") {
    throw new HttpsError(
      "failed-precondition",
      "This invite is no longer active."
    );
  }
  if (txOutcome.outcome === "expired") {
    throw new HttpsError(
      "failed-precondition",
      "This invite has expired (72-hour limit). Please request a fresh invite."
    );
  }
  if (txOutcome.outcome === "email-mismatch") {
    throw new HttpsError(
      "permission-denied",
      txOutcome.targetRole === "athlete"
        ? "This invite was sent to a different email address. Sign in with the invited email to accept."
        : "This invite was sent to a different parent email address. Sign in with the invited email to accept."
    );
  }
  if (txOutcome.outcome === "athlete-already-claimed") {
    throw new HttpsError(
      "failed-precondition",
      "This athlete profile has already been claimed."
    );
  }
  if (txOutcome.outcome === "player-missing") {
    throw new HttpsError("not-found", "The linked athlete profile no longer exists.");
  }
  if (txOutcome.outcome === "self-accept") {
    throw new HttpsError(
      "failed-precondition",
      "A parent or guardian must sign in with their own account to accept this invite."
    );
  }

  logger?.info?.("acceptParentInvite completed", {
    playerId: txOutcome.playerId,
    role: txOutcome.role,
    via: rawToken ? "magic_link" : "fallback_code",
  });

  return {
    success: true,
    playerId: txOutcome.playerId,
    athleteName: txOutcome.athleteName,
    role: txOutcome.role,
    upgradedFromFreeProfileId: txOutcome.upgradedFromFreeProfileId,
  };
}

/**
 * Build plainspoken Resend email payload for Pass 2 `profile_claim` invites
 * (works for both Athlete and Parent/Guardian claims).
 */
function buildProfileClaimInviteEmailPayload({
  to,
  athleteName,
  targetRole = "athlete",
  magicLinkUrl,
  fallbackCode,
  expiresHours = 72,
}) {
  if (targetRole === "parent") {
    return buildParentInviteEmailPayload({
      to,
      athleteName,
      magicLinkUrl,
      fallbackCode,
      expiresHours,
    });
  }

  const normalizedTo = validateEmailInput(to);
  if (!normalizedTo) {
    throw new HttpsError("invalid-argument", "Invalid recipient email address.");
  }

  const cleanAthleteName = String(athleteName || "your RushLine profile")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, 120);
  const safeName = escapeHtml(cleanAthleteName);
  const safeLink = escapeHtml(magicLinkUrl);
  const safeCode = escapeHtml(fallbackCode);
  const subject = sanitizeEmailSubject(
    `Claim your verified RushLine Ratings profile (${cleanAthleteName})`
  );

  const html = `<!doctype html>
<html lang="en">
  <body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #0A192F;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width: 560px; background-color: #FFFFFF; border: 1px solid #cbd5e1; border-radius: 16px; overflow: hidden;">
            <tr>
              <td style="background-color: #0A192F; padding: 22px 28px; border-bottom: 3px solid #00E5FF;">
                <p style="margin: 0 0 4px 0; font-size: 11px; font-weight: 700; letter-spacing: 0.12em; color: #00E5FF; text-transform: uppercase;">RushLine Ratings</p>
                <h1 style="margin: 0; font-size: 20px; line-height: 1.3; font-weight: 700; color: #FFFFFF;">Claim Your Athlete Profile</h1>
              </td>
            </tr>
            <tr>
              <td style="padding: 26px 28px; background-color: #FFFFFF;">
                <p style="margin: 0 0 14px 0; font-size: 14px; line-height: 1.6; color: #0A192F;">Hi there,</p>
                <p style="margin: 0 0 14px 0; font-size: 14px; line-height: 1.6; color: #334155;">Your invite to claim <strong style="color: #0A192F;">${safeName}</strong> on RushLine Ratings is ready. Tap the button below to link your verified metrics and unlock your Athlete Locker Room.</p>
                <p style="margin: 0 0 20px 0;">
                  <a href="${safeLink}" style="display: inline-block; background-color: #00E5FF; color: #0A192F; text-decoration: none; font-size: 13px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; padding: 13px 24px; border-radius: 10px;">Claim Athlete Profile</a>
                </p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin: 0 0 20px 0; background-color: #f8fafc; border-radius: 12px; border: 1px solid #cbd5e1;">
                  <tr>
                    <td style="padding: 16px 20px; text-align: center;">
                      <p style="margin: 0 0 6px 0; font-size: 11px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: #475569;">Backup Code (Valid ${expiresHours} Hours)</p>
                      <p style="margin: 0; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 22px; font-weight: 800; letter-spacing: 0.08em; color: #0A192F;">${safeCode}</p>
                    </td>
                  </tr>
                </table>
                <p style="margin: 0 0 14px 0; font-size: 13px; line-height: 1.6; color: #475569;">Sign in or create a free account using <strong>this exact email address</strong> and verify your email. This link and backup code are single-use and expire in ${expiresHours} hours.</p>
                <p style="margin: 0; padding-top: 16px; border-top: 1px solid #e2e8f0; font-size: 12px; line-height: 1.6; color: #64748b;">
                  Didn't request this? You can safely ignore this email or reach us at <a href="mailto:support@rushlineratings.com" style="color: #0A192F; font-weight: 600; text-decoration: none;">support@rushlineratings.com</a>.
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
    `Your invite to claim ${cleanAthleteName} on RushLine Ratings is ready.`,
    "",
    `Claim your profile here: ${magicLinkUrl}`,
    `Or enter backup code: ${fallbackCode}`,
    "",
    `Sign in using this exact email address. Single-use; expires in ${expiresHours} hours.`,
    "— RushLine Ratings Coaching Staff",
  ].join("\n");

  return {
    from: "RushLine Ratings <noreply@rushlineratings.com>",
    to: [normalizedTo],
    reply_to: "support@rushlineratings.com",
    subject,
    html,
    text,
  };
}

/**
 * Pass 2 — Callable 1: requestProfileClaim
 * Public or authenticated request to claim an unclaimed profile (or link as parent).
 * Supports BOTH profile-bound (`playerId` provided) and standalone (`playerId` omitted/null) modes.
 * - Branch A (email matches private playerPii): immediately creates a single-use 72h profileInvites
 *   doc and emails `/claim?token=...` + backup code via Resend (ZERO pendingClaims created).
 * - Branch B (unmatched email): creates deduplicated `private/data/pendingClaims` doc for Admin review.
 * - Always returns the EXACT same neutral message regardless of Branch A, Branch B, already-claimed,
 *   or missing profile (zero enumeration).
 */
async function executeRequestProfileClaim({
  request,
  db,
  resendApiKey = "",
  appOrigin = "https://www.rushlineratings.com",
  fetchFn = fetch,
  randomBytesFn = crypto.randomBytes,
  randomIntFn = crypto.randomInt,
  nowFn = Date.now,
  logger = null,
} = {}) {
  const data = request?.data || {};
  const cleanAppId = assertSafeId(data.appId, "appId");
  const hasPlayerId = isNonEmptyString(data.playerId);
  const cleanPlayerId = hasPlayerId ? assertSafeId(data.playerId, "playerId") : null;

  const requesterEmail = validateEmailInput(data.requesterEmail || data.email);
  if (!requesterEmail) {
    throw new HttpsError("invalid-argument", "Please enter a valid email address.");
  }

  const rawRole = String(data.requestedRole || data.requesterRole || data.role || "")
    .trim()
    .toLowerCase();
  if (rawRole !== "athlete" && rawRole !== "parent") {
    throw new HttpsError(
      "invalid-argument",
      "Please select whether you are the Athlete or Parent/Guardian."
    );
  }
  const requestedRole = rawRole;

  const rawAthleteName = String(data.requestedAthleteName || data.athleteName || "")
    .replace(/[\r\n]+/g, " ")
    .trim();
  if (rawAthleteName.length > 120) {
    throw new HttpsError("invalid-argument", "Athlete name must be 120 characters or fewer.");
  }
  const requestedAthleteName = rawAthleteName;
  const requestedGradYear = parseValidGradYear(
    data.requestedGradYear !== undefined ? data.requestedGradYear : data.gradYear
  );

  if (!cleanPlayerId) {
    if (!requestedAthleteName) {
      throw new HttpsError("invalid-argument", "Please enter the athlete's full name.");
    }
    if (!requestedGradYear) {
      throw new HttpsError("invalid-argument", "Please enter a valid 4-digit graduation year.");
    }
  }

  const rawRequesterName = String(data.requesterName || data.name || "")
    .replace(/[\r\n]+/g, " ")
    .trim();
  if (rawRequesterName.length > 120) {
    throw new HttpsError("invalid-argument", "Your name must be 120 characters or fewer.");
  }
  const requesterName =
    rawRequesterName || (!cleanPlayerId && requestedRole === "athlete" ? requestedAthleteName : "");
  if (!requesterName) {
    throw new HttpsError("invalid-argument", "Please enter your name.");
  }

  const note = String(data.note || "")
    .replace(/\r/g, "")
    .trim()
    .slice(0, 500);
  const createdByUid = request?.auth?.uid ? assertSafeId(request.auth.uid, "uid") : null;

  // Rate limit by client (UID or IP hash) AND requesterEmail hash (5 per hour)
  const clientBucketId = createdByUid
    ? `pcr_uid_${sha256Hex(createdByUid).slice(0, 24)}`
    : `pcr_ip_${hashClientIp(request?.rawRequest || {})}`;
  const emailBucketId = `pcr_em_${sha256Hex(requesterEmail).slice(0, 24)}`;

  const clientRateRef = db.doc(`artifacts/${cleanAppId}/public/data/rateLimits/${clientBucketId}`);
  const emailRateRef = db.doc(`artifacts/${cleanAppId}/public/data/rateLimits/${emailBucketId}`);
  const piiCol = db.collection(`artifacts/${cleanAppId}/private/data/playerPii`);
  const pendingClaimsCol = db.collection(`artifacts/${cleanAppId}/private/data/pendingClaims`);
  const auditRef = db.collection(`artifacts/${cleanAppId}/public/data/auditLogs`).doc();

  const plainToken = generateInviteToken(randomBytesFn);
  const tokenHash = sha256Hex(plainToken);
  const plainFallbackCode = generateInviteFallbackCode(randomIntFn);
  const fallbackCodeHash = sha256Hex(plainFallbackCode);
  const inviteRef = db.doc(`artifacts/${cleanAppId}/public/data/profileInvites/${tokenHash}`);

  const txResult = await db.runTransaction(async (tx) => {
    const now = nowFn();

    const pruneWindow = (snap) => {
      const raw = snap?.exists ? snap.data() || {} : {};
      return Array.isArray(raw.timestamps)
        ? raw.timestamps.filter(
            (ts) => typeof ts === "number" && now - ts < PROFILE_CLAIM_REQ_WINDOW_MS
          )
        : [];
    };

    if (cleanPlayerId) {
      const playerRef = db.doc(`artifacts/${cleanAppId}/public/data/players/${cleanPlayerId}`);
      const playerPiiRef = db.doc(`artifacts/${cleanAppId}/private/data/playerPii/${cleanPlayerId}`);

      // --- PHASE 1: ALL READS BEFORE WRITES ---
      const [clientRateSnap, emailRateSnap, playerSnap, playerPiiSnap, existingClaimsSnap] =
        await Promise.all([
          tx.get(clientRateRef),
          tx.get(emailRateRef),
          tx.get(playerRef),
          tx.get(playerPiiRef),
          tx.get(pendingClaimsCol.where("playerId", "==", cleanPlayerId)),
        ]);

      const clientTs = pruneWindow(clientRateSnap);
      const emailTs = pruneWindow(emailRateSnap);
      if (
        clientTs.length >= PROFILE_CLAIM_REQ_MAX_1H ||
        emailTs.length >= PROFILE_CLAIM_REQ_MAX_1H
      ) {
        throw new HttpsError(
          "resource-exhausted",
          "Too many claim requests right now. Please wait an hour and try again."
        );
      }

      const recordRateLimit = () => {
        tx.set(clientRateRef, { timestamps: [...clientTs, now], updatedAt: now });
        tx.set(emailRateRef, { timestamps: [...emailTs, now], updatedAt: now });
      };

      if (!playerSnap.exists) {
        recordRateLimit();
        return { branch: "noop" };
      }
      const playerData = playerSnap.data() || {};
      if (playerData.isHidden === true || isNonEmptyString(playerData.mergedIntoId)) {
        recordRateLimit();
        return { branch: "noop" };
      }

      const roleAlreadyClaimed =
        requestedRole === "athlete"
          ? isNonEmptyString(playerData.athleteUid)
          : isNonEmptyString(playerData.guardianUid);
      if (roleAlreadyClaimed) {
        recordRateLimit();
        return { branch: "already_claimed" };
      }

      const piiData = playerPiiSnap.exists ? playerPiiSnap.data() || {} : {};
      const piiAthleteEmail = validateEmailInput(piiData.athleteEmail) || "";
      const piiGuardianEmail =
        validateEmailInput(piiData.guardianEmail) ||
        validateEmailInput(piiData.parentEmail) ||
        "";
      const athleteName = String(playerData.name || "Athlete").trim().slice(0, 120);

      const emailMatchesPii =
        requestedRole === "athlete"
          ? piiAthleteEmail === requesterEmail
          : piiGuardianEmail === requesterEmail;

      // --- PHASE 2: WRITES ---
      recordRateLimit();

      if (emailMatchesPii) {
        const expiresAt = now + PARENT_INVITE_TTL_MS;
        tx.set(inviteRef, {
          playerId: cleanPlayerId,
          athleteUid: playerData.athleteUid || null,
          athleteName,
          targetEmail: requesterEmail,
          targetParentEmail: requestedRole === "parent" ? requesterEmail : null,
          targetRole: requestedRole,
          inviteType: "profile_claim",
          tokenHash,
          fallbackCodeHash,
          status: "pending",
          expiresAt,
          createdAt: now,
          updatedAt: now,
        });
        tx.set(auditRef, {
          action: "requestProfileClaim_autoInvite",
          actorUid: createdByUid,
          playerId: cleanPlayerId,
          requestedRole,
          inviteIdPrefix: tokenHash.slice(0, 12),
          createdAt: now,
        });
        return {
          branch: "auto_invite",
          playerId: cleanPlayerId,
          athleteName,
          expiresAt,
        };
      }

      const duplicatePending = (existingClaimsSnap?.docs || []).find((d) => {
        const c = d.data() || {};
        return (
          c.status === "pending" &&
          String(c.requesterEmail || "").trim().toLowerCase() === requesterEmail
        );
      });

      if (duplicatePending) {
        tx.update(duplicatePending.ref, {
          requesterName,
          requestedRole,
          requesterRole: requestedRole,
          ...(note ? { note } : {}),
          updatedAt: now,
        });
        return { branch: "deduplicated" };
      }

      const claimRef = pendingClaimsCol.doc();
      tx.set(claimRef, {
        playerId: cleanPlayerId,
        athleteDisplayName: athleteName,
        requestedAthleteName: athleteName,
        requestedGradYear: parseValidGradYear(playerData.gradYear),
        requesterEmail,
        requesterName,
        requestedRole,
        requesterRole: requestedRole,
        note,
        status: "pending",
        createdByUid,
        createdAt: now,
        updatedAt: now,
      });
      tx.set(auditRef, {
        action: "requestProfileClaim_queued",
        actorUid: createdByUid,
        playerId: cleanPlayerId,
        requestedRole,
        claimId: claimRef.id,
        createdAt: now,
      });

      return { branch: "queued" };
    }

    // --- STANDALONE MODE (`playerId: null`) ---
    // PHASE 1: ALL READS BEFORE WRITES
    const piiQueries =
      requestedRole === "athlete"
        ? [tx.get(piiCol.where("athleteEmail", "==", requesterEmail))]
        : [
            tx.get(piiCol.where("guardianEmail", "==", requesterEmail)),
            tx.get(piiCol.where("parentEmail", "==", requesterEmail)),
          ];

    const [clientRateSnap, emailRateSnap, existingEmailClaimsSnap, ...piiSnaps] =
      await Promise.all([
        tx.get(clientRateRef),
        tx.get(emailRateRef),
        tx.get(pendingClaimsCol.where("requesterEmail", "==", requesterEmail)),
        ...piiQueries,
      ]);

    const clientTs = pruneWindow(clientRateSnap);
    const emailTs = pruneWindow(emailRateSnap);
    if (
      clientTs.length >= PROFILE_CLAIM_REQ_MAX_1H ||
      emailTs.length >= PROFILE_CLAIM_REQ_MAX_1H
    ) {
      throw new HttpsError(
        "resource-exhausted",
        "Too many claim requests right now. Please wait an hour and try again."
      );
    }

    // Collect candidate playerIds from private playerPii email matches
    const candidateIds = [];
    const seenCandidateIds = new Set();
    for (const snap of piiSnaps) {
      for (const docSnap of snap?.docs || []) {
        if (!docSnap?.id || seenCandidateIds.has(docSnap.id)) continue;
        seenCandidateIds.add(docSnap.id);
        candidateIds.push(docSnap.id);
        if (candidateIds.length >= 10) break;
      }
      if (candidateIds.length >= 10) break;
    }

    // Still Phase 1: read candidate player docs before ANY writes
    const candidatePlayerSnaps =
      candidateIds.length > 0
        ? await Promise.all(
            candidateIds.map((cid) =>
              tx.get(db.doc(`artifacts/${cleanAppId}/public/data/players/${cid}`))
            )
          )
        : [];

    const unclaimedCandidates = [];
    const claimedMatchingCandidates = [];
    const targetNameLower = requestedAthleteName.toLowerCase();

    for (const pSnap of candidatePlayerSnaps) {
      if (!pSnap?.exists) continue;
      const pData = pSnap.data() || {};
      if (pData.isVerified !== true || isNonEmptyString(pData.mergedIntoId)) continue;

      const roleAlreadyClaimed =
        requestedRole === "athlete"
          ? isNonEmptyString(pData.athleteUid)
          : isNonEmptyString(pData.guardianUid);
      const pName = String(pData.name || "Athlete").trim().slice(0, 120);

      if (roleAlreadyClaimed) {
        if (pName.toLowerCase() === targetNameLower) {
          claimedMatchingCandidates.push({ playerId: pSnap.id, playerData: pData, athleteName: pName });
        }
        continue;
      }
      unclaimedCandidates.push({ playerId: pSnap.id, playerData: pData, athleteName: pName });
    }

    let matchedCandidate = null;
    if (unclaimedCandidates.length === 1) {
      matchedCandidate = unclaimedCandidates[0];
    } else if (unclaimedCandidates.length > 1) {
      const exactMatches = unclaimedCandidates.filter(
        (c) =>
          c.athleteName.toLowerCase() === targetNameLower &&
          String(c.playerData.gradYear || "").trim() === requestedGradYear
      );
      if (exactMatches.length === 1) {
        matchedCandidate = exactMatches[0];
      } else {
        const nameMatches = unclaimedCandidates.filter(
          (c) => c.athleteName.toLowerCase() === targetNameLower
        );
        if (nameMatches.length === 1) {
          matchedCandidate = nameMatches[0];
        }
      }
    }

    // --- PHASE 2: WRITES ---
    tx.set(clientRateRef, { timestamps: [...clientTs, now], updatedAt: now });
    tx.set(emailRateRef, { timestamps: [...emailTs, now], updatedAt: now });

    // Branch A: Silent Email Match -> immediately issue single-use 72h invite, ZERO pendingClaims
    if (matchedCandidate) {
      const expiresAt = now + PARENT_INVITE_TTL_MS;
      tx.set(inviteRef, {
        playerId: matchedCandidate.playerId,
        athleteUid: matchedCandidate.playerData.athleteUid || null,
        athleteName: matchedCandidate.athleteName,
        targetEmail: requesterEmail,
        targetParentEmail: requestedRole === "parent" ? requesterEmail : null,
        targetRole: requestedRole,
        inviteType: "profile_claim",
        tokenHash,
        fallbackCodeHash,
        status: "pending",
        expiresAt,
        createdAt: now,
        updatedAt: now,
      });
      tx.set(auditRef, {
        action: "requestProfileClaim_autoInvite",
        actorUid: createdByUid,
        playerId: matchedCandidate.playerId,
        standalone: true,
        requestedRole,
        inviteIdPrefix: tokenHash.slice(0, 12),
        createdAt: now,
      });
      return {
        branch: "auto_invite",
        playerId: matchedCandidate.playerId,
        athleteName: matchedCandidate.athleteName,
        expiresAt,
      };
    }

    // Matched email on an already-claimed profile for the exact requested athlete -> neutral noop
    if (claimedMatchingCandidates.length > 0) {
      return { branch: "already_claimed" };
    }

    // Branch B: No Email Match -> deduplicated standalone pendingClaim (`playerId: null`)
    const duplicateStandalone = (existingEmailClaimsSnap?.docs || []).find((d) => {
      const c = d.data() || {};
      const existingName = String(c.requestedAthleteName || c.athleteDisplayName || "")
        .trim()
        .toLowerCase();
      return (
        c.status === "pending" &&
        !isNonEmptyString(c.playerId) &&
        String(c.requesterEmail || "").trim().toLowerCase() === requesterEmail &&
        existingName === targetNameLower
      );
    });

    if (duplicateStandalone) {
      tx.update(duplicateStandalone.ref, {
        requestedAthleteName,
        athleteDisplayName: requestedAthleteName,
        requestedGradYear,
        requesterName,
        requestedRole,
        requesterRole: requestedRole,
        ...(note ? { note } : {}),
        updatedAt: now,
      });
      return { branch: "deduplicated" };
    }

    const claimRef = pendingClaimsCol.doc();
    tx.set(claimRef, {
      playerId: null,
      athleteDisplayName: requestedAthleteName,
      requestedAthleteName,
      requestedGradYear,
      requesterEmail,
      requesterName,
      requestedRole,
      requesterRole: requestedRole,
      note,
      status: "pending",
      createdByUid,
      createdAt: now,
      updatedAt: now,
    });
    tx.set(auditRef, {
      action: "requestProfileClaim_queued",
      actorUid: createdByUid,
      playerId: null,
      standalone: true,
      requestedRole,
      claimId: claimRef.id,
      createdAt: now,
    });

    return { branch: "queued" };
  });

  if (txResult.branch === "auto_invite") {
    const cleanOrigin = String(appOrigin || "https://www.rushlineratings.com").replace(/\/+$/, "");
    const magicLinkUrl = `${cleanOrigin}/claim?token=${encodeURIComponent(plainToken)}`;
    const emailPayload = buildProfileClaimInviteEmailPayload({
      to: requesterEmail,
      athleteName: txResult.athleteName,
      targetRole: requestedRole,
      magicLinkUrl,
      fallbackCode: plainFallbackCode,
    });

    const cleanKey = typeof resendApiKey === "string" ? resendApiKey.trim() : "";
    if (cleanKey) {
      try {
        const upstream = await fetchFn("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${cleanKey}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(emailPayload),
          signal: AbortSignal.timeout(10000),
        });
        if (!upstream?.ok) {
          logger?.warn?.("requestProfileClaim Resend delivery returned non-2xx", {
            status: upstream?.status || 0,
          });
        }
      } catch {
        logger?.warn?.("requestProfileClaim Resend delivery failed");
      }
    }
  }

  logger?.info?.("requestProfileClaim processed", {
    playerId: txResult.playerId || cleanPlayerId || null,
    standalone: !cleanPlayerId,
    branch: txResult.branch,
  });

  return {
    ok: true,
    message: PROFILE_CLAIM_NEUTRAL_MESSAGE,
  };
}

/**
 * Pass 2 — Callable 2: adminListPendingClaims
 * Strictly requires verified admin (admins/{uid} or admin === true custom claim).
 */
async function executeAdminListPendingClaims({ request, db } = {}) {
  const { appId: cleanAppId } = await assertAdmin(request, db, request?.data?.appId);
  const snap = await db
    .collection(`artifacts/${cleanAppId}/private/data/pendingClaims`)
    .get();

  const allClaims = (snap?.docs || []).map((d) => {
    const c = d.data() || {};
    const resolvedRole = (c.requestedRole || c.requesterRole) === "parent" ? "parent" : "athlete";
    const resolvedPlayerId = isNonEmptyString(c.playerId) ? c.playerId : null;
    return {
      id: d.id,
      claimId: d.id,
      playerId: resolvedPlayerId,
      athleteDisplayName: c.athleteDisplayName || c.requestedAthleteName || "Athlete",
      requestedAthleteName: c.requestedAthleteName || c.athleteDisplayName || "",
      requestedGradYear: c.requestedGradYear ?? null,
      requesterEmail: c.requesterEmail || "",
      requesterName: c.requesterName || "",
      requestedRole: resolvedRole,
      requesterRole: resolvedRole,
      note: c.note || "",
      createdAt: typeof c.createdAt === "number" ? c.createdAt : 0,
      status: c.status || "pending",
      resolvedAt: typeof c.resolvedAt === "number" ? c.resolvedAt : null,
      resolvedByUid: c.resolvedByUid || null,
      rejectionNote: c.rejectionNote || "",
      inviteId: c.inviteId || null,
    };
  });

  allClaims.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  const pending = allClaims.filter((c) => c.status === "pending");
  const recentResolved = allClaims.filter((c) => c.status !== "pending").slice(0, 25);

  return {
    ok: true,
    pending,
    recentResolved,
    pendingCount: pending.length,
  };
}

/**
 * Pass 2 — Callable 3: adminResolveProfileClaim
 * Strictly requires verified admin (admins/{uid} or admin === true custom claim).
 * Approves a pending claim by generating a single-use 72h profileInvites doc + Resend email,
 * or rejects it with an optional rejectionNote inside a Firestore transaction.
 * Supports standalone (`playerId: null`) claims by accepting `targetPlayerId` or `playerId` on approval.
 */
async function executeAdminResolveProfileClaim({
  request,
  db,
  resendApiKey = "",
  appOrigin = "https://www.rushlineratings.com",
  fetchFn = fetch,
  randomBytesFn = crypto.randomBytes,
  randomIntFn = crypto.randomInt,
  nowFn = Date.now,
  logger = null,
} = {}) {
  const data = request?.data || {};
  const { uid: adminUid, appId: cleanAppId } = await assertAdmin(request, db, data.appId);
  const cleanClaimId = assertSafeId(data.claimId, "claimId");
  const action = String(data.action || "").trim().toLowerCase();
  if (action !== "approve" && action !== "reject") {
    throw new HttpsError("invalid-argument", "Action must be 'approve' or 'reject'.");
  }
  const rejectionNote = String(data.rejectionNote || "")
    .replace(/\r/g, "")
    .trim()
    .slice(0, 500);

  const rawSelectedPlayerId =
    data.targetPlayerId !== undefined ? data.targetPlayerId : data.playerId;
  const adminSelectedPlayerId = isNonEmptyString(rawSelectedPlayerId)
    ? assertSafeId(rawSelectedPlayerId, "playerId")
    : "";

  const claimRef = db.doc(`artifacts/${cleanAppId}/private/data/pendingClaims/${cleanClaimId}`);
  const auditRef = db.collection(`artifacts/${cleanAppId}/public/data/auditLogs`).doc();

  const plainToken = generateInviteToken(randomBytesFn);
  const tokenHash = sha256Hex(plainToken);
  const plainFallbackCode = generateInviteFallbackCode(randomIntFn);
  const fallbackCodeHash = sha256Hex(plainFallbackCode);
  const inviteRef = db.doc(`artifacts/${cleanAppId}/public/data/profileInvites/${tokenHash}`);

  const txResult = await db.runTransaction(async (tx) => {
    const now = nowFn();

    // --- PHASE 1: ALL READS BEFORE WRITES ---
    const claimSnap = await tx.get(claimRef);
    if (!claimSnap.exists) {
      throw new HttpsError("not-found", "Pending claim request not found.");
    }
    const claimData = claimSnap.data() || {};
    if (claimData.status !== "pending") {
      throw new HttpsError("failed-precondition", "This claim request has already been resolved.");
    }

    const existingClaimPlayerId = isNonEmptyString(claimData.playerId)
      ? assertSafeId(claimData.playerId, "playerId")
      : "";
    const targetPlayerId = existingClaimPlayerId || adminSelectedPlayerId;

    if (action === "approve" && !targetPlayerId) {
      throw new HttpsError(
        "invalid-argument",
        "Please select a matching athlete profile before approving this claim."
      );
    }

    const playerRef = targetPlayerId
      ? db.doc(`artifacts/${cleanAppId}/public/data/players/${targetPlayerId}`)
      : null;
    const playerSnap = playerRef ? await tx.get(playerRef) : null;

    if (action === "reject") {
      // --- PHASE 2 (REJECT) ---
      tx.update(claimRef, {
        status: "rejected",
        resolvedByUid: adminUid,
        resolvedAt: now,
        rejectionNote,
        updatedAt: now,
      });
      tx.set(auditRef, {
        action: "adminResolveProfileClaim_reject",
        actorUid: adminUid,
        claimId: cleanClaimId,
        playerId: targetPlayerId || null,
        createdAt: now,
      });
      return { status: "rejected" };
    }

    // --- APPROVE VALIDATION ---
    if (!playerSnap || !playerSnap.exists) {
      throw new HttpsError("not-found", "Target athlete profile no longer exists.");
    }
    const playerData = playerSnap.data() || {};
    if (isNonEmptyString(playerData.mergedIntoId)) {
      throw new HttpsError(
        "failed-precondition",
        "This athlete profile has already been merged into another record."
      );
    }
    const targetRole =
      (claimData.requestedRole || claimData.requesterRole) === "parent" ? "parent" : "athlete";
    const targetEmail = validateEmailInput(claimData.requesterEmail);
    if (!targetEmail) {
      throw new HttpsError("failed-precondition", "Claim request has an invalid email address.");
    }

    if (targetRole === "athlete" && isNonEmptyString(playerData.athleteUid)) {
      throw new HttpsError(
        "failed-precondition",
        "This athlete profile has already been claimed by an athlete account."
      );
    }
    if (
      targetRole === "parent" &&
      isNonEmptyString(claimData.createdByUid) &&
      playerData.athleteUid === claimData.createdByUid
    ) {
      throw new HttpsError(
        "failed-precondition",
        "This athlete account cannot claim a parent slot on its own profile."
      );
    }

    const athleteName = String(
      playerData.name || claimData.requestedAthleteName || claimData.athleteDisplayName || "Athlete"
    )
      .trim()
      .slice(0, 120);
    const expiresAt = now + PARENT_INVITE_TTL_MS;
    const inviteId = tokenHash.slice(0, 12);

    // --- PHASE 2 (APPROVE) ---
    tx.set(inviteRef, {
      playerId: targetPlayerId,
      athleteUid: playerData.athleteUid || null,
      athleteName,
      targetEmail,
      targetParentEmail: targetRole === "parent" ? targetEmail : null,
      targetRole,
      inviteType: "profile_claim",
      claimId: cleanClaimId,
      tokenHash,
      fallbackCodeHash,
      status: "pending",
      expiresAt,
      createdAt: now,
      updatedAt: now,
    });

    tx.update(claimRef, {
      playerId: targetPlayerId,
      athleteDisplayName: athleteName,
      status: "approved",
      resolvedByUid: adminUid,
      resolvedAt: now,
      inviteId,
      updatedAt: now,
    });

    tx.set(auditRef, {
      action: "adminResolveProfileClaim_approve",
      actorUid: adminUid,
      claimId: cleanClaimId,
      playerId: targetPlayerId,
      targetRole,
      inviteId,
      createdAt: now,
    });

    return {
      status: "approved",
      athleteName,
      targetEmail,
      targetRole,
      inviteId,
      expiresAt,
    };
  });

  let inviteSent = false;
  if (txResult.status === "approved") {
    const cleanOrigin = String(appOrigin || "https://www.rushlineratings.com").replace(/\/+$/, "");
    const magicLinkUrl = `${cleanOrigin}/claim?token=${encodeURIComponent(plainToken)}`;
    const emailPayload = buildProfileClaimInviteEmailPayload({
      to: txResult.targetEmail,
      athleteName: txResult.athleteName,
      targetRole: txResult.targetRole,
      magicLinkUrl,
      fallbackCode: plainFallbackCode,
    });

    const cleanKey = typeof resendApiKey === "string" ? resendApiKey.trim() : "";
    if (cleanKey) {
      try {
        const upstream = await fetchFn("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${cleanKey}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(emailPayload),
          signal: AbortSignal.timeout(10000),
        });
        inviteSent = Boolean(upstream?.ok);
        if (!inviteSent) {
          logger?.warn?.("adminResolveProfileClaim Resend delivery returned non-2xx", {
            status: upstream?.status || 0,
          });
        }
      } catch {
        logger?.warn?.("adminResolveProfileClaim Resend delivery failed");
      }
    }
  }

  logger?.info?.("adminResolveProfileClaim completed", {
    claimId: cleanClaimId,
    status: txResult.status,
    inviteSent,
  });

  return {
    ok: true,
    status: txResult.status,
    inviteSent,
  };
}

/**
 * End-to-end deletion parity helper for Pass 2 `pendingClaims`:
 * Purges/deletes any pending `pendingClaims` tied to `playerId` or `createdByUid`.
 */
async function purgePendingClaimsForAccount({
  db,
  appId,
  uid = "",
  playerId = "",
  nowFn = Date.now,
} = {}) {
  if (!db || !appId || (!uid && !playerId)) {
    return { purgedClaimsCount: 0 };
  }

  const claimsCol = db.collection(`artifacts/${appId}/private/data/pendingClaims`);
  const queries = [];
  if (isNonEmptyString(playerId)) {
    queries.push(claimsCol.where("playerId", "==", playerId).get().catch(() => ({ docs: [] })));
  }
  if (isNonEmptyString(uid)) {
    queries.push(claimsCol.where("createdByUid", "==", uid).get().catch(() => ({ docs: [] })));
  }

  const snaps = await Promise.all(queries);
  const toDelete = new Map();
  for (const snap of snaps) {
    for (const d of snap?.docs || []) {
      const c = d.data() || {};
      if (c.status === "pending") {
        toDelete.set(d.ref?.path || d.id, d.ref);
      }
    }
  }

  const now = nowFn();
  let purgedClaimsCount = 0;
  for (const ref of toDelete.values()) {
    if (!ref) continue;
    try {
      if (typeof ref.delete === "function") {
        await ref.delete();
        purgedClaimsCount += 1;
      } else if (typeof ref.update === "function") {
        await ref.update({ status: "cancelled", cancelledAt: now, updatedAt: now });
        purgedClaimsCount += 1;
      }
    } catch {
      // Non-fatal cleanup
    }
  }

  return { purgedClaimsCount };
}

/**
 * End-to-end deletion parity helper:
 * Revokes/deletes any pending `profileInvites` AND `pendingClaims` created by `athleteUid`
 * or referencing `playerId` so orphaned links/requests can never be claimed after deletion.
 */
async function revokePendingParentInvitesForAccount({
  db,
  appId,
  athleteUid = "",
  playerId = "",
  nowFn = Date.now,
} = {}) {
  if (!db || !appId || (!athleteUid && !playerId)) {
    return { revokedCount: 0, purgedClaimsCount: 0 };
  }

  const invitesCol = db.collection(`artifacts/${appId}/public/data/profileInvites`);
  const queries = [];
  if (isNonEmptyString(athleteUid)) {
    queries.push(invitesCol.where("athleteUid", "==", athleteUid).get().catch(() => ({ docs: [] })));
  }
  if (isNonEmptyString(playerId)) {
    queries.push(invitesCol.where("playerId", "==", playerId).get().catch(() => ({ docs: [] })));
  }

  const snaps = await Promise.all(queries);
  const toDelete = new Map();
  for (const snap of snaps) {
    for (const d of snap?.docs || []) {
      const data = d.data() || {};
      if (data.status === "pending") {
        toDelete.set(d.ref?.path || d.id, d.ref);
      }
    }
  }

  const now = nowFn();
  let revokedCount = 0;
  for (const ref of toDelete.values()) {
    if (!ref) continue;
    try {
      if (typeof ref.delete === "function") {
        await ref.delete();
        revokedCount += 1;
      } else if (typeof ref.update === "function") {
        await ref.update({ status: "revoked", revokedAt: now, updatedAt: now });
        revokedCount += 1;
      }
    } catch {
      // Non-fatal cleanup
    }
  }

  const { purgedClaimsCount } = await purgePendingClaimsForAccount({
    db,
    appId,
    uid: athleteUid,
    playerId,
    nowFn,
  });

  return { revokedCount, purgedClaimsCount };
}

/**
 * Authenticated callable wrapper allowing an athlete to revoke their own pending parent invites
 * and pending claim requests during self-deletion (called by AccountManagement before deleteUser).
 */
async function executeRevokePendingParentInvites({ request, db, nowFn = Date.now } = {}) {
  if (!request?.auth?.uid) {
    throw new HttpsError("unauthenticated", "Authentication required.");
  }
  const uid = assertSafeId(request.auth.uid, "uid");
  const cleanAppId = assertSafeId(request?.data?.appId, "appId");
  const requestedPlayerId = isNonEmptyString(request?.data?.playerId)
    ? assertSafeId(request.data.playerId, "playerId")
    : "";

  let verifiedOwnedPlayerId = "";
  if (requestedPlayerId) {
    const pSnap = await db.doc(`artifacts/${cleanAppId}/public/data/players/${requestedPlayerId}`).get();
    if (pSnap.exists) {
      const pData = pSnap.data() || {};
      if (pData.athleteUid === uid || pData.ownerUid === uid) {
        verifiedOwnedPlayerId = requestedPlayerId;
      }
    }
  }

  const { revokedCount, purgedClaimsCount } = await revokePendingParentInvitesForAccount({
    db,
    appId: cleanAppId,
    athleteUid: uid,
    playerId: verifiedOwnedPlayerId,
    nowFn,
  });

  return { success: true, revokedCount, purgedClaimsCount };
}

module.exports = {
  PARENT_INVITE_TTL_MS,
  PARENT_INVITE_MAX_24H,
  PARENT_INVITE_WINDOW_MS,
  FALLBACK_CODE_MAX_FAILED_15M,
  FALLBACK_CODE_FAILED_WINDOW_MS,
  PROFILE_CLAIM_REQ_MAX_1H,
  PROFILE_CLAIM_REQ_WINDOW_MS,
  PROFILE_CLAIM_NEUTRAL_MESSAGE,
  INVITE_CODE_ALPHABET,
  sha256Hex,
  generateInviteToken,
  generateInviteFallbackCode,
  normalizeInviteFallbackCode,
  requireVerifiedAuth,
  findUnclaimedVerifiedMatchByEmail,
  buildParentInviteEmailPayload,
  buildProfileClaimInviteEmailPayload,
  executeCheckUnclaimedProfileByEmail,
  executeClaimVerifiedProfileByEmail,
  executeCreateParentInvite,
  executeAcceptParentInvite,
  executeRequestProfileClaim,
  executeAdminListPendingClaims,
  executeAdminResolveProfileClaim,
  purgePendingClaimsForAccount,
  revokePendingParentInvitesForAccount,
  executeRevokePendingParentInvites,
};
