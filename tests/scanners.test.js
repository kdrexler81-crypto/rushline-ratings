import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';

import {
  normalizeNewsUrl,
  sortApprovedNews,
  formatNewsDate,
  buildNewsUpdatePayload,
} from '../src/utils/newsWire.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

const {
  normalizeSourceUrl,
  parseOriginalPublishedAt,
  preserveImmutablePublishedAt,
  buildExistingNewsUrlSet,
  runNewsScan,
} = require('../functions/newsScanner.js');

const {
  isAggregatorUrl,
  computeCollegeDiff,
  runCollegeScan,
} = require('../functions/collegeScanner.js');

/**
 * Lightweight in-memory Firestore mock supporting collections, docs, add, get, set(merge).
 */
function createInMemoryDb(initialCollections = {}) {
  const store = new Map();
  let seq = 1;

  for (const [colPath, docs] of Object.entries(initialCollections)) {
    const colMap = new Map();
    for (const [docId, data] of Object.entries(docs)) {
      colMap.set(docId, { ...data });
    }
    store.set(colPath, colMap);
  }

  const getColMap = (colPath) => {
    if (!store.has(colPath)) store.set(colPath, new Map());
    return store.get(colPath);
  };

  const makeCollectionRef = (colPath) => ({
    doc: (docId) => makeDocRef(colPath, docId || `auto-${seq++}`),
    add: async (data) => {
      const id = `auto-${seq++}`;
      getColMap(colPath).set(id, { ...data });
      return { id };
    },
    get: async () => {
      const entries = Array.from(getColMap(colPath).entries()).map(([id, data]) => ({
        id,
        exists: true,
        data: () => ({ ...data }),
      }));
      return {
        docs: entries,
        forEach: (cb) => entries.forEach(cb),
      };
    },
  });

  const makeDocRef = (colPath, docId) => ({
    id: docId,
    collection: (subName) => makeCollectionRef(`${colPath}/${docId}/${subName}`),
    get: async () => {
      const colMap = getColMap(colPath);
      const exists = colMap.has(docId);
      return {
        id: docId,
        exists,
        data: () => (exists ? { ...colMap.get(docId) } : undefined),
      };
    },
    set: async (data, opts = {}) => {
      const colMap = getColMap(colPath);
      const prev = opts.merge && colMap.has(docId) ? colMap.get(docId) : {};
      colMap.set(docId, { ...prev, ...data });
    },
    update: async (data) => {
      const colMap = getColMap(colPath);
      const prev = colMap.get(docId) || {};
      colMap.set(docId, { ...prev, ...data });
    },
  });

  return {
    collection: (name) => makeCollectionRef(name),
    _dumpCollection: (colPath) =>
      Array.from(getColMap(colPath).entries()).map(([id, data]) => ({ id, ...data })),
    _getDoc: (colPath, docId) => getColMap(colPath).get(docId) || null,
  };
}

describe('Step 2.9 -- News Wire Fix & URL Normalization', () => {
  it('removes hardcoded fallback articles from PublicHub.jsx', () => {
    const publicHubSource = readFileSync(
      path.resolve(__dirname, '../src/pages/PublicHub.jsx'),
      'utf8'
    );
    expect(publicHubSource).not.toContain('Flag Football Officially Added to the 2028 LA Olympic Games');
    expect(publicHubSource).not.toContain("NAIA Announces Continued Expansion of Women's Flag Football Programs");
    expect(publicHubSource).not.toContain('const webNews = [');
    expect(publicHubSource).toContain("where('status', '==', 'approved')");
  });

  it('normalizes URLs identically across backend and frontend (lowercase host, strip www., trailing slash, utm_* params)', () => {
    const variants = [
      'https://WWW.BreakAwayData.com/flag-football/story-1/?utm_source=twitter&utm_medium=social&id=42',
      'https://breakawaydata.com/flag-football/story-1?id=42&UTM_CAMPAIGN=spring2027',
      'https://www.breakawaydata.com/flag-football/story-1/?id=42#top',
    ];
    const expected = 'https://breakawaydata.com/flag-football/story-1?id=42';

    for (const v of variants) {
      expect(normalizeSourceUrl(v)).toBe(expected);
      expect(normalizeNewsUrl(v)).toBe(expected);
    }

    expect(normalizeSourceUrl('https://WWW.NAIA.org/')).toBe('https://naia.org');
    expect(normalizeNewsUrl('https://WWW.NAIA.org/')).toBe('https://naia.org');
    expect(normalizeSourceUrl('javascript:alert(1)')).toBe('');
    expect(normalizeNewsUrl('javascript:alert(1)')).toBe('');
  });

  it('sortApprovedNews filters strictly status === approved and sorts by original publishedAt descending', () => {
    const tOld = Date.parse('2026-12-01T12:00:00Z');
    const tMid = Date.parse('2026-12-10T12:00:00Z');
    const tNew = Date.parse('2026-12-18T12:00:00Z');

    const mixed = [
      { id: 'pending-1', title: 'Pending Story', status: 'pending', publishedAt: tNew + 10000 },
      { id: 'rejected-1', title: 'Rejected Story', status: 'rejected', publishedAt: tNew + 20000 },
      { id: 'legacy-no-status', title: 'No Status Story', publishedAt: tNew + 30000 },
      { id: 'approved-old', title: 'Old Approved', status: 'approved', publishedAt: tOld },
      { id: 'approved-new', title: 'New Approved', status: 'approved', publishedAt: tNew },
      { id: 'approved-mid', title: 'Mid Approved', status: 'approved', publishedAt: tMid },
    ];

    const result = sortApprovedNews(mixed);
    expect(result.map((r) => r.id)).toEqual(['approved-new', 'approved-mid', 'approved-old']);
    expect(formatNewsDate(result[0])).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);
  });

  it('preserves immutable publishedAt across backend and frontend update helpers', () => {
    const originalPublishedAt = Date.parse('2026-11-15T14:30:00Z');
    const existing = {
      id: 'n1',
      title: 'Original Title',
      status: 'pending',
      publishedAt: originalPublishedAt,
    };

    const backendSafe = preserveImmutablePublishedAt(existing, {
      title: 'Edited Title',
      status: 'approved',
      publishedAt: Date.now(),
    });
    expect(backendSafe.publishedAt).toBeUndefined();
    expect(backendSafe.title).toBe('Edited Title');

    const frontendSafe = buildNewsUpdatePayload(existing, {
      title: 'Edited Title',
      status: 'approved',
      publishedAt: Date.now(),
    });
    expect(frontendSafe.publishedAt).toBeUndefined();
    expect(frontendSafe.status).toBe('approved');
  });
});

describe('Step 2.9 -- News Scanner Cross-Status Dedup & Immutable publishedAt', () => {
  it('deduplicates across approved, pending, and rejected statuses, never mutates existing publishedAt, and updates scannerMeta/news', async () => {
    const appId = 'demo-dna-app';
    const newsPath = `artifacts/${appId}/public/data/news`;
    const metaPath = `artifacts/${appId}/public/data/scannerMeta`;

    const origApprovedPub = Date.parse('2026-12-05T10:00:00Z');
    const origPendingPub = Date.parse('2026-12-06T10:00:00Z');
    const origRejectedPub = Date.parse('2026-12-07T10:00:00Z');

    const db = createInMemoryDb({
      [newsPath]: {
        'n-approved': {
          title: 'Approved Story',
          source_url: 'https://www.breakawaydata.com/story-approved/',
          status: 'approved',
          publishedAt: origApprovedPub,
        },
        'n-pending': {
          title: 'Pending Story',
          sourceUrl: 'https://naia.org/news/story-pending?utm_source=email',
          status: 'pending',
          publishedAt: origPendingPub,
        },
        'n-rejected': {
          title: 'Rejected Story',
          link: 'https://example.org/story-rejected/',
          status: 'rejected',
          publishedAt: origRejectedPub,
        },
      },
    });

    const freshPubIso = '2026-12-19T15:00:00.000Z';
    const mockParser = {
      parseURL: async () => ({
        items: [
          // Duplicate of APPROVED (different case + utm + trailing slash)
          {
            title: 'Approved Story Flag Football Update',
            link: 'https://BREAKAWAYDATA.com/story-approved?utm_source=rss&utm_medium=feed',
            isoDate: '2026-12-20T09:00:00.000Z',
          },
          // Duplicate of PENDING (with www. + trailing slash)
          {
            title: 'Pending Story Flag Football Update',
            link: 'https://www.naia.org/news/story-pending/',
            isoDate: '2026-12-20T09:00:00.000Z',
          },
          // Duplicate of REJECTED (with utm_campaign)
          {
            title: 'Rejected Story Flag Football Update',
            link: 'https://www.example.org/story-rejected?utm_campaign=repost',
            isoDate: '2026-12-20T09:00:00.000Z',
          },
          // Brand new story -> MUST be staged as pending with original isoDate as publishedAt
          {
            title: "NCAA Announces New Women's Flag Football Milestones",
            link: 'https://www.ncaa.org/sports/womens-flag-football/2026-update/?utm_source=x&ref=home',
            isoDate: freshPubIso,
            creator: 'NCAA',
          },
        ],
      }),
    };

    const scanNow = Date.parse('2026-12-20T11:00:00.000Z');
    const result = await runNewsScan({
      db,
      appId,
      parser: mockParser,
      feeds: [{ name: 'Mock Feed', url: 'https://mock.test/rss', defaultCategory: 'COLLEGE' }],
      now: scanNow,
      logger: { warn: () => {} },
    });

    expect(result.success).toBe(true);
    expect(result.newStagedCount).toBe(1);
    expect(result.skippedDuplicates).toBe(3);

    const allDocs = db._dumpCollection(newsPath);
    expect(allDocs).toHaveLength(4);

    // Existing docs kept their exact original publishedAt untouched
    expect(db._getDoc(newsPath, 'n-approved').publishedAt).toBe(origApprovedPub);
    expect(db._getDoc(newsPath, 'n-pending').publishedAt).toBe(origPendingPub);
    expect(db._getDoc(newsPath, 'n-rejected').publishedAt).toBe(origRejectedPub);

    // Newly staged story has status: 'pending', normalized URL, and original publishedAt
    const newlyStaged = allDocs.find((d) => d.title.includes('NCAA Announces'));
    expect(newlyStaged).toBeTruthy();
    expect(newlyStaged.status).toBe('pending');
    expect(newlyStaged.publishedAt).toBe(Date.parse(freshPubIso));
    expect(newlyStaged.normalizedSourceUrl).toBe(
      'https://ncaa.org/sports/womens-flag-football/2026-update?ref=home'
    );
    expect(newlyStaged.category).toBe('COLLEGE');

    // scannerMeta/news updated
    const meta = db._getDoc(metaPath, 'news');
    expect(meta).toMatchObject({
      lastRunAt: scanNow,
      lastRunStatus: 'success',
      newStagedCount: 1,
      skippedDuplicates: 3,
    });

    // Running a second scan immediately stages 0 new items (dedup catches newly staged pending item)
    const secondRun = await runNewsScan({
      db,
      appId,
      parser: mockParser,
      feeds: [{ name: 'Mock Feed', url: 'https://mock.test/rss', defaultCategory: 'COLLEGE' }],
      now: scanNow + 60000,
      logger: { warn: () => {} },
    });
    expect(secondRun.newStagedCount).toBe(0);
    expect(secondRun.skippedDuplicates).toBe(4);
  });

  it('skips false-positive items mentioning only "red flag", "yellow flag", or "false flag" without flag football context', async () => {
    const appId = 'demo-dna-app';
    const newsPath = `artifacts/${appId}/public/data/news`;
    const db = createInMemoryDb({ [newsPath]: {} });

    const mockParser = {
      parseURL: async () => ({
        items: [
          {
            title: 'NFL Scouting Combine Raises Red Flag on Quarterback Mechanics',
            contentSnippet: 'Analysts noted a yellow flag during tackle drills.',
            link: 'https://sports.example.com/nfl-red-flag-mechanics',
            isoDate: '2026-12-20T08:00:00.000Z',
          },
          {
            title: 'Referees Throw Late Yellow Flag in Bowl Game',
            contentSnippet: 'A false flag narrative circulated after the fourth quarter penalty.',
            link: 'https://sports.example.com/bowl-yellow-flag',
            isoDate: '2026-12-20T08:30:00.000Z',
          },
          {
            title: 'NJSIAA Approves Girls Flag Varsity Expansion for 2027',
            contentSnippet: 'Over 140 schools will field teams this spring.',
            link: 'https://njsiaa.org/news/girls-flag-2027',
            isoDate: '2026-12-20T09:00:00.000Z',
          },
          {
            title: "NAIA Women's Flag Championship Returns to Mercedes-Benz Stadium",
            contentSnippet: 'Championship dates announced.',
            link: 'https://naia.org/news/womens-flag-championship',
            isoDate: '2026-12-20T09:30:00.000Z',
          },
        ],
      }),
    };

    const result = await runNewsScan({
      db,
      appId,
      parser: mockParser,
      feeds: [{ name: 'Mock Feed', url: 'https://mock.test/rss', defaultCategory: 'INDUSTRY' }],
      now: Date.parse('2026-12-20T12:00:00.000Z'),
      logger: { warn: () => {} },
    });

    expect(result.success).toBe(true);
    expect(result.newStagedCount).toBe(2);

    const stagedDocs = db._dumpCollection(newsPath);
    expect(stagedDocs).toHaveLength(2);
    expect(stagedDocs.map((d) => d.title)).toEqual([
      'NJSIAA Approves Girls Flag Varsity Expansion for 2027',
      "NAIA Women's Flag Championship Returns to Mercedes-Benz Stadium",
    ]);
  });

  it('buildExistingNewsUrlSet collects normalized URLs across all statuses', () => {
    const set = buildExistingNewsUrlSet([
      { status: 'approved', source_url: 'https://www.SiteA.com/a/?utm_source=fb' },
      { status: 'pending', link: 'https://siteb.com/b/' },
      { status: 'rejected', sourceUrl: 'https://www.sitec.com/c?utm_medium=email&k=1' },
    ]);
    expect(set.has('https://sitea.com/a')).toBe(true);
    expect(set.has('https://siteb.com/b')).toBe(true);
    expect(set.has('https://sitec.com/c?k=1')).toBe(true);
    expect(parseOriginalPublishedAt({ isoDate: '2026-12-10T00:00:00Z' }, 1)).toBe(
      Date.parse('2026-12-10T00:00:00Z')
    );
  });
});

describe('Step 2.9 -- College Scanner Diff, Aggregator Block & Queue Staging', () => {
  it('blocks aggregator URLs and computes clean field diffs without no-ops', () => {
    expect(isAggregatorUrl('https://www.fieldlevel.com/programs/flag')).toBe(true);
    expect(isAggregatorUrl('https://ncsasports.org/womens-flag')).toBe(true);
    expect(isAggregatorUrl('https://my.sportsrecruits.com/schools/1')).toBe(true);
    expect(isAggregatorUrl('https://keiseruniversity.edu/athletics')).toBe(false);

    const existing = {
      id: 'col-1',
      name: 'Keiser University',
      coach: 'Sarah Jenkins',
      email: 'sjenkins@keiseruniversity.edu',
      division: 'NAIA',
      status: 'Active',
    };

    const noop = computeCollegeDiff(existing, {
      headCoach: 'Sarah Jenkins',
      email: 'SJENKINS@keiseruniversity.edu',
      division: 'NAIA',
      status: 'Active',
    });
    expect(noop.changedFields).toEqual([]);

    const turnover = computeCollegeDiff(existing, {
      headCoach: 'Jordan Rivera',
      email: 'jrivera@keiseruniversity.edu',
      division: 'NAIA',
      status: 'Active',
    });
    expect(turnover.changedFields).toEqual(['headCoach', 'email']);
    expect(turnover.currentValues.headCoach).toBe('Sarah Jenkins');
    expect(turnover.proposedValues.headCoach).toBe('Jordan Rivera');
  });

  it('stages new schools and coach updates into collegeScanQueue and updates scannerMeta/colleges', async () => {
    const appId = 'demo-dna-app';
    const collegesPath = `artifacts/${appId}/public/data/colleges`;
    const queuePath = `artifacts/${appId}/public/data/collegeScanQueue`;
    const metaPath = `artifacts/${appId}/public/data/scannerMeta`;

    const db = createInMemoryDb({
      [collegesPath]: {
        'col-fdu': {
          name: 'Fairleigh Dickinson University',
          state: 'NJ',
          division: 'NCAA DI',
          coach: 'Coach Old',
          email: 'flag@fdu.edu',
          status: 'Active',
        },
      },
    });

    const mockParser = {
      parseURL: async () => ({
        items: [
          {
            title: "Fairleigh Dickinson University names Alex Morgan as women's flag football head coach",
            link: 'https://fduknights.com/news/2026/12/flag-coach-hire?utm_source=rss',
          },
          {
            title: "Montclair State University adds NCAA D3 women's flag football varsity program",
            link: 'https://www.montclair.edu/news/womens-flag-football/',
          },
          // Aggregator URL -> must be blocked and NOT staged
          {
            title: "Rutgers University adds women's flag football",
            link: 'https://www.ncsasports.org/womens-flag-football/rutgers',
          },
        ],
      }),
    };

    const scanNow = Date.parse('2026-12-20T12:00:00.000Z');
    const result = await runCollegeScan({
      db,
      appId,
      parser: mockParser,
      feeds: [{ type: 'COACH_HIRE', url: 'https://mock.test/college-rss' }],
      now: scanNow,
      logger: { warn: () => {} },
    });

    expect(result.success).toBe(true);
    expect(result.newStagedCount).toBe(2);

    const queued = db._dumpCollection(queuePath);
    expect(queued).toHaveLength(2);

    const fduUpdate = queued.find((q) => q.collegeId === 'col-fdu');
    expect(fduUpdate).toBeTruthy();
    expect(fduUpdate.status).toBe('pending');
    expect(fduUpdate.currentValues.headCoach).toBe('Coach Old');
    expect(fduUpdate.proposedValues.headCoach).toBe('Alex Morgan');
    expect(fduUpdate.changedFields).toContain('headCoach');
    expect(fduUpdate.validationStatus).toBe('passed');

    const newSchool = queued.find((q) => q.collegeId === null);
    expect(newSchool).toBeTruthy();
    expect(newSchool.schoolName).toContain('Montclair State University');
    expect(newSchool.proposedValues.division).toBe('NCAA DIII');
    expect(newSchool.status).toBe('pending');

    const meta = db._getDoc(metaPath, 'colleges');
    expect(meta).toMatchObject({
      lastRunAt: scanNow,
      lastRunStatus: 'success',
      newStagedCount: 2,
    });
  });
});
