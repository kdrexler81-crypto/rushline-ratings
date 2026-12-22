// src/utils/pseo.js
// Pure helpers for RushLine Ratings programmatic SEO pages:
// slugs, division/state/conference/event hubs, expiry guardrails, 2-sentence data summaries,
// and Schema.org SportsEvent / ItemList JSON-LD builders (zero PII, zero coach emails).

import { SITE_URL, BRAND_NAME } from '../config/site.js';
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

export function getTodayIsoDate() {
  return new Date().toISOString().split('T')[0];
}

export function isEventExpired(event = {}, todayStr = getTodayIsoDate()) {
  if (!event) return false;
  if (String(event.status || '').trim().toLowerCase() === 'archived') return true;
  const end = String(event.endDate || event.date || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) return false;
  return end < todayStr;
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
 * Schema.org SportsEvent JSON-LD strictly for ACTIVE events (stripped completely when expired).
 */
export function buildSportsEventJsonLd(event, slug) {
  if (!event || isEventExpired(event)) return null;
  const eventUrl = `${SITE_URL}/events/${slug || getEventSlug(event)}`;
  const startDate = String(event.date || '').trim();
  const endDate = String(event.endDate || event.date || '').trim();
  const regUrl = safeHttpUrl(event.registrationUrl);

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'SportsEvent',
    name: event.title || 'Girls Flag Football Event',
    sport: 'Girls Flag Football',
    url: eventUrl,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    eventStatus: 'https://schema.org/EventScheduled',
    location: {
      '@type': 'Place',
      name: event.host || `${event.city || 'Regional'} Venue`,
      address: {
        '@type': 'PostalAddress',
        addressLocality: event.city || '',
        addressRegion: event.state || '',
        addressCountry: 'US',
      },
    },
    organizer: {
      '@type': 'Organization',
      name: event.host || BRAND_NAME,
      url: regUrl || SITE_URL,
    },
  };

  if (startDate) schema.startDate = startDate;
  if (endDate) schema.endDate = endDate;
  if (regUrl) {
    schema.offers = {
      '@type': 'Offer',
      url: regUrl,
      availability: 'https://schema.org/InStock',
    };
  }

  return schema;
}
