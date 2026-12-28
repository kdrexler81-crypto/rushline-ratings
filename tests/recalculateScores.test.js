import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getTierLabel } from '../src/utils/dnaScore.js';
import {
  evaluatePlayerRecalculation,
  recalculateAllPlayerScores,
} from '../src/utils/recalculateScores.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

describe('RushLine / DNA Score v2.2 — Admin Batch Recalculation (Full Collection Breakdown)', () => {
  it('fetches the full players collection with zero .where() or .orderBy() query filters', () => {
    const src = readFileSync(path.resolve(__dirname, '../src/utils/recalculateScores.js'), 'utf8');
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(codeOnly).toMatch(/getDocs\s*\(\s*collection\s*\(\s*db,\s*'artifacts',\s*appId,\s*'public',\s*'data',\s*'players'\s*\)\s*\)/);
    expect(codeOnly).not.toMatch(/\bwhere\s*\(/);
    expect(codeOnly).not.toMatch(/\borderBy\s*\(/);
  });

  it('recalculates all 79 mixed athlete profiles (verified, verifiedMetrics-only, self-reported, partial, unchanged, display-only, empty, error) so updated + unchanged + skipped === 79', async () => {
    const cohort = [];

    // 1. 30 verified athletes upgrading from v2.1 -> v2.2 (including combineHistory & legacy PII cleanup)
    for (let i = 0; i < 30; i += 1) {
      cohort.push({
        id: `ver-upgrade-${i}`,
        name: `Verified Athlete ${i}`,
        primaryPos: ['WR', 'DB', 'LB', 'RUSHER', 'QB', 'ATH'][i % 6],
        grade: i % 5 === 0 ? 7 : 10,
        isVerified: true,
        dnaScore: 7.5,
        dnaScoreVersion: '2.1',
        dnaTier: 'Impact Scholarship (D1 / NAIA / Upper D2)',
        divisionScale: i % 5 === 0 ? 'MS' : 'HS',
        ...(i === 0 ? { accessCode: 'LEGACY-PII-1' } : {}),
        metrics: {
          sprint: '5.44s',
          shuttle: '4.84s',
          lDrill: '7.74s',
          vertical: '22"',
          broad: `7'1"`,
          catching: '91%',
          flag: '76%',
          throwing: '79%',
          mph: '18.5 mph',
        },
        combineHistory: [
          {
            date: '2026-10-01',
            dnaScore: 8.6, // stale higher v2.1 score that must be downgraded to v2.2
            metrics: {
              sprint: '5.44s',
              shuttle: '4.84s',
              lDrill: '7.74s',
              vertical: '22"',
              broad: `7'1"`,
              catching: '91%',
              flag: '76%',
              throwing: '79%',
            },
          },
        ],
      });
    }

    // 2. 6 verified athletes with metrics ONLY in `verifiedMetrics` (clinic-redeemed) + 2 missing primaryPos (defaulted to ATH)
    for (let i = 0; i < 6; i += 1) {
      cohort.push({
        id: `ver-metrics-only-${i}`,
        name: `Verified MetricsOnly ${i}`,
        ...(i < 2 ? {} : { primaryPos: 'WR' }),
        grade: 10,
        isVerified: true,
        dnaScore: 0,
        metrics: {},
        verifiedMetrics: {
          sprint: '5.44s',
          shuttle: '4.84s',
          vertical: '22"',
        },
      });
    }

    // 3. 6 verified athletes ALREADY recalculated on v2.2 with identical metadata (must count as unchanged, 0 writes)
    for (let i = 0; i < 6; i += 1) {
      cohort.push({
        id: `ver-unchanged-${i}`,
        name: `Verified Unchanged ${i}`,
        primaryPos: 'WR',
        grade: 10,
        isVerified: true,
        dnaScore: 8.0,
        dnaScoreVersion: '2.2',
        dnaTier: getTierLabel(8.0, 10),
        divisionScale: 'HS',
        metrics: { sprint: '5.44s', shuttle: '4.84s', lDrill: '7.74s', vertical: '22"', broad: '85"' },
      });
    }

    // 4. 20 unverified / self-reported athletes (including jump-only, partial-metric, and accidental isVerified: true w/ dnaScore: 0)
    for (let i = 0; i < 20; i += 1) {
      cohort.push({
        id: `self-reported-${i}`,
        name: `Self Reported ${i}`,
        primaryPos: i % 2 === 0 ? 'WR' : 'DB',
        grade: 10,
        isVerified: i === 0 ? true : false, // i === 0 simulates legacy accidental isVerified: true + empty metrics
        dnaScore: 0,
        metrics: {},
        combineHistory: [],
        selfReportedMetrics:
          i < 5
            ? { vertical: 23.5, broad: 88, mph: 18.2 } // jump-only self-reported
            : { sprint: 5.44, shuttle: 4.84, lDrill: 7.74, mph: 19.0 },
      });
    }

    // 5. 4 self-reported athletes ALREADY up to date on v2.2 (unchanged)
    for (let i = 0; i < 4; i += 1) {
      cohort.push({
        id: `self-unchanged-${i}`,
        name: `Self Unchanged ${i}`,
        primaryPos: 'ATH',
        grade: 10,
        isVerified: false,
        metrics: {},
        unverifiedPreviewScore: 8.0,
        unverifiedPreviewTier: getTierLabel(8.0, 10),
        unverifiedPreviewVersion: '2.2',
        divisionScale: 'HS',
        selfReportedMetrics: { vertical: 23.5, broad: 88 }, // -1.5 -> 22.0 (8.0), -3.0 -> 85.0 (8.0)
      });
    }

    // 6. 8 athletes with zero metrics or display-only Max Speed / splits only -> skipped (no_metrics)
    for (let i = 0; i < 8; i += 1) {
      cohort.push({
        id: `no-metrics-${i}`,
        name: `No Metrics ${i}`,
        primaryPos: 'ATH',
        grade: 10,
        isVerified: false,
        metrics: i % 2 === 0 ? {} : { mph: '19.4 mph' },
        selfReportedMetrics: i % 2 === 0 ? {} : { mph: 19.4, tenYd: 1.72, twentyYd: 2.95 },
      });
    }

    // 7. 4 verified-flagged athletes with zero verified combine metrics and no self-reported fallback -> skipped (missing_verified_metrics)
    for (let i = 0; i < 4; i += 1) {
      cohort.push({
        id: `missing-verified-${i}`,
        name: `Missing Verified ${i}`,
        primaryPos: 'QB',
        grade: 11,
        isVerified: true,
        metrics: { mph: '17.8 mph' }, // display-only Max Speed must NOT produce a score
      });
    }

    // 8. 1 athlete whose Firestore write throws an error -> isolated per-doc (never aborts loop!)
    cohort.push({
      id: 'write-error-athlete',
      name: 'Write Error Athlete',
      primaryPos: 'WR',
      grade: 10,
      isVerified: true,
      dnaScore: 6.0,
      metrics: { sprint: '5.44s', shuttle: '4.84s' },
    });

    expect(cohort).toHaveLength(79);

    const writtenPatches = new Map();
    const summary = await recalculateAllPlayerScores({
      players: cohort,
      dryRun: false,
      buildCleanupPatch: (p) => ('accessCode' in p ? { accessCode: '__DELETE_FIELD__' } : {}),
      updatePlayerDoc: async (id, patch) => {
        if (id === 'write-error-athlete') {
          const err = new Error('Simulated permission failure');
          err.code = 'permission-denied';
          throw err;
        }
        writtenPatches.set(id, patch);
      },
      logger: { info: () => {}, error: () => {} },
    });

    // Exact sum invariant across all 79 athletes
    expect(summary.scoreVersion).toBe('2.2');
    expect(summary.totalFetched).toBe(79);
    expect(summary.updatedCount + summary.unchangedCount + summary.skippedCount).toBe(79);

    // Exact category breakdown
    expect(summary.verifiedUpdated).toBe(36);      // 30 upgraded + 6 verifiedMetrics-only
    expect(summary.selfReportedUpdated).toBe(20);  // 20 self-reported previews updated
    expect(summary.updatedCount).toBe(56);
    expect(summary.verifiedUnchanged).toBe(6);
    expect(summary.selfReportedUnchanged).toBe(4);
    expect(summary.unchangedCount).toBe(10);
    expect(summary.skippedReasons).toEqual({
      no_metrics: 8,
      missing_verified_metrics: 4,
      missing_position: 0,
      error: 1,
    });
    expect(summary.skippedCount).toBe(13);
    expect(summary.defaultedPositionCount).toBe(2);
    expect(summary.errors).toHaveLength(1);
    expect(summary.errors[0].id).toBe('write-error-athlete');

    // Verify legacy PII cleanup + combineHistory v2.2 downgrade on verified athlete
    const firstVerifiedPatch = writtenPatches.get('ver-upgrade-0');
    expect(firstVerifiedPatch.accessCode).toBe('__DELETE_FIELD__');
    expect(firstVerifiedPatch.dnaScoreVersion).toBe('2.2');
    expect(firstVerifiedPatch.dnaScore).toBeGreaterThan(8.0); // Grade 7 MS offset applied
    expect(firstVerifiedPatch.combineHistory[0].dnaScoreVersion).toBe('2.2');

    // Verify HS verified athlete's stale 8.6 combineHistory entry was recalculated to exact 8.0
    const hsVerifiedPatch = writtenPatches.get('ver-upgrade-1');
    expect(hsVerifiedPatch.dnaScore).toBe(8.0);
    expect(hsVerifiedPatch.combineHistory[0].dnaScore).toBe(8.0);

    // Verify self-reported athletes NEVER get official `dnaScore` or `isVerified: true` written
    for (let i = 0; i < 20; i += 1) {
      const patch = writtenPatches.get(`self-reported-${i}`);
      expect(patch).toBeDefined();
      expect('dnaScore' in patch).toBe(false);
      expect('isVerified' in patch).toBe(false);
      expect(patch.unverifiedPreviewScore).toBeGreaterThan(0);
      expect(Number.isNaN(patch.unverifiedPreviewScore)).toBe(false);
      expect(patch.unverifiedPreviewVersion).toBe('2.2');
    }

    // Verify zero writes for unchanged or skipped athletes (never writes 0.0 or NaN)
    expect(writtenPatches.has('ver-unchanged-0')).toBe(false);
    expect(writtenPatches.has('self-unchanged-0')).toBe(false);
    expect(writtenPatches.has('no-metrics-0')).toBe(false);
    expect(writtenPatches.has('missing-verified-0')).toBe(false);
    for (const patch of writtenPatches.values()) {
      if ('dnaScore' in patch) {
        expect(patch.dnaScore).toBeGreaterThan(0);
        expect(Number.isNaN(patch.dnaScore)).toBe(false);
      }
      if ('unverifiedPreviewScore' in patch) {
        expect(patch.unverifiedPreviewScore).toBeGreaterThan(0);
        expect(Number.isNaN(patch.unverifiedPreviewScore)).toBe(false);
      }
    }
  });

  it('supports dryRun without executing any writes and keeps Max Speed strictly display-only', async () => {
    let writeCalls = 0;
    const baseVerified = {
      id: 'speed-check-1',
      name: 'Speed Check',
      primaryPos: 'WR',
      grade: 10,
      isVerified: true,
      metrics: { sprint: '5.44s', shuttle: '4.84s', lDrill: '7.74s', mph: '13.0 mph' },
    };
    const fastVerified = {
      ...baseVerified,
      metrics: { ...baseVerified.metrics, mph: '22.5 mph' },
    };

    const evalSlow = evaluatePlayerRecalculation(baseVerified);
    const evalFast = evaluatePlayerRecalculation(fastVerified);
    expect(evalSlow.nextScore).toBe(evalFast.nextScore);

    const drySummary = await recalculateAllPlayerScores({
      players: [baseVerified],
      dryRun: true,
      updatePlayerDoc: async () => {
        writeCalls += 1;
      },
      logger: { info: () => {}, error: () => {} },
    });
    expect(drySummary.dryRun).toBe(true);
    expect(drySummary.totalFetched).toBe(1);
    expect(drySummary.updatedCount).toBe(1);
    expect(writeCalls).toBe(0);
  });
});
