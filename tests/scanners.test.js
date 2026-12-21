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
  toEpochMs,
  formatScannerTimestamp,
  newsItemToEditDraft,
  parseCollegeHintsFromHeadline,
  sanitizeMergedCollegeWebsite,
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
  DEFAULT_COLLEGE_RSS_FEEDS,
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

    // scannerMeta/news updated (including aligned lastRunBy field)
    const meta = db._getDoc(metaPath, 'news');
    expect(meta).toMatchObject({
      lastRunAt: scanNow,
      lastRunStatus: 'success',
      lastRunBy: 'scheduled',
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
      lastRunBy: 'admin@dnaflagfootball.com',
      logger: { warn: () => {} },
    });

    expect(result.success).toBe(true);
    expect(result.newStagedCount).toBe(2);
    expect(result.lastRunBy).toBe('admin@dnaflagfootball.com');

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
      lastRunBy: 'admin@dnaflagfootball.com',
      newStagedCount: 2,
    });
  });

  it('extracts pre-filled fields via Gemini from article text, skips isRelevantCollegeFlag: false, and never copies sourceUrl into website', async () => {
    const appId = 'demo-dna-app';
    const collegesPath = `artifacts/${appId}/public/data/colleges`;
    const queuePath = `artifacts/${appId}/public/data/collegeScanQueue`;

    const db = createInMemoryDb({
      [collegesPath]: {
        'col-keiser': {
          name: 'Keiser University',
          state: 'FL',
          division: 'NAIA',
          coach: 'Old Coach',
          email: 'old@keiseruniversity.edu',
          status: 'Active',
        },
      },
    });

    const fetchedUrls = [];
    const mockArticleFetcher = async (url) => {
      fetchedUrls.push(url);
      if (url.includes('montclair-launch')) {
        return 'Montclair State University in NJ announced it will launch an NCAA Division III women\'s flag football program in the NJAC for 2027-28, naming Jordan Rivera as head coach (riveraj@montclair.edu, 973-555-0144). Official athletics site: https://montclairathletics.com/womens-flag and questionnaire: https://montclairathletics.com/recruit.';
      }
      if (url.includes('keiser-coach')) {
        return 'Keiser University named Taylor Brooks as head coach of its NAIA women\'s flag football team. Reach Coach Brooks at tbrooks@keiseruniversity.edu.';
      }
      return 'Opinion piece about NFL men\'s flag football Olympic rosters.';
    };

    const mockAiClient = {
      models: {
        generateContent: async ({ contents }) => {
          if (contents.includes('Montclair State University')) {
            return {
              text: JSON.stringify({
                isRelevantCollegeFlag: true,
                schoolName: 'Montclair State University',
                state: 'NJ',
                division: 'NCAA DIII',
                conference: 'NJAC',
                headCoach: 'Jordan Rivera',
                email: 'riveraj@montclair.edu',
                phone: '973-555-0144',
                website: 'https://montclairathletics.com/womens-flag',
                questionnaireUrl: 'https://montclairathletics.com/recruit',
                status: 'Launching 2027-28',
                summary: "Montclair State University announced a new NCAA DIII women's flag football program launching in 2027-28 under head coach Jordan Rivera.",
              }),
            };
          }
          if (contents.includes('Keiser University')) {
            return {
              text: JSON.stringify({
                isRelevantCollegeFlag: true,
                schoolName: 'Keiser University',
                state: 'FL',
                division: 'NAIA',
                conference: 'Sun Conference',
                headCoach: 'Taylor Brooks',
                email: 'tbrooks@keiseruniversity.edu',
                phone: '',
                // Intentionally echo the news article sourceUrl to prove sanitizer blocks it!
                website: 'https://localnews.example.com/keiser-coach?utm_source=rss',
                questionnaireUrl: '',
                status: 'Active',
                summary: "Keiser University hired Taylor Brooks as head coach of its NAIA women's flag football program.",
              }),
            };
          }
          return {
            text: JSON.stringify({
              isRelevantCollegeFlag: false,
              schoolName: '',
              state: '',
              division: '',
              conference: '',
              headCoach: '',
              email: '',
              phone: '',
              website: '',
              questionnaireUrl: '',
              status: '',
              summary: 'Opinion article about NFL players in Olympic flag football.',
            }),
          };
        },
      },
    };

    const mockParser = {
      parseURL: async () => ({
        items: [
          {
            title: "Montclair State Launches Women's Flag Football Program",
            link: 'https://njnews.example.com/montclair-launch',
            contentSnippet: 'Montclair State adds varsity program.',
          },
          {
            title: "Keiser Names New Flag Football Head Coach",
            link: 'https://localnews.example.com/keiser-coach?utm_source=rss',
            contentSnippet: 'Keiser hires Taylor Brooks.',
          },
          {
            title: 'Opinion: Should NFL Stars Play Olympic Flag Football?',
            link: 'https://sportsblog.example.com/nfl-olympic-flag-opinion',
            contentSnippet: 'Column on NFL men\'s flag football.',
          },
        ],
      }),
    };

    const result = await runCollegeScan({
      db,
      appId,
      parser: mockParser,
      aiClient: mockAiClient,
      articleFetcher: mockArticleFetcher,
      feeds: [{ type: 'NEW_PROGRAM', url: 'https://mock.test/rss' }],
      now: Date.parse('2026-12-20T14:00:00.000Z'),
      logger: { warn: () => {} },
    });

    expect(result.success).toBe(true);
    expect(result.newStagedCount).toBe(2);
    expect(result.skippedIrrelevant).toBe(1);
    expect(fetchedUrls).toHaveLength(3);

    // Live colleges collection MUST NOT be mutated directly
    expect(db._dumpCollection(collegesPath)).toHaveLength(1);
    expect(db._getDoc(collegesPath, 'col-keiser').coach).toBe('Old Coach');

    const queued = db._dumpCollection(queuePath);
    expect(queued).toHaveLength(2);

    // 1. Pre-filled new school card
    const montclair = queued.find((q) => q.schoolName === 'Montclair State University');
    expect(montclair).toBeTruthy();
    expect(montclair.status).toBe('pending');
    expect(montclair.collegeId).toBeNull();
    expect(montclair.state).toBe('NJ');
    expect(montclair.conference).toBe('NJAC');
    expect(montclair.phone).toBe('973-555-0144');
    expect(montclair.website).toBe('https://montclairathletics.com/womens-flag');
    expect(montclair.questionnaireUrl).toBe('https://montclairathletics.com/recruit');
    expect(montclair.proposedValues).toMatchObject({
      headCoach: 'Jordan Rivera',
      email: 'riveraj@montclair.edu',
      division: 'NCAA DIII',
      status: 'Launching 2027-28',
    });
    expect(montclair.summary).toContain('Montclair State University');
    expect(montclair.validationStatus).toBe('passed');

    // 2. Existing school update: news article sourceUrl MUST NOT pollute website
    const keiser = queued.find((q) => q.collegeId === 'col-keiser');
    expect(keiser).toBeTruthy();
    expect(keiser.status).toBe('pending');
    expect(keiser.website).toBe('');
    expect(keiser.sourceUrl).toBe('https://localnews.example.com/keiser-coach?utm_source=rss');
    expect(keiser.proposedValues).toMatchObject({
      headCoach: 'Taylor Brooks',
      email: 'tbrooks@keiseruniversity.edu',
    });
    expect(keiser.summary).toContain('Taylor Brooks');

    // 3. Irrelevant NFL opinion article was NOT staged
    expect(queued.some((q) => q.sourceTitle.includes('NFL Stars'))).toBe(false);
  });

  it('writes scannerMeta with lastRunAt, lastRunStatus=error, and lastRunError in finally on failures and removes narrow when:14d filters', async () => {
    // Verify college scanner feeds do not enforce narrow when:14d suppression and include non-Google feeds
    const feedUrls = DEFAULT_COLLEGE_RSS_FEEDS.map((f) => f.url);
    expect(feedUrls.some((u) => /when:14d/i.test(u))).toBe(false);
    expect(feedUrls.some((u) => u.includes('collegiateflagfootball.com/feed/'))).toBe(true);
    expect(feedUrls.some((u) => u.includes('breakawaydata.com/flag-football-updates/feed.xml'))).toBe(true);
    expect(feedUrls.some((u) => u.includes('bing.com/news/search'))).toBe(true);

    const appId = 'demo-dna-app';
    const metaPath = `artifacts/${appId}/public/data/scannerMeta`;
    const db = createInMemoryDb({});
    const failingParser = {
      parseURL: async () => {
        throw new Error('Status code 503');
      },
    };
    const runAt = Date.parse('2026-12-21T11:30:00.000Z');

    const colRes = await runCollegeScan({
      db,
      appId,
      parser: failingParser,
      feeds: [{ type: 'NEW_PROGRAM', name: 'Test Feed', url: 'https://mock.test/rss' }],
      now: runAt,
      logger: { warn: () => {}, error: () => {} },
    });
    expect(colRes.lastRunStatus).toBe('error');
    expect(colRes.lastRunError).toContain('Status code 503');
    expect(db._getDoc(metaPath, 'colleges')).toMatchObject({
      lastRunAt: runAt,
      lastRunStatus: 'error',
      lastRunError: 'Test Feed: Status code 503',
      newStagedCount: 0,
    });

    const newsRes = await runNewsScan({
      db,
      appId,
      parser: failingParser,
      feeds: [{ name: 'Mock News', url: 'https://mock.test/news' }],
      now: runAt,
      logger: { warn: () => {}, error: () => {} },
    });
    expect(newsRes.lastRunStatus).toBe('error');
    expect(newsRes.lastRunError).toContain('Status code 503');
    expect(db._getDoc(metaPath, 'news')).toMatchObject({
      lastRunAt: runAt,
      lastRunStatus: 'error',
      lastRunError: 'Mock News: Status code 503',
      newStagedCount: 0,
    });
  });

  it('parses Firestore Timestamp, ISO strings, epoch ms, and pre-fills review form helpers across field aliases', () => {
    const sampleMs = Date.parse('2026-12-21T11:00:00.000Z');
    expect(toEpochMs(sampleMs)).toBe(sampleMs);
    expect(toEpochMs('2026-12-21T11:00:00.000Z')).toBe(sampleMs);
    expect(toEpochMs({ toMillis: () => sampleMs })).toBe(sampleMs);
    expect(toEpochMs({ seconds: Math.floor(sampleMs / 1000) })).toBe(sampleMs);
    expect(toEpochMs({ _seconds: Math.floor(sampleMs / 1000) })).toBe(sampleMs);
    expect(formatScannerTimestamp('2026-12-21T11:00:00.000Z')).not.toBe('Never run');

    const newsDraft = newsItemToEditDraft({
      headline: 'IU Kokomo expands varsity athletics',
      description: 'New NAIA women flag program.',
      source_url: 'https://news.iu.edu/flag',
      source: 'News at IU',
      category: 'college',
      timestamp: sampleMs,
    });
    expect(newsDraft).toMatchObject({
      title: 'IU Kokomo expands varsity athletics',
      summary: 'New NAIA women flag program.',
      sourceUrl: 'https://news.iu.edu/flag',
      sourceName: 'News at IU',
      category: 'COLLEGE',
    });
    expect(newsDraft.publishedAt).toMatch(/^\d{2}\/\d{2}\/\d{4}$/);

    const hints = parseCollegeHintsFromHeadline(
      "Dickinson State hires Shannon Richards-Gebbia as inaugural women's flag football coach - The Dickinson Press",
      'COACH_HIRE'
    );
    expect(hints.schoolName).toBe('Dickinson State');
    expect(hints.headCoach).toBe('Shannon Richards-Gebbia');

    const hints2 = parseCollegeHintsFromHeadline(
      "University of Saint Francis To Add Women's Flag Football in 2027-28",
      'NEW_PROGRAM'
    );
    expect(hints2.status).toBe('Launching 2027-28');

    // Merge website guard: never populate colleges.website with a news sourceUrl, news proxy, or aggregator
    expect(
      sanitizeMergedCollegeWebsite(
        'https://www.localnews.com/story/flag-football/?utm_source=rss',
        'https://localnews.com/story/flag-football'
      )
    ).toBe('');
    expect(
      sanitizeMergedCollegeWebsite(
        'https://news.google.com/rss/articles/abc123',
        'https://other.com/story'
      )
    ).toBe('');
    expect(
      sanitizeMergedCollegeWebsite(
        'https://www.ncsasports.org/womens-flag-football',
        'https://other.com/story'
      )
    ).toBe('');
    expect(
      sanitizeMergedCollegeWebsite(
        'https://montclairathletics.com/sports/womens-flag-football',
        'https://njnews.example.com/montclair-launch'
      )
    ).toBe('https://montclairathletics.com/sports/womens-flag-football');
  });
});
