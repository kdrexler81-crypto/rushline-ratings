// scripts/prerender.mjs
// Build-time pre-renderer & static SEO / agent-endpoint generator for RushLine Ratings.
// Runs in pure Node.js using Vite's SSR bundle (no headless browser binary needed on Vercel).
// Generates:
//   - Pre-rendered static HTML for all core + pSEO college, event, and sanctioning routes
//   - public/sitemap.xml & dist/sitemap.xml (excluding expired events)
//   - public/llms.txt & dist/llms.txt (zero PII / zero coach emails)
//   - public/data/{sanctioning,colleges-summary,methodology}.json & dist/data/*.json

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { STATE_SANCTIONING_DATA, NJ_FLAGSHIP_HIGHLIGHT, SANCTIONING_LAST_UPDATED } from '../src/data/stateSanctioning.js';
import { FALLBACK_EVENTS } from '../src/data/fallbackEvents.js';
import {
  DIVISION_HUBS,
  EVENT_CATEGORY_HUBS,
  extractConferences,
  getCollegeSlug,
  getEventSlug,
  getOfficialCollegeLink,
  getTodayIsoDate,
  isEventExpired,
  isStrictIso8601Date,
  formatLastUpdatedDate,
} from '../src/utils/pseo.js';
import { normalizeEventRecord } from '../src/utils/eventsHub.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const publicDir = path.join(rootDir, 'public');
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

const escapeXml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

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

function fromFirestoreValue(val) {
  if (!val || typeof val !== 'object') return null;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (val.arrayValue?.values || []).map(fromFirestoreValue);
  }
  if ('mapValue' in val) {
    const out = {};
    for (const [k, v] of Object.entries(val.mapValue?.fields || {})) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function parseFirestoreDoc(docObj) {
  const id = String(docObj?.name || '').split('/').pop();
  const data = { id };
  for (const [k, v] of Object.entries(docObj?.fields || {})) {
    data[k] = fromFirestoreValue(v);
  }
  return data;
}

async function fetchPublicCollection(projectId, appId, collectionId, maxDocs = 1000) {
  if (!projectId || !appId || typeof fetch !== 'function') return null;
  const docs = [];
  let pageToken = '';
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents/artifacts/${encodeURIComponent(
    appId
  )}/public/data/${encodeURIComponent(collectionId)}`;

  while (docs.length < maxDocs) {
    const url = `${baseUrl}?pageSize=300${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) return null;
      const payload = await res.json();
      const batch = Array.isArray(payload.documents) ? payload.documents.map(parseFirestoreDoc) : [];
      docs.push(...batch);
      if (!payload.nextPageToken || batch.length === 0) break;
      pageToken = payload.nextPageToken;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return docs;
}

async function fetchLiveCollegeCount(projectId, appId, fallbackCount) {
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
          structuredQuery: { from: [{ collectionId: 'colleges' }] },
          aggregations: [{ alias: 'total', count: {} }],
        },
      }),
      signal: controller.signal,
    });
    if (!res.ok) return { count: fallbackCount, source: 'fallback' };
    const payload = await res.json();
    const first = Array.isArray(payload) ? payload[0] : payload;
    const parsed = Number(first?.result?.aggregateFields?.total?.integerValue);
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

const COLLEGE_STATE_WEBSITE_BACKFILL = {
  'st-olaf-college': { state: 'MN', website: 'https://www.stolaf.edu' },
  'edgewood-university': { state: 'WI', website: 'https://www.edgewood.edu' },
  'le-moyne-college': { state: 'NY', website: 'https://www.lemoyne.edu' },
};

/**
 * Strip coach emails, phone numbers, and any non-public fields before SSR or JSON feed output.
 */
function sanitizeCollegeForPublic(raw = {}) {
  const slug = getCollegeSlug(raw);
  const backfill = COLLEGE_STATE_WEBSITE_BACKFILL[slug] || {};
  const state = String(raw.state || '').trim().toUpperCase() || backfill.state || '';
  const website = String(raw.website || '').trim() || backfill.website || '';
  return {
    id: raw.id || '',
    slug,
    name: String(raw.name || '').trim(),
    state,
    division: String(raw.division || '').trim(),
    conference: String(raw.conference || '').trim(),
    status: String(raw.status || 'Active').trim(),
    website,
    questionnaireUrl: raw.questionnaireUrl || raw.questionnaire || raw.recruitUrl || '',
    logoUrl: raw.logoUrl || '',
    activelyRecruiting: Boolean(raw.activelyRecruiting),
    recruitingNeeds: Array.isArray(raw.recruitingNeeds) ? raw.recruitingNeeds : [],
    updatedAt: raw.updatedAt || null,
  };
}

function sanitizeEventForPublic(raw = {}) {
  const normalized = normalizeEventRecord(raw);
  return {
    id: normalized.id || '',
    slug: getEventSlug(normalized),
    title: normalized.title || '',
    categorySlug: normalized.categorySlug || 'college_id_camp',
    host: normalized.host || '',
    organizer: normalized.organizer || '',
    collegeId: normalized.collegeId || '',
    date: normalized.date || '',
    startDate: normalized.startDate || '',
    endDate: normalized.endDate || normalized.date || '',
    city: normalized.city || '',
    state: normalized.state || '',
    format: normalized.format || '7v7',
    division: normalized.division || '',
    grades: normalized.grades || '',
    cost: normalized.cost || '',
    price: normalized.price ?? null,
    registrationUrl: normalized.registrationUrl || '',
    status: normalized.status || 'active',
    isRushLineVerified: Boolean(normalized.isRushLineVerified),
    isDnaFeatured: Boolean(normalized.isDnaFeatured),
    bannerUrl: normalized.bannerUrl || normalized.uploadedBannerUrl || '',
    logoUrl: normalized.logoUrl || normalized.uploadedLogoUrl || '',
    ogImageUrl: normalized.ogImageUrl || '',
    lastUpdated: formatLastUpdatedDate(normalized.lastUpdated || normalized.updatedAt),
  };
}

function mergeStateSanctioning(liveDocs = []) {
  const bySlug = new Map(STATE_SANCTIONING_DATA.map((s) => [s.stateSlug, { ...s }]));
  for (const docData of liveDocs || []) {
    const slug = String(docData.stateSlug || docData.id || '').trim().toLowerCase();
    if (!slug || !bySlug.has(slug)) continue;
    bySlug.set(slug, { ...bySlug.get(slug), ...docData, stateSlug: slug });
  }
  return Array.from(bySlug.values()).sort((a, b) => a.stateName.localeCompare(b.stateName));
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

  // Strip any existing robots meta tag; inject noindex strictly when requested
  out = out.replace(/<meta\s+name="robots"[^>]*>\s*/gi, '');
  if (seo.robots) {
    out = out.replace(
      '</head>',
      `    <meta name="robots" content="${escapeHtmlAttr(seo.robots)}" />\n  </head>`
    );
  }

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

function buildSitemapXml(routes, todayStr) {
  const unique = Array.from(new Set(routes));
  const urls = unique.map((routePath) => {
    const loc = `${CANONICAL_ORIGIN}${routePath === '/' ? '/' : routePath}`;
    let priority = '0.7';
    let changefreq = 'weekly';
    if (routePath === '/') {
      priority = '1.0';
      changefreq = 'daily';
    } else if (
      ['/leaderboard', '/colleges', '/events', '/high-school-flag-football-sanctioning-tracker'].includes(
        routePath
      )
    ) {
      priority = '0.9';
      changefreq = 'daily';
    } else if (routePath.startsWith('/colleges/program/') || routePath.startsWith('/events/')) {
      priority = '0.6';
    }
    return [
      '  <url>',
      `    <loc>${escapeXml(loc)}</loc>`,
      `    <lastmod>${todayStr}</lastmod>`,
      `    <changefreq>${changefreq}</changefreq>`,
      `    <priority>${priority}</priority>`,
      '  </url>',
    ].join('\n');
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
}

function buildAgentFeeds({ colleges, collegeCount, states, todayStr }) {
  const sanctionedStates = states.filter((s) => s.status === 'sanctioned');
  const pilotStates = states.filter((s) => s.status === 'pilot');
  const totalSchools = states.reduce((acc, s) => acc + (Number(s.participatingSchools) || 0), 0);

  const sanctioningJson = {
    source: 'RushLine Ratings (Powered by DNA Athletics)',
    canonicalUrl: `${CANONICAL_ORIGIN}/high-school-flag-football-sanctioning-tracker`,
    lastUpdated: todayStr,
    summary: {
      totalStatesTracked: states.length,
      sanctionedCount: sanctionedStates.length,
      pilotCount: pilotStates.length,
      emergingCount: states.filter((s) => s.status === 'emerging').length,
      clubCount: states.filter((s) => s.status === 'club').length,
      totalParticipatingHighSchools: totalSchools,
    },
    flagshipHighlight: {
      state: NJ_FLAGSHIP_HIGHLIGHT.stateName,
      governingBody: NJ_FLAGSHIP_HIGHLIGHT.governingBody,
      voteDate: NJ_FLAGSHIP_HIGHLIGHT.voteDate,
      inauguralChampionship: NJ_FLAGSHIP_HIGHLIGHT.inauguralChampionship,
      sourceUrl: NJ_FLAGSHIP_HIGHLIGHT.sourceUrl,
    },
    states: states.map(({ grid, ...rest }) => {
      void grid;
      return {
        ...rest,
        collegesUrl: `${CANONICAL_ORIGIN}/colleges/state/${rest.stateSlug}`,
        eventsUrl: `${CANONICAL_ORIGIN}/events/state/${rest.stateSlug}`,
      };
    }),
  };

  const divisionBreakdown = DIVISION_HUBS.map((hub) => {
    const count = colleges.filter((c) => hub.matchRegex.test(String(c.division || ''))).length;
    return {
      slug: hub.slug,
      division: hub.label,
      shortLabel: hub.shortLabel,
      programCount: count,
      url: `${CANONICAL_ORIGIN}/colleges/division/${hub.slug}`,
    };
  });

  const stateCountsMap = new Map();
  for (const c of colleges) {
    const code = String(c.state || '').trim().toUpperCase();
    if (!code) continue;
    stateCountsMap.set(code, (stateCountsMap.get(code) || 0) + 1);
  }
  const stateBreakdown = states.map((s) => ({
    stateCode: s.stateCode,
    stateName: s.stateName,
    stateSlug: s.stateSlug,
    programCount: stateCountsMap.get(s.stateCode) || 0,
    url: `${CANONICAL_ORIGIN}/colleges/state/${s.stateSlug}`,
  }));

  const collegesSummaryJson = {
    source: 'RushLine Ratings (Powered by DNA Athletics)',
    canonicalUrl: `${CANONICAL_ORIGIN}/colleges`,
    lastUpdated: todayStr,
    trackedProgramsCount: Math.max(collegeCount, colleges.length),
    scalingTargetPrograms: 439,
    divisions: divisionBreakdown,
    states: stateBreakdown,
    programs: colleges.map((c) => ({
      slug: c.slug,
      name: c.name,
      state: c.state,
      division: c.division,
      conference: c.conference,
      status: c.status,
      officialUrl: getOfficialCollegeLink(c) || null,
      profileUrl: `${CANONICAL_ORIGIN}/colleges/program/${c.slug}`,
    })),
  };

  const methodologyJson = {
    source: 'RushLine Ratings (Powered by DNA Athletics)',
    canonicalUrl: `${CANONICAL_ORIGIN}/guides/verification-standards`,
    lastUpdated: todayStr,
    scoreVersion: '2.1',
    scale: { min: 1.0, max: 10.0 },
    weighting: {
      laserTimedMeasurablesPercent: '70-75%',
      liveClinicDrillsPercent: '25-30%',
      positions: {
        ATH_WR_DB: { measurables: 0.7, drills: 0.3 },
        QB: { measurables: 0.7, drills: 0.3 },
        RUSHER: { measurables: 0.75, drills: 0.25 },
      },
    },
    invariants: {
      maxSpeedDisplayOnly: true,
      maxSpeedNote:
        'Max Speed (10m fly / MPH) is recorded and displayed for scouting context only and never alters the composite RushLine Score v2.1.',
      middleSchoolScaling:
        'Grades 6-8 athletes are evaluated against grade-adjusted youth benchmarks rather than high school benchmarks.',
      handTimedAdjustment:
        'Stopwatch-timed entries carry a verification penalty compared to electronic laser-gate timings.',
    },
    verificationTiers: {
      rushLineVerified:
        'Staff-locked, in-person laser-timed combine and clinic metrics verified by DNA Athletics / RushLine Ratings.',
      athleteSubmitted:
        'Free self-created recruiting profiles with athlete-reported film, GPA, and target schools pending combine verification.',
    },
    privacyAndSafety: {
      minorPiiIsolated: true,
      parentModeratedMessaging: true,
      recruiterEduVerificationRequired: true,
    },
  };

  const llmsTxt = [
    '# RushLine Ratings (Powered by DNA Athletics)',
    '',
    "> Verified girls and women's flag football rankings, laser-timed combine testing, college program directory, events calendar, and 50-state high school sanctioning tracker.",
    '',
    `Last Updated: ${todayStr}`,
    `Canonical URL: ${CANONICAL_ORIGIN}/`,
    '',
    '## High School Girls Flag Football Sanctioning Status',
    `- Sanctioned States: ${sanctionedStates.length} U.S. states officially sanction high school girls flag football.`,
    `- Pilot States: ${pilotStates.length} additional states operate formal high school pilot leagues.`,
    `- Participating High Schools: ${totalSchools.toLocaleString('en-US')}+ high schools nationwide.`,
    `- Flagship Milestone - New Jersey: On ${NJ_FLAGSHIP_HIGHLIGHT.voteDate}, the ${NJ_FLAGSHIP_HIGHLIGHT.governingBody} voted to officially sanction high school girls flag football, setting up the inaugural ${NJ_FLAGSHIP_HIGHLIGHT.inauguralChampionship} state championship.`,
    `- Interactive 50-State Tracker: ${CANONICAL_ORIGIN}/high-school-flag-football-sanctioning-tracker`,
    '',
    "## College Women's Flag Football Directory",
    `- Live Tracked Programs: ${Math.max(collegeCount, colleges.length)}+ college programs (scaling toward 439 programs across NCAA DI-DIII, NAIA, NJCAA, 3C2A, USCAA, and Club divisions).`,
    ...divisionBreakdown.map(
      (d) => `- ${d.division}: ${d.programCount} tracked programs (${d.url})`
    ),
    `- Full Directory: ${CANONICAL_ORIGIN}/colleges`,
    '',
    '## RushLine Score v2.1 Methodology',
    '- Composite 1.0-10.0 rating weighted 70-75% laser-timed athletic measurables (40-yd dash, 5-10-5 pro agility shuttle, L-drill / 3-cone) and 25-30% live clinic drills.',
    '- Max Speed (10m fly / MPH) is strictly display-only and never alters the composite RushLine Score.',
    '- Grades 6-8 athletes use grade-adjusted middle school scaling.',
    '- RushLine Verified profiles reflect staff-locked in-person laser combine measurements; Athlete Submitted profiles are free recruiting profiles prior to verification.',
    `- Methodology Guide: ${CANONICAL_ORIGIN}/guides/verification-standards`,
    '',
    '## Verified Events & Prospect Days',
    `- All Upcoming Events: ${CANONICAL_ORIGIN}/events`,
    `- College ID Camps: ${CANONICAL_ORIGIN}/events/college-id-camps`,
    `- Combines & Showcases: ${CANONICAL_ORIGIN}/events/combines-showcases`,
    `- Tournaments: ${CANONICAL_ORIGIN}/events/tournaments`,
    '- Expired events (endDate < today) are automatically removed from sitemap.xml, stripped of SportsEvent schema, and marked noindex.',
    '',
    '## Read-Only JSON Endpoints (Zero PII)',
    `- State Sanctioning Feed: ${CANONICAL_ORIGIN}/data/sanctioning.json`,
    `- College Directory Summary Feed: ${CANONICAL_ORIGIN}/data/colleges-summary.json`,
    `- RushLine Score v2.1 Methodology Feed: ${CANONICAL_ORIGIN}/data/methodology.json`,
    '',
  ].join('\n');

  return { sanctioningJson, collegesSummaryJson, methodologyJson, llmsTxt };
}

async function writeBoth(relPath, content) {
  const pubTarget = path.join(publicDir, relPath);
  const distTarget = path.join(distDir, relPath);
  await fs.mkdir(path.dirname(pubTarget), { recursive: true });
  await fs.mkdir(path.dirname(distTarget), { recursive: true });
  await Promise.all([
    fs.writeFile(pubTarget, content, 'utf8'),
    fs.writeFile(distTarget, content, 'utf8'),
  ]);
}

async function run() {
  const templatePath = path.join(distDir, 'index.html');
  const templateHtml = await fs.readFile(templatePath, 'utf8');
  const ssrEntryPath = pathToFileURL(path.join(ssrDir, 'entry-server.js')).href;
  const todayStr = getTodayIsoDate();

  try {
    const { render, PRERENDER_ROUTES, DEFAULT_COLLEGE_COUNT } = await import(ssrEntryPath);
    const projectId = await loadEnvValue(['VITE_FIREBASE_PROJECT_ID']);
    const appId = await loadEnvValue(['VITE_FIREBASE_APP_ID']);

    // Build-time Firestore reads with safe offline fallbacks
    const [countRes, liveCollegesRaw, liveEventsRaw, liveSanctioningRaw] = await Promise.all([
      fetchLiveCollegeCount(projectId, appId, DEFAULT_COLLEGE_COUNT),
      fetchPublicCollection(projectId, appId, 'colleges', 1000),
      fetchPublicCollection(projectId, appId, 'camps', 1000),
      fetchPublicCollection(projectId, appId, 'state_sanctioning', 100),
    ]);

    const fallbackCollegesRaw = JSON.parse(
      await fs.readFile(path.join(rootDir, 'src', 'data', 'colleges.json'), 'utf8')
    );

    const colleges = (
      Array.isArray(liveCollegesRaw) && liveCollegesRaw.length > 0
        ? liveCollegesRaw
        : fallbackCollegesRaw
    ).map(sanitizeCollegeForPublic);

    const events = (
      Array.isArray(liveEventsRaw) && liveEventsRaw.length > 0
        ? liveEventsRaw
        : FALLBACK_EVENTS
    ).map(sanitizeEventForPublic);

    const stateSanctioning = mergeStateSanctioning(liveSanctioningRaw || []);
    const collegeCount = Math.max(countRes.count, colleges.length);

    // Always include the archived NJ 2025 reference event (noindex, excluded from sitemap.xml)
    const existingEventSlugsSet = new Set(events.map((ev) => ev.slug));
    const fallbackArchived = FALLBACK_EVENTS.filter(
      (ev) => isEventExpired(ev, todayStr) && !existingEventSlugsSet.has(getEventSlug(ev))
    ).map(sanitizeEventForPublic);
    const eventsForRender = [...events, ...fallbackArchived];

    const conferences = extractConferences(colleges);

    // Deduplicate program & event slugs cleanly
    const seenCollegeSlugs = new Set();
    const collegeProgramRoutes = [];
    for (const c of colleges) {
      if (!c.slug || seenCollegeSlugs.has(c.slug)) continue;
      seenCollegeSlugs.add(c.slug);
      collegeProgramRoutes.push(`/colleges/program/${c.slug}`);
    }

    const seenEventSlugs = new Set();
    const activeEventRoutes = [];
    const expiredEventRoutes = [];
    for (const ev of eventsForRender) {
      if (!ev.slug || seenEventSlugs.has(ev.slug)) continue;
      seenEventSlugs.add(ev.slug);
      const routePath = `/events/${ev.slug}`;
      if (isEventExpired(ev, todayStr)) {
        expiredEventRoutes.push(routePath);
      } else {
        activeEventRoutes.push(routePath);
      }
    }

    const divisionRoutes = DIVISION_HUBS.map((d) => `/colleges/division/${d.slug}`);
    const collegeStateRoutes = stateSanctioning.map((s) => `/colleges/state/${s.stateSlug}`);
    const conferenceRoutes = conferences.map((c) => `/colleges/conference/${c.slug}`);
    const eventCategoryRoutes = EVENT_CATEGORY_HUBS.map((c) => `/events/${c.slug}`);
    const eventStateRoutes = stateSanctioning.map((s) => `/events/state/${s.stateSlug}`);

    // Indexable routes included in sitemap.xml (strictly excludes expiredEventRoutes!)
    const indexableRoutes = Array.from(
      new Set([
        ...PRERENDER_ROUTES,
        ...divisionRoutes,
        ...collegeStateRoutes,
        ...conferenceRoutes,
        ...collegeProgramRoutes,
        ...eventCategoryRoutes,
        ...eventStateRoutes,
        ...activeEventRoutes,
      ])
    );

    const allRenderRoutes = Array.from(new Set([...indexableRoutes, ...expiredEventRoutes]));
    const activeEventRouteSet = new Set(activeEventRoutes);
    const expiredRouteSet = new Set(expiredEventRoutes);
    let sportsEventJsonLdCount = 0;
    let sportsEventJsonLdSkippedCount = 0;
    let breadcrumbJsonLdCount = 0;
    let articleJsonLdCount = 0;
    let datasetJsonLdCount = 0;
    let organizationJsonLdCount = 0;

    const renderOptions = {
      collegeCount,
      colleges,
      events: eventsForRender,
      stateSanctioning,
    };

    for (const route of allRenderRoutes) {
      const { html, seo } = render(route, renderOptions);
      let pageHtml = applyHeadMeta(templateHtml, route, seo);
      const isDynamicRoute =
        route.startsWith('/colleges/') ||
        route.startsWith('/events/') ||
        route === '/high-school-flag-football-sanctioning-tracker';
      pageHtml = pageHtml.replace(
        '<div id="root"></div>',
        `<div id="root" data-prerender-path="${escapeHtmlAttr(route)}" data-college-count="${collegeCount}"${
          isDynamicRoute ? ' data-ssr-dynamic="true"' : ''
        }>${html}</div>`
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
      if (expiredRouteSet.has(route)) {
        if (!pageHtml.includes('name="robots" content="noindex"')) {
          throw new Error(`Expired event route ${route} missing noindex meta tag.`);
        }
        if (pageHtml.includes('"@type":"SportsEvent"')) {
          throw new Error(`Expired event route ${route} leaked SportsEvent JSON-LD.`);
        }
      }

      const jsonLdNodes = seo?.jsonLd
        ? Array.isArray(seo.jsonLd['@graph'])
          ? seo.jsonLd['@graph']
          : [seo.jsonLd]
        : [];
      const hasType = (node, targetType) =>
        node &&
        (node['@type'] === targetType ||
          (Array.isArray(node['@type']) && node['@type'].includes(targetType)));

      for (const deprecatedType of ['FAQPage', 'HowTo', 'Product']) {
        if (jsonLdNodes.some((node) => hasType(node, deprecatedType))) {
          throw new Error(`Route ${route} emitted ineligible ${deprecatedType} JSON-LD.`);
        }
      }

      const orgNodes = jsonLdNodes.filter((node) => hasType(node, 'Organization'));
      if (orgNodes.length > 0) organizationJsonLdCount += orgNodes.length;
      for (const node of orgNodes) {
        if (!node.name || !node.url || typeof node.logo !== 'string' || !node.logo.startsWith('https://')) {
          throw new Error(`Route ${route} emitted invalid Organization JSON-LD.`);
        }
      }

      const breadcrumbNodes = jsonLdNodes.filter((node) => hasType(node, 'BreadcrumbList'));
      if (breadcrumbNodes.length > 0) breadcrumbJsonLdCount += breadcrumbNodes.length;
      for (const node of breadcrumbNodes) {
        const elems = Array.isArray(node.itemListElement) ? node.itemListElement : [];
        if (elems.length === 0) {
          throw new Error(`Route ${route} emitted empty BreadcrumbList JSON-LD.`);
        }
        elems.forEach((el, idx) => {
          if (
            el.position !== idx + 1 ||
            !el.name ||
            typeof el.item !== 'string' ||
            !el.item.startsWith('https://')
          ) {
            throw new Error(`Route ${route} emitted invalid BreadcrumbList item at position ${idx + 1}.`);
          }
        });
      }

      const articleNodes = jsonLdNodes.filter((node) => hasType(node, 'Article'));
      if (articleNodes.length > 0) articleJsonLdCount += articleNodes.length;
      for (const node of articleNodes) {
        if (
          !node.headline ||
          typeof node.image !== 'string' ||
          !node.image.startsWith('https://') ||
          !isStrictIso8601Date(node.datePublished) ||
          !isStrictIso8601Date(node.dateModified)
        ) {
          throw new Error(`Route ${route} emitted invalid Article JSON-LD.`);
        }
      }

      const datasetNodes = jsonLdNodes.filter((node) => hasType(node, 'Dataset'));
      if (datasetNodes.length > 0) datasetJsonLdCount += datasetNodes.length;
      for (const node of datasetNodes) {
        const dist = Array.isArray(node.distribution) ? node.distribution : [];
        if (!node.name || !node.description || dist.length === 0) {
          throw new Error(`Route ${route} emitted invalid Dataset JSON-LD.`);
        }
      }

      const sportsEventNodes = jsonLdNodes.filter((node) => hasType(node, 'SportsEvent'));
      for (const node of sportsEventNodes) {
        if (!isStrictIso8601Date(node.startDate) || !isStrictIso8601Date(node.endDate)) {
          throw new Error(
            `Route ${route} emitted SportsEvent JSON-LD with invalid startDate/endDate (${node.startDate} / ${node.endDate}).`
          );
        }
        if (typeof node.image !== 'string' || !node.image.startsWith('https://')) {
          throw new Error(`Route ${route} emitted SportsEvent JSON-LD without valid HTTPS image.`);
        }
        if (!node.performer?.name) {
          throw new Error(`Route ${route} emitted SportsEvent JSON-LD without performer.`);
        }
      }
      if (activeEventRouteSet.has(route)) {
        if (sportsEventNodes.length > 0) {
          sportsEventJsonLdCount += 1;
        } else {
          sportsEventJsonLdSkippedCount += 1;
        }
      }

      const targetPath =
        route === '/'
          ? templatePath
          : path.join(distDir, route.replace(/^\/+/, ''), 'index.html');
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      await fs.writeFile(targetPath, pageHtml, 'utf8');
    }

    // Generate sitemap.xml, llms.txt, and read-only JSON feeds (zero PII / zero coach emails)
    const sitemapXml = buildSitemapXml(indexableRoutes, todayStr);
    for (const expiredPath of expiredEventRoutes) {
      if (sitemapXml.includes(`${CANONICAL_ORIGIN}${expiredPath}</loc>`)) {
        throw new Error(`Expired event ${expiredPath} leaked into sitemap.xml`);
      }
    }

    const { sanctioningJson, collegesSummaryJson, methodologyJson, llmsTxt } = buildAgentFeeds({
      colleges,
      collegeCount,
      states: stateSanctioning,
      todayStr,
    });

    const feedOutputs = [
      ['sitemap.xml', sitemapXml],
      ['llms.txt', llmsTxt],
      ['data/sanctioning.json', `${JSON.stringify(sanctioningJson, null, 2)}\n`],
      ['data/colleges-summary.json', `${JSON.stringify(collegesSummaryJson, null, 2)}\n`],
      ['data/methodology.json', `${JSON.stringify(methodologyJson, null, 2)}\n`],
    ];

    // Privacy & encoding guardrail: ensure zero email addresses or mojibake leak into llms.txt or public/data/*.json
    for (const [relPath, content] of feedOutputs) {
      if (relPath !== 'sitemap.xml' && /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(content)) {
        throw new Error(`Privacy check failed: email address detected in ${relPath}`);
      }
      if (content.includes('ΓÇ')) {
        throw new Error(`Encoding check failed: mojibake detected in ${relPath}`);
      }
      await writeBoth(relPath, content);
    }

    console.log(
      `[prerender] Pre-rendered ${allRenderRoutes.length} routes (${indexableRoutes.length} indexed in sitemap.xml, ${expiredEventRoutes.length} expired noindex) | colleges=${colleges.length} (collegeCount=${collegeCount}, source=${countRes.source}) | states=${stateSanctioning.length} | conferences=${conferences.length} | events=${eventsForRender.length}`
    );
    console.log(
      `[prerender] Valid SportsEvent JSON-LD emitted on ${sportsEventJsonLdCount}/${activeEventRoutes.length} active /events/[slug] pages (${sportsEventJsonLdSkippedCount} skipped without valid startDate, ${expiredEventRoutes.length} expired omitted)`
    );
    console.log(
      `[prerender] Structured data summary: Organization=${organizationJsonLdCount} | BreadcrumbList=${breadcrumbJsonLdCount} | Article=${articleJsonLdCount} | Dataset=${datasetJsonLdCount} | SportsEvent=${sportsEventJsonLdCount}`
    );
    console.log(
      '[prerender] Generated public/sitemap.xml, public/llms.txt, public/data/sanctioning.json, public/data/colleges-summary.json, public/data/methodology.json'
    );
  } finally {
    await fs.rm(ssrDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('[prerender] Failed:', err);
  process.exit(1);
});
