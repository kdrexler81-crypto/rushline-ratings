// src/config/seo.js
// Single source of truth for per-route SEO metadata, canonical URLs, and JSON-LD structured data.
import { SITE_URL as CANONICAL_ORIGIN, BRAND_NAME } from './site.js';
import { DEFAULT_COLLEGE_COUNT, formatCollegeCount } from './constants.js';
import {
  DEFAULT_ORG_LOGO_URL,
  EVENT_CATEGORY_HUBS,
  findDivisionHub,
  findStateBySlug,
  findStateByCode,
  findEventCategoryHub,
  getCollegeSlug,
  getConferenceSlug,
  getEventSlug,
  getTodayIsoDate,
  isEventExpired,
  normalizeIsoEventDate,
  getOfficialCollegeLink,
  buildCollegeSummaryText,
  buildEventSummaryText,
  buildSanctioningSummaryText,
  buildOrganizationJsonLd,
  buildOrganizationRef,
  buildBreadcrumbJsonLd,
  buildSanctioningDatasetJsonLd,
  combineJsonLdGraph,
  buildItemListJsonLd,
  buildSportsEventJsonLd,
} from '../utils/pseo.js';
import { inferCategorySlug } from '../utils/eventsHub.js';
import { STATE_SANCTIONING_DATA, SANCTIONING_STATUS_META } from '../data/stateSanctioning.js';

export const DEFAULT_OG_IMAGE = `${CANONICAL_ORIGIN}/images/brand/og-image.webp`;
export const DEFAULT_LOGO_URL = DEFAULT_ORG_LOGO_URL;

export { buildOrganizationJsonLd, buildBreadcrumbJsonLd, buildSanctioningDatasetJsonLd };

const ORGANIZATION_SCHEMA = buildOrganizationJsonLd();

const WEBSITE_SCHEMA = {
  '@type': 'WebSite',
  '@id': `${CANONICAL_ORIGIN}/#website`,
  url: `${CANONICAL_ORIGIN}/`,
  name: BRAND_NAME,
  description:
    'The Standard for Verified Flag Football Rankings & Recruiting. Powered by DNA Athletics.',
  publisher: {
    '@id': `${CANONICAL_ORIGIN}/#organization`,
  },
};

export function buildArticleJsonLd({
  path,
  headline,
  description,
  image = DEFAULT_OG_IMAGE,
  datePublished = '2026-12-13',
  dateModified = '2026-12-23',
  includeContext = false,
} = {}) {
  const url = `${CANONICAL_ORIGIN}${path}`;
  const fallbackDate = getTodayIsoDate();
  const normalizedPublished = normalizeIsoEventDate(datePublished) || fallbackDate;
  const normalizedModified = normalizeIsoEventDate(dateModified) || normalizedPublished;
  const resolvedImage =
    typeof image === 'string' && image.startsWith('https://')
      ? image
      : typeof image === 'string' && image.startsWith('/')
      ? `${CANONICAL_ORIGIN}${image}`
      : DEFAULT_OG_IMAGE;

  return {
    ...(includeContext ? { '@context': 'https://schema.org' } : {}),
    '@type': 'Article',
    '@id': `${url}#article`,
    headline: String(headline || '').trim(),
    description: String(description || '').trim(),
    url,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': url,
    },
    image: resolvedImage,
    author: buildOrganizationRef(),
    publisher: buildOrganizationRef(),
    datePublished: normalizedPublished,
    dateModified: normalizedModified,
  };
}

const buildGuideSchema = ({
  path,
  headline,
  description,
  image = DEFAULT_OG_IMAGE,
  breadcrumbParent = { name: 'For Athletes', url: '/for-athletes' },
  datePublished = '2026-12-13',
  dateModified = '2026-12-23',
}) => {
  const articleNode = buildArticleJsonLd({
    path,
    headline,
    description,
    image,
    datePublished,
    dateModified,
  });
  const breadcrumbNode = buildBreadcrumbJsonLd([
    { name: 'Home', url: '/' },
    breadcrumbParent,
    { name: headline, url: path },
  ]);
  return combineJsonLdGraph([articleNode, breadcrumbNode]);
};

export function buildRouteSeo(collegeCount = DEFAULT_COLLEGE_COUNT) {
  const countLabel = formatCollegeCount(collegeCount, { plus: true });

  return {
    '/': {
      title: 'RushLine Ratings | Verified Flag Football Rankings & Recruiting',
      description:
        'The Standard for Verified Flag Football Rankings & Recruiting. Powered by DNA Athletics.',
      ogTitle: 'RushLine Ratings — Powered by DNA Athletics',
      ogDescription: 'The Standard for Verified Flag Football Rankings & Recruiting.',
      canonicalPath: '/',
      ogImage: DEFAULT_OG_IMAGE,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [ORGANIZATION_SCHEMA, WEBSITE_SCHEMA],
      },
    },
    '/leaderboard': {
      title: 'National Girls Flag Football Leaderboard & Rankings | RushLine Ratings',
      description:
        'Explore national girls flag football rankings, RushLine Scores, and RushLine Verified combine athletes across high school and middle school graduation classes.',
      ogTitle: 'National Girls Flag Football Leaderboard — RushLine Ratings',
      ogDescription:
        'Compare RushLine Scores, RushLine Verified combine shields, and national prospects across Classes 2026–2036.',
      canonicalPath: '/leaderboard',
      ogImage: DEFAULT_OG_IMAGE,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'National Girls Flag Football Leaderboard',
        url: `${CANONICAL_ORIGIN}/leaderboard`,
        description:
          'National girls flag football prospect rankings powered by laser-timed combine testing and RushLine Score methodology.',
        isPartOf: { '@id': `${CANONICAL_ORIGIN}/#website` },
      },
    },
    '/colleges': {
      title: `College Women's Flag Football Directory (${countLabel} Programs) | RushLine Ratings`,
      description: `Search ${countLabel} NCAA, NAIA, NJCAA, 3C2A, and club women's flag football college programs by division, state, recruiting questionnaires, and active roster needs.`,
      ogTitle: `${countLabel} College Women's Flag Football Programs — RushLine Ratings`,
      ogDescription:
        "Filter NCAA DI–DIII, NAIA, NJCAA, and emerging women's flag football programs with direct recruiting questionnaire links.",
      canonicalPath: '/colleges',
      ogImage: DEFAULT_OG_IMAGE,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: "College Women's Flag Football Directory",
        url: `${CANONICAL_ORIGIN}/colleges`,
        description: `Comprehensive national database of ${countLabel} collegiate women's flag football programs across NCAA, NAIA, NJCAA, 3C2A, and Club divisions.`,
        isPartOf: { '@id': `${CANONICAL_ORIGIN}/#website` },
      },
    },
    '/events': {
      title: 'Events & Prospect Days | Girls Flag Football Calendar — RushLine Ratings',
      description:
        "Verified upcoming NCAA, NAIA, and NJCAA women's flag football prospect days, ID camps, showcases, and RushLine verification events.",
      ogTitle: 'Girls Flag Football Combines, Camps & Prospect Days — RushLine Ratings',
      ogDescription:
        'Find laser-timed RushLine Verified combines, college prospect days, and women’s flag football showcases nationwide.',
      canonicalPath: '/events',
      ogImage: DEFAULT_OG_IMAGE,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: 'RushLine Ratings Verified Girls Flag Football Combines & College Prospect Days',
        url: `${CANONICAL_ORIGIN}/events`,
        description:
          'Official laser-timed RushLine verification combines, college ID camps, and prospect days for high school and middle school girls flag football athletes.',
        isPartOf: { '@id': `${CANONICAL_ORIGIN}/#website` },
      },
    },
    '/for-athletes': {
      title: 'For Athletes | Verified Girls Flag Football Profiles — RushLine Ratings',
      description: `Learn how verified combine measurables, RushLine Scores, and athlete recruiting profiles help girls flag football players connect with ${countLabel} college programs.`,
      ogTitle: 'For Athletes — Build Your Verified Flag Football Profile | RushLine Ratings',
      ogDescription:
        'Create a free Athlete Submitted profile today and earn RushLine Verified combine credentials trusted by college flag coaches.',
      canonicalPath: '/for-athletes',
      ogImage: DEFAULT_OG_IMAGE,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: 'For Athletes — RushLine Ratings',
        url: `${CANONICAL_ORIGIN}/for-athletes`,
        description:
          'How girls flag football athletes build free recruiting profiles, share film, and earn laser-timed RushLine Verified combine metrics.',
        isPartOf: { '@id': `${CANONICAL_ORIGIN}/#website` },
      },
    },
    '/for-parents': {
      title: 'For Parents | College Girls Flag Football Recruiting Guide — RushLine Ratings',
      description:
        'Straightforward coach-to-parent guidance from RushLine Ratings (powered by DNA Athletics) on college girls flag football recruiting, cost clarity, minor safety, verified combine testing, and NCAA/NAIA eligibility.',
      ogTitle: 'For Parents — Straight Answers on Girls Flag Football Recruiting',
      ogDescription:
        'Parent-safe compliance inbox, transparent free profiles, minor privacy protection, and NCAA/NAIA/NJCAA recruiting guidance.',
      canonicalPath: '/for-parents',
      ogImage: DEFAULT_OG_IMAGE,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: 'For Parents — RushLine Ratings',
        url: `${CANONICAL_ORIGIN}/for-parents`,
        description:
          'Coach-to-parent recruiting guide covering SafeSport-aligned minor privacy, parent-moderated inbox controls, and college flag football timelines.',
        isPartOf: { '@id': `${CANONICAL_ORIGIN}/#website` },
      },
    },
    '/for-recruiters': {
      title: 'For College Recruiters | Verified Girls Flag Football Scouting — RushLine Ratings',
      description: `Free .edu recruiter access to laser-timed girls flag football measurables, RushLine Scores, ${countLabel} program context, side-by-side comparisons, and a parent-moderated compliance inbox.`,
      ogTitle: 'For College Recruiters — Free .edu Scouting Portal | RushLine Ratings',
      ogDescription:
        'Evaluate laser-timed 40-yard, shuttle, L-drill, and drill data with recruiting boards, compare tools, and parent-approved messaging.',
      canonicalPath: '/for-recruiters',
      ogImage: DEFAULT_OG_IMAGE,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: 'For College Recruiters — RushLine Ratings',
        url: `${CANONICAL_ORIGIN}/for-recruiters`,
        description:
          'Verified .edu college coaching workspace for evaluating girls flag football prospects by RushLine Score, speed, film, and GPA.',
        isPartOf: { '@id': `${CANONICAL_ORIGIN}/#website` },
      },
    },
    '/guides/recruiting-timeline': {
      title: '4-Year Girls Flag Football Recruiting Timeline (9th–12th Grade) — RushLine Ratings',
      description:
        'A plain-English 9th through 12th grade recruiting timeline for girls flag football covering GPA, verified combine testing, highlight film, and college coach outreach.',
      ogTitle: '4-Year Girls Flag Football Recruiting Timeline — RushLine Ratings',
      ogDescription: `9th–12th grade milestones for GPA, laser-timed combines, highlight film, and contacting ${countLabel} college flag programs.`,
      canonicalPath: '/guides/recruiting-timeline',
      ogImage: DEFAULT_OG_IMAGE,
      jsonLd: buildGuideSchema({
        path: '/guides/recruiting-timeline',
        headline: '4-Year Girls Flag Football Recruiting Timeline (9th–12th Grade)',
        description:
          'A plain-English 9th through 12th grade recruiting timeline for girls flag football covering GPA, verified combine testing, highlight film, and college coach outreach.',
        image: `${CANONICAL_ORIGIN}/images/hubs/feature-roadmap-tab.webp`,
        breadcrumbParent: { name: 'For Athletes', url: '/for-athletes' },
      }),
    },
    '/guides/film-guide': {
      title: 'Girls Flag Football Recruiting Film Guide — RushLine Ratings',
      description:
        'How to film, edit, and order a girls flag football recruiting highlight reel: ideal length, camera angles, position clip order, and what college coaches actually look for.',
      ogTitle: 'Girls Flag Football Recruiting Film Guide — RushLine Ratings',
      ogDescription:
        'Camera angles, ideal reel length, first-30-seconds clip ordering by position, and mistakes to cut from your flag football highlights.',
      canonicalPath: '/guides/film-guide',
      ogImage: DEFAULT_OG_IMAGE,
      jsonLd: buildGuideSchema({
        path: '/guides/film-guide',
        headline: 'Girls Flag Football Recruiting Film Guide',
        description:
          'How to film, edit, and order a girls flag football recruiting highlight reel: ideal length, camera angles, position clip order, and what college coaches actually look for.',
        image: `${CANONICAL_ORIGIN}/images/guides/film-angle-midfield.webp`,
        breadcrumbParent: { name: 'For Athletes', url: '/for-athletes' },
      }),
    },
    '/guides/eligibility': {
      title: 'NCAA, NAIA & NJCAA Women’s Flag Football Eligibility Guide — RushLine Ratings',
      description:
        'Plain-English eligibility comparison across NCAA, NAIA (PlayNAIA), and NJCAA women’s flag football: GPA baselines, clearinghouse accounts, scholarships, and registration milestones.',
      ogTitle: 'NCAA, NAIA & NJCAA Flag Football Eligibility Guide — RushLine Ratings',
      ogDescription:
        'Compare NCAA Emerging Sport status, NAIA scholarships, and NJCAA eligibility rules with official governing-body checklists.',
      canonicalPath: '/guides/eligibility',
      ogImage: DEFAULT_OG_IMAGE,
      jsonLd: buildGuideSchema({
        path: '/guides/eligibility',
        headline: 'NCAA, NAIA & NJCAA Women’s Flag Football Eligibility Guide',
        description:
          'Plain-English eligibility comparison across NCAA, NAIA (PlayNAIA), and NJCAA women’s flag football: GPA baselines, clearinghouse accounts, scholarships, and registration milestones.',
        image: `${CANONICAL_ORIGIN}/images/hubs/feature-college-directory.webp`,
        breadcrumbParent: { name: 'For Parents', url: '/for-parents' },
      }),
    },
    '/guides/verification-standards': {
      title: 'Verification Standards & RushLine Score Methodology — RushLine Ratings',
      description:
        'Plain-language guide to RushLine Ratings verification standards: 70–75% laser-timed measurables, 25–30% clinic drills, display-only Max Speed, middle school scaling, and profile auditing.',
      ogTitle: 'RushLine Verification Standards & Score Methodology — RushLine Ratings',
      ogDescription:
        'How laser-timed measurables, clinic drills, middle school grade scaling, and profile locking make RushLine Verified scores trustworthy.',
      canonicalPath: '/guides/verification-standards',
      ogImage: DEFAULT_OG_IMAGE,
      jsonLd: buildGuideSchema({
        path: '/guides/verification-standards',
        headline: 'Verification Standards & RushLine Score Methodology',
        description:
          'Plain-language guide to RushLine Ratings verification standards: 70–75% laser-timed measurables, 25–30% clinic drills, display-only Max Speed, middle school scaling, and profile auditing.',
        image: `${CANONICAL_ORIGIN}/images/hubs/recruiter-leaderboard.webp`,
        breadcrumbParent: { name: 'For Recruiters', url: '/for-recruiters' },
      }),
    },
    '/about': {
      title: 'How RushLine Ratings Works | Verified Girls Flag Football Platform',
      description: `See how RushLine Ratings (powered by DNA Athletics) combines laser-verified combine testing, ${countLabel} college programs, SafeSport-aligned parent moderation, and athlete recruiting tools.`,
      ogTitle: 'How RushLine Ratings Works — Powered by DNA Athletics',
      ogDescription: `Verified combine testing, ${countLabel} college directory, recruiting analytics, graphic studio, and parent-moderated coach messaging.`,
      canonicalPath: '/about',
      ogImage: DEFAULT_OG_IMAGE,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'AboutPage',
        name: 'About RushLine Ratings',
        url: `${CANONICAL_ORIGIN}/about`,
        description:
          'How RushLine Ratings connects verified girls flag football athletes, parents, and college recruiters.',
        isPartOf: { '@id': `${CANONICAL_ORIGIN}/#website` },
      },
    },
    '/high-school-flag-football-sanctioning-tracker': {
      title: 'High School Girls Flag Football Sanctioning Tracker (50 States) | RushLine Ratings',
      description: buildSanctioningSummaryText(STATE_SANCTIONING_DATA),
      ogTitle: '50-State High School Girls Flag Football Sanctioning Tracker - RushLine Ratings',
      ogDescription:
        'Live 50-state high school girls flag football sanctioning map, NJSIAA May 4, 2026 New Jersey spotlight, governing bodies, and school participation.',
      canonicalPath: '/high-school-flag-football-sanctioning-tracker',
      ogImage: DEFAULT_OG_IMAGE,
      jsonLd: combineJsonLdGraph([
        buildItemListJsonLd({
          name: '50-State High School Girls Flag Football Sanctioning Tracker',
          urlPath: '/high-school-flag-football-sanctioning-tracker',
          description: buildSanctioningSummaryText(STATE_SANCTIONING_DATA),
          items: STATE_SANCTIONING_DATA.map((s) => ({
            name: `${s.stateName} (${s.governingBody}) - ${SANCTIONING_STATUS_META[s.status]?.label || s.status}`,
            url: `/colleges/state/${s.stateSlug}`,
          })),
        }),
        buildSanctioningDatasetJsonLd({
          states: STATE_SANCTIONING_DATA,
          description: buildSanctioningSummaryText(STATE_SANCTIONING_DATA),
        }),
        buildBreadcrumbJsonLd([
          { name: 'Home', url: '/' },
          {
            name: 'High School Sanctioning Tracker',
            url: '/high-school-flag-football-sanctioning-tracker',
          },
        ]),
      ]),
    },
  };
}

export const ROUTE_SEO = buildRouteSeo(DEFAULT_COLLEGE_COUNT);
export const PRERENDER_ROUTES = Object.keys(ROUTE_SEO);

export function getSeoForPath(pathname = '/', collegeCount = DEFAULT_COLLEGE_COUNT) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : '/';
  const routes =
    collegeCount === DEFAULT_COLLEGE_COUNT ? ROUTE_SEO : buildRouteSeo(collegeCount);
  return routes[normalized] || routes['/'];
}

export function getDynamicSeoForPath(
  pathname = '/',
  { collegeCount = DEFAULT_COLLEGE_COUNT, colleges = [], events = [], stateSanctioning = [] } = {}
) {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : '/';
  const staticRoutes = buildRouteSeo(collegeCount);
  const states =
    Array.isArray(stateSanctioning) && stateSanctioning.length > 0
      ? stateSanctioning
      : STATE_SANCTIONING_DATA;

  if (normalized === '/colleges') {
    const base = staticRoutes['/colleges'];
    return {
      ...base,
      jsonLd: buildItemListJsonLd({
        name: "College Women's Flag Football Directory",
        urlPath: '/colleges',
        description: base.description,
        items: (colleges || []).slice(0, 50).map((c) => ({
          name: c.name,
          url: `/colleges/program/${getCollegeSlug(c)}`,
        })),
      }),
    };
  }

  if (normalized === '/events') {
    const base = staticRoutes['/events'];
    const activeEvents = (events || []).filter((e) => !isEventExpired(e));
    const itemList = buildItemListJsonLd({
      name: 'Upcoming Girls Flag Football Events, Camps & Combines',
      urlPath: '/events',
      description: base.description,
      items: activeEvents.slice(0, 50).map((ev) => ({
        name: ev.title,
        url: `/events/${getEventSlug(ev)}`,
      })),
    });
    const { '@context': _ctx1, ...collectionPageNode } = base.jsonLd || {};
    const { '@context': _ctx2, ...itemListNode } = itemList;
    void _ctx1;
    void _ctx2;
    return {
      ...base,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [collectionPageNode, itemListNode],
      },
    };
  }

  if (normalized === '/high-school-flag-football-sanctioning-tracker') {
    const summary = buildSanctioningSummaryText(states);
    return {
      ...staticRoutes['/high-school-flag-football-sanctioning-tracker'],
      description: summary,
      jsonLd: combineJsonLdGraph([
        buildItemListJsonLd({
          name: '50-State High School Girls Flag Football Sanctioning Tracker',
          urlPath: '/high-school-flag-football-sanctioning-tracker',
          description: summary,
          items: states.map((s) => ({
            name: `${s.stateName} (${s.governingBody}) - ${SANCTIONING_STATUS_META[s.status]?.label || s.status}`,
            url: `/colleges/state/${s.stateSlug}`,
          })),
        }),
        buildSanctioningDatasetJsonLd({ states, description: summary }),
        buildBreadcrumbJsonLd([
          { name: 'Home', url: '/' },
          {
            name: 'High School Sanctioning Tracker',
            url: '/high-school-flag-football-sanctioning-tracker',
          },
        ]),
      ]),
    };
  }

  if (staticRoutes[normalized]) {
    return staticRoutes[normalized];
  }

  // /colleges/division/:divisionSlug
  const divMatch = normalized.match(/^\/colleges\/division\/([^/]+)$/);
  if (divMatch) {
    const hub = findDivisionHub(divMatch[1]);
    if (hub) {
      const matching = (colleges || []).filter((c) => hub.matchRegex.test(String(c.division || '')));
      const summary = buildCollegeSummaryText({
        scopeLabel: hub.label,
        colleges: matching,
        totalTrackedCount: collegeCount,
      });
      return {
        title: `${hub.label} Women’s Flag Football Colleges (${matching.length}) | RushLine Ratings`,
        description: summary,
        canonicalPath: normalized,
        ogImage: DEFAULT_OG_IMAGE,
        jsonLd: combineJsonLdGraph([
          buildItemListJsonLd({
            name: `${hub.label} Women’s Flag Football Programs`,
            urlPath: normalized,
            description: summary,
            items: matching.map((c) => ({
              name: c.name,
              url: `/colleges/program/${getCollegeSlug(c)}`,
            })),
          }),
          buildBreadcrumbJsonLd([
            { name: 'Home', url: '/' },
            { name: 'Colleges', url: '/colleges' },
            { name: hub.label, url: normalized },
          ]),
        ]),
      };
    }
  }

  // /colleges/state/:stateSlug
  const collegeStateMatch = normalized.match(/^\/colleges\/state\/([^/]+)$/);
  if (collegeStateMatch) {
    const st =
      states.find((s) => s.stateSlug === collegeStateMatch[1].toLowerCase()) ||
      findStateBySlug(collegeStateMatch[1]);
    if (st) {
      const matching = (colleges || []).filter(
        (c) => String(c.state || '').trim().toUpperCase() === st.stateCode
      );
      const summary = buildCollegeSummaryText({
        scopeLabel: st.stateName,
        colleges: matching,
        totalTrackedCount: collegeCount,
        stateRecord: st,
      });
      return {
        title: `${st.stateName} Women’s Flag Football Colleges & Recruiting | RushLine Ratings`,
        description: summary,
        canonicalPath: normalized,
        ogImage: DEFAULT_OG_IMAGE,
        jsonLd: combineJsonLdGraph([
          buildItemListJsonLd({
            name: `${st.stateName} Women’s Flag Football College Programs`,
            urlPath: normalized,
            description: summary,
            items: matching.map((c) => ({
              name: c.name,
              url: `/colleges/program/${getCollegeSlug(c)}`,
            })),
          }),
          buildBreadcrumbJsonLd([
            { name: 'Home', url: '/' },
            { name: 'Colleges', url: '/colleges' },
            { name: st.stateName, url: normalized },
          ]),
        ]),
      };
    }
  }

  // /colleges/conference/:conferenceSlug
  const confMatch = normalized.match(/^\/colleges\/conference\/([^/]+)$/);
  if (confMatch) {
    const slug = confMatch[1].toLowerCase();
    const matching = (colleges || []).filter((c) => getConferenceSlug(c.conference || '') === slug);
    const confName =
      matching[0]?.conference ||
      slug
        .split('-')
        .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
        .join(' ');
    const summary = buildCollegeSummaryText({
      scopeLabel: confName,
      colleges: matching,
      totalTrackedCount: collegeCount,
    });
    return {
      title: `${confName} Women’s Flag Football Programs | RushLine Ratings`,
      description: summary,
      canonicalPath: normalized,
      ogImage: DEFAULT_OG_IMAGE,
      jsonLd: combineJsonLdGraph([
        buildItemListJsonLd({
          name: `${confName} Women’s Flag Football Programs`,
          urlPath: normalized,
          description: summary,
          items: matching.map((c) => ({
            name: c.name,
            url: `/colleges/program/${getCollegeSlug(c)}`,
          })),
        }),
        buildBreadcrumbJsonLd([
          { name: 'Home', url: '/' },
          { name: 'Colleges', url: '/colleges' },
          { name: confName, url: normalized },
        ]),
      ]),
    };
  }

  // /colleges/program/:slug
  const progMatch = normalized.match(/^\/colleges\/program\/([^/]+)$/);
  if (progMatch) {
    const slug = progMatch[1].toLowerCase();
    const college = (colleges || []).find((c) => getCollegeSlug(c) === slug);
    if (college) {
      const st = findStateByCode(college.state);
      const breadcrumbItems = [
        { name: 'Home', url: '/' },
        { name: 'Colleges', url: '/colleges' },
        ...(st ? [{ name: st.stateName, url: `/colleges/state/${st.stateSlug}` }] : []),
        { name: college.name, url: normalized },
      ];
      return {
        title: `${college.name} Women’s Flag Football | RushLine Ratings`,
        description: `${college.name} (${college.division || 'College'} Women’s Flag Football${
          st ? `, ${st.stateName}` : ''
        }): division, conference, official recruiting link, and state pathway on RushLine Ratings.`,
        canonicalPath: normalized,
        ogImage: DEFAULT_OG_IMAGE,
        jsonLd: combineJsonLdGraph([
          {
            '@type': 'CollegeOrUniversity',
            name: college.name,
            url: getOfficialCollegeLink(college) || `${CANONICAL_ORIGIN}${normalized}`,
            address: {
              '@type': 'PostalAddress',
              addressRegion: college.state || '',
              addressCountry: 'US',
            },
          },
          buildBreadcrumbJsonLd(breadcrumbItems),
        ]),
      };
    }
  }

  // /events/state/:stateSlug
  const eventStateMatch = normalized.match(/^\/events\/state\/([^/]+)$/);
  if (eventStateMatch) {
    const st =
      states.find((s) => s.stateSlug === eventStateMatch[1].toLowerCase()) ||
      findStateBySlug(eventStateMatch[1]);
    if (st) {
      const matching = (events || []).filter(
        (ev) => !isEventExpired(ev) && String(ev.state || '').trim().toUpperCase() === st.stateCode
      );
      const summary = buildEventSummaryText({
        scopeLabel: st.stateName,
        upcomingEvents: matching,
        stateRecord: st,
      });
      return {
        title: `${st.stateName} Girls Flag Football Events, Camps & Combines | RushLine Ratings`,
        description: summary,
        canonicalPath: normalized,
        ogImage: DEFAULT_OG_IMAGE,
        jsonLd: combineJsonLdGraph([
          buildItemListJsonLd({
            name: `${st.stateName} Girls Flag Football Events`,
            urlPath: normalized,
            description: summary,
            items: matching.map((ev) => ({
              name: ev.title,
              url: `/events/${getEventSlug(ev)}`,
            })),
          }),
          buildBreadcrumbJsonLd([
            { name: 'Home', url: '/' },
            { name: 'Events', url: '/events' },
            { name: st.stateName, url: normalized },
          ]),
        ]),
      };
    }
  }

  // /events/:slug (category hub OR individual event detail)
  const eventMatch = normalized.match(/^\/events\/([^/]+)$/);
  if (eventMatch) {
    const slug = eventMatch[1].toLowerCase();
    const catHub = findEventCategoryHub(slug);
    if (catHub) {
      const matching = (events || []).filter(
        (ev) => !isEventExpired(ev) && inferCategorySlug(ev) === catHub.categorySlug
      );
      const summary = buildEventSummaryText({
        scopeLabel: catHub.shortLabel,
        upcomingEvents: matching,
      });
      return {
        title: `${catHub.label} — Girls Flag Football | RushLine Ratings`,
        description: summary,
        canonicalPath: normalized,
        ogImage: DEFAULT_OG_IMAGE,
        jsonLd: combineJsonLdGraph([
          buildItemListJsonLd({
            name: catHub.label,
            urlPath: normalized,
            description: summary,
            items: matching.map((ev) => ({
              name: ev.title,
              url: `/events/${getEventSlug(ev)}`,
            })),
          }),
          buildBreadcrumbJsonLd([
            { name: 'Home', url: '/' },
            { name: 'Events', url: '/events' },
            { name: catHub.shortLabel, url: normalized },
          ]),
        ]),
      };
    }

    const ev = (events || []).find(
      (item) => getEventSlug(item) === slug || String(item.id || '').toLowerCase() === slug
    );
    if (ev) {
      const expired = isEventExpired(ev);
      const st = findStateByCode(ev.state);
      const catSlug = inferCategorySlug(ev);
      const matchedCatHub = EVENT_CATEGORY_HUBS.find((c) => c.categorySlug === catSlug);
      const breadcrumbNode = buildBreadcrumbJsonLd([
        { name: 'Home', url: '/' },
        { name: 'Events', url: '/events' },
        ...(st
          ? [{ name: st.stateName, url: `/events/state/${st.stateSlug}` }]
          : matchedCatHub
          ? [{ name: matchedCatHub.shortLabel, url: `/events/${matchedCatHub.slug}` }]
          : []),
        { name: ev.title || 'Girls Flag Football Event', url: normalized },
      ]);
      return {
        title: `${ev.title}${st ? ` (${st.stateCode})` : ''} | RushLine Ratings`,
        description: expired
          ? `${ev.title} has completed. Browse upcoming girls flag football events in ${st ? st.stateName : 'your area'} on RushLine Ratings.`
          : `${ev.title} on ${ev.date || 'Upcoming Date'} in ${ev.city || ''}, ${ev.state || ''}. Verified registration details on RushLine Ratings.`,
        canonicalPath: normalized,
        ogImage: DEFAULT_OG_IMAGE,
        robots: expired ? 'noindex' : undefined,
        jsonLd: expired
          ? null
          : combineJsonLdGraph([buildSportsEventJsonLd(ev, slug), breadcrumbNode]),
      };
    }
  }

  return staticRoutes['/'];
}
