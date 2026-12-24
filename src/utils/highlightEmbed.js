// src/utils/highlightEmbed.js
// Strict HTTPS-only highlight video URL parser & embed normalizer for YouTube, Hudl, and FieldLevel.

const YOUTUBE_HOSTS = new Set([
  'www.youtube.com',
  'youtube.com',
  'm.youtube.com',
  'youtu.be',
]);

const HUDL_HOSTS = new Set([
  'www.hudl.com',
  'hudl.com',
]);

const FIELDLEVEL_HOST_REGEX = /^(?:[a-z0-9-]+\.)*fieldlevel\.com$/;
const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const HUDL_EMBED_PATH_REGEX = /^\/embed\/video\/([A-Za-z0-9/_-]+)$/;
const HUDL_VIDEO_PATH_REGEX = /^\/video\/([A-Za-z0-9/_-]+)$/;

/**
 * Parses a highlight video URL and returns normalized embed instructions for
 * YouTube (iframe), Hudl (iframe), or FieldLevel (branded external card).
 *
 * Strictly requires `https://` protocol and allowlisted hosts.
 * Returns `null` for `http:`, `javascript:`, `data:`, malformed strings,
 * path-traversal attempts, or unsupported hosts.
 */
export function getHighlightEmbed(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  let candidate = rawUrl.trim();
  if (!candidate) return null;

  // Support pasted <iframe src="..."> snippets safely by extracting src before URL parsing
  const iframeSrcMatch = candidate.match(/<iframe\b[^>]*\bsrc=["']([^"']+)["']/i);
  if (iframeSrcMatch) {
    candidate = iframeSrcMatch[1].trim();
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:') {
    return null;
  }

  if (candidate.includes('..') || /%2e%2e/i.test(candidate) || parsed.pathname.includes('..')) {
    return null;
  }

  const host = parsed.hostname.toLowerCase();

  // 1. YouTube (watch, youtu.be, shorts, embed)
  if (YOUTUBE_HOSTS.has(host)) {
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
    } else if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v') || '';
    } else {
      const match = parsed.pathname.match(/^\/(?:embed|shorts)\/([A-Za-z0-9_-]{11})(?:\/|$)/);
      videoId = match ? match[1] : '';
    }

    if (YOUTUBE_ID_REGEX.test(videoId)) {
      return {
        type: 'iframe',
        platform: 'youtube',
        label: 'YouTube Highlight',
        embedUrl: `https://www.youtube.com/embed/${videoId}`,
        externalUrl: parsed.href,
      };
    }
    return null;
  }

  // 2. Hudl (video or embed/video)
  if (HUDL_HOSTS.has(host)) {
    const embedMatch = parsed.pathname.match(HUDL_EMBED_PATH_REGEX);
    if (embedMatch) {
      return {
        type: 'iframe',
        platform: 'hudl',
        label: 'Hudl Highlight',
        embedUrl: `https://www.hudl.com/embed/video/${embedMatch[1]}`,
        externalUrl: parsed.href,
      };
    }
    const videoMatch = parsed.pathname.match(HUDL_VIDEO_PATH_REGEX);
    if (videoMatch) {
      return {
        type: 'iframe',
        platform: 'hudl',
        label: 'Hudl Highlight',
        embedUrl: `https://www.hudl.com/embed/video/${videoMatch[1]}`,
        externalUrl: parsed.href,
      };
    }
    return null;
  }

  // 3. FieldLevel (commonly blocks cross-origin iframes via X-Frame-Options/CSP -> branded card)
  if (FIELDLEVEL_HOST_REGEX.test(host)) {
    return {
      type: 'card',
      platform: 'fieldlevel',
      label: 'FieldLevel Highlight',
      embedUrl: null,
      externalUrl: parsed.href,
      ctaLabel: 'Watch on FieldLevel',
      helperText: 'Opens official game film and recruiting highlights on FieldLevel in a new tab.',
    };
  }

  return null;
}
