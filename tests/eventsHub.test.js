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
