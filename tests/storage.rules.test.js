import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import { doc, setDoc, setLogLevel } from 'firebase/firestore';
import {
  ref,
  uploadBytes,
  getBytes,
  listAll,
  deleteObject,
} from 'firebase/storage';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIRESTORE_RULES_PATH = path.resolve(__dirname, '../firestore.rules');
const STORAGE_RULES_PATH = path.resolve(__dirname, '../storage.rules');
const PROJECT_ID = 'demo-dna-test';
const APP_ID = 'demo-dna-app';
const PROD_APP_ID = '1:1017762631786:web:1663a6a926887b6173fa13';

const SMALL_JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const SMALL_PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SVG_BYTES = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const HTML_BYTES = new TextEncoder().encode('<html><body>not an image</body></html>');
const PDF_BYTES = new TextEncoder().encode('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n');
const OVERSIZED_BYTES = new Uint8Array(5 * 1024 * 1024 + 16);

const USERS = {
  adminDoc: { uid: 'uid-admin-doc', email: 'admin@dnaflagfootball.com' },
  demoOnlyAdmin: { uid: 'uid-demo-only-admin', email: 'demoadmin@dnaflagfootball.com' },
  adminClaim: { uid: 'uid-admin-claim', email: 'claimadmin@example.com' },
  fakeAdmin: { uid: 'uid-fake-admin', email: 'fakeadmin@dnaflagfootball.com' },
  athlete: { uid: 'uid-athlete-1', email: 'athlete@test.com' },
  scout: { uid: 'uid-scout-1', email: 'scout@college.edu' },
  parent: { uid: 'uid-parent-1', email: 'parent@test.com' },
};

let testEnv;

describe('DNA Flag Ratings - Cloud Storage Security Rules Gate', () => {
  beforeAll(async () => {
    setLogLevel('error');

    const [fsHost, fsPort] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
    const [stHost, stPort] = (process.env.FIREBASE_STORAGE_EMULATOR_HOST || '127.0.0.1:9199').split(':');

    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        host: fsHost,
        port: Number(fsPort) || 8080,
        rules: readFileSync(FIRESTORE_RULES_PATH, 'utf8'),
      },
      storage: {
        host: stHost,
        port: Number(stPort) || 9199,
        rules: readFileSync(STORAGE_RULES_PATH, 'utf8'),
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
    await testEnv.clearStorage();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const storage = ctx.storage();

      // Seed Firestore admin allowlist doc under both APP_ID (scoped path tests)
      // and PROD_APP_ID (legacy /avatars/ tests)
      await setDoc(doc(db, 'artifacts', APP_ID, 'public', 'data', 'admins', USERS.adminDoc.uid), {
        uid: USERS.adminDoc.uid,
        email: USERS.adminDoc.email,
        role: 'admin',
      });
      await setDoc(doc(db, 'artifacts', PROD_APP_ID, 'public', 'data', 'admins', USERS.adminDoc.uid), {
        uid: USERS.adminDoc.uid,
        email: USERS.adminDoc.email,
        role: 'admin',
      });

      // Seed demo-only admin ONLY under demo-dna-app (NOT under PROD_APP_ID)
      await setDoc(doc(db, 'artifacts', APP_ID, 'public', 'data', 'admins', USERS.demoOnlyAdmin.uid), {
        uid: USERS.demoOnlyAdmin.uid,
        email: USERS.demoOnlyAdmin.email,
        role: 'admin',
      });

      // Seed an existing athlete headshot in /avatars/
      await uploadBytes(ref(storage, 'avatars/existing_player.jpg'), SMALL_JPEG_BYTES, {
        contentType: 'image/jpeg',
      });
    });
  });

  it('allows public direct download (get) on /avatars/{imageId} but blocks public folder listing', async () => {
    const anonStorage = testEnv.unauthenticatedContext().storage();

    await assertSucceeds(getBytes(ref(anonStorage, 'avatars/existing_player.jpg')));
    await assertFails(listAll(ref(anonStorage, 'avatars')));
  });

  it('denies all reads and writes on unmatched paths even for admins (default deny)', async () => {
    const adminStorage = testEnv
      .authenticatedContext(USERS.adminClaim.uid, { email: USERS.adminClaim.email, admin: true })
      .storage();

    await assertFails(
      uploadBytes(ref(adminStorage, 'private/secret.jpg'), SMALL_JPEG_BYTES, {
        contentType: 'image/jpeg',
      })
    );
    await assertFails(
      uploadBytes(ref(adminStorage, 'uploads/random.png'), SMALL_PNG_BYTES, {
        contentType: 'image/png',
      })
    );
    await assertFails(getBytes(ref(adminStorage, 'private/secret.jpg')));
  });

  it('allows Admin with custom claim { admin: true } to upload, overwrite, list, and delete in /avatars/', async () => {
    const adminStorage = testEnv
      .authenticatedContext(USERS.adminClaim.uid, { email: USERS.adminClaim.email, admin: true })
      .storage();

    const fileRef = ref(adminStorage, 'avatars/1700000000_Taylor_Test.jpg');
    await assertSucceeds(uploadBytes(fileRef, SMALL_JPEG_BYTES, { contentType: 'image/jpeg' }));
    await assertSucceeds(uploadBytes(fileRef, SMALL_PNG_BYTES, { contentType: 'image/png' }));
    await assertSucceeds(listAll(ref(adminStorage, 'avatars')));
    await assertSucceeds(deleteObject(fileRef));
  });

  it('allows Admin listed in Firestore admins/{uid} to upload and delete in /avatars/ and /artifacts/{appId}/avatars/', async () => {
    const adminStorage = testEnv
      .authenticatedContext(USERS.adminDoc.uid, { email: USERS.adminDoc.email })
      .storage();

    const legacyRef = ref(adminStorage, 'avatars/1700000001_Coach_Upload.png');
    await assertSucceeds(uploadBytes(legacyRef, SMALL_PNG_BYTES, { contentType: 'image/png' }));
    await assertSucceeds(deleteObject(legacyRef));

    const scopedRef = ref(adminStorage, `artifacts/${APP_ID}/avatars/player_headshot.jpg`);
    await assertSucceeds(uploadBytes(scopedRef, SMALL_JPEG_BYTES, { contentType: 'image/jpeg' }));
    await assertSucceeds(deleteObject(scopedRef));
  });

  it('REJECTS admin doc seeded ONLY under demo-dna-app from uploading to or deleting from /avatars/{imageId}', async () => {
    const demoOnlyStorage = testEnv
      .authenticatedContext(USERS.demoOnlyAdmin.uid, { email: USERS.demoOnlyAdmin.email })
      .storage();

    // Must fail on production /avatars/ path (demo-dna-app is no longer trusted by isAvatarAdmin)
    await assertFails(
      uploadBytes(ref(demoOnlyStorage, 'avatars/demo_blocked.jpg'), SMALL_JPEG_BYTES, {
        contentType: 'image/jpeg',
      })
    );
    await assertFails(
      uploadBytes(ref(demoOnlyStorage, 'avatars/existing_player.jpg'), SMALL_JPEG_BYTES, {
        contentType: 'image/jpeg',
      })
    );
    await assertFails(deleteObject(ref(demoOnlyStorage, 'avatars/existing_player.jpg')));

    // Still allowed on its own appId-scoped path /artifacts/demo-dna-app/avatars/
    const scopedRef = ref(demoOnlyStorage, `artifacts/${APP_ID}/avatars/demo_scoped.jpg`);
    await assertSucceeds(uploadBytes(scopedRef, SMALL_JPEG_BYTES, { contentType: 'image/jpeg' }));
    await assertSucceeds(deleteObject(scopedRef));
  });

  it('REJECTS unauthenticated users, Athlete, Scout, Parent, and unverified fakeadmin@dnaflagfootball.com from uploading or deleting avatars', async () => {
    const anonStorage = testEnv.unauthenticatedContext().storage();
    await assertFails(
      uploadBytes(ref(anonStorage, 'avatars/anon.jpg'), SMALL_JPEG_BYTES, { contentType: 'image/jpeg' })
    );
    await assertFails(deleteObject(ref(anonStorage, 'avatars/existing_player.jpg')));

    for (const user of [USERS.athlete, USERS.scout, USERS.parent, USERS.fakeAdmin]) {
      const storage = testEnv
        .authenticatedContext(user.uid, { email: user.email, email_verified: false })
        .storage();

      await assertFails(
        uploadBytes(ref(storage, `avatars/${user.uid}.jpg`), SMALL_JPEG_BYTES, {
          contentType: 'image/jpeg',
        })
      );
      await assertFails(
        uploadBytes(ref(storage, 'avatars/existing_player.jpg'), SMALL_JPEG_BYTES, {
          contentType: 'image/jpeg',
        })
      );
      await assertFails(deleteObject(ref(storage, 'avatars/existing_player.jpg')));
      await assertFails(
        uploadBytes(ref(storage, `artifacts/${APP_ID}/avatars/${user.uid}.jpg`), SMALL_JPEG_BYTES, {
          contentType: 'image/jpeg',
        })
      );
    }
  });

  it('REJECTS oversized (>= 5 MB), non-image, and SVG (image/svg+xml) uploads even from Admins', async () => {
    const adminStorage = testEnv
      .authenticatedContext(USERS.adminClaim.uid, { email: USERS.adminClaim.email, admin: true })
      .storage();

    // Oversized image (>= 5 MB)
    await assertFails(
      uploadBytes(ref(adminStorage, 'avatars/too_big.jpg'), OVERSIZED_BYTES, {
        contentType: 'image/jpeg',
      })
    );

    // Non-image HTML payload
    await assertFails(
      uploadBytes(ref(adminStorage, 'avatars/evil.html'), HTML_BYTES, {
        contentType: 'text/html',
      })
    );

    // Non-image PDF payload
    await assertFails(
      uploadBytes(ref(adminStorage, 'avatars/doc.pdf'), PDF_BYTES, {
        contentType: 'application/pdf',
      })
    );

    // SVG script injection payload
    await assertFails(
      uploadBytes(ref(adminStorage, 'avatars/xss.svg'), SVG_BYTES, {
        contentType: 'image/svg+xml',
      })
    );
  });

  it('allows valid <= 2MB PNG/JPEG/WebP uploads to event-media/ and blocks oversized, SVG/PDF/GIF, non-admin overwrites, list, and delete', async () => {
    const anonStorage = testEnv.unauthenticatedContext().storage();
    const athleteStorage = testEnv
      .authenticatedContext(USERS.athlete.uid, { email: USERS.athlete.email })
      .storage();
    const adminStorage = testEnv
      .authenticatedContext(USERS.adminClaim.uid, { email: USERS.adminClaim.email, admin: true })
      .storage();

    const oversizedEventBytes = new Uint8Array(2 * 1024 * 1024 + 16);

    // Valid PNG, JPEG, and WebP <= 2MB succeed on create
    await assertSucceeds(
      uploadBytes(ref(anonStorage, 'event-media/camp_banner_1.png'), SMALL_PNG_BYTES, {
        contentType: 'image/png',
      })
    );
    await assertSucceeds(
      uploadBytes(ref(athleteStorage, 'event-media/camp_logo_2.jpg'), SMALL_JPEG_BYTES, {
        contentType: 'image/jpeg',
      })
    );
    await assertSucceeds(
      uploadBytes(ref(anonStorage, 'event-media/tournament_3.webp'), SMALL_PNG_BYTES, {
        contentType: 'image/webp',
      })
    );

    // Public direct get succeeds; non-admin list, overwrite (update), and delete are DENIED
    await assertSucceeds(getBytes(ref(anonStorage, 'event-media/camp_banner_1.png')));
    await assertFails(listAll(ref(anonStorage, 'event-media')));
    await assertFails(listAll(ref(athleteStorage, 'event-media')));
    await assertFails(
      uploadBytes(ref(anonStorage, 'event-media/camp_banner_1.png'), SMALL_JPEG_BYTES, {
        contentType: 'image/jpeg',
      })
    );
    await assertFails(deleteObject(ref(anonStorage, 'event-media/camp_banner_1.png')));
    await assertFails(deleteObject(ref(athleteStorage, 'event-media/camp_logo_2.jpg')));

    // Oversized (> 2MB), GIF, SVG, HTML, and PDF rejected
    await assertFails(
      uploadBytes(ref(anonStorage, 'event-media/too_big.png'), oversizedEventBytes, {
        contentType: 'image/png',
      })
    );
    await assertFails(
      uploadBytes(ref(anonStorage, 'event-media/bad.gif'), SMALL_PNG_BYTES, {
        contentType: 'image/gif',
      })
    );
    await assertFails(
      uploadBytes(ref(anonStorage, 'event-media/xss.svg'), SVG_BYTES, {
        contentType: 'image/svg+xml',
      })
    );
    await assertFails(
      uploadBytes(ref(anonStorage, 'event-media/bad.pdf'), PDF_BYTES, {
        contentType: 'application/pdf',
      })
    );

    // Admin can list and delete event-media/
    await assertSucceeds(listAll(ref(adminStorage, 'event-media')));
    await assertSucceeds(deleteObject(ref(adminStorage, 'event-media/camp_banner_1.png')));
  });
});
