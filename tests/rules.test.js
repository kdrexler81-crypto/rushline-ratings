import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  collection,
  getDocs,
  query,
  where,
  serverTimestamp,
  setLogLevel,
} from 'firebase/firestore';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RULES_PATH = path.resolve(__dirname, '../firestore.rules');
const PROJECT_ID = 'demo-dna-test';
const APP_ID = 'demo-dna-app';

const dataPath = (...segments) => ['artifacts', APP_ID, 'public', 'data', ...segments];
const piiPath = (...segments) => ['artifacts', APP_ID, 'private', 'data', 'playerPii', ...segments];

const USERS = {
  athlete: { uid: 'uid-athlete-1', email: 'athlete@test.com' },
  otherAthlete: { uid: 'uid-athlete-2', email: 'other.athlete@test.com' },
  parent: { uid: 'uid-parent-1', email: 'parent@test.com' },
  scoutEdu: { uid: 'uid-scout-edu', email: 'scout@college.edu' },
  scoutOtherEdu: { uid: 'uid-scout-other', email: 'coach2@rival.edu' },
  scoutNewEdu: { uid: 'uid-scout-new-edu', email: 'newcoach@university.edu' },
  scoutGmail: { uid: 'uid-scout-gmail', email: 'fakecoach@gmail.com' },
  legacyScout: { uid: 'uid-scout-legacy', email: 'legacy.coach@gmail.com' },
  admin: { uid: 'uid-admin-1', email: 'admin@dnaflagfootball.com' },
  fakeAdmin: { uid: 'uid-fake-admin', email: 'fakeadmin@dnaflagfootball.com' },
  unverifiedSpoof: { uid: 'uid-spoof-athlete', email: 'athlete@test.com' },
};

let testEnv;

describe('DNA Flag Ratings -- Firestore Security Rules Gate', () => {
  beforeAll(async () => {
    setLogLevel('error');

    const [host, portStr] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        host,
        port: Number(portStr) || 8080,
        rules: readFileSync(RULES_PATH, 'utf8'),
      },
    });
  });

  afterAll(async () => {
    if (testEnv) {
      await testEnv.cleanup();
    }
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();

      // Seed explicit admin allowlist document for legitimate admin
      await setDoc(doc(db, ...dataPath('admins', USERS.admin.uid)), {
        uid: USERS.admin.uid,
        email: USERS.admin.email,
        role: 'admin',
      });

      // Seed primary athlete public profile (ZERO PII on public players doc)
      await setDoc(doc(db, ...dataPath('players', 'player-1')), {
        name: 'Taylor Test',
        primaryPos: 'QB',
        gradYear: 2028,
        city: 'Succasunna',
        state: 'NJ',
        gpa: '3.8',
        dnaScore: 8.6,
        metrics: {
          sprint: '4.92s',
          shuttle: '4.35s',
          lDrill: '7.10s',
          mph: '18.2 mph',
          catching: '92%',
          throwing: '90%',
          flag: '88%',
        },
        speedVerifications: {
          sprint: 'laser',
          shuttle: 'laser',
          lDrill: 'laser',
          mph: 'laser',
        },
        combineHistory: [
          {
            date: '2026-10-01',
            dnaScore: 8.6,
            metrics: { sprint: '4.92s' },
          },
        ],
        athleteUid: USERS.athlete.uid,
        guardianUid: USERS.parent.uid,
        hasGuardianEmail: true,
        isHidden: false,
        views: 12,
        createdAt: 1700000000000,
      });

      // Seed private PII doc for player-1
      await setDoc(doc(db, ...piiPath('player-1')), {
        athleteUid: USERS.athlete.uid,
        athleteEmail: USERS.athlete.email,
        guardianUid: USERS.parent.uid,
        guardianEmail: USERS.parent.email,
        accessCode: 'DNA123',
        updatedAt: 1700000000000,
      });

      // Seed a second athlete owned by someone else (public doc has zero PII)
      await setDoc(doc(db, ...dataPath('players', 'player-2')), {
        name: 'Jordan Rival',
        primaryPos: 'WR',
        gradYear: 2027,
        city: 'Miami',
        state: 'FL',
        gpa: '3.9',
        dnaScore: 8.9,
        metrics: { sprint: '4.80s' },
        athleteUid: USERS.otherAthlete.uid,
        guardianUid: 'uid-other-parent',
        hasGuardianEmail: true,
        isHidden: false,
        views: 5,
        createdAt: 1700000000000,
      });

      await setDoc(doc(db, ...piiPath('player-2')), {
        athleteUid: USERS.otherAthlete.uid,
        athleteEmail: USERS.otherAthlete.email,
        guardianUid: 'uid-other-parent',
        guardianEmail: 'other.parent@test.com',
        accessCode: 'RIV456',
        updatedAt: 1700000000000,
      });

      // Seed role link docs (used for list queries)
      await setDoc(doc(db, ...dataPath('athletes', USERS.athlete.uid)), {
        uid: USERS.athlete.uid,
        email: USERS.athlete.email,
        role: 'athlete',
        linkedAthleteId: 'player-1',
      });
      await setDoc(doc(db, ...dataPath('parents', USERS.parent.uid)), {
        uid: USERS.parent.uid,
        email: USERS.parent.email,
        role: 'parent',
        linkedAthleteId: 'player-1',
      });

      // Seed approved .edu scout
      await setDoc(doc(db, ...dataPath('recruiters', USERS.scoutEdu.uid)), {
        name: 'Coach Alex Miller',
        school: 'Keiser University',
        collegeId: 'college-keiser',
        email: USERS.scoutEdu.email,
        role: 'recruiter',
        approved: true,
        board: { priority: ['player-1'], interested: [], pass: [] },
        notes: { 'player-1': 'Top 2028 QB target -- confidential staff note.' },
        createdAt: 1700000000000,
      });

      // Seed second approved .edu scout (for cross-claim denial check)
      await setDoc(doc(db, ...dataPath('recruiters', USERS.scoutOtherEdu.uid)), {
        name: 'Coach Sam Brooks',
        school: 'Rival University',
        collegeId: 'college-rival',
        email: USERS.scoutOtherEdu.email,
        role: 'recruiter',
        approved: true,
        board: { priority: [], interested: [], pass: [] },
        notes: {},
        createdAt: 1700000000000,
      });

      // Seed legacy pre-existing scout (non-.edu email already approved)
      await setDoc(doc(db, ...dataPath('recruiters', USERS.legacyScout.uid)), {
        name: 'Coach Legacy Smith',
        school: 'Legacy College',
        collegeId: 'college-legacy',
        email: USERS.legacyScout.email,
        role: 'recruiter',
        approved: true,
        board: { priority: [], interested: ['player-1'], pass: [] },
        notes: { 'player-1': 'Legacy private evaluation note.' },
        createdAt: 1690000000000,
      });

      // Seed colleges (one claimed by scoutEdu, one unclaimed for legacyScout)
      await setDoc(doc(db, ...dataPath('colleges', 'college-keiser')), {
        name: 'Keiser University',
        state: 'FL',
        division: 'NAIA',
        coach: 'Coach Alex Miller',
        email: USERS.scoutEdu.email,
        claimedBy: USERS.scoutEdu.uid,
        activelyRecruiting: true,
        recruitingNeeds: ['2027 QB'],
        recruitingNote: 'Looking for QB/WR.',
      });

      await setDoc(doc(db, ...dataPath('colleges', 'college-legacy')), {
        name: 'Legacy College',
        state: 'NJ',
        division: 'NCAA DIII',
        coach: 'Coach Legacy Smith',
        email: USERS.legacyScout.email,
        claimedBy: USERS.legacyScout.uid,
        activelyRecruiting: false,
        recruitingNeeds: [],
      });

      // Seed compliance inbox thread between scoutEdu and player-1
      await setDoc(doc(db, ...dataPath('threads', `${USERS.scoutEdu.uid}_player-1`)), {
        threadId: `${USERS.scoutEdu.uid}_player-1`,
        scoutId: USERS.scoutEdu.uid,
        athleteId: 'player-1',
        athleteUid: USERS.athlete.uid,
        athleteEmail: USERS.athlete.email,
        guardianUid: USERS.parent.uid,
        guardianEmail: USERS.parent.email,
        scoutName: 'Coach Alex Miller',
        scoutSchool: 'Keiser University',
        athleteName: 'Taylor Test',
        lastUpdate: 1700000005000,
        lastMessagePreview: 'Loved your clinic film!',
      });

      // Seed camp collections
      await setDoc(doc(db, ...dataPath('camps', 'camp-1')), {
        title: 'DNA Summer Verification Clinic',
        host: 'DNA Flag Football',
        date: '2027-06-15',
        city: 'Succasunna',
        state: 'NJ',
        division: 'DNA Clinic',
      });

      await setDoc(doc(db, ...dataPath('pendingCamps', 'pending-camp-1')), {
        title: 'Pending College Prospect Day',
        host: 'Keiser University',
        date: '2027-07-10',
        city: 'West Palm Beach',
        state: 'FL',
        division: 'NAIA',
        createdAt: 1700000010000,
      });

      // Seed sanitized public leaderboard preview doc
      await setDoc(doc(db, ...dataPath('public_leaderboard', 'preview')), {
        totalActive: 2,
        verifiedCount: 1,
        gradYears: [2027, 2028],
        updatedAt: '2026-12-13T12:00:00.000Z',
        topFive: [
          {
            rank: 1,
            playerId: 'player-2',
            displayName: 'Jordan Rival',
            gradYear: 2027,
            position: 'WR',
            state: 'FL',
            photoUrl: null,
            overallRating: 8.9,
            isVerified: false,
            verifiedEvent: null,
          },
          {
            rank: 2,
            playerId: 'player-1',
            displayName: 'Taylor Test',
            gradYear: 2028,
            position: 'QB',
            state: 'NJ',
            photoUrl: null,
            overallRating: 8.6,
            isVerified: true,
            verifiedEvent: 'Oct 2026 Combine',
          },
        ],
      });
    });
  });

  // =========================================================================
  // 1. ATHLETE ROLE
  // =========================================================================
  describe('Athlete Role', () => {
    it('can update own non-verified profile fields', async () => {
      const db = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email })
        .firestore();

      await assertSucceeds(
        updateDoc(doc(db, ...dataPath('players', 'player-1')), {
          gpa: '3.95',
          hudlLink: 'https://www.hudl.com/video/3/12345/abcdef',
          twitter: '@taylortest_qb',
          updatedAt: Date.now(),
        })
      );
    });

    it('can read own compliance inbox threads and is denied direct thread writes', async () => {
      const db = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email })
        .firestore();

      const threadRef = doc(db, ...dataPath('threads', `${USERS.scoutEdu.uid}_player-1`));
      await assertSucceeds(getDoc(threadRef));

      await assertSucceeds(
        getDocs(
          query(
            collection(db, ...dataPath('threads')),
            where('athleteUid', '==', USERS.athlete.uid)
          )
        )
      );

      // Direct client writes to threads are admin/Cloud Functions only
      await assertFails(
        updateDoc(threadRef, {
          lastMessagePreview: 'Thanks Coach, excited to connect!',
          lastUpdate: Date.now(),
        })
      );
    });

    it('FAILS when attempting to overwrite verified combine scores or metrics', async () => {
      const db = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email })
        .firestore();

      const playerRef = doc(db, ...dataPath('players', 'player-1'));

      await assertFails(updateDoc(playerRef, { dnaScore: 9.9 }));
      await assertFails(
        updateDoc(playerRef, {
          metrics: { sprint: '4.10s', shuttle: '3.90s' },
        })
      );
      await assertFails(
        updateDoc(playerRef, {
          speedVerifications: { sprint: 'laser' },
          combineHistory: [{ date: '2026-11-01', dnaScore: 9.9 }],
        })
      );
    });

    it('FAILS when attempting to read private recruiter notes', async () => {
      const db = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email })
        .firestore();

      await assertFails(getDoc(doc(db, ...dataPath('recruiters', USERS.scoutEdu.uid))));
      await assertFails(getDocs(collection(db, ...dataPath('recruiters'))));
    });
  });

  // =========================================================================
  // 2. SCOUT (RECRUITER) ROLE
  // =========================================================================
  describe('Scout (Recruiter) Role', () => {
    it('SUCCEEDS creating a new recruiter doc with a .edu email', async () => {
      const db = testEnv
        .authenticatedContext(USERS.scoutNewEdu.uid, { email: USERS.scoutNewEdu.email })
        .firestore();

      await assertSucceeds(
        setDoc(doc(db, ...dataPath('recruiters', USERS.scoutNewEdu.uid)), {
          name: 'Coach New Recruiter',
          school: 'State University',
          collegeId: 'college-state',
          email: USERS.scoutNewEdu.email,
          role: 'recruiter',
          approved: false,
          board: { priority: [], interested: [], pass: [] },
          createdAt: Date.now(),
        })
      );
    });

    it('FAILS creating a new recruiter doc with a non-.edu email (@gmail.com)', async () => {
      const db = testEnv
        .authenticatedContext(USERS.scoutGmail.uid, { email: USERS.scoutGmail.email })
        .firestore();

      await assertFails(
        setDoc(doc(db, ...dataPath('recruiters', USERS.scoutGmail.uid)), {
          name: 'Fake Coach',
          school: 'Keiser University',
          collegeId: 'college-keiser',
          email: USERS.scoutGmail.email,
          role: 'recruiter',
          approved: false,
          board: { priority: [], interested: [], pass: [] },
          createdAt: Date.now(),
        })
      );
    });

    it('FAILS if a new scout attempts to self-approve on signup', async () => {
      const db = testEnv
        .authenticatedContext(USERS.scoutNewEdu.uid, { email: USERS.scoutNewEdu.email })
        .firestore();

      await assertFails(
        setDoc(doc(db, ...dataPath('recruiters', USERS.scoutNewEdu.uid)), {
          name: 'Self Approver',
          school: 'State University',
          email: USERS.scoutNewEdu.email,
          role: 'recruiter',
          approved: true,
          createdAt: Date.now(),
        })
      );
    });

    it('preserves existing legacy non-.edu scout access to read/update own doc and claimed college', async () => {
      const db = testEnv
        .authenticatedContext(USERS.legacyScout.uid, { email: USERS.legacyScout.email })
        .firestore();

      const legacyRef = doc(db, ...dataPath('recruiters', USERS.legacyScout.uid));
      await assertSucceeds(getDoc(legacyRef));
      await assertSucceeds(
        updateDoc(legacyRef, {
          board: { priority: ['player-1'], interested: [], pass: [] },
          notes: { 'player-1': 'Updated legacy evaluation note.' },
          updatedAt: Date.now(),
        })
      );

      await assertSucceeds(
        updateDoc(doc(db, ...dataPath('colleges', 'college-legacy')), {
          activelyRecruiting: true,
          recruitingNeeds: ['2028 QB', '2028 DB'],
          updatedAt: Date.now(),
        })
      );
    });

    it('allows approved scout to write private notes/boards and update recruitingNeeds/activelyRecruiting on claimed college', async () => {
      const db = testEnv
        .authenticatedContext(USERS.scoutEdu.uid, { email: USERS.scoutEdu.email })
        .firestore();

      await assertSucceeds(
        updateDoc(doc(db, ...dataPath('recruiters', USERS.scoutEdu.uid)), {
          board: { priority: ['player-1', 'player-2'], interested: [], pass: [] },
          notes: {
            'player-1': 'Elite arm strength and 4.92 laser speed.',
          },
          updatedAt: Date.now(),
        })
      );

      await assertSucceeds(
        updateDoc(doc(db, ...dataPath('colleges', 'college-keiser')), {
          claimedBy: USERS.scoutEdu.uid,
          activelyRecruiting: true,
          recruitingNeeds: ['2027 QB', '2028 WR'],
          recruitingNote: 'Summer prospect day open for 2027-2029 classes.',
          updatedAt: Date.now(),
        })
      );

      // Rival scout cannot overwrite another scout's claimed college
      const rivalDb = testEnv
        .authenticatedContext(USERS.scoutOtherEdu.uid, { email: USERS.scoutOtherEdu.email })
        .firestore();
      await assertFails(
        updateDoc(doc(rivalDb, ...dataPath('colleges', 'college-keiser')), {
          activelyRecruiting: false,
          recruitingNeeds: [],
        })
      );
    });
  });

  // =========================================================================
  // 3. PARENT ROLE
  // =========================================================================
  describe('Parent Role', () => {
    it('can read linked family inbox threads, is denied direct thread writes, and can view the college directory', async () => {
      const db = testEnv
        .authenticatedContext(USERS.parent.uid, { email: USERS.parent.email })
        .firestore();

      const threadRef = doc(db, ...dataPath('threads', `${USERS.scoutEdu.uid}_player-1`));
      await assertSucceeds(getDoc(threadRef));
      await assertSucceeds(
        getDocs(
          query(
            collection(db, ...dataPath('threads')),
            where('guardianUid', '==', USERS.parent.uid)
          )
        )
      );
      await assertFails(
        updateDoc(threadRef, {
          lastMessagePreview: 'Parent reviewed & approved thread.',
          lastUpdate: Date.now(),
        })
      );

      await assertSucceeds(getDocs(collection(db, ...dataPath('colleges'))));
    });

    it('allows a second parent listed in guardianUids to edit allowed profile fields while blocking guardianUids self-tampering', async () => {
      const secondParentUid = 'uid-parent-2';

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await updateDoc(doc(ctx.firestore(), ...dataPath('players', 'player-1')), {
          guardianUids: [USERS.parent.uid, secondParentUid],
        });
      });

      const parent1Db = testEnv
        .authenticatedContext(USERS.parent.uid, { email: USERS.parent.email })
        .firestore();
      const parent2Db = testEnv
        .authenticatedContext(secondParentUid, { email: 'parent2@test.com' })
        .firestore();
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email })
        .firestore();
      const strangerDb = testEnv
        .authenticatedContext('uid-stranger', { email: 'stranger@test.com' })
        .firestore();

      const p1Ref = doc(parent1Db, ...dataPath('players', 'player-1'));
      const p2Ref = doc(parent2Db, ...dataPath('players', 'player-1'));
      const athRef = doc(athleteDb, ...dataPath('players', 'player-1'));
      const strangerRef = doc(strangerDb, ...dataPath('players', 'player-1'));

      // Both linked parents can update allowed non-verified profile fields (including avatar)
      await assertSucceeds(
        updateDoc(p2Ref, {
          avatar: 'https://cdn.example.com/parent2-photo.jpg',
          gpa: '3.92',
          updatedAt: Date.now(),
        })
      );
      await assertSucceeds(
        updateDoc(p1Ref, {
          gpa: '3.95',
          updatedAt: Date.now(),
        })
      );

      // Neither parent nor athlete may tamper with guardianUids, guardianUid, or dnaScore
      for (const ref of [p1Ref, p2Ref, athRef]) {
        await assertFails(updateDoc(ref, { guardianUids: ['uid-attacker'] }));
        await assertFails(updateDoc(ref, { guardianUid: 'uid-attacker' }));
        await assertFails(updateDoc(ref, { dnaScore: 9.9 }));
      }

      // Unrelated user NOT in guardianUid or guardianUids is still denied
      await assertFails(updateDoc(strangerRef, { gpa: '1.0' }));
    });

    it('FAILS when attempting to edit another athlete or write to admin-only collections', async () => {
      const db = testEnv
        .authenticatedContext(USERS.parent.uid, { email: USERS.parent.email })
        .firestore();

      // Cannot edit another athlete's profile
      await assertFails(
        updateDoc(doc(db, ...dataPath('players', 'player-2')), {
          gpa: '1.0',
        })
      );

      // Cannot write/delete admin-only collections (camps, news, admins, pendingCamps moderation, recruiters)
      await assertFails(
        setDoc(doc(db, ...dataPath('camps', 'camp-parent-hack')), {
          title: 'Unauthorized Camp',
          host: 'Parent',
          date: '2027-08-01',
        })
      );
      await assertFails(deleteDoc(doc(db, ...dataPath('camps', 'camp-1'))));
      await assertFails(
        setDoc(doc(db, ...dataPath('news', 'news-parent-hack')), {
          title: 'Unauthorized Headline',
          category: 'GLOBAL',
          timestamp: Date.now(),
        })
      );
      await assertFails(getDoc(doc(db, ...dataPath('pendingCamps', 'pending-camp-1'))));
      await assertFails(deleteDoc(doc(db, ...dataPath('pendingCamps', 'pending-camp-1'))));
      await assertFails(
        setDoc(doc(db, ...dataPath('admins', USERS.parent.uid)), {
          role: 'admin',
        })
      );
    });
  });

  // =========================================================================
  // 4. ADMIN ROLE
  // =========================================================================
  describe('Admin Role', () => {
    it('SUCCEEDS on full read/write/delete across players, recruiters, and camp collections', async () => {
      const db = testEnv
        .authenticatedContext(USERS.admin.uid, { email: USERS.admin.email })
        .firestore();

      // Players: create, read, update verified metrics, delete
      const newPlayerRef = doc(db, ...dataPath('players', 'player-admin-created'));
      await assertSucceeds(
        setDoc(newPlayerRef, {
          name: 'Admin Created Athlete',
          primaryPos: 'DB',
          gradYear: 2028,
          dnaScore: 9.1,
          metrics: { sprint: '4.75s' },
        })
      );
      await assertSucceeds(getDoc(newPlayerRef));
      await assertSucceeds(updateDoc(newPlayerRef, { dnaScore: 9.3, isHidden: true }));
      await assertSucceeds(deleteDoc(newPlayerRef));

      // Recruiters: read all, approve, delete
      const scoutRef = doc(db, ...dataPath('recruiters', USERS.scoutEdu.uid));
      await assertSucceeds(getDocs(collection(db, ...dataPath('recruiters'))));
      await assertSucceeds(updateDoc(scoutRef, { approved: false }));
      await assertSucceeds(deleteDoc(scoutRef));

      // Camps & pendingCamps: create, read, update, delete
      const campRef = doc(db, ...dataPath('camps', 'camp-admin-1'));
      await assertSucceeds(
        setDoc(campRef, {
          title: 'DNA Fall Showcase',
          host: 'DNA Flag Football',
          date: '2027-09-12',
          city: 'Succasunna',
          state: 'NJ',
        })
      );
      await assertSucceeds(getDoc(campRef));
      await assertSucceeds(updateDoc(campRef, { isDnaFeatured: true }));
      await assertSucceeds(deleteDoc(campRef));

      const pendingCampRef = doc(db, ...dataPath('pendingCamps', 'pending-camp-1'));
      await assertSucceeds(getDoc(pendingCampRef));
      await assertSucceeds(updateDoc(pendingCampRef, { status: 'reviewed' }));
      await assertSucceeds(deleteDoc(pendingCampRef));
    });
  });

  // =========================================================================
  // 5. AUTH BYPASS REGRESSION GUARDS
  // =========================================================================
  describe('Auth Bypass Regression Guards', () => {
    it('REJECTS unverified user signed up as fakeadmin@dnaflagfootball.com (not in admins/ and no admin claim)', async () => {
      const fakeAdminDb = testEnv
        .authenticatedContext(USERS.fakeAdmin.uid, {
          email: USERS.fakeAdmin.email,
          email_verified: false,
        })
        .firestore();

      await assertFails(
        setDoc(doc(fakeAdminDb, ...dataPath('players', 'player-fake-admin')), {
          name: 'Injected Athlete',
          primaryPos: 'QB',
          gradYear: 2028,
        })
      );
      await assertFails(
        updateDoc(doc(fakeAdminDb, ...dataPath('players', 'player-1')), {
          dnaScore: 9.9,
        })
      );
      await assertFails(deleteDoc(doc(fakeAdminDb, ...dataPath('players', 'player-1'))));

      await assertFails(
        setDoc(doc(fakeAdminDb, ...dataPath('news', 'news-fake-admin')), {
          title: 'Fake Admin News',
          category: 'GLOBAL',
          timestamp: Date.now(),
        })
      );

      await assertFails(
        setDoc(doc(fakeAdminDb, ...dataPath('camps', 'camp-fake-admin')), {
          title: 'Fake Admin Camp',
          host: 'Fake',
          date: '2027-08-01',
        })
      );
      await assertFails(deleteDoc(doc(fakeAdminDb, ...dataPath('camps', 'camp-1'))));
    });

    it('REJECTS unverified user matching a player athleteEmail with a different UID from updating or deleting that profile', async () => {
      const spoofDb = testEnv
        .authenticatedContext(USERS.unverifiedSpoof.uid, {
          email: USERS.unverifiedSpoof.email,
          email_verified: false,
        })
        .firestore();

      const targetPlayerRef = doc(spoofDb, ...dataPath('players', 'player-1'));
      await assertFails(
        updateDoc(targetPlayerRef, {
          gpa: '1.0',
          hudlLink: 'https://evil.example.com',
        })
      );
      await assertFails(deleteDoc(targetPlayerRef));

      // Also cannot read or write the victim's compliance inbox thread via unverified email fallback
      const threadRef = doc(spoofDb, ...dataPath('threads', `${USERS.scoutEdu.uid}_player-1`));
      await assertFails(getDoc(threadRef));
      await assertFails(
        updateDoc(threadRef, {
          lastMessagePreview: 'Spoofed message',
        })
      );
    });
  });

  // =========================================================================
  // 6. PASS 3: PRIVATE playerPii & PUBLIC players PII LOCKDOWN
  // =========================================================================
  describe('Pass 3 -- Private playerPii & Public players PII Split', () => {
    it('REJECTS unauthenticated visitor, approved Scout, unrelated Athlete/Parent, and unverified email impersonator on get and list of playerPii', async () => {
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const scoutDb = testEnv
        .authenticatedContext(USERS.scoutEdu.uid, { email: USERS.scoutEdu.email, email_verified: true })
        .firestore();
      const otherAthleteDb = testEnv
        .authenticatedContext(USERS.otherAthlete.uid, { email: USERS.otherAthlete.email, email_verified: true })
        .firestore();
      const unverifiedSpoofDb = testEnv
        .authenticatedContext(USERS.unverifiedSpoof.uid, { email: USERS.unverifiedSpoof.email, email_verified: false })
        .firestore();

      for (const db of [unauthDb, scoutDb, otherAthleteDb, unverifiedSpoofDb]) {
        await assertFails(getDoc(doc(db, ...piiPath('player-1'))));
        await assertFails(getDocs(collection(db, ...piiPath())));
      }

      // Unverified email impersonator cannot list even with a matching where() filter
      await assertFails(
        getDocs(
          query(
            collection(unverifiedSpoofDb, ...piiPath()),
            where('athleteEmail', '==', USERS.athlete.email)
          )
        )
      );
    });

    it('ALLOWS allowlisted Admin, linked athleteUid, linked guardianUid, and email_verified == true matching email to read playerPii', async () => {
      const adminDb = testEnv
        .authenticatedContext(USERS.admin.uid, { email: USERS.admin.email, email_verified: true })
        .firestore();
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: false })
        .firestore();
      const parentDb = testEnv
        .authenticatedContext(USERS.parent.uid, { email: USERS.parent.email, email_verified: false })
        .firestore();
      const verifiedEmailFallbackDb = testEnv
        .authenticatedContext('uid-verified-email-match', {
          email: USERS.parent.email,
          email_verified: true,
        })
        .firestore();

      // Admin: get & full list
      await assertSucceeds(getDoc(doc(adminDb, ...piiPath('player-1'))));
      await assertSucceeds(getDocs(collection(adminDb, ...piiPath())));

      // Linked athleteUid: get & scoped list
      await assertSucceeds(getDoc(doc(athleteDb, ...piiPath('player-1'))));
      await assertSucceeds(
        getDocs(
          query(collection(athleteDb, ...piiPath()), where('athleteUid', '==', USERS.athlete.uid))
        )
      );

      // Linked guardianUid: get & scoped list
      await assertSucceeds(getDoc(doc(parentDb, ...piiPath('player-1'))));
      await assertSucceeds(
        getDocs(
          query(collection(parentDb, ...piiPath()), where('guardianUid', '==', USERS.parent.uid))
        )
      );

      // Verified email match (even with different UID): get & scoped list
      await assertSucceeds(getDoc(doc(verifiedEmailFallbackDb, ...piiPath('player-1'))));
      await assertSucceeds(
        getDocs(
          query(
            collection(verifiedEmailFallbackDb, ...piiPath()),
            where('guardianEmail', '==', USERS.parent.email)
          )
        )
      );

      // Non-admins cannot mutate playerPii
      await assertFails(updateDoc(doc(athleteDb, ...piiPath('player-1')), { accessCode: 'HACKED' }));
      await assertFails(updateDoc(doc(parentDb, ...piiPath('player-1')), { accessCode: 'HACKED' }));
      await assertFails(deleteDoc(doc(parentDb, ...piiPath('player-1'))));
    });

    it('REJECTS writing accessCode, athleteEmail, guardianEmail, or contact PII onto public players docs EVEN for an allowlisted Admin', async () => {
      const adminDb = testEnv
        .authenticatedContext(USERS.admin.uid, { email: USERS.admin.email, email_verified: true })
        .firestore();

      // Create with PII keys rejected
      await assertFails(
        setDoc(doc(adminDb, ...dataPath('players', 'player-pii-leak-1')), {
          name: 'Leak Test',
          primaryPos: 'QB',
          gradYear: 2028,
          accessCode: 'BAD123',
        })
      );
      await assertFails(
        setDoc(doc(adminDb, ...dataPath('players', 'player-pii-leak-2')), {
          name: 'Leak Test',
          primaryPos: 'QB',
          gradYear: 2028,
          athleteEmail: 'minor@test.com',
        })
      );
      await assertFails(
        setDoc(doc(adminDb, ...dataPath('players', 'player-pii-leak-3')), {
          name: 'Leak Test',
          primaryPos: 'QB',
          gradYear: 2028,
          guardianEmail: 'parent@test.com',
        })
      );

      // Update with PII keys rejected
      await assertFails(
        updateDoc(doc(adminDb, ...dataPath('players', 'player-1')), {
          accessCode: 'LEAK99',
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, ...dataPath('players', 'player-1')), {
          athleteEmail: 'leak@test.com',
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, ...dataPath('players', 'player-1')), {
          guardianEmail: 'leak.parent@test.com',
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, ...dataPath('players', 'player-1')), {
          familyAddress: { address: '123 Main St', city: 'Dover', state: 'NJ', zip: '07801' },
        })
      );

      // Admin CAN write PII to private playerPii and non-PII to public players
      await assertSucceeds(
        setDoc(doc(adminDb, ...piiPath('player-1')), {
          accessCode: 'NEW789',
          athleteEmail: USERS.athlete.email,
          guardianEmail: USERS.parent.email,
          athleteUid: USERS.athlete.uid,
          guardianUid: USERS.parent.uid,
          updatedAt: Date.now(),
        })
      );
    });

    it('PRESERVES public players directory reads for unauthenticated visitors and scouts without PII fields', async () => {
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const scoutDb = testEnv
        .authenticatedContext(USERS.scoutEdu.uid, { email: USERS.scoutEdu.email, email_verified: true })
        .firestore();

      await assertSucceeds(getDoc(doc(unauthDb, ...dataPath('players', 'player-1'))));
      await assertSucceeds(getDocs(collection(unauthDb, ...dataPath('players'))));
      await assertSucceeds(getDoc(doc(scoutDb, ...dataPath('players', 'player-1'))));
      await assertSucceeds(getDocs(collection(scoutDb, ...dataPath('players'))));
    });
  });

  // =========================================================================
  // 7. PASS 4: FULL-SITE AUDIT REMEDIATION (BATCHES 4A–4D)
  // =========================================================================
  describe('Pass 4 -- Audit Remediation Security Gates', () => {
    it('C1: blocks fresh unrelated user from writing linkedAthleteId/uid/role to athletes/{uid} or parents/{uid} and reading another athlete threads/messages', async () => {
      const attackerUid = 'uid-fresh-attacker';
      const attackerDb = testEnv
        .authenticatedContext(attackerUid, { email: 'attacker@example.com', email_verified: true })
        .firestore();

      // Seed a private message for player-1
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), ...dataPath('messages', 'msg-secret-1')), {
          threadId: `${USERS.scoutEdu.uid}_player-1`,
          athleteId: 'player-1',
          scoutId: USERS.scoutEdu.uid,
          athleteUid: USERS.athlete.uid,
          athleteEmail: USERS.athlete.email,
          guardianUid: USERS.parent.uid,
          guardianEmail: USERS.parent.email,
          senderId: USERS.scoutEdu.uid,
          senderRole: 'scout',
          content: 'Confidential recruiting message',
          status: 'approved',
          timestamp: Date.now(),
        });
      });

      // Cannot create athletes/{uid} or parents/{uid} with linkedAthleteId / uid / role
      await assertFails(
        setDoc(doc(attackerDb, ...dataPath('athletes', attackerUid)), {
          uid: attackerUid,
          role: 'athlete',
          linkedAthleteId: 'player-1',
        })
      );
      await assertFails(
        setDoc(doc(attackerDb, ...dataPath('parents', attackerUid)), {
          uid: attackerUid,
          role: 'parent',
          linkedAthleteId: 'player-1',
        })
      );

      // Existing athlete cannot mutate linkedAthleteId, uid, or role on own athletes/{uid} doc
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();
      await assertFails(
        updateDoc(doc(athleteDb, ...dataPath('athletes', USERS.athlete.uid)), {
          linkedAthleteId: 'player-2',
        })
      );
      await assertFails(
        updateDoc(doc(athleteDb, ...dataPath('athletes', USERS.athlete.uid)), {
          uid: 'spoofed-uid',
        })
      );
      await assertFails(
        updateDoc(doc(athleteDb, ...dataPath('athletes', USERS.athlete.uid)), {
          role: 'parent',
        })
      );

      // Attacker cannot read player-1 threads or messages
      await assertFails(getDoc(doc(attackerDb, ...dataPath('threads', `${USERS.scoutEdu.uid}_player-1`))));
      await assertFails(
        getDocs(query(collection(attackerDb, ...dataPath('threads')), where('athleteId', '==', 'player-1')))
      );
      await assertFails(getDoc(doc(attackerDb, ...dataPath('messages', 'msg-secret-1'))));
      await assertFails(
        getDocs(query(collection(attackerDb, ...dataPath('messages')), where('athleteId', '==', 'player-1')))
      );

      // Even if a legacy/poisoned athletes/{attackerUid} or parents/{attackerUid} doc exists with linkedAthleteId: 'player-1',
      // attackerUid MUST STILL get permission-denied reading player-1 threads and messages
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), ...dataPath('athletes', attackerUid)), {
          uid: attackerUid,
          email: 'attacker@example.com',
          role: 'athlete',
          linkedAthleteId: 'player-1',
        });
        await setDoc(doc(ctx.firestore(), ...dataPath('parents', attackerUid)), {
          uid: attackerUid,
          email: 'attacker@example.com',
          role: 'parent',
          linkedAthleteId: 'player-1',
        });
      });

      await assertFails(getDoc(doc(attackerDb, ...dataPath('threads', `${USERS.scoutEdu.uid}_player-1`))));
      await assertFails(
        getDocs(query(collection(attackerDb, ...dataPath('threads')), where('athleteId', '==', 'player-1')))
      );
      await assertFails(getDoc(doc(attackerDb, ...dataPath('messages', 'msg-secret-1'))));
      await assertFails(
        getDocs(query(collection(attackerDb, ...dataPath('messages')), where('athleteId', '==', 'player-1')))
      );
    });

    it('C3: blocks unapproved scout and random user from creating threads or mutating guardianUid/athleteUid/guardianEmail on existing threads', async () => {
      // Seed an unapproved .edu scout
      const unapprovedScoutUid = 'uid-unapproved-scout';
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), ...dataPath('recruiters', unapprovedScoutUid)), {
          name: 'Coach Pending',
          school: 'Pending U',
          email: 'pending@college.edu',
          role: 'recruiter',
          approved: false,
          createdAt: Date.now(),
        });
      });

      const unapprovedDb = testEnv
        .authenticatedContext(unapprovedScoutUid, { email: 'pending@college.edu', email_verified: true })
        .firestore();
      const randomDb = testEnv
        .authenticatedContext('uid-random-user', { email: 'random@example.com', email_verified: true })
        .firestore();
      const approvedScoutDb = testEnv
        .authenticatedContext(USERS.scoutEdu.uid, { email: USERS.scoutEdu.email, email_verified: true })
        .firestore();

      // Neither unapproved scout nor random user nor even approved scout can create threads directly from client
      await assertFails(
        setDoc(doc(unapprovedDb, ...dataPath('threads', `${unapprovedScoutUid}_player-1`)), {
          threadId: `${unapprovedScoutUid}_player-1`,
          scoutId: unapprovedScoutUid,
          athleteId: 'player-1',
        })
      );
      await assertFails(
        setDoc(doc(randomDb, ...dataPath('threads', 'hijack_player-1')), {
          threadId: 'hijack_player-1',
          scoutId: 'uid-random-user',
          athleteId: 'player-1',
          guardianUid: 'uid-random-user',
        })
      );

      // Cannot mutate ANY field on an existing thread (even as an approved scout participant)
      const existingThreadRef = doc(approvedScoutDb, ...dataPath('threads', `${USERS.scoutEdu.uid}_player-1`));
      await assertFails(updateDoc(existingThreadRef, { guardianUid: 'uid-attacker' }));
      await assertFails(updateDoc(existingThreadRef, { athleteUid: 'uid-attacker' }));
      await assertFails(updateDoc(existingThreadRef, { guardianEmail: 'attacker@evil.com' }));
      await assertFails(updateDoc(existingThreadRef, { lastMessagePreview: 'Tampered scout preview' }));
      await assertFails(updateDoc(existingThreadRef, { lastUpdate: Date.now() }));
    });

    it('High #2: enforces parental moderation status on messages reads (scout blocked on draft, athlete blocked on pending/rejected, parent & admin read all)', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        const base = {
          threadId: `${USERS.scoutEdu.uid}_player-1`,
          athleteId: 'player-1',
          scoutId: USERS.scoutEdu.uid,
          athleteUid: USERS.athlete.uid,
          athleteEmail: USERS.athlete.email,
          guardianUid: USERS.parent.uid,
          guardianEmail: USERS.parent.email,
          timestamp: Date.now(),
        };

        await setDoc(doc(db, ...dataPath('messages', 'msg-athlete-draft')), {
          ...base,
          senderId: USERS.athlete.uid,
          senderRole: 'athlete',
          content: 'Unapproved minor draft reply',
          status: 'draft',
        });
        await setDoc(doc(db, ...dataPath('messages', 'msg-scout-pending')), {
          ...base,
          senderId: USERS.scoutEdu.uid,
          senderRole: 'scout',
          content: 'Unapproved inbound scout message',
          status: 'pending',
        });
        await setDoc(doc(db, ...dataPath('messages', 'msg-scout-rejected')), {
          ...base,
          senderId: USERS.scoutEdu.uid,
          senderRole: 'scout',
          content: 'Parent-blocked scout message',
          status: 'rejected',
        });
        await setDoc(doc(db, ...dataPath('messages', 'msg-approved')), {
          ...base,
          senderId: USERS.athlete.uid,
          senderRole: 'athlete',
          content: 'Parent-approved reply',
          status: 'approved',
        });
      });

      const scoutDb = testEnv
        .authenticatedContext(USERS.scoutEdu.uid, { email: USERS.scoutEdu.email, email_verified: true })
        .firestore();
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();
      const parentDb = testEnv
        .authenticatedContext(USERS.parent.uid, { email: USERS.parent.email, email_verified: true })
        .firestore();
      const adminDb = testEnv
        .authenticatedContext(USERS.admin.uid, { email: USERS.admin.email, email_verified: true })
        .firestore();

      // Approved scout DENIED on athlete draft, ALLOWED on approved & own sent
      await assertFails(getDoc(doc(scoutDb, ...dataPath('messages', 'msg-athlete-draft'))));
      await assertSucceeds(getDoc(doc(scoutDb, ...dataPath('messages', 'msg-approved'))));
      await assertSucceeds(getDoc(doc(scoutDb, ...dataPath('messages', 'msg-scout-pending'))));

      // Athlete DENIED on scout pending & rejected, ALLOWED on own draft & approved
      await assertFails(getDoc(doc(athleteDb, ...dataPath('messages', 'msg-scout-pending'))));
      await assertFails(getDoc(doc(athleteDb, ...dataPath('messages', 'msg-scout-rejected'))));
      await assertSucceeds(getDoc(doc(athleteDb, ...dataPath('messages', 'msg-athlete-draft'))));
      await assertSucceeds(getDoc(doc(athleteDb, ...dataPath('messages', 'msg-approved'))));

      // Parent & Admin ALLOWED on all statuses
      for (const db of [parentDb, adminDb]) {
        for (const msgId of ['msg-athlete-draft', 'msg-scout-pending', 'msg-scout-rejected', 'msg-approved']) {
          await assertSucceeds(getDoc(doc(db, ...dataPath('messages', msgId))));
        }
      }
    });

    it('High #3: locks players.views to +1 int and restricts recentViews to approved scouts <= 50 entries', async () => {
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const scoutDb = testEnv
        .authenticatedContext(USERS.scoutEdu.uid, { email: USERS.scoutEdu.email, email_verified: true })
        .firestore();

      const unauthPlayerRef = doc(unauthDb, ...dataPath('players', 'player-1'));
      // Current seeded views is 12 -> +1 (13) succeeds
      await assertSucceeds(updateDoc(unauthPlayerRef, { views: 13 }));

      // Invalid views mutations fail
      await assertFails(updateDoc(unauthPlayerRef, { views: -1 }));
      await assertFails(updateDoc(unauthPlayerRef, { views: '999' }));
      await assertFails(updateDoc(unauthPlayerRef, { views: 15 })); // +2 skipped

      // Unauthenticated recentViews write fails
      await assertFails(
        updateDoc(unauthPlayerRef, {
          views: 14,
          recentViews: [{ coach: 'Fake Coach', school: 'Fake U', time: Date.now() }],
        })
      );

      // Approved scout succeeds up to 50 entries, denied at 51
      const scoutPlayerRef = doc(scoutDb, ...dataPath('players', 'player-1'));
      const fiftyViews = Array.from({ length: 50 }, (_, i) => ({
        coach: `Coach ${i}`,
        school: 'Keiser University',
        time: 1700000000000 + i,
      }));
      await assertSucceeds(updateDoc(scoutPlayerRef, { views: 14, recentViews: fiftyViews }));

      const fiftyOneViews = [...fiftyViews, { coach: 'Coach 51', school: 'Keiser', time: Date.now() }];
      await assertFails(updateDoc(scoutPlayerRef, { views: 15, recentViews: fiftyOneViews }));
    });

    it('Med #2: blocks recruiter from changing email to a non-.edu address on self-update', async () => {
      const scoutDb = testEnv
        .authenticatedContext(USERS.scoutEdu.uid, { email: USERS.scoutEdu.email, email_verified: true })
        .firestore();
      const scoutRef = doc(scoutDb, ...dataPath('recruiters', USERS.scoutEdu.uid));

      await assertFails(updateDoc(scoutRef, { email: 'personal@gmail.com' }));
      await assertFails(updateDoc(scoutRef, { email: 'other@university.edu' }));
    });

    it('Med #6: enforces schema, size, URL scheme, and isDnaFeatured == false on pendingCamps create', async () => {
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();

      // Valid submission succeeds
      await assertSucceeds(
        setDoc(doc(athleteDb, ...dataPath('pendingCamps', 'camp-valid-1')), {
          title: 'Keiser Prospect Day',
          host: 'Keiser University',
          date: '2027-08-10',
          city: 'West Palm Beach',
          state: 'FL',
          registrationUrl: 'https://keiseruniversity.edu/flag-camp',
          isDnaFeatured: false,
          createdAt: Date.now(),
        })
      );

      // Extra unauthorized field denied
      await assertFails(
        setDoc(doc(athleteDb, ...dataPath('pendingCamps', 'camp-extra-field')), {
          title: 'Valid Camp',
          host: 'Host',
          date: '2027-08-10',
          injectedField: 'bad',
        })
      );

      // isDnaFeatured: true denied
      await assertFails(
        setDoc(doc(athleteDb, ...dataPath('pendingCamps', 'camp-featured-spoof')), {
          title: 'Spoofed Featured Camp',
          host: 'Host',
          date: '2027-08-10',
          isDnaFeatured: true,
        })
      );

      // javascript: URL denied
      await assertFails(
        setDoc(doc(athleteDb, ...dataPath('pendingCamps', 'camp-xss-url')), {
          title: 'XSS Camp',
          host: 'Host',
          date: '2027-08-10',
          registrationUrl: 'javascript:alert(1)',
        })
      );

      // Oversized >1000-char field denied
      await assertFails(
        setDoc(doc(athleteDb, ...dataPath('pendingCamps', 'camp-oversized')), {
          title: 'Big Camp',
          host: 'A'.repeat(1001),
          date: '2027-08-10',
        })
      );
    });

    it('Med #7: blocks athlete from modifying dnaTier/divisionScale or saving javascript: hudlLink, while allowing valid seasonStats', async () => {
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();
      const playerRef = doc(athleteDb, ...dataPath('players', 'player-1'));

      await assertFails(updateDoc(playerRef, { dnaTier: 'D1 ELITE' }));
      await assertFails(updateDoc(playerRef, { divisionScale: 'High School' }));
      await assertFails(updateDoc(playerRef, { hudlLink: 'javascript:alert(1)' }));

      await assertSucceeds(
        updateDoc(playerRef, {
          seasonStats: {
            2026: { team: 'Roxbury HS', gp: 12, passYds: 1850, passTd: 24 },
          },
        })
      );
    });

    it('Public Leaderboard Preview: allows unauthenticated read, denies all client writes, and keeps playerPii strictly denied to unauthenticated callers', async () => {
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();
      const scoutDb = testEnv
        .authenticatedContext(USERS.scoutEdu.uid, { email: USERS.scoutEdu.email, email_verified: true })
        .firestore();
      const adminDb = testEnv
        .authenticatedContext(USERS.admin.uid, { email: USERS.admin.email, email_verified: true })
        .firestore();

      // Unauthenticated get on public_leaderboard/preview succeeds
      await assertSucceeds(getDoc(doc(unauthDb, ...dataPath('public_leaderboard', 'preview'))));

      // All client writes to public_leaderboard/preview are strictly denied (Cloud Function Admin SDK only)
      for (const db of [unauthDb, athleteDb, scoutDb, adminDb]) {
        const previewRef = doc(db, ...dataPath('public_leaderboard', 'preview'));
        await assertFails(setDoc(previewRef, { totalActive: 999, topFive: [] }));
        await assertFails(updateDoc(previewRef, { totalActive: 999 }));
        await assertFails(deleteDoc(previewRef));
      }

      // Unauthenticated reads on private playerPii remain strictly denied
      await assertFails(getDoc(doc(unauthDb, ...piiPath('player-1'))));
      await assertFails(getDocs(collection(unauthDb, ...piiPath())));
    });

    it('Server-only _rateLimits collection: default-deny blocks all client reads and writes (including Admin)', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), '_rateLimits', 'subscribeBriefing_demoHash'), {
          timestamps: [Date.now()],
          updatedAt: Date.now(),
        });
      });

      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();
      const parentDb = testEnv
        .authenticatedContext(USERS.parent.uid, { email: USERS.parent.email, email_verified: true })
        .firestore();
      const scoutDb = testEnv
        .authenticatedContext(USERS.scoutEdu.uid, { email: USERS.scoutEdu.email, email_verified: true })
        .firestore();
      const adminDb = testEnv
        .authenticatedContext(USERS.admin.uid, { email: USERS.admin.email, email_verified: true })
        .firestore();

      for (const db of [unauthDb, athleteDb, parentDb, scoutDb, adminDb]) {
        const rateRef = doc(db, '_rateLimits', 'subscribeBriefing_demoHash');
        await assertFails(getDoc(rateRef));
        await assertFails(getDocs(collection(db, '_rateLimits')));
        await assertFails(setDoc(doc(db, '_rateLimits', 'sendContactEmail_spoof'), { timestamps: [] }));
        await assertFails(updateDoc(rateRef, { timestamps: [] }));
        await assertFails(deleteDoc(rateRef));
      }
    });
  });

  // =========================================================================
  // 8. CLINIC VERIFICATION & ADMIN MERGE SECURITY GATES
  // =========================================================================
  describe('Clinic Verification & Admin Merge Security Gates', () => {
    beforeEach(async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();

        // Seed server-only clinicCodes and app-scoped rateLimits docs
        await setDoc(doc(db, ...dataPath('clinicCodes', 'sha256-code-hash-1')), {
          status: 'unused',
          clinicCohortId: 'nj-fall-2026',
          expiresAt: Date.now() + 86400000,
          verifiedMetrics: { sprint: '5.10s', shuttle: '4.62s' },
        });
        await setDoc(doc(db, ...dataPath('rateLimits', 'clinic_link_uidHash1')), {
          uidHash: 'uidHash1',
          failedTimestamps: [Date.now()],
          attemptTimestamps: [Date.now()],
          updatedAt: Date.now(),
        });

        // Seed Admin-review auditLogs and mergeCandidates docs
        await setDoc(doc(db, ...dataPath('auditLogs', 'audit-1')), {
          action: 'linkClinicAccessCode',
          actorUid: USERS.athlete.uid,
          playerId: 'player-1',
          createdAt: Date.now(),
        });
        await setDoc(doc(db, ...dataPath('mergeCandidates', 'cand-1')), {
          type: 'verification_anomaly',
          status: 'pending_review',
          playerId: 'player-1',
          clinicCohortId: 'nj-fall-2026',
          createdAt: Date.now(),
        });

        // Seed nested minor PII subcollection docs under players/{playerId}/playerPii/{docId}
        await setDoc(doc(db, ...dataPath('players', 'player-1', 'playerPii', 'contact')), {
          athleteEmail: USERS.athlete.email,
          guardianEmail: USERS.parent.email,
          guardianPhone: '555-0101',
        });
        await setDoc(doc(db, ...dataPath('players', 'player-2', 'playerPii', 'contact')), {
          athleteEmail: USERS.otherAthlete.email,
          guardianEmail: 'other.parent@test.com',
          guardianPhone: '555-0202',
        });

        // Seed a free-signup player with explicit ownerUid
        await setDoc(doc(db, ...dataPath('players', 'player-owner-1')), {
          name: 'Casey Owner',
          primaryPos: 'WR',
          gradYear: 2028,
          ownerUid: USERS.athlete.uid,
          isVerified: false,
          isHidden: false,
          views: 0,
          createdAt: 1700000000000,
        });
        await setDoc(doc(db, ...dataPath('players', 'player-owner-1', 'playerPii', 'contact')), {
          guardianEmail: USERS.parent.email,
        });
      });
    });

    it('blocks ALL client reads and writes (including Admin) on clinicCodes and rateLimits to prevent code enumeration', async () => {
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();
      const parentDb = testEnv
        .authenticatedContext(USERS.parent.uid, { email: USERS.parent.email, email_verified: true })
        .firestore();
      const scoutDb = testEnv
        .authenticatedContext(USERS.scoutEdu.uid, { email: USERS.scoutEdu.email, email_verified: true })
        .firestore();
      const adminDb = testEnv
        .authenticatedContext(USERS.admin.uid, { email: USERS.admin.email, email_verified: true })
        .firestore();

      for (const db of [unauthDb, athleteDb, parentDb, scoutDb, adminDb]) {
        // clinicCodes enumeration & mutation blocked
        const codeRef = doc(db, ...dataPath('clinicCodes', 'sha256-code-hash-1'));
        await assertFails(getDoc(codeRef));
        await assertFails(getDocs(collection(db, ...dataPath('clinicCodes'))));
        await assertFails(setDoc(doc(db, ...dataPath('clinicCodes', 'forged-hash')), { status: 'unused' }));
        await assertFails(updateDoc(codeRef, { status: 'unused' }));
        await assertFails(deleteDoc(codeRef));

        // app-scoped rateLimits blocked
        const rateRef = doc(db, ...dataPath('rateLimits', 'clinic_link_uidHash1'));
        await assertFails(getDoc(rateRef));
        await assertFails(getDocs(collection(db, ...dataPath('rateLimits'))));
        await assertFails(setDoc(doc(db, ...dataPath('rateLimits', 'clinic_link_reset')), { failedTimestamps: [] }));
        await assertFails(updateDoc(rateRef, { failedTimestamps: [] }));
        await assertFails(deleteDoc(rateRef));
      }
    });

    it('blocks cross-family IDOR reads on nested players/{playerId}/playerPii and private playerPii while allowing owner and admin reads only', async () => {
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const otherAthleteDb = testEnv
        .authenticatedContext(USERS.otherAthlete.uid, { email: USERS.otherAthlete.email, email_verified: true })
        .firestore();
      const scoutDb = testEnv
        .authenticatedContext(USERS.scoutEdu.uid, { email: USERS.scoutEdu.email, email_verified: true })
        .firestore();
      const fakeAdminDb = testEnv
        .authenticatedContext(USERS.fakeAdmin.uid, { email: USERS.fakeAdmin.email, email_verified: true })
        .firestore();
      const unverifiedSpoofDb = testEnv
        .authenticatedContext(USERS.unverifiedSpoof.uid, { email: USERS.unverifiedSpoof.email, email_verified: false })
        .firestore();

      // Cross-family IDOR, unauthenticated, scout, fake admin, and unverified spoof all DENIED
      for (const db of [unauthDb, otherAthleteDb, scoutDb, fakeAdminDb, unverifiedSpoofDb]) {
        await assertFails(getDoc(doc(db, ...dataPath('players', 'player-1', 'playerPii', 'contact'))));
        await assertFails(getDocs(collection(db, ...dataPath('players', 'player-1', 'playerPii'))));
        await assertFails(getDoc(doc(db, ...dataPath('players', 'player-owner-1', 'playerPii', 'contact'))));
        await assertFails(getDoc(doc(db, ...piiPath('player-1'))));
      }

      // Owning athlete (athleteUid & ownerUid), owning parent (guardianUid), and Admin ALLOWED read-only
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();
      const parentDb = testEnv
        .authenticatedContext(USERS.parent.uid, { email: USERS.parent.email, email_verified: true })
        .firestore();
      const adminDb = testEnv
        .authenticatedContext(USERS.admin.uid, { email: USERS.admin.email, email_verified: true })
        .firestore();

      await assertSucceeds(getDoc(doc(athleteDb, ...dataPath('players', 'player-1', 'playerPii', 'contact'))));
      await assertSucceeds(getDoc(doc(athleteDb, ...dataPath('players', 'player-owner-1', 'playerPii', 'contact'))));
      await assertSucceeds(getDoc(doc(parentDb, ...dataPath('players', 'player-1', 'playerPii', 'contact'))));
      await assertSucceeds(getDoc(doc(adminDb, ...dataPath('players', 'player-1', 'playerPii', 'contact'))));

      // Cross-family check: player-1 owner CANNOT read player-2 nested playerPii
      await assertFails(getDoc(doc(athleteDb, ...dataPath('players', 'player-2', 'playerPii', 'contact'))));
      await assertFails(getDoc(doc(parentDb, ...dataPath('players', 'player-2', 'playerPii', 'contact'))));

      // Orphaned subcollection access (nonexistent parent player) DENIED to non-admin
      await assertFails(getDoc(doc(athleteDb, ...dataPath('players', 'nonexistent-player', 'playerPii', 'contact'))));

      // All client writes to nested players/{playerId}/playerPii are denied (even owner & admin)
      for (const db of [athleteDb, parentDb, adminDb]) {
        const nestedRef = doc(db, ...dataPath('players', 'player-1', 'playerPii', 'contact'));
        await assertFails(setDoc(doc(db, ...dataPath('players', 'player-1', 'playerPii', 'extra')), { note: 'x' }));
        await assertFails(updateDoc(nestedRef, { guardianPhone: '000-0000' }));
        await assertFails(deleteDoc(nestedRef));
      }
    });

    it('restricts auditLogs and mergeCandidates reads strictly to allowlisted/claim Admins and blocks all client writes', async () => {
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();
      const parentDb = testEnv
        .authenticatedContext(USERS.parent.uid, { email: USERS.parent.email, email_verified: true })
        .firestore();
      const scoutDb = testEnv
        .authenticatedContext(USERS.scoutEdu.uid, { email: USERS.scoutEdu.email, email_verified: true })
        .firestore();
      const fakeAdminDb = testEnv
        .authenticatedContext(USERS.fakeAdmin.uid, { email: USERS.fakeAdmin.email, email_verified: true })
        .firestore();
      const adminDb = testEnv
        .authenticatedContext(USERS.admin.uid, { email: USERS.admin.email, email_verified: true })
        .firestore();
      const claimAdminDb = testEnv
        .authenticatedContext('uid-claim-admin', {
          email: 'ops@example.com',
          email_verified: true,
          admin: true,
        })
        .firestore();

      // Non-admins & fake admin (email domain shortcut) DENIED on get, list, and all writes
      for (const db of [unauthDb, athleteDb, parentDb, scoutDb, fakeAdminDb]) {
        await assertFails(getDoc(doc(db, ...dataPath('auditLogs', 'audit-1'))));
        await assertFails(getDocs(collection(db, ...dataPath('auditLogs'))));
        await assertFails(getDoc(doc(db, ...dataPath('mergeCandidates', 'cand-1'))));
        await assertFails(getDocs(collection(db, ...dataPath('mergeCandidates'))));
        await assertFails(setDoc(doc(db, ...dataPath('auditLogs', 'forged')), { action: 'spoof' }));
        await assertFails(setDoc(doc(db, ...dataPath('mergeCandidates', 'forged')), { status: 'merged' }));
      }

      // Allowlisted Admin & custom-claim Admin SUCCEED on read, DENIED on direct client write
      for (const db of [adminDb, claimAdminDb]) {
        await assertSucceeds(getDoc(doc(db, ...dataPath('auditLogs', 'audit-1'))));
        await assertSucceeds(getDocs(collection(db, ...dataPath('auditLogs'))));
        await assertSucceeds(getDoc(doc(db, ...dataPath('mergeCandidates', 'cand-1'))));
        await assertSucceeds(getDocs(collection(db, ...dataPath('mergeCandidates'))));

        await assertFails(setDoc(doc(db, ...dataPath('auditLogs', 'admin-forge')), { action: 'manual' }));
        await assertFails(updateDoc(doc(db, ...dataPath('auditLogs', 'audit-1')), { action: 'tampered' }));
        await assertFails(deleteDoc(doc(db, ...dataPath('auditLogs', 'audit-1'))));

        await assertFails(setDoc(doc(db, ...dataPath('mergeCandidates', 'admin-forge')), { status: 'merged' }));
        await assertFails(updateDoc(doc(db, ...dataPath('mergeCandidates', 'cand-1')), { status: 'merged' }));
        await assertFails(deleteDoc(doc(db, ...dataPath('mergeCandidates', 'cand-1'))));
      }
    });

    it('locks server-owned verification, scoring, and merge fields on players/{playerId} against owner self-modification', async () => {
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();

      const ownerPlayerRef = doc(athleteDb, ...dataPath('players', 'player-owner-1'));

      // Owner can still update allowed non-verified profile fields
      await assertSucceeds(updateDoc(ownerPlayerRef, { gpa: '3.9', updatedAt: Date.now() }));

      // Owner CANNOT forge verification, score, cohort, ownership, or merge fields
      const forbiddenPatches = [
        { ownerUid: USERS.otherAthlete.uid },
        { isVerified: true },
        { dnaScore: 9.8 },
        { dnaScoreVersion: '9.9' },
        { verifiedMetrics: { sprint: '4.40s' } },
        { mergedIntoId: 'player-2' },
        { mergedAt: Date.now() },
        { verifiedAt: Date.now() },
        { clinicCohortId: 'nj-fall-2026' },
        { mergeAnomalyFlag: false },
      ];

      for (const patch of forbiddenPatches) {
        await assertFails(updateDoc(ownerPlayerRef, patch));
      }

      // Non-admin cannot directly create players documents (must use registerSelfSignupProfile)
      await assertFails(
        setDoc(doc(athleteDb, ...dataPath('players', 'player-client-forged')), {
          name: 'Forged Verified',
          ownerUid: USERS.athlete.uid,
          isVerified: true,
          dnaScore: 9.9,
        })
      );
    });

    it('restricts spotlightHonor writes, edits, and deletes strictly to Admins (blocks athletes, parents, scouts, unauth, and fake admins)', async () => {
      const honorPayload = {
        label: 'Weekly Spotlight',
        reason: 'Top verified shuttle time in New Jersey',
        awardedAt: '2026-12-19',
      };

      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();
      const parentDb = testEnv
        .authenticatedContext(USERS.parent.uid, { email: USERS.parent.email, email_verified: true })
        .firestore();
      const scoutDb = testEnv
        .authenticatedContext(USERS.scoutEdu.uid, { email: USERS.scoutEdu.email, email_verified: true })
        .firestore();
      const fakeAdminDb = testEnv
        .authenticatedContext(USERS.fakeAdmin.uid, { email: USERS.fakeAdmin.email, email_verified: true })
        .firestore();
      const adminDb = testEnv
        .authenticatedContext(USERS.admin.uid, { email: USERS.admin.email, email_verified: true })
        .firestore();
      const claimAdminDb = testEnv
        .authenticatedContext('uid-claim-admin', {
          email: 'ops@example.com',
          email_verified: true,
          admin: true,
        })
        .firestore();

      // Non-admins CANNOT self-award spotlightHonor
      for (const db of [unauthDb, athleteDb, parentDb, scoutDb, fakeAdminDb]) {
        await assertFails(
          updateDoc(doc(db, ...dataPath('players', 'player-1')), {
            spotlightHonor: honorPayload,
          })
        );
      }

      // Allowlisted Admin CAN award and edit spotlightHonor
      const adminPlayerRef = doc(adminDb, ...dataPath('players', 'player-1'));
      await assertSucceeds(updateDoc(adminPlayerRef, { spotlightHonor: honorPayload }));
      await assertSucceeds(
        updateDoc(adminPlayerRef, {
          spotlightHonor: {
            ...honorPayload,
            label: 'Athlete of the Month',
          },
        })
      );

      // Even after being awarded, athletes, parents, scouts, and unauth CANNOT edit or delete spotlightHonor
      for (const db of [unauthDb, athleteDb, parentDb, scoutDb, fakeAdminDb]) {
        const ref = doc(db, ...dataPath('players', 'player-1'));
        await assertFails(
          updateDoc(ref, {
            spotlightHonor: { label: 'Self-Edited Badge', reason: 'Spoofed', awardedAt: '2026-12-20' },
          })
        );
        await assertFails(updateDoc(ref, { spotlightHonor: deleteField() }));
        await assertFails(updateDoc(ref, { spotlightHonor: null }));
      }

      // Custom-claim Admin CAN delete spotlightHonor cleanly
      await assertSucceeds(
        updateDoc(doc(claimAdminDb, ...dataPath('players', 'player-1')), {
          spotlightHonor: deleteField(),
        })
      );
    });

    it('enforces schema/size-capped creates and admin-only read/update/delete on pendingEvents and eventLinkReports (unauth, athlete, admin boundaries)', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await setDoc(doc(db, ...dataPath('pendingEvents', 'seed-pending-1')), {
          title: 'Seed Pending Tournament',
          categorySlug: 'tournament',
          host: 'Tri-State Flag',
          date: '2027-07-01',
          city: 'Newark',
          state: 'NJ',
          format: '7v7',
          registrationUrl: 'https://example.com/register',
          status: 'pending',
          isDnaFeatured: false,
          isRushLineVerified: false,
          createdAt: Date.now(),
        });
        await setDoc(doc(db, ...dataPath('eventLinkReports', 'seed-report-1')), {
          eventId: 'camp-1',
          eventTitle: 'DNA Summer Verification Clinic',
          reportedUrl: 'https://example.com/broken',
          reason: 'broken_registration_link',
          status: 'open',
          createdAt: Date.now(),
        });
      });

      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();
      const adminDb = testEnv
        .authenticatedContext(USERS.admin.uid, { email: USERS.admin.email, email_verified: true })
        .firestore();

      const validPendingEvent = {
        title: 'East Coast 7v7 Flag Classic',
        categorySlug: 'tournament',
        host: 'Northeast Flag Athletics',
        date: '2027-08-12',
        city: 'Parsippany',
        state: 'NJ',
        format: '7v7',
        division: 'Open / Club',
        grades: 'Grades 9-12',
        cost: '$350 / team',
        registrationUrl: 'https://example.com/east-coast-classic',
        source: 'director_submission',
        status: 'pending',
        isDnaFeatured: false,
        isRushLineVerified: false,
        createdAt: Date.now(),
      };

      const validLinkReport = {
        eventId: 'camp-1',
        eventTitle: 'DNA Summer Verification Clinic',
        reportedUrl: 'https://example.com/dead-link',
        reason: 'broken_registration_link',
        status: 'open',
        createdAt: Date.now(),
      };

      // Unauth and Athlete CAN submit schema-valid, size-capped pendingEvents & eventLinkReports
      await assertSucceeds(
        setDoc(doc(unauthDb, ...dataPath('pendingEvents', 'unauth-valid-1')), validPendingEvent)
      );
      await assertSucceeds(
        setDoc(doc(athleteDb, ...dataPath('pendingEvents', 'athlete-valid-1')), validPendingEvent)
      );
      await assertSucceeds(
        setDoc(doc(unauthDb, ...dataPath('eventLinkReports', 'unauth-rep-1')), validLinkReport)
      );
      await assertSucceeds(
        setDoc(doc(athleteDb, ...dataPath('eventLinkReports', 'athlete-rep-1')), validLinkReport)
      );

      // Unauth and Athlete CANNOT forge featured/verified flags, invalid category, javascript: URL, extra keys, or oversized fields
      for (const db of [unauthDb, athleteDb]) {
        await assertFails(
          setDoc(doc(db, ...dataPath('pendingEvents', 'bad-verified')), {
            ...validPendingEvent,
            isRushLineVerified: true,
          })
        );
        await assertFails(
          setDoc(doc(db, ...dataPath('pendingEvents', 'bad-featured')), {
            ...validPendingEvent,
            isDnaFeatured: true,
          })
        );
        await assertFails(
          setDoc(doc(db, ...dataPath('pendingEvents', 'bad-category')), {
            ...validPendingEvent,
            categorySlug: 'invalid_category',
          })
        );
        await assertFails(
          setDoc(doc(db, ...dataPath('pendingEvents', 'bad-url')), {
            ...validPendingEvent,
            registrationUrl: 'javascript:alert(1)',
          })
        );
        await assertFails(
          setDoc(doc(db, ...dataPath('pendingEvents', 'bad-oversized')), {
            ...validPendingEvent,
            title: 'A'.repeat(201),
          })
        );
        await assertFails(
          setDoc(doc(db, ...dataPath('pendingEvents', 'bad-extra-key')), {
            ...validPendingEvent,
            injectedKey: 'nope',
          })
        );
        await assertFails(
          setDoc(doc(db, ...dataPath('eventLinkReports', 'bad-report-url')), {
            ...validLinkReport,
            reportedUrl: 'javascript:alert(1)',
          })
        );
        await assertFails(
          setDoc(doc(db, ...dataPath('eventLinkReports', 'bad-report-status')), {
            ...validLinkReport,
            status: 'resolved',
          })
        );
        await assertFails(
          setDoc(doc(db, ...dataPath('eventLinkReports', 'bad-report-extra')), {
            ...validLinkReport,
            extraField: true,
          })
        );

        // Unauth & Athlete CANNOT get, list, update, or delete either queue
        await assertFails(getDoc(doc(db, ...dataPath('pendingEvents', 'seed-pending-1'))));
        await assertFails(getDocs(collection(db, ...dataPath('pendingEvents'))));
        await assertFails(
          updateDoc(doc(db, ...dataPath('pendingEvents', 'seed-pending-1')), { status: 'approved' })
        );
        await assertFails(deleteDoc(doc(db, ...dataPath('pendingEvents', 'seed-pending-1'))));

        await assertFails(getDoc(doc(db, ...dataPath('eventLinkReports', 'seed-report-1'))));
        await assertFails(getDocs(collection(db, ...dataPath('eventLinkReports'))));
        await assertFails(
          updateDoc(doc(db, ...dataPath('eventLinkReports', 'seed-report-1')), { status: 'resolved' })
        );
        await assertFails(deleteDoc(doc(db, ...dataPath('eventLinkReports', 'seed-report-1'))));
      }

      // Admin CAN read, list, update, and delete on BOTH pendingEvents and eventLinkReports
      await assertSucceeds(getDoc(doc(adminDb, ...dataPath('pendingEvents', 'seed-pending-1'))));
      await assertSucceeds(getDocs(collection(adminDb, ...dataPath('pendingEvents'))));
      await assertSucceeds(
        updateDoc(doc(adminDb, ...dataPath('pendingEvents', 'seed-pending-1')), { status: 'reviewed' })
      );
      await assertSucceeds(deleteDoc(doc(adminDb, ...dataPath('pendingEvents', 'seed-pending-1'))));

      await assertSucceeds(getDoc(doc(adminDb, ...dataPath('eventLinkReports', 'seed-report-1'))));
      await assertSucceeds(getDocs(collection(adminDb, ...dataPath('eventLinkReports'))));
      await assertSucceeds(
        updateDoc(doc(adminDb, ...dataPath('eventLinkReports', 'seed-report-1')), {
          status: 'flagged_needs_review',
        })
      );
      await assertSucceeds(deleteDoc(doc(adminDb, ...dataPath('eventLinkReports', 'seed-report-1'))));
    });
  });

  // =========================================================================
  // 10. STEP 2.9: collegeScanQueue, scannerMeta & NEWS STATUS RULES
  // =========================================================================
  describe('Step 2.9 -- collegeScanQueue, scannerMeta & News Wire Rules', () => {
    it('DENIES unauthenticated and non-admin users read/write on collegeScanQueue and scannerMeta; ALLOWS allowlisted Admins', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await setDoc(doc(db, ...dataPath('collegeScanQueue', 'queue-1')), {
          collegeId: 'college-1',
          schoolName: 'Keiser University',
          currentValues: { headCoach: 'Coach A', email: 'a@keiser.edu', division: 'NAIA', status: 'Active' },
          proposedValues: { headCoach: 'Coach B', email: 'b@keiser.edu', division: 'NAIA', status: 'Active' },
          changedFields: ['headCoach', 'email'],
          sourceUrl: 'https://keiseruniversity.edu/athletics',
          validationStatus: 'passed',
          status: 'pending',
          createdAt: Date.now(),
        });
        await setDoc(doc(db, ...dataPath('scannerMeta', 'news')), {
          lastRunAt: Date.now(),
          lastRunStatus: 'success',
          newStagedCount: 2,
        });
        await setDoc(doc(db, ...dataPath('scannerMeta', 'colleges')), {
          lastRunAt: Date.now(),
          lastRunStatus: 'success',
          newStagedCount: 1,
        });
      });

      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();
      const parentDb = testEnv
        .authenticatedContext(USERS.parent.uid, { email: USERS.parent.email, email_verified: true })
        .firestore();
      const scoutDb = testEnv
        .authenticatedContext(USERS.scoutEdu.uid, { email: USERS.scoutEdu.email, email_verified: true })
        .firestore();
      const fakeAdminDb = testEnv
        .authenticatedContext(USERS.fakeAdmin.uid, { email: USERS.fakeAdmin.email, email_verified: true })
        .firestore();
      const adminDb = testEnv
        .authenticatedContext(USERS.admin.uid, { email: USERS.admin.email, email_verified: true })
        .firestore();
      const claimAdminDb = testEnv
        .authenticatedContext('uid-claim-admin', {
          email: 'ops@example.com',
          email_verified: true,
          admin: true,
        })
        .firestore();

      for (const db of [unauthDb, athleteDb, parentDb, scoutDb, fakeAdminDb]) {
        // collegeScanQueue: denied read (get + list) & write (create + update + delete)
        await assertFails(getDoc(doc(db, ...dataPath('collegeScanQueue', 'queue-1'))));
        await assertFails(getDocs(collection(db, ...dataPath('collegeScanQueue'))));
        await assertFails(
          setDoc(doc(db, ...dataPath('collegeScanQueue', 'injected-1')), {
            schoolName: 'Injected University',
            status: 'pending',
          })
        );
        await assertFails(
          updateDoc(doc(db, ...dataPath('collegeScanQueue', 'queue-1')), { status: 'merged' })
        );
        await assertFails(deleteDoc(doc(db, ...dataPath('collegeScanQueue', 'queue-1'))));

        // scannerMeta: denied read (get + list) & write (create + update + delete)
        await assertFails(getDoc(doc(db, ...dataPath('scannerMeta', 'news'))));
        await assertFails(getDoc(doc(db, ...dataPath('scannerMeta', 'colleges'))));
        await assertFails(getDocs(collection(db, ...dataPath('scannerMeta'))));
        await assertFails(
          setDoc(doc(db, ...dataPath('scannerMeta', 'news')), {
            lastRunAt: Date.now(),
            lastRunStatus: 'spoofed',
          })
        );
        await assertFails(
          updateDoc(doc(db, ...dataPath('scannerMeta', 'colleges')), { newStagedCount: 999 })
        );
        await assertFails(deleteDoc(doc(db, ...dataPath('scannerMeta', 'news'))));
      }

      // Allowlisted Admin & custom-claim Admin CAN read & write collegeScanQueue and scannerMeta (news + colleges)
      for (const db of [adminDb, claimAdminDb]) {
        await assertSucceeds(getDoc(doc(db, ...dataPath('collegeScanQueue', 'queue-1'))));
        await assertSucceeds(getDocs(collection(db, ...dataPath('collegeScanQueue'))));
        await assertSucceeds(
          updateDoc(doc(db, ...dataPath('collegeScanQueue', 'queue-1')), { status: 'merged' })
        );
        await assertSucceeds(getDoc(doc(db, ...dataPath('scannerMeta', 'news'))));
        await assertSucceeds(getDoc(doc(db, ...dataPath('scannerMeta', 'colleges'))));
        await assertSucceeds(getDocs(collection(db, ...dataPath('scannerMeta'))));
        await assertSucceeds(
          updateDoc(doc(db, ...dataPath('scannerMeta', 'news')), { lastRunStatus: 'success', lastRunBy: 'admin' })
        );
        await assertSucceeds(
          updateDoc(doc(db, ...dataPath('scannerMeta', 'colleges')), { lastRunStatus: 'success', lastRunBy: 'admin' })
        );
      }
      await assertSucceeds(deleteDoc(doc(adminDb, ...dataPath('collegeScanQueue', 'queue-1'))));
    });

    it('ALLOWS public read ONLY on news with status == approved and blocks public read of pending/rejected news', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await setDoc(doc(db, ...dataPath('news', 'news-approved-1')), {
          title: 'Approved Wire Story',
          category: 'COLLEGE',
          status: 'approved',
          publishedAt: Date.now() - 10000,
        });
        await setDoc(doc(db, ...dataPath('news', 'news-pending-1')), {
          title: 'Pending Queue Story',
          category: 'COLLEGE',
          status: 'pending',
          publishedAt: Date.now(),
        });
        await setDoc(doc(db, ...dataPath('news', 'news-rejected-1')), {
          title: 'Rejected Story',
          category: 'INDUSTRY',
          status: 'rejected',
          publishedAt: Date.now(),
        });
      });

      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const adminDb = testEnv
        .authenticatedContext(USERS.admin.uid, { email: USERS.admin.email, email_verified: true })
        .firestore();

      // Public can get approved doc and query strictly where status == 'approved'
      await assertSucceeds(getDoc(doc(unauthDb, ...dataPath('news', 'news-approved-1'))));
      await assertSucceeds(
        getDocs(query(collection(unauthDb, ...dataPath('news')), where('status', '==', 'approved')))
      );

      // Public CANNOT read pending/rejected docs or list unfiltered news collection
      await assertFails(getDoc(doc(unauthDb, ...dataPath('news', 'news-pending-1'))));
      await assertFails(getDoc(doc(unauthDb, ...dataPath('news', 'news-rejected-1'))));
      await assertFails(getDocs(collection(unauthDb, ...dataPath('news'))));

      // Admin CAN read all news docs across all statuses
      await assertSucceeds(getDoc(doc(adminDb, ...dataPath('news', 'news-pending-1'))));
      await assertSucceeds(getDoc(doc(adminDb, ...dataPath('news', 'news-rejected-1'))));
      await assertSucceeds(getDocs(collection(adminDb, ...dataPath('news'))));
    });

    it('ENFORCES public-read / admin-write-only on state_sanctioning and admin-only on sanctioningScanQueue', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await setDoc(doc(db, ...dataPath('state_sanctioning', 'new-jersey')), {
          stateSlug: 'new-jersey',
          stateCode: 'NJ',
          stateName: 'New Jersey',
          status: 'sanctioned',
          sanctionedYear: 2026,
          governingBody: 'NJSIAA',
          participatingSchools: 165,
          sourceUrl: 'https://www.njsiaa.org/',
          lastUpdated: '2026-12-21',
        });
        await setDoc(doc(db, ...dataPath('sanctioningScanQueue', 'sq-1')), {
          stateSlug: 'texas',
          stateName: 'Texas',
          proposedStatus: 'sanctioned',
          status: 'pending',
          createdAt: Date.now(),
        });
      });

      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();
      const parentDb = testEnv
        .authenticatedContext(USERS.parent.uid, { email: USERS.parent.email, email_verified: true })
        .firestore();
      const scoutDb = testEnv
        .authenticatedContext(USERS.scoutEdu.uid, { email: USERS.scoutEdu.email, email_verified: true })
        .firestore();
      const adminDb = testEnv
        .authenticatedContext(USERS.admin.uid, { email: USERS.admin.email, email_verified: true })
        .firestore();
      const claimAdminDb = testEnv
        .authenticatedContext('uid-claim-admin-sanction', {
          email: 'claimadmin@test.com',
          email_verified: true,
          admin: true,
        })
        .firestore();

      // state_sanctioning: public-read allowed, non-admin writes denied
      for (const db of [unauthDb, athleteDb, parentDb, scoutDb]) {
        await assertSucceeds(getDoc(doc(db, ...dataPath('state_sanctioning', 'new-jersey'))));
        await assertSucceeds(getDocs(collection(db, ...dataPath('state_sanctioning'))));
        await assertFails(
          setDoc(doc(db, ...dataPath('state_sanctioning', 'texas')), {
            stateSlug: 'texas',
            status: 'sanctioned',
          })
        );
        await assertFails(
          updateDoc(doc(db, ...dataPath('state_sanctioning', 'new-jersey')), { status: 'club' })
        );
        await assertFails(deleteDoc(doc(db, ...dataPath('state_sanctioning', 'new-jersey'))));

        // sanctioningScanQueue: non-admin reads and writes strictly denied
        await assertFails(getDoc(doc(db, ...dataPath('sanctioningScanQueue', 'sq-1'))));
        await assertFails(getDocs(collection(db, ...dataPath('sanctioningScanQueue'))));
        await assertFails(
          setDoc(doc(db, ...dataPath('sanctioningScanQueue', 'sq-hack')), { status: 'pending' })
        );
      }

      // Admin (allowlist + custom claim) can read & write both state_sanctioning and sanctioningScanQueue
      for (const db of [adminDb, claimAdminDb]) {
        await assertSucceeds(getDoc(doc(db, ...dataPath('state_sanctioning', 'new-jersey'))));
        await assertSucceeds(
          updateDoc(doc(db, ...dataPath('state_sanctioning', 'new-jersey')), {
            participatingSchools: 170,
          })
        );
        await assertSucceeds(getDoc(doc(db, ...dataPath('sanctioningScanQueue', 'sq-1'))));
        await assertSucceeds(
          updateDoc(doc(db, ...dataPath('sanctioningScanQueue', 'sq-1')), { status: 'merged' })
        );
      }
      await assertSucceeds(deleteDoc(doc(adminDb, ...dataPath('sanctioningScanQueue', 'sq-1'))));
    });
  });

  // =========================================================================
  // 11. ATHLETE SELF-REPORTED METRICS SUBMISSION RULES
  // =========================================================================
  describe('Athlete Self-Reported Metrics Submission Rules', () => {
    it('ALLOWS owning athlete and linked parent to submit valid bounded selfReportedMetrics with serverTimestamp updatedAt', async () => {
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();
      const parentDb = testEnv
        .authenticatedContext(USERS.parent.uid, { email: USERS.parent.email, email_verified: true })
        .firestore();

      const athletePlayerRef = doc(athleteDb, ...dataPath('players', 'player-1'));
      await assertSucceeds(
        updateDoc(athletePlayerRef, {
          selfReportedMetrics: {
            sprint: 5.18,
            shuttle: 4.68,
            lDrill: 7.55,
            mph: 17.6,
            tenYd: 1.72,
            twentyYd: 2.94,
            broad: 84,
            vertical: 22.5,
            catching: 90,
            throwing: null,
            flag: 84,
          },
          updatedAt: serverTimestamp(),
        })
      );

      // Owning athlete can clear fields back to null
      await assertSucceeds(
        updateDoc(athletePlayerRef, {
          selfReportedMetrics: {
            sprint: 5.15,
            shuttle: null,
            lDrill: null,
            mph: null,
            tenYd: null,
            twentyYd: null,
            broad: null,
            vertical: null,
            catching: null,
            throwing: null,
            flag: null,
          },
          updatedAt: serverTimestamp(),
        })
      );

      // Linked parent can also update the linked athlete's selfReportedMetrics
      const parentPlayerRef = doc(parentDb, ...dataPath('players', 'player-1'));
      await assertSucceeds(
        updateDoc(parentPlayerRef, {
          selfReportedMetrics: {
            sprint: 5.12,
            shuttle: 4.65,
            lDrill: null,
            mph: 18.0,
            tenYd: null,
            twentyYd: null,
            broad: 86,
            vertical: 23,
            catching: 92,
            throwing: 88,
            flag: 85,
          },
          updatedAt: serverTimestamp(),
        })
      );
    });

    it('DENIES another athlete, unauthenticated user, and scout from updating another athlete selfReportedMetrics (IDOR guard)', async () => {
      const otherAthleteDb = testEnv
        .authenticatedContext(USERS.otherAthlete.uid, { email: USERS.otherAthlete.email, email_verified: true })
        .firestore();
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const scoutDb = testEnv
        .authenticatedContext(USERS.scoutEdu.uid, { email: USERS.scoutEdu.email, email_verified: true })
        .firestore();

      const validPayload = {
        selfReportedMetrics: { sprint: 5.2, shuttle: 4.7 },
        updatedAt: serverTimestamp(),
      };

      // IDOR: otherAthlete -> player-1
      await assertFails(updateDoc(doc(otherAthleteDb, ...dataPath('players', 'player-1')), validPayload));
      // IDOR: athlete -> player-2
      await assertFails(updateDoc(doc(athleteDb, ...dataPath('players', 'player-2')), validPayload));
      // Unauthenticated visitor -> player-1
      await assertFails(updateDoc(doc(unauthDb, ...dataPath('players', 'player-1')), validPayload));
      // Approved scout -> player-1
      await assertFails(updateDoc(doc(scoutDb, ...dataPath('players', 'player-1')), validPayload));
    });

    it('DENIES athlete from modifying isVerified, dnaScore, isHidden, verified metrics, accessCode, or playerPii', async () => {
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();

      const playerRef = doc(athleteDb, ...dataPath('players', 'player-1'));
      const validMetrics = { sprint: 5.18, shuttle: 4.68 };

      // Piggybacking protected fields alongside valid selfReportedMetrics MUST fail
      await assertFails(
        updateDoc(playerRef, {
          selfReportedMetrics: validMetrics,
          isVerified: true,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(playerRef, {
          selfReportedMetrics: validMetrics,
          dnaScore: 9.8,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(playerRef, {
          selfReportedMetrics: validMetrics,
          isHidden: true,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(playerRef, {
          selfReportedMetrics: validMetrics,
          metrics: { sprint: '4.10s' },
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(playerRef, {
          selfReportedMetrics: validMetrics,
          verifiedMetrics: { sprint: '4.10s' },
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(playerRef, {
          selfReportedMetrics: validMetrics,
          accessCode: 'HACK99',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(playerRef, {
          selfReportedMetrics: validMetrics,
          athleteEmail: 'injected@test.com',
          updatedAt: serverTimestamp(),
        })
      );

      // Direct write to private playerPii and nested playerPii subcollection MUST fail
      await assertFails(
        updateDoc(doc(athleteDb, ...piiPath('player-1')), {
          accessCode: 'HACK99',
        })
      );
      await assertFails(
        setDoc(doc(athleteDb, ...dataPath('players', 'player-1', 'playerPii', 'private')), {
          accessCode: 'HACK99',
        })
      );
    });

    it('DENIES invalid types, out-of-range values, unallowlisted keys, or non-serverTimestamp updatedAt in selfReportedMetrics', async () => {
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();

      const playerRef = doc(athleteDb, ...dataPath('players', 'player-1'));

      // String value instead of number
      await assertFails(
        updateDoc(playerRef, {
          selfReportedMetrics: { sprint: '5.10s' },
          updatedAt: serverTimestamp(),
        })
      );

      // Out-of-bounds values (too fast / negative / > 100%)
      await assertFails(
        updateDoc(playerRef, {
          selfReportedMetrics: { sprint: 2.1 },
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(playerRef, {
          selfReportedMetrics: { sprint: 15.0 },
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(playerRef, {
          selfReportedMetrics: { catching: 105 },
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(playerRef, {
          selfReportedMetrics: { flag: -5 },
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(playerRef, {
          selfReportedMetrics: { mph: 35.0 },
          updatedAt: serverTimestamp(),
        })
      );

      // Unallowlisted key inside selfReportedMetrics map
      await assertFails(
        updateDoc(playerRef, {
          selfReportedMetrics: { sprint: 5.2, isVerified: true },
          updatedAt: serverTimestamp(),
        })
      );

      // Forged client timestamp instead of serverTimestamp()
      await assertFails(
        updateDoc(playerRef, {
          selfReportedMetrics: { sprint: 5.2 },
          updatedAt: 1700000000000,
        })
      );
    });
  });

  // =========================================================================
  // PASS 1: profileInvites SERVER-ONLY LOCKDOWN (DENY ALL CLIENT READ/WRITE)
  // =========================================================================
  describe('Pass 1 -- profileInvites Server-Only Lockdown', () => {
    it('DENIES all client reads and writes to profileInvites for unauthenticated, Athlete, Parent, Scout, fakeAdmin, and Admin clients', async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), ...dataPath('profileInvites', 'invite-hash-1')), {
          playerId: 'player-1',
          athleteUid: USERS.athlete.uid,
          targetParentEmail: USERS.parent.email,
          tokenHash: 'invite-hash-1',
          fallbackCodeHash: 'code-hash-1',
          status: 'pending',
          expiresAt: Date.now() + 72 * 60 * 60 * 1000,
          createdAt: Date.now(),
        });
      });

      const contexts = [
        ['unauthenticated', testEnv.unauthenticatedContext().firestore()],
        ['athlete', testEnv.authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true }).firestore()],
        ['parent', testEnv.authenticatedContext(USERS.parent.uid, { email: USERS.parent.email, email_verified: true }).firestore()],
        ['scout', testEnv.authenticatedContext(USERS.scoutEdu.uid, { email: USERS.scoutEdu.email, email_verified: true }).firestore()],
        ['fakeAdmin', testEnv.authenticatedContext(USERS.fakeAdmin.uid, { email: USERS.fakeAdmin.email, email_verified: false }).firestore()],
        ['admin', testEnv.authenticatedContext(USERS.admin.uid, { email: USERS.admin.email, email_verified: true }).firestore()],
      ];

      for (const [, db] of contexts) {
        const existingRef = doc(db, ...dataPath('profileInvites', 'invite-hash-1'));
        const newRef = doc(db, ...dataPath('profileInvites', 'invite-client-injected'));

        await assertFails(getDoc(existingRef));
        await assertFails(getDocs(collection(db, ...dataPath('profileInvites'))));
        await assertFails(
          setDoc(newRef, {
            playerId: 'player-1',
            status: 'pending',
            targetParentEmail: 'attacker@test.com',
          })
        );
        await assertFails(updateDoc(existingRef, { status: 'claimed' }));
        await assertFails(deleteDoc(existingRef));
      }
    });
  });

  // =========================================================================
  // PASS 2: pendingClaims SERVER-ONLY LOCKDOWN (DENY ALL CLIENT READ/WRITE)
  // =========================================================================
  describe('Pass 2 -- pendingClaims Server-Only Lockdown', () => {
    it('DENIES all client reads and writes to private/data/pendingClaims for unauthenticated, Athlete, Parent, Scout, fakeAdmin, and Admin clients', async () => {
      const claimPath = (...segs) => ['artifacts', APP_ID, 'private', 'data', 'pendingClaims', ...segs];

      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), ...claimPath('claim-1')), {
          playerId: 'player-1',
          athleteDisplayName: 'Taylor Athlete',
          requesterEmail: 'claimant@test.com',
          requesterName: 'Claimant User',
          requestedRole: 'athlete',
          note: 'Attended camp',
          status: 'pending',
          createdAt: Date.now(),
        });
      });

      const contexts = [
        ['unauthenticated', testEnv.unauthenticatedContext().firestore()],
        ['athlete', testEnv.authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true }).firestore()],
        ['parent', testEnv.authenticatedContext(USERS.parent.uid, { email: USERS.parent.email, email_verified: true }).firestore()],
        ['scout', testEnv.authenticatedContext(USERS.scoutEdu.uid, { email: USERS.scoutEdu.email, email_verified: true }).firestore()],
        ['fakeAdmin', testEnv.authenticatedContext(USERS.fakeAdmin.uid, { email: USERS.fakeAdmin.email, email_verified: false }).firestore()],
        ['admin', testEnv.authenticatedContext(USERS.admin.uid, { email: USERS.admin.email, email_verified: true }).firestore()],
      ];

      for (const [, db] of contexts) {
        const existingRef = doc(db, ...claimPath('claim-1'));
        const newRef = doc(db, ...claimPath('claim-client-injected'));

        await assertFails(getDoc(existingRef));
        await assertFails(getDocs(collection(db, ...claimPath())));
        await assertFails(
          setDoc(newRef, {
            playerId: 'player-1',
            requesterEmail: 'spam@test.com',
            status: 'pending',
          })
        );
        await assertFails(updateDoc(existingRef, { status: 'approved' }));
        await assertFails(deleteDoc(existingRef));
      }
    });
  });

  // =========================================================================
  // PASS 1: PUBLIC SCORE VISIBILITY TOGGLE (showPublicScore BOOLEAN ONLY)
  // =========================================================================
  describe('Pass 1 -- Athlete/Parent showPublicScore Visibility Toggle', () => {
    it('ALLOWS linked athlete and linked parent to toggle showPublicScore (boolean) on their own players doc', async () => {
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();
      const parentDb = testEnv
        .authenticatedContext(USERS.parent.uid, { email: USERS.parent.email, email_verified: true })
        .firestore();

      const athletePlayerRef = doc(athleteDb, ...dataPath('players', 'player-1'));
      const parentPlayerRef = doc(parentDb, ...dataPath('players', 'player-1'));

      await assertSucceeds(updateDoc(athletePlayerRef, { showPublicScore: false }));
      await assertSucceeds(updateDoc(athletePlayerRef, { showPublicScore: true }));
      await assertSucceeds(updateDoc(parentPlayerRef, { showPublicScore: false }));
      await assertSucceeds(updateDoc(parentPlayerRef, { showPublicScore: true }));
    });

    it('REJECTS non-boolean showPublicScore values and rejects bundling protected fields (dnaScore, isVerified, combineHistory)', async () => {
      const athleteDb = testEnv
        .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email, email_verified: true })
        .firestore();
      const parentDb = testEnv
        .authenticatedContext(USERS.parent.uid, { email: USERS.parent.email, email_verified: true })
        .firestore();

      const athletePlayerRef = doc(athleteDb, ...dataPath('players', 'player-1'));
      const parentPlayerRef = doc(parentDb, ...dataPath('players', 'player-1'));

      // Non-boolean values rejected
      for (const badVal of ['true', 'false', 1, 0, null, { visible: true }]) {
        await assertFails(updateDoc(athletePlayerRef, { showPublicScore: badVal }));
        await assertFails(updateDoc(parentPlayerRef, { showPublicScore: badVal }));
      }

      // Bundling protected fields rejected
      await assertFails(updateDoc(athletePlayerRef, { showPublicScore: true, dnaScore: 9.9 }));
      await assertFails(updateDoc(athletePlayerRef, { showPublicScore: true, isVerified: true }));
      await assertFails(updateDoc(parentPlayerRef, { showPublicScore: false, dnaScore: 9.8 }));
      await assertFails(
        updateDoc(parentPlayerRef, {
          showPublicScore: false,
          combineHistory: [{ date: '2026-12-01', dnaScore: 9.9 }],
        })
      );
    });

    it('REJECTS another athlete, unauthenticated visitor, or scout from toggling showPublicScore on another players doc', async () => {
      const otherAthleteDb = testEnv
        .authenticatedContext(USERS.otherAthlete.uid, {
          email: USERS.otherAthlete.email,
          email_verified: true,
        })
        .firestore();
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const scoutDb = testEnv
        .authenticatedContext(USERS.scoutEdu.uid, {
          email: USERS.scoutEdu.email,
          email_verified: true,
        })
        .firestore();

      for (const db of [otherAthleteDb, unauthDb, scoutDb]) {
        await assertFails(updateDoc(doc(db, ...dataPath('players', 'player-1')), { showPublicScore: false }));
        await assertFails(updateDoc(doc(db, ...dataPath('players', 'player-1')), { showPublicScore: true }));
      }
    });
  });
});
