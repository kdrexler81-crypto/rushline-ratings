import { describe, it, expect } from 'vitest';
import { getHighlightEmbed, normalizeHighlightUrlForSave } from '../src/utils/highlightEmbed.js';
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

describe('getHighlightEmbed — YouTube, Hudl, Google Drive, FieldLevel & strict HTTPS validation', () => {
  it('normalizes YouTube watch, youtu.be, shorts, live, embed, youtube-nocookie, and iframe snippet URLs into https iframe embeds', () => {
    const urls = [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/watch/?v=dQw4w9WgXcQ',
      'https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=12s',
      'https://youtu.be/dQw4w9WgXcQ',
      'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      'https://www.youtube.com/live/dQw4w9WgXcQ?si=abc123',
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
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

  it('strictly rewrites Hudl /video/, /embed/video/, and /v/ URLs to https://www.hudl.com/embed/video/... and returns type: link for Hudl profile URLs', () => {
    const watchRes = getHighlightEmbed('https://www.hudl.com/video/3/12345678/abcdef123456/');
    expect(watchRes).toMatchObject({
      type: 'iframe',
      platform: 'hudl',
      platformName: 'Hudl',
      label: 'Hudl Highlight',
      embedUrl: 'https://www.hudl.com/embed/video/3/12345678/abcdef123456',
      ctaLabel: 'Watch on Hudl',
    });
    expect(watchRes.embedUrl.startsWith('https://www.hudl.com/embed/video/')).toBe(true);
    expect(watchRes.embedUrl).not.toContain('hudl.com/video/');

    const mobileRes = getHighlightEmbed('https://m.hudl.com/video/3/12345678/abcdef123456');
    expect(mobileRes?.type).toBe('iframe');
    expect(mobileRes?.embedUrl).toBe('https://www.hudl.com/embed/video/3/12345678/abcdef123456');

    const embedRes = getHighlightEmbed('https://hudl.com/embed/video/3/12345678/abcdef123456');
    expect(embedRes).toMatchObject({
      type: 'iframe',
      platform: 'hudl',
      embedUrl: 'https://www.hudl.com/embed/video/3/12345678/abcdef123456',
    });

    const shortRes = getHighlightEmbed('https://www.hudl.com/v/2AbCdEf123');
    expect(shortRes).toMatchObject({
      type: 'iframe',
      platform: 'hudl',
      platformName: 'Hudl',
      embedUrl: 'https://www.hudl.com/embed/video/2AbCdEf123',
      ctaLabel: 'Watch on Hudl',
    });
    expect(shortRes.embedUrl.startsWith('https://www.hudl.com/embed/video/')).toBe(true);

    // Hudl profile URLs have no /embed/ endpoint — must return type: 'link' (never iframe)
    const profileUrl = 'https://www.hudl.com/profile/12345678/Jane-Doe';
    const profileRes = getHighlightEmbed(profileUrl);
    expect(profileRes).toMatchObject({
      type: 'link',
      platform: 'hudl',
      platformName: 'Hudl',
      embedUrl: null,
      externalUrl: profileUrl,
      ctaLabel: 'Watch on Hudl',
    });

    const profileHighlightsUrl = 'https://www.hudl.com/profile/12345678/Jane-Doe/highlights';
    const profileHighlightsRes = getHighlightEmbed(profileHighlightsUrl);
    expect(profileHighlightsRes).toMatchObject({
      type: 'link',
      platform: 'hudl',
      embedUrl: null,
      externalUrl: profileHighlightsUrl,
    });

    // Bare root Hudl domain with no path is still rejected
    expect(getHighlightEmbed('https://www.hudl.com/')).toBeNull();
  });

  it('normalizes Google Drive /file/d/{id}/(view|preview) (including ?usp=drivesdk / ?usp=sharing) and /open?id={id} into https iframe embeds', () => {
    const fileId = '1BYnU7F0WO52c0gwX63KUWfJJFxC4ZlMU';
    const expected = {
      type: 'iframe',
      platform: 'google_drive',
      platformName: 'Google Drive',
      label: 'Google Drive Highlight',
      embedUrl: `https://drive.google.com/file/d/${fileId}/preview`,
      externalUrl: `https://drive.google.com/file/d/${fileId}/view`,
      ctaLabel: 'Watch on Google Drive',
    };

    // Explicit reported athlete profile URL with ?usp=drivesdk
    const driveSdkRes = getHighlightEmbed(
      'https://drive.google.com/file/d/1BYnU7F0WO52c0gwX63KUWfJJFxC4ZlMU/preview?usp=drivesdk'
    );
    expect(driveSdkRes).toMatchObject(expected);

    const otherValidUrls = [
      `https://drive.google.com/file/d/${fileId}/view`,
      `https://drive.google.com/file/d/${fileId}/view?usp=sharing`,
      `https://drive.google.com/file/d/${fileId}/preview/`,
      `https://drive.google.com/open?id=${fileId}`,
      `<iframe src="https://drive.google.com/file/d/${fileId}/preview?usp=drivesdk" width="640" height="480"></iframe>`,
    ];

    for (const url of otherValidUrls) {
      expect(getHighlightEmbed(url), `Expected valid Google Drive embed for ${url}`).toMatchObject(expected);
    }

    expect(
      normalizeHighlightUrlForSave(
        `<iframe src="https://drive.google.com/file/d/${fileId}/preview?usp=drivesdk"></iframe>`
      )
    ).toBe(`https://drive.google.com/file/d/${fileId}/preview`);

    // Invalid Google Drive URLs / non-HTTPS / spoofed hosts must be rejected
    const invalidDriveUrls = [
      `http://drive.google.com/file/d/${fileId}/preview?usp=drivesdk`,
      'https://drive.google.com/',
      'https://drive.google.com/open',
      'https://drive.google.com/open?id=bad/id',
      'https://drive.google.com/drive/folders/1BYnU7F0WO52c0gwX63KUWfJJFxC4ZlMU',
      `https://evil-drive.google.com/file/d/${fileId}/preview`,
      `https://drive.google.com.evil.com/file/d/${fileId}/preview`,
    ];
    for (const bad of invalidDriveUrls) {
      expect(getHighlightEmbed(bad), `Expected rejection for ${bad}`).toBeNull();
    }
  });

  it('returns type: link fallback for FieldLevel highlight/profile/video URLs and rejects bare root domain', () => {
    const flProfileUrl = 'https://www.fieldlevel.com/app/profile/harper.athlete/footballflag';
    const res = getHighlightEmbed(flProfileUrl);
    expect(res).toMatchObject({
      type: 'link',
      platform: 'fieldlevel',
      platformName: 'FieldLevel',
      label: 'FieldLevel Highlight',
      embedUrl: null,
      externalUrl: flProfileUrl,
      ctaLabel: 'Watch on FieldLevel',
    });

    const flVideoUrl = 'https://www.fieldlevel.com/app/profile/harper.athlete/footballflag/videos/987654';
    const flVideoRes = getHighlightEmbed(flVideoUrl);
    expect(flVideoRes).toMatchObject({
      type: 'link',
      platform: 'fieldlevel',
      embedUrl: null,
      externalUrl: flVideoUrl,
    });

    const apexRes = getHighlightEmbed('https://fieldlevel.com/app/profile/sample/flag');
    expect(apexRes?.type).toBe('link');
    expect(apexRes?.platform).toBe('fieldlevel');
    expect(apexRes?.embedUrl).toBeNull();
    expect(apexRes?.externalUrl).toBe('https://fieldlevel.com/app/profile/sample/flag');

    // Bare root domain with no profile/video path is rejected
    expect(getHighlightEmbed('https://www.fieldlevel.com/')).toBeNull();
  });

  it('normalizes Instagram /reel/, /reels/, /p/, and iframe snippets into 9:16 inline embeds, falls back to type: link for Story Highlights & profiles, and rejects http:/spoofed hosts', () => {
    const reelUrls = [
      'https://www.instagram.com/reel/CxYz123AbCd/?igsh=MzRlODBiNWFlZA==',
      'https://instagram.com/reel/CxYz123AbCd/',
      'https://www.instagram.com/reels/CxYz123AbCd/?utm_source=ig_web_copy_link',
      '<iframe src="https://www.instagram.com/reel/CxYz123AbCd/embed/" width="320" height="568"></iframe>',
    ];
    for (const url of reelUrls) {
      expect(getHighlightEmbed(url), `Expected valid Instagram reel embed for ${url}`).toMatchObject({
        type: 'iframe',
        platform: 'instagram',
        platformName: 'Instagram',
        aspectRatio: '9:16',
        embedUrl: 'https://www.instagram.com/reel/CxYz123AbCd/embed/',
        externalUrl: 'https://www.instagram.com/reel/CxYz123AbCd/',
        ctaLabel: 'Watch on Instagram',
      });
    }

    const postRes = getHighlightEmbed('https://www.instagram.com/p/AbCdEf98765/?igsh=abc');
    expect(postRes).toMatchObject({
      type: 'iframe',
      platform: 'instagram',
      platformName: 'Instagram',
      aspectRatio: '9:16',
      embedUrl: 'https://www.instagram.com/p/AbCdEf98765/embed/',
      externalUrl: 'https://www.instagram.com/p/AbCdEf98765/',
      ctaLabel: 'Watch on Instagram',
    });

    expect(
      normalizeHighlightUrlForSave(
        '<iframe src="https://www.instagram.com/reel/CxYz123AbCd/embed/"></iframe>'
      )
    ).toBe('https://www.instagram.com/reel/CxYz123AbCd/embed/');

    // Non-embeddable Instagram URLs (Story Highlights & bare profile URLs) -> type: 'link' (never iframe)
    const storyHighlightUrl = 'https://www.instagram.com/stories/highlights/17987654321012345/';
    expect(getHighlightEmbed(storyHighlightUrl)).toMatchObject({
      type: 'link',
      platform: 'instagram',
      platformName: 'Instagram',
      aspectRatio: '9:16',
      embedUrl: null,
      externalUrl: storyHighlightUrl,
      ctaLabel: 'Watch on Instagram',
    });

    const profileUrl = 'https://www.instagram.com/athlete_flag_star/';
    expect(getHighlightEmbed(profileUrl)).toMatchObject({
      type: 'link',
      platform: 'instagram',
      platformName: 'Instagram',
      embedUrl: null,
      externalUrl: profileUrl,
      ctaLabel: 'Watch on Instagram',
    });

    // Reject bare root domain, http:, path traversal, and spoofed Instagram hosts
    const invalidInstagramUrls = [
      'https://www.instagram.com/',
      'http://www.instagram.com/reel/CxYz123AbCd/',
      'http://instagram.com/p/AbCdEf98765/',
      'https://evil-instagram.com/reel/CxYz123AbCd/',
      'https://instagram.com.evil.com/reel/CxYz123AbCd/',
      'https://www.instagram.com/reel/../../etc/passwd',
      '<iframe src="http://www.instagram.com/reel/CxYz123AbCd/embed/"></iframe>',
    ];
    for (const bad of invalidInstagramUrls) {
      expect(getHighlightEmbed(bad), `Expected null for ${bad}`).toBeNull();
    }
  });

  it('safely extracts raw <iframe> embed snippets from Hudl, YouTube, and Google Drive while rejecting unsafe/non-allowlisted iframes', () => {
    const hudlIframe =
      `<iframe src='https://www.hudl.com/embed/video/3/12345678/abcdef123456' width='640' height='360' frameborder='0' allowfullscreen></iframe>`;
    expect(getHighlightEmbed(hudlIframe)).toMatchObject({
      type: 'iframe',
      platform: 'hudl',
      platformName: 'Hudl',
      embedUrl: 'https://www.hudl.com/embed/video/3/12345678/abcdef123456',
      ctaLabel: 'Watch on Hudl',
    });
    expect(normalizeHighlightUrlForSave(hudlIframe)).toBe(
      'https://www.hudl.com/embed/video/3/12345678/abcdef123456'
    );

    const ytIframe =
      `<iframe width="560" height="315" src="https://www.youtube.com/embed/dQw4w9WgXcQ?si=abc123&amp;rel=0" title="YouTube video player" frameborder="0" allowfullscreen></iframe>`;
    expect(getHighlightEmbed(ytIframe)).toMatchObject({
      type: 'iframe',
      platform: 'youtube',
      platformName: 'YouTube',
      embedUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
      ctaLabel: 'Watch on YouTube',
    });
    expect(normalizeHighlightUrlForSave(ytIframe)).toBe(
      'https://www.youtube.com/embed/dQw4w9WgXcQ'
    );

    const driveIframe =
      `<iframe src="https://drive.google.com/file/d/1BYnU7F0WO52c0gwX63KUWfJJFxC4ZlMU/preview" width="640" height="480" allow="autoplay"></iframe>`;
    expect(getHighlightEmbed(driveIframe)).toMatchObject({
      type: 'iframe',
      platform: 'google_drive',
      platformName: 'Google Drive',
      embedUrl: 'https://drive.google.com/file/d/1BYnU7F0WO52c0gwX63KUWfJJFxC4ZlMU/preview',
      externalUrl: 'https://drive.google.com/file/d/1BYnU7F0WO52c0gwX63KUWfJJFxC4ZlMU/view',
      ctaLabel: 'Watch on Google Drive',
    });
    expect(normalizeHighlightUrlForSave(driveIframe)).toBe(
      'https://drive.google.com/file/d/1BYnU7F0WO52c0gwX63KUWfJJFxC4ZlMU/preview'
    );

    // Unsafe / non-allowlisted <iframe> snippets must strictly return null
    const badIframes = [
      `<iframe src="https://evil.com/embed/video/123"></iframe>`,
      `<iframe src="http://www.hudl.com/embed/video/3/12345678/abcdef123456"></iframe>`,
      `<iframe src="http://www.youtube.com/embed/dQw4w9WgXcQ"></iframe>`,
      `<iframe src="http://drive.google.com/file/d/1BYnU7F0WO52c0gwX63KUWfJJFxC4ZlMU/preview"></iframe>`,
      `<iframe src="javascript:alert(1)"></iframe>`,
      `<iframe src="data:text/html,<script>alert(1)</script>"></iframe>`,
      `<iframe width="640" height="360"></iframe>`,
    ];
    for (const bad of badIframes) {
      expect(getHighlightEmbed(bad), `Expected null for ${bad}`).toBeNull();
    }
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
