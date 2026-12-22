import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import {
  resolveEventVisualTier,
  isEventRegistrationHealthy,
  inferCategorySlug,
  normalizeEventFormat,
  matchesDateRange,
  getRegionForState,
  isDnaOwnedEvent,
  isOfficialRushlineEvent,
  compareEventsOfficialFirst,
  eventToFormValues,
  buildAdminEventUpdatePayload,
} from '../src/utils/eventsHub.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('eventsHub — 3-Tier Visual Resolution & Fallback Rules', () => {
  const sampleColleges = [
    {
      id: 'd1-8',
      name: 'Fairleigh Dickinson University',
      division: 'NCAA DI',
      state: 'NJ',
      email: 's.arnold@fdu.edu',
      primaryColor: '#003366',
    },
  ];

  it('resolves Tier 1 from director-uploaded 16:9 banner or collegeId directory match', () => {
    const uploadedBanner = resolveEventVisualTier(
      {
        title: 'Northeast Flag Classic',
        categorySlug: 'tournament',
        bannerUrl: 'https://firebasestorage.googleapis.com/v0/b/demo/o/event-media%2Fbanner.webp',
      },
      sampleColleges
    );
    expect(uploadedBanner.tier).toBe('tier1');
    expect(uploadedBanner.mode).toBe('uploaded_banner');

    const collegeEvent = resolveEventVisualTier(
      {
        title: 'FDU Prospect Camp',
        categorySlug: 'college_id_camp',
        collegeId: 'd1-8',
        host: 'Fairleigh Dickinson University',
      },
      sampleColleges
    );
    expect(collegeEvent.tier).toBe('tier1');
    expect(collegeEvent.mode).toBe('college_brand');
    expect(collegeEvent.matchedCollege?.id).toBe('d1-8');
    expect(collegeEvent.primaryColor).toBe('#003366');
  });

  it('resolves Tier 2 when validated ogImageUrl is present without Tier 1 assets', () => {
    const tier2 = resolveEventVisualTier(
      {
        title: 'National Spring Showcase',
        categorySlug: 'combine_showcase',
        host: 'Independent Showcase Org',
        ogImageUrl: 'https://cdn.example.com/showcase-og.jpg',
      },
      sampleColleges
    );
    expect(tier2.tier).toBe('tier2');
    expect(tier2.mode).toBe('og_image');
    expect(tier2.ogImageUrl).toBe('https://cdn.example.com/showcase-og.jpg');
  });

  it('falls back to Tier 3 programmatic header when no Tier 1/2 assets exist or URLs are unsafe', () => {
    const tier3 = resolveEventVisualTier(
      {
        title: 'Tri-State 5v5 Tournament',
        categorySlug: 'tournament',
        host: 'Tri-State Flag',
        ogImageUrl: 'javascript:alert(1)',
      },
      sampleColleges
    );
    expect(tier3.tier).toBe('tier3');
    expect(tier3.mode).toBe('programmatic');
    expect(tier3.categorySlug).toBe('tournament');
  });

  it('marks events with status === "needs_review" or invalid/missing registrationUrl as unhealthy', () => {
    expect(
      isEventRegistrationHealthy({
        status: 'active',
        registrationUrl: 'https://example.com/register',
      })
    ).toBe(true);

    expect(
      isEventRegistrationHealthy({
        status: 'needs_review',
        registrationUrl: 'https://example.com/register',
      })
    ).toBe(false);

    expect(isEventRegistrationHealthy({ status: 'active', registrationUrl: '' })).toBe(false);
    expect(
      isEventRegistrationHealthy({ status: 'active', registrationUrl: 'javascript:alert(1)' })
    ).toBe(false);
  });

  it('infers categories, 5v5/7v7 formats, regions, and date ranges cleanly', () => {
    expect(inferCategorySlug({ title: 'Summer 5v5 Championship Tournament' })).toBe('tournament');
    expect(inferCategorySlug({ title: 'RushLine Verification Clinic', isDnaFeatured: true })).toBe(
      'combine_showcase'
    );
    expect(inferCategorySlug({ title: 'Keiser Spring Prospect Day', division: 'NAIA' })).toBe(
      'college_id_camp'
    );

    expect(normalizeEventFormat({ format: '5v5' })).toBe('5v5');
    expect(normalizeEventFormat({ title: 'East Coast 5v5 Classic' })).toBe('5v5');
    expect(normalizeEventFormat({ title: 'Spring Prospect Camp' })).toBe('7v7');

    expect(getRegionForState('NJ')).toBe('Northeast');
    expect(getRegionForState('FL')).toBe('Southeast');
    expect(getRegionForState('TX')).toBe('Southwest');

    expect(matchesDateRange('2026-12-30', '30d', '2026-12-20')).toBe(true);
    expect(matchesDateRange('2027-03-15', '30d', '2026-12-20')).toBe(false);
    expect(matchesDateRange('2027-03-15', '90d', '2026-12-20')).toBe(true);
  });

  it('identifies DNA Clinic / DNA Flag-owned events accurately', () => {
    expect(
      isDnaOwnedEvent({
        title: 'Spring Flag Clinic',
        host: 'MCYFL Charities & DNA Flag Football',
        division: 'DNA Clinic',
        isDnaFeatured: true,
      })
    ).toBe(true);

    expect(
      isDnaOwnedEvent({
        title: 'Summer Combine',
        host: 'MCYFL Charities & DNA Flag Football',
        isDnaFeatured: false,
        isRushLineVerified: false,
      })
    ).toBe(true);

    expect(
      isDnaOwnedEvent({
        title: 'Admin Created Showcase',
        host: 'Northeast Flag',
        source: 'admin_manual',
      })
    ).toBe(true);

    expect(
      isDnaOwnedEvent({
        title: 'Keiser University Prospect Camp',
        host: 'Keiser University',
        division: 'NAIA',
        source: 'director_submission',
        isDnaFeatured: false,
        isRushLineVerified: false,
      })
    ).toBe(false);
  });

  it('identifies official DNA/RushLine events via flags or organizer/host/source/title and pins them first in default sort', () => {
    expect(isOfficialRushlineEvent({ isDnaEvent: true, title: 'Spring Combine' })).toBe(true);
    expect(isOfficialRushlineEvent({ isRushlineHosted: true, title: 'Regional Showcase' })).toBe(true);
    expect(isOfficialRushlineEvent({ organizer: 'DNA Athletics', title: 'Jersey Clinic' })).toBe(true);
    expect(isOfficialRushlineEvent({ host: 'MCYFL Charities & DNA Flag Football', title: 'Clinic' })).toBe(true);
    expect(isOfficialRushlineEvent({ source: 'rushline_official', title: 'Prospect Day' })).toBe(true);
    expect(isOfficialRushlineEvent({ title: 'RushLine Verified Combine', host: 'Independent' })).toBe(true);
    expect(
      isOfficialRushlineEvent({
        title: 'Keiser University Prospect Day',
        host: 'Keiser University',
        organizer: 'Keiser Athletics',
        source: 'director_submission',
      })
    ).toBe(false);

    const unsorted = [
      { id: 'third-party-early', title: 'Early College Camp', host: 'State U', date: '2027-02-01' },
      { id: 'dna-later', title: 'DNA Flag Spring Combine', host: 'DNA Flag Football', date: '2027-05-10' },
      { id: 'rushline-mid', title: 'RushLine Showcase', host: 'RushLine', date: '2027-03-15' },
    ];
    const sorted = [...unsorted].sort(compareEventsOfficialFirst);
    expect(sorted.map((e) => e.id)).toEqual(['rushline-mid', 'dna-later', 'third-party-early']);
  });

  it('pre-populates form values and builds sanitized in-place update payloads', () => {
    const existing = {
      id: 'dna-1',
      title: 'MCYFL Charities & DNA Flag Football Clinic',
      host: 'MCYFL Charities & DNA Flag Football',
      categorySlug: 'combine_showcase',
      date: '2027-06-15',
      endDate: '2027-06-16',
      city: 'Succasunna',
      state: 'nj',
      format: '7v7',
      division: 'DNA Clinic',
      grades: 'Grades 3-12',
      cost: '$65',
      registrationUrl: 'https://www.dnaflagfootball.com/mcyfl',
      status: 'active',
      isDnaFeatured: true,
      isRushLineVerified: true,
      bannerUrl: 'https://cdn.example.com/banner.webp',
    };

    const form = eventToFormValues(existing);
    expect(form.title).toBe(existing.title);
    expect(form.host).toBe(existing.host);
    expect(form.state).toBe('NJ');
    expect(form.endDate).toBe('2027-06-16');
    expect(form.isVerified).toBe(true);
    expect(form.status).toBe('active');
    expect(form.bannerUrl).toBe('https://cdn.example.com/banner.webp');

    // Invalid URL returns inline validation error
    const invalid = buildAdminEventUpdatePayload({
      ...form,
      registrationUrl: 'javascript:alert(1)',
    });
    expect(invalid.error).toMatch(/valid https:\/\//i);

    // Clearing optional fields & unchecking isVerified updates cleanly in-place
    const { payload, error } = buildAdminEventUpdatePayload({
      ...form,
      title: 'MCYFL Updated Clinic',
      endDate: '',
      bannerUrl: '',
      format: '5v5',
      status: 'needs_review',
      isVerified: false,
    });
    expect(error).toBeUndefined();
    expect(payload.title).toBe('MCYFL Updated Clinic');
    expect(payload.endDate).toBe('');
    expect(payload.bannerUrl).toBe('');
    expect(payload.format).toBe('5v5');
    expect(payload.status).toBe('needs_review');
    expect(payload.isDnaFeatured).toBe(false);
    expect(payload.isRushLineVerified).toBe(false);
    expect(typeof payload.updatedAt).toBe('number');
  });

  it('never exposes VERCEL_DEPLOY_HOOK_URL in client-side source files', () => {
    const clientFiles = [
      '../src/pages/CampCalendar.jsx',
      '../src/components/EventCard.jsx',
      '../src/components/admin/AdminCampManager.jsx',
      '../src/utils/eventsHub.js',
    ];
    for (const rel of clientFiles) {
      const src = readFileSync(path.resolve(__dirname, rel), 'utf8');
      expect(src).not.toContain('VERCEL_DEPLOY_HOOK_URL');
    }
  });
});
