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

  it('routes unverified athletes with metrics in metrics, combineHistory, or selfReportedMetrics through v2.2 unverified penalties without flipping isVerified or overwriting dnaScore', () => {
    // 1. Explicitly unverified (`isVerified: false`) with metrics in `metrics` AND stale `speedVerifications: { sprint: 'laser' }`
    //    Timed runs offset by -0.20s -> exact 8.0 after +0.20s hand-time penalty; jumps carry 0 penalty (23.5" -> 8.75, 88" -> 8.86) -> 8.2
    const unverifiedMetricsDoc = {
      id: 'unver-metrics-1',
      name: 'Unverified Metrics Athlete',
      primaryPos: 'WR',
      grade: 10,
      isVerified: false,
      dnaScore: 0,
      speedVerifications: { sprint: 'laser', shuttle: 'laser', lDrill: 'laser' },
      metrics: {
        sprint: '5.24s',    // +0.20 -> 5.44 (8.0)
        shuttle: '4.64s',   // +0.20 -> 4.84 (8.0)
        lDrill: '7.54s',    // +0.20 -> 7.74 (8.0)
        vertical: '23.5"',  // 0 penalty -> 23.5 (8.75)
        broad: '88"',       // 0 penalty -> 88.0 (8.86)
        mph: '19.5 mph',    // display-only
      },
      selfReportedMetrics: {},
    };
    const resMetrics = evaluatePlayerRecalculation(unverifiedMetricsDoc, {
      cleanupPatch: { guardianEmail: '__DELETE_FIELD__' },
    });
    expect(resMetrics.category).toBe('self_reported');
    expect(resMetrics.action).toBe('update');
    expect(resMetrics.nextScore).toBe(8.2);
    expect(resMetrics.patch).toEqual({
      guardianEmail: '__DELETE_FIELD__',
      unverifiedPreviewScore: 8.2,
      unverifiedPreviewTier: getTierLabel(8.2, 10),
      unverifiedPreviewVersion: '2.2',
      divisionScale: 'HS',
    });
    expect('dnaScore' in resMetrics.patch).toBe(false);
    expect('isVerified' in resMetrics.patch).toBe(false);

    // Confirm raw 8.0 laser marks on unverified athlete score 7.1 (< 8.0 due to +0.20s timed run penalties, while jumps stay at 8.0)
    const raw8LaserMarksUnverified = evaluatePlayerRecalculation({
      ...unverifiedMetricsDoc,
      metrics: { sprint: '5.44s', shuttle: '4.84s', lDrill: '7.74s', vertical: '22"', broad: '85"' },
    });
    expect(raw8LaserMarksUnverified.nextScore).toBe(7.1);
    expect(raw8LaserMarksUnverified.nextScore).toBeLessThan(8.0);

    // 2. Explicitly unverified (`isVerified: false`) with metrics ONLY in `combineHistory` (respecting 10/17/26 L-Drill exclusion)
    const unverifiedHistoryDoc = {
      id: 'unver-history-1',
      name: 'Unverified History Athlete',
      primaryPos: 'DB',
      grade: 10,
      isVerified: false,
      metrics: {},
      selfReportedMetrics: {},
      combineHistory: [
        { date: '2026-10-17', metrics: { lDrill: '7.00s', sprint: '5.24s' } }, // 10/17 lDrill excluded; sprint +0.20 -> 5.44 (8.0)
        { date: '2026-11-01', metrics: { vertical: '23.5"', broad: `7'4"` } }, // 0 jump penalty: vertical 8.75, broad 8.86 -> 8.4
      ],
    };
    const resHistory = evaluatePlayerRecalculation(unverifiedHistoryDoc);
    expect(resHistory.category).toBe('self_reported');
    expect(resHistory.action).toBe('update');
    expect(resHistory.nextScore).toBe(8.4);
    expect('dnaScore' in resHistory.patch).toBe(false);
    expect('isVerified' in resHistory.patch).toBe(false);

    // 3. Legacy `isVerified: true` doc with NO scoreable verified combine metrics (only stale `dnaScore: 6.5` and display-only `metrics.mph`)
    //    AND scoreable `selfReportedMetrics` -> MUST NOT skip as `missing_verified_metrics`; routes to unverified preview path
    const legacyVerifiedFlagSelfReported = {
      id: 'legacy-flag-self-1',
      name: 'Legacy Flag Self Reported',
      primaryPos: 'ATH',
      grade: 10,
      isVerified: true,
      dnaScore: 6.5, // stale non-zero score previously caused calculateSelfReportedDNAScore to skip!
      metrics: { mph: '18.6 mph' }, // display-only previously tripped hasVerifiedCombineMetrics!
      combineHistory: [{ date: '2026-10-17', dnaScore: 6.5, metrics: {} }],
      selfReportedMetrics: {
        sprint: 5.24,    // +0.20 -> 5.44 (8.0)
        shuttle: 4.64,   // +0.20 -> 4.84 (8.0)
        lDrill: 7.54,    // +0.20 -> 7.74 (8.0)
        vertical: 23.5,  // 0 penalty -> 8.75
        broad: 88,       // 0 penalty -> 8.86
      },
    };
    const resLegacyFlag = evaluatePlayerRecalculation(legacyVerifiedFlagSelfReported);
    expect(resLegacyFlag.category).toBe('self_reported');
    expect(resLegacyFlag.action).toBe('update');
    expect(resLegacyFlag.nextScore).toBe(8.2);
    expect(resLegacyFlag.patch.unverifiedPreviewScore).toBe(8.2);
    expect(resLegacyFlag.patch.unverifiedPreviewVersion).toBe('2.2');
    expect('dnaScore' in resLegacyFlag.patch).toBe(false);
    expect('isVerified' in resLegacyFlag.patch).toBe(false);

    // 4. Legacy root-level metrics & alias keys (`dash40`, `broadFeet`/`broadInches`, `eventHistory`)
    const rootAliasVerified = {
      id: 'root-alias-1',
      name: 'Root Alias Athlete',
      primaryPos: 'WR',
      grade: 10,
      isVerified: true,
      dash40: '5.44s',
      broadFeet: 7,
      broadInches: 1, // 85 in -> 8.0
      verticalInches: 22, // 22 in -> 8.0
    };
    const resRootAlias = evaluatePlayerRecalculation(rootAliasVerified);
    expect(resRootAlias.category).toBe('verified');
    expect(resRootAlias.action).toBe('update');
    expect(resRootAlias.nextScore).toBe(8.0);
    expect(resRootAlias.patch.dnaScore).toBe(8.0);
    expect(resRootAlias.patch.dnaScoreVersion).toBe('2.2');
  });

  it('recalculates all 79 mixed athlete profiles (verified, verifiedMetrics-only, self-reported across metrics/combineHistory/selfReportedMetrics, unchanged, 12 no_metrics, missing_verified_metrics, error) so updated + unchanged + skipped === 79', async () => {
    const cohort = [];

    // 1. 28 verified athletes upgrading from v2.1 -> v2.2 (including combineHistory & legacy PII cleanup)
    for (let i = 0; i < 28; i += 1) {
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

    // 3. 6 verified athletes ALREADY recalculated on v2.2 with identical metadata (unchanged, 0 writes)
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

    // 4. 20 unverified / self-reported athletes spanning:
    //    - selfReportedMetrics (i = 0..7, including legacy isVerified: true + stale dnaScore: 6.8 + metrics.mph)
    //    - metrics-only with isVerified: false (i = 8..13)
    //    - combineHistory-only with isVerified: false (i = 14..19)
    for (let i = 0; i < 20; i += 1) {
      if (i < 8) {
        cohort.push({
          id: `self-reported-${i}`,
          name: `Self Reported ${i}`,
          primaryPos: i % 2 === 0 ? 'WR' : 'DB',
          grade: 10,
          isVerified: i < 2 ? true : false, // i = 0,1 simulate legacy accidental isVerified: true w/ stale score + mph-only metrics
          dnaScore: i === 0 ? 6.8 : 0,
          metrics: i === 1 ? { mph: '18.2 mph' } : {},
          combineHistory: [],
          selfReportedMetrics:
            i < 4
              ? { vertical: 23.5, broad: 88, mph: 18.2 }
              : { sprint: 5.44, shuttle: 4.84, lDrill: 7.74, mph: 19.0 },
        });
      } else if (i < 14) {
        cohort.push({
          id: `self-reported-${i}`,
          name: `Unverified Metrics ${i}`,
          primaryPos: 'ATH',
          grade: 10,
          isVerified: false,
          speedVerifications: { sprint: 'laser' }, // must be overridden by forced unverified penalties
          metrics: { sprint: '5.44s', shuttle: '4.84s', vertical: '22"', broad: '85"' },
          selfReportedMetrics: {},
        });
      } else {
        cohort.push({
          id: `self-reported-${i}`,
          name: `Unverified History ${i}`,
          primaryPos: 'LB',
          grade: 10,
          isVerified: false,
          metrics: {},
          selfReportedMetrics: {},
          combineHistory: [{ date: '2026-11-05', metrics: { shuttle: '4.84s', lDrill: '7.74s', broad: '85"' } }],
        });
      }
    }

    // 5. 4 self-reported athletes ALREADY up to date on v2.2 (unchanged; 0 jump penalty: vertical 23.5 / broad 88 -> 8.8)
    for (let i = 0; i < 4; i += 1) {
      cohort.push({
        id: `self-unchanged-${i}`,
        name: `Self Unchanged ${i}`,
        primaryPos: 'ATH',
        grade: 10,
        isVerified: false,
        metrics: {},
        unverifiedPreviewScore: 8.8,
        unverifiedPreviewTier: getTierLabel(8.8, 10),
        unverifiedPreviewVersion: '2.2',
        divisionScale: 'HS',
        selfReportedMetrics: { vertical: 23.5, broad: 88 },
      });
    }

    // 6. 12 unverified athletes with zero metrics or display-only Max Speed / splits only -> skipped (no_metrics)
    for (let i = 0; i < 12; i += 1) {
      cohort.push({
        id: `no-metrics-${i}`,
        name: `No Metrics ${i}`,
        primaryPos: 'ATH',
        grade: 10,
        isVerified: false,
        metrics: i % 2 === 0 ? {} : { mph: '19.4 mph', tenYd: '1.72s', twentyYd: '2.95s' },
        selfReportedMetrics: i % 2 === 0 ? {} : { mph: 19.4, tenYd: 1.72, twentyYd: 2.95 },
      });
    }

    // 7. 2 verified-flagged athletes with zero scoreable verified metrics AND zero self-reported metrics -> skipped (missing_verified_metrics)
    for (let i = 0; i < 2; i += 1) {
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
    expect(summary.verifiedUpdated).toBe(34);      // 28 upgraded + 6 verifiedMetrics-only
    expect(summary.selfReportedUpdated).toBe(20);  // 20 unverified / self-reported previews updated
    expect(summary.updatedCount).toBe(54);
    expect(summary.verifiedUnchanged).toBe(6);
    expect(summary.selfReportedUnchanged).toBe(4);
    expect(summary.unchangedCount).toBe(10);
    expect(summary.skippedReasons).toEqual({
      no_metrics: 12,
      missing_verified_metrics: 2,
      missing_position: 0,
      error: 1,
    });
    expect(summary.skippedCount).toBe(15);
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

    // Verify ALL 20 unverified / self-reported athletes NEVER get official `dnaScore` or `isVerified: true` written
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

    // Also verify Max Speed display-only on unverified path
    const unverifiedSlow = evaluatePlayerRecalculation({
      ...baseVerified,
      isVerified: false,
      metrics: { sprint: '5.44s', shuttle: '4.84s', vertical: '22"', broad: '85"', mph: '12.0 mph' },
    });
    const unverifiedFast = evaluatePlayerRecalculation({
      ...baseVerified,
      isVerified: false,
      metrics: { sprint: '5.44s', shuttle: '4.84s', vertical: '22"', broad: '85"', mph: '23.0 mph' },
    });
    expect(unverifiedSlow.nextScore).toBe(unverifiedFast.nextScore);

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
