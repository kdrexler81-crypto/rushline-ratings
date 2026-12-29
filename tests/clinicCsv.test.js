// tests/clinicCsv.test.js
import { describe, it, expect } from 'vitest';
import {
  CLINIC_CSV_TEMPLATE_HEADERS,
  FORBIDDEN_PUBLIC_PII_KEYS,
  buildClinicCsvTemplateContent,
  parseClinicCsvDocument,
  buildClinicImportRowPlan,
} from '../src/utils/clinicCsv.js';
import { calculateDNAScore } from '../src/utils/dnaScore.js';

describe('Admin Upload Clinic CSV — 14-Column Template, Parser, Privacy & Scoring', () => {
  it('generates a downloadable CSV template with the exact 14 RushLine headers in order and zero drill % columns', () => {
    const expectedHeaders = [
      'Athlete Name',
      'Athlete Email',
      'Parent Email',
      'City',
      'Club/High School',
      'Graduation Year',
      'Primary Position',
      'Secondary Position',
      '40-Yd',
      '5-10-5',
      'L-Drill',
      'Max Speed',
      'Broad Jump',
      'Vertical',
    ];

    expect(CLINIC_CSV_TEMPLATE_HEADERS).toEqual(expectedHeaders);
    expect(CLINIC_CSV_TEMPLATE_HEADERS).toHaveLength(14);

    const csv = buildClinicCsvTemplateContent();
    const headerLine = csv.trim().split('\n')[0].replace(/\r$/, '');
    expect(headerLine.split(',')).toEqual(expectedHeaders);
    expect(csv).not.toMatch(/catching|throwing|flag\s*pull/i);
  });

  it('parses all 14 headers including the "L Drill" alias and ignores Catching %, Throwing %, and Flag Pull % without requiring them', () => {
    const csv = [
      'Athlete Name,Athlete Email,Parent Email,City,Club/High School,Graduation Year,Primary Position,Secondary Position,40-Yd,5-10-5,L Drill,Max Speed,Broad Jump,Vertical,Catching %,Throwing %,Flag Pull %',
      'Jordan Rivera, Jordan@Example.COM , Parent.Rivera@Example.COM ,Succasunna,Roxbury HS / NJ Flag,2028,WR,DB,5.44,4.84,7.74,18.4,84,23.5,95%,88%,90%',
    ].join('\r\n');

    const doc = parseClinicCsvDocument(csv);
    expect(doc.missingRequiredHeaders).toEqual([]);
    expect(doc.ignoredDrillHeaders).toEqual(['Catching %', 'Throwing %', 'Flag Pull %']);
    expect(doc.rows).toHaveLength(1);

    const row = doc.rows[0];
    expect(row.athleteName).toBe('Jordan Rivera');
    expect(row.lDrill).toBe('7.74');
    expect(row.externalClub).toBe('Roxbury HS / NJ Flag');
    expect('catching' in row).toBe(false);
    expect('throwing' in row).toBe(false);
    expect('flag' in row).toBe(false);
    expect('flagPull' in row).toBe(false);
  });

  it('routes Athlete Email and Parent Email strictly to playerPii, never onto public players payload, and flags identical emails', () => {
    const csv = [
      CLINIC_CSV_TEMPLATE_HEADERS.join(','),
      'Maya Prospect, SameEmail@Example.COM , sameemail@example.com ,Dover,DNA Flag NJ,2029,QB,ATH,5.20,4.65,7.45,19.1,7\'2",24',
    ].join('\r\n');

    const parsed = parseClinicCsvDocument(csv);
    expect(parsed.missingRequiredHeaders).toEqual([]);

    const plan = buildClinicImportRowPlan(parsed.rows[0], 1, {
      clinicCohortId: 'spring-2027-combine',
      clinicDate: '2027-04-10',
    });

    expect(plan.valid).toBe(true);
    expect(plan.warnings).toEqual(
      expect.arrayContaining([expect.stringMatching(/Parent Email matches Athlete Email/i)])
    );

    // Emails must be trimmed & lowercased in private playerPii only
    expect(plan.playerPiiPayload.athleteEmail).toBe('sameemail@example.com');
    expect(plan.playerPiiPayload.guardianEmail).toBe('sameemail@example.com');

    // Public players/{playerId} payload must contain ZERO forbidden PII keys
    for (const key of FORBIDDEN_PUBLIC_PII_KEYS) {
      expect(key in plan.publicPlayerPayload, `Unexpected PII key "${key}" on public payload`).toBe(false);
    }
    expect(JSON.stringify(plan.publicPlayerPayload)).not.toContain('sameemail@example.com');

    // Canonical public fields
    expect(plan.publicPlayerPayload.name).toBe('Maya Prospect');
    expect(plan.publicPlayerPayload.city).toBe('Dover');
    expect(plan.publicPlayerPayload.externalClub).toBe('DNA Flag NJ');
    expect(plan.publicPlayerPayload.gradYear).toBe(2029);
    expect(plan.publicPlayerPayload.primaryPos).toBe('QB');
    expect(plan.publicPlayerPayload.secondaryPos).toBe('ATH');
    expect(plan.publicPlayerPayload.hasGuardianEmail).toBe(true);
  });

  it('preserves historical drill metrics and non-CSV profile fields when updating an existing athlete', () => {
    const existingPlayer = {
      id: 'player-existing-1',
      name: 'Taylor Verified',
      primaryPos: 'WR',
      secondaryPos: 'DB',
      gradYear: 2028,
      city: 'Randolph',
      state: 'NJ',
      gpa: '3.95',
      hudlLink: 'https://www.hudl.com/video/3/12345/abc',
      bio: 'Team captain',
      isHidden: false,
      metrics: {
        sprint: '5.50s',
        catching: '92%',
        throwing: '81%',
        flag: '88%',
      },
      combineHistory: [
        {
          date: '2026-10-01',
          location: 'Horseshoe Lake Turf, NJ',
          metrics: {
            sprint: '5.50s',
            catching: '92%',
            throwing: '81%',
            flag: '88%',
          },
        },
      ],
    };

    const existingPiiById = {
      'player-existing-1': {
        guardianEmail: 'parent.taylor@example.com',
        athleteEmail: 'taylor@example.com',
      },
    };

    const plan = buildClinicImportRowPlan(
      {
        athleteName: 'Taylor Verified',
        athleteEmail: '',
        parentEmail: 'parent.taylor@example.com',
        city: '',
        externalClub: 'Morris Elite',
        gradYear: '2028',
        primaryPos: 'WR',
        secondaryPos: '',
        forty: '5.20',
        shuttle: '4.65',
        lDrill: '',
        mph: '18.5',
        broadJump: '',
        vertical: '',
      },
      1,
      {
        players: [existingPlayer],
        playerPiiById: existingPiiById,
        clinicCohortId: 'spring-2027-combine',
        clinicDate: '2027-04-10',
      }
    );

    expect(plan.valid).toBe(true);
    expect(plan.action).toBe('update');
    expect(plan.existingPlayerId).toBe('player-existing-1');

    // Non-CSV fields and blank optional CSV fields must NOT be overwritten with blanks
    expect('state' in plan.publicPlayerPayload).toBe(false);
    expect('gpa' in plan.publicPlayerPayload).toBe(false);
    expect('hudlLink' in plan.publicPlayerPayload).toBe(false);
    expect('bio' in plan.publicPlayerPayload).toBe(false);
    expect('isHidden' in plan.publicPlayerPayload).toBe(false);
    expect('city' in plan.publicPlayerPayload).toBe(false);
    expect('secondaryPos' in plan.publicPlayerPayload).toBe(false);
    expect('athleteEmail' in plan.playerPiiPayload).toBe(false);
    expect(plan.publicPlayerPayload.externalClub).toBe('Morris Elite');

    // Historical drill percentages must remain completely intact
    expect(plan.publicPlayerPayload.metrics.catching).toBe('92%');
    expect(plan.publicPlayerPayload.metrics.throwing).toBe('81%');
    expect(plan.publicPlayerPayload.metrics.flag).toBe('88%');
    expect(plan.publicPlayerPayload.metrics.sprint).toBe('5.20s');
    expect(plan.publicPlayerPayload.metrics.shuttle).toBe('4.65s');
    expect(plan.publicPlayerPayload.metrics.mph).toBe('18.5 mph');
    expect(plan.publicPlayerPayload.combineHistory).toHaveLength(2);
  });

  it('keeps blank measurables null/omitted (never 0 or NaN), keeps Max Speed display-only, and preserves MS grade scaling', () => {
    const baseRow = {
      athleteName: 'Chloe Middle',
      parentEmail: 'parent.chloe@example.com',
      gradYear: '2032', // Middle school grad year
      primaryPos: 'ATH',
      forty: '5.80',
      shuttle: '5.10',
      lDrill: '',
      mph: '15.0',
      broadJump: '',
      vertical: '',
    };

    const fastMphRow = { ...baseRow, mph: '23.5' };

    const planLowMph = buildClinicImportRowPlan(baseRow, 1, {
      clinicCohortId: 'ms-clinic-2027',
      clinicDate: '2027-04-10',
    });
    const planHighMph = buildClinicImportRowPlan(fastMphRow, 1, {
      clinicCohortId: 'ms-clinic-2027',
      clinicDate: '2027-04-10',
    });

    // Blank cells must be null and omitted from metrics (never 0 or NaN)
    expect(planLowMph.parsedMetrics.lDrill).toBeNull();
    expect(planLowMph.parsedMetrics.broadJump).toBeNull();
    expect(planLowMph.parsedMetrics.vertical).toBeNull();
    expect('lDrill' in planLowMph.publicPlayerPayload.metrics).toBe(false);
    expect('broad' in planLowMph.publicPlayerPayload.metrics).toBe(false);
    expect('vertical' in planLowMph.publicPlayerPayload.metrics).toBe(false);

    // Max Speed is strictly display-only — dnaScore must be identical regardless of mph
    expect(planLowMph.computedScore).toBe(planHighMph.computedScore);
    expect(planLowMph.scoreResult.isMS).toBe(true);
    expect(planLowMph.publicPlayerPayload.divisionScale).toBe('MS');

    // Must match direct dnaScore.js calculation with zero drift
    const directMsScore = calculateDNAScore({
      metrics: { forty: 5.8, shuttle: 5.1 },
      position: 'ATH',
      gradYear: 2032,
      timingMethod: 'laser',
    });
    expect(planLowMph.computedScore).toBe(directMsScore.score);
  });

  it('allows valid Athlete Email with blank Parent Email, sets parentLinkPending: true and parentEmail: null, and scores athlete for leaderboard', () => {
    const csv = [
      'Athlete Name,Athlete Email,Parent Email,City,Club/High School,Graduation Year,Primary Position,Secondary Position,40-Yd,5-10- 5,L-Drill,Max Speed,Broad Jump,Vertical',
      '  Riley Solo  ,  Riley.Solo@Example.COM  ,   ,Morristown,NJ Elite,2028,WR,DB,5.44,4.84,7.74,18.2,85,22',
    ].join('\r\n');

    const doc = parseClinicCsvDocument(csv);
    expect(doc.missingRequiredHeaders).toEqual([]);
    expect(doc.rows).toHaveLength(1);
    expect(doc.rows[0].shuttle).toBe('4.84');
    expect(doc.rows[0].lDrill).toBe('7.74');

    const plan = buildClinicImportRowPlan(doc.rows[0], 1, {
      clinicCohortId: 'spring-2027-combine',
      clinicDate: '2027-04-10',
    });

    expect(plan.valid).toBe(true);
    expect(plan.errors).toEqual([]);
    expect(plan.parsedFields.athleteEmail).toBe('riley.solo@example.com');
    expect(plan.parsedFields.parentEmail).toBe('');

    // Public players payload: scored on leaderboard, parentLinkPending: true, zero PII keys
    for (const key of FORBIDDEN_PUBLIC_PII_KEYS) {
      expect(key in plan.publicPlayerPayload).toBe(false);
    }
    expect(plan.publicPlayerPayload.hasGuardianEmail).toBe(false);
    expect(plan.publicPlayerPayload.parentLinkPending).toBe(true);
    expect(plan.publicPlayerPayload.isVerified).toBe(true);
    expect(plan.publicPlayerPayload.isHidden).toBe(false);
    expect(plan.computedScore).toBe(8.0);
    expect(plan.publicPlayerPayload.dnaScore).toBe(8.0);

    // Private playerPii payload stores parentEmail: null & normalized athleteEmail
    expect(plan.playerPiiPayload.parentEmail).toBeNull();
    expect(plan.playerPiiPayload.guardianEmail).toBeNull();
    expect(plan.playerPiiPayload.athleteEmail).toBe('riley.solo@example.com');

    // Backend code payload carries athlete_email and parentLinkPending: true
    expect(plan.backendCodeRow.guardian_email).toBe('');
    expect(plan.backendCodeRow.athlete_email).toBe('riley.solo@example.com');
    expect(plan.backendCodeRow.parentLinkPending).toBe(true);
  });

  it('allows valid Parent Email with blank Athlete Email and normalizes mixed-case/whitespace-padded emails & header variations', () => {
    const csv = [
      'Athlete Name,Athlete Email,Parent Email,City,Club/High School,Graduation Year,Primary Position,Secondary Position,40-Yd,5-10- 5,L Drill,Max Speed,Broad Jump,Vertical',
      'Sam ParentOnly,   ,  Parent.Sam@Example.COM  ,Dover,Roxbury HS,2029,QB,,5.20,4.65,7.45,19.0,88.5,24',
    ].join('\r\n');

    const doc = parseClinicCsvDocument(csv);
    expect(doc.missingRequiredHeaders).toEqual([]);
    expect(doc.rows[0].shuttle).toBe('4.65');
    expect(doc.rows[0].lDrill).toBe('7.45');

    const plan = buildClinicImportRowPlan(doc.rows[0], 1, {
      clinicCohortId: 'spring-2027-combine',
      clinicDate: '2027-04-10',
    });

    expect(plan.valid).toBe(true);
    expect(plan.parsedFields.parentEmail).toBe('parent.sam@example.com');
    expect(plan.parsedFields.athleteEmail).toBe('');
    expect(plan.publicPlayerPayload.hasGuardianEmail).toBe(true);
    expect(plan.publicPlayerPayload.parentLinkPending).toBe(false);
    expect(plan.playerPiiPayload.guardianEmail).toBe('parent.sam@example.com');
    expect('athleteEmail' in plan.playerPiiPayload).toBe(false);
    expect(plan.computedScore).toBe(9.0);
  });

  it('flags and rejects rows missing BOTH Athlete Email and Parent Email', () => {
    const plan = buildClinicImportRowPlan(
      {
        athleteName: 'No Email Prospect',
        athleteEmail: '   ',
        parentEmail: '',
        gradYear: '2028',
        primaryPos: 'WR',
        forty: '5.44',
      },
      1,
      {
        clinicCohortId: 'spring-2027-combine',
        clinicDate: '2027-04-10',
      }
    );

    expect(plan.valid).toBe(false);
    expect(plan.errors).toEqual(
      expect.arrayContaining([expect.stringMatching(/Missing both Athlete Email and Parent Email/i)])
    );
  });

  it('flags and skips rows with a non-empty invalid Parent Email even when Athlete Email is valid', () => {
    const plan = buildClinicImportRowPlan(
      {
        athleteName: 'Bad Parent Format',
        athleteEmail: '  Valid.Athlete@Example.COM  ',
        parentEmail: '  not-a-valid-email  ',
        gradYear: '2028',
        primaryPos: 'WR',
        forty: '5.44',
      },
      1,
      {
        clinicCohortId: 'spring-2027-combine',
        clinicDate: '2027-04-10',
      }
    );

    expect(plan.valid).toBe(false);
    expect(plan.errors).toEqual(
      expect.arrayContaining([expect.stringMatching(/Invalid Parent Email/i)])
    );
  });

  it('matches returning athletes by athleteEmail, sibling-safe parentEmail+name, or normalized name+gradYear, keeping all-time best verified marks and deduplicated clinicHistory', () => {
    const existingReturning = {
      id: 'player-returning-1',
      name: "Maya O'Connor",
      primaryPos: 'WR',
      gradYear: 2028,
      grade: 10,
      city: 'Dover',
      isVerified: true,
      clinicCohortId: 'fall-2026-clinic',
      combineDate: '2026-10-15',
      metrics: {
        sprint: '5.20s',   // faster than new 5.44s -> must keep 5.20s
        shuttle: '4.84s',  // slower than new 4.65s -> must upgrade to 4.65s
        vertical: '21"',   // lower than new 24"    -> must upgrade to 24"
        broad: `7'4.5"`,   // higher than new 85"   -> must keep 7'4.5"
        mph: '18.0 mph',   // lower than new 19.2   -> must upgrade to 19.2 mph
      },
      combineHistory: [
        {
          date: '2026-10-15',
          clinicCohortId: 'fall-2026-clinic',
          event: 'Fall 2026 Clinic',
          verified: true,
          metrics: { sprint: '5.20s', shuttle: '4.84s', vertical: '21"', broad: `7'4.5"` },
        },
      ],
      clinicHistory: [
        { clinicCohortId: 'fall-2026-clinic', event: 'Fall 2026 Clinic', date: '2026-10-15' },
      ],
    };

    const existingSibling = {
      id: 'player-sibling-2',
      name: "Chloe O'Connor",
      primaryPos: 'QB',
      gradYear: 2030,
      isVerified: true,
      metrics: { sprint: '5.60s' },
    };

    const piiById = {
      'player-returning-1': {
        guardianEmail: 'oconnor.family@example.com',
        athleteEmail: 'maya.oconnor@example.com',
      },
      'player-sibling-2': {
        guardianEmail: 'oconnor.family@example.com',
      },
    };

    // 1. Fallback match on normalized name (ignoring punctuation/case/extra spaces) + gradYear when email differs/blank
    const returningPlan = buildClinicImportRowPlan(
      {
        athleteName: '  maya   oconnor  ',
        athleteEmail: '',
        parentEmail: 'oconnor.new@example.com',
        gradYear: '2028',
        primaryPos: 'WR',
        forty: '5.44',
        shuttle: '4.65',
        lDrill: '7.45',
        mph: '19.2',
        broadJump: '85',
        vertical: '24',
      },
      1,
      {
        players: [existingReturning, existingSibling],
        playerPiiById: piiById,
        clinicCohortId: 'spring-2027-combine',
        clinicDate: '2027-04-10',
      }
    );

    expect(returningPlan.valid).toBe(true);
    expect(returningPlan.action).toBe('update');
    expect(returningPlan.existingPlayerId).toBe('player-returning-1');

    // All-time best verified marks preserved across clinics (never overwritten by slower new mark)
    expect(returningPlan.publicPlayerPayload.metrics).toMatchObject({
      sprint: '5.20s',
      shuttle: '4.65s',
      lDrill: '7.45s',
      vertical: '24"',
      broad: `7'4.5"`,
      mph: '19.2 mph',
    });

    // Deduplicated clinicHistory keeps credit for both attended clinics
    expect(returningPlan.publicPlayerPayload.clinicHistory).toHaveLength(2);
    expect(returningPlan.publicPlayerPayload.clinicHistory.map((c) => c.clinicCohortId)).toEqual([
      'fall-2026-clinic',
      'spring-2027-combine',
    ]);

    // 2. Sibling sharing same parentEmail with DIFFERENT name creates a new athlete instead of colliding
    const newSiblingPlan = buildClinicImportRowPlan(
      {
        athleteName: "Emma O'Connor",
        athleteEmail: '',
        parentEmail: 'oconnor.family@example.com',
        gradYear: '2031',
        primaryPos: 'ATH',
        forty: '5.80',
      },
      2,
      {
        players: [existingReturning, existingSibling],
        playerPiiById: piiById,
        clinicCohortId: 'spring-2027-combine',
        clinicDate: '2027-04-10',
      }
    );

    expect(newSiblingPlan.valid).toBe(true);
    expect(newSiblingPlan.action).toBe('create');
    expect(newSiblingPlan.existingPlayerId).toBeNull();
  });
});
