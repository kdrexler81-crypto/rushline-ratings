import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';

const isBenignExternalResourceError = (msg) => {
  const text = msg.text();
  const url = msg.location()?.url || '';

  // CollegeLogo intentionally probes Google's favicon service (which redirects to gstatic faviconV2)
  // for guessed .edu domains and falls back via img onError to an initials crest on 404.
  if (/(google\.com\/s2\/favicons|gstatic\.com\/faviconV2)/i.test(url) && /404/.test(text)) {
    return true;
  }

  // Vercel Analytics script path does not exist on local Vite preview server
  if (url.includes('/_vercel/insights') || /_vercel\/insights/i.test(text)) {
    return true;
  }

  return false;
};

test.describe('RushLine Ratings — Production Build QC Gate', () => {
  test('zero runtime or bundling errors and no raw JSX rendered as text', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];

    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isBenignExternalResourceError(msg)) {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${msg.text()}${loc}`);
      }
    });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/RushLine Ratings/i).first()).toBeVisible();
    await expect(page.getByTestId('live-on-rushline-band')).toBeVisible();

    // Confirm full leaderboard hydrates cleanly on /leaderboard
    await page.goto('/leaderboard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /Top Performers/i }).first()).toBeVisible();
    await expect(page.getByText('#1', { exact: true }).first()).toBeVisible({ timeout: 15000 });

    const bodyText = await page.evaluate(() => document.body.innerText || '');
    expect(bodyText).not.toMatch(/className=|onClick=\{|<div\b|<\/div>|export default/);

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('Firestore leaderboard hydrates with active athletes (> 0 rows)', async ({ page }) => {
    const rawPlayerReadRequests = [];
    page.on('request', (req) => {
      const url = req.url();
      if (/\/public\/data\/players\b/i.test(url)) {
        rawPlayerReadRequests.push(url);
      }
    });

    await page.goto('/leaderboard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByRole('heading', { name: /Top Performers/i })).toBeVisible();

    // Wait up to 15s for sanitized public_leaderboard/preview hydration
    await expect(page.getByText('#1', { exact: true }).first()).toBeVisible({ timeout: 15000 });

    const pageText = await page.evaluate(() => document.body.innerText || '');
    expect(pageText).not.toContain('0 Active Athletes');
    expect(pageText).not.toContain('0 high school prospects');
    expect(pageText).not.toContain('No matching prospects found.');

    const headerStats = page.getByTestId('leaderboard-header-stats');
    await expect(headerStats).toBeVisible();
    await expect(headerStats).toContainText(/[1-9]\d*\s*Active Athletes/i);

    const previewRows = page.getByTestId('leaderboard-preview-row');
    const previewCount = await previewRows.count();
    expect(previewCount).toBeGreaterThan(0);
    expect(previewCount).toBeLessThanOrEqual(25);
    await expect(page.getByTestId('locked-metric-cell').first()).toBeVisible();

    const signupGate = page.getByTestId('leaderboard-signup-gate');
    await expect(signupGate).toBeVisible();
    await expect(signupGate).toContainText(/Create a free account/i);

    expect(
      rawPlayerReadRequests,
      `Logged-out leaderboard must not query raw players collection: ${rawPlayerReadRequests.join(', ')}`
    ).toEqual([]);
  });

  test('public profile displays basic metrics & avatar while gating verified/advanced metrics', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isBenignExternalResourceError(msg)) {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${msg.text()}${loc}`);
      }
    });

    await page.goto('/leaderboard', { waitUntil: 'domcontentloaded' });

    const previewRows = page.getByTestId('leaderboard-preview-row');
    const firstRankRow = previewRows.first();
    await expect(firstRankRow).toBeVisible({ timeout: 15000 });
    // Landing page leaderboard verified rows render compact verified-badge.webp shield (never Athlete Submitted)
    const rowCount = await previewRows.count();
    expect(rowCount).toBe(5);
    for (let i = 0; i < rowCount; i++) {
      const row = previewRows.nth(i);
      const rowShield = row.locator('img[src="/images/brand/verified-badge.webp"][alt="RushLine Verified"]');
      await expect(rowShield, `Missing verified-badge.webp on leaderboard row ${i + 1}`).toBeVisible();
      await expect
        .poll(async () => rowShield.evaluate((node) => node.complete && node.naturalWidth > 0), {
          timeout: 10000,
          message: `Leaderboard row ${i + 1} verified-badge.webp failed to load`,
        })
        .toBe(true);
      const box = await rowShield.boundingBox();
      expect(box && box.width > 0 && box.height > 0 && box.height <= 40).toBe(true);
      if (i === 0) {
        console.log(`[Leaderboard Row Shield] rendered=${Math.round(box.width)}x${Math.round(box.height)}px`);
      }
      await expect(row).not.toContainText(/Athlete Submitted/i);
    }
    await firstRankRow.click();

    await expect(page).toHaveURL(/\/player\//);

    // Basic metrics, name, verified-badge.webp shield next to headshot, and profile picture must render without login
    const athleteHeading = page.locator('h1').first();
    await expect(athleteHeading).toBeVisible({ timeout: 10000 });
    const athleteName = (await athleteHeading.textContent())?.trim() || '';
    expect(athleteName.length).toBeGreaterThan(1);

    const avatarImg = page.locator(`img[alt="${athleteName}"]`).first();
    await expect(avatarImg).toBeVisible();
    await expect(page.getByTestId('verification-badge-verified').first()).toBeVisible();
    await expect(page.getByTestId('verification-badge-unverified')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText(/Athlete Submitted/i);

    const shieldBadge = page
      .locator('img[src="/images/brand/verified-badge.webp"][alt="RushLine Verified"]')
      .first();
    await expect(shieldBadge).toBeVisible();
    const avatarBox = await avatarImg.boundingBox();
    const shieldBox = await shieldBadge.boundingBox();
    expect(avatarBox && shieldBox && shieldBox.width > 0 && shieldBox.height >= 44).toBe(true);
    // Shield sits cleanly next to the athlete's profile picture (horizontally adjacent, vertically aligned)
    expect(shieldBox.x).toBeGreaterThanOrEqual(avatarBox.x + avatarBox.width - 4);
    expect(Math.abs(shieldBox.y - avatarBox.y)).toBeLessThanOrEqual(60);
    await expect
      .poll(async () => shieldBadge.evaluate((node) => node.complete && node.naturalWidth > 0), {
        timeout: 10000,
        message: 'Verified profile badge verified-badge.webp failed to load with naturalWidth > 0',
      })
      .toBe(true);
    console.log(
      `[Verified Profile Shield] avatar=${Math.round(avatarBox.width)}x${Math.round(
        avatarBox.height
      )}px | shield=${Math.round(shieldBox.width)}x${Math.round(shieldBox.height)}px`
    );

    await expect(page.getByText(/RushLine Score|MS Grade/i).first()).toBeVisible();
    const desktopTierText = (await page.getByTestId('profile-header-tier-label').innerText()).trim();
    expect(desktopTierText).not.toMatch(/Average High School Player|Average HS Varsity|Average Middle Schooler/i);
    expect(['Developing', 'Good', 'Excellent', 'Elite', 'Attend a camp to verify']).toContain(desktopTierText);

    // Primary Action Bar directly below header: Share button prominent (>= 48px, high-contrast outline), owner-only Customize/Auto-Fill hidden from public visitors
    const actionBar = page.getByTestId('profile-primary-action-bar');
    await expect(actionBar).toBeVisible();
    const shareBtn = page.getByTestId('profile-action-share');
    await expect(shareBtn).toBeVisible();
    await expect(shareBtn).toContainText(/^Share$/);
    await expect(page.getByTestId('profile-action-customize')).toHaveCount(0);
    await expect(page.getByTestId('profile-action-autofill')).toHaveCount(0);
    const [headingBox, shareBox] = await Promise.all([
      athleteHeading.boundingBox(),
      shareBtn.boundingBox(),
    ]);
    expect(headingBox && shareBox).toBeTruthy();
    expect(shareBox.y).toBeGreaterThan(headingBox.y);
    expect(shareBox.height).toBeGreaterThanOrEqual(48);
    const shareStyles = await shareBtn.evaluate((el) => {
      const cs = getComputedStyle(el);
      return {
        bg: cs.backgroundColor,
        color: cs.color,
        borderColor: cs.borderTopColor,
        borderWidth: cs.borderTopWidth,
      };
    });
    expect(shareStyles.bg).toBe('rgb(255, 255, 255)');
    expect(shareStyles.color).toBe('rgb(10, 25, 47)');
    expect(shareStyles.borderColor).toBe('rgb(10, 25, 47)');
    expect(shareStyles.borderWidth).toBe('2px');

    // Verified data and advanced metrics must remain gated / blurred
    await expect(page.getByText(/Verified Metrics & Contact Locked/i)).toBeVisible();
    const gatedWrapper = page.locator('.pointer-events-none.opacity-50').first();
    await expect(gatedWrapper).toBeVisible();
    const filterValue = await gatedWrapper.evaluate((el) => getComputedStyle(el).filter || el.style.filter || '');
    expect(filterValue).toMatch(/blur/i);

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('Live News Wire removes hardcoded fallback stories and renders approved Firestore news cleanly', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    const livePulseBand = page.getByTestId('live-on-rushline-band');
    await livePulseBand.scrollIntoViewIfNeeded();
    await expect(livePulseBand.getByRole('heading', { name: /Live News Wire/i })).toBeVisible();

    // Wait for Live News Wire to finish loading approved Firestore news items
    await expect(livePulseBand.getByText(/Loading latest updates/i)).toBeHidden({ timeout: 15000 });

    const newsSectionText = await livePulseBand.innerText();

    // Hardcoded fallback headlines must never appear
    expect(newsSectionText).not.toContain('Flag Football Officially Added to the 2028 LA Olympic Games');
    expect(newsSectionText).not.toContain("NAIA Announces Continued Expansion of Women's Flag Football Programs");

    // Compact News Wire on / renders strictly <= 3 compact rows with exact GLOBAL/COLLEGE/INDUSTRY badges & MM/DD/YYYY dates
    const newsItems = livePulseBand.getByTestId('news-wire-item');
    const itemCount = await newsItems.count();
    expect(itemCount).toBeLessThanOrEqual(3);
    if (itemCount > 0) {
      for (let i = 0; i < itemCount; i += 1) {
        const item = newsItems.nth(i);
        const catText = (await item.getByTestId('news-wire-category').innerText()).trim();
        expect(['GLOBAL', 'COLLEGE', 'INDUSTRY']).toContain(catText);
        const dateEl = item.getByTestId('news-wire-date');
        if ((await dateEl.count()) > 0) {
          expect((await dateEl.innerText()).trim()).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
        }
      }
    } else {
      expect(newsSectionText).toContain('No approved news articles yet.');
    }
  });

  test('no duplicate navigation tabs or duplicate SocialBioToolkit checklists in DOM', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('header')).toBeVisible();

    // Verify desktop navigation buttons contain no duplicate labels (e.g. duplicate Compare tabs)
    const navLabels = await page.locator('header nav button').allInnerTexts();
    const normalized = navLabels.map((t) => t.trim().toLowerCase()).filter(Boolean);
    expect(new Set(normalized).size, `Duplicate header nav tabs found: ${normalized.join(', ')}`).toBe(
      normalized.length
    );

    // Confirm no duplicate Compare tabs or duplicate SocialBioToolkit checklists rendered
    expect(await page.getByRole('button', { name: /^compare$/i }).count()).toBeLessThanOrEqual(1);
    expect(await page.getByText(/10-Second Readiness Checklist/i).count()).toBeLessThanOrEqual(1);
    expect(await page.getByText(/Recruiting Bio & Social Readiness/i).count()).toBeLessThanOrEqual(1);
  });

  test('mobile viewport (390x844) has zero horizontal overflow on home, college directory, and public profile', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    for (const route of ['/', '/leaderboard', '/colleges']) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(600);

      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        scrollWidth,
        `Horizontal overflow on ${route}: scrollWidth=${scrollWidth}, clientWidth=${clientWidth}`
      ).toBeLessThanOrEqual(clientWidth);
    }

    // Also verify mobile overflow on a hydrated public athlete profile
    await page.goto('/leaderboard', { waitUntil: 'domcontentloaded' });
    const firstRankRow = page.getByText('#1', { exact: true }).first();
    await expect(firstRankRow).toBeVisible({ timeout: 15000 });
    await firstRankRow.click();
    await expect(page).toHaveURL(/\/player\//);
    await expect(page.locator('h1').first()).toBeVisible({ timeout: 10000 });
    const mobileShareBtn = page.getByTestId('profile-action-share');
    await expect(mobileShareBtn).toBeVisible();
    await expect(mobileShareBtn).toContainText(/^Share$/);
    await expect(page.getByTestId('profile-action-customize')).toHaveCount(0);
    await expect(page.getByTestId('profile-action-autofill')).toHaveCount(0);
    const mobileShareBox = await mobileShareBtn.boundingBox();
    expect(mobileShareBox && mobileShareBox.height >= 48).toBe(true);

    // Mobile RushLine Score & Rank headers must render cleanly without truncating ("RUSHLINE S...", "NATIONAL ...") or "Average" tier copy
    const mobileScoreLabel = page.getByTestId('profile-header-score-label');
    const mobileNatLabel = page.getByTestId('profile-national-rank-label');
    const mobileStateLabel = page.getByTestId('profile-state-rank-label');
    const mobileTierLabel = page.getByTestId('profile-header-tier-label');
    await expect(mobileScoreLabel).toBeVisible();
    await expect(mobileNatLabel).toBeVisible();
    await expect(mobileStateLabel).toBeVisible();
    await expect(mobileTierLabel).toBeVisible();

    const tierText = (await mobileTierLabel.innerText()).trim();
    expect(tierText).not.toMatch(/Average High School Player|Average HS Varsity|Average Middle Schooler/i);
    expect(['Developing', 'Good', 'Excellent', 'Elite', 'Attend a camp to verify']).toContain(tierText);

    for (const [name, locator] of [
      ['RushLine Score label', mobileScoreLabel],
      ['National Rank label', mobileNatLabel],
      ['State Rank label', mobileStateLabel],
    ]) {
      const dims = await locator.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return {
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          left: rect.left,
          right: rect.right,
          innerWidth: window.innerWidth,
        };
      });
      expect(dims.scrollWidth, `${name} truncated on 390x844`).toBeLessThanOrEqual(dims.clientWidth + 1);
      expect(dims.left, `${name} clipped left on 390x844`).toBeGreaterThanOrEqual(0);
      expect(dims.right, `${name} clipped right on 390x844`).toBeLessThanOrEqual(dims.innerWidth + 1);
    }

    const profileMetrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(
      profileMetrics.scrollWidth,
      `Horizontal overflow on public profile: scrollWidth=${profileMetrics.scrollWidth}, clientWidth=${profileMetrics.clientWidth}`
    ).toBeLessThanOrEqual(profileMetrics.clientWidth);
  });

  test('Option A 5-item nav renders without Roster, dropdown works, and legacy routes redirect', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const desktopNav = page.locator('header nav');
    await expect(desktopNav).toBeVisible();

    const navLabels = (await desktopNav.locator('button').allInnerTexts()).map((t) =>
      t.replace(/\s+/g, ' ').trim()
    );
    expect(navLabels).toEqual([
      'Leaderboard',
      'College Directory',
      'Events',
      'Families & Athletes',
      'For Recruiters',
    ]);
    expect(navLabels.some((label) => /roster/i.test(label))).toBe(false);

    // Open Families & Athletes dropdown and verify Escape dismissal
    const familiesBtn = desktopNav.getByRole('button', { name: /Families & Athletes/i });
    await familiesBtn.click();
    const dropdownMenu = page.locator('#families-athletes-menu');
    await expect(dropdownMenu).toBeVisible();
    await expect(dropdownMenu.getByRole('menuitem', { name: /For Athletes/i })).toBeVisible();
    await expect(dropdownMenu.getByRole('menuitem', { name: /For Parents/i })).toBeVisible();
    await expect(dropdownMenu.getByRole('menuitem', { name: /4-Year Recruiting Timeline/i })).toBeVisible();
    await expect(dropdownMenu.getByRole('menuitem', { name: /Recruiting Film Guide/i })).toBeVisible();
    await expect(dropdownMenu.getByRole('menuitem', { name: /NCAA \/ NAIA \/ NJCAA Eligibility/i })).toBeVisible();
    await expect(dropdownMenu.getByRole('menuitem', { name: /Verification Standards/i })).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(dropdownMenu).toBeHidden();

    // Reopen and navigate to /for-parents
    await familiesBtn.click();
    await dropdownMenu.getByRole('menuitem', { name: /For Parents/i }).click();
    await expect(page).toHaveURL(/\/for-parents$/);
    await expect(page.locator('h1').first()).toBeVisible();

    // Click Leaderboard in desktop sticky header -> navigates directly to /leaderboard and renders heading & rows
    await desktopNav.getByTestId('desktop-nav-leaderboard').click();
    await expect(page).toHaveURL(/\/leaderboard$/);
    await expect(page.getByRole('heading', { name: /Top Performers/i })).toBeVisible();
    await expect(page.getByTestId('leaderboard-preview-row').first()).toBeVisible({ timeout: 15000 });
    const desktopLeaderboardOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(desktopLeaderboardOverflow.scrollWidth).toBeLessThanOrEqual(desktopLeaderboardOverflow.innerWidth);

    // Click Leaderboard inside mobile MENU drawer (390x844) -> closes drawer, scrolls to top, navigates to /leaderboard
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => window.scrollTo(0, 500));
    await page.getByRole('button', { name: /Open navigation menu/i }).click();
    const mobileDrawer = page.getByRole('dialog', { name: /Site navigation/i });
    await expect(mobileDrawer).toBeVisible();
    await mobileDrawer.getByTestId('mobile-nav-leaderboard').click();
    await expect(mobileDrawer).toBeHidden();
    await expect(page).toHaveURL(/\/leaderboard$/);
    await expect(page.getByRole('heading', { name: /Top Performers/i })).toBeVisible();
    await expect(page.getByTestId('leaderboard-preview-row').first()).toBeVisible({ timeout: 15000 });
    const mobileLeaderboardCheck = await page.evaluate(() => ({
      scrollY: window.scrollY,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(mobileLeaderboardCheck.scrollY).toBeLessThanOrEqual(5);
    expect(mobileLeaderboardCheck.scrollWidth).toBeLessThanOrEqual(mobileLeaderboardCheck.innerWidth);

    // Verify SPA redirects for /camps -> /events and /roster -> /leaderboard
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/camps', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/events$/);

    await page.goto('/roster', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/leaderboard$/);
  });

  test('role hubs and 4 recruiting guides load with zero console errors and zero mobile overflow (390x844)', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isBenignExternalResourceError(msg)) {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${msg.text()}${loc}`);
      }
    });

    await page.setViewportSize({ width: 390, height: 844 });

    const routes = [
      '/for-athletes',
      '/for-parents',
      '/for-recruiters',
      '/guides/recruiting-timeline',
      '/guides/film-guide',
      '/guides/eligibility',
      '/guides/verification-standards',
    ];

    for (const route of routes) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('h1').first()).toBeVisible();

      const meta = await page.evaluate(() => ({
        title: document.title,
        description: document.querySelector('meta[name="description"]')?.getAttribute('content') || '',
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));

      expect(meta.title.length, `Missing document.title on ${route}`).toBeGreaterThan(10);
      expect(meta.description.length, `Missing meta description on ${route}`).toBeGreaterThan(20);
      expect(
        meta.scrollWidth,
        `Horizontal overflow on ${route}: scrollWidth=${meta.scrollWidth}, clientWidth=${meta.clientWidth}`
      ).toBeLessThanOrEqual(meta.clientWidth);
    }

    // Verify mobile drawer + expandable Families & Athletes accordion + Escape dismissal
    await page.getByRole('button', { name: /Open navigation menu/i }).click();
    const drawer = page.getByRole('dialog', { name: /Site navigation/i });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('button', { name: /Roster/i })).toHaveCount(0);

    const accordionBtn = drawer.getByRole('button', { name: /Families & Athletes/i });
    await accordionBtn.click();
    await expect(drawer.getByRole('button', { name: /For Athletes/i })).toBeVisible();
    await expect(drawer.getByRole('button', { name: /4-Year Recruiting Timeline/i })).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('Advisory Council section renders on /for-parents and /for-recruiters (removed from homepage)', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('advisory-council-section')).toHaveCount(0);
    await expect(page.getByText(/Founding College Coach Advisory Council/i)).toHaveCount(0);

    for (const route of ['/for-parents', '/for-recruiters']) {
      await page.goto(route, { waitUntil: 'domcontentloaded' });
      const council = page.getByTestId('advisory-council-section');
      await expect(council, `Advisory Council missing on ${route}`).toBeVisible();
      await expect(council.getByText(/Founding Council Seat 01/i)).toBeVisible();
    }
  });

  test('role hub visuals and screenshots load cleanly with zero broken images and zero 390x844 overflow', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isBenignExternalResourceError(msg)) {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${msg.text()}${loc}`);
      }
    });

    const hubExpectations = [
      {
        route: '/for-athletes',
        expectedVisuals: [
          'hub-visual-athlete-profile',
          'hub-visual-scoring-weights',
          'hub-visual-athlete-email-coaches',
          'hub-visual-athlete-college-directory',
          'hub-visual-athlete-analytics',
          'hub-visual-athlete-roadmap',
          'hub-visual-athlete-social-toolkit',
          'hub-visual-athlete-events',
        ],
        minImages: 7,
      },
      {
        route: '/for-parents',
        expectedVisuals: [
          'hub-visual-parent-public-gated',
          'hub-visual-parent-coach-unlocked',
          'hub-visual-parent-compliance-inbox',
          'hub-visual-parent-email-coaches',
          'hub-visual-parent-college-directory',
          'hub-visual-parent-events',
          'hub-visual-four-year-timeline',
        ],
        minImages: 6,
      },
      {
        route: '/for-recruiters',
        expectedVisuals: ['hub-visual-recruiter-leaderboard', 'hub-visual-recruiter-compliance-inbox'],
        minImages: 2,
      },
    ];

    await page.setViewportSize({ width: 390, height: 844 });

    for (const hub of hubExpectations) {
      await page.goto(hub.route, { waitUntil: 'domcontentloaded' });

      const allHubVisuals = page.locator('[data-testid^="hub-visual-"]');
      await expect(allHubVisuals).toHaveCount(hub.expectedVisuals.length);

      for (const testId of hub.expectedVisuals) {
        const el = page.getByTestId(testId);
        await el.scrollIntoViewIfNeeded();
        await expect(el, `Visual ${testId} not visible on ${hub.route}`).toBeVisible();
      }

      const imgs = page.locator('[data-testid^="hub-visual-"] img');
      const imgCount = await imgs.count();
      expect(imgCount, `Expected at least ${hub.minImages} screenshots on ${hub.route}`).toBeGreaterThanOrEqual(
        hub.minImages
      );

      for (let i = 0; i < imgCount; i++) {
        const img = imgs.nth(i);
        await img.scrollIntoViewIfNeeded();
        await expect
          .poll(
            async () =>
              img.evaluate((node) => node.complete && node.naturalWidth > 0),
            {
              timeout: 10000,
              message: `Broken image at index ${i} on ${hub.route}`,
            }
          )
          .toBe(true);
      }

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Horizontal overflow on ${hub.route}: scrollWidth=${overflow.scrollWidth}, innerWidth=${overflow.innerWidth}`
      ).toBeLessThanOrEqual(overflow.innerWidth);
    }

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('recruiting guide visuals render cleanly with zero console errors and zero 390x844 overflow', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isBenignExternalResourceError(msg)) {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${msg.text()}${loc}`);
      }
    });

    const guideExpectations = [
      {
        route: '/guides/recruiting-timeline',
        expectedVisuals: [
          'guide-visual-four-year-overview',
          'guide-visual-timeline-roadmap',
          'guide-visual-timeline-email-coaches',
          'guide-visual-timeline-events',
          'guide-visual-timeline-analytics',
          'guide-visual-recruiting-tracks-matrix',
        ],
        minImages: 4,
        minSvgs: 0,
      },
      {
        route: '/guides/film-guide',
        expectedVisuals: [
          'guide-visual-highlight-reel-anatomy',
          'guide-visual-film-camera-angles',
          'guide-visual-camera-examples',
          'guide-visual-film-profile',
          'guide-visual-film-email-coaches',
          'guide-visual-film-social-toolkit',
        ],
        minImages: 7,
        minSvgs: 1,
        cameraExampleImages: 4,
      },
      {
        route: '/guides/eligibility',
        expectedVisuals: [
          'guide-visual-account-picker',
          'guide-visual-division-comparison',
          'guide-visual-eligibility-college-directory',
          'guide-visual-registration-checklist',
          'guide-visual-clearinghouse-milestones',
          'guide-visual-eligibility-profile-academics',
          'guide-visual-eligibility-compliance-inbox',
        ],
        minImages: 3,
        minSvgs: 0,
        officialResourcesMinLinks: 6,
      },
      {
        route: '/guides/verification-standards',
        expectedVisuals: [
          'guide-visual-scoring-weights',
          'guide-visual-verification-leaderboard',
          'guide-visual-laser-verification',
          'guide-visual-verification-profile-metrics',
          'guide-visual-verification-events',
        ],
        minImages: 3,
        minSvgs: 1,
      },
    ];

    await page.setViewportSize({ width: 390, height: 844 });

    for (const guide of guideExpectations) {
      await page.goto(guide.route, { waitUntil: 'domcontentloaded' });
      await expect(page.locator('h1').first()).toBeVisible();

      const allGuideVisuals = page.locator('[data-testid^="guide-visual-"]');
      await expect(allGuideVisuals).toHaveCount(guide.expectedVisuals.length);

      for (const testId of guide.expectedVisuals) {
        const el = page.getByTestId(testId);
        await el.scrollIntoViewIfNeeded();
        await expect(el, `Visual ${testId} not visible on ${guide.route}`).toBeVisible();
      }

      if (guide.minImages > 0) {
        const allGuideImgs = page.locator('[data-testid^="guide-visual-"] img');
        const totalGuideImgs = await allGuideImgs.count();
        expect(
          totalGuideImgs,
          `Expected at least ${guide.minImages} images on ${guide.route}`
        ).toBeGreaterThanOrEqual(guide.minImages);

        for (let i = 0; i < totalGuideImgs; i++) {
          const img = allGuideImgs.nth(i);
          await img.scrollIntoViewIfNeeded();
          await expect
            .poll(
              async () =>
                img.evaluate((node) => node.complete && node.naturalWidth > 0),
              {
                timeout: 10000,
                message: `Broken feature/guide image at index ${i} on ${guide.route}`,
              }
            )
            .toBe(true);
        }
      }

      if (guide.minSvgs > 0) {
        const diagramSvgs = page.locator('[data-testid^="guide-visual-"] svg[role="img"]');
        expect(await diagramSvgs.count()).toBeGreaterThanOrEqual(guide.minSvgs);
        for (let i = 0; i < (await diagramSvgs.count()); i++) {
          const svg = diagramSvgs.nth(i);
          await expect(svg).toBeVisible();
          const ariaLabel = await svg.getAttribute('aria-label');
          expect((ariaLabel || '').length).toBeGreaterThan(10);
          await expect(svg.locator('title')).toHaveCount(1);
        }
      }

      if (guide.cameraExampleImages) {
        const exampleContainer = page.getByTestId('guide-visual-camera-examples');
        await exampleContainer.scrollIntoViewIfNeeded();
        await expect(exampleContainer).toBeVisible();

        await expect(
          exampleContainer.getByText('COACH-READY CAMERA ANGLES (RECOMMENDED)', { exact: true })
        ).toBeVisible();
        await expect(
          exampleContainer.getByText('SKIP-WORTHY CAMERA ANGLES (AVOID)', { exact: true })
        ).toBeVisible();

        const cards = exampleContainer.getByTestId('camera-angle-card');
        await expect(cards).toHaveCount(guide.cameraExampleImages);
        await expect(exampleContainer.getByRole('heading', { name: 'Elevated Midfield / Press Box' })).toBeVisible();
        await expect(exampleContainer.getByRole('heading', { name: 'High End-Zone Angle' })).toBeVisible();
        await expect(exampleContainer.getByRole('heading', { name: 'Ground-Level Tight Zoom' })).toBeVisible();
        await expect(exampleContainer.getByRole('heading', { name: 'Behind-the-Bench Obstructed' })).toBeVisible();

        const imgs = exampleContainer.locator('img');
        const imgCount = await imgs.count();
        expect(
          imgCount,
          `Expected ${guide.cameraExampleImages} camera example images on ${guide.route}`
        ).toBe(guide.cameraExampleImages);

        for (let i = 0; i < imgCount; i++) {
          const img = imgs.nth(i);
          await img.scrollIntoViewIfNeeded();
          await expect
            .poll(
              async () =>
                img.evaluate((node) => node.complete && node.naturalWidth > 0),
              {
                timeout: 10000,
                message: `Broken camera example image at index ${i} on ${guide.route}`,
              }
            )
            .toBe(true);
        }
      }

      if (guide.officialResourcesMinLinks) {
        const resourcesBox = page.getByTestId('guide-official-resources');
        await resourcesBox.scrollIntoViewIfNeeded();
        await expect(resourcesBox).toBeVisible();

        const externalLinks = resourcesBox.locator('a[href]');
        const linkCount = await externalLinks.count();
        expect(
          linkCount,
          `Expected at least ${guide.officialResourcesMinLinks} official links on ${guide.route}`
        ).toBeGreaterThanOrEqual(guide.officialResourcesMinLinks);

        for (let i = 0; i < linkCount; i++) {
          const link = externalLinks.nth(i);
          const href = (await link.getAttribute('href')) || '';
          const rel = (await link.getAttribute('rel')) || '';
          expect(href, `Non-HTTPS official link at index ${i}: ${href}`).toMatch(/^https:\/\//);
          expect(rel, `Missing noopener on official link at index ${i}: ${href}`).toMatch(/\bnoopener\b/);
        }
      }

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Horizontal overflow on ${guide.route}: scrollWidth=${overflow.scrollWidth}, innerWidth=${overflow.innerWidth}`
      ).toBeLessThanOrEqual(overflow.innerWidth);
    }

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('embedded platform feature showcase CTAs route cleanly across all 6 hubs & guides without auth', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isBenignExternalResourceError(msg)) {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${msg.text()}${loc}`);
      }
    });

    const ctaChecks = [
      {
        route: '/for-athletes',
        visualId: 'hub-visual-athlete-college-directory',
        expectedUrl: /\/colleges$/,
      },
      {
        route: '/for-parents',
        visualId: 'hub-visual-parent-events',
        expectedUrl: /\/events$/,
      },
      {
        route: '/guides/recruiting-timeline',
        visualId: 'guide-visual-timeline-email-coaches',
        expectedUrl: /\/colleges$/,
      },
      {
        route: '/guides/film-guide',
        visualId: 'guide-visual-film-profile',
        expectedUrl: /\/for-athletes$/,
      },
      {
        route: '/guides/eligibility',
        visualId: 'guide-visual-eligibility-compliance-inbox',
        expectedUrl: /\/for-parents$/,
      },
      {
        route: '/guides/verification-standards',
        visualId: 'guide-visual-verification-leaderboard',
        expectedUrl: /\/leaderboard$/,
      },
    ];

    for (const check of ctaChecks) {
      await page.goto(check.route, { waitUntil: 'domcontentloaded' });
      const card = page.getByTestId(check.visualId);
      await card.scrollIntoViewIfNeeded();
      const ctaLink = card.locator('figcaption a').first();
      await expect(ctaLink, `Missing CTA link inside ${check.visualId} on ${check.route}`).toBeVisible();
      await ctaLink.click();
      await expect(page).toHaveURL(check.expectedUrl);
      await expect(page.locator('h1').first()).toBeVisible({ timeout: 10000 });
    }

    // Verify modal-triggering CTA on /for-athletes opens LoginModal cleanly without auth errors
    await page.goto('/for-athletes', { waitUntil: 'domcontentloaded' });
    const analyticsCard = page.getByTestId('hub-visual-athlete-analytics');
    await analyticsCard.scrollIntoViewIfNeeded();
    const modalBtn = analyticsCard.locator('figcaption button').first();
    await expect(modalBtn).toBeVisible();
    await modalBtn.click();
    await expect(page.getByRole('button', { name: /Sign In|Create Account|Claim/i }).first()).toBeVisible({
      timeout: 5000,
    });

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('RushLine Ratings rebrand, canonical URLs, RushLine Score/Verified labels, and zero stray legacy branding', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isBenignExternalResourceError(msg)) {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${msg.text()}${loc}`);
      }
    });

    const brandRoutes = [
      '/',
      '/for-athletes',
      '/for-parents',
      '/for-recruiters',
      '/guides/verification-standards',
    ];

    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      for (const route of brandRoutes) {
        await page.goto(route, { waitUntil: 'domcontentloaded' });
        await expect(page.getByText(/RushLine Ratings/i).first()).toBeVisible();
        await expect(page.getByText(/Powered by DNA Athletics/i).first()).toBeVisible();

        const check = await page.evaluate(() => ({
          bodyText: document.body.innerText || '',
          canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
          ogUrl: document.querySelector('meta[property="og:url"]')?.getAttribute('content') || '',
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));

        expect(check.bodyText, `Stray "DNA Flag Ratings" found on ${route}`).not.toMatch(/DNA Flag Ratings/i);
        expect(check.bodyText, `Stray "DNA Score" found on ${route}`).not.toMatch(/\bDNA Score\b/i);
        expect(check.bodyText, `Stray "DNA Verified" found on ${route}`).not.toMatch(/\bDNA Verified\b/i);
        expect(check.canonical, `Canonical URL not on rushlineratings.com for ${route}`).toMatch(
          /^https:\/\/www\.rushlineratings\.com\//
        );
        expect(check.ogUrl, `og:url not on rushlineratings.com for ${route}`).toMatch(
          /^https:\/\/www\.rushlineratings\.com\//
        );
        expect(
          check.scrollWidth,
          `Horizontal overflow on ${route} at ${viewport.width}x${viewport.height}`
        ).toBeLessThanOrEqual(check.innerWidth);
      }
    }

    // Verify RushLine Score and RushLine Verified render properly on live surfaces
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/RushLine Score/i).first()).toBeVisible({ timeout: 15000 });

    await page.goto('/guides/verification-standards', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(/RushLine Verified/i).first()).toBeVisible();
    await expect(page.getByText(/Athlete Submitted/i).first()).toBeVisible();

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('static RushLine hero banner, subscript lockup, exact tagline, synced metadata, and zero overflow (1440x900 & 390x844)', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];
    const heroBgStatuses = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isBenignExternalResourceError(msg)) {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${msg.text()}${loc}`);
      }
    });
    page.on('response', (res) => {
      if (res.url().includes('/images/brand/hero-bg.webp')) {
        heroBgStatuses.push(res.status());
      }
    });

    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      // Homepage (/) renders ONE single hero (HeroPhoneShowcase) immediately beneath sticky navbar — no duplicate upper HeroSlideshow
      await expect(page.getByTestId('homepage-hero')).toHaveCount(0);
      const singleHero = page.getByTestId('hero-phone-showcase');
      await expect(singleHero).toBeVisible();
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(singleHero.locator('h1')).toHaveText(/Get Discovered With Verified Speed & Film/i);
      await expect(singleHero.getByRole('link', { name: /Create Free Profile/i })).toHaveCount(1);

      // Verify floating buttons on mobile (390x844): Report Issue hidden from floating overlay, Ask AI collapsed to compact icon FAB
      if (viewport.width < 768) {
        await expect(page.getByTestId('floating-report-issue-btn')).toBeHidden();
        const aiFabBox = await page.getByTestId('floating-ai-fab').boundingBox();
        expect(aiFabBox && aiFabBox.width <= 54 && aiFabBox.height <= 54).toBe(true);
        await expect(page.getByTestId('footer-report-issue-btn')).toBeVisible();
      }

      const homeMetaAndLayout = await page.evaluate(() => ({
        title: document.title,
        description: document.querySelector('meta[name="description"]')?.getAttribute('content') || '',
        ogTitle: document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '',
        ogDescription: document.querySelector('meta[property="og:description"]')?.getAttribute('content') || '',
        twitterTitle: document.querySelector('meta[name="twitter:title"]')?.getAttribute('content') || '',
        twitterDescription:
          document.querySelector('meta[name="twitter:description"]')?.getAttribute('content') || '',
        canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
        ogUrl: document.querySelector('meta[property="og:url"]')?.getAttribute('content') || '',
        ogImage: document.querySelector('meta[property="og:image"]')?.getAttribute('content') || '',
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(homeMetaAndLayout.title).toBe('RushLine Ratings | Verified Flag Football Rankings & Recruiting');
      expect(homeMetaAndLayout.description).toBe(
        'The Standard for Verified Flag Football Rankings & Recruiting. Powered by DNA Athletics.'
      );
      expect(homeMetaAndLayout.ogTitle).toBe('RushLine Ratings — Powered by DNA Athletics');
      expect(homeMetaAndLayout.ogDescription).toBe(
        'The Standard for Verified Flag Football Rankings & Recruiting.'
      );
      expect(homeMetaAndLayout.twitterTitle).toBe('RushLine Ratings — Powered by DNA Athletics');
      expect(homeMetaAndLayout.twitterDescription).toBe(
        'The Standard for Verified Flag Football Rankings & Recruiting.'
      );
      expect(homeMetaAndLayout.canonical).toBe('https://www.rushlineratings.com/');
      expect(homeMetaAndLayout.ogUrl).toBe('https://www.rushlineratings.com/');
      expect(homeMetaAndLayout.ogImage).toBe('https://www.rushlineratings.com/images/brand/og-image.webp');
      expect(
        homeMetaAndLayout.scrollWidth,
        `Horizontal overflow on / at ${viewport.width}x${viewport.height}`
      ).toBeLessThanOrEqual(homeMetaAndLayout.innerWidth);

      // Verify /leaderboard retains static RushLine hero banner, subscript lockup & tagline
      await page.goto('/leaderboard', { waitUntil: 'domcontentloaded' });
      const hero = page.getByTestId('homepage-hero');
      await expect(hero).toBeVisible();
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(hero.locator('h1')).toHaveText(/RushLine Ratings/i);
      await expect(hero.getByTestId('hero-subscript')).toHaveText(/Powered by DNA Athletics/i);
      await expect(hero.getByTestId('hero-tagline')).toHaveText(
        'The Standard for Verified Flag Football Rankings & Recruiting.'
      );

      // Verify navbar brand wrapper has zero border/frame and logo-dark.webp keeps approved dimensions
      const navbarBrandLink = page.getByTestId('navbar-brand-link').first();
      await expect(navbarBrandLink).toBeVisible();
      const brandWrapperStyle = await navbarBrandLink.evaluate((el) => {
        const s = getComputedStyle(el);
        return {
          borderTopWidth: s.borderTopWidth,
          borderRightWidth: s.borderRightWidth,
          borderBottomWidth: s.borderBottomWidth,
          borderLeftWidth: s.borderLeftWidth,
          boxShadow: s.boxShadow,
        };
      });
      expect(brandWrapperStyle.borderTopWidth).toBe('0px');
      expect(brandWrapperStyle.borderRightWidth).toBe('0px');
      expect(brandWrapperStyle.borderBottomWidth).toBe('0px');
      expect(brandWrapperStyle.borderLeftWidth).toBe('0px');
      expect(brandWrapperStyle.boxShadow).toBe('none');

      const navbarLogo = page
        .locator('header img[src="/images/brand/logo-dark.webp"][alt="RushLine Ratings"]')
        .first();
      await expect(navbarLogo).toBeVisible();
      const navbarLogoBox = await navbarLogo.boundingBox();
      expect(navbarLogoBox && navbarLogoBox.width > 0 && navbarLogoBox.height > 0).toBe(true);
      await expect
        .poll(async () => navbarLogo.evaluate((node) => node.complete && node.naturalWidth > 0), {
          timeout: 10000,
          message: 'Navbar logo-dark.webp failed to load with naturalWidth > 0',
        })
        .toBe(true);

      // Verify hero <h1> logo-dark.webp renders with commanding width, tight aspect ratio, and naturalWidth > 0
      const heroLogo = hero.locator('h1 img[src^="/images/brand/logo-dark.webp"][alt="RushLine Ratings"]');
      await expect(heroLogo).toBeVisible();
      const heroLogoBox = await heroLogo.boundingBox();
      expect(heroLogoBox && heroLogoBox.width > 0 && heroLogoBox.height > 0).toBe(true);
      await expect
        .poll(async () => heroLogo.evaluate((node) => node.complete && node.naturalWidth > 0), {
          timeout: 10000,
          message: 'Hero logo-dark.webp failed to load with naturalWidth > 0',
        })
        .toBe(true);
      const heroLogoMeta = await heroLogo.evaluate((node) => ({
        naturalWidth: node.naturalWidth,
        naturalHeight: node.naturalHeight,
      }));
      expect(heroLogoMeta.naturalWidth / heroLogoMeta.naturalHeight).toBeGreaterThanOrEqual(2.2);

      const subscriptBox = await hero.getByTestId('hero-subscript').boundingBox();
      expect(subscriptBox && subscriptBox.width > 0 && subscriptBox.height > 0).toBe(true);

      const taglineBox = await hero.getByTestId('hero-tagline').boundingBox();
      expect(taglineBox && taglineBox.width > 0).toBe(true);

      const heroToSubscriptGap = subscriptBox.y - (heroLogoBox.y + heroLogoBox.height);

      console.log(
        `[Hero BoundingBox ${viewport.width}x${viewport.height}] headerLogo=${Math.round(
          navbarLogoBox.width
        )}x${Math.round(navbarLogoBox.height)}px | heroLogo=${Math.round(
          heroLogoBox.width
        )}x${Math.round(heroLogoBox.height)}px (natural ${heroLogoMeta.naturalWidth}x${
          heroLogoMeta.naturalHeight
        }) | heroToSubscriptGap=${Number(
          heroToSubscriptGap.toFixed(1)
        )}px | taglineWidth=${Math.round(taglineBox.width)}px`
      );

      // Tight vertical gap between hero logo bottom edge and POWERED BY DNA ATHLETICS top edge
      expect(
        heroToSubscriptGap,
        `Hero logo to subscript gap too large at ${viewport.width}x${viewport.height}: ${heroToSubscriptGap}px`
      ).toBeGreaterThanOrEqual(0);
      expect(
        heroToSubscriptGap,
        `Hero logo to subscript gap exceeded 16px at ${viewport.width}x${viewport.height}: ${heroToSubscriptGap}px`
      ).toBeLessThanOrEqual(16);

      if (viewport.width >= 1024) {
        // Preserve approved header logo size & hero dominance on desktop
        expect(navbarLogoBox.width).toBeGreaterThanOrEqual(210);
        expect(navbarLogoBox.height).toBeGreaterThanOrEqual(54);
        expect(heroLogoBox.width).toBeGreaterThanOrEqual(480);
        expect(heroLogoBox.width).toBeGreaterThan(navbarLogoBox.width * 2);
        expect(heroLogoBox.width).toBeGreaterThanOrEqual(taglineBox.width);
      } else {
        // Preserve approved header logo size & hero dominance on 390x844 mobile
        expect(navbarLogoBox.width).toBeGreaterThanOrEqual(165);
        expect(navbarLogoBox.height).toBeGreaterThanOrEqual(42);
        expect(heroLogoBox.width).toBeGreaterThanOrEqual(280);
        expect(heroLogoBox.width).toBeGreaterThan(navbarLogoBox.width);
        expect(heroLogoBox.width).toBeGreaterThanOrEqual(taglineBox.width);
      }

      // Confirm static branded background loads cleanly and legacy athlete slideshow is absent
      const heroBg = hero.getByTestId('homepage-hero-bg');
      await expect(heroBg).toBeVisible();
      await expect
        .poll(async () => heroBg.evaluate((node) => node.complete && node.naturalWidth > 0), {
          timeout: 10000,
          message: 'Hero background image failed to load with naturalWidth > 0',
        })
        .toBe(true);
      await expect(hero.locator('img[src^="/hero/"]')).toHaveCount(0);
      await expect(hero.locator('img')).toHaveCount(2);

      const leaderboardLayout = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        leaderboardLayout.scrollWidth,
        `Horizontal overflow on /leaderboard at ${viewport.width}x${viewport.height}`
      ).toBeLessThanOrEqual(leaderboardLayout.innerWidth);
    }

    expect(heroBgStatuses.length, 'Expected hero-bg.webp to be requested').toBeGreaterThan(0);
    expect(heroBgStatuses[0], 'Expected initial hero-bg.webp HTTP 200 OK').toBe(200);
    expect(heroBgStatuses.every((code) => code === 200 || code === 304)).toBe(true);
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('RushLine Midnight Navy (#0A192F) & Electric Cyan (#00E5FF) palette sweep across src, compiled CSS, chrome, CollegeDirectory, hubs & guides', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isBenignExternalResourceError(msg)) {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${msg.text()}${loc}`);
      }
    });

    // 1. Verify zero legacy #131b3a, #1c7ed6, or #d6336c in src/ and compiled dist/ CSS
    const walkFiles = (dir, exts, out = []) => {
      if (!fs.existsSync(dir)) return out;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walkFiles(full, exts, out);
        else if (exts.some((ext) => entry.name.endsWith(ext))) out.push(full);
      }
      return out;
    };

    const srcFiles = walkFiles(path.resolve(process.cwd(), 'src'), ['.js', '.jsx', '.css']);
    const distCssFiles = walkFiles(path.resolve(process.cwd(), 'dist', 'assets'), ['.css']);
    expect(distCssFiles.length, 'Expected compiled CSS assets in dist/assets').toBeGreaterThan(0);

    for (const file of [...srcFiles, ...distCssFiles]) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content, `Legacy #131b3a found in ${file}`).not.toMatch(/#131b3a/i);
      expect(content, `Legacy #1c7ed6 found in ${file}`).not.toMatch(/#1c7ed6/i);
      expect(content, `Legacy #d6336c found in ${file}`).not.toMatch(/#d6336c/i);
    }

    // 2. Verify Midnight Navy & Electric Cyan computed tokens on Header, Footer, CollegeDirectory tiles, Hub & Guide
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      const homeTokens = await page.evaluate(() => {
        const header = document.querySelector('header');
        const footer = document.querySelector('footer');
        const rootStyles = getComputedStyle(document.documentElement);
        return {
          headerBg: header ? getComputedStyle(header).backgroundColor : '',
          footerBg: footer ? getComputedStyle(footer).backgroundColor : '',
          rlNavy: rootStyles.getPropertyValue('--rl-navy').trim().toUpperCase(),
          rlCyan: rootStyles.getPropertyValue('--rl-cyan').trim().toUpperCase(),
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        };
      });

      expect(homeTokens.headerBg).toBe('rgb(10, 25, 47)');
      expect(homeTokens.footerBg).toBe('rgb(10, 25, 47)');
      expect(homeTokens.rlNavy).toBe('#0A192F');
      expect(homeTokens.rlCyan).toBe('#00E5FF');
      expect(homeTokens.scrollWidth).toBeLessThanOrEqual(homeTokens.innerWidth);

      // CollegeDirectory trading cards
      await page.goto('/colleges', { waitUntil: 'domcontentloaded' });
      const firstCard = page.getByTestId('college-trading-card').first();
      await expect(firstCard).toBeVisible({ timeout: 15000 });
      const cardColors = await firstCard.evaluate((card) => {
        const accent = card.querySelector('[data-testid="college-card-accent"]');
        const header = card.querySelector('[data-testid="college-card-header"]');
        return {
          cardBg: getComputedStyle(card).backgroundColor,
          headerBg: header ? getComputedStyle(header).backgroundColor : '',
          accentBg: accent ? getComputedStyle(accent).backgroundColor : '',
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        };
      });

      expect(cardColors.cardBg).toBe('rgb(255, 255, 255)');
      expect(cardColors.headerBg).toBe('rgb(10, 25, 47)');
      expect(cardColors.accentBg).toBe('rgb(0, 229, 255)');
      expect(cardColors.scrollWidth).toBeLessThanOrEqual(cardColors.innerWidth);

      // Public Hub & Recruiting Guide
      for (const route of ['/for-athletes', '/guides/verification-standards']) {
        await page.goto(route, { waitUntil: 'domcontentloaded' });
        await expect(page.locator('h1').first()).toBeVisible();
        const routeCheck = await page.evaluate(() => ({
          headerBg: getComputedStyle(document.querySelector('header')).backgroundColor,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(routeCheck.headerBg).toBe('rgb(10, 25, 47)');
        expect(
          routeCheck.scrollWidth,
          `Horizontal overflow on ${route} at ${viewport.width}x${viewport.height}`
        ).toBeLessThanOrEqual(routeCheck.innerWidth);
      }
    }

    // 3. Verify Featured Athletes +50% badge sizing and RecruiterPortal 4-panel shield swap (zero "Verified Athlete" pills)
    const featuredSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'components', 'FeaturedAthleteBanner.jsx'),
      'utf8'
    );
    expect(featuredSrc).toContain('h-[60px] sm:h-[72px]');
    expect(featuredSrc).toContain('top-2 left-2 z-10');
    expect(featuredSrc).toContain('/images/brand/verified-badge.webp');

    const recruiterSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src', 'pages', 'RecruiterPortal.jsx'),
      'utf8'
    );
    expect(recruiterSrc).not.toMatch(/Verified Athlete/i);
    const shieldMatches = recruiterSrc.match(/variant="shield-compact"/g) || [];
    expect(shieldMatches.length, 'Expected shield-compact across Database, Board, Interested & Compare').toBe(5);
    expect(recruiterSrc).toContain('useState(false); // Must default OFF');

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('footer Weekly Flag Briefing (mocked MailerLite) & ContactModal (mocked Resend, zero Jotform, 390x844 mobile zero-overflow)', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];
    const briefingRequests = [];
    const contactRequests = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isBenignExternalResourceError(msg)) {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${msg.text()}${loc}`);
      }
    });

    await page.route('**/subscribeBriefing', async (route) => {
      briefingRequests.push(route.request().postDataJSON());
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true }),
      });
    });

    await page.route('**/sendContactEmail', async (route) => {
      contactRequests.push(route.request().postDataJSON());
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true }),
      });
    });

    // 1. Desktop flow: Briefing form + ContactModal + zero Jotform URLs
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    await expect(page.locator('a[href*="jotform" i]')).toHaveCount(0);

    const briefingForm = page.getByTestId('footer-briefing-form');
    await briefingForm.scrollIntoViewIfNeeded();
    await expect(briefingForm).toBeVisible();

    // Client-side validation rejects invalid email without hitting endpoint
    await page.getByTestId('footer-briefing-email').fill('not-an-email');
    await page.getByTestId('footer-briefing-submit').click();
    await expect(page.getByTestId('footer-briefing-error')).toBeVisible();
    expect(briefingRequests).toHaveLength(0);

    // Valid email submits cleanly to mocked subscribeBriefing endpoint
    await page.getByTestId('footer-briefing-email').fill('family@example.com');
    await page.getByTestId('footer-briefing-submit').click();
    await expect(page.getByTestId('footer-briefing-success')).toContainText(
      "You're subscribed to the Weekly Flag Briefing."
    );
    expect(briefingRequests).toEqual([{ email: 'family@example.com', website: '' }]);

    // Open ContactModal from footer Contact button
    const contactBtn = page.getByTestId('footer-contact-button');
    await expect(contactBtn).toBeVisible();
    await contactBtn.click();

    const modal = page.getByTestId('contact-modal');
    await expect(modal).toBeVisible();
    await expect(modal).toHaveAttribute('role', 'dialog');
    await expect(modal).toHaveAttribute('aria-modal', 'true');
    await expect(modal.locator('a[href*="jotform" i]')).toHaveCount(0);

    // Validate short message rejected inline
    await modal.locator('#contact-name').fill('Alex Parent');
    await modal.locator('#contact-email').fill('alex.parent@example.com');
    await modal.locator('#contact-role').selectOption('Parent');
    await modal.locator('#contact-message').fill('Too short');
    await modal.getByTestId('contact-modal-submit').click();
    await expect(modal.getByTestId('contact-modal-error')).toBeVisible();
    expect(contactRequests).toHaveLength(0);

    // Submit valid ContactModal message against mocked sendContactEmail endpoint
    const sampleMsg = 'Checking clinic verification dates for our 2028 athlete.';
    await modal.locator('#contact-message').fill(sampleMsg);
    await expect(modal.getByTestId('contact-message-counter')).toHaveText(
      `${sampleMsg.length} / 2,000`
    );
    await modal.getByTestId('contact-modal-submit').click();
    await expect(modal.getByTestId('contact-modal-success')).toContainText(
      "Message sent. We'll reply from support@rushlineratings.com."
    );
    expect(contactRequests).toEqual([
      {
        name: 'Alex Parent',
        email: 'alex.parent@example.com',
        role: 'Parent',
        message: sampleMsg,
        website: '',
      },
    ]);

    // Close modal via Escape key
    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);

    // 2. Mobile 390x844 check: zero horizontal overflow with ContactModal open & closed
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('footer-contact-button').scrollIntoViewIfNeeded();
    await page.getByTestId('footer-contact-button').click();
    await expect(page.getByTestId('contact-modal')).toBeVisible();

    const mobileOpenOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(mobileOpenOverflow.scrollWidth).toBeLessThanOrEqual(mobileOpenOverflow.innerWidth);

    await page.getByTestId('contact-modal-close').click();
    await expect(page.getByTestId('contact-modal')).toHaveCount(0);

    const mobileClosedOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(mobileClosedOverflow.scrollWidth).toBeLessThanOrEqual(mobileClosedOverflow.innerWidth);

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('dedicated /signup route supports athlete/parent/recruiter tabs, .edu inline guard, LoginModal CTA routing, and 390x844 mobile zero-overflow', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isBenignExternalResourceError(msg)) {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${msg.text()}${loc}`);
      }
    });

    // Desktop checks across all 3 role query params
    for (const role of ['athlete', 'parent', 'recruiter']) {
      await page.goto(`/signup?role=${role}`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId(`signup-role-${role}`)).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByTestId('signup-trust-microcopy')).toBeVisible();
    }

    // Recruiter tab blocks mismatched passwords and non-.edu email inline without hitting Firebase Auth
    await page.locator('#signup-coach-name').fill('Coach Example');
    await page.locator('#signup-coach-title').fill('Head Coach');
    await page.locator('#signup-email').fill('coach@gmail.com');
    await page.locator('#signup-password').fill('ValidPass123!');
    await page.locator('#signup-confirm-password').fill('DifferentPass123!');
    await page.getByTestId('signup-submit').click();
    await expect(page.getByTestId('signup-error')).toContainText(/Passwords do not match\./i);

    await page.locator('#signup-confirm-password').fill('ValidPass123!');
    await page.getByTestId('signup-submit').click();
    await expect(page.getByTestId('signup-error')).toContainText(/valid \.edu university email/i);

    // Mobile 390x844 zero-overflow check on /signup?role=athlete
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/signup?role=athlete', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('signup-submit')).toBeVisible();
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('Phase 2 SEO & Above-the-Fold Hero: hero CTAs, semantic H1, pre-rendered JSON-LD, zero hydration errors, and HTTP 200 robots.txt & sitemap.xml', async ({ page, request }) => {
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      const text = msg.text();
      if (
        (msg.type() === 'error' && !isBenignExternalResourceError(msg)) ||
        /hydration|did not match|Minified React error/i.test(text)
      ) {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${text}${loc}`);
      }
    });

    // 1. Verify /robots.txt and /sitemap.xml return HTTP 200 with canonical rushlineratings.com directives
    const robotsRes = await request.get('/robots.txt');
    expect(robotsRes.status()).toBe(200);
    const robotsText = await robotsRes.text();
    expect(robotsText).toContain('Sitemap: https://www.rushlineratings.com/sitemap.xml');
    expect(robotsText).toContain('Disallow: /admin');
    expect(robotsText).toContain('Disallow: /scout');
    expect(robotsText).toContain('Disallow: /parent');
    expect(robotsText).toContain('Disallow: /athlete');
    expect(robotsText).toContain('Disallow: /account');

    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    const sitemapText = await sitemapRes.text();
    expect(sitemapText).toContain('<loc>https://www.rushlineratings.com/</loc>');
    expect(sitemapText).toContain('<loc>https://www.rushlineratings.com/for-athletes</loc>');
    expect(sitemapText).toContain('<loc>https://www.rushlineratings.com/colleges</loc>');
    expect(sitemapText).toContain('<loc>https://www.rushlineratings.com/events</loc>');
    expect(sitemapText).toContain('<lastmod>');
    expect(sitemapText).not.toContain('dnaflagratings.com');

    // 2. Desktop (1280x800) & Mobile (390x844) single hero CTAs, semantic H1, zero duplicate upper hero, and zero overflow
    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      await expect(page.getByTestId('homepage-hero')).toHaveCount(0);
      const hero = page.getByTestId('hero-phone-showcase');
      await expect(hero).toBeVisible();
      await expect(hero.locator('h1')).toContainText(/Get Discovered With Verified Speed & Film/i);

      const signupCta = hero.getByTestId('hero-phone-primary-cta');
      await expect(signupCta).toBeVisible();
      await expect(signupCta).toHaveText(/Create Free Profile/i);
      await expect(signupCta).toHaveAttribute('href', '/signup?role=athlete');

      const collegesCta = hero.getByTestId('hero-phone-secondary-cta');
      await expect(collegesCta).toBeVisible();
      await expect(collegesCta).toHaveText(/Browse [3-9]\d{2}\+ Colleges/i);
      await expect(collegesCta).not.toHaveText(/320\+/i);
      await expect(collegesCta).toHaveAttribute('href', '/colleges');

      // Confirm no full National Leaderboard table heading on / and single hero sits directly under navbar
      await expect(page.getByRole('heading', { name: /National Leaderboard/i })).toHaveCount(0);
      const heroBox = await hero.boundingBox();
      expect(
        heroBox && heroBox.y <= 100,
        `Expected single hero immediately below sticky navbar at ${viewport.width}x${viewport.height}, got y=${heroBox?.y}`
      ).toBe(true);

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
    }

    // 3. Click hero CTAs to verify navigation
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('hero-phone-primary-cta').click();
    await expect(page).toHaveURL(/\/signup\?role=athlete$/);
    await expect(page.getByTestId('signup-role-athlete')).toHaveAttribute('aria-selected', 'true');

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.getByTestId('hero-phone-secondary-cta').click();
    await expect(page).toHaveURL(/\/colleges$/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://www.rushlineratings.com/colleges'
    );

    // 4. Verify JSON-LD structured data on /, /events, and /guides/film-guide
    for (const check of [
      { route: '/', expectedTypes: ['Organization', 'WebSite'] },
      { route: '/events', expectedTypes: ['CollectionPage', 'ItemList'] },
      { route: '/guides/film-guide', expectedTypes: ['Article', 'BreadcrumbList'] },
    ]) {
      await page.goto(check.route, { waitUntil: 'domcontentloaded' });
      const rawLd = await page
        .locator('script[type="application/ld+json"][data-rushline-jsonld="true"]')
        .textContent();
      expect(rawLd, `Missing JSON-LD on ${check.route}`).toBeTruthy();
      for (const schemaType of check.expectedTypes) {
        expect(rawLd, `Expected ${schemaType} JSON-LD on ${check.route}`).toContain(
          `"@type":"${schemaType}"`
        );
      }
    }

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console / hydration errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('Unified /events Hub renders category pills, filters, 3-tier EventCard fallback, submit modal, and zero overflow on 1280x800 and 390x844', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isBenignExternalResourceError(msg)) {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${msg.text()}${loc}`);
      }
    });

    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/events', { waitUntil: 'domcontentloaded' });

      await expect(page.getByRole('heading', { name: /Events, Camps & Tournaments/i })).toBeVisible();

      // Verify all 4 unified category pills render cleanly
      const pillsBar = page.getByTestId('events-category-pills');
      await expect(pillsBar).toBeVisible();
      await expect(page.getByTestId('category-pill-all')).toBeVisible();
      await expect(page.getByTestId('category-pill-college_id_camp')).toBeVisible();
      await expect(page.getByTestId('category-pill-combine_showcase')).toBeVisible();
      await expect(page.getByTestId('category-pill-tournament')).toBeVisible();

      // Verify State/Region, Date Range, Format (5v5 / 7v7), and RushLine Verified toggle
      const locationFilter = page.getByTestId('events-location-filter');
      const dateFilter = page.getByTestId('events-date-filter');
      const formatFilter = page.getByTestId('events-format-filter');
      const verifiedToggle = page.getByTestId('rushline-verified-toggle');

      await expect(locationFilter).toBeVisible();
      await expect(dateFilter).toBeVisible();
      await expect(formatFilter).toBeVisible();
      await expect(verifiedToggle).toBeVisible();

      // Exercise category pills & filters
      await page.getByTestId('category-pill-tournament').click();
      await expect(page.getByTestId('category-pill-tournament')).toHaveAttribute('aria-selected', 'true');
      await page.getByTestId('category-pill-all').click();
      await expect(page.getByTestId('category-pill-all')).toHaveAttribute('aria-selected', 'true');

      await formatFilter.selectOption('7v7');
      await formatFilter.selectOption('5v5');
      await formatFilter.selectOption('All');

      await verifiedToggle.click();
      await expect(verifiedToggle).toHaveAttribute('aria-checked', 'true');
      await verifiedToggle.click();
      await expect(verifiedToggle).toHaveAttribute('aria-checked', 'false');

      // Wait briefly for Firestore hydration; if event cards render, verify 3-tier attribute, badges & zero Tier 3 overlap
      await page.waitForTimeout(800);
      const cards = page.getByTestId('event-card');
      const cardCount = await cards.count();
      for (let i = 0; i < Math.min(cardCount, 6); i += 1) {
        const card = cards.nth(i);
        const tier = await card.getAttribute('data-visual-tier');
        expect(['tier1', 'tier2', 'tier3']).toContain(tier);
        await expect(card.getByTestId('event-format-tag')).toBeVisible();
        await expect(card.getByTestId('event-state-badge')).toBeVisible();

        if (tier === 'tier3') {
          const categoryBox = await card.getByTestId('event-tier3-category').boundingBox();
          const hostBox = await card.getByTestId('event-tier3-host').boundingBox();
          expect(categoryBox && hostBox).toBeTruthy();
          expect(
            categoryBox.y + categoryBox.height,
            `Tier 3 category overlapped host text at ${viewport.width}x${viewport.height}`
          ).toBeLessThanOrEqual(hostBox.y + 1);

          const verifiedBadge = card.getByTestId('event-verified-badge');
          if ((await verifiedBadge.count()) > 0) {
            const verifiedBox = await verifiedBadge.boundingBox();
            expect(verifiedBox).toBeTruthy();
            expect(
              hostBox.y + hostBox.height,
              `Tier 3 host text overlapped RushLine Verified badge at ${viewport.width}x${viewport.height}`
            ).toBeLessThanOrEqual(verifiedBox.y + 1);
          }
        }
      }

      // Open and close "Submit an Event / Tournament" modal
      await page.getByTestId('submit-event-open-btn').click();
      const modal = page.getByTestId('submit-event-modal');
      await expect(modal).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(modal).toBeHidden();

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Horizontal overflow on /events at ${viewport.width}x${viewport.height}: scrollWidth=${overflow.scrollWidth}, innerWidth=${overflow.innerWidth}`
      ).toBeLessThanOrEqual(overflow.innerWidth);
    }

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('Showcase visual modules (Why Join, tilted phone callouts, coded UI preview cards, Event Film banner) render with zero overlap, <150KB WebP assets, and zero overflow on 1280x800 and 390x844', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isBenignExternalResourceError(msg)) {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${msg.text()}${loc}`);
      }
    });

    // 1. Asset hygiene: verify showcase .webp assets exist and stay within size budgets
    const showcaseAssets = [
      { relPath: 'public/images/brand/hero-flag-bg.webp', maxBytes: 750 * 1024 },
      { relPath: 'public/images/hubs/events-sideline-banner.webp', maxBytes: 750 * 1024 },
      { relPath: 'public/images/hubs/film-card-action.webp', maxBytes: 150 * 1024 },
      { relPath: 'public/images/hubs/graphics-studio-preview.webp', maxBytes: 150 * 1024 },
      { relPath: 'public/images/brand/rl-monogram-light.webp', maxBytes: 50 * 1024 },
      { relPath: 'public/images/brand/rl-monogram-dark.webp', maxBytes: 50 * 1024 },
    ];
    for (const { relPath, maxBytes } of showcaseAssets) {
      const fullPath = path.resolve(process.cwd(), relPath);
      expect(fs.existsSync(fullPath), `Missing WebP asset: ${relPath}`).toBe(true);
      const sizeBytes = fs.statSync(fullPath).size;
      expect(sizeBytes, `${relPath} exceeded budget (${sizeBytes} bytes)`).toBeLessThan(maxBytes);
    }

    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/', { waitUntil: 'domcontentloaded' });

      const moduleIds = [
        'hero-phone-showcase',
        'why-join-band',
        'phone-callout-showcase',
        'preview-card-dream-school',
        'preview-card-maximize-efforts',
        'preview-card-video',
        'event-film-banner',
        'homepage-studio-band',
        'live-on-rushline-band',
      ];

      for (const id of moduleIds) {
        const el = page.getByTestId(id);
        await el.scrollIntoViewIfNeeded();
        await expect(el, `Missing showcase module ${id} at ${viewport.width}x${viewport.height}`).toBeVisible();
      }

      // Confirm neither The Landscape nor Founding College Coach Council appears on /
      await expect(page.getByTestId('landscape-proof-band')).toHaveCount(0);
      await expect(page.getByTestId('landscape-stat-card')).toHaveCount(0);
      await expect(page.getByTestId('advisory-council-section')).toHaveCount(0);

      // Confirm full National Leaderboard table is NOT rendered on / and compact Live on RushLine band routes to /leaderboard
      await expect(page.getByRole('heading', { name: /National Leaderboard/i })).toHaveCount(0);
      await expect(page.getByTestId('leaderboard-header-stats')).toBeVisible();
      const livePulseCta = page.getByTestId('live-pulse-leaderboard-cta');
      await expect(livePulseCta).toBeVisible();
      await expect(livePulseCta).toHaveAttribute('href', '/leaderboard');
      await expect(page.getByTestId('live-pulse-all-news-link')).toHaveAttribute('href', '/leaderboard#live-news-wire');
      const compactNewsCount = await page.getByTestId('live-on-rushline-band').getByTestId('news-wire-item').count();
      expect(compactNewsCount).toBeLessThanOrEqual(3);

      // Verify 50/50 Graphics Studio split (no leftover 8-box grid on /)
      const studioPreviewImg = page.locator('[data-testid="studio-finished-card-preview"] img');
      await expect(studioPreviewImg).toBeVisible();
      await expect(studioPreviewImg).toHaveAttribute('src', '/images/hubs/graphics-studio-preview.webp');
      const studioImgMetrics = await studioPreviewImg.evaluate((img) => ({
        complete: img.complete,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
        rect: img.getBoundingClientRect(),
      }));
      expect(studioImgMetrics.complete && studioImgMetrics.naturalWidth > 0).toBe(true);
      expect(Math.abs(studioImgMetrics.naturalWidth / studioImgMetrics.naturalHeight - 0.8)).toBeLessThan(0.02);
      expect(Math.abs(studioImgMetrics.rect.width / studioImgMetrics.rect.height - 0.8)).toBeLessThan(0.02);
      await expect(page.getByText('1. Add your details')).toHaveCount(0);

      const studioTextBox = await page.getByTestId('homepage-studio-text').boundingBox();
      const studioVisualBox = await page.getByTestId('homepage-studio-visual').boundingBox();
      expect(studioTextBox && studioVisualBox).toBeTruthy();
      if (viewport.width >= 1280) {
        expect(studioTextBox.x).toBeLessThan(studioVisualBox.x);
      } else {
        expect(studioTextBox.y + studioTextBox.height).toBeLessThanOrEqual(studioVisualBox.y + 2);
      }

      // Verify How It Works modal exposes the 8-step walkthrough on demand and dismisses cleanly
      await page.getByTestId('studio-how-it-works-btn').click();
      const studioModal = page.getByTestId('studio-how-it-works-modal');
      await expect(studioModal).toBeVisible();
      await expect(studioModal.getByText(/8-Step Pro Graphic Studio/i)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(studioModal).toBeHidden();

      // Verify HeroPhoneShowcase has 3 activity overlay pills that NEVER overlap SCORE 8.8, Verified, or combine splits
      const heroFrameBox = await page.getByTestId('hero-phone-frame').boundingBox();
      expect(heroFrameBox && heroFrameBox.height / heroFrameBox.width >= 1.9).toBe(true);
      const heroScoreBox = await page.getByTestId('hero-phone-frame').getByTestId('phone-score-badge').boundingBox();
      const heroSplitsBox = await page.getByTestId('hero-phone-frame').getByTestId('phone-splits-box').boundingBox();
      expect(heroScoreBox && heroSplitsBox).toBeTruthy();

      const heroPills = page.getByTestId('hero-phone-pill');
      await expect(heroPills).toHaveCount(3);
      for (let i = 0; i < 3; i += 1) {
        const pBox = await heroPills.nth(i).boundingBox();
        expect(pBox).toBeTruthy();
        if (viewport.width >= 1024) {
          expect(
            heroScoreBox.x + heroScoreBox.width,
            `Hero pill ${i} overlapped SCORE 8.8 badge at ${viewport.width}x${viewport.height}`
          ).toBeLessThanOrEqual(pBox.x);
          expect(
            heroSplitsBox.x + heroSplitsBox.width,
            `Hero pill ${i} overlapped combine splits at ${viewport.width}x${viewport.height}`
          ).toBeLessThanOrEqual(pBox.x);
        } else {
          expect(
            heroFrameBox.y + heroFrameBox.height,
            `Hero pill ${i} overlapped phone frame on mobile at ${viewport.width}x${viewport.height}`
          ).toBeLessThanOrEqual(pBox.y + 2);
        }
      }
      await expect(page.getByTestId('phone-showcase-cta')).toHaveAttribute('href', '/signup');

      // Verify all 3 phone callout items do not overlap each other (and do not overlap the right-side phone frame on desktop)
      const phoneBox = await page.getByTestId('phone-mockup-frame').boundingBox();
      expect(phoneBox).toBeTruthy();

      const callouts = page.getByTestId('phone-callout-item');
      await expect(callouts).toHaveCount(3);
      const boxes = [];
      for (let i = 0; i < 3; i += 1) {
        const b = await callouts.nth(i).boundingBox();
        expect(b).toBeTruthy();
        boxes.push(b);
      }

      for (let i = 0; i < boxes.length - 1; i += 1) {
        expect(
          boxes[i].y + boxes[i].height,
          `Phone callout ${i} overlapped callout ${i + 1} at ${viewport.width}x${viewport.height}`
        ).toBeLessThanOrEqual(boxes[i + 1].y + 1);
      }

      if (viewport.width >= 1280) {
        for (let i = 0; i < boxes.length; i += 1) {
          expect(
            boxes[i].x + boxes[i].width,
            `Callout ${i} overlapped phone mockup horizontally at ${viewport.width}x${viewport.height}`
          ).toBeLessThanOrEqual(phoneBox.x + 24);
        }
      }

      // Verify images inside the new modules loaded cleanly
      const brokenShowcaseImgs = await page.evaluate(() => {
        const selectors = [
          '[data-testid="hero-phone-showcase"] img',
          '[data-testid="phone-callout-showcase"] img',
          '[data-testid="preview-card-video"] img',
          '[data-testid="event-film-banner"] img',
          '[data-testid="homepage-studio-band"] img',
        ];
        const imgs = selectors.flatMap((sel) => Array.from(document.querySelectorAll(sel)));
        return imgs
          .filter((img) => !img.complete || img.naturalWidth === 0)
          .map((img) => img.getAttribute('src'));
      });
      expect(
        brokenShowcaseImgs,
        `Broken showcase images at ${viewport.width}x${viewport.height}: ${brokenShowcaseImgs.join(', ')}`
      ).toEqual([]);

      // Verify zero horizontal overflow on /
      const homeOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        homeOverflow.scrollWidth,
        `Horizontal overflow on / at ${viewport.width}x${viewport.height}`
      ).toBeLessThanOrEqual(homeOverflow.innerWidth);

      // Verify zero stale "320+" copy rendered on live pages
      const homeBodyText = await page.evaluate(() => document.body.innerText || '');
      expect(homeBodyText, 'Stale 320+ text found on /').not.toMatch(/\b320\s*\+/);

      // Verify View Full Leaderboard CTA routes cleanly from / to /leaderboard, with zero dicebear fallbacks and clean Flag-R monograms
      await page.getByTestId('live-pulse-leaderboard-cta').scrollIntoViewIfNeeded();
      await page.getByTestId('live-pulse-leaderboard-cta').click();
      await expect(page).toHaveURL(/\/leaderboard$/);
      await expect(page.getByRole('heading', { name: /Top Performers/i })).toBeVisible();
      await expect(page.getByTestId('leaderboard-preview-row').first()).toBeVisible({ timeout: 15000 });
      await page.getByTestId('leaderboard-signup-gate').scrollIntoViewIfNeeded();
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const monograms = Array.from(document.querySelectorAll('img')).filter((img) =>
                (img.getAttribute('src') || '').includes('/images/brand/rl-monogram-')
              );
              return monograms.length > 0 && monograms.every((img) => img.complete && img.naturalWidth > 0);
            }),
          { timeout: 10000, message: 'Expected all Flag-R monograms on /leaderboard to finish loading' }
        )
        .toBe(true);
      const leaderboardAvatarAudit = await page.evaluate(() => {
        const imgs = Array.from(document.querySelectorAll('img'));
        const dicebearImgs = imgs
          .filter((img) => /dicebear|ui-avatars/i.test(img.getAttribute('src') || ''))
          .map((img) => img.getAttribute('src'));
        const monogramImgs = imgs.filter((img) =>
          (img.getAttribute('src') || '').includes('/images/brand/rl-monogram-')
        );
        const brokenMonograms = monogramImgs
          .filter((img) => !img.complete || img.naturalWidth === 0)
          .map((img) => img.getAttribute('src'));
        const badFitMonograms = monogramImgs
          .filter((img) => getComputedStyle(img).objectFit !== 'contain')
          .map((img) => img.getAttribute('src'));
        return {
          dicebearImgs,
          monogramCount: monogramImgs.length,
          brokenMonograms,
          badFitMonograms,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        };
      });
      expect(leaderboardAvatarAudit.dicebearImgs).toEqual([]);
      expect(leaderboardAvatarAudit.monogramCount).toBeGreaterThan(0);
      expect(leaderboardAvatarAudit.brokenMonograms).toEqual([]);
      expect(leaderboardAvatarAudit.badFitMonograms).toEqual([]);
      expect(leaderboardAvatarAudit.scrollWidth).toBeLessThanOrEqual(leaderboardAvatarAudit.innerWidth);

      // Verify single hero (HeroPhoneShowcase only, no stacked PhoneCalloutShowcase) and 4 alternating 50/50 rows on /for-athletes
      await page.goto('/for-athletes', { waitUntil: 'domcontentloaded' });
      const athleteHero = page.getByTestId('hero-phone-showcase');
      await expect(athleteHero).toBeVisible();
      await expect(athleteHero.locator('h1')).toHaveText(/Build a Profile College Coaches Trust/i);
      await expect(athleteHero.getByTestId('hero-phone-primary-cta')).toHaveAttribute('href', '/signup');
      await expect(athleteHero.getByTestId('hero-phone-secondary-cta')).toHaveAttribute('href', '/guides/film-guide');
      await expect(athleteHero.getByTestId('hero-phone-pill')).toHaveCount(3);
      await expect(page.getByTestId('phone-callout-showcase')).toHaveCount(0);

      for (const rowNum of [1, 2, 3, 4]) {
        const textEl = page.getByTestId(`athlete-alt-row-${rowNum}-text`);
        const visualEl = page.getByTestId(`athlete-alt-row-${rowNum}-visual`);
        await textEl.scrollIntoViewIfNeeded();
        const tBox = await textEl.boundingBox();
        const vBox = await visualEl.boundingBox();
        expect(tBox && vBox, `Missing row ${rowNum} boxes on /for-athletes`).toBeTruthy();
        if (viewport.width >= 1280) {
          if (rowNum % 2 === 1) {
            expect(tBox.x, `Row ${rowNum} text should be left of visual on desktop`).toBeLessThan(vBox.x);
          } else {
            expect(vBox.x, `Row ${rowNum} visual should be left of text on desktop`).toBeLessThan(tBox.x);
          }
        } else {
          expect(
            tBox.y + tBox.height,
            `Row ${rowNum} text should stack above visual on mobile 390x844`
          ).toBeLessThanOrEqual(vBox.y + 2);
        }
      }

      const athletesOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        hasStale320: /\b320\s*\+/.test(document.body.innerText || ''),
      }));
      expect(athletesOverflow.hasStale320, 'Stale 320+ text found on /for-athletes').toBe(false);
      expect(
        athletesOverflow.scrollWidth,
        `Horizontal overflow on /for-athletes at ${viewport.width}x${viewport.height}`
      ).toBeLessThanOrEqual(athletesOverflow.innerWidth);

      // Verify /for-parents renders THE LANDSCAPE directly below hero header with dynamic college count, Council intact, and zero overflow
      await page.goto('/for-parents', { waitUntil: 'domcontentloaded' });
      const parentsHero = page.getByTestId('for-parents-hero');
      const landscapeBand = page.getByTestId('landscape-proof-band');
      const privacySection = page.getByTestId('for-parents-privacy-section');
      await expect(parentsHero).toBeVisible();
      await expect(landscapeBand).toBeVisible();
      await expect(landscapeBand.getByTestId('landscape-stat-card')).toHaveCount(4);
      await expect(landscapeBand).toContainText(/Women’s Flag Football Is Exploding\. Be Verified\./i);
      await expect(landscapeBand).toContainText(/[3-9]\d{2}\+/);
      await expect(landscapeBand).not.toContainText(/320\+/);
      await expect(page.getByTestId('advisory-council-section')).toBeVisible();

      const parentsHeroBox = await parentsHero.boundingBox();
      const landscapeBox = await landscapeBand.boundingBox();
      const privacyBox = await privacySection.boundingBox();
      expect(parentsHeroBox && landscapeBox && privacyBox).toBeTruthy();
      expect(parentsHeroBox.y + parentsHeroBox.height).toBeLessThanOrEqual(landscapeBox.y + 2);
      expect(landscapeBox.y + landscapeBox.height).toBeLessThanOrEqual(privacyBox.y + 2);

      const parentsOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        hasStale320: /\b320\s*\+/.test(document.body.innerText || ''),
      }));
      expect(parentsOverflow.hasStale320, 'Stale 320+ text found on /for-parents').toBe(false);
      expect(
        parentsOverflow.scrollWidth,
        `Horizontal overflow on /for-parents at ${viewport.width}x${viewport.height}`
      ).toBeLessThanOrEqual(parentsOverflow.innerWidth);

      // Verify single dark hero on /for-recruiters (no stacked PhoneCalloutShowcase below hero)
      await page.goto('/for-recruiters', { waitUntil: 'domcontentloaded' });
      await expect(page.locator('h1').first()).toHaveText(/Verified Speed, Agility, and Film/i);
      await expect(page.getByTestId('phone-callout-showcase')).toHaveCount(0);
      const recruitersOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        hasStale320: /\b320\s*\+/.test(document.body.innerText || ''),
      }));
      expect(recruitersOverflow.hasStale320, 'Stale 320+ text found on /for-recruiters').toBe(false);
      expect(
        recruitersOverflow.scrollWidth,
        `Horizontal overflow on /for-recruiters at ${viewport.width}x${viewport.height}`
      ).toBeLessThanOrEqual(recruitersOverflow.innerWidth);

      // Verify Event Film banner also renders cleanly on /events with zero overflow
      await page.goto('/events', { waitUntil: 'domcontentloaded' });
      const eventsBanner = page.getByTestId('event-film-banner');
      await eventsBanner.scrollIntoViewIfNeeded();
      await expect(eventsBanner).toBeVisible();
      await expect(eventsBanner.getByRole('heading', { name: /ACCESS TO VERIFIED EVENT FILM & COMBINES/i })).toBeVisible();

      const eventsOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        eventsOverflow.scrollWidth,
        `Horizontal overflow on /events with banner at ${viewport.width}x${viewport.height}`
      ).toBeLessThanOrEqual(eventsOverflow.innerWidth);
    }

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('pSEO Hub Tree, 50-State Sanctioning Tracker (NJ Flagship), Expired Event noindex, JSON-LD, Agent Feeds & 390x844 Mobile Zero-Overflow', async ({ page, request }) => {
    const pageErrors = [];
    const consoleErrors = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isBenignExternalResourceError(msg)) {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${msg.text()}${loc}`);
      }
    });

    // 1. Verify Agent-Readable Endpoints & Sitemap (HTTP 200, valid JSON, zero emails / zero PII)
    const llmsRes = await request.get('/llms.txt');
    expect(llmsRes.status()).toBe(200);
    const llmsText = await llmsRes.text();
    expect(llmsText).toContain('New Jersey');
    expect(llmsText).toContain('May 4, 2026');
    expect(llmsText).toContain('Spring 2027');
    expect(llmsText).toContain('439');
    expect(llmsText).toContain('Max Speed');
    expect(llmsText).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    expect(llmsText).not.toMatch(/\b320\s*\+/);

    for (const feedPath of [
      '/data/sanctioning.json',
      '/data/colleges-summary.json',
      '/data/methodology.json',
    ]) {
      const res = await request.get(feedPath);
      expect(res.status(), `Expected HTTP 200 for ${feedPath}`).toBe(200);
      const raw = await res.text();
      expect(raw, `Email leaked into ${feedPath}`).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
      const parsed = JSON.parse(raw);
      expect(parsed).toBeTruthy();
      if (feedPath.includes('sanctioning')) {
        expect(parsed.states).toHaveLength(50);
        expect(parsed.flagshipHighlight.voteDate).toBe('May 4, 2026');
      }
      if (feedPath.includes('colleges-summary')) {
        expect(parsed.scalingTargetPrograms).toBe(439);
        expect(parsed.trackedProgramsCount).toBeGreaterThanOrEqual(378);
      }
      if (feedPath.includes('methodology')) {
        expect(parsed.scoreVersion).toBe('2.1');
        expect(parsed.invariants.maxSpeedDisplayOnly).toBe(true);
      }
    }

    const sitemapRes = await request.get('/sitemap.xml');
    expect(sitemapRes.status()).toBe(200);
    const sitemapText = await sitemapRes.text();
    expect(sitemapText).toContain('/high-school-flag-football-sanctioning-tracker');
    expect(sitemapText).toContain('/colleges/state/new-jersey');
    expect(sitemapText).toContain('/events/state/new-jersey');
    expect(sitemapText).toContain('/events/college-id-camps');
    // Expired event MUST be excluded from sitemap.xml
    expect(sitemapText).not.toContain('nj-fall-verification-combine-2025');

    // 2. Verify pre-rendered expired event static HTML sets noindex and strips SportsEvent JSON-LD
    const expiredRes = await request.get('/events/nj-fall-verification-combine-2025/index.html');
    expect(expiredRes.status()).toBe(200);
    const expiredHtml = await expiredRes.text();
    expect(expiredHtml).toContain('name="robots" content="noindex"');
    expect(expiredHtml).not.toContain('"@type":"SportsEvent"');
    expect(expiredHtml).toContain('Event Completed');

    // 3. Verify Sanctioning Tracker, NJ Flagship, State Cross-Links, Expired Event Banner, and JSON-LD across Desktop & Mobile
    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);

      // /high-school-flag-football-sanctioning-tracker
      await page.goto('/high-school-flag-football-sanctioning-tracker', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('sanctioning-hero')).toBeVisible();
      await expect(page.getByTestId('pseo-data-summary')).toBeVisible();
      await expect(page.getByTestId('last-updated-badge')).toBeVisible();
      const njShowcase = page.getByTestId('nj-flagship-showcase');
      await expect(njShowcase).toBeVisible();
      await expect(njShowcase).toContainText(/May 4, 2026/i);
      await expect(njShowcase).toContainText(/NJSIAA/i);
      await expect(njShowcase).toContainText(/Spring 2027/i);
      await expect(page.getByTestId('us-sanctioning-map')).toBeVisible();
      await expect(page.getByTestId('sanctioning-state-table').locator('tbody tr')).toHaveCount(50);
      await expect(page.getByTestId('pseo-conversion-cta')).toBeVisible();

      const trackerMeta = await page.evaluate(() => {
        const ld = document.querySelector('script[data-rushline-jsonld="true"]')?.textContent || '';
        return {
          ld,
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          hasStale320: /\b320\s*\+/.test(document.body.innerText || ''),
        };
      });
      expect(trackerMeta.ld).toContain('"@type":"ItemList"');
      expect(trackerMeta.hasStale320).toBe(false);
      expect(
        trackerMeta.scrollWidth,
        `Overflow on /high-school-flag-football-sanctioning-tracker at ${viewport.width}x${viewport.height}`
      ).toBeLessThanOrEqual(trackerMeta.innerWidth);

      // /colleges/state/new-jersey cross-links to /events/state/new-jersey
      await page.goto('/colleges/state/new-jersey', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('pseo-data-summary')).toBeVisible();
      await expect(page.getByTestId('crosslink-state-events')).toHaveAttribute('href', '/events/state/new-jersey');
      await expect(page.getByTestId('pseo-conversion-cta')).toBeVisible();
      const njCollegesAudit = await page.evaluate(() => ({
        ld: document.querySelector('script[data-rushline-jsonld="true"]')?.textContent || '',
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(njCollegesAudit.ld).toContain('"@type":"ItemList"');
      expect(njCollegesAudit.scrollWidth).toBeLessThanOrEqual(njCollegesAudit.innerWidth);

      // /events/state/new-jersey cross-links back to /colleges/state/new-jersey
      await page.goto('/events/state/new-jersey', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('crosslink-state-colleges')).toHaveAttribute('href', '/colleges/state/new-jersey');
      const njEventsOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(njEventsOverflow.scrollWidth).toBeLessThanOrEqual(njEventsOverflow.innerWidth);

      // Empty state fallback on state with 0 upcoming events (/events/state/wyoming)
      await page.goto('/events/state/wyoming', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('nearby-regional-events')).toBeVisible();
      await expect(page.getByTestId('submit-event-cta')).toBeVisible();

      // Expired event detail page shows completion banner, sets noindex, and strips SportsEvent JSON-LD
      await page.goto('/events/nj-fall-verification-combine-2025', { waitUntil: 'domcontentloaded' });
      const expiredBanner = page.getByTestId('expired-event-banner');
      await expect(expiredBanner).toBeVisible();
      await expect(expiredBanner).toContainText(/Event Completed — See Upcoming Events in New Jersey/i);
      const expiredDomCheck = await page.evaluate(() => ({
        robots: document.querySelector('meta[name="robots"]')?.getAttribute('content') || '',
        ld: document.querySelector('script[data-rushline-jsonld="true"]')?.textContent || '',
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(expiredDomCheck.robots).toBe('noindex');
      expect(expiredDomCheck.ld).not.toContain('SportsEvent');
      expect(expiredDomCheck.scrollWidth).toBeLessThanOrEqual(expiredDomCheck.innerWidth);
    }

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('Official DNA/RushLine event cards render with inverted navy/cyan styling (zero overlap) and /colleges supports conference search & dropdown filtering on 1280x800 and 390x844', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isBenignExternalResourceError(msg)) {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${msg.text()}${loc}`);
      }
    });

    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);

      // 1. Official DNA/RushLine event card inverted styling & pinning on /events
      await page.goto('/events', { waitUntil: 'domcontentloaded' });
      const allCards = page.getByTestId('event-card');
      await expect(allCards.first()).toBeVisible({ timeout: 15000 });

      let officialCard = page.locator('[data-testid="event-card"][data-official-rushline="true"]').first();
      if ((await officialCard.count()) === 0) {
        // Fallback to combines hub if live Firestore /events currently has zero active official events
        await page.goto('/events/combines-showcases', { waitUntil: 'domcontentloaded' });
        officialCard = page.locator('[data-testid="event-card"][data-official-rushline="true"]').first();
      }
      await expect(officialCard).toBeVisible({ timeout: 15000 });

      // When both official and third-party events exist on /events, official cards must be pinned first
      const firstCardIsOfficial = await page
        .getByTestId('event-card')
        .first()
        .getAttribute('data-official-rushline');
      expect(firstCardIsOfficial).toBe('true');

      // Assert inverted colors: Midnight Navy bg (#0A192F), Electric Cyan border (#00E5FF), Crisp White title (#FFFFFF), Electric Cyan CTA
      const cardStyles = await officialCard.evaluate((el) => {
        const cs = getComputedStyle(el);
        const titleEl = el.querySelector('[data-testid="event-card-title"]');
        const titleColor = titleEl ? getComputedStyle(titleEl).color : '';
        const ctaEl = el.querySelector('[data-testid="event-register-link"]');
        const ctaBg = ctaEl ? getComputedStyle(ctaEl).backgroundColor : '';
        const ctaColor = ctaEl ? getComputedStyle(ctaEl).color : '';
        return {
          bg: cs.backgroundColor,
          borderColor: cs.borderTopColor,
          borderWidth: cs.borderTopWidth,
          titleColor,
          ctaBg,
          ctaColor,
        };
      });
      expect(cardStyles.bg).toBe('rgb(10, 25, 47)');
      expect(cardStyles.borderColor).toBe('rgb(0, 229, 255)');
      expect(cardStyles.borderWidth).toBe('2px');
      expect(cardStyles.titleColor).toBe('rgb(255, 255, 255)');
      if (cardStyles.ctaBg) {
        expect(cardStyles.ctaBg).toBe('rgb(0, 229, 255)');
        expect(cardStyles.ctaColor).toBe('rgb(10, 25, 47)');
      }

      // Assert zero overlap between official badge and title, and zero horizontal overflow
      const officialBadge = officialCard.getByTestId('event-official-badge');
      const cardTitle = officialCard.getByTestId('event-card-title');
      await expect(officialBadge).toBeVisible();
      await expect(cardTitle).toBeVisible();
      const [badgeBox, titleBox] = await Promise.all([
        officialBadge.boundingBox(),
        cardTitle.boundingBox(),
      ]);
      expect(badgeBox && titleBox).toBeTruthy();
      expect(
        badgeBox.y + badgeBox.height,
        `Official badge overlapped event title at ${viewport.width}x${viewport.height}`
      ).toBeLessThanOrEqual(titleBox.y + 1);

      const eventsOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(eventsOverflow.scrollWidth).toBeLessThanOrEqual(eventsOverflow.innerWidth);

      // 2. College Directory conference search & dropdown filter on /colleges
      await page.goto('/colleges', { waitUntil: 'domcontentloaded' });
      const collegeCards = page.getByTestId('college-trading-card');
      await expect(collegeCards.first()).toBeVisible({ timeout: 15000 });

      // Wait for live Firestore college dataset hydration before snapshotting baseline counts & conferences
      const confSelect = page.getByTestId('college-conference-filter');
      await expect(confSelect).toBeVisible();
      await expect(confSelect).toHaveAttribute('data-colleges-hydrated', 'true', { timeout: 15000 });
      const totalVisible = await collegeCards.count();
      expect(totalVisible).toBeGreaterThan(20);

      // Verify dynamic Conference dropdown has "All Conferences" default and sorted unique options
      await expect(confSelect).toHaveValue('All');
      const confOptions = await confSelect.locator('option').allInnerTexts();
      expect(confOptions[0]).toBe('All Conferences');
      expect(confOptions.length).toBeGreaterThan(5);
      const nonAllConfs = confOptions.slice(1);
      expect(nonAllConfs).toEqual([...nonAllConfs].sort((a, b) => a.localeCompare(b)));

      // Pick a specific conference (prefer ECAC if present, otherwise first non-Independent conference)
      const targetConf =
        nonAllConfs.find((c) => /^ECAC$/i.test(c)) ||
        nonAllConfs.find((c) => !/^Independent$/i.test(c)) ||
        nonAllConfs[0];
      await confSelect.selectOption(targetConf);
      const filteredByDropdownCount = await collegeCards.count();
      expect(filteredByDropdownCount).toBeGreaterThan(0);
      expect(filteredByDropdownCount).toBeLessThan(totalVisible);

      // Every visible card matches the chosen conference
      const firstConfLabel = await collegeCards.first().getByTestId('college-card-conference').innerText();
      expect(firstConfLabel.trim().toLowerCase()).toBe(targetConf.toLowerCase());

      // Reset dropdown and verify text search matches by conference name
      await confSelect.selectOption('All');
      expect(await collegeCards.count()).toBe(totalVisible);

      const searchInput = page.getByTestId('college-directory-search');
      await searchInput.fill(targetConf);
      const filteredBySearchCount = await collegeCards.count();
      expect(filteredBySearchCount).toBeGreaterThan(0);
      expect(filteredBySearchCount).toBeLessThan(totalVisible);
      await searchInput.fill('');

      // Tiered cascading (Division + State) -> Conference filter & stale-selection auto-reset
      const divSelect = page.getByTestId('college-division-filter');
      const stateSelect = page.getByTestId('college-state-filter');
      await expect(divSelect).toBeVisible();
      await expect(stateSelect).toBeVisible();

      const getRenderedCardConferences = async () => {
        const labels = await page.locator('[data-testid="college-card-conference"]').allInnerTexts();
        return [...new Set(labels.map((s) => s.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
      };

      // 2a. Selecting Division alone narrows Conference options strictly to matching schools
      await divSelect.selectOption('NCAA DI');
      const d1ConfOptions = await confSelect.locator('option').allInnerTexts();
      expect(d1ConfOptions[0]).toBe('All Conferences');
      const d1Confs = d1ConfOptions.slice(1);
      expect(d1Confs.length).toBeGreaterThan(0);
      expect(d1Confs.length).toBeLessThan(nonAllConfs.length);
      expect(d1Confs).toEqual([...d1Confs].sort((a, b) => a.localeCompare(b)));
      expect(d1Confs).toEqual(await getRenderedCardConferences());

      // Pick a D1-specific conference (e.g. MEAC or Big South) that is not in NAIA
      const d1SpecificConf =
        d1Confs.find((c) => /^(MEAC|Big South|ECAC)$/i.test(c)) ||
        d1Confs.find((c) => !/^Independent$/i.test(c)) ||
        d1Confs[0];
      await confSelect.selectOption(d1SpecificConf);
      await expect(confSelect).toHaveValue(d1SpecificConf);
      expect(await collegeCards.count()).toBeGreaterThan(0);

      // Switching Division to NAIA must auto-reset the incompatible D1 conference back to "All"
      await divSelect.selectOption('NAIA');
      await expect(confSelect).toHaveValue('All');
      const naiaConfOptions = await confSelect.locator('option').allInnerTexts();
      expect(naiaConfOptions[0]).toBe('All Conferences');
      expect(naiaConfOptions.slice(1)).not.toContain(d1SpecificConf);
      expect(await collegeCards.count()).toBeGreaterThan(0);

      // 2b. Selecting State alone narrows Conference options strictly to matching schools
      await divSelect.selectOption('All');
      await stateSelect.selectOption('NC');
      const ncConfOptions = await confSelect.locator('option').allInnerTexts();
      expect(ncConfOptions[0]).toBe('All Conferences');
      const ncConfs = ncConfOptions.slice(1);
      expect(ncConfs.length).toBeGreaterThan(0);
      expect(ncConfs.length).toBeLessThan(nonAllConfs.length);
      expect(ncConfs).toEqual([...ncConfs].sort((a, b) => a.localeCompare(b)));
      expect(ncConfs).toEqual(await getRenderedCardConferences());

      // 2c. Combining Division + State further narrows Conference options strictly to matching schools
      await divSelect.selectOption('NCAA DI');
      const d1NcConfOptions = await confSelect.locator('option').allInnerTexts();
      expect(d1NcConfOptions[0]).toBe('All Conferences');
      const d1NcConfs = d1NcConfOptions.slice(1);
      expect(d1NcConfs.length).toBeGreaterThan(0);
      expect(d1NcConfs.length).toBeLessThan(d1Confs.length);
      expect(d1NcConfs.length).toBeLessThan(ncConfs.length);
      expect(d1NcConfs).toEqual([...d1NcConfs].sort((a, b) => a.localeCompare(b)));
      expect(d1NcConfs).toEqual(await getRenderedCardConferences());

      // Pick a conference in (NCAA DI + NC), then switch State to CA -> stale selection must auto-reset to "All"
      const d1NcConf = d1NcConfs.find((c) => /^(MEAC|Big South)$/i.test(c)) || d1NcConfs[0];
      await confSelect.selectOption(d1NcConf);
      await expect(confSelect).toHaveValue(d1NcConf);
      expect(await collegeCards.count()).toBeGreaterThan(0);

      await stateSelect.selectOption('CA');
      await expect(confSelect).toHaveValue('All');
      const d1CaConfOptions = await confSelect.locator('option').allInnerTexts();
      expect(d1CaConfOptions[0]).toBe('All Conferences');
      expect(d1CaConfOptions.slice(1)).not.toContain(d1NcConf);
      expect(d1CaConfOptions.slice(1)).toEqual(await getRenderedCardConferences());

      // 2d. Switching State alone with Division = "All" also resets an incompatible Conference selection
      await divSelect.selectOption('All');
      await stateSelect.selectOption('PA');
      const paConfs = (await confSelect.locator('option').allInnerTexts()).slice(1);
      const paSpecificConf =
        paConfs.find((c) => /^(ECAC|Middle Atlantic|Central Atlantic|Atlantic East)$/i.test(c)) ||
        paConfs.find((c) => !/^(Independent|Club)$/i.test(c)) ||
        paConfs[0];
      await confSelect.selectOption(paSpecificConf);
      await expect(confSelect).toHaveValue(paSpecificConf);

      await stateSelect.selectOption('CA');
      await expect(confSelect).toHaveValue('All');
      const caConfs = (await confSelect.locator('option').allInnerTexts()).slice(1);
      expect(caConfs).not.toContain(paSpecificConf);
      expect(caConfs).toEqual(await getRenderedCardConferences());

      // 2e. Division + State combo with 0 conferences shows only "All Conferences" (disabled, zero crash)
      await divSelect.selectOption('3C2A');
      await stateSelect.selectOption('NY');
      await expect(confSelect).toHaveValue('All');
      await expect(confSelect).toBeDisabled();
      expect(await confSelect.locator('option').allInnerTexts()).toEqual(['All Conferences']);
      await expect(page.getByText(/No Programs Match Your Filters/i)).toBeVisible();

      // Reset Division & State back to All restores full enabled conference list
      await divSelect.selectOption('All');
      await stateSelect.selectOption('All');
      await expect(confSelect).toBeEnabled();
      expect((await confSelect.locator('option').allInnerTexts()).length).toBe(confOptions.length);

      const collegesOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(collegesOverflow.scrollWidth).toBeLessThanOrEqual(collegesOverflow.innerWidth);
    }

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('Accessibility & SEO Gate: zero <img> elements missing alt across public routes and pre-rendered dist HTML', async ({ page }) => {
    const publicRoutes = [
      { path: '/', readySelector: '[data-testid="live-on-rushline-band"]' },
      { path: '/leaderboard', readySelector: '[data-testid="leaderboard-preview-row"]' },
      { path: '/colleges', readySelector: '[data-testid="college-trading-card"]' },
      { path: '/events', readySelector: '[data-testid="event-card"]' },
      { path: '/for-athletes', readySelector: 'h1' },
      { path: '/for-parents', readySelector: 'h1' },
      { path: '/for-recruiters', readySelector: 'h1' },
      { path: '/high-school-flag-football-sanctioning-tracker', readySelector: '[data-testid="sanctioning-hero"]' },
      { path: '/about', readySelector: 'h1' },
      { path: '/guides/film-guide', readySelector: 'h1' },
    ];

    for (const route of publicRoutes) {
      await page.goto(route.path, { waitUntil: 'domcontentloaded' });
      await expect(page.locator(route.readySelector).first()).toBeVisible({ timeout: 15000 });

      const missingAltCount = await page.locator('img:not([alt])').count();
      expect(
        missingAltCount,
        `Found ${missingAltCount} <img> element(s) missing an alt attribute on ${route.path}`
      ).toBe(0);

      // Any empty alt="" must belong to a decorative element marked aria-hidden="true"
      const nonDecorativeEmptyAlts = await page.evaluate(() => {
        const imgs = Array.from(document.querySelectorAll('img[alt=""]'));
        return imgs
          .filter((img) => !img.closest('[aria-hidden="true"]'))
          .map((img) => img.getAttribute('src') || img.outerHTML.slice(0, 120));
      });
      expect(
        nonDecorativeEmptyAlts,
        `Found empty alt="" without aria-hidden="true" on ${route.path}: ${nonDecorativeEmptyAlts.join(', ')}`
      ).toEqual([]);
    }

    // Also verify every pre-rendered HTML file in dist/ has zero <img> tags missing alt=
    const distDir = path.resolve(process.cwd(), 'dist');
    const htmlFiles = [];
    const walkDist = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) walkDist(fullPath);
        else if (entry.name.endsWith('.html')) htmlFiles.push(fullPath);
      }
    };
    walkDist(distDir);
    expect(htmlFiles.length).toBeGreaterThan(10);

    const distMissingAlt = [];
    const imgTagRegex = /<img\b[^>]*>/gi;
    for (const file of htmlFiles) {
      const html = fs.readFileSync(file, 'utf8');
      let match;
      while ((match = imgTagRegex.exec(html)) !== null) {
        if (!/\balt\s*=/i.test(match[0])) {
          distMissingAlt.push(`${path.relative(distDir, file)}: ${match[0].slice(0, 140)}`);
        }
      }
    }
    expect(
      distMissingAlt,
      `Pre-rendered dist HTML contains <img> tags missing alt=: ${distMissingAlt.slice(0, 10).join(' | ')}`
    ).toEqual([]);
  });

  test('SEO Structured Data Gate: all pre-rendered Organization, BreadcrumbList, Article, Dataset, and SportsEvent JSON-LD blocks in dist/**/*.html are valid', async () => {
    const distDir = path.resolve(process.cwd(), 'dist');
    const publicDir = path.resolve(process.cwd(), 'public');
    const htmlFiles = [];
    const walkDist = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) walkDist(fullPath);
        else if (entry.name.endsWith('.html')) htmlFiles.push(fullPath);
      }
    };
    walkDist(distDir);
    expect(htmlFiles.length).toBeGreaterThan(10);

    const aggregatorBlocklist = [
      'fieldlevel.com',
      'ncsasports.org',
      'sportsrecruits.com',
      'berecruited.com',
      'captainu.com',
      'news.google.com',
    ];

    const isValidCalendarDate = (y, m, d) => {
      if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
      const dt = new Date(Date.UTC(y, m - 1, d));
      return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
    };

    const isStrictIso8601 = (val) => {
      if (typeof val !== 'string') return false;
      const trimmed = val.trim();
      const dateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (dateOnly) {
        return isValidCalendarDate(Number(dateOnly[1]), Number(dateOnly[2]), Number(dateOnly[3]));
      }
      const dateTime = trimmed.match(
        /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(Z|([+-])(\d{2}):(\d{2}))$/
      );
      if (!dateTime) return false;
      const validCal = isValidCalendarDate(
        Number(dateTime[1]),
        Number(dateTime[2]),
        Number(dateTime[3])
      );
      const hh = Number(dateTime[4]);
      const mm = Number(dateTime[5]);
      const ss = dateTime[6] !== undefined ? Number(dateTime[6]) : 0;
      if (!validCal || hh > 23 || mm > 59 || ss > 59) return false;
      if (dateTime[7] !== 'Z' && (Number(dateTime[9]) > 23 || Number(dateTime[10]) > 59)) {
        return false;
      }
      return !Number.isNaN(Date.parse(trimmed));
    };

    const isValidHttpsUrl = (val) => {
      if (typeof val !== 'string' || !val.startsWith('https://')) return false;
      try {
        return new URL(val).protocol === 'https:';
      } catch {
        return false;
      }
    };

    const extractNodesByType = (node, targetType, out = []) => {
      if (!node || typeof node !== 'object') return out;
      if (Array.isArray(node)) {
        for (const item of node) extractNodesByType(item, targetType, out);
        return out;
      }
      const nodeType = node['@type'];
      if (nodeType === targetType || (Array.isArray(nodeType) && nodeType.includes(targetType))) {
        out.push(node);
      }
      if (Array.isArray(node['@graph'])) {
        for (const child of node['@graph']) extractNodesByType(child, targetType, out);
      }
      return out;
    };

    const scriptRegex = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    let totalSportsEventBlocks = 0;
    let totalBreadcrumbBlocks = 0;
    let totalGuideArticleFiles = 0;
    let homeOrgValidated = false;
    let njCollegeBreadcrumbValidated = false;
    let activeEventBreadcrumbValidated = false;
    let guideBreadcrumbValidated = false;
    let sanctioningDatasetValidated = false;
    const violations = [];

    for (const file of htmlFiles) {
      const rel = path.relative(distDir, file).replace(/\\/g, '/');
      const html = fs.readFileSync(file, 'utf8');
      const isNoindex = /<meta\s+name="robots"\s+content="noindex"/i.test(html);
      const isGuideRoute = /^guides\/[^/]+\/index\.html$/.test(rel);
      const isSanctioningRoute = rel === 'high-school-flag-football-sanctioning-tracker/index.html';

      const pageOrgNodes = [];
      const pageBreadcrumbNodes = [];
      const pageArticleNodes = [];
      const pageDatasetNodes = [];
      const pageSportsEventNodes = [];

      let match;
      while ((match = scriptRegex.exec(html)) !== null) {
        let parsed;
        try {
          parsed = JSON.parse(match[1]);
        } catch (err) {
          violations.push(`${rel}: invalid JSON-LD (${err.message})`);
          continue;
        }

        // Guard against deprecated or ineligible schema types
        for (const disallowedType of ['FAQPage', 'HowTo', 'Product']) {
          if (extractNodesByType(parsed, disallowedType).length > 0) {
            violations.push(`${rel}: emitted disallowed schema type ${disallowedType}`);
          }
        }

        pageOrgNodes.push(...extractNodesByType(parsed, 'Organization'));
        pageBreadcrumbNodes.push(...extractNodesByType(parsed, 'BreadcrumbList'));
        pageArticleNodes.push(...extractNodesByType(parsed, 'Article'));
        pageDatasetNodes.push(...extractNodesByType(parsed, 'Dataset'));
        pageSportsEventNodes.push(...extractNodesByType(parsed, 'SportsEvent'));
      }

      // 1. Validate Organization on /
      if (rel === 'index.html') {
        if (pageOrgNodes.length === 0) {
          violations.push('index.html: missing Organization JSON-LD');
        } else {
          for (const org of pageOrgNodes) {
            if (org.name !== 'RushLine Ratings') {
              violations.push(`index.html: invalid Organization.name (${JSON.stringify(org.name)})`);
            }
            if (!isValidHttpsUrl(org.url)) {
              violations.push(`index.html: invalid Organization.url (${JSON.stringify(org.url)})`);
            }
            const logoUrl = typeof org.logo === 'string' ? org.logo : org.logo?.url;
            if (!isValidHttpsUrl(logoUrl)) {
              violations.push(`index.html: invalid Organization.logo (${JSON.stringify(org.logo)})`);
            }
            if (!org.email || !String(org.email).includes('@')) {
              violations.push(`index.html: missing Organization.email`);
            }
            if (!Array.isArray(org.sameAs) || org.sameAs.length === 0 || !org.sameAs.every(isValidHttpsUrl)) {
              violations.push(`index.html: invalid Organization.sameAs (${JSON.stringify(org.sameAs)})`);
            }
          }
          homeOrgValidated = true;
        }
      }

      // 2. Validate every emitted BreadcrumbList (sequential 1-indexed positions & absolute HTTPS item URLs)
      for (const crumb of pageBreadcrumbNodes) {
        totalBreadcrumbBlocks += 1;
        const elems = Array.isArray(crumb.itemListElement) ? crumb.itemListElement : [];
        if (elems.length < 2) {
          violations.push(`${rel}: BreadcrumbList must contain at least 2 items (got ${elems.length})`);
        }
        elems.forEach((el, idx) => {
          if (el['@type'] !== 'ListItem') {
            violations.push(`${rel}: BreadcrumbList item ${idx + 1} missing @type ListItem`);
          }
          if (el.position !== idx + 1) {
            violations.push(`${rel}: BreadcrumbList position expected ${idx + 1}, got ${el.position}`);
          }
          if (typeof el.name !== 'string' || !el.name.trim()) {
            violations.push(`${rel}: BreadcrumbList item ${idx + 1} missing name`);
          }
          if (typeof el.item !== 'string' || !el.item.startsWith('https://www.rushlineratings.com/')) {
            violations.push(`${rel}: BreadcrumbList item ${idx + 1} non-canonical HTTPS URL (${JSON.stringify(el.item)})`);
          }
        });
      }

      if (rel === 'colleges/state/new-jersey/index.html') {
        if (pageBreadcrumbNodes.length === 0) {
          violations.push(`${rel}: missing BreadcrumbList JSON-LD`);
        } else {
          njCollegeBreadcrumbValidated = true;
        }
      }
      if (pageSportsEventNodes.length > 0 && /^events\/[^/]+\/index\.html$/.test(rel)) {
        if (pageBreadcrumbNodes.length === 0) {
          violations.push(`${rel}: active /events/[slug] missing BreadcrumbList JSON-LD`);
        } else {
          activeEventBreadcrumbValidated = true;
        }
      }

      // 3. Validate Article + BreadcrumbList on every /guides/* HTML file
      if (isGuideRoute) {
        totalGuideArticleFiles += 1;
        if (pageBreadcrumbNodes.length === 0) {
          violations.push(`${rel}: guide route missing BreadcrumbList JSON-LD`);
        } else {
          guideBreadcrumbValidated = true;
        }
        if (pageArticleNodes.length === 0) {
          violations.push(`${rel}: guide route missing Article JSON-LD`);
        }
        for (const art of pageArticleNodes) {
          if (typeof art.headline !== 'string' || !art.headline.trim()) {
            violations.push(`${rel}: Article missing headline`);
          }
          if (typeof art.description !== 'string' || !art.description.trim()) {
            violations.push(`${rel}: Article missing description`);
          }
          if (!isValidHttpsUrl(art.image)) {
            violations.push(`${rel}: Article missing valid HTTPS image (${JSON.stringify(art.image)})`);
          }
          if (!isStrictIso8601(art.datePublished)) {
            violations.push(`${rel}: Article invalid ISO-8601 datePublished (${JSON.stringify(art.datePublished)})`);
          }
          if (!isStrictIso8601(art.dateModified)) {
            violations.push(`${rel}: Article invalid ISO-8601 dateModified (${JSON.stringify(art.dateModified)})`);
          }
          if (!art.author?.name || !art.publisher?.name) {
            violations.push(`${rel}: Article missing author/publisher Organization`);
          }
        }
      }

      // 4. Validate Dataset + BreadcrumbList on /high-school-flag-football-sanctioning-tracker
      if (isSanctioningRoute) {
        if (pageBreadcrumbNodes.length === 0) {
          violations.push(`${rel}: sanctioning tracker missing BreadcrumbList JSON-LD`);
        }
        if (pageDatasetNodes.length === 0) {
          violations.push(`${rel}: sanctioning tracker missing Dataset JSON-LD`);
        } else {
          for (const ds of pageDatasetNodes) {
            if (typeof ds.name !== 'string' || !ds.name.trim()) {
              violations.push(`${rel}: Dataset missing name`);
            }
            if (typeof ds.description !== 'string' || !ds.description.trim()) {
              violations.push(`${rel}: Dataset missing description`);
            }
            if (!isValidHttpsUrl(ds.url)) {
              violations.push(`${rel}: Dataset invalid url (${JSON.stringify(ds.url)})`);
            }
            if (!ds.creator || ds.creator['@type'] !== 'Organization' || !ds.creator.name) {
              violations.push(`${rel}: Dataset missing Organization creator`);
            }
            const dists = Array.isArray(ds.distribution) ? ds.distribution : [];
            if (dists.length < 3) {
              violations.push(`${rel}: Dataset expected >= 3 DataDownload distributions (got ${dists.length})`);
            }
            for (const d of dists) {
              if (d['@type'] !== 'DataDownload' || d.encodingFormat !== 'application/json') {
                violations.push(`${rel}: Dataset distribution invalid DataDownload (${JSON.stringify(d)})`);
                continue;
              }
              if (!isValidHttpsUrl(d.contentUrl)) {
                violations.push(`${rel}: Dataset distribution invalid contentUrl (${JSON.stringify(d.contentUrl)})`);
                continue;
              }
              const feedPath = new URL(d.contentUrl).pathname.replace(/^\/+/, '');
              const pubFeedFile = path.join(publicDir, feedPath);
              const distFeedFile = path.join(distDir, feedPath);
              if (!fs.existsSync(pubFeedFile)) {
                violations.push(`${rel}: Dataset distribution missing public file (${feedPath})`);
              }
              if (!fs.existsSync(distFeedFile)) {
                violations.push(`${rel}: Dataset distribution missing dist file (${feedPath})`);
              } else {
                const rawFeed = fs.readFileSync(distFeedFile, 'utf8');
                try {
                  JSON.parse(rawFeed);
                } catch (err) {
                  violations.push(`${rel}: Dataset distribution invalid JSON in ${feedPath} (${err.message})`);
                }
                if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(rawFeed)) {
                  violations.push(`${rel}: Dataset distribution ${feedPath} leaked an email address`);
                }
              }
            }
          }
          sanctioningDatasetValidated = true;
        }
      }

      // 5. Validate every emitted SportsEvent block
      for (const ev of pageSportsEventNodes) {
        totalSportsEventBlocks += 1;

        if (rel === 'events/index.html') {
          violations.push(`${rel}: /events directory hub must not emit SportsEvent JSON-LD`);
        }
        if (isNoindex) {
          violations.push(`${rel}: noindex/expired page leaked SportsEvent JSON-LD`);
        }

        // Critical: valid strict ISO-8601 startDate
        if (!isStrictIso8601(ev.startDate)) {
          violations.push(`${rel}: missing or invalid ISO-8601 startDate (${JSON.stringify(ev.startDate)})`);
        }

        // Recommended: valid strict ISO-8601 endDate >= startDate
        if (!isStrictIso8601(ev.endDate)) {
          violations.push(`${rel}: missing or invalid ISO-8601 endDate (${JSON.stringify(ev.endDate)})`);
        } else if (
          isStrictIso8601(ev.startDate) &&
          ev.endDate.slice(0, 10) < ev.startDate.slice(0, 10)
        ) {
          violations.push(`${rel}: endDate (${ev.endDate}) precedes startDate (${ev.startDate})`);
        }

        // Recommended: absolute HTTPS image URL
        const images = Array.isArray(ev.image) ? ev.image : [ev.image];
        const validHttpsImages = images.filter(isValidHttpsUrl);
        if (validHttpsImages.length === 0) {
          violations.push(`${rel}: missing or non-HTTPS image (${JSON.stringify(ev.image)})`);
        }

        // Recommended: performer Organization with non-empty name
        if (
          !ev.performer ||
          ev.performer['@type'] !== 'Organization' ||
          typeof ev.performer.name !== 'string' ||
          !ev.performer.name.trim()
        ) {
          violations.push(`${rel}: missing or invalid performer (${JSON.stringify(ev.performer)})`);
        }

        // Optional offers (only when primary non-aggregator registration URL exists)
        if (ev.offers !== undefined) {
          if (!ev.offers || ev.offers['@type'] !== 'Offer') {
            violations.push(`${rel}: invalid offers @type (${JSON.stringify(ev.offers)})`);
          } else {
            if (ev.offers.availability !== 'https://schema.org/InStock') {
              violations.push(`${rel}: unexpected offers.availability (${JSON.stringify(ev.offers.availability)})`);
            }
            try {
              const offerParsed = new URL(ev.offers.url);
              if (offerParsed.protocol !== 'https:' && offerParsed.protocol !== 'http:') {
                violations.push(`${rel}: non-HTTP offers.url (${ev.offers.url})`);
              }
              const host = offerParsed.hostname.toLowerCase().replace(/^www\./, '');
              if (aggregatorBlocklist.some((b) => host === b || host.endsWith(`.${b}`))) {
                violations.push(`${rel}: offers.url uses blocked aggregator domain (${ev.offers.url})`);
              }
            } catch {
              violations.push(`${rel}: invalid offers.url (${JSON.stringify(ev.offers.url)})`);
            }
            if (ev.offers.price !== undefined) {
              if (typeof ev.offers.price !== 'number' || !Number.isFinite(ev.offers.price) || ev.offers.price < 0) {
                violations.push(`${rel}: invalid numeric offers.price (${JSON.stringify(ev.offers.price)})`);
              }
              if (ev.offers.priceCurrency !== 'USD') {
                violations.push(`${rel}: missing USD offers.priceCurrency when price is set`);
              }
            } else if (ev.offers.priceCurrency !== undefined) {
              violations.push(`${rel}: offers.priceCurrency emitted without numeric price`);
            }
          }
        }
      }
    }

    expect(homeOrgValidated, 'Expected Organization JSON-LD on dist/index.html').toBe(true);
    expect(njCollegeBreadcrumbValidated, 'Expected BreadcrumbList JSON-LD on /colleges/state/new-jersey').toBe(true);
    expect(activeEventBreadcrumbValidated, 'Expected BreadcrumbList JSON-LD on active /events/[slug]').toBe(true);
    expect(guideBreadcrumbValidated, 'Expected BreadcrumbList JSON-LD on /guides/*').toBe(true);
    expect(totalBreadcrumbBlocks, 'Expected BreadcrumbList blocks across nested routes').toBeGreaterThan(50);
    expect(totalGuideArticleFiles, 'Expected >= 4 pre-rendered /guides/* Article pages').toBeGreaterThanOrEqual(4);
    expect(sanctioningDatasetValidated, 'Expected Dataset JSON-LD on /high-school-flag-football-sanctioning-tracker').toBe(true);
    expect(
      totalSportsEventBlocks,
      'Expected at least 1 pre-rendered /events/[slug] page with valid SportsEvent JSON-LD in dist/'
    ).toBeGreaterThan(0);
    expect(
      violations,
      `Structured Data JSON-LD gate violations:\n${violations.slice(0, 15).join('\n')}`
    ).toEqual([]);
  });

  test('Athlete ease-of-use: quick filter pill bars on /colleges & /events, plain-English metric tooltips, and zero overflow on desktop (1280x800) & mobile (390x844)', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isBenignExternalResourceError(msg)) {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${msg.text()}${loc}`);
      }
    });

    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);

      // 1. /colleges 3-button quick filter pill bar (My State / Nearby Region / All Schools dynamic count)
      await page.goto('/colleges', { waitUntil: 'domcontentloaded' });
      const collegeQuickBar = page.getByTestId('colleges-quick-filter-bar');
      await expect(collegeQuickBar).toBeVisible({ timeout: 15000 });
      await expect(page.getByTestId('colleges-quick-my-state')).toBeVisible();
      await expect(page.getByTestId('colleges-quick-nearby-region')).toBeVisible();
      const allSchoolsBtn = page.getByTestId('colleges-quick-all');
      await expect(allSchoolsBtn).toBeVisible();
      const allSchoolsLabel = (await allSchoolsBtn.innerText()).trim();
      expect(allSchoolsLabel).toMatch(/All Schools\s*\(\d{3}\+?\)/i);
      expect(allSchoolsLabel).not.toContain('320+');

      // Clicking Nearby Region filters cleanly and clicking All Schools restores full list
      await page.getByTestId('colleges-quick-nearby-region').click();
      await expect(page.getByTestId('colleges-quick-nearby-region')).toHaveAttribute('aria-pressed', 'true');
      await allSchoolsBtn.click();
      await expect(allSchoolsBtn).toHaveAttribute('aria-pressed', 'true');

      const collegesOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        collegesOverflow.scrollWidth,
        `Horizontal overflow on /colleges at ${viewport.width}x${viewport.height}`
      ).toBeLessThanOrEqual(collegesOverflow.innerWidth);

      // 2. /events 3-button quick filter pill bar + 0-event state Nearby Regional Events fallback preserved
      await page.goto('/events', { waitUntil: 'domcontentloaded' });
      const eventsQuickBar = page.getByTestId('events-quick-filter-bar');
      await expect(eventsQuickBar).toBeVisible({ timeout: 15000 });
      await expect(page.getByTestId('events-quick-my-state')).toBeVisible();
      await expect(page.getByTestId('events-quick-nearby-region')).toBeVisible();
      const eventsAllBtn = page.getByTestId('events-quick-all');
      await expect(eventsAllBtn).toBeVisible();
      expect((await eventsAllBtn.innerText()).trim()).not.toContain('320+');

      const eventsOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        eventsOverflow.scrollWidth,
        `Horizontal overflow on /events at ${viewport.width}x${viewport.height}`
      ).toBeLessThanOrEqual(eventsOverflow.innerWidth);

      // 3. Plain-English RushLine Score "?" tooltip on /leaderboard & public profile (tap-friendly on mobile)
      await page.goto('/leaderboard', { waitUntil: 'domcontentloaded' });
      const firstRow = page.getByTestId('leaderboard-preview-row').first();
      await expect(firstRow).toBeVisible({ timeout: 15000 });

      const lbTooltipTrigger =
        viewport.width >= 640
          ? page.getByTestId('tooltip-leaderboard-score')
          : page.getByTestId('tooltip-leaderboard-score-mobile');
      await expect(lbTooltipTrigger).toBeVisible();
      await lbTooltipTrigger.click();
      const tooltipEl = page.getByRole('tooltip');
      await expect(tooltipEl).toBeVisible();
      await expect(tooltipEl).toContainText(
        /Your overall athleticism rating out of 100 based on timed speed and drill scores\./i
      );
      await page.keyboard.press('Escape');
      await expect(tooltipEl).toBeHidden();

      // Navigate into public profile and confirm RushLine Score tooltip renders cleanly without overflow
      await firstRow.click();
      await expect(page).toHaveURL(/\/player\//);
      const profileScoreTip = page.getByTestId('tooltip-rushline-score');
      await expect(profileScoreTip).toBeVisible({ timeout: 10000 });
      await profileScoreTip.click();
      await expect(page.getByRole('tooltip')).toContainText(
        /Your overall athleticism rating out of 100 based on timed speed and drill scores\./i
      );
      await page.keyboard.press('Escape');

      const profileOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        profileOverflow.scrollWidth,
        `Horizontal overflow on /player/* at ${viewport.width}x${viewport.height}`
      ).toBeLessThanOrEqual(profileOverflow.innerWidth);
    }

    // Confirm existing 0-event state page Nearby Regional Events fallback remains intact
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/events/state/wyoming', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('nearby-regional-events')).toBeVisible({ timeout: 10000 });

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('Verified athletes display exact non-zero RushLine Score parity across homepage, /leaderboard, and Profile Page on 1280x800 and 390x844 (never 0.0)', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isBenignExternalResourceError(msg)) {
        const loc = msg.location()?.url ? ` (${msg.location().url})` : '';
        consoleErrors.push(`${msg.text()}${loc}`);
      }
    });

    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);

      // 1. Homepage Live on RushLine band verified preview rows never display 0.0
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      const liveBand = page.getByTestId('live-on-rushline-band');
      await liveBand.scrollIntoViewIfNeeded();
      const homeRows = liveBand.getByTestId('leaderboard-preview-row');
      await expect(homeRows.first()).toBeVisible({ timeout: 15000 });
      const homeRowCount = await homeRows.count();
      expect(homeRowCount).toBeGreaterThan(0);

      for (let i = 0; i < homeRowCount; i++) {
        const row = homeRows.nth(i);
        const hasVerifiedShield =
          (await row.locator('img[src="/images/brand/verified-badge.webp"][alt="RushLine Verified"]').count()) > 0;
        if (hasVerifiedShield) {
          const scoreText = (await row.getByTestId('leaderboard-row-score').innerText()).trim();
          expect(scoreText, `Homepage verified row ${i + 1} rendered 0.0`).not.toBe('0.0');
          expect(scoreText).toMatch(/^[1-9]\d*\.\d$/);
        }
      }

      // 2. /leaderboard verified preview rows never display 0.0 and match Profile Page header score exactly
      await page.goto('/leaderboard', { waitUntil: 'domcontentloaded' });
      const lbRows = page.getByTestId('leaderboard-preview-row');
      await expect(lbRows.first()).toBeVisible({ timeout: 15000 });
      const lbCount = await lbRows.count();
      expect(lbCount).toBeGreaterThan(0);

      let firstVerifiedRowIdx = -1;
      let firstVerifiedLbScore = '';
      for (let i = 0; i < lbCount; i++) {
        const row = lbRows.nth(i);
        const hasVerifiedShield =
          (await row.locator('img[src="/images/brand/verified-badge.webp"][alt="RushLine Verified"]').count()) > 0;
        if (hasVerifiedShield) {
          const scoreText = (await row.getByTestId('leaderboard-row-score').innerText()).trim();
          expect(scoreText, `/leaderboard verified row ${i + 1} rendered 0.0`).not.toBe('0.0');
          expect(scoreText).toMatch(/^[1-9]\d*\.\d$/);
          if (firstVerifiedRowIdx === -1) {
            firstVerifiedRowIdx = i;
            firstVerifiedLbScore = scoreText;
          }
        }
      }

      expect(firstVerifiedRowIdx).toBeGreaterThanOrEqual(0);
      await lbRows.nth(firstVerifiedRowIdx).click();
      await expect(page).toHaveURL(/\/player\//);
      await expect(page.locator('h1').first()).toBeVisible({ timeout: 10000 });

      const profileScoreText = (await page.getByTestId('profile-header-score-value').innerText()).trim();
      expect(profileScoreText).not.toBe('0.0');
      expect(profileScoreText).toBe(firstVerifiedLbScore);
    }

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });
});
