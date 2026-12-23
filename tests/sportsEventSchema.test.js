import { describe, it, expect } from 'vitest';
import {
  DEFAULT_EVENT_IMAGE_URL,
  isStrictIso8601Date,
  normalizeIsoEventDate,
  parseEventPrice,
  isAggregatorRegistrationUrl,
  resolveEventSchemaImage,
  buildSportsEventJsonLd,
} from '../src/utils/pseo.js';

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
