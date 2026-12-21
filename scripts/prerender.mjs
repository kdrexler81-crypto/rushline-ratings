// scripts/prerender.mjs
// Build-time pre-renderer for RushLine Ratings public SEO routes.
// Runs in pure Node.js using Vite's SSR bundle (no headless browser binary needed on Vercel).
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const ssrDir = path.join(rootDir, 'dist-ssr');
const CANONICAL_ORIGIN = 'https://www.rushlineratings.com';

const escapeHtmlAttr = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const escapeHtmlText = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const serializeJsonLd = (data) =>
  JSON.stringify(data).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');

async function loadEnvValue(keys) {
  for (const key of keys) {
    if (process.env[key]) return String(process.env[key]).trim();
  }
  for (const envFile of ['.env.local', '.env']) {
    try {
      const raw = await fs.readFile(path.join(rootDir, envFile), 'utf8');
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx === -1) continue;
        const k = trimmed.slice(0, eqIdx).trim();
        if (!keys.includes(k)) continue;
        const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
        if (val) return val;
      }
    } catch {
      // Env file optional in CI
    }
  }
  return '';
}

async function fetchLiveCollegeCount(fallbackCount) {
  const projectId = await loadEnvValue(['VITE_FIREBASE_PROJECT_ID']);
  const appId = await loadEnvValue(['VITE_FIREBASE_APP_ID']);
  if (!projectId || !appId || typeof fetch !== 'function') {
    return { count: fallbackCount, source: 'fallback' };
  }

  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/artifacts/${encodeURIComponent(
    appId
  )}/public/data:runAggregationQuery`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredAggregationQuery: {
          structuredQuery: {
            from: [{ collectionId: 'colleges' }],
          },
          aggregations: [{ alias: 'total', count: {} }],
        },
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      return { count: fallbackCount, source: 'fallback' };
    }
    const payload = await res.json();
    const first = Array.isArray(payload) ? payload[0] : payload;
    const rawVal = first?.result?.aggregateFields?.total?.integerValue;
    const parsed = Number(rawVal);
    if (Number.isFinite(parsed) && parsed > 0) {
      return { count: Math.floor(parsed), source: 'firestore' };
    }
  } catch {
    // Offline / sandboxed CI falls back cleanly
  } finally {
    clearTimeout(timer);
  }
  return { count: fallbackCount, source: 'fallback' };
}

function applyHeadMeta(templateHtml, route, seo) {
  const canonicalPath = seo.canonicalPath || route;
  const canonicalHref = `${CANONICAL_ORIGIN}${canonicalPath === '/' ? '/' : canonicalPath}`;
  const title = seo.title || 'RushLine Ratings | Verified Flag Football Rankings & Recruiting';
  const description =
    seo.description ||
    'The Standard for Verified Flag Football Rankings & Recruiting. Powered by DNA Athletics.';
  const ogTitle = seo.ogTitle || title;
  const ogDescription = seo.ogDescription || description;
  const ogImage = seo.ogImage || `${CANONICAL_ORIGIN}/images/brand/og-image.webp`;

  let out = templateHtml;

  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlText(title)}</title>`);
  out = out.replace(
    /<meta\s+name="description"[\s\S]*?\/>/i,
    `<meta name="description" content="${escapeHtmlAttr(description)}" />`
  );
  out = out.replace(
    /<link\s+rel="canonical"[\s\S]*?\/>/i,
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalHref)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:url"[\s\S]*?\/>/i,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalHref)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:title"[\s\S]*?\/>/i,
    `<meta property="og:title" content="${escapeHtmlAttr(ogTitle)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:description"[\s\S]*?\/>/i,
    `<meta property="og:description" content="${escapeHtmlAttr(ogDescription)}" />`
  );
  out = out.replace(
    /<meta\s+property="og:image"[\s\S]*?\/>/i,
    `<meta property="og:image" content="${escapeHtmlAttr(ogImage)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:title"[\s\S]*?\/>/i,
    `<meta name="twitter:title" content="${escapeHtmlAttr(ogTitle)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:description"[\s\S]*?\/>/i,
    `<meta name="twitter:description" content="${escapeHtmlAttr(ogDescription)}" />`
  );
  out = out.replace(
    /<meta\s+name="twitter:image"[\s\S]*?\/>/i,
    `<meta name="twitter:image" content="${escapeHtmlAttr(ogImage)}" />`
  );

  // Strip any pre-existing JSON-LD block and inject route-specific structured data
  out = out.replace(/<script[^>]*data-rushline-jsonld="true"[^>]*>[\s\S]*?<\/script>\s*/gi, '');
  if (seo.jsonLd) {
    const jsonLdTag = `    <script type="application/ld+json" data-rushline-jsonld="true">${serializeJsonLd(
      seo.jsonLd
    )}</script>\n  </head>`;
    out = out.replace('</head>', jsonLdTag);
  }

  return out;
}

async function run() {
  const templatePath = path.join(distDir, 'index.html');
  const templateHtml = await fs.readFile(templatePath, 'utf8');
  const ssrEntryPath = pathToFileURL(path.join(ssrDir, 'entry-server.js')).href;

  try {
    const { render, PRERENDER_ROUTES, DEFAULT_COLLEGE_COUNT } = await import(ssrEntryPath);
    const { count: collegeCount, source: countSource } = await fetchLiveCollegeCount(
      DEFAULT_COLLEGE_COUNT
    );

    for (const route of PRERENDER_ROUTES) {
      const { html, seo } = render(route, { collegeCount });
      let pageHtml = applyHeadMeta(templateHtml, route, seo);
      pageHtml = pageHtml.replace(
        '<div id="root"></div>',
        `<div id="root" data-prerender-path="${escapeHtmlAttr(route)}" data-college-count="${collegeCount}">${html}</div>`
      );

      if (pageHtml.includes('0 Prospects') || pageHtml.includes('0 Schools')) {
        throw new Error(`Pre-rendered route ${route} leaked zero-state counter copy.`);
      }
      if (/dnaflagratings\.com/i.test(pageHtml)) {
        throw new Error(`Pre-rendered route ${route} leaked legacy dnaflagratings.com URL.`);
      }
      if (new RegExp(['320', '\\s*\\+'].join('')).test(pageHtml)) {
        throw new Error(`Pre-rendered route ${route} leaked stale hardcoded college count.`);
      }

      const targetPath =
        route === '/'
          ? templatePath
          : path.join(distDir, route.replace(/^\/+/, ''), 'index.html');
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      await fs.writeFile(targetPath, pageHtml, 'utf8');
    }

    console.log(
      `[prerender] Pre-rendered ${PRERENDER_ROUTES.length} public routes into dist/ (collegeCount=${collegeCount}, source=${countSource}): ${PRERENDER_ROUTES.join(', ')}`
    );
  } finally {
    await fs.rm(ssrDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('[prerender] Failed:', err);
  process.exit(1);
});
