// functions/athleteMergeHelpers.js
// Server-side transactional helper for adminMergeAthleteRecords (Cloud Function v2).
//
// Guarantees:
// - Strict admin-only authorization (via assertAdmin)
// - All Firestore reads execute before any writes inside runTransaction
// - Backfills blank target fields from source + applies allowlisted admin fieldOverrides
// - Prefers verified clinic metrics over self-reported; keeps best verified mark per event
// - Recalculates dnaScore, dnaTier, divisionScale via RushLine Score v2.2 (dnaScoreServer.js)
// - Preserves claimed account links (ownerUid, athleteUid, guardianUid, guardianUids) & role docs
// - Keeps public players/{targetId} strictly PII-free (zero emails/phones/accessCodes)
// - Re-points clinicCodes, unions clinicDispatchTracking.sentEmails & accessCodeSentAt
// - Deletes duplicate players/{sourceId} and playerPii/{sourceId}
// - Writes PII-free audit trail to adminMergeLogs and auditLogs

const { HttpsError } = require("firebase-functions/v2/https");
const {
  assertAdmin,
  assertSafeId,
  resolvePlayerPii,
  sanitizeOptionalString,
  validateEmailInput,
} = require("./securityHelpers");
const {
  DNA_SCORE_VERSION,
  calculateDNAScore,
} = require("./dnaScoreServer");
const {
  buildSanitizedPlayerAuditMeta,
  buildMergeConfirmationEmailPayload,
} = require("./clinicVerificationHelpers");
const {
  buildDispatchTrackingDocId,
} = require("./clinicDispatchHelpers");

const FORBIDDEN_PUBLIC_PII_KEYS = Object.freeze([
  "accessCode",
  "athleteEmail",
  "guardianEmail",
  "parentEmail",
  "email",
  "athletePhone",
  "guardianPhone",
  "parentPhone",
  "guardianName",
  "familyAddress",
]);

const LOWER_IS_BETTER_METRICS = new Set([
  "sprint",
  "forty",
  "fortyYd",
  "dash40",
  "shuttle",
  "proShuttle",
  "lDrill",
  "threeCone",
  "ldrill",
  "tenYd",
  "twentyYd",
]);

const METRIC_CANONICAL_GROUPS = Object.freeze([
  { canonical: "sprint", aliases: ["sprint", "forty", "fortyYd", "dash40"], lowerBetter: true, format: "seconds" },
  { canonical: "shuttle", aliases: ["shuttle", "proShuttle"], lowerBetter: true, format: "seconds" },
  { canonical: "lDrill", aliases: ["lDrill", "threeCone", "ldrill"], lowerBetter: true, format: "seconds" },
  { canonical: "tenYd", aliases: ["tenYd"], lowerBetter: true, format: "seconds" },
  { canonical: "twentyYd", aliases: ["twentyYd"], lowerBetter: true, format: "seconds" },
  { canonical: "vertical", aliases: ["vertical", "vert", "verticalJump", "verticalInches"], lowerBetter: false, format: "inches" },
  { canonical: "broad", aliases: ["broad", "broadJump", "broadInches"], lowerBetter: false, format: "broad" },
  { canonical: "mph", aliases: ["mph", "maxSpeed"], lowerBetter: false, format: "mph" },
  { canonical: "catching", aliases: ["catching", "catchingPct"], lowerBetter: false, format: "percent" },
  { canonical: "throwing", aliases: ["throwing", "throwingPct"], lowerBetter: false, format: "percent" },
  { canonical: "flag", aliases: ["flag", "flagPull", "flagPullPct", "flagPullingPct"], lowerBetter: false, format: "percent" },
]);

function isNonEmptyString(val) {
  return typeof val === "string" && val.trim() !== "";
}

function isBlankValue(val) {
  if (val === undefined || val === null) return true;
  if (typeof val === "string") return val.trim() === "";
  return false;
}

function parseNumericMetric(raw, isBroad = false) {
  if (raw === null || raw === undefined || raw === "" || typeof raw === "boolean") return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  }
  const str = String(raw).trim();
  if (!str || /^-/.test(str)) return null;

  if (isBroad) {
    const ftInMatch = str.match(/^(\d+(?:\.\d+)?)\s*(?:'|ft\.?)\s*(\d+(?:\.\d+)?)?\s*(?:"|in\.?)?$/i);
    if (ftInMatch) {
      const feet = Number(ftInMatch[1]) || 0;
      const inches = Number(ftInMatch[2]) || 0;
      const total = feet * 12 + inches;
      return Number.isFinite(total) && total > 0 ? total : null;
    }
  }

  const cleaned = str.replace(/[^0-9.]/g, "");
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Merge two metric objects keeping the better mark for every canonical station
 * (lower time for 40-Yd / 5-10-5 / L-Drill / splits; higher mark for Vertical / Broad / Max Speed / drill %).
 */
function mergeBestMetrics(primaryMetrics = {}, secondaryMetrics = {}) {
  const m1 = primaryMetrics && typeof primaryMetrics === "object" ? primaryMetrics : {};
  const m2 = secondaryMetrics && typeof secondaryMetrics === "object" ? secondaryMetrics : {};
  const merged = {};

  for (const group of METRIC_CANONICAL_GROUPS) {
    const isBroad = group.canonical === "broad";
    const candidates = [];

    for (const src of [m1, m2]) {
      for (const alias of group.aliases) {
        if (src[alias] === undefined || src[alias] === null || src[alias] === "") continue;
        const num = parseNumericMetric(src[alias], isBroad);
        if (num !== null) {
          candidates.push({ raw: src[alias], num });
        }
      }
    }

    if (candidates.length === 0) continue;

    let best = candidates[0];
    for (let i = 1; i < candidates.length; i += 1) {
      const c = candidates[i];
      if (group.lowerBetter ? c.num < best.num : c.num > best.num) {
        best = c;
      }
    }
    merged[group.canonical] = best.raw;
  }

  return merged;
}

function mergeCombineHistories(primaryHistory, secondaryHistory) {
  const combined = [];
  const seen = new Set();

  for (const list of [primaryHistory, secondaryHistory]) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      if (!entry || typeof entry !== "object") continue;
      const key = `${String(entry.date || "").trim()}|${String(entry.clinicCohortId || "").trim()}|${JSON.stringify(entry.metrics || {})}`;
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(entry);
    }
  }

  return combined;
}

function mergeClinicHistories(targetData = {}, sourceData = {}) {
  const entries = [];
  const indexByCohort = new Map();
  const seenNoCohort = new Set();

  const addEntry = ({ clinicCohortId = "", event = "", date = "", location = "" }) => {
    const cleanCohort = String(clinicCohortId || "").trim().slice(0, 128);
    const cleanEvent = String(event || cleanCohort || "").trim().slice(0, 120);
    const cleanDate = String(date || "").trim().slice(0, 32);
    const cleanLocation = String(location || "").trim().slice(0, 120);
    if (!cleanCohort && !cleanEvent && !cleanDate) return;

    if (cleanCohort) {
      const cohortKey = cleanCohort.toLowerCase();
      if (indexByCohort.has(cohortKey)) {
        const existing = entries[indexByCohort.get(cohortKey)];
        if (!existing.date && cleanDate) existing.date = cleanDate;
        if (!existing.location && cleanLocation) existing.location = cleanLocation;
        if ((!existing.event || existing.event === existing.clinicCohortId) && cleanEvent) {
          existing.event = cleanEvent;
        }
        return;
      }
      indexByCohort.set(cohortKey, entries.length);
      entries.push({
        clinicCohortId: cleanCohort,
        ...(cleanEvent ? { event: cleanEvent } : {}),
        ...(cleanDate ? { date: cleanDate } : {}),
        ...(cleanLocation ? { location: cleanLocation } : {}),
      });
      return;
    }

    const fallbackKey = `${cleanEvent.toLowerCase()}|${cleanDate.toLowerCase()}`;
    if (seenNoCohort.has(fallbackKey)) return;
    seenNoCohort.add(fallbackKey);
    entries.push({
      ...(cleanEvent ? { event: cleanEvent } : {}),
      ...(cleanDate ? { date: cleanDate } : {}),
      ...(cleanLocation ? { location: cleanLocation } : {}),
    });
  };

  for (const docData of [targetData, sourceData]) {
    if (!docData || typeof docData !== "object") continue;

    if (Array.isArray(docData.clinicHistory)) {
      for (const item of docData.clinicHistory) {
        if (typeof item === "string" && item.trim()) {
          addEntry({ clinicCohortId: item.trim(), event: item.trim() });
        } else if (item && typeof item === "object") {
          addEntry({
            clinicCohortId: item.clinicCohortId || item.clinicId || item.id || "",
            event: item.event || item.name || item.clinicName || "",
            date: item.date || "",
            location: item.location || "",
          });
        }
      }
    }

    if (Array.isArray(docData.combineHistory)) {
      for (const item of docData.combineHistory) {
        if (!item || typeof item !== "object") continue;
        addEntry({
          clinicCohortId: item.clinicCohortId || "",
          event: item.event || "",
          date: item.date || "",
          location: item.location || "",
        });
      }
    }

    if (docData.clinicCohortId || docData.verifiedEvent || docData.combineDate) {
      addEntry({
        clinicCohortId: docData.clinicCohortId || "",
        event: docData.verifiedEvent || docData.clinicCohortId || "",
        date: docData.combineDate || docData.combineEvent?.date || "",
        location: docData.combineLocation || docData.combineEvent?.location || "",
      });
    }
  }

  return entries;
}

function mergeSpeedVerifications(primaryFlags = {}, secondaryFlags = {}) {
  const p = primaryFlags && typeof primaryFlags === "object" ? primaryFlags : {};
  const s = secondaryFlags && typeof secondaryFlags === "object" ? secondaryFlags : {};
  const keys = Array.from(new Set([...Object.keys(p), ...Object.keys(s)]));
  const out = {};
  for (const key of keys) {
    const pv = p[key];
    const sv = s[key];
    if (pv === "laser" || sv === "laser") {
      out[key] = "laser";
    } else if (pv) {
      out[key] = pv;
    } else if (sv) {
      out[key] = sv;
    }
  }
  return out;
}

/**
 * Sanitize optional admin fieldOverrides from the merge preview UI.
 * Never accepts PII keys or direct score/verification overrides.
 */
function sanitizeFieldOverrides(rawOverrides) {
  if (!rawOverrides || typeof rawOverrides !== "object" || Array.isArray(rawOverrides)) {
    return {};
  }

  const out = {};

  if (isNonEmptyString(rawOverrides.name)) {
    out.name = rawOverrides.name.replace(/[\r\n]+/g, " ").trim().slice(0, 120);
  }
  if (rawOverrides.city !== undefined && rawOverrides.city !== null) {
    const cleanCity = String(rawOverrides.city).replace(/[\r\n]+/g, " ").trim().slice(0, 100);
    if (cleanCity) out.city = cleanCity;
  }
  if (rawOverrides.state !== undefined && rawOverrides.state !== null) {
    const cleanState = String(rawOverrides.state).replace(/[\r\n]+/g, " ").trim().slice(0, 20);
    if (cleanState) out.state = cleanState;
  }

  const rawClub = rawOverrides.externalClub ?? rawOverrides.club;
  if (rawClub !== undefined && rawClub !== null) {
    const cleanClub = String(rawClub).replace(/[\r\n]+/g, " ").trim().slice(0, 150);
    if (cleanClub) out.externalClub = cleanClub;
  }

  if (rawOverrides.gradYear !== undefined && rawOverrides.gradYear !== null && String(rawOverrides.gradYear).trim() !== "") {
    const yr = Number(String(rawOverrides.gradYear).trim());
    if (!Number.isInteger(yr) || yr < 2020 || yr > 2040) {
      throw new HttpsError("invalid-argument", "Invalid gradYear override (must be 2020-2040).");
    }
    out.gradYear = yr;
  }

  const rawPrimaryPos = rawOverrides.primaryPos ?? rawOverrides.primaryPosition;
  if (isNonEmptyString(rawPrimaryPos)) {
    out.primaryPos = rawPrimaryPos.trim().toUpperCase().slice(0, 30);
  }

  const rawSecondaryPos = rawOverrides.secondaryPos ?? rawOverrides.secondaryPosition;
  if (rawSecondaryPos !== undefined && rawSecondaryPos !== null) {
    const cleanSec = String(rawSecondaryPos).trim().toUpperCase().slice(0, 30);
    if (cleanSec) out.secondaryPos = cleanSec;
  }

  return out;
}

function getDeleteFieldSentinel(fieldValueDelete) {
  return typeof fieldValueDelete === "function" ? fieldValueDelete() : undefined;
}

/**
 * Full transactional execution helper for adminMergeAthleteRecords.
 */
async function executeAdminMergeAthleteRecordsRequest({
  request,
  db,
  resendApiKey = "",
  fetchFn = fetch,
  logger = null,
  fieldValueDelete = null,
  nowFn = Date.now,
} = {}) {
  const data = request?.data || {};
  const { uid: adminUid, appId: cleanAppId } = await assertAdmin(request, db, data.appId);
  const targetPlayerId = assertSafeId(data.targetPlayerId, "targetPlayerId");
  const sourcePlayerId = assertSafeId(data.sourcePlayerId, "sourcePlayerId");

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
  const fieldOverrides = sanitizeFieldOverrides(data.fieldOverrides);

  const sourceRef = db.doc(`artifacts/${cleanAppId}/public/data/players/${sourcePlayerId}`);
  const targetRef = db.doc(`artifacts/${cleanAppId}/public/data/players/${targetPlayerId}`);
  const sourcePiiRef = db.doc(`artifacts/${cleanAppId}/private/data/playerPii/${sourcePlayerId}`);
  const targetPiiRef = db.doc(`artifacts/${cleanAppId}/private/data/playerPii/${targetPlayerId}`);
  const candidateRef = mergeCandidateId
    ? db.doc(`artifacts/${cleanAppId}/public/data/mergeCandidates/${mergeCandidateId}`)
    : null;
  const mergeLogRef = db.collection(`artifacts/${cleanAppId}/public/data/adminMergeLogs`).doc();
  const auditRef = db.collection(`artifacts/${cleanAppId}/public/data/auditLogs`).doc();

  const txResult = await db.runTransaction(async (tx) => {
    const now = nowFn();

    // --- PHASE 1: ALL FIRESTORE READS BEFORE ANY WRITES ---
    const baseReads = [
      tx.get(targetRef),
      tx.get(sourceRef),
      tx.get(targetPiiRef),
      tx.get(sourcePiiRef),
    ];
    if (candidateRef) baseReads.push(tx.get(candidateRef));

    const baseSnaps = await Promise.all(baseReads);
    const targetSnap = baseSnaps[0];
    const sourceSnap = baseSnaps[1];
    const targetPiiSnap = baseSnaps[2];
    const sourcePiiSnap = baseSnaps[3];
    const candidateSnap = candidateRef ? baseSnaps[4] : null;

    if (!targetSnap.exists || !sourceSnap.exists) {
      throw new HttpsError("not-found", "Source or target athlete record not found.");
    }

    const targetData = targetSnap.data() || {};
    const sourceData = sourceSnap.data() || {};
    const targetPiiData = targetPiiSnap.exists ? targetPiiSnap.data() || {} : null;
    const sourcePiiData = sourcePiiSnap.exists ? sourcePiiSnap.data() || {} : null;

    if (isNonEmptyString(sourceData.mergedIntoId)) {
      throw new HttpsError("failed-precondition", "Source athlete record has already been merged.");
    }
    if (isNonEmptyString(targetData.mergedIntoId)) {
      throw new HttpsError(
        "failed-precondition",
        "Target athlete record has already been merged into another profile."
      );
    }

    // 1b. Read linked role docs for any UIDs on source profile
    const sourceUids = Array.from(
      new Set(
        [
          sourceData.ownerUid,
          sourceData.athleteUid,
          sourceData.guardianUid,
          ...(Array.isArray(sourceData.guardianUids) ? sourceData.guardianUids : []),
          sourcePiiData?.ownerUid,
          sourcePiiData?.athleteUid,
          sourcePiiData?.guardianUid,
        ].filter(isNonEmptyString)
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

    // 1c. Read linked clinicCodes referencing sourcePlayerId
    const clinicCodesCol =
      typeof db.collection === "function"
        ? db.collection(`artifacts/${cleanAppId}/public/data/clinicCodes`)
        : null;
    const clinicCodeQueries = [];
    if (clinicCodesCol && typeof clinicCodesCol.where === "function") {
      clinicCodeQueries.push(
        clinicCodesCol.where("redeemedByPlayerId", "==", sourcePlayerId),
        clinicCodesCol.where("playerId", "==", sourcePlayerId)
      );
    }

    // 1d. Read linked clinicDispatchTracking docs referencing sourcePlayerId or targetPlayerId
    const trackingCol =
      typeof db.collection === "function"
        ? db.collection(`artifacts/${cleanAppId}/private/data/clinicDispatchTracking`)
        : null;
    const trackingQueries = [];
    if (trackingCol && typeof trackingCol.where === "function") {
      trackingQueries.push(
        trackingCol.where("playerId", "==", sourcePlayerId),
        trackingCol.where("playerId", "==", targetPlayerId)
      );
    }

    // Also probe deterministic tracking doc IDs for cohorts on source/target
    const cohortCandidates = Array.from(
      new Set(
        [sourceData.clinicCohortId, targetData.clinicCohortId, ""]
          .map((c) => String(c || "").trim())
      )
    );
    const directTrackingIds = new Set();
    for (const cohort of cohortCandidates) {
      directTrackingIds.add(
        buildDispatchTrackingDocId({ clinicCohortId: cohort, playerId: sourcePlayerId, athleteName: sourceData.name || "" })
      );
      directTrackingIds.add(
        buildDispatchTrackingDocId({ clinicCohortId: cohort, playerId: targetPlayerId, athleteName: targetData.name || "" })
      );
      if (isNonEmptyString(sourceData.name)) {
        directTrackingIds.add(
          buildDispatchTrackingDocId({ clinicCohortId: cohort, playerId: "", athleteName: sourceData.name })
        );
      }
      if (isNonEmptyString(targetData.name)) {
        directTrackingIds.add(
          buildDispatchTrackingDocId({ clinicCohortId: cohort, playerId: "", athleteName: targetData.name })
        );
      }
    }
    const directTrackingRefs = Array.from(directTrackingIds).map((id) =>
      db.doc(`artifacts/${cleanAppId}/private/data/clinicDispatchTracking/${id}`)
    );

    const [roleDocSnaps, clinicCodeQuerySnaps, trackingQuerySnaps, directTrackingSnaps] =
      await Promise.all([
        roleDocRefs.length > 0 ? Promise.all(roleDocRefs.map((r) => tx.get(r))) : Promise.resolve([]),
        clinicCodeQueries.length > 0
          ? Promise.all(clinicCodeQueries.map((q) => tx.get(q)))
          : Promise.resolve([]),
        trackingQueries.length > 0
          ? Promise.all(trackingQueries.map((q) => tx.get(q)))
          : Promise.resolve([]),
        directTrackingRefs.length > 0
          ? Promise.all(directTrackingRefs.map((r) => tx.get(r)))
          : Promise.resolve([]),
      ]);

    // Deduplicate clinicCode docs referencing sourcePlayerId
    const clinicCodeDocsByPath = new Map();
    for (const qSnap of clinicCodeQuerySnaps) {
      const docs = Array.isArray(qSnap?.docs) ? qSnap.docs : [];
      for (const docSnap of docs) {
        if (!docSnap?.exists) continue;
        const key = docSnap.ref?.path || docSnap.id;
        if (!clinicCodeDocsByPath.has(key)) {
          clinicCodeDocsByPath.set(key, docSnap);
        }
      }
    }

    // Deduplicate all tracking docs (source + target)
    const trackingDocsByPath = new Map();
    for (const qSnap of trackingQuerySnaps) {
      const docs = Array.isArray(qSnap?.docs) ? qSnap.docs : [];
      for (const docSnap of docs) {
        if (!docSnap?.exists) continue;
        const key = docSnap.ref?.path || docSnap.id;
        if (!trackingDocsByPath.has(key)) {
          trackingDocsByPath.set(key, docSnap);
        }
      }
    }
    for (let i = 0; i < directTrackingSnaps.length; i += 1) {
      const docSnap = directTrackingSnaps[i];
      if (!docSnap?.exists) continue;
      const key = docSnap.ref?.path || directTrackingRefs[i].path || String(i);
      if (!trackingDocsByPath.has(key)) {
        trackingDocsByPath.set(key, {
          ref: docSnap.ref || directTrackingRefs[i],
          id: docSnap.id || Array.from(directTrackingIds)[i],
          exists: true,
          data: () => (typeof docSnap.data === "function" ? docSnap.data() : {}),
        });
      }
    }

    // --- PHASE 2: COMPUTE MERGED STATE IN MEMORY ---
    const targetIsVerified = targetData.isVerified === true;
    const sourceIsVerified = sourceData.isVerified === true;
    const mergedIsVerified = targetIsVerified || sourceIsVerified;

    // 2a. Backfill blank profile fields from source -> target, then apply fieldOverrides
    const targetUpdates = {
      updatedAt: now,
    };

    const backfillStringFields = [
      "name",
      "primaryPos",
      "secondaryPos",
      "city",
      "state",
      "externalClub",
      "height",
      "weight",
      "avatar",
      "bio",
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
      "clinicCohortId",
      "combineLocation",
      "combineDate",
      "verifiedEvent",
    ];
    for (const field of backfillStringFields) {
      if (isBlankValue(targetData[field]) && isNonEmptyString(sourceData[field])) {
        targetUpdates[field] = sourceData[field];
      }
    }

    if (isBlankValue(targetData.gradYear) && !isBlankValue(sourceData.gradYear)) {
      targetUpdates.gradYear = sourceData.gradYear;
    }
    if (isBlankValue(targetData.grade) && !isBlankValue(sourceData.grade)) {
      targetUpdates.grade = sourceData.grade;
    }
    if (!targetData.combineEvent && sourceData.combineEvent && typeof sourceData.combineEvent === "object") {
      targetUpdates.combineEvent = sourceData.combineEvent;
    }
    for (const arrayField of ["offers", "awards", "coachReferences", "targetSchools"]) {
      const targetArr = Array.isArray(targetData[arrayField]) ? targetData[arrayField] : [];
      const sourceArr = Array.isArray(sourceData[arrayField]) ? sourceData[arrayField] : [];
      if (targetArr.length === 0 && sourceArr.length > 0) {
        targetUpdates[arrayField] = sourceArr;
      }
    }

    // Apply explicit admin fieldOverrides last
    Object.assign(targetUpdates, fieldOverrides);

    // 2b. Preserve claimed account links (ownerUid, athleteUid, guardianUid, guardianUids)
    const sourceResolvedPii = resolvePlayerPii(sourceData, sourcePiiData);
    const targetResolvedPii = resolvePlayerPii(targetData, targetPiiData);

    const resolvedOwnerUid =
      (isNonEmptyString(targetData.ownerUid) && targetData.ownerUid) ||
      (isNonEmptyString(targetPiiData?.ownerUid) && targetPiiData.ownerUid) ||
      (isNonEmptyString(sourceData.ownerUid) && sourceData.ownerUid) ||
      (isNonEmptyString(sourcePiiData?.ownerUid) && sourcePiiData.ownerUid) ||
      null;
    const resolvedAthleteUid =
      (isNonEmptyString(targetData.athleteUid) && targetData.athleteUid) ||
      (isNonEmptyString(targetResolvedPii.athleteUid) && targetResolvedPii.athleteUid) ||
      (isNonEmptyString(sourceData.athleteUid) && sourceData.athleteUid) ||
      (isNonEmptyString(sourceResolvedPii.athleteUid) && sourceResolvedPii.athleteUid) ||
      null;
    const resolvedGuardianUid =
      (isNonEmptyString(targetData.guardianUid) && targetData.guardianUid) ||
      (isNonEmptyString(targetResolvedPii.guardianUid) && targetResolvedPii.guardianUid) ||
      (isNonEmptyString(sourceData.guardianUid) && sourceData.guardianUid) ||
      (isNonEmptyString(sourceResolvedPii.guardianUid) && sourceResolvedPii.guardianUid) ||
      null;

    const mergedGuardianUids = Array.from(
      new Set(
        [
          resolvedGuardianUid,
          ...(Array.isArray(targetData.guardianUids) ? targetData.guardianUids : []),
          ...(Array.isArray(sourceData.guardianUids) ? sourceData.guardianUids : []),
        ].filter(isNonEmptyString)
      )
    );

    if (resolvedOwnerUid) targetUpdates.ownerUid = resolvedOwnerUid;
    if (resolvedAthleteUid) targetUpdates.athleteUid = resolvedAthleteUid;
    if (resolvedGuardianUid) targetUpdates.guardianUid = resolvedGuardianUid;
    if (mergedGuardianUids.length > 0) targetUpdates.guardianUids = mergedGuardianUids;

    // 2c. Merge PII emails (normalized, target preferred, source backfill) into playerPii/{targetId} ONLY
    const targetGuardianEmail =
      validateEmailInput(targetPiiData?.guardianEmail) ||
      validateEmailInput(targetPiiData?.parentEmail) ||
      validateEmailInput(targetResolvedPii.guardianEmail) ||
      "";
    const sourceGuardianEmail =
      validateEmailInput(sourcePiiData?.guardianEmail) ||
      validateEmailInput(sourcePiiData?.parentEmail) ||
      validateEmailInput(sourceResolvedPii.guardianEmail) ||
      "";
    const mergedGuardianEmail = targetGuardianEmail || sourceGuardianEmail || "";

    const targetAthleteEmail =
      validateEmailInput(targetPiiData?.athleteEmail) ||
      validateEmailInput(targetResolvedPii.athleteEmail) ||
      "";
    const sourceAthleteEmail =
      validateEmailInput(sourcePiiData?.athleteEmail) ||
      validateEmailInput(sourceResolvedPii.athleteEmail) ||
      "";
    const mergedAthleteEmail = targetAthleteEmail || sourceAthleteEmail || "";

    const hasGuardianEmail = Boolean(mergedGuardianEmail);
    targetUpdates.hasGuardianEmail = hasGuardianEmail;
    targetUpdates.parentLinkPending = !hasGuardianEmail;

    // Remove any legacy PII fields if they existed on target public player doc
    const deleteSentinel = getDeleteFieldSentinel(fieldValueDelete);
    for (const piiKey of FORBIDDEN_PUBLIC_PII_KEYS) {
      if (Object.prototype.hasOwnProperty.call(targetData, piiKey) && deleteSentinel !== undefined) {
        targetUpdates[piiKey] = deleteSentinel;
      }
    }

    const targetPiiUpdates = {
      guardianEmail: mergedGuardianEmail || null,
      parentEmail: mergedGuardianEmail || null,
      updatedAt: now,
    };
    if (mergedAthleteEmail) targetPiiUpdates.athleteEmail = mergedAthleteEmail;
    if (resolvedOwnerUid) targetPiiUpdates.ownerUid = resolvedOwnerUid;
    if (resolvedAthleteUid) targetPiiUpdates.athleteUid = resolvedAthleteUid;
    if (resolvedGuardianUid) targetPiiUpdates.guardianUid = resolvedGuardianUid;
    const mergedGuardianName =
      (isNonEmptyString(targetResolvedPii.guardianName) && targetResolvedPii.guardianName) ||
      (isNonEmptyString(sourceResolvedPii.guardianName) && sourceResolvedPii.guardianName) ||
      "";
    if (mergedGuardianName) targetPiiUpdates.guardianName = mergedGuardianName;
    const mergedAccessCode =
      (isNonEmptyString(targetResolvedPii.accessCode) && targetResolvedPii.accessCode) ||
      (isNonEmptyString(sourceResolvedPii.accessCode) && sourceResolvedPii.accessCode) ||
      "";
    if (mergedAccessCode) targetPiiUpdates.accessCode = mergedAccessCode;

    // 2d. Merge verification, metrics, combineHistory & recalculate RushLine Score v2.2
    targetUpdates.isVerified = mergedIsVerified;
    if (mergedIsVerified) {
      targetUpdates.isHidden = false;
    }

    // Preserve selfReportedMetrics (target preferred, backfill from source)
    const targetSelf =
      targetData.selfReportedMetrics && typeof targetData.selfReportedMetrics === "object"
        ? targetData.selfReportedMetrics
        : {};
    const sourceSelf =
      sourceData.selfReportedMetrics && typeof sourceData.selfReportedMetrics === "object"
        ? sourceData.selfReportedMetrics
        : {};
    if (Object.keys(targetSelf).length > 0 || Object.keys(sourceSelf).length > 0) {
      const mergedSelf = { ...sourceSelf };
      for (const [k, v] of Object.entries(targetSelf)) {
        if (v !== null && v !== undefined && v !== "") {
          mergedSelf[k] = v;
        }
      }
      targetUpdates.selfReportedMetrics = mergedSelf;
    }

    const effectivePos = targetUpdates.primaryPos || targetData.primaryPos || sourceData.primaryPos || "ATH";
    const effectiveGradYear =
      targetUpdates.gradYear !== undefined
        ? targetUpdates.gradYear
        : targetData.gradYear ?? sourceData.gradYear ?? null;
    const effectiveGrade =
      targetUpdates.grade !== undefined
        ? targetUpdates.grade
        : targetData.grade ?? sourceData.grade ?? undefined;

    if (mergedIsVerified) {
      let mergedVerifiedMetrics;
      let mergedCombineHistory;
      let mergedSpeedVerifications;
      const mergedClinicHistory = mergeClinicHistories(targetData, sourceData);

      if (targetIsVerified && sourceIsVerified) {
        const targetCombinedVer = mergeBestMetrics(targetData.metrics, targetData.verifiedMetrics);
        const sourceCombinedVer = mergeBestMetrics(sourceData.metrics, sourceData.verifiedMetrics);
        mergedVerifiedMetrics = mergeBestMetrics(targetCombinedVer, sourceCombinedVer);
        mergedCombineHistory = mergeCombineHistories(targetData.combineHistory, sourceData.combineHistory);
        mergedSpeedVerifications = mergeSpeedVerifications(
          targetData.speedVerifications,
          sourceData.speedVerifications
        );
      } else if (sourceIsVerified) {
        // Source has verified clinic metrics; prefer them over target's unverified/self-reported metrics
        mergedVerifiedMetrics = mergeBestMetrics(sourceData.metrics, sourceData.verifiedMetrics);
        mergedCombineHistory = mergeCombineHistories(sourceData.combineHistory, []);
        mergedSpeedVerifications = mergeSpeedVerifications(
          sourceData.speedVerifications,
          { sprint: "laser", shuttle: "laser", lDrill: "laser" }
        );
      } else {
        // Target is verified; keep target verified metrics intact (ignore source unverified metrics)
        mergedVerifiedMetrics = mergeBestMetrics(targetData.metrics, targetData.verifiedMetrics);
        mergedCombineHistory = mergeCombineHistories(targetData.combineHistory, []);
        mergedSpeedVerifications = mergeSpeedVerifications(
          targetData.speedVerifications,
          { sprint: "laser", shuttle: "laser", lDrill: "laser" }
        );
      }

      targetUpdates.metrics = mergedVerifiedMetrics;
      if (Object.keys(mergedVerifiedMetrics).length > 0) {
        targetUpdates.verifiedMetrics = mergedVerifiedMetrics;
      }
      targetUpdates.combineHistory = mergedCombineHistory;
      if (mergedClinicHistory.length > 0) {
        targetUpdates.clinicHistory = mergedClinicHistory;
      }
      targetUpdates.speedVerifications = mergedSpeedVerifications;

      const scoreRes = calculateDNAScore({
        player: {
          primaryPos: effectivePos,
          gradYear: effectiveGradYear || undefined,
          grade: effectiveGrade,
          speedVerifications: mergedSpeedVerifications,
          combineHistory: mergedCombineHistory,
          combineDate: targetUpdates.combineDate || targetData.combineDate || sourceData.combineDate || "",
          metrics: mergedVerifiedMetrics,
        },
        ...(effectiveGrade !== undefined ? { grade: effectiveGrade } : {}),
        timingMethod: "laser",
      });

      if (Number.isFinite(scoreRes.score) && scoreRes.score > 0) {
        targetUpdates.dnaScore = scoreRes.score;
        targetUpdates.dnaScoreVersion = DNA_SCORE_VERSION;
        targetUpdates.dnaTier = scoreRes.tier;
        targetUpdates.divisionScale = scoreRes.division;
      }
    }

    // 2e. Union clinicDispatchTracking.sentEmails & accessCodeSentAt across source and target
    const unionSentEmails = new Set();
    let latestAccessCodeSentAt = Math.max(
      typeof targetData.accessCodeSentAt === "number" ? targetData.accessCodeSentAt : 0,
      typeof sourceData.accessCodeSentAt === "number" ? sourceData.accessCodeSentAt : 0
    ) || null;

    const mergedCohortId =
      targetUpdates.clinicCohortId ||
      targetData.clinicCohortId ||
      sourceData.clinicCohortId ||
      "";
    const mergedAthleteName =
      targetUpdates.name || targetData.name || sourceData.name || "";

    for (const docSnap of trackingDocsByPath.values()) {
      const td = docSnap.data() || {};
      if (Array.isArray(td.sentEmails)) {
        for (const e of td.sentEmails) {
          const norm = String(e || "").trim().toLowerCase();
          if (norm) unionSentEmails.add(norm);
        }
      }
      if (typeof td.accessCodeSentAt === "number" && Number.isFinite(td.accessCodeSentAt)) {
        latestAccessCodeSentAt = Math.max(latestAccessCodeSentAt || 0, td.accessCodeSentAt);
      }
    }

    if (latestAccessCodeSentAt !== null) {
      targetUpdates.accessCodeSentAt = latestAccessCodeSentAt;
    }

    // --- PHASE 3: EXECUTE ALL WRITES ---
    tx.update(targetRef, targetUpdates);
    tx.set(targetPiiRef, targetPiiUpdates, { merge: true });

    // Remove duplicate source player & source playerPii docs
    tx.delete(sourceRef);
    if (sourcePiiSnap.exists) {
      tx.delete(sourcePiiRef);
    }

    // Repoint any family/athlete role docs pointing to sourcePlayerId -> targetPlayerId
    for (let i = 0; i < roleDocSnaps.length; i += 1) {
      const roleSnap = roleDocSnaps[i];
      if (roleSnap.exists && roleSnap.data()?.linkedAthleteId === sourcePlayerId) {
        tx.update(roleDocRefs[i], {
          linkedAthleteId: targetPlayerId,
          updatedAt: now,
        });
      }
    }

    // Repoint any clinicCodes referencing sourcePlayerId -> targetPlayerId
    let repointedClinicCodesCount = 0;
    for (const codeSnap of clinicCodeDocsByPath.values()) {
      const codeData = codeSnap.data() || {};
      const codePatch = { updatedAt: now };
      if (codeData.redeemedByPlayerId === sourcePlayerId) {
        codePatch.redeemedByPlayerId = targetPlayerId;
      }
      if (codeData.playerId === sourcePlayerId) {
        codePatch.playerId = targetPlayerId;
      }
      if (Object.keys(codePatch).length > 1) {
        tx.update(codeSnap.ref, codePatch);
        repointedClinicCodesCount += 1;
      }
    }

    // Write unioned clinicDispatchTracking doc for targetPlayerId & clean up obsolete source tracking docs
    let mergedDispatchTrackingCount = 0;
    if (unionSentEmails.size > 0 || trackingDocsByPath.size > 0) {
      const targetTrackingId = buildDispatchTrackingDocId({
        clinicCohortId: mergedCohortId,
        playerId: targetPlayerId,
        athleteName: mergedAthleteName,
      });
      const targetTrackingPath = `artifacts/${cleanAppId}/private/data/clinicDispatchTracking/${targetTrackingId}`;
      const targetTrackingRef = db.doc(targetTrackingPath);

      tx.set(
        targetTrackingRef,
        {
          clinicCohortId: mergedCohortId || null,
          playerId: targetPlayerId,
          sentEmails: Array.from(unionSentEmails),
          accessCodeSentAt: latestAccessCodeSentAt || now,
          updatedAt: now,
        },
        { merge: true }
      );
      mergedDispatchTrackingCount = trackingDocsByPath.size;

      // Remove old source-only tracking docs (never delete the targetTrackingRef itself)
      for (const [docPath, docSnap] of trackingDocsByPath.entries()) {
        if (docPath !== targetTrackingPath && docSnap.ref) {
          tx.delete(docSnap.ref);
        }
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

    // PII-free merge audit entries (adminMergeLogs + auditLogs)
    const preSourceMeta = buildSanitizedPlayerAuditMeta(sourceData);
    const preTargetMeta = buildSanitizedPlayerAuditMeta(targetData);
    const postTargetMeta = buildSanitizedPlayerAuditMeta({ ...targetData, ...targetUpdates });

    const mergeLogPayload = {
      action: "adminMergeAthleteRecords",
      actorUid: adminUid,
      mergedBy: adminUid,
      mergedAt: now,
      sourcePlayerId,
      targetPlayerId,
      mergeCandidateId,
      reason,
      fieldOverrides,
      repointedClinicCodesCount,
      mergedDispatchTrackingCount,
      mergedSentEmailsCount: unionSentEmails.size,
      clinicHistoryCount: Array.isArray(targetUpdates.clinicHistory)
        ? targetUpdates.clinicHistory.length
        : 0,
      hasClaimedAccount: Boolean(resolvedGuardianUid || resolvedAthleteUid || resolvedOwnerUid),
      preState: {
        source: preSourceMeta,
        target: preTargetMeta,
      },
      postState: {
        target: postTargetMeta,
        sourceDeleted: true,
      },
      createdAt: now,
    };

    tx.set(mergeLogRef, mergeLogPayload);
    tx.set(auditRef, {
      ...mergeLogPayload,
      mergeLogId: mergeLogRef.id,
    });

    const recipientEmails = Array.from(
      new Set([mergedGuardianEmail, mergedAthleteEmail].filter(Boolean))
    );

    return {
      mergedAt: now,
      mergeLogId: mergeLogRef.id,
      auditLogId: auditRef.id,
      athleteName: mergedAthleteName || "your athlete",
      dnaScore: targetUpdates.dnaScore ?? targetData.dnaScore ?? null,
      dnaTier: targetUpdates.dnaTier ?? targetData.dnaTier ?? null,
      isVerified: mergedIsVerified,
      parentLinkPending: !hasGuardianEmail,
      hasClaimedAccount: Boolean(resolvedGuardianUid || resolvedAthleteUid || resolvedOwnerUid),
      clinicHistoryCount: Array.isArray(targetUpdates.clinicHistory)
        ? targetUpdates.clinicHistory.length
        : 0,
      repointedClinicCodesCount,
      mergedSentEmailsCount: unionSentEmails.size,
      recipientEmails,
    };
  });

  // Send plainspoken confirmation email via Resend AFTER commit
  let emailSent = false;
  const cleanApiKey = typeof resendApiKey === "string" ? resendApiKey.trim() : "";

  if (cleanApiKey && txResult.recipientEmails.length > 0) {
    for (const recipientEmail of txResult.recipientEmails) {
      try {
        const payload = buildMergeConfirmationEmailPayload({
          email: recipientEmail,
          athleteName: txResult.athleteName,
          targetPlayerId,
        });
        const upstream = await fetchFn("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${cleanApiKey}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(10000),
        });
        if (upstream.ok) {
          emailSent = true;
        } else {
          logger?.error?.("adminMergeAthleteRecords confirmation email upstream failure", {
            status: upstream.status,
          });
        }
      } catch (mailErr) {
        logger?.error?.("adminMergeAthleteRecords confirmation email request error", {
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
    mergeLogId: txResult.mergeLogId,
    auditLogId: txResult.auditLogId,
    dnaScore: txResult.dnaScore,
    dnaTier: txResult.dnaTier,
    isVerified: txResult.isVerified,
    parentLinkPending: txResult.parentLinkPending,
    hasClaimedAccount: txResult.hasClaimedAccount,
    clinicHistoryCount: txResult.clinicHistoryCount,
    repointedClinicCodesCount: txResult.repointedClinicCodesCount,
    mergedSentEmailsCount: txResult.mergedSentEmailsCount,
    emailSent,
  };
}

module.exports = {
  FORBIDDEN_PUBLIC_PII_KEYS,
  LOWER_IS_BETTER_METRICS,
  parseNumericMetric,
  mergeBestMetrics,
  mergeCombineHistories,
  mergeClinicHistories,
  mergeSpeedVerifications,
  sanitizeFieldOverrides,
  executeAdminMergeAthleteRecordsRequest,
};
