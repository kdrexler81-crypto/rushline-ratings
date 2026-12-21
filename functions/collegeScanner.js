// functions/collegeScanner.js
// Shared College Scanner helper called by both scheduledCollegeScan (onSchedule)
// and scanCollegesNow / triggerCollegeScan (admin-only onCall).

const { sanitizeExternalHttpUrl } = require("./securityHelpers");
const { normalizeSourceUrl } = require("./newsScanner");

const DEFAULT_APP_ID = "1:1017762631786:web:1663a6a926887b6173fa13";

const AGGREGATOR_BLOCKLIST_DOMAINS = [
  "fieldlevel.com",
  "ncsasports.org",
  "sportsrecruits.com",
];

const CANONICAL_DIVISIONS = [
  "NCAA DI",
  "NCAA DII",
  "NCAA DIII",
  "NAIA",
  "NJCAA",
  "3C2A",
  "USCAA",
  "Club",
];

const TRACKED_COLLEGE_FIELDS = ["headCoach", "email", "division", "status"];

const DEFAULT_COLLEGE_RSS_FEEDS = [
  {
    type: "NEW_PROGRAM",
    url: "https://news.google.com/rss/search?q=%22women%27s+flag+football%22+(%22adds%22+OR+%22launches%22+OR+%22announces%22+OR+%22new+program%22+OR+%22varsity%22)+when:14d&hl=en-US&gl=US&ceid=US:en",
  },
  {
    type: "COACH_HIRE",
    url: "https://news.google.com/rss/search?q=%22flag+football%22+(%22head+coach%22+OR+%22named+head+coach%22+OR+%22hires%22)+(university+OR+college)+when:14d&hl=en-US&gl=US&ceid=US:en",
  },
];

function isAggregatorUrl(rawUrl) {
  const safe = sanitizeExternalHttpUrl(rawUrl || "");
  if (!safe) return false;
  try {
    const host = new URL(safe).hostname.toLowerCase().replace(/^www\./, "");
    return AGGREGATOR_BLOCKLIST_DOMAINS.some(
      (blocked) => host === blocked || host.endsWith(`.${blocked}`)
    );
  } catch {
    return false;
  }
}

function normalizeSchoolKey(name = "") {
  return String(name || "")
    .toLowerCase()
    .replace(/\bthe\b/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function normalizeDivision(raw = "") {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (CANONICAL_DIVISIONS.includes(s)) return s;
  const upper = s.toUpperCase().replace(/\s+/g, " ");
  if (/NCAA\s*(D\s*III|D3|DIVISION\s*(III|3))/.test(upper)) return "NCAA DIII";
  if (/NCAA\s*(D\s*II|D2|DIVISION\s*(II|2))/.test(upper)) return "NCAA DII";
  if (/NCAA\s*(D\s*I|D1|DIVISION\s*(I|1))/.test(upper)) return "NCAA DI";
  if (/\bNAIA\b/.test(upper)) return "NAIA";
  if (/\bNJCAA\b/.test(upper)) return "NJCAA";
  if (/\b(3C2A|CCCAA)\b/.test(upper)) return "3C2A";
  if (/\bUSCAA\b/.test(upper)) return "USCAA";
  if (/\bCLUB\b/.test(upper)) return "Club";
  return "";
}

function isPlaceholderValue(val) {
  if (val === undefined || val === null) return true;
  const s = String(val).trim();
  return !s || /^(tba|tbd|n\/a|none|unknown|needs_manual_check)$/i.test(s);
}

function cleanFieldValue(field, value) {
  if (value === undefined || value === null) return "";
  const trimmed = String(value).trim();
  if (isPlaceholderValue(trimmed)) return "";
  if (field === "email") return trimmed.toLowerCase();
  if (field === "division") return normalizeDivision(trimmed) || trimmed;
  return trimmed;
}

/**
 * Compute structured diff for tracked fields (headCoach, email, division, status).
 * Existing live college docs store head coach as `coach` (or `headCoach`).
 * Returns { currentValues, proposedValues, changedFields }.
 */
function computeCollegeDiff(existingCollege, proposedInput = {}) {
  const existing = existingCollege || null;
  const currentValues = {
    headCoach: existing ? cleanFieldValue("headCoach", existing.headCoach || existing.coach || "") : "",
    email: existing ? cleanFieldValue("email", existing.email || "") : "",
    division: existing ? cleanFieldValue("division", existing.division || "") : "",
    status: existing ? cleanFieldValue("status", existing.status || "Active") : "",
  };

  const proposedValues = { ...currentValues };
  const changedFields = [];

  for (const field of TRACKED_COLLEGE_FIELDS) {
    const rawProposed =
      field === "headCoach"
        ? (proposedInput.headCoach !== undefined ? proposedInput.headCoach : proposedInput.coach)
        : proposedInput[field];
    const cleanProposed = cleanFieldValue(field, rawProposed);
    if (!cleanProposed) continue;

    const currentComparable = currentValues[field].toLowerCase();
    const proposedComparable = cleanProposed.toLowerCase();
    if (currentComparable !== proposedComparable) {
      proposedValues[field] = cleanProposed;
      changedFields.push(field);
    }
  }

  return { currentValues, proposedValues, changedFields };
}

/**
 * Match an RSS headline against existing live college records (longest name match first).
 */
function findMatchingCollege(headline = "", existingColleges = []) {
  const lowerHeadline = String(headline || "").toLowerCase();
  if (!lowerHeadline) return null;

  const sorted = [...existingColleges]
    .filter((c) => typeof c?.name === "string" && c.name.trim().length >= 5)
    .sort((a, b) => b.name.length - a.name.length);

  for (const college of sorted) {
    const nameLower = college.name.trim().toLowerCase();
    if (lowerHeadline.includes(nameLower)) {
      return college;
    }
  }
  return null;
}

/**
 * Extract best-effort school name, headCoach, division, and status from an RSS headline.
 */
function extractProposedFieldsFromHeadline(headline = "", feedType = "NEW_PROGRAM") {
  const cleanTitle = String(headline || "").replace(/\s+[-|]\s+[^-|]+$/, "").trim();
  const division = normalizeDivision(cleanTitle);

  let headCoach = "";
  const coachPatterns = [
    /\b(?:[Nn]ames|[Hh]ires|[Tt]abs|[Aa]nnounces)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z'-]+){1,2})\s+(?:as\s+)?(?:inaugural\s+|first\s+|new\s+)?(?:women'?s\s+)?(?:flag\s+football\s+)?[Hh]ead\s+[Cc]oach\b/,
    /\b([A-Z][a-z]+(?:\s+[A-Z][a-z'-]+){1,2})\s+(?:named|hired|tabbed)\s+(?:as\s+)?(?:inaugural\s+|first\s+|new\s+)?(?:women'?s\s+)?(?:flag\s+football\s+)?[Hh]ead\s+[Cc]oach\b/,
  ];
  for (const rx of coachPatterns) {
    const m = cleanTitle.match(rx);
    if (m && m[1]) {
      headCoach = m[1].trim();
      break;
    }
  }

  let guessedSchoolName = "";
  const schoolMatch = cleanTitle.match(
    /\b([A-Z][A-Za-z.&'-]+(?:\s+[A-Z][A-Za-z.&'-]+){0,4}\s+(?:University|College|Institute|State))\b/
  );
  if (schoolMatch && schoolMatch[1]) {
    guessedSchoolName = schoolMatch[1].trim();
  }

  const status =
    feedType === "NEW_PROGRAM" && /\b(adds|launches|announces|new program|inaugural|2027|2028)\b/i.test(cleanTitle)
      ? "Announced"
      : "Active";

  return {
    schoolName: guessedSchoolName || cleanTitle.slice(0, 120),
    headCoach,
    email: "",
    division,
    status,
  };
}

/**
 * Run the shared college scanner:
 * - Reads live colleges & existing collegeScanQueue (all statuses) for dedup
 * - Fetches configured RSS radar feeds (or candidate records)
 * - Stages newly discovered schools & proposed field updates into collegeScanQueue
 *   with { currentValues, proposedValues, changedFields, sourceUrl, validationStatus, status: 'pending' }
 * - Updates scannerMeta/colleges with { lastRunAt, lastRunStatus, newStagedCount }
 */
async function runCollegeScan({
  db,
  appId = DEFAULT_APP_ID,
  parser,
  feeds = DEFAULT_COLLEGE_RSS_FEEDS,
  now = Date.now(),
  logger = console,
} = {}) {
  if (!db) throw new Error("Firestore db instance is required for runCollegeScan.");
  if (!parser || typeof parser.parseURL !== "function") {
    throw new Error("RSS parser with parseURL() is required for runCollegeScan.");
  }

  const baseDataRef = db
    .collection("artifacts")
    .doc(appId)
    .collection("public")
    .doc("data");
  const collegesCol = baseDataRef.collection("colleges");
  const queueCol = baseDataRef.collection("collegeScanQueue");
  const metaRef = baseDataRef.collection("scannerMeta").doc("colleges");

  const [collegesSnap, queueSnap] = await Promise.all([
    collegesCol.get(),
    queueCol.get(),
  ]);

  const existingColleges = [];
  collegesSnap.forEach((docSnap) => {
    existingColleges.push({ id: docSnap.id, ...(docSnap.data() || {}) });
  });

  // Deduplicate against ALL collegeScanQueue statuses (pending, merged, rejected)
  const existingQueueUrls = new Set();
  const existingQueueTitles = new Set();
  queueSnap.forEach((docSnap) => {
    const d = docSnap.data() || {};
    const normUrl = normalizeSourceUrl(d.normalizedSourceUrl || d.sourceUrl || "");
    if (normUrl) existingQueueUrls.add(normUrl);
    if (typeof d.sourceTitle === "string" && d.sourceTitle.trim()) {
      existingQueueTitles.add(d.sourceTitle.trim().toLowerCase());
    }
  });

  let scannedCount = 0;
  let newStagedCount = 0;
  let skippedDuplicates = 0;
  let feedsSucceeded = 0;
  const feedErrors = [];

  for (const feedConfig of feeds) {
    try {
      const feed = await parser.parseURL(feedConfig.url);
      feedsSucceeded++;
      const items = Array.isArray(feed?.items) ? feed.items.slice(0, 12) : [];

      for (const item of items) {
        scannedCount++;
        const cleanTitle = String(item?.title || "").replace(/\s+/g, " ").trim();
        if (!cleanTitle) continue;

        // Filter out high school-only stories
        if (
          /\bhigh school\b|\bhs\b|\bvarsity girls\b/i.test(cleanTitle) &&
          !/\bcollege\b|\buniversity\b|\bncaa\b|\bnaia\b|\bnjcaa\b|\b3c2a\b/i.test(cleanTitle)
        ) {
          continue;
        }

        const safeSourceUrl = sanitizeExternalHttpUrl(item?.link || "");
        const normSourceUrl = normalizeSourceUrl(safeSourceUrl);
        if (!safeSourceUrl || !normSourceUrl) continue;

        // Aggregator blocklist check
        if (isAggregatorUrl(safeSourceUrl)) {
          continue;
        }

        const titleKey = cleanTitle.toLowerCase();
        if (existingQueueUrls.has(normSourceUrl) || existingQueueTitles.has(titleKey)) {
          skippedDuplicates++;
          continue;
        }

        const matchedCollege = findMatchingCollege(cleanTitle, existingColleges);
        const extracted = extractProposedFieldsFromHeadline(cleanTitle, feedConfig.type);
        const diff = computeCollegeDiff(matchedCollege, extracted);

        // Skip no-op updates for already-known colleges when nothing actually changed
        if (matchedCollege && diff.changedFields.length === 0) {
          skippedDuplicates++;
          continue;
        }

        const changeType = matchedCollege ? "field_update" : "new_school";
        const validationStatus =
          matchedCollege && diff.changedFields.length > 0 && extracted.headCoach
            ? "passed"
            : "needs_review";

        const queueDoc = {
          collegeId: matchedCollege ? matchedCollege.id : null,
          schoolName: matchedCollege ? matchedCollege.name : extracted.schoolName,
          state: matchedCollege?.state || "",
          changeType,
          discoveryType: feedConfig.type,
          currentValues: diff.currentValues,
          proposedValues: diff.proposedValues,
          changedFields: diff.changedFields,
          sourceUrl: safeSourceUrl,
          normalizedSourceUrl: normSourceUrl,
          sourceTitle: cleanTitle,
          validationStatus,
          status: "pending",
          createdAt: now,
          updatedAt: now,
        };

        await queueCol.add(queueDoc);
        existingQueueUrls.add(normSourceUrl);
        existingQueueTitles.add(titleKey);
        newStagedCount++;
      }
    } catch (err) {
      const msg = `${feedConfig.type || feedConfig.url}: ${err?.message || "RSS fetch failed"}`;
      feedErrors.push(msg);
      if (logger && typeof logger.warn === "function") {
        logger.warn("College scanner RSS error:", msg);
      }
    }
  }

  const lastRunStatus =
    feedsSucceeded === 0 && feedErrors.length > 0
      ? "error"
      : feedErrors.length > 0
        ? "partial"
        : "success";

  const metaPayload = {
    lastRunAt: now,
    lastRunStatus,
    newStagedCount,
    scannedCount,
    skippedDuplicates,
    updatedAt: now,
  };
  if (feedErrors.length > 0) {
    metaPayload.warnings = feedErrors.slice(0, 5);
  }

  await metaRef.set(metaPayload, { merge: true });

  return {
    success: lastRunStatus !== "error",
    newStagedCount,
    skippedDuplicates,
    scannedCount,
    lastRunAt: now,
    lastRunStatus,
  };
}

module.exports = {
  DEFAULT_APP_ID,
  AGGREGATOR_BLOCKLIST_DOMAINS,
  CANONICAL_DIVISIONS,
  TRACKED_COLLEGE_FIELDS,
  DEFAULT_COLLEGE_RSS_FEEDS,
  isAggregatorUrl,
  normalizeSchoolKey,
  normalizeDivision,
  computeCollegeDiff,
  findMatchingCollege,
  extractProposedFieldsFromHeadline,
  runCollegeScan,
};
