// tests/athleteMerge.test.js
import { createRequire } from 'node:module';
import { describe, it, expect, vi } from 'vitest';
import {
  findLikelyDuplicatePairs,
  buildMergePreviewState,
} from '../src/utils/mergeDuplicates.js';

const require = createRequire(import.meta.url);
const {
  FORBIDDEN_PUBLIC_PII_KEYS,
  mergeBestMetrics,
  sanitizeFieldOverrides,
  executeAdminMergeAthleteRecordsRequest,
} = require('../functions/athleteMergeHelpers.js');
const {
  calculateDNAScore: calculateServerDNAScore,
} = require('../functions/dnaScoreServer.js');
const {
  buildDispatchTrackingDocId,
} = require('../functions/clinicDispatchHelpers.js');

const DELETE_SENTINEL = Symbol('FieldValue.delete');

/**
 * In-memory Firestore mock that strictly enforces Firestore's transaction rule:
 * ALL tx.get() calls must execute before ANY tx.set / tx.update / tx.delete call.
 */
function createStrictMockFirestore(initialDocs = {}) {
  const store = new Map(Object.entries(initialDocs));
  let autoIdSeq = 1;

  const makeDocRef = (docPath) => ({
    path: docPath,
    id: docPath.split('/').pop(),
    get: async () => {
      const val = store.get(docPath);
      return {
        exists: val !== undefined,
        id: docPath.split('/').pop(),
        ref: makeDocRef(docPath),
        data: () => (val !== undefined ? structuredClone(val) : undefined),
      };
    },
  });

  const makeQuery = (colPath, filters = []) => ({
    __isQuery: true,
    colPath,
    filters,
    where(field, op, value) {
      return makeQuery(colPath, [...filters, { field, op, value }]);
    },
  });

  const runQuery = (query) => {
    const prefix = `${query.colPath}/`;
    const matched = [];
    for (const [docPath, data] of store.entries()) {
      if (!docPath.startsWith(prefix)) continue;
      const remainder = docPath.slice(prefix.length);
      if (remainder.includes('/')) continue; // direct children only
      const passes = query.filters.every((f) => f.op === '==' && data?.[f.field] === f.value);
      if (passes) {
        matched.push({
          exists: true,
          id: remainder,
          ref: makeDocRef(docPath),
          data: () => structuredClone(data),
        });
      }
    }
    return { docs: matched };
  };

  const applyPatch = (prev, patch) => {
    const next = { ...prev };
    for (const [k, v] of Object.entries(patch)) {
      if (v === DELETE_SENTINEL) {
        delete next[k];
      } else {
        next[k] = v;
      }
    }
    return next;
  };

  const db = {
    store,
    doc: (docPath) => makeDocRef(docPath),
    collection: (colPath) => ({
      doc: (explicitId) => {
        const id = explicitId || `auto-${autoIdSeq++}`;
        return makeDocRef(`${colPath}/${id}`);
      },
      where: (field, op, value) => makeQuery(colPath, [{ field, op, value }]),
    }),
    runTransaction: async (fn) => {
      let writeStarted = false;
      const stagedWrites = [];

      const tx = {
        get: async (refOrQuery) => {
          if (writeStarted) {
            throw new Error('Firestore transaction violation: tx.get() called after a write!');
          }
          if (refOrQuery?.__isQuery) {
            return runQuery(refOrQuery);
          }
          return refOrQuery.get();
        },
        set: (ref, data, opts) => {
          writeStarted = true;
          stagedWrites.push({ type: 'set', path: ref.path, data, merge: Boolean(opts?.merge) });
        },
        update: (ref, data) => {
          writeStarted = true;
          stagedWrites.push({ type: 'update', path: ref.path, data });
        },
        delete: (ref) => {
          writeStarted = true;
          stagedWrites.push({ type: 'delete', path: ref.path });
        },
      };

      const res = await fn(tx);

      // Commit staged writes atomically
      for (const op of stagedWrites) {
        if (op.type === 'delete') {
          store.delete(op.path);
        } else if (op.type === 'set') {
          const prev = op.merge ? store.get(op.path) || {} : {};
          store.set(op.path, applyPatch(prev, op.data));
        } else if (op.type === 'update') {
          const prev = store.get(op.path) || {};
          store.set(op.path, applyPatch(prev, op.data));
        }
      }

      return res;
    },
  };

  return db;
}

const APP_ID = 'demo-dna-app';
const ADMIN_AUTH = { uid: 'uid-admin-1', token: { admin: true, email: 'admin@rushlineratings.com' } };

describe('adminMergeAthleteRecords — Authorization, Validation & Transactional Merge Rules', () => {
  it('rejects non-admin callers, missing IDs, identical source/target IDs, and missing documents', async () => {
    const db = createStrictMockFirestore({
      [`artifacts/${APP_ID}/public/data/players/p1`]: { name: 'Player One', primaryPos: 'WR' },
      [`artifacts/${APP_ID}/public/data/players/p2`]: { name: 'Player Two', primaryPos: 'WR' },
    });

    // 1. Unauthenticated caller rejected
    await expect(
      executeAdminMergeAthleteRecordsRequest({
        request: { auth: null, data: { appId: APP_ID, targetPlayerId: 'p1', sourcePlayerId: 'p2' } },
        db,
      })
    ).rejects.toMatchObject({ code: 'unauthenticated' });

    // 2. Non-admin caller (even with @dnaflagfootball.com email) rejected
    await expect(
      executeAdminMergeAthleteRecordsRequest({
        request: {
          auth: { uid: 'uid-nonadmin', token: { email: 'spoof@dnaflagfootball.com' } },
          data: { appId: APP_ID, targetPlayerId: 'p1', sourcePlayerId: 'p2' },
        },
        db,
      })
    ).rejects.toMatchObject({ code: 'permission-denied' });

    // 3. Missing targetPlayerId / sourcePlayerId rejected
    await expect(
      executeAdminMergeAthleteRecordsRequest({
        request: { auth: ADMIN_AUTH, data: { appId: APP_ID, targetPlayerId: 'p1' } },
        db,
      })
    ).rejects.toMatchObject({ code: 'invalid-argument' });

    // 4. Identical targetPlayerId === sourcePlayerId rejected
    await expect(
      executeAdminMergeAthleteRecordsRequest({
        request: { auth: ADMIN_AUTH, data: { appId: APP_ID, targetPlayerId: 'p1', sourcePlayerId: 'p1' } },
        db,
      })
    ).rejects.toMatchObject({ code: 'invalid-argument' });

    // 5. Nonexistent source or target doc rejected with not-found
    await expect(
      executeAdminMergeAthleteRecordsRequest({
        request: { auth: ADMIN_AUTH, data: { appId: APP_ID, targetPlayerId: 'p1', sourcePlayerId: 'p-missing' } },
        db,
      })
    ).rejects.toMatchObject({ code: 'not-found' });
  });

  it('merges a verified clinic duplicate into a claimed free-signup profile, preserving guardianUid, upgrading to isVerified: true, applying fieldOverrides, recalculating RushLine Score v2.2, and removing the duplicate', async () => {
    const db = createStrictMockFirestore({
      // Target: claimed free-signup profile (unverified, has guardianUid + athleteUid + selfReportedMetrics + GPA/Hudl)
      [`artifacts/${APP_ID}/public/data/players/free-claimed-1`]: {
        name: 'Jordyn Rivera', // misspelled first name
        primaryPos: 'WR',
        gradYear: 2028,
        grade: 10,
        city: '',
        state: 'NJ',
        gpa: '3.95',
        hudlLink: 'https://www.hudl.com/video/3/999/abc',
        isVerified: false,
        isHidden: true,
        guardianUid: 'uid-parent-1',
        guardianUids: ['uid-parent-1'],
        athleteUid: 'uid-athlete-1',
        ownerUid: 'uid-parent-1',
        hasGuardianEmail: true,
        parentLinkPending: false,
        selfReportedMetrics: { sprint: 5.10, shuttle: 4.55 },
        metrics: {},
      },
      [`artifacts/${APP_ID}/private/data/playerPii/free-claimed-1`]: {
        guardianUid: 'uid-parent-1',
        athleteUid: 'uid-athlete-1',
        ownerUid: 'uid-parent-1',
        guardianEmail: '  Parent.Rivera@Example.COM  ',
        athleteEmail: '',
      },
      // Source: verified clinic duplicate (unclaimed, has official laser metrics + athleteEmail + city/club)
      [`artifacts/${APP_ID}/public/data/players/clinic-dup-2`]: {
        name: 'Jordan Rivera',
        primaryPos: 'WR',
        secondaryPos: 'DB',
        gradYear: 2028,
        grade: 10,
        city: 'Succasunna',
        externalClub: 'NJ Flag Elite',
        isVerified: true,
        isHidden: false,
        clinicCohortId: 'spring-2027-combine',
        combineDate: '2027-04-10',
        speedVerifications: { sprint: 'laser', shuttle: 'laser', lDrill: 'laser' },
        metrics: {
          sprint: '5.44s',
          shuttle: '4.84s',
          lDrill: '7.74s',
          vertical: '22"',
          broad: '85"',
          mph: '18.6 mph',
        },
        combineHistory: [
          {
            date: '2027-04-10',
            clinicCohortId: 'spring-2027-combine',
            verified: true,
            metrics: { sprint: '5.44s', shuttle: '4.84s', lDrill: '7.74s', vertical: '22"', broad: '85"' },
          },
        ],
      },
      [`artifacts/${APP_ID}/private/data/playerPii/clinic-dup-2`]: {
        guardianEmail: null,
        parentEmail: null,
        athleteEmail: '  Jordan.Rivera@Example.COM  ',
      },
    });

    const mockFetch = vi.fn().mockResolvedValue({ ok: true, status: 200 });

    const res = await executeAdminMergeAthleteRecordsRequest({
      request: {
        auth: ADMIN_AUTH,
        data: {
          appId: APP_ID,
          targetPlayerId: 'free-claimed-1',
          sourcePlayerId: 'clinic-dup-2',
          fieldOverrides: {
            name: 'Jordan Rivera',
            club: 'Roxbury HS / NJ Flag Elite',
            primaryPosition: 'WR',
            secondaryPosition: 'DB',
          },
          reason: 'Merged clinic CSV duplicate into claimed parent signup',
        },
      },
      db,
      resendApiKey: 're_test_key',
      fetchFn: mockFetch,
      fieldValueDelete: () => DELETE_SENTINEL,
      nowFn: () => 1770000100000,
    });

    expect(res.success).toBe(true);
    expect(res.isVerified).toBe(true);
    expect(res.dnaScore).toBe(8.0);
    expect(res.parentLinkPending).toBe(false);
    expect(res.emailSent).toBe(true);

    // Duplicate source docs must be completely removed
    expect(db.store.has(`artifacts/${APP_ID}/public/data/players/clinic-dup-2`)).toBe(false);
    expect(db.store.has(`artifacts/${APP_ID}/private/data/playerPii/clinic-dup-2`)).toBe(false);

    // Target public player doc preserves claimed family links, applies overrides, upgrades to verified, recalculates v2.2 score
    const mergedPlayer = db.store.get(`artifacts/${APP_ID}/public/data/players/free-claimed-1`);
    expect(mergedPlayer.name).toBe('Jordan Rivera');
    expect(mergedPlayer.city).toBe('Succasunna');
    expect(mergedPlayer.externalClub).toBe('Roxbury HS / NJ Flag Elite');
    expect(mergedPlayer.primaryPos).toBe('WR');
    expect(mergedPlayer.secondaryPos).toBe('DB');
    expect(mergedPlayer.gpa).toBe('3.95');
    expect(mergedPlayer.hudlLink).toBe('https://www.hudl.com/video/3/999/abc');
    expect(mergedPlayer.guardianUid).toBe('uid-parent-1');
    expect(mergedPlayer.guardianUids).toEqual(['uid-parent-1']);
    expect(mergedPlayer.athleteUid).toBe('uid-athlete-1');
    expect(mergedPlayer.ownerUid).toBe('uid-parent-1');
    expect(mergedPlayer.isVerified).toBe(true);
    expect(mergedPlayer.isHidden).toBe(false);
    expect(mergedPlayer.hasGuardianEmail).toBe(true);
    expect(mergedPlayer.parentLinkPending).toBe(false);

    // Verified clinic metrics took precedence over self-reported metrics (5.44s, not 5.10s!)
    expect(mergedPlayer.metrics.sprint).toBe('5.44s');
    expect(mergedPlayer.metrics.vertical).toBe('22"');
    expect(mergedPlayer.metrics.broad).toBe('85"');
    expect(mergedPlayer.selfReportedMetrics).toEqual({ sprint: 5.1, shuttle: 4.55 });
    expect(mergedPlayer.dnaScore).toBe(8.0);
    expect(mergedPlayer.dnaScoreVersion).toBe('2.2');
    expect(mergedPlayer.divisionScale).toBe('HS');

    // Public players/{targetId} must remain strictly PII-free
    for (const piiKey of FORBIDDEN_PUBLIC_PII_KEYS) {
      expect(piiKey in mergedPlayer).toBe(false);
    }

    // Private playerPii merged and normalized both emails
    const mergedPii = db.store.get(`artifacts/${APP_ID}/private/data/playerPii/free-claimed-1`);
    expect(mergedPii.guardianEmail).toBe('parent.rivera@example.com');
    expect(mergedPii.parentEmail).toBe('parent.rivera@example.com');
    expect(mergedPii.athleteEmail).toBe('jordan.rivera@example.com');
    expect(mergedPii.guardianUid).toBe('uid-parent-1');
  });

  it('merges two clinic records keeping best verified metrics, unioning clinicDispatchTracking.sentEmails, re-pointing clinicCodes, writing adminMergeLogs, and keeping public players/{targetId} strictly PII-free', async () => {
    const cohort = 'spring-2027-combine';
    const targetTrackId = buildDispatchTrackingDocId({
      clinicCohortId: cohort,
      playerId: 'clinic-target',
      athleteName: 'Maya Two',
    });
    const sourceTrackId = buildDispatchTrackingDocId({
      clinicCohortId: cohort,
      playerId: 'clinic-source',
      athleteName: 'Maya Two',
    });

    const db = createStrictMockFirestore({
      [`artifacts/${APP_ID}/public/data/players/clinic-target`]: {
        name: 'Maya Two',
        primaryPos: 'WR',
        gradYear: 2028,
        grade: 10,
        isVerified: true,
        isHidden: false,
        clinicCohortId: cohort,
        // Legacy PII leak on public doc to verify merge strips it cleanly
        parentEmail: 'legacy.leak@example.com',
        speedVerifications: { sprint: 'laser', shuttle: 'laser', lDrill: 'laser' },
        metrics: {
          sprint: '5.44s',  // slower than source 5.20s -> source wins
          shuttle: '4.65s', // faster than source 4.84s -> target wins
          lDrill: '7.74s',  // slower than source 7.45s -> source wins
          vertical: '24"',  // higher than source 22"   -> target wins
          broad: '85"',     // lower than source 7'4.5" (88.5") -> source wins
          mph: '18.2 mph',  // lower than source 19.4 mph -> source wins (display-only)
        },
        combineHistory: [
          {
            date: '2027-03-01',
            clinicCohortId: 'early-2027',
            verified: true,
            metrics: { sprint: '5.44s', shuttle: '4.65s', lDrill: '7.74s', vertical: '24"', broad: '85"' },
          },
        ],
      },
      [`artifacts/${APP_ID}/private/data/playerPii/clinic-target`]: {
        guardianEmail: null,
        parentEmail: null,
        athleteEmail: 'maya.target@example.com',
      },
      [`artifacts/${APP_ID}/public/data/players/clinic-source`]: {
        name: 'Maya Two',
        primaryPos: 'WR',
        gradYear: 2028,
        grade: 10,
        isVerified: true,
        isHidden: false,
        clinicCohortId: cohort,
        guardianUid: 'uid-guardian-from-source',
        speedVerifications: { sprint: 'laser', shuttle: 'laser', lDrill: 'laser' },
        metrics: {
          sprint: '5.20s',
          shuttle: '4.84s',
          lDrill: '7.45s',
          vertical: '22"',
          broad: `7'4.5"`, // 88.5 in -> exact 9.0 anchor
          mph: '19.4 mph',
        },
        combineHistory: [
          {
            date: '2027-04-10',
            clinicCohortId: cohort,
            verified: true,
            metrics: { sprint: '5.20s', shuttle: '4.84s', lDrill: '7.45s', vertical: '22"', broad: `7'4.5"` },
          },
        ],
      },
      [`artifacts/${APP_ID}/private/data/playerPii/clinic-source`]: {
        guardianEmail: 'parent.maya@example.com',
        guardianUid: 'uid-guardian-from-source',
      },
      // Role doc pointing to source -> must be repointed to target
      [`artifacts/${APP_ID}/public/data/parents/uid-guardian-from-source`]: {
        linkedAthleteId: 'clinic-source',
      },
      // Clinic access codes referencing source -> must be repointed to target
      [`artifacts/${APP_ID}/public/data/clinicCodes/code-hash-1`]: {
        status: 'redeemed',
        redeemedByPlayerId: 'clinic-source',
        clinicCohortId: cohort,
      },
      [`artifacts/${APP_ID}/public/data/clinicCodes/code-hash-2`]: {
        status: 'unused',
        playerId: 'clinic-source',
        clinicCohortId: cohort,
      },
      // Dispatch tracking docs for both target and source -> sentEmails must be unioned
      [`artifacts/${APP_ID}/private/data/clinicDispatchTracking/${targetTrackId}`]: {
        clinicCohortId: cohort,
        playerId: 'clinic-target',
        sentEmails: ['maya.target@example.com'],
        accessCodeSentAt: 1770000010000,
      },
      [`artifacts/${APP_ID}/private/data/clinicDispatchTracking/${sourceTrackId}`]: {
        clinicCohortId: cohort,
        playerId: 'clinic-source',
        sentEmails: ['parent.maya@example.com', 'maya.target@example.com'],
        accessCodeSentAt: 1770000020000,
      },
    });

    const res = await executeAdminMergeAthleteRecordsRequest({
      request: {
        auth: ADMIN_AUTH,
        data: {
          appId: APP_ID,
          targetPlayerId: 'clinic-target',
          sourcePlayerId: 'clinic-source',
          reason: 'Combine two verified clinic duplicates',
        },
      },
      db,
      fieldValueDelete: () => DELETE_SENTINEL,
      nowFn: () => 1770000200000,
    });

    expect(res.success).toBe(true);
    expect(res.repointedClinicCodesCount).toBe(2);
    expect(res.mergedSentEmailsCount).toBe(2);
    expect(res.hasClaimedAccount).toBe(true);
    expect(res.clinicHistoryCount).toBe(2);

    // Best verified marks kept across both clinic records (all 5 measurables hit exact 9.0 anchor -> score 9.0)
    const mergedPlayer = db.store.get(`artifacts/${APP_ID}/public/data/players/clinic-target`);
    expect(mergedPlayer.metrics).toEqual({
      sprint: '5.20s',
      shuttle: '4.65s',
      lDrill: '7.45s',
      vertical: '24"',
      broad: `7'4.5"`,
      mph: '19.4 mph',
    });
    expect(mergedPlayer.combineHistory).toHaveLength(2);
    expect(mergedPlayer.clinicHistory).toHaveLength(2);
    expect(mergedPlayer.clinicHistory.map((c) => c.clinicCohortId).sort()).toEqual([
      'early-2027',
      cohort,
    ]);

    const expectedScore = calculateServerDNAScore(
      { forty: 5.2, shuttle: 4.65, threeCone: 7.45, vertical: 24, broad: 88.5 },
      'WR',
      'laser',
      10
    );
    expect(expectedScore.score).toBe(9.0);
    expect(mergedPlayer.dnaScore).toBe(9.0);
    expect(mergedPlayer.dnaScoreVersion).toBe('2.2');
    expect(mergedPlayer.accessCodeSentAt).toBe(1770000020000);
    expect(mergedPlayer.hasGuardianEmail).toBe(true);
    expect(mergedPlayer.parentLinkPending).toBe(false);
    expect(mergedPlayer.guardianUid).toBe('uid-guardian-from-source');

    // Public players/{targetId} strictly PII-free (even legacy parentEmail removed)
    for (const piiKey of FORBIDDEN_PUBLIC_PII_KEYS) {
      expect(piiKey in mergedPlayer).toBe(false);
    }
    expect(JSON.stringify(mergedPlayer)).not.toContain('legacy.leak@example.com');
    expect(JSON.stringify(mergedPlayer)).not.toContain('parent.maya@example.com');
    expect(JSON.stringify(mergedPlayer)).not.toContain('maya.target@example.com');

    // Duplicate source docs deleted
    expect(db.store.has(`artifacts/${APP_ID}/public/data/players/clinic-source`)).toBe(false);
    expect(db.store.has(`artifacts/${APP_ID}/private/data/playerPii/clinic-source`)).toBe(false);

    // Role doc repointed
    expect(db.store.get(`artifacts/${APP_ID}/public/data/parents/uid-guardian-from-source`).linkedAthleteId).toBe(
      'clinic-target'
    );

    // Both clinicCodes repointed to clinic-target
    expect(db.store.get(`artifacts/${APP_ID}/public/data/clinicCodes/code-hash-1`).redeemedByPlayerId).toBe(
      'clinic-target'
    );
    expect(db.store.get(`artifacts/${APP_ID}/public/data/clinicCodes/code-hash-2`).playerId).toBe(
      'clinic-target'
    );

    // clinicDispatchTracking.sentEmails unioned onto target tracking doc & old source tracking doc removed
    const targetTracking = db.store.get(
      `artifacts/${APP_ID}/private/data/clinicDispatchTracking/${targetTrackId}`
    );
    expect(targetTracking.playerId).toBe('clinic-target');
    expect(targetTracking.sentEmails.sort()).toEqual([
      'maya.target@example.com',
      'parent.maya@example.com',
    ]);
    expect(targetTracking.accessCodeSentAt).toBe(1770000020000);
    expect(
      db.store.has(`artifacts/${APP_ID}/private/data/clinicDispatchTracking/${sourceTrackId}`)
    ).toBe(false);

    // adminMergeLogs entry written and strictly PII-free
    const mergeLog = db.store.get(`artifacts/${APP_ID}/public/data/adminMergeLogs/${res.mergeLogId}`);
    expect(mergeLog).toMatchObject({
      action: 'adminMergeAthleteRecords',
      actorUid: ADMIN_AUTH.uid,
      mergedBy: ADMIN_AUTH.uid,
      mergedAt: 1770000200000,
      sourcePlayerId: 'clinic-source',
      targetPlayerId: 'clinic-target',
      repointedClinicCodesCount: 2,
      mergedSentEmailsCount: 2,
      clinicHistoryCount: 2,
      hasClaimedAccount: true,
      postState: {
        sourceDeleted: true,
      },
    });
    expect(JSON.stringify(mergeLog)).not.toContain('parent.maya@example.com');
    expect(JSON.stringify(mergeLog)).not.toContain('maya.target@example.com');
  });

  it('helper sanity checks: mergeBestMetrics compares timed vs jump directions properly and sanitizeFieldOverrides blocks PII/score injection', () => {
    const merged = mergeBestMetrics(
      { sprint: '5.50s', shuttle: '4.70s', lDrill: '7.90s', vertical: '21"', broad: `6'10"`, mph: '17.2 mph' },
      { sprint: '5.25s', shuttle: '4.90s', lDrill: '7.55s', vertical: '23.5"', broad: `7'2"`, mph: '18.9 mph' }
    );
    expect(merged).toEqual({
      sprint: '5.25s',
      shuttle: '4.70s',
      lDrill: '7.55s',
      vertical: '23.5"',
      broad: `7'2"`,
      mph: '18.9 mph',
    });

    const sanitized = sanitizeFieldOverrides({
      name: '  Corrected Name  ',
      city: 'Morristown',
      club: 'NJ Flag',
      gradYear: '2029',
      primaryPosition: 'qb',
      secondaryPosition: 'ath',
      dnaScore: 10.0,
      isVerified: true,
      parentEmail: 'hack@example.com',
    });
    expect(sanitized).toEqual({
      name: 'Corrected Name',
      city: 'Morristown',
      externalClub: 'NJ Flag',
      gradYear: 2029,
      primaryPos: 'QB',
      secondaryPos: 'ATH',
    });
    expect('dnaScore' in sanitized).toBe(false);
    expect('isVerified' in sanitized).toBe(false);
    expect('parentEmail' in sanitized).toBe(false);
  });

  it('findLikelyDuplicatePairs detects exact/fuzzy names, matching emails, and lastName+gradYear+city while prioritizing claimed accounts and avoiding unrelated siblings', () => {
    const players = [
      { id: 'p-claimed', name: 'Jordyn Rivera', gradYear: 2028, city: 'Dover', guardianUid: 'uid-p1', isVerified: false },
      { id: 'p-clinic', name: 'Jordan Rivera', gradYear: 2028, city: 'Dover', isVerified: true, metrics: { sprint: '5.44s', vertical: '22"' } },
      { id: 'p-sib-1', name: 'Emma Smith', gradYear: 2027, city: 'Randolph', isVerified: true },
      { id: 'p-sib-2', name: 'Chloe Smith', gradYear: 2030, city: 'Randolph', isVerified: true },
    ];
    const pii = {
      'p-claimed': { guardianEmail: 'rivera.parent@example.com' },
      'p-clinic': { guardianEmail: 'rivera.parent@example.com', athleteEmail: 'jordan@example.com' },
      'p-sib-1': { guardianEmail: 'smith.family@example.com' },
      'p-sib-2': { guardianEmail: 'smith.family@example.com' },
    };

    const pairs = findLikelyDuplicatePairs(players, pii);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].primary.id).toBe('p-claimed'); // claimed account prioritized as Primary
    expect(pairs[0].duplicate.id).toBe('p-clinic');
    expect(pairs[0].reasons).toEqual(
      expect.arrayContaining(['Fuzzy Name Match', 'Same Parent Email', 'Last Name + Grad Year + City'])
    );

    const preview = buildMergePreviewState(pairs[0].primary, pairs[0].duplicate, { primaryPos: 'WR' });
    expect(preview.isVerified).toBe(true);
    expect(preview.hasClaimedAccount).toBe(true);
    expect(preview.mergedMetrics.sprint).toBe('5.44s');
    expect(preview.mergedMetrics.vertical).toBe('22"');
    expect(preview.projectedScore).toBe(8.0);
  });
});
