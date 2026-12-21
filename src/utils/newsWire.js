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
 * Convert epoch ms, Date, ISO string, or Firestore Timestamp into epoch ms (or 0).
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
    const ms = Date.parse(value.trim());
    return Number.isFinite(ms) && ms > 0 ? ms : 0;
  }
  if (value && typeof value.seconds === 'number') {
    return value.seconds * 1000;
  }
  return 0;
}

/**
 * Resolve an article's canonical original publishedAt timestamp (epoch ms).
 */
export function getArticlePublishedAtMs(article) {
  if (!article || typeof article !== 'object') return 0;
  const pub = toEpochMs(article.publishedAt);
  if (pub > 0) return pub;
  return toEpochMs(article.timestamp);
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
