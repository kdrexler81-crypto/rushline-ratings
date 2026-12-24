// src/utils/pseo.js
// Pure helpers for RushLine Ratings programmatic SEO pages:
// slugs, division/state/conference/event hubs, expiry guardrails, 2-sentence data summaries,
// and Schema.org SportsEvent / ItemList JSON-LD builders (zero PII, zero coach emails).

import { SITE_URL, BRAND_NAME, SUPPORT_EMAIL } from '../config/site.js';
import { STATE_SANCTIONING_DATA, SANCTIONING_LAST_UPDATED } from '../data/stateSanctioning.js';
import { getRegionForState, EVENT_REGIONS, inferCategorySlug } from './eventsHub.js';
import { safeHttpUrl } from './safeUrl.js';

export const slugify = (value = '') =>
  String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const DIVISION_HUBS = [
  {
    slug: 'ncaa-d1',
    filterValue: 'NCAA DI',
    label: 'NCAA Division I',
    shortLabel: 'NCAA DI',
    matchRegex: /\bNCAA\s*D(?:I|1)\b/i,
    description: 'NCAA Division I women’s flag football varsity and emerging programs nationwide.',
  },
  {
    slug: 'ncaa-d2',
    filterValue: 'NCAA DII',
    label: 'NCAA Division II',
    shortLabel: 'NCAA DII',
    matchRegex: /\bNCAA\s*D(?:II|2)\b/i,
    description: 'NCAA Division II women’s flag football programs combining athletic and academic aid.',
  },
  {
    slug: 'ncaa-d3',
    filterValue: 'NCAA DIII',
    label: 'NCAA Division III',
    shortLabel: 'NCAA DIII',
    matchRegex: /\bNCAA\s*D(?:III|3)\b/i,
    description: 'NCAA Division III women’s flag football varsity programs focused on academics and campus fit.',
  },
  {
    slug: 'naia',
    filterValue: 'NAIA',
    label: 'NAIA',
    shortLabel: 'NAIA',
    matchRegex: /\bNAIA\b/i,
    description: 'NAIA championship women’s flag football programs offering athletic scholarships nationwide.',
  },
  {
    slug: 'njcaa',
    filterValue: 'NJCAA',
    label: 'NJCAA (Junior College)',
    shortLabel: 'NJCAA',
    matchRegex: /\bNJCAA\b/i,
    description: 'NJCAA two-year women’s flag football programs advancing toward full championship status.',
  },
  {
    slug: '3c2a',
    filterValue: '3C2A',
    label: '3C2A (California Community Colleges)',
    shortLabel: '3C2A',
    matchRegex: /\b3C2A\b/i,
    description: 'California Community College Athletic Association (3C2A) women’s flag football programs.',
  },
  {
    slug: 'uscaa',
    filterValue: 'USCAA',
    label: 'USCAA',
    shortLabel: 'USCAA',
    matchRegex: /\bUSCAA\b/i,
    description: 'USCAA small-college women’s flag football programs offering immediate varsity playing time.',
  },
  {
    slug: 'club',
    filterValue: 'Club',
    label: 'Collegiate Club',
    shortLabel: 'Club',
    matchRegex: /\bClub\b/i,
    description: 'Competitive collegiate club women’s flag football programs across major universities.',
  },
];

export const EVENT_CATEGORY_HUBS = [
  {
    slug: 'college-id-camps',
    categorySlug: 'college_id_camp',
    label: 'College ID Camps & Prospect Days',
    shortLabel: 'College ID Camps',
    description:
      'Campus prospect days and college-run ID camps where athletes evaluate directly in front of NCAA, NAIA, and NJCAA women’s flag football staffs.',
  },
  {
    slug: 'combines-showcases',
    categorySlug: 'combine_showcase',
    label: 'Combines & Showcases',
    shortLabel: 'Combines & Showcases',
    description:
      'Laser-timed verification combines, RushLine Verified clinics, and multi-school showcases built to record objective speed and drill marks.',
  },
  {
    slug: 'tournaments',
    categorySlug: 'tournament',
    label: 'Girls Flag Football Tournaments',
    shortLabel: 'Tournaments',
    description:
      'Regional and national 5v5 and 7v7 girls flag football tournaments for high school, club, and youth teams.',
  },
];

const STATE_BY_SLUG = new Map(STATE_SANCTIONING_DATA.map((s) => [s.stateSlug, s]));
const STATE_BY_CODE = new Map(STATE_SANCTIONING_DATA.map((s) => [s.stateCode, s]));

export function findStateBySlug(stateSlug = '') {
  return STATE_BY_SLUG.get(String(stateSlug || '').trim().toLowerCase()) || null;
}

export function findStateByCode(stateCode = '') {
  return STATE_BY_CODE.get(String(stateCode || '').trim().toUpperCase()) || null;
}

export function findDivisionHub(divisionSlug = '') {
  return DIVISION_HUBS.find((d) => d.slug === String(divisionSlug || '').trim().toLowerCase()) || null;
}

export function findDivisionHubForCollege(college = {}) {
  const raw = String(college.division || '').trim();
  if (!raw) return null;
  return DIVISION_HUBS.find((d) => d.matchRegex.test(raw)) || null;
}

export function findEventCategoryHub(slug = '') {
  return EVENT_CATEGORY_HUBS.find((c) => c.slug === String(slug || '').trim().toLowerCase()) || null;
}

export function getCollegeSlug(college = {}) {
  const existing = slugify(college.slug || '');
  if (existing) return existing;
  return slugify(college.name || college.id || 'college-program');
}

export function getConferenceSlug(conference = '') {
  return slugify(conference);
}

export function getEventSlug(event = {}) {
  const existing = slugify(event.slug || '');
  if (existing) return existing;
  const base = slugify(event.title || event.id || 'flag-football-event');
  const datePart = String(event.date || '').trim().replace(/[^0-9-]/g, '');
  return datePart ? `${base}-${datePart}` : base;
}

export const DEFAULT_EVENT_IMAGE_URL = `${SITE_URL}/images/brand/og-image.webp`;
export const DEFAULT_ORG_LOGO_URL = `${SITE_URL}/images/brand/logo-light.webp`;
export const BRAND_CONTACT_EMAIL = 'info@dnaflagfootball.com';

export const VERIFIED_ORGANIZATION_SAME_AS = [
  'https://www.dnaflagfootball.com',
  'https://www.instagram.com/rushline_ratings/',
];

export const PUBLIC_DATA_FEEDS = [
  {
    name: '50-State High School Girls Flag Football Sanctioning Data (JSON)',
    contentUrl: `${SITE_URL}/data/sanctioning.json`,
    encodingFormat: 'application/json',
  },
  {
    name: 'College Women’s Flag Football Program Directory Summary (JSON)',
    contentUrl: `${SITE_URL}/data/colleges-summary.json`,
    encodingFormat: 'application/json',
  },
  {
    name: 'RushLine Score v2.1 Verification & Scoring Methodology (JSON)',
    contentUrl: `${SITE_URL}/data/methodology.json`,
    encodingFormat: 'application/json',
  },
];

export const AGGREGATOR_BLOCKLIST_DOMAINS = [
  'fieldlevel.com',
  'ncsasports.org',
  'sportsrecruits.com',
  'berecruited.com',
  'captainu.com',
  'news.google.com',
];

const MONTH_NAME_TO_NUM = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function isValidCalendarDate(year, month, day) {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < 1900 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() + 1 === month &&
    dt.getUTCDate() === day
  );
}

function pad2(num) {
  return String(num).padStart(2, '0');
}

/**
 * Validates that a string is strictly an ISO-8601 calendar date (YYYY-MM-DD)
 * or full ISO-8601 timestamp with timezone (YYYY-MM-DDTHH:MM(:SS(.sss)?)?(Z|[+-]HH:MM)).
 */
export function isStrictIso8601Date(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;

  const dateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    return isValidCalendarDate(Number(dateOnly[1]), Number(dateOnly[2]), Number(dateOnly[3]));
  }

  const dateTime = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|([+-])(\d{2}):(\d{2}))$/
  );
  if (!dateTime) return false;

  const year = Number(dateTime[1]);
  const month = Number(dateTime[2]);
  const day = Number(dateTime[3]);
  const hour = Number(dateTime[4]);
  const minute = Number(dateTime[5]);
  const second = dateTime[6] !== undefined ? Number(dateTime[6]) : 0;
  if (!isValidCalendarDate(year, month, day)) return false;
  if (hour > 23 || minute > 59 || second > 59) return false;

  if (dateTime[7] !== 'Z') {
    const offH = Number(dateTime[9]);
    const offM = Number(dateTime[10]);
    if (offH > 23 || offM > 59) return false;
  }

  return !Number.isNaN(Date.parse(trimmed));
}

/**
 * Normalizes an event date (ISO string, YYYY/MM/DD, MM/DD/YYYY, "Month D, YYYY", Date,
 * epoch ms, or Firestore Timestamp) into a strict ISO-8601 date or timestamp.
 * Returns null if missing, ambiguous, or unparseable (fail-closed).
 */
export function normalizeIsoEventDate(rawValue) {
  if (rawValue === null || rawValue === undefined) return null;

  if (rawValue instanceof Date) {
    return Number.isNaN(rawValue.getTime()) ? null : rawValue.toISOString().slice(0, 10);
  }

  if (typeof rawValue === 'number') {
    if (!Number.isFinite(rawValue) || rawValue < 946684800000) return null; // >= 2000-01-01 epoch ms
    const dt = new Date(rawValue);
    return Number.isNaN(dt.getTime()) ? null : dt.toISOString().slice(0, 10);
  }

  if (typeof rawValue === 'object') {
    if (typeof rawValue.toDate === 'function') {
      return normalizeIsoEventDate(rawValue.toDate());
    }
    const sec =
      typeof rawValue.seconds === 'number'
        ? rawValue.seconds
        : typeof rawValue._seconds === 'number'
        ? rawValue._seconds
        : null;
    if (sec !== null && Number.isFinite(sec)) {
      const dt = new Date(sec * 1000);
      return Number.isNaN(dt.getTime()) ? null : dt.toISOString().slice(0, 10);
    }
    return null;
  }

  if (typeof rawValue !== 'string') return null;
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  if (isStrictIso8601Date(trimmed)) {
    return trimmed;
  }

  // YYYY-M-D or YYYY/M/D
  const ymd = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (ymd) {
    const y = Number(ymd[1]);
    const m = Number(ymd[2]);
    const d = Number(ymd[3]);
    return isValidCalendarDate(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : null;
  }

  // M/D/YYYY
  const mdy = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (mdy) {
    const m = Number(mdy[1]);
    const d = Number(mdy[2]);
    const y = Number(mdy[3]);
    return isValidCalendarDate(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : null;
  }

  // "Month D, YYYY" (e.g. "March 20, 2027" or "Apr 18 2027")
  const named = trimmed.match(
    /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})$/
  );
  if (named) {
    const m = MONTH_NAME_TO_NUM[named[1].toLowerCase()];
    const d = Number(named[2]);
    const y = Number(named[3]);
    return m && isValidCalendarDate(y, m, d) ? `${y}-${pad2(m)}-${pad2(d)}` : null;
  }

  return null;
}

export function isAggregatorRegistrationUrl(rawUrl) {
  const safe = safeHttpUrl(rawUrl);
  if (!safe) return false;
  try {
    const host = new URL(safe).hostname.toLowerCase().replace(/^www\./, '');
    return AGGREGATOR_BLOCKLIST_DOMAINS.some(
      (blocked) => host === blocked || host.endsWith(`.${blocked}`)
    );
  } catch {
    return false;
  }
}

export function getPrimaryEventRegistrationUrl(event = {}) {
  const safe = safeHttpUrl(event?.registrationUrl);
  if (!safe) return null;
  if (isAggregatorRegistrationUrl(safe)) return null;
  return safe;
}

/**
 * Resolves an absolute HTTPS image URL for SportsEvent JSON-LD from Tier-1/Tier-2
 * event media, falling back to the default RushLine .webp brand image.
 */
export function resolveEventSchemaImage(event = {}) {
  const candidates = [
    event?.bannerUrl,
    event?.uploadedBannerUrl,
    event?.logoUrl,
    event?.uploadedLogoUrl,
    event?.ogImageUrl,
  ];

  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
      const resolved = safeHttpUrl(`${SITE_URL}${trimmed}`);
      if (resolved && resolved.startsWith('https://')) return resolved;
      continue;
    }

    const safe = safeHttpUrl(trimmed);
    if (safe && safe.startsWith('https://')) {
      return safe;
    }
  }

  return DEFAULT_EVENT_IMAGE_URL;
}

/**
 * Extracts a numeric USD price from an event fee/cost value without fabricating unknown prices.
 * Returns 0 for explicit "Free" events, a finite number for unambiguous prices (e.g. "$95",
 * "$61.21", "$495/team"), or null when unknown, ambiguous, or a range (e.g. "See Link", "$75-$125").
 */
export function parseEventPrice(rawCost) {
  if (typeof rawCost === 'number') {
    return Number.isFinite(rawCost) && rawCost >= 0 ? rawCost : null;
  }
  if (typeof rawCost !== 'string') return null;

  const trimmed = rawCost.trim();
  if (!trimmed) return null;

  if (/^free\b/i.test(trimmed)) return 0;

  // Reject price ranges like "$75-$125" or "$75 to $125" rather than guessing
  if (/\$?\d+(?:,\d{3})*(?:\.\d{1,2})?\s*(?:-|–|—|\bto\b)\s*\$?\d+/i.test(trimmed)) {
    return null;
  }

  const match = trimmed.match(
    /^\$?\s*(\d{1,3}(?:,\d{3})*|\d+)(?:\.(\d{1,2}))?(?:\s*(?:\/|\bper\b)\s*[a-z0-9\s.-]+)?$/i
  );
  if (!match) return null;

  const num = Number(`${match[1].replace(/,/g, '')}${match[2] ? `.${match[2]}` : ''}`);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

export function getTodayIsoDate() {
  return new Date().toISOString().split('T')[0];
}

export function isEventExpired(event = {}, todayStr = getTodayIsoDate()) {
  if (!event) return false;
  if (String(event.status || '').trim().toLowerCase() === 'archived') return true;
  const end =
    normalizeIsoEventDate(event.endDate) ||
    normalizeIsoEventDate(event.startDate || event.date);
  if (!end) return false;
  return end.slice(0, 10) < todayStr;
}

export function getOfficialCollegeLink(college = {}) {
  const candidates = [
    college.questionnaireUrl,
    college.questionnaire,
    college.recruitUrl,
    college.website,
    college.officialUrl,
    college.sourceUrl,
  ];
  for (const raw of candidates) {
    const clean = safeHttpUrl(raw);
    if (clean) return clean;
  }
  return '';
}

export function formatLastUpdatedDate(rawDate) {
  if (!rawDate) return SANCTIONING_LAST_UPDATED;
  if (typeof rawDate === 'number' && Number.isFinite(rawDate)) {
    return new Date(rawDate).toISOString().split('T')[0];
  }
  if (typeof rawDate === 'object' && typeof rawDate.seconds === 'number') {
    return new Date(rawDate.seconds * 1000).toISOString().split('T')[0];
  }
  const str = String(rawDate).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = Date.parse(str);
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString().split('T')[0];
  return SANCTIONING_LAST_UPDATED;
}

export function extractConferences(colleges = []) {
  const map = new Map();
  for (const c of colleges) {
    const rawConf = String(c.conference || '').trim();
    if (!rawConf || /^independent$/i.test(rawConf) || /^tba$/i.test(rawConf) || /^n\/a$/i.test(rawConf)) {
      continue;
    }
    const slug = getConferenceSlug(rawConf);
    if (!slug) continue;
    const entry = map.get(slug) || { slug, name: rawConf, colleges: [] };
    entry.colleges.push(c);
    map.set(slug, entry);
  }
  return Array.from(map.values()).sort((a, b) => b.colleges.length - a.colleges.length || a.name.localeCompare(b.name));
}

export function getNearbyRegionalEvents(events = [], stateCode = '', todayStr = getTodayIsoDate(), limit = 6) {
  const upper = String(stateCode || '').trim().toUpperCase();
  const region = getRegionForState(upper);
  const regionStates = new Set(EVENT_REGIONS[region] || []);

  const active = (Array.isArray(events) ? events : []).filter(
    (ev) => !isEventExpired(ev, todayStr) && String(ev.state || '').trim().toUpperCase() !== upper
  );

  const regional = active
    .filter((ev) => regionStates.has(String(ev.state || '').trim().toUpperCase()))
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

  if (regional.length > 0) {
    return { region, events: regional.slice(0, limit), isNationalFallback: false };
  }

  const national = [...active]
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
    .slice(0, limit);

  return { region, events: national, isNationalFallback: true };
}

/**
 * Plainspoken 2-sentence data summary blocks ("media bait") for directory, event & sanctioning hubs.
 */
export function buildCollegeSummaryText({ scopeLabel, colleges = [], totalTrackedCount = 378, stateRecord = null }) {
  const count = colleges.length;
  const questionnaireCount = colleges.filter((c) => Boolean(getOfficialCollegeLink(c))).length;
  const divCounts = new Map();
  for (const c of colleges) {
    const d = String(c.division || 'Varsity').trim();
    divCounts.set(d, (divCounts.get(d) || 0) + 1);
  }
  const topDivisions = Array.from(divCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([div, n]) => `${n} ${div}`)
    .join(', ');

  if (stateRecord) {
    const statusSentence =
      stateRecord.status === 'sanctioned' && stateRecord.sanctionedYear
        ? `${stateRecord.stateName} high school girls flag football is officially sanctioned by ${stateRecord.governingBody} (${stateRecord.sanctionedYear}) with ${stateRecord.participatingSchools}+ participating high schools.`
        : `${stateRecord.stateName} high school girls flag football currently competes at the ${stateRecord.status} level under ${stateRecord.governingBody} oversight with ${stateRecord.participatingSchools}+ participating schools.`;

    if (count > 0) {
      return `RushLine Ratings tracks ${count} college women’s flag football ${count === 1 ? 'program' : 'programs'} in ${stateRecord.stateName} (${topDivisions}), including ${questionnaireCount} with direct official athletics or recruiting links. ${statusSentence}`;
    }
    return `RushLine Ratings tracks ${totalTrackedCount}+ college women’s flag football programs nationwide while monitoring emerging varsity launches in ${stateRecord.stateName}. ${statusSentence}`;
  }

  if (count > 0) {
    return `RushLine Ratings tracks ${count} ${scopeLabel} women’s flag football ${count === 1 ? 'program' : 'programs'} (${topDivisions || 'NCAA, NAIA, NJCAA & Club'}), part of our ${totalTrackedCount}+ school national directory. Families can compare divisions, verify ${questionnaireCount} direct official athletics links, and save target programs inside a free athlete profile.`;
  }

  return `RushLine Ratings tracks ${totalTrackedCount}+ college women’s flag football programs across NCAA, NAIA, NJCAA, 3C2A, and Club divisions. Families can filter by state, division, and official recruiting questionnaires to build a realistic college target list.`;
}

export function buildEventSummaryText({ scopeLabel, upcomingEvents = [], stateRecord = null }) {
  const count = upcomingEvents.length;
  const verifiedCount = upcomingEvents.filter(
    (e) => Boolean(e.isRushLineVerified || e.isDnaFeatured)
  ).length;
  const campCount = upcomingEvents.filter((e) => inferCategorySlug(e) === 'college_id_camp').length;

  if (count > 0) {
    return `RushLine Ratings currently lists ${count} upcoming ${scopeLabel} girls flag football ${count === 1 ? 'event' : 'events'}, including ${campCount} college ID ${campCount === 1 ? 'camp' : 'camps'} and ${verifiedCount} RushLine Verified ${verifiedCount === 1 ? 'combine' : 'combines'}. Every listing includes verified registration links, age/grade eligibility, and automatic expiry checks so families never waste time on outdated flyers.`;
  }

  if (stateRecord) {
    return `There are currently 0 upcoming girls flag football events scheduled directly inside ${stateRecord.stateName}, so RushLine Ratings surfaces nearby ${stateRecord.region} events below to keep your calendar moving. Coaches and event hosts in ${stateRecord.stateName} can submit an upcoming combine, camp, or tournament for free review at any time.`;
  }

  return `RushLine Ratings maintains a verified national calendar of upcoming ${scopeLabel} girls flag football events with automatic date expiry and broken-link checks. Coaches, college staffs, and tournament directors can submit upcoming dates for free review.`;
}

export function buildSanctioningSummaryText(states = STATE_SANCTIONING_DATA) {
  const sanctioned = states.filter((s) => s.status === 'sanctioned');
  const pilot = states.filter((s) => s.status === 'pilot');
  const totalSchools = states.reduce((acc, s) => acc + (Number(s.participatingSchools) || 0), 0);
  return `As of ${SANCTIONING_LAST_UPDATED}, ${sanctioned.length} U.S. states have officially sanctioned high school girls flag football—including New Jersey’s May 4, 2026 NJSIAA vote ahead of its inaugural Spring 2027 state championship—while ${pilot.length} additional states run formal high school pilot leagues. Across all 50 states, more than ${totalSchools.toLocaleString('en-US')} high schools now field varsity, pilot, or emerging girls flag football teams.`;
}

/**
 * Normalizes a route path or absolute HTTPS URL to an absolute canonical URL.
 */
export function toAbsoluteSiteUrl(rawUrl = '/') {
  const str = String(rawUrl || '').trim();
  if (!str || str === '/') return `${SITE_URL}/`;
  if (/^https?:\/\//i.test(str)) {
    const safe = safeHttpUrl(str);
    return safe || `${SITE_URL}/`;
  }
  return `${SITE_URL}${str.startsWith('/') ? str : `/${str}`}`;
}

/**
 * Shared RushLine Ratings Organization JSON-LD node (sitewide brand identity).
 */
export function buildOrganizationJsonLd({ includeContext = false } = {}) {
  return {
    ...(includeContext ? { '@context': 'https://schema.org' } : {}),
    '@type': 'Organization',
    '@id': `${SITE_URL}/#organization`,
    name: BRAND_NAME,
    alternateName: 'RushLine Ratings, powered by DNA Athletics',
    url: `${SITE_URL}/`,
    logo: DEFAULT_ORG_LOGO_URL,
    email: BRAND_CONTACT_EMAIL,
    sameAs: [...VERIFIED_ORGANIZATION_SAME_AS],
    parentOrganization: {
      '@type': 'Organization',
      name: 'DNA Athletics LLC',
      url: 'https://www.dnaflagfootball.com',
    },
    contactPoint: [
      {
        '@type': 'ContactPoint',
        contactType: 'customer support',
        email: SUPPORT_EMAIL,
      },
    ],
  };
}

/**
 * Compact Organization reference for Article author/publisher and Dataset creator fields.
 */
export function buildOrganizationRef() {
  return {
    '@type': 'Organization',
    '@id': `${SITE_URL}/#organization`,
    name: BRAND_NAME,
    url: `${SITE_URL}/`,
    logo: DEFAULT_ORG_LOGO_URL,
  };
}

/**
 * Schema.org BreadcrumbList JSON-LD for nested college, event, guide, and tracker routes.
 */
export function buildBreadcrumbJsonLd(items = [], { includeContext = false } = {}) {
  const validItems = (Array.isArray(items) ? items : [])
    .map((entry) => ({
      name: String(entry?.name || '').trim(),
      url: String(entry?.url || '').trim(),
    }))
    .filter((entry) => entry.name && entry.url);

  if (validItems.length === 0) return null;

  return {
    ...(includeContext ? { '@context': 'https://schema.org' } : {}),
    '@type': 'BreadcrumbList',
    itemListElement: validItems.map((entry, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: entry.name,
      item: toAbsoluteSiteUrl(entry.url),
    })),
  };
}

/**
 * Schema.org Dataset JSON-LD for /high-school-flag-football-sanctioning-tracker,
 * pointing to the real zero-PII public JSON feeds generated in public/data/*.json.
 */
export function buildSanctioningDatasetJsonLd({
  states = STATE_SANCTIONING_DATA,
  description = '',
  includeContext = false,
} = {}) {
  const url = `${SITE_URL}/high-school-flag-football-sanctioning-tracker`;
  const summary =
    (typeof description === 'string' && description.trim()) ||
    buildSanctioningSummaryText(states);

  return {
    ...(includeContext ? { '@context': 'https://schema.org' } : {}),
    '@type': 'Dataset',
    '@id': `${url}#dataset`,
    name: "High School Girls' Flag Football 50-State Sanctioning Tracker",
    description: summary,
    url,
    creator: {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#organization`,
      name: BRAND_NAME,
      url: `${SITE_URL}/`,
    },
    license: `${SITE_URL}/`,
    distribution: PUBLIC_DATA_FEEDS.map((feed) => ({
      '@type': 'DataDownload',
      name: feed.name,
      contentUrl: feed.contentUrl,
      encodingFormat: feed.encodingFormat,
    })),
  };
}

/**
 * Combines 1 or more Schema.org JSON-LD nodes into a single clean JSON-LD object
 * (automatically stripping duplicate @context keys and using @graph when 2+ nodes exist).
 */
export function combineJsonLdGraph(nodes = []) {
  const flat = [];
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!node || typeof node !== 'object') continue;
    if (Array.isArray(node['@graph'])) {
      for (const child of node['@graph']) {
        if (child && typeof child === 'object') {
          const { '@context': _c, ...rest } = child;
          void _c;
          flat.push(rest);
        }
      }
      continue;
    }
    const { '@context': _c, ...rest } = node;
    void _c;
    flat.push(rest);
  }

  if (flat.length === 0) return null;
  if (flat.length === 1) {
    return {
      '@context': 'https://schema.org',
      ...flat[0],
    };
  }
  return {
    '@context': 'https://schema.org',
    '@graph': flat,
  };
}

/**
 * Schema.org ItemList JSON-LD for directory and event hubs (zero PII / zero coach emails).
 */
export function buildItemListJsonLd({ name, urlPath, description, items = [] }) {
  const fullUrl = `${SITE_URL}${urlPath}`;
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name,
    url: fullUrl,
    description,
    numberOfItems: items.length,
    itemListElement: items.slice(0, 50).map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      url: item.url.startsWith('http') ? item.url : `${SITE_URL}${item.url}`,
    })),
  };
}

/**
 * Schema.org SportsEvent JSON-LD strictly for ACTIVE events with a valid ISO-8601 startDate.
 * Fail-closed: returns null when expired OR when startDate is missing/unparseable.
 */
export function buildSportsEventJsonLd(event, slug) {
  if (!event || isEventExpired(event)) return null;

  const startDate = normalizeIsoEventDate(event.startDate || event.date);
  if (!startDate) return null;

  const normalizedEnd = normalizeIsoEventDate(event.endDate);
  const endDate =
    normalizedEnd && normalizedEnd.slice(0, 10) >= startDate.slice(0, 10)
      ? normalizedEnd
      : startDate;

  const eventUrl = `${SITE_URL}/events/${slug || getEventSlug(event)}`;
  const image = resolveEventSchemaImage(event);
  const primaryRegUrl = getPrimaryEventRegistrationUrl(event);
  const numericPrice = parseEventPrice(event.price ?? event.cost);
  const hostName = String(event.host || '').trim();
  const organizerName = String(event.organizer || '').trim();
  const performerName = hostName || organizerName || BRAND_NAME;

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'SportsEvent',
    name: String(event.title || '').trim() || 'Girls Flag Football Event',
    sport: 'Girls Flag Football',
    url: eventUrl,
    startDate,
    endDate,
    image,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    eventStatus: 'https://schema.org/EventScheduled',
    location: {
      '@type': 'Place',
      name: hostName || `${String(event.city || '').trim() || 'Regional'} Venue`,
      address: {
        '@type': 'PostalAddress',
        addressLocality: String(event.city || '').trim(),
        addressRegion: String(event.state || '').trim(),
        addressCountry: 'US',
      },
    },
    organizer: {
      '@type': 'Organization',
      name: organizerName || hostName || BRAND_NAME,
      url: primaryRegUrl || SITE_URL,
    },
    performer: {
      '@type': 'Organization',
      name: performerName,
    },
  };

  if (primaryRegUrl) {
    schema.offers = {
      '@type': 'Offer',
      url: primaryRegUrl,
      availability: 'https://schema.org/InStock',
      ...(numericPrice !== null ? { price: numericPrice, priceCurrency: 'USD' } : {}),
    };
  }

  return schema;
}
