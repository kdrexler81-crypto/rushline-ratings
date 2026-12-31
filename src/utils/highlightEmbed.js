// src/utils/highlightEmbed.js
// Strict HTTPS-only highlight video URL parser & inline embed normalizer for YouTube, Hudl, Google Drive, Instagram, and FieldLevel.

const YOUTUBE_HOSTS = new Set([
  'www.youtube.com',
  'youtube.com',
  'm.youtube.com',
  'youtu.be',
  'www.youtube-nocookie.com',
  'youtube-nocookie.com',
]);

const HUDL_HOSTS = new Set([
  'www.hudl.com',
  'hudl.com',
  'm.hudl.com',
]);

const GOOGLE_DRIVE_HOSTS = new Set([
  'drive.google.com',
]);

const INSTAGRAM_HOSTS = new Set([
  'www.instagram.com',
  'instagram.com',
]);

const FIELDLEVEL_HOST_REGEX = /^(?:[a-z0-9-]+\.)*fieldlevel\.com$/;
const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;
const GOOGLE_DRIVE_ID_REGEX = /^[A-Za-z0-9_-]+$/;
const GOOGLE_DRIVE_FILE_PATH_REGEX = /^\/file\/d\/([A-Za-z0-9_-]+)\/(?:view|preview)\/?$/i;
const HUDL_EMBED_PATH_REGEX = /^\/embed\/video\/([A-Za-z0-9/_-]+?)\/?$/i;
const HUDL_VIDEO_PATH_REGEX = /^\/video\/([A-Za-z0-9/_-]+?)\/?$/i;
const HUDL_SHORT_PATH_REGEX = /^\/v\/([A-Za-z0-9_-]+)\/?$/i;
const INSTAGRAM_MEDIA_PATH_REGEX = /^\/(reel|reels|p)\/([A-Za-z0-9_-]+)(?:\/embed)?\/?$/i;

/**
 * Parses a highlight video URL and returns inline <iframe> embed instructions by default
 * for YouTube, Hudl, Google Drive, and FieldLevel.
 *
 * Strictly requires `https://` protocol and allowlisted hosts (`youtube.com`, `youtu.be`,
 * `youtube-nocookie.com`, `hudl.com`, `drive.google.com`, `fieldlevel.com`).
 * Returns `null` for `http:`, `javascript:`, `data:`, malformed strings,
 * path-traversal attempts, bare root domains, or unsupported hosts.
 */
export function getHighlightEmbed(rawUrl) {
  if (typeof rawUrl !== 'string') return null;
  let candidate = rawUrl.trim();
  if (!candidate) return null;

  // Support pasted <iframe ... src="..."> snippets safely via regex (never dangerouslySetInnerHTML)
  const iframeSrcMatch = candidate.match(/<iframe\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i);
  if (iframeSrcMatch) {
    candidate = iframeSrcMatch[1].replace(/&amp;/gi, '&').trim();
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

  // 1. YouTube (watch?v=, youtu.be/, shorts/, live/, embed/, v/)
  if (YOUTUBE_HOSTS.has(host)) {
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
    } else if (/^\/watch\/?$/.test(parsed.pathname)) {
      videoId = parsed.searchParams.get('v') || '';
    } else {
      const match = parsed.pathname.match(
        /^\/(?:embed|shorts|live|v)\/([A-Za-z0-9_-]{11})(?:\/|$)/
      );
      videoId = match ? match[1] : '';
    }

    if (YOUTUBE_ID_REGEX.test(videoId)) {
      return {
        type: 'iframe',
        platform: 'youtube',
        platformName: 'YouTube',
        label: 'YouTube Highlight',
        embedUrl: `https://www.youtube.com/embed/${videoId}`,
        externalUrl: parsed.href,
        ctaLabel: 'Watch on YouTube',
        helperText: 'Opens official highlight video on YouTube in a new tab.',
      };
    }
    return null;
  }

  // 2. Hudl (strictly rewrite video/, embed/video/, and /v/ to https://www.hudl.com/embed/video/...)
  //    Never pass www.hudl.com/video/..., www.hudl.com/v/..., or www.hudl.com/profile/... as iframe src
  //    (Hudl blocks framing those endpoints via X-Frame-Options / CSP frame-ancestors).
  if (HUDL_HOSTS.has(host)) {
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (!cleanPath || cleanPath === '/') {
      return null;
    }

    const embedMatch = parsed.pathname.match(HUDL_EMBED_PATH_REGEX);
    if (embedMatch) {
      return {
        type: 'iframe',
        platform: 'hudl',
        platformName: 'Hudl',
        label: 'Hudl Highlight',
        embedUrl: `https://www.hudl.com/embed/video/${embedMatch[1]}`,
        externalUrl: parsed.href,
        ctaLabel: 'Watch on Hudl',
        helperText: 'Opens official game film on Hudl in a new tab.',
      };
    }
    const videoMatch = parsed.pathname.match(HUDL_VIDEO_PATH_REGEX);
    if (videoMatch) {
      return {
        type: 'iframe',
        platform: 'hudl',
        platformName: 'Hudl',
        label: 'Hudl Highlight',
        embedUrl: `https://www.hudl.com/embed/video/${videoMatch[1]}`,
        externalUrl: parsed.href,
        ctaLabel: 'Watch on Hudl',
        helperText: 'Opens official game film on Hudl in a new tab.',
      };
    }
    const shortMatch = parsed.pathname.match(HUDL_SHORT_PATH_REGEX);
    if (shortMatch) {
      return {
        type: 'iframe',
        platform: 'hudl',
        platformName: 'Hudl',
        label: 'Hudl Highlight',
        embedUrl: `https://www.hudl.com/embed/video/${shortMatch[1]}`,
        externalUrl: parsed.href,
        ctaLabel: 'Watch on Hudl',
        helperText: 'Opens official game film on Hudl in a new tab.',
      };
    }
    // Non-embeddable Hudl URLs (e.g., /profile/... or other pages without a /embed/video/ endpoint)
    return {
      type: 'link',
      platform: 'hudl',
      platformName: 'Hudl',
      label: 'Hudl Highlight',
      embedUrl: null,
      externalUrl: parsed.href,
      ctaLabel: 'Watch on Hudl',
      helperText: 'Opens official Hudl profile and highlights in a new tab.',
    };
  }

  // 3. Google Drive (/file/d/{fileId}/view, /file/d/{fileId}/preview, /open?id={fileId})
  //    Ignores query params such as ?usp=drivesdk or ?usp=sharing and canonicalizes to /preview & /view.
  if (GOOGLE_DRIVE_HOSTS.has(host)) {
    let fileId = '';
    const fileMatch = parsed.pathname.match(GOOGLE_DRIVE_FILE_PATH_REGEX);
    if (fileMatch) {
      fileId = fileMatch[1];
    } else if (/^\/open\/?$/i.test(parsed.pathname)) {
      fileId = (parsed.searchParams.get('id') || '').trim();
    }

    if (GOOGLE_DRIVE_ID_REGEX.test(fileId)) {
      return {
        type: 'iframe',
        platform: 'google_drive',
        platformName: 'Google Drive',
        label: 'Google Drive Highlight',
        embedUrl: `https://drive.google.com/file/d/${fileId}/preview`,
        externalUrl: `https://drive.google.com/file/d/${fileId}/view`,
        ctaLabel: 'Watch on Google Drive',
        helperText: 'Opens official highlight video on Google Drive in a new tab.',
      };
    }
    return null;
  }

  // 4. Instagram (/reel/{code}/, /reels/{code}/, /p/{code}/ -> 9:16 inline iframe embed;
  //    non-embeddable paths like /stories/highlights/... or bare profiles -> type: 'link')
  if (INSTAGRAM_HOSTS.has(host)) {
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (!cleanPath || cleanPath === '/') {
      return null;
    }

    const mediaMatch = parsed.pathname.match(INSTAGRAM_MEDIA_PATH_REGEX);
    if (mediaMatch) {
      const mediaType = mediaMatch[1].toLowerCase() === 'p' ? 'p' : 'reel';
      const shortcode = mediaMatch[2];
      return {
        type: 'iframe',
        platform: 'instagram',
        platformName: 'Instagram',
        label: 'Instagram Highlight',
        aspectRatio: '9:16',
        embedUrl: `https://www.instagram.com/${mediaType}/${shortcode}/embed/`,
        externalUrl: `https://www.instagram.com/${mediaType}/${shortcode}/`,
        ctaLabel: 'Watch on Instagram',
        helperText: 'Opens official highlight reel on Instagram in a new tab.',
      };
    }

    return {
      type: 'link',
      platform: 'instagram',
      platformName: 'Instagram',
      label: 'Instagram Highlight',
      aspectRatio: '9:16',
      embedUrl: null,
      externalUrl: parsed.href,
      ctaLabel: 'Watch on Instagram',
      helperText: 'Opens official highlight reel or profile on Instagram in a new tab.',
    };
  }

  // 5. FieldLevel — open in a new tab via branded link card (FieldLevel blocks cross-origin framing)
  if (FIELDLEVEL_HOST_REGEX.test(host)) {
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (!cleanPath || cleanPath === '/') {
      return null;
    }
    return {
      type: 'link',
      platform: 'fieldlevel',
      platformName: 'FieldLevel',
      label: 'FieldLevel Highlight',
      embedUrl: null,
      externalUrl: parsed.href,
      ctaLabel: 'Watch on FieldLevel',
      helperText: 'Opens official game film and recruiting highlights on FieldLevel in a new tab.',
    };
  }

  return null;
}

/**
 * Normalizes a pasted highlight URL or raw `<iframe src="...">` snippet before saving
 * to Firestore so `hudlLink` stores a clean `https://...` URL (compatible with
 * `isValidOptionalHttpUrl` in `firestore.rules` for athlete/parent self-updates).
 */
export function normalizeHighlightUrlForSave(rawInput) {
  if (typeof rawInput !== 'string') return '';
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  if (/<iframe\b/i.test(trimmed)) {
    const embed = getHighlightEmbed(trimmed);
    if (embed?.embedUrl) return embed.embedUrl;
    if (embed?.externalUrl) return embed.externalUrl;
  }
  return trimmed;
}
