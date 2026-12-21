// functions/newsScanner.js
// Shared News Scanner helper called by both scheduledNewsScan (onSchedule)
// and scanNewsNow (admin-only onCall).

const { sanitizeExternalHttpUrl } = require("./securityHelpers");

const DEFAULT_APP_ID = "1:1017762631786:web:1663a6a926887b6173fa13";

const DEFAULT_NEWS_FEEDS = [
  {
    name: "BreakAway Data",
    url: "https://www.breakawaydata.com/flag-football-updates/feed.xml",
    defaultCategory: "COLLEGE",
  },
  {
    name: "Collegiate Flag Football",
    url: "https://www.collegiateflagfootball.com/feed/",
    defaultCategory: "COLLEGE",
  },
  {
    name: "Bing News - Women's College Flag Football",
    url: "https://www.bing.com/news/search?q=%22women%27s+flag+football%22+(NCAA+OR+NAIA+OR+NJCAA+OR+3C2A+OR+college+OR+university)&format=rss",
    defaultCategory: "COLLEGE",
  },
  {
    name: "Bing News - Girls Flag Football Industry",
    url: "https://www.bing.com/news/search?q=%22girls+flag+football%22+(sanctioned+OR+varsity+OR+NFL+OR+championship+OR+Olympic)&format=rss",
    defaultCategory: "INDUSTRY",
  },
  {
    name: "Google News - College Flag Football",
    url: "https://news.google.com/rss/search?q=%22women%27s+flag+football%22+(NCAA+OR+NAIA+OR+NJCAA+OR+3C2A+OR+college+OR+university)&hl=en-US&gl=US&ceid=US:en",
    defaultCategory: "COLLEGE",
  },
];

const NEWS_MAX_ITEMS_PER_FEED = 15;

/**
 * Normalize source_url for reliable cross-status deduplication:
 * - require http(s)
 * - lowercase protocol & hostname
 * - strip leading www.
 * - strip all utm_* query parameters (case-insensitive)
 * - sort remaining query parameters canonically
 * - strip trailing slash(es) and hash fragment
 */
function normalizeSourceUrl(rawUrl) {
  if (typeof rawUrl !== "string") return "";
  const safe = sanitizeExternalHttpUrl(rawUrl.trim());
  if (!safe) return "";

  let parsed;
  try {
    parsed = new URL(safe);
  } catch {
    return "";
  }

  const protocol = parsed.protocol.toLowerCase();
  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const port = parsed.port ? `:${parsed.port}` : "";

  const keptParams = [];
  for (const [key, val] of parsed.searchParams.entries()) {
    if (!/^utm_/i.test(key)) {
      keptParams.push([key, val]);
    }
  }
  keptParams.sort(([a], [b]) => a.localeCompare(b));
  const search = keptParams.length > 0
    ? `?${new URLSearchParams(keptParams).toString()}`
    : "";

  const pathname = (parsed.pathname || "").replace(/\/+$/, "");
  return `${protocol}//${host}${port}${pathname}${search}`;
}

/**
 * Parse an RSS item's original publication timestamp into epoch milliseconds.
 * Falls back to fallbackNow ONLY when no valid original date is present.
 */
function parseOriginalPublishedAt(item, fallbackNow = Date.now()) {
  if (!item || typeof item !== "object") return fallbackNow;
  const candidates = [item.isoDate, item.pubDate, item.publishedAt, item.timestamp];
  for (const candidate of candidates) {
    if (typeof candidate === "number" && Number.isFinite(candidate) && candidate > 0) {
      return candidate;
    }
    if (candidate && typeof candidate.toMillis === "function") {
      const ms = candidate.toMillis();
      if (Number.isFinite(ms) && ms > 0) return ms;
    }
    if (typeof candidate === "string" && candidate.trim()) {
      const parsed = Date.parse(candidate.trim());
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
  }
  return fallbackNow;
}

/**
 * Classify headline into RushLine Live News Wire badges (GLOBAL | COLLEGE | INDUSTRY).
 */
function classifyNewsCategory(title = "", defaultCategory = "INDUSTRY") {
  const hay = String(title || "");
  if (/\b(olympic|la28|2028|ifaf|world games|world championship|usa football|international|global)\b/i.test(hay)) {
    return "GLOBAL";
  }
  if (/\b(ncaa|naia|njcaa|3c2a|college|university|collegiate|head coach|scholarship|varsity program|adds flag football|women's flag)\b/i.test(hay)) {
    return "COLLEGE";
  }
  if (["GLOBAL", "COLLEGE", "INDUSTRY"].includes(defaultCategory)) {
    return defaultCategory;
  }
  return "INDUSTRY";
}

/**
 * Strip publishedAt from any update payload when the existing article already has publishedAt.
 * Guarantees no re-scan or update helper ever overwrites an existing article's publishedAt.
 */
function preserveImmutablePublishedAt(existingDoc, updates = {}) {
  const safeUpdates = { ...(updates || {}) };
  const hasExistingPublishedAt =
    existingDoc &&
    existingDoc.publishedAt !== undefined &&
    existingDoc.publishedAt !== null &&
    existingDoc.publishedAt !== "" &&
    existingDoc.publishedAt !== 0;

  if (hasExistingPublishedAt) {
    delete safeUpdates.publishedAt;
  }
  return safeUpdates;
}

/**
 * Collect normalized source URLs from ALL existing news documents across ALL statuses
 * (approved, pending, rejected, and legacy docs without status).
 */
function buildExistingNewsUrlSet(docs = []) {
  const seen = new Set();
  for (const doc of docs) {
    if (!doc || typeof doc !== "object") continue;
    const rawCandidates = [
      doc.normalizedSourceUrl,
      doc.source_url,
      doc.sourceUrl,
      doc.link,
    ];
    for (const candidate of rawCandidates) {
      const norm = normalizeSourceUrl(candidate);
      if (norm) seen.add(norm);
    }
  }
  return seen;
}

function cleanHeadline(rawTitle = "") {
  return String(rawTitle || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);
}

function cleanSnippet(rawSnippet = "") {
  return String(rawSnippet || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 400);
}

/**
 * Run the shared news scanner:
 * - Fetches configured RSS feeds
 * - Deduplicates normalized source_url against ALL news statuses (approved, pending, rejected)
 * - Never overwrites existing articles or their publishedAt
 * - Stages newly found stories as status: 'pending'
 * - Updates scannerMeta/news with { lastRunAt, lastRunStatus, newStagedCount, lastRunBy }
 */
async function runNewsScan({
  db,
  appId = DEFAULT_APP_ID,
  parser,
  feeds = DEFAULT_NEWS_FEEDS,
  now = Date.now(),
  lastRunBy = "scheduled",
  logger = console,
} = {}) {
  const cleanLastRunBy =
    typeof lastRunBy === "string" && lastRunBy.trim()
      ? lastRunBy.trim().slice(0, 128)
      : "scheduled";
  if (!db) throw new Error("Firestore db instance is required for runNewsScan.");
  if (!parser || typeof parser.parseURL !== "function") {
    throw new Error("RSS parser with parseURL() is required for runNewsScan.");
  }

  const newsCol = db
    .collection("artifacts")
    .doc(appId)
    .collection("public")
    .doc("data")
    .collection("news");
  const metaRef = db
    .collection("artifacts")
    .doc(appId)
    .collection("public")
    .doc("data")
    .collection("scannerMeta")
    .doc("news");

  let scannedCount = 0;
  let newStagedCount = 0;
  let skippedDuplicates = 0;
  let feedsSucceeded = 0;
  const feedErrors = [];
  let fatalError = null;

  try {
    // Load ALL news docs across ALL statuses (approved, pending, rejected) for deduplication
    const existingSnap = await newsCol.get();
    const existingDocs = [];
    existingSnap.forEach((docSnap) => {
      existingDocs.push(docSnap.data() || {});
    });
    const existingUrlSet = buildExistingNewsUrlSet(existingDocs);

    for (const feedConfig of feeds) {
      try {
        const feed = await parser.parseURL(feedConfig.url);
        feedsSucceeded++;
        const items = Array.isArray(feed?.items) ? feed.items.slice(0, NEWS_MAX_ITEMS_PER_FEED) : [];

        for (const item of items) {
          scannedCount++;
          const title = cleanHeadline(item?.title || "");
          const rawLink = String(item?.link || item?.guid || "").trim();
          const safeUrl = sanitizeExternalHttpUrl(rawLink);
          const normalizedUrl = normalizeSourceUrl(safeUrl);

          if (!title || !safeUrl || !normalizedUrl) {
            continue;
          }

          // Deduplicate across ALL statuses (approved, pending, rejected) -- never re-write or overwrite publishedAt
          if (existingUrlSet.has(normalizedUrl)) {
            skippedDuplicates++;
            continue;
          }

          // Skip generic NFL tackle/fantasy noise that lacks flag football context
          if (!/\bflag\s*football\b|\bgirls?\s+flag\b|\bwomen'?s\s+flag\b/i.test(`${title} ${item?.contentSnippet || ""}`)) {
            continue;
          }

          const originalPublishedAt = parseOriginalPublishedAt(item, now);
          const sourceName = String(
            item?.source?.name ||
            item?.creator ||
            feedConfig.name ||
            "Flag Football Wire"
          ).trim().slice(0, 120);

          const stagedDoc = {
            title,
            link: safeUrl,
            sourceUrl: safeUrl,
            source_url: safeUrl,
            normalizedSourceUrl: normalizedUrl,
            sourceName,
            source: "web",
            category: classifyNewsCategory(title, feedConfig.defaultCategory),
            summary: cleanSnippet(item?.contentSnippet || item?.content || ""),
            status: "pending",
            publishedAt: originalPublishedAt,
            timestamp: originalPublishedAt,
            stagedAt: now,
            updatedAt: now,
            automated: true,
          };

          await newsCol.add(stagedDoc);
          existingUrlSet.add(normalizedUrl);
          newStagedCount++;
        }
      } catch (err) {
        const msg = `${feedConfig.name || feedConfig.url}: ${err?.message || "RSS fetch failed"}`;
        feedErrors.push(msg);
        if (logger && typeof logger.warn === "function") {
          logger.warn("News scanner feed error:", msg);
        }
      }
    }
  } catch (err) {
    fatalError = err?.message || "Unexpected news scanner error";
    if (logger && typeof logger.error === "function") {
      logger.error("News scanner fatal error:", err);
    }
    throw err;
  } finally {
    const lastRunStatus = fatalError
      ? "error"
      : feedsSucceeded === 0 && feedErrors.length > 0
        ? "error"
        : feedErrors.length > 0
          ? "partial"
          : "success";

    const lastRunError = fatalError
      ? fatalError
      : lastRunStatus === "error" && feedErrors.length > 0
        ? feedErrors.join(" | ")
        : "";

    const metaPayload = {
      lastRunAt: now,
      lastRunStatus,
      lastRunError,
      lastRunBy: cleanLastRunBy,
      newStagedCount,
      scannedCount,
      skippedDuplicates,
      warnings: feedErrors.slice(0, 5),
      updatedAt: now,
    };

    try {
      await metaRef.set(metaPayload, { merge: true });
    } catch (metaErr) {
      if (logger && typeof logger.error === "function") {
        logger.error("Failed to write scannerMeta/news:", metaErr);
      }
    }
  }

  const lastRunStatus =
    feedsSucceeded === 0 && feedErrors.length > 0
      ? "error"
      : feedErrors.length > 0
        ? "partial"
        : "success";
  const lastRunError =
    lastRunStatus === "error" && feedErrors.length > 0 ? feedErrors.join(" | ") : "";

  return {
    success: lastRunStatus !== "error",
    newStagedCount,
    skippedDuplicates,
    scannedCount,
    lastRunAt: now,
    lastRunStatus,
    lastRunError,
    lastRunBy: cleanLastRunBy,
    warnings: feedErrors.slice(0, 5),
  };
}

module.exports = {
  DEFAULT_APP_ID,
  DEFAULT_NEWS_FEEDS,
  normalizeSourceUrl,
  parseOriginalPublishedAt,
  classifyNewsCategory,
  preserveImmutablePublishedAt,
  buildExistingNewsUrlSet,
  runNewsScan,
};
