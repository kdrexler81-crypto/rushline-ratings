import { describe, it, expect } from 'vitest';
import { getHighlightEmbed } from '../src/utils/highlightEmbed.js';
import {
  POSITIVE_TIER_LABELS,
  getPositiveTierLabel,
  resolveAthleteRatingForDisplay,
} from '../src/utils/ratingBenchmarks.js';
import {
  VERIFIED_ONLY_SKILL_KEYS,
  VISIBLE_SELF_REPORTED_FIELDS,
  hasVisibleSelfReportedMetrics,
} from '../src/components/AthleteSubmittedMetricsSection.jsx';

describe('getHighlightEmbed — YouTube, Hudl, FieldLevel & strict HTTPS validation', () => {
  it('normalizes YouTube watch, youtu.be, shorts, embed, and iframe snippet URLs into https iframe embeds', () => {
    const urls = [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=12s',
      'https://youtu.be/dQw4w9WgXcQ',
      'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
      '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>',
    ];

    for (const url of urls) {
      const res = getHighlightEmbed(url);
      expect(res, `Expected valid YouTube embed for ${url}`).toMatchObject({
        type: 'iframe',
        platform: 'youtube',
        platformName: 'YouTube',
        label: 'YouTube Highlight',
        embedUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
        ctaLabel: 'Watch on YouTube',
      });
    }
  });

  it('normalizes Hudl video and embed/video URLs into https://www.hudl.com/embed/video/... iframes by default', () => {
    const watchRes = getHighlightEmbed('https://www.hudl.com/video/3/12345678/abcdef123456');
    expect(watchRes).toMatchObject({
      type: 'iframe',
      platform: 'hudl',
      platformName: 'Hudl',
      label: 'Hudl Highlight',
      embedUrl: 'https://www.hudl.com/embed/video/3/12345678/abcdef123456',
      ctaLabel: 'Watch on Hudl',
    });

    const embedRes = getHighlightEmbed('https://hudl.com/embed/video/3/12345678/abcdef123456');
    expect(embedRes).toMatchObject({
      type: 'iframe',
      platform: 'hudl',
      embedUrl: 'https://www.hudl.com/embed/video/3/12345678/abcdef123456',
    });
  });

  it('defaults FieldLevel highlight/profile URLs to inline iframe embeds with a Watch on FieldLevel secondary link', () => {
    const flUrl = 'https://www.fieldlevel.com/app/profile/harper.athlete/footballflag';
    const res = getHighlightEmbed(flUrl);
    expect(res).toMatchObject({
      type: 'iframe',
      platform: 'fieldlevel',
      platformName: 'FieldLevel',
      label: 'FieldLevel Highlight',
      embedUrl: flUrl,
      externalUrl: flUrl,
      ctaLabel: 'Watch on FieldLevel',
    });

    const apexRes = getHighlightEmbed('https://fieldlevel.com/app/profile/sample/flag');
    expect(apexRes?.type).toBe('iframe');
    expect(apexRes?.platform).toBe('fieldlevel');
    expect(apexRes?.embedUrl).toBe('https://fieldlevel.com/app/profile/sample/flag');

    // Bare root domain with no profile/video path is rejected
    expect(getHighlightEmbed('https://www.fieldlevel.com/')).toBeNull();
  });

  it('rejects javascript:, data:, http:, malformed URLs, path traversal, and non-matching hosts', () => {
    const rejected = [
      '',
      '   ',
      null,
      undefined,
      123,
      'not a url',
      'javascript:alert(1)',
      'JAVASCRIPT:alert(document.cookie)',
      'data:text/html,<script>alert(1)</script>',
      'http://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'http://www.hudl.com/video/3/12345/abc',
      'http://www.fieldlevel.com/app/profile/test',
      'https://evil-fieldlevel.com/app/profile/test',
      'https://fieldlevel.com.evil.com/app/profile/test',
      'https://www.hudl.com/video/3/../../etc/passwd',
      'https://www.hudl.com/video/3/%2e%2e/secret',
      'https://www.youtube.com/watch?v=short',
      'https://vimeo.com/123456789',
      'https://example.com/highlight',
    ];

    for (const bad of rejected) {
      expect(getHighlightEmbed(bad), `Expected rejection for ${String(bad)}`).toBeNull();
    }
  });
});

describe('Positive Tier Labels & Verified-Only Skill Metric Lock', () => {
  it('maps every numeric score strictly to Developing, Good, Excellent, or Elite with zero "Average" strings', () => {
    expect(POSITIVE_TIER_LABELS).toEqual(['Developing', 'Good', 'Excellent', 'Elite']);

    const samples = [1.0, 3.8, 4.5, 5.0, 5.4, 5.9, 6.0, 6.8, 7.4, 7.5, 8.2, 8.9, 9.0, 9.6, 10.0];
    for (const s of samples) {
      const label = getPositiveTierLabel(s);
      expect(POSITIVE_TIER_LABELS).toContain(label);
      expect(label).not.toMatch(/average|avg/i);
    }

    expect(getPositiveTierLabel(4.8)).toBe('Developing');
    expect(getPositiveTierLabel(6.5)).toBe('Good');
    expect(getPositiveTierLabel(8.1)).toBe('Excellent');
    expect(getPositiveTierLabel(9.2)).toBe('Elite');
    expect(getPositiveTierLabel(null)).toBeNull();
    expect(getPositiveTierLabel(0)).toBeNull();

    // Unverified mid-range athlete (where legacy dnaScore.getTierLabel would say "Average HS Varsity")
    const midUnverified = resolveAthleteRatingForDisplay({
      isVerified: false,
      primaryPos: 'ATH',
      grade: 10,
      selfReportedMetrics: { sprint: 5.95, shuttle: 5.25, lDrill: 8.32 },
    });
    expect(POSITIVE_TIER_LABELS).toContain(midUnverified.tier);
    expect(midUnverified.tier).not.toMatch(/average|avg/i);
    expect(midUnverified.divisionTierLabel).not.toMatch(/average|avg/i);
  });

  it('excludes catching, throwing, and flag from athlete-submitted UI fields and hides legacy athlete-provided skill percentages', () => {
    const visibleKeys = VISIBLE_SELF_REPORTED_FIELDS.map((f) => f.key);
    for (const lockedKey of ['catching', 'throwing', 'flag']) {
      expect(VERIFIED_ONLY_SKILL_KEYS.has(lockedKey)).toBe(true);
      expect(visibleKeys).not.toContain(lockedKey);
    }

    // Legacy self-reported doc containing only skill percentages -> hidden in UI
    expect(
      hasVisibleSelfReportedMetrics({
        selfReportedMetrics: { catching: 92, throwing: 85, flag: 80 },
      })
    ).toBe(false);

    // Self-reported doc containing timed/explosive metrics alongside legacy skill percentages -> visible (for non-skill metrics)
    expect(
      hasVisibleSelfReportedMetrics({
        selfReportedMetrics: { sprint: 5.35, catching: 92, flag: 80 },
      })
    ).toBe(true);
  });
});
