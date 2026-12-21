// src/config/seo.js
// Single source of truth for per-route SEO metadata, canonical URLs, and JSON-LD structured data.
import { SITE_URL as CANONICAL_ORIGIN, BRAND_NAME, SUPPORT_EMAIL } from './site';
import { DEFAULT_COLLEGE_COUNT, formatCollegeCount } from './constants';

export const DEFAULT_OG_IMAGE = `${CANONICAL_ORIGIN}/images/brand/og-image.webp`;
export const DEFAULT_LOGO_URL = `${CANONICAL_ORIGIN}/images/brand/logo-dark.webp`;

const ORGANIZATION_SCHEMA = {
  '@type': 'Organization',
  '@id': `${CANONICAL_ORIGIN}/#organization`,
  name: BRAND_NAME,
  url: `${CANONICAL_ORIGIN}/`,
  logo: {
    '@type': 'ImageObject',
    url: DEFAULT_LOGO_URL,
  },
  sameAs: ['https://www.instagram.com/rushline_ratings/'],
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

const buildArticleAndFaqSchema = ({ path, headline, description, faqs = [] }) => {
  const url = `${CANONICAL_ORIGIN}${path}`;
  const graph = [
    {
      '@type': 'Article',
      '@id': `${url}#article`,
      headline,
      description,
      url,
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': url,
      },
      image: DEFAULT_OG_IMAGE,
      author: {
        '@type': 'Organization',
        name: BRAND_NAME,
      },
      publisher: {
        '@type': 'Organization',
        name: BRAND_NAME,
        logo: {
          '@type': 'ImageObject',
          url: DEFAULT_LOGO_URL,
        },
      },
      datePublished: '2026-12-13',
      dateModified: '2026-12-21',
    },
  ];

  if (faqs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      mainEntity: faqs.map(({ q, a }) => ({
        '@type': 'Question',
        name: q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: a,
        },
      })),
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph,
  };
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
        '@type': 'SportsEvent',
        name: 'RushLine Ratings Verified Girls Flag Football Combines & College Prospect Days',
        sport: 'Girls Flag Football',
        url: `${CANONICAL_ORIGIN}/events`,
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        eventStatus: 'https://schema.org/EventScheduled',
        description:
          'Official laser-timed RushLine verification combines, college ID camps, and prospect days for high school and middle school girls flag football athletes.',
        location: {
          '@type': 'Place',
          name: 'National Combine & College Campus Venues',
          address: {
            '@type': 'PostalAddress',
            addressCountry: 'US',
          },
        },
        organizer: {
          '@type': 'Organization',
          name: 'RushLine Ratings (Powered by DNA Athletics)',
          url: `${CANONICAL_ORIGIN}/`,
        },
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
      jsonLd: buildArticleAndFaqSchema({
        path: '/guides/recruiting-timeline',
        headline: '4-Year Girls Flag Football Recruiting Timeline (9th–12th Grade)',
        description:
          'Plain-English 9th through 12th grade recruiting milestones covering academics, verified combine testing, film, and college coach outreach.',
        faqs: [
          {
            q: 'When should a girls flag football athlete start contacting college coaches?',
            a: 'Athletes should build their baseline profile and film in 9th and 10th grade, then begin active target-school outreach, camp visits, and regular film updates during 11th grade.',
          },
          {
            q: 'Do you need combine numbers to start a RushLine Ratings profile?',
            a: 'No. Free Athlete Submitted profiles go live immediately so athletes can track their GPA, highlight film, and target schools, and earn RushLine Verified status at any official combine.',
          },
        ],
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
      jsonLd: buildArticleAndFaqSchema({
        path: '/guides/film-guide',
        headline: 'Girls Flag Football Recruiting Film Guide',
        description:
          'How to film, edit, and order a 7v7 girls flag football highlight reel that college coaches actually grade.',
        faqs: [
          {
            q: 'How long should a girls flag football recruiting highlight reel be?',
            a: 'Keep your primary recruiting reel between 2 and 3.5 minutes, leading with your top 4 to 6 plays in the first 30 seconds.',
          },
          {
            q: 'What camera angle do college flag football coaches prefer?',
            a: 'Coaches prefer an elevated sideline or wide end-zone angle showing pre-snap alignment, route spacing, and open-field flag-pull angles rather than zoomed-in ground clips.',
          },
        ],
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
      jsonLd: buildArticleAndFaqSchema({
        path: '/guides/eligibility',
        headline: 'NCAA, NAIA & NJCAA Women’s Flag Football Eligibility Guide',
        description:
          'Plain-English comparison of NCAA, NAIA, and NJCAA eligibility accounts, GPA standards, and women’s flag football championship pathways.',
        faqs: [
          {
            q: 'Which college divisions currently offer women’s flag football scholarships?',
            a: 'NAIA sponsors women’s flag football as a full championship sport with varsity athletic scholarships, NJCAA elevates to full championship status in 2027–28, and NCAA approved women’s flag football as an Emerging Sport across Divisions I, II, and III.',
          },
          {
            q: 'When should families register with the NCAA Eligibility Center or PlayNAIA?',
            a: 'Families should verify core-course progress in 9th and 10th grade and open their NCAA Eligibility Center or PlayNAIA account by sophomore or early junior year before official visits.',
          },
        ],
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
      jsonLd: buildArticleAndFaqSchema({
        path: '/guides/verification-standards',
        headline: 'RushLine Ratings Verification Standards & Methodology',
        description:
          'How RushLine Ratings weights laser-timed measurables (70–75%) and clinic drills (25–30%), keeps Max Speed display-only, scales grades 6–8, and audits verified profiles.',
        faqs: [
          {
            q: 'What is the difference between RushLine Verified and Athlete Submitted profiles?',
            a: 'Athlete Submitted profiles are free, self-created recruiting profiles that go live immediately. RushLine Verified profiles carry staff-locked, laser-timed combine measurables recorded in person at an official clinic or combine.',
          },
          {
            q: 'How is the RushLine Score weighted?',
            a: 'Laser-timed measurables account for 70–75% of the score and live clinic drills account for 25–30%. Max Speed (10m fly) is displayed for context only and never skews the composite rating, while 6th–8th grade athletes use scaled middle school benchmarks.',
          },
        ],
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
