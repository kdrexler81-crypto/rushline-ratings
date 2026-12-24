import { describe, it, expect } from 'vitest';
import {
  DEFAULT_EVENT_IMAGE_URL,
  DEFAULT_ORG_LOGO_URL,
  isStrictIso8601Date,
  normalizeIsoEventDate,
  parseEventPrice,
  isAggregatorRegistrationUrl,
  resolveEventSchemaImage,
  buildSportsEventJsonLd,
  buildOrganizationJsonLd,
  buildBreadcrumbJsonLd,
  buildSanctioningDatasetJsonLd,
  combineJsonLdGraph,
} from '../src/utils/pseo.js';
import { buildArticleJsonLd, getDynamicSeoForPath } from '../src/config/seo.js';

describe('SportsEvent JSON-LD hardening', () => {
  it('validates and normalizes strict ISO-8601 dates and fails closed on missing or invalid dates', () => {
    expect(isStrictIso8601Date('2027-03-20')).toBe(true);
    expect(isStrictIso8601Date('2027-03-20T09:00:00Z')).toBe(true);
    expect(isStrictIso8601Date('2027-03-20T09:00:00-05:00')).toBe(true);
    expect(isStrictIso8601Date('2027-02-30')).toBe(false);
    expect(isStrictIso8601Date('2027-13-01')).toBe(false);
    expect(isStrictIso8601Date('TBA')).toBe(false);

    expect(normalizeIsoEventDate('2027-04-18')).toBe('2027-04-18');
    expect(normalizeIsoEventDate('2027/4/8')).toBe('2027-04-08');
    expect(normalizeIsoEventDate('04/18/2027')).toBe('2027-04-18');
    expect(normalizeIsoEventDate('March 20, 2027')).toBe('2027-03-20');
    expect(normalizeIsoEventDate('2027-04-18T13:30:00-04:00')).toBe('2027-04-18T13:30:00-04:00');
    expect(normalizeIsoEventDate({ seconds: Math.floor(Date.parse('2027-05-01T00:00:00Z') / 1000) })).toBe(
      '2027-05-01'
    );

    // Fail-closed on garbage, ambiguous, or missing dates
    expect(normalizeIsoEventDate('')).toBeNull();
    expect(normalizeIsoEventDate(null)).toBeNull();
    expect(normalizeIsoEventDate('TBA')).toBeNull();
    expect(normalizeIsoEventDate('Spring 2027')).toBeNull();
    expect(normalizeIsoEventDate('2027-02-30')).toBeNull();
  });

  it('omits SportsEvent JSON-LD completely when startDate is missing or unparseable (fail-closed)', () => {
    expect(
      buildSportsEventJsonLd({
        id: 'missing-date',
        title: 'Incomplete Firestore Event',
        date: '',
        city: 'Newark',
        state: 'NJ',
        status: 'active',
      })
    ).toBeNull();

    expect(
      buildSportsEventJsonLd({
        id: 'tba-date',
        title: 'TBA Showcase',
        date: 'Date TBA',
        city: 'Newark',
        state: 'NJ',
        status: 'active',
      })
    ).toBeNull();
  });

  it('emits normalized startDate, defaulted endDate, HTTPS image, performer, and offers with parsed price', () => {
    const schema = buildSportsEventJsonLd(
      {
        id: 'nj-combine',
        slug: 'nj-combine-2027',
        title: 'RushLine Verified NJ Combine',
        host: 'DNA Athletics',
        date: 'April 18, 2027',
        endDate: '',
        city: 'Succasunna',
        state: 'NJ',
        cost: '$95',
        registrationUrl: 'https://www.rushlineratings.com/events',
        bannerUrl: 'https://cdn.example.com/banners/nj-combine.webp',
        status: 'active',
      },
      'nj-combine-2027'
    );

    expect(schema).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'SportsEvent',
      startDate: '2027-04-18',
      endDate: '2027-04-18',
      image: 'https://cdn.example.com/banners/nj-combine.webp',
      performer: {
        '@type': 'Organization',
        name: 'DNA Athletics',
      },
      offers: {
        '@type': 'Offer',
        url: 'https://www.rushlineratings.com/events',
        availability: 'https://schema.org/InStock',
        price: 95,
        priceCurrency: 'USD',
      },
    });
  });

  it('falls back to default RushLine brand .webp image, omits unknown price, and blocks aggregator offers', () => {
    expect(resolveEventSchemaImage({ bannerUrl: 'http://insecure.example.com/img.png' })).toBe(
      DEFAULT_EVENT_IMAGE_URL
    );
    expect(resolveEventSchemaImage({ ogImageUrl: 'https://cdn.example.com/og.webp' })).toBe(
      'https://cdn.example.com/og.webp'
    );

    expect(parseEventPrice('Free')).toBe(0);
    expect(parseEventPrice('$61.21')).toBe(61.21);
    expect(parseEventPrice('$495/team')).toBe(495);
    expect(parseEventPrice('See Link')).toBeNull();
    expect(parseEventPrice('$75-$125')).toBeNull();

    expect(isAggregatorRegistrationUrl('https://www.fieldlevel.com/app/events/17019')).toBe(true);
    expect(isAggregatorRegistrationUrl('https://www.ncsasports.org/camps/123')).toBe(true);
    expect(isAggregatorRegistrationUrl('https://my.sportsrecruits.com/event/1')).toBe(true);
    expect(isAggregatorRegistrationUrl('https://register.ryzer.com/camp.cfm?id=123')).toBe(false);

    // Aggregator URL -> omit offers completely
    const aggSchema = buildSportsEventJsonLd({
      title: 'Aggregator Listed Camp',
      host: '',
      organizer: '',
      date: '2027-06-10',
      city: 'Austin',
      state: 'TX',
      cost: '$45',
      registrationUrl: 'https://www.fieldlevel.com/app/events/17019',
      status: 'active',
    });
    expect(aggSchema.offers).toBeUndefined();
    expect(aggSchema.image).toBe(DEFAULT_EVENT_IMAGE_URL);
    expect(aggSchema.performer).toEqual({
      '@type': 'Organization',
      name: 'RushLine Ratings',
    });

    // Unknown cost with valid primary registration URL -> keep offers without price/priceCurrency
    const unknownPriceSchema = buildSportsEventJsonLd({
      title: 'Camp With Unknown Fee',
      host: 'State U Flag',
      date: '2027-06-23',
      endDate: '2027-06-27',
      city: 'Orlando',
      state: 'FL',
      cost: 'See Link',
      registrationUrl: 'https://risingstarsfootballacademy.com/event/camp',
      status: 'active',
    });
    expect(unknownPriceSchema.endDate).toBe('2027-06-27');
    expect(unknownPriceSchema.offers).toEqual({
      '@type': 'Offer',
      url: 'https://risingstarsfootballacademy.com/event/camp',
      availability: 'https://schema.org/InStock',
    });
    expect(unknownPriceSchema.offers.price).toBeUndefined();
    expect(unknownPriceSchema.offers.priceCurrency).toBeUndefined();
  });
});

describe('Organization, BreadcrumbList, Article, and Dataset JSON-LD builders', () => {
  it('builds verified Organization JSON-LD with brand identity, logo, email, and sameAs', () => {
    const org = buildOrganizationJsonLd({ includeContext: true });
    expect(org).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'RushLine Ratings',
      alternateName: 'RushLine Ratings, powered by DNA Athletics',
      url: 'https://www.rushlineratings.com/',
      logo: DEFAULT_ORG_LOGO_URL,
      email: 'info@dnaflagfootball.com',
    });
    expect(org.logo.startsWith('https://www.rushlineratings.com/images/brand/')).toBe(true);
    expect(org.sameAs).toContain('https://www.dnaflagfootball.com');
    expect(org.sameAs).toContain('https://www.instagram.com/rushline_ratings/');
  });

  it('builds 1-indexed BreadcrumbList with absolute canonical HTTPS URLs', () => {
    const crumbs = buildBreadcrumbJsonLd(
      [
        { name: 'Home', url: '/' },
        { name: 'Colleges', url: '/colleges' },
        { name: 'New Jersey', url: '/colleges/state/new-jersey' },
      ],
      { includeContext: true }
    );
    expect(crumbs).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: 'https://www.rushlineratings.com/',
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Colleges',
          item: 'https://www.rushlineratings.com/colleges',
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: 'New Jersey',
          item: 'https://www.rushlineratings.com/colleges/state/new-jersey',
        },
      ],
    });
  });

  it('builds valid Article JSON-LD for recruiting guides without deprecated FAQPage schema', () => {
    const article = buildArticleJsonLd({
      path: '/guides/film-guide',
      headline: 'Girls Flag Football Recruiting Film Guide',
      description: 'How to film and order a highlight reel.',
      image: '/images/guides/film-angle-midfield.webp',
      datePublished: '2026-12-13',
      dateModified: '2026-12-23',
      includeContext: true,
    });
    expect(article).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: 'Girls Flag Football Recruiting Film Guide',
      image: 'https://www.rushlineratings.com/images/guides/film-angle-midfield.webp',
      author: { '@type': 'Organization', name: 'RushLine Ratings' },
      publisher: { '@type': 'Organization', name: 'RushLine Ratings' },
      datePublished: '2026-12-13',
      dateModified: '2026-12-23',
    });
    expect(isStrictIso8601Date(article.datePublished)).toBe(true);
    expect(isStrictIso8601Date(article.dateModified)).toBe(true);

    const seo = getDynamicSeoForPath('/guides/film-guide');
    const types = (seo.jsonLd['@graph'] || [seo.jsonLd]).map((n) => n['@type']);
    expect(types).toContain('Article');
    expect(types).toContain('BreadcrumbList');
    expect(types).not.toContain('FAQPage');
  });

  it('builds Dataset JSON-LD for the 50-state sanctioning tracker pointing to all 3 public JSON feeds', () => {
    const dataset = buildSanctioningDatasetJsonLd({ includeContext: true });
    expect(dataset).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'Dataset',
      name: "High School Girls' Flag Football 50-State Sanctioning Tracker",
      url: 'https://www.rushlineratings.com/high-school-flag-football-sanctioning-tracker',
      creator: {
        '@type': 'Organization',
        name: 'RushLine Ratings',
        url: 'https://www.rushlineratings.com/',
      },
    });
    expect(dataset.description).toContain('New Jersey');
    expect(dataset.description).toContain('May 4, 2026');
    expect(dataset.description).toContain('Spring 2027');
    expect(dataset.distribution).toHaveLength(3);
    expect(dataset.distribution.map((d) => d.contentUrl)).toEqual([
      'https://www.rushlineratings.com/data/sanctioning.json',
      'https://www.rushlineratings.com/data/colleges-summary.json',
      'https://www.rushlineratings.com/data/methodology.json',
    ]);
    for (const d of dataset.distribution) {
      expect(d['@type']).toBe('DataDownload');
      expect(d.encodingFormat).toBe('application/json');
    }

    const combined = combineJsonLdGraph([dataset, buildBreadcrumbJsonLd([{ name: 'Home', url: '/' }])]);
    expect(combined['@context']).toBe('https://schema.org');
    expect(combined['@graph']).toHaveLength(2);
  });
});
