// src/utils/newsWire.js
// Pure client-side helpers for Live News Wire filtering, sorting, URL normalization,
// and immutable publishedAt enforcement.

export const NEWS_CATEGORIES = [
  'GLOBAL',
  'COLLEGE',
  'INDUSTRY',
  'ANNOUNCEMENT',
  'RECRUITING',
  'TOURNAMENT',
  'COMBINE',
];

/**
 * Normalize a source URL for consistent deduplication:
 * - validates http(s)
 * - lowercases protocol & host
 * - strips leading www.
 * - removes utm_* query params (case-insensitive)
 * - strips trailing slash and hash fragment
 */
export function normalizeNewsUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return '';
  }

  const protocol = parsed.protocol.toLowerCase();
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const port = parsed.port ? `:${parsed.port}` : '';

  const keptParams = [];
  for (const [k, v] of parsed.searchParams.entries()) {
    if (!/^utm_/i.test(k)) {
      keptParams.push([k, v]);
    }
  }
  keptParams.sort(([a], [b]) => a.localeCompare(b));
  const search = keptParams.length > 0
    ? `?${new URLSearchParams(keptParams).toString()}`
    : '';

  const pathname = (parsed.pathname || '').replace(/\/+$/, '');
  return `${protocol}//${host}${port}${pathname}${search}`;
}

/**
 * Convert epoch ms, numeric string, Date, ISO string, or Firestore Timestamp
 * (including { seconds } / { _seconds }) into epoch ms (or 0).
 */
export function toEpochMs(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (value && typeof value.toMillis === 'function') {
    const ms = value.toMillis();
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  }
  if (typeof value === 'string' && value.trim()) {
    const trimmed = value.trim();
    if (/^\d{10,16}$/.test(trimmed)) {
      const num = Number(trimmed);
      return Number.isFinite(num) && num > 0 ? num : 0;
    }
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  }
  if (value && typeof value.seconds === 'number') {
    return value.seconds * 1000;
  }
  if (value && typeof value._seconds === 'number') {
    return value._seconds * 1000;
  }
  return 0;
}

/**
 * Resolve an article's canonical original publishedAt timestamp (epoch ms).
 */
export function getArticlePublishedAtMs(article) {
  if (!article || typeof article !== 'object') return 0;
  const pub = toEpochMs(article.publishedAt ?? article.pubDate);
  if (pub > 0) return pub;
  return toEpochMs(article.timestamp ?? article.stagedAt ?? article.createdAt);
}

/**
 * Extract pre-filled review form fields from any news queue item (including legacy
 * documents missing `status` or using alternate field names like headline/description/source_url).
 */
export function newsItemToEditDraft(item = {}) {
  return {
    title: String(item.title || item.headline || '').trim(),
    category: String(item.category || 'COLLEGE').trim().toUpperCase(),
    sourceUrl: String(item.sourceUrl || item.source_url || item.link || '').trim(),
    sourceName: String(item.sourceName || item.source || '').trim(),
    summary: String(item.summary || item.description || '').trim(),
    publishedAt: formatNewsDate(item),
  };
}

/**
 * Parse best-effort school name, head coach, division, and status hints from an RSS
 * headline so legacy staged queue items arrive pre-filled without manual copy-pasting.
 */
export function parseCollegeHintsFromHeadline(headline = '', fallbackType = '') {
  const cleanTitle = String(headline || '').replace(/\s+[-|]\s+[^-|]+$/, '').trim();
  const upper = cleanTitle.toUpperCase();

  let division = '';
  if (/NCAA\s*(D\s*III|D3|DIVISION\s*(III|3))|\bDIII\b|\bD3\b/.test(upper)) division = 'NCAA DIII';
  else if (/NCAA\s*(D\s*II|D2|DIVISION\s*(II|2))|\bDII\b|\bD2\b/.test(upper)) division = 'NCAA DII';
  else if (/NCAA\s*(D\s*I|D1|DIVISION\s*(I|1))|\bDI\b|\bD1\b/.test(upper)) division = 'NCAA DI';
  else if (/\bNAIA\b/.test(upper)) division = 'NAIA';
  else if (/\bNJCAA\b/.test(upper)) division = 'NJCAA';
  else if (/\b(3C2A|CCCAA)\b/.test(upper)) division = '3C2A';
  else if (/\bUSCAA\b/.test(upper)) division = 'USCAA';
  else if (/\bCLUB\b/.test(upper)) division = 'Club';

  let headCoach = '';
  const coachPatterns = [
    /\b(?:[Nn]ames|[Hh]ires|[Tt]abs|[Aa]nnounces)\s+([A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'-]+){1,2})\s+(?:as\s+|the\s+)?(?:inaugural\s+|first\s+|new\s+)?(?:[Ww]omen['’]?s\s+)?(?:[Ff]lag\s+[Ff]ootball\s+)?(?:[Hh]ead\s+)?[Cc]oach\b/,
    /\b([A-Z][a-zA-Z'-]+(?:\s+[A-Z][a-zA-Z'-]+){1,2})\s+(?:named|hired|tabbed)\s+(?:as\s+|the\s+)?(?:inaugural\s+|first\s+|new\s+)?(?:[Ww]omen['’]?s\s+)?(?:[Ff]lag\s+[Ff]ootball\s+)?(?:[Hh]ead\s+)?[Cc]oach\b/,
  ];
  for (const rx of coachPatterns) {
    const m = cleanTitle.match(rx);
    if (m && m[1]) {
      headCoach = m[1].trim();
      break;
    }
  }

  let schoolName = '';
  const schoolMatch = cleanTitle.match(
    /\b([A-Z][A-Za-z.&'-]+(?:\s+[A-Z][A-Za-z.&'-]+){0,4}\s+(?:University|College|Institute|State))\b/
  );
  if (schoolMatch && schoolMatch[1]) {
    schoolName = schoolMatch[1].trim();
  }

  let status = '';
  if (/\b2027-28\b/.test(cleanTitle)) status = 'Launching 2027-28';
  else if (/\b2026-27\b/.test(cleanTitle)) status = 'Launching 2026-27';
  else if (/NEW/i.test(fallbackType) || /\b(adds|launches|announces|new program|inaugural)\b/i.test(cleanTitle)) {
    status = 'Announced';
  }

  return { schoolName, headCoach, division, status };
}

/**
 * Filter strictly for status === 'approved' and sort by original publishedAt descending.
 */
export function sortApprovedNews(articles, maxItems = 15) {
  if (!Array.isArray(articles)) return [];
  const sorted = articles
    .filter((item) => item && item.status === 'approved')
    .sort((a, b) => {
      const diff = getArticlePublishedAtMs(b) - getArticlePublishedAtMs(a);
      if (diff !== 0) return diff;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });
  return typeof maxItems === 'number' && maxItems > 0 ? sorted.slice(0, maxItems) : sorted;
}

/**
 * Format an article's original publishedAt date as MM/DD/YYYY (en-US).
 */
export function formatNewsDate(article) {
  const ms = getArticlePublishedAtMs(article);
  if (!ms) return '';
  const d = new Date(ms);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${mm}/${dd}/${yyyy}`;
}

/**
 * Build a Firestore update payload for editing/approving/rejecting a news article
 * while guaranteeing an existing article's original publishedAt is NEVER overwritten.
 */
export function buildNewsUpdatePayload(existingArticle, patch = {}, now = Date.now()) {
  const safePatch = { ...patch };
  const existingPublishedAt = toEpochMs(existingArticle?.publishedAt);
  if (existingPublishedAt > 0) {
    delete safePatch.publishedAt;
  }
  if (typeof safePatch.sourceUrl === 'string' || typeof safePatch.link === 'string') {
    const rawUrl = String(safePatch.sourceUrl ?? safePatch.link ?? '').trim();
    safePatch.link = rawUrl;
    safePatch.sourceUrl = rawUrl;
    safePatch.source_url = rawUrl;
    safePatch.normalizedSourceUrl = normalizeNewsUrl(rawUrl);
  }
  safePatch.updatedAt = now;
  return safePatch;
}

/**
 * Format a scannerMeta lastRunAt timestamp for AdminPanel display.
 */
export function formatScannerTimestamp(value) {
  const ms = toEpochMs(value);
  if (!ms) return 'Never run';
  return new Date(ms).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

const BLOCKED_COLLEGE_WEBSITE_HOSTS = [
  'news.google.com',
  'google.com',
  'fieldlevel.com',
  'ncsasports.org',
  'sportsrecruits.com',
];

/**
 * Sanitize a candidate official college website URL prior to queue display or merge.
 * Strictly blocks news proxy/aggregator hosts and guarantees a news article's own
 * sourceUrl can NEVER populate colleges.website.
 */
export function sanitizeMergedCollegeWebsite(candidateUrl = '', sourceUrl = '') {
  const trimmed = typeof candidateUrl === 'string' ? candidateUrl.trim() : '';
  if (!trimmed) return '';
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return '';
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return '';
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (
    BLOCKED_COLLEGE_WEBSITE_HOSTS.some(
      (blocked) => host === blocked || host.endsWith(`.${blocked}`)
    )
  ) {
    return '';
  }
  const normCandidate = normalizeNewsUrl(trimmed);
  const normSource = normalizeNewsUrl(sourceUrl || '');
  if (!normCandidate || (normSource && normCandidate === normSource)) {
    return '';
  }
  return trimmed;
}
