import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';

const PROJECT_ID = 'demo-dna-test';
const APP_ID = 'demo-dna-app';
const API_KEY = 'demo-api-key';
const AUTH_EMULATOR_URL = 'http://127.0.0.1:9099';
const FIRESTORE_EMULATOR_URL = 'http://127.0.0.1:8080';
const FUNCTIONS_EMULATOR_URL = 'http://127.0.0.1:5001';

const CREDENTIALS = {
  athlete: { email: 'athlete@test.com', password: 'AthletePass123!', name: 'Taylor Athlete' },
  scout: { email: 'scout@college.edu', password: 'ScoutPass123!', name: 'Coach Alex Miller' },
  parent: { email: 'parent@test.com', password: 'ParentPass123!', name: 'Pat Parent' },
  admin: { email: 'admin@dnaflagfootball.com', password: 'AdminPass123!', name: 'DNA Admin' },
  disposable: { email: 'disposable@test.com', password: 'DisposePass123!', name: 'Casey Disposable' },
};

// Convert plain JS values into Firestore REST API Value objects
function toFirestoreValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (typeof value === 'string') return { stringValue: value };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(toFirestoreValue) } };
  }
  if (typeof value === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

function toFirestoreFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) fields[k] = toFirestoreValue(v);
  }
  return { fields };
}

function fromFirestoreValue(val) {
  if (!val || typeof val !== 'object') return null;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('stringValue' in val) return val.stringValue;
  if ('arrayValue' in val) return (val.arrayValue.values || []).map(fromFirestoreValue);
  if ('mapValue' in val) {
    const out = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

async function clearEmulators() {
  const authRes = await fetch(
    `${AUTH_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/accounts`,
    { method: 'DELETE' }
  );
  if (!authRes.ok) {
    throw new Error(`Failed to clear Auth Emulator: ${authRes.status} ${await authRes.text()}`);
  }

  const fsRes = await fetch(
    `${FIRESTORE_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
    { method: 'DELETE' }
  );
  if (!fsRes.ok) {
    throw new Error(`Failed to clear Firestore Emulator: ${fsRes.status} ${await fsRes.text()}`);
  }
}

async function createAuthUser({ email, password, name, emailVerified = false }) {
  const res = await fetch(
    `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password,
        displayName: name,
        returnSecureToken: true,
      }),
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(`Failed to seed Auth user ${email}: ${JSON.stringify(data)}`);
  }

  if (emailVerified) {
    const verifyRes = await fetch(
      `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts:update`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer owner',
        },
        body: JSON.stringify({
          localId: data.localId,
          emailVerified: true,
        }),
      }
    );
    if (!verifyRes.ok) {
      throw new Error(`Failed to mark ${email} verified: ${verifyRes.status} ${await verifyRes.text()}`);
    }
  }

  return { uid: data.localId, email: data.email };
}

async function setRootFirestoreDoc(docPath, data) {
  const url = `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/${docPath}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer owner',
    },
    body: JSON.stringify(toFirestoreFields(data)),
  });
  if (!res.ok) {
    throw new Error(`Failed to seed ${docPath}: ${res.status} ${await res.text()}`);
  }
}

async function setFirestoreDoc(collectionName, docId, data) {
  const url = `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/artifacts/${APP_ID}/public/data/${collectionName}/${docId}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer owner',
    },
    body: JSON.stringify(toFirestoreFields(data)),
  });
  if (!res.ok) {
    throw new Error(`Failed to seed ${collectionName}/${docId}: ${res.status} ${await res.text()}`);
  }
}

async function setPlayerPiiDoc(docId, data) {
  const url = `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/artifacts/${APP_ID}/private/data/playerPii/${docId}`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer owner',
    },
    body: JSON.stringify(toFirestoreFields(data)),
  });
  if (!res.ok) {
    throw new Error(`Failed to seed playerPii/${docId}: ${res.status} ${await res.text()}`);
  }
}

async function getPlayerPiiDoc(docId) {
  const url = `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/artifacts/${APP_ID}/private/data/playerPii/${docId}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: 'Bearer owner' },
  });
  if (res.status === 404) return { exists: false, data: null };
  if (!res.ok) {
    throw new Error(`Failed to read playerPii/${docId}: ${res.status} ${await res.text()}`);
  }
  const raw = await res.json();
  const data = {};
  for (const [k, v] of Object.entries(raw.fields || {})) {
    data[k] = fromFirestoreValue(v);
  }
  return { exists: true, data };
}

async function getFirestoreDoc(collectionName, docId) {
  const url = `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/artifacts/${APP_ID}/public/data/${collectionName}/${docId}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: 'Bearer owner' },
  });
  if (res.status === 404) return { exists: false, data: null };
  if (!res.ok) {
    throw new Error(`Failed to read ${collectionName}/${docId}: ${res.status} ${await res.text()}`);
  }
  const raw = await res.json();
  const data = {};
  for (const [k, v] of Object.entries(raw.fields || {})) {
    data[k] = fromFirestoreValue(v);
  }
  return { exists: true, data };
}

async function listPublicFirestoreDocs(collectionName) {
  const url = `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/artifacts/${APP_ID}/public/data/${collectionName}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: 'Bearer owner' },
  });
  if (res.status === 404) return [];
  if (!res.ok) {
    throw new Error(`Failed to list ${collectionName}: ${res.status} ${await res.text()}`);
  }
  const body = await res.json();
  return (body.documents || []).map((docObj) => {
    const data = {};
    for (const [k, v] of Object.entries(docObj.fields || {})) {
      data[k] = fromFirestoreValue(v);
    }
    const id = docObj.name.split('/').pop();
    return { id, name: docObj.name, data };
  });
}

async function listRootFirestoreDocs(collectionName) {
  const url = `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/${collectionName}`;
  const res = await fetch(url, {
    method: 'GET',
    headers: { Authorization: 'Bearer owner' },
  });
  if (res.status === 404) return [];
  if (!res.ok) {
    throw new Error(`Failed to list ${collectionName}: ${res.status} ${await res.text()}`);
  }
  const body = await res.json();
  return (body.documents || []).map((docObj) => {
    const data = {};
    for (const [k, v] of Object.entries(docObj.fields || {})) {
      data[k] = fromFirestoreValue(v);
    }
    return { name: docObj.name, data };
  });
}

async function getOobCodes() {
  const res = await fetch(`${AUTH_EMULATOR_URL}/emulator/v1/projects/${PROJECT_ID}/oobCodes`);
  if (!res.ok) {
    throw new Error(`Failed to fetch OOB codes: ${res.status} ${await res.text()}`);
  }
  const body = await res.json();
  return body.oobCodes || [];
}

async function confirmPasswordReset(oobCode, newPassword) {
  const res = await fetch(
    `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:resetPassword?key=${API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ oobCode, newPassword }),
    }
  );
  const body = await res.json();
  if (!res.ok) {
    throw new Error(`Failed to confirm password reset: ${res.status} ${JSON.stringify(body)}`);
  }
  return body;
}

async function signInWithPasswordEmulator({ email, password }) {
  const res = await fetch(
    `${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    }
  );
  const body = await res.json();
  return { ok: res.ok, status: res.status, idToken: body.idToken || null, body };
}

async function invokeCallable(functionName, payload = {}, idToken = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }
  const res = await fetch(
    `${FUNCTIONS_EMULATOR_URL}/${PROJECT_ID}/us-central1/${functionName}`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ data: payload }),
    }
  );
  const body = await res.json();
  return { ok: res.ok, status: res.status, body };
}

async function invokeAdminDeleteUser(payload, idToken = null) {
  return invokeCallable('adminDeleteUser', payload, idToken);
}

async function seedEmulatorState() {
  await clearEmulators();

  const athleteUser = await createAuthUser({ ...CREDENTIALS.athlete, emailVerified: true });
  const scoutUser = await createAuthUser({ ...CREDENTIALS.scout, emailVerified: true });
  const parentUser = await createAuthUser({ ...CREDENTIALS.parent, emailVerified: true });
  const adminUser = await createAuthUser({ ...CREDENTIALS.admin, emailVerified: true });
  const disposableUser = await createAuthUser({ ...CREDENTIALS.disposable, emailVerified: true });

  // Seed admin allowlist doc
  await setFirestoreDoc('admins', adminUser.uid, {
    uid: adminUser.uid,
    email: CREDENTIALS.admin.email,
    role: 'admin',
  });

  // Seed primary athlete linked to athlete@test.com + parent@test.com
  await setFirestoreDoc('players', 'player-athlete-1', {
    name: CREDENTIALS.athlete.name,
    primaryPos: 'QB',
    secondaryPos: 'WR',
    gradYear: 2028,
    city: 'Succasunna',
    state: 'NJ',
    gpa: '3.90',
    dnaScore: 8.6,
    isVerified: true,
    verifiedEvent: 'Oct 2026 Combine',
    height: `5'6"`,
    weight: 128,
    hudlLink: 'https://www.hudl.com/video/3/99999/testclip',
    metrics: {
      sprint: '4.92s',
      shuttle: '4.35s',
      lDrill: '7.10s',
      mph: '18.2 mph',
      broad: `8'2"`,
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
        location: 'Horseshoe Lake Turf, NJ',
        date: '2026-10-01',
        dnaScore: 8.6,
        metrics: {
          sprint: '4.92s',
          shuttle: '4.35s',
          lDrill: '7.10s',
          mph: '18.2 mph',
          broad: `8'2"`,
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
      },
    ],
    athleteUid: athleteUser.uid,
    guardianUid: parentUser.uid,
    hasGuardianEmail: true,
    isHidden: false,
    views: 15,
    recentViews: [
      {
        coach: CREDENTIALS.scout.name,
        school: 'Keiser University',
        time: Date.now() - 3600000,
      },
    ],
    createdAt: Date.now() - 86400000,
  });
  await setPlayerPiiDoc('player-athlete-1', {
    athleteUid: athleteUser.uid,
    athleteEmail: CREDENTIALS.athlete.email,
    guardianUid: parentUser.uid,
    guardianEmail: CREDENTIALS.parent.email,
    guardianName: CREDENTIALS.parent.name,
    accessCode: 'DNA123',
    updatedAt: Date.now() - 86400000,
  });

  // Seed disposable athlete for Profile Deletion vs Account Deletion test (zero PII on public doc)
  await setFirestoreDoc('players', 'player-disposable', {
    name: CREDENTIALS.disposable.name,
    primaryPos: 'WR',
    gradYear: 2029,
    city: 'Dover',
    state: 'NJ',
    gpa: '3.70',
    dnaScore: 8.1,
    isVerified: false,
    metrics: {
      sprint: '5.05s',
      shuttle: '4.45s',
      catching: '89%',
    },
    speedVerifications: {
      sprint: 'laser',
      shuttle: 'stopwatch',
    },
    athleteUid: disposableUser.uid,
    isHidden: false,
    views: 2,
    createdAt: Date.now() - 86400000,
  });
  await setPlayerPiiDoc('player-disposable', {
    athleteUid: disposableUser.uid,
    athleteEmail: CREDENTIALS.disposable.email,
    accessCode: 'DEL999',
    updatedAt: Date.now() - 86400000,
  });

  // Seed family link registries
  await setFirestoreDoc('athletes', athleteUser.uid, {
    uid: athleteUser.uid,
    email: CREDENTIALS.athlete.email,
    role: 'athlete',
    linkedAthleteId: 'player-athlete-1',
  });
  await setFirestoreDoc('athletes', disposableUser.uid, {
    uid: disposableUser.uid,
    email: CREDENTIALS.disposable.email,
    role: 'athlete',
    linkedAthleteId: 'player-disposable',
  });
  await setFirestoreDoc('parents', parentUser.uid, {
    uid: parentUser.uid,
    email: CREDENTIALS.parent.email,
    role: 'parent',
    linkedAthleteId: 'player-athlete-1',
  });

  // Seed approved .edu scout
  await setFirestoreDoc('recruiters', scoutUser.uid, {
    name: CREDENTIALS.scout.name,
    school: 'Keiser University',
    collegeId: 'college-keiser',
    email: CREDENTIALS.scout.email,
    role: 'recruiter',
    approved: true,
    board: {
      priority: ['player-athlete-1'],
      interested: [],
      pass: [],
    },
    notes: {},
    createdAt: Date.now() - 86400000,
  });

  // Seed college directory entry matching scout's school
  await setFirestoreDoc('colleges', 'college-keiser', {
    name: 'Keiser University',
    state: 'FL',
    division: 'NAIA',
    conference: 'Sun Conference',
    coach: CREDENTIALS.scout.name,
    email: CREDENTIALS.scout.email,
    activelyRecruiting: false,
    recruitingNeeds: [],
    recruitingNote: '',
  });

  // Seed compliance inbox thread + pending message for parent moderation queue
  const threadId = `${scoutUser.uid}_player-athlete-1`;
  await setFirestoreDoc('threads', threadId, {
    threadId,
    scoutId: scoutUser.uid,
    athleteId: 'player-athlete-1',
    athleteUid: athleteUser.uid,
    athleteEmail: CREDENTIALS.athlete.email,
    guardianUid: parentUser.uid,
    guardianEmail: CREDENTIALS.parent.email,
    scoutName: CREDENTIALS.scout.name,
    scoutSchool: 'Keiser University',
    athleteName: CREDENTIALS.athlete.name,
    lastUpdate: Date.now() - 10000,
    lastMessagePreview: 'We loved your clinic film and would love to invite you to camp.',
  });

  await setFirestoreDoc('messages', 'msg-pending-1', {
    threadId,
    athleteId: 'player-athlete-1',
    scoutId: scoutUser.uid,
    athleteName: CREDENTIALS.athlete.name,
    guardianEmail: CREDENTIALS.parent.email,
    athleteEmail: CREDENTIALS.athlete.email,
    senderName: CREDENTIALS.scout.name,
    senderSchool: 'Keiser University',
    senderId: scoutUser.uid,
    senderRole: 'scout',
    content: 'We loved your clinic film and would love to invite you to our summer prospect day.',
    status: 'pending',
    timestamp: Date.now() - 10000,
    readAt: null,
  });

  // Seed news item so AppContext reaches LIVE SYNC
  await setFirestoreDoc('news', 'news-seed-1', {
    title: 'DNA Flag Ratings Local Test Clinic Results Posted',
    category: 'GLOBAL',
    timestamp: Date.now() - 3600000,
  });

  // Seed sanitized public_leaderboard/preview matching the initial 2 seeded players
  await setFirestoreDoc('public_leaderboard', 'preview', {
    totalActive: 2,
    verifiedCount: 1,
    gradYears: [2028, 2029],
    updatedAt: new Date().toISOString(),
    topFive: [
      {
        rank: 1,
        playerId: 'player-athlete-1',
        displayName: CREDENTIALS.athlete.name,
        gradYear: 2028,
        position: 'QB',
        state: 'NJ',
        photoUrl: null,
        overallRating: 8.6,
        isVerified: true,
        verifiedEvent: 'Oct 2026 Combine',
      },
      {
        rank: 2,
        playerId: 'player-disposable',
        displayName: CREDENTIALS.disposable.name,
        gradYear: 2029,
        position: 'WR',
        state: 'NJ',
        photoUrl: null,
        overallRating: 8.1,
        isVerified: false,
        verifiedEvent: null,
      },
    ],
  });

  return { athleteUser, scoutUser, parentUser, adminUser, disposableUser };
}

async function dismissTutorialIfOpen(page) {
  const skipBtn = page.getByRole('button', { name: /Skip Tour/i });
  try {
    await skipBtn.waitFor({ state: 'visible', timeout: 2500 });
    await skipBtn.click();
    await expect(skipBtn).toBeHidden({ timeout: 3000 });
  } catch {
    // Tutorial modal was not shown or already dismissed
  }
}

async function openLoginModal(page, roleMenuLabel) {
  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await page.getByRole('button', { name: roleMenuLabel }).click();
  await expect(page.getByRole('button', { name: /Authenticate & Enter/i })).toBeVisible();
}

async function loginViaModal(page, { roleMenuLabel, email, password }) {
  await openLoginModal(page, roleMenuLabel);
  await page.locator('input[placeholder="Enter email"]').fill(email);
  await page.locator('input[placeholder="Enter password"]').fill(password);
  await page.getByRole('button', { name: /Authenticate & Enter/i }).click();
}

async function logoutViaNavbar(page) {
  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await page.getByRole('button', { name: /Sign Out/i }).click();
  await expect(page).toHaveURL(/\/$/);
}

test.describe('DNA Flag Ratings — Isolated Emulator Account Flows', () => {
  let seeded;

  test.beforeEach(async () => {
    seeded = await seedEmulatorState();
  });

  test('Athlete logs in, sees unlocked metrics & dashboard tabs, and cannot access AdminPanel', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CREDENTIALS.athlete.name).first()).toBeVisible({ timeout: 15000 });

    await loginViaModal(page, {
      roleMenuLabel: 'Athlete Login',
      email: CREDENTIALS.athlete.email,
      password: CREDENTIALS.athlete.password,
    });

    await expect(page).toHaveURL(/\/athlete$/);
    await dismissTutorialIfOpen(page);

    await expect(page.getByRole('heading', { name: /Athlete Locker Room/i })).toBeVisible();
    await expect(page.getByTestId('athlete-tab-home')).toBeVisible();
    await expect(page.getByTestId('athlete-tab-profile')).toBeVisible();
    await expect(page.getByTestId('athlete-tab-colleges')).toBeVisible();
    await expect(page.getByTestId('athlete-tab-inbox')).toBeVisible();

    // Switch to My Profile tab to inspect unlocked verified metrics & Share Card button
    await page.getByTestId('athlete-tab-profile').click();
    await expect(page.getByTestId('profile-share-card-btn')).toBeVisible();

    // Verified metrics are unlocked (not gated/blurred)
    await expect(page.getByText('4.92s').first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/Verified Metrics & Contact Locked/i)).toHaveCount(0);

    // Self-edit profile persists editable fields (GPA) while leaving verified dnaScore unchanged
    const unexpectedDialogs = [];
    const dialogHandler = async (dialog) => {
      unexpectedDialogs.push(dialog.message());
      await dialog.dismiss();
    };
    page.on('dialog', dialogHandler);
    try {
      await page.getByRole('button', { name: /Customize Profile/i }).click();
      const gpaInput = page.locator('input[placeholder="e.g. 3.85"]');
      await expect(gpaInput).toBeVisible({ timeout: 5000 });
      await gpaInput.fill('3.97');
      await page.getByRole('button', { name: /Save Updates/i }).click();
      await expect(gpaInput).toBeHidden({ timeout: 10000 });
      expect(unexpectedDialogs, `Unexpected profile save alerts: ${unexpectedDialogs.join(' | ')}`).toEqual([]);

      const updatedPlayerDoc = await getFirestoreDoc('players', 'player-athlete-1');
      expect(updatedPlayerDoc.data?.gpa).toBe('3.97');
      expect(updatedPlayerDoc.data?.dnaScore).toBe(8.6);
      await expect(page.getByText('3.97').first()).toBeVisible({ timeout: 10000 });
      await expect(page.getByText('8.6').first()).toBeVisible({ timeout: 10000 });
    } finally {
      page.off('dialog', dialogHandler);
    }

    // Non-admin role cannot access AdminPanel
    await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('button', { name: /Athlete Entry/i })).toHaveCount(0);
  });

  test('Scout enforces .edu signup, logs in, writes private notes, claims school team needs, and cannot access AdminPanel', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CREDENTIALS.athlete.name).first()).toBeVisible({ timeout: 15000 });

    // 1. Verify .edu enforcement via LoginModal's prominent Create Free Account CTA -> /signup?role=recruiter
    await openLoginModal(page, 'College Scout Login');
    await page.getByTestId('login-modal-create-account').click();
    await expect(page).toHaveURL(/\/signup\?role=recruiter/);
    await page.locator('#signup-coach-name').fill('Fake Coach');
    await page.locator('#signup-coach-title').fill('Head Coach');
    await page.locator('#signup-email').fill('nonedu.coach@gmail.com');
    await page.locator('#signup-password').fill('TestPass123!');
    await page.locator('#signup-confirm-password').fill('TestPass123!');
    await page.locator('#signup-college-select').selectOption({ index: 1 });
    await page.getByTestId('signup-submit').click();

    await expect(
      page.getByText(/Access denied\. Scout accounts require a valid \.edu university email address\./i)
    ).toBeVisible();

    // 2. Open Scout Sign In from /signup and log in with approved .edu scout
    await page.getByTestId('signup-existing-signin').click();
    await page.locator('input[placeholder="Enter email"]').fill(CREDENTIALS.scout.email);
    await page.locator('input[placeholder="Enter password"]').fill(CREDENTIALS.scout.password);
    await page.getByRole('button', { name: /Authenticate & Enter/i }).click();

    await expect(page).toHaveURL(/\/scout(\?.*)?$/);
    await dismissTutorialIfOpen(page);

    await expect(page.getByText(/Scout Portal: Keiser University/i)).toBeVisible();
    await expect(page.locator('[data-tour="scout-search"]')).toBeVisible();
    await expect(page.locator('[data-tour="scout-messages"]')).toBeVisible();
    await expect(page.locator('[data-tour="scout-board"]')).toBeVisible();
    await expect(page.locator('[data-tour="scout-interested"]')).toBeVisible();
    await expect(page.locator('[data-tour="scout-compare"]')).toBeVisible();

    // 3. Write a private note on seeded athlete in Board tab
    await page.locator('[data-tour="scout-board"]').click();
    await expect(page.getByText(CREDENTIALS.athlete.name).first()).toBeVisible();
    await page.getByRole('button', { name: /\+ Note|Edit Note/i }).first().click();

    const privateNoteText = 'Elite arm talent and 4.92 laser speed — invite to July camp.';
    await page.locator('textarea').fill(privateNoteText);
    await page.getByRole('button', { name: /Save Note/i }).click();
    await expect(page.locator('textarea')).toBeHidden({ timeout: 10000 });
    await expect(page.locator('p', { hasText: privateNoteText })).toBeVisible({ timeout: 10000 });

    // Confirm private note persisted in Firestore Emulator
    const scoutDoc = await getFirestoreDoc('recruiters', seeded.scoutUser.uid);
    expect(scoutDoc.exists).toBe(true);
    expect(scoutDoc.data?.notes?.['player-athlete-1']).toBe(privateNoteText);

    // 4. Claim & Set Team Needs on Keiser University
    await page.locator('[data-tour="scout-needs"]').click();
    await expect(page.getByText(/Keiser University — Team Needs/i)).toBeVisible();

    // Toggle Actively Recruiting ON
    const toggleRow = page.locator('div', { hasText: /Actively Recruiting Badge/i }).filter({ has: page.locator('button') }).last();
    await toggleRow.locator('button').click();

    // Add 2027 QB need and save
    await page.getByRole('button', { name: /\+ Add/i }).click();
    await page.locator('input[placeholder*="Hosting Fall Prospect Camp"]').fill('Actively scouting 2027-2028 QBs.');
    await page.getByRole('button', { name: /Save & Publish/i }).click();

    await expect(page.getByText(/Keiser University — Team Needs/i)).toBeHidden({ timeout: 10000 });
    await expect(page.locator('[data-tour="scout-needs"]')).toContainText(/Actively Recruiting/i, { timeout: 10000 });

    const collegeDoc = await getFirestoreDoc('colleges', 'college-keiser');
    expect(collegeDoc.data?.activelyRecruiting).toBe(true);
    expect(collegeDoc.data?.claimedBy).toBe(seeded.scoutUser.uid);
    expect(collegeDoc.data?.recruitingNeeds).toContain('2027 QB');

    // 5. Non-admin role cannot access AdminPanel
    await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('button', { name: /Athlete Entry/i })).toHaveCount(0);
  });

  test('Parent logs in, sees family moderation inbox & unlocked directory, and cannot access AdminPanel', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CREDENTIALS.athlete.name).first()).toBeVisible({ timeout: 15000 });

    await loginViaModal(page, {
      roleMenuLabel: 'Parent Login',
      email: CREDENTIALS.parent.email,
      password: CREDENTIALS.parent.password,
    });

    await expect(page).toHaveURL(/\/parent$/);
    await dismissTutorialIfOpen(page);

    await expect(page.getByRole('heading', { name: /Family Inbox/i })).toBeVisible();
    await expect(page.getByText(/Recruiting Radar/i)).toBeVisible();
    await expect(page.getByTestId('parent-tab-inbox-badge')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('parent-tab-inbox').click();
    await expect(page.getByText(/Action Required: Inbound Scout Messages/i)).toBeVisible();
    await expect(page.getByText(/loved your clinic film/i)).toBeVisible({ timeout: 10000 });

    // Parent can view unlocked College Directory
    await page.goto('/colleges', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Keiser University').first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('button', { name: /Preview Public Blur/i })).toBeVisible();

    // Non-admin role cannot access AdminPanel
    await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('button', { name: /Athlete Entry/i })).toHaveCount(0);
  });

  test('Admin logs in and has full AdminPanel portal access', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CREDENTIALS.athlete.name).first()).toBeVisible({ timeout: 15000 });

    await loginViaModal(page, {
      roleMenuLabel: 'Coach / Admin Login',
      email: CREDENTIALS.admin.email,
      password: CREDENTIALS.admin.password,
    });

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('button', { name: /Athlete Entry/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Post News/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Manage Scouts/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Manage Colleges/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Camps & Clinics/i })).toBeVisible();
    await expect(page.locator('span', { hasText: CREDENTIALS.athlete.name }).first()).toBeVisible();
    await expect(page.locator('span', { hasText: CREDENTIALS.disposable.name }).first()).toBeVisible();
  });

  test('Profile & Auth Deletion: AdminPanel invokes adminDeleteUser to delete Firestore doc and Firebase Auth login', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CREDENTIALS.disposable.name).first()).toBeVisible({ timeout: 15000 });

    await loginViaModal(page, {
      roleMenuLabel: 'Coach / Admin Login',
      email: CREDENTIALS.admin.email,
      password: CREDENTIALS.admin.password,
    });
    await expect(page).toHaveURL(/\/admin$/);

    // Select Casey Disposable from the existing athlete dropdown
    const playerSelect = page.locator('select').first();
    await playerSelect.selectOption('player-disposable');

    // Accept the confirmation dialog and click Delete
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: /^Delete$/i }).click();

    // 1. Assert athlete disappears from UI immediately
    await expect(page.getByText(CREDENTIALS.disposable.name)).toHaveCount(0, { timeout: 10000 });

    // Assert athlete stays gone after full page reload
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.locator('span', { hasText: CREDENTIALS.athlete.name }).first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(CREDENTIALS.disposable.name)).toHaveCount(0);

    // Confirm Firestore Emulator player document AND private playerPii document were BOTH deleted
    const deletedDoc = await getFirestoreDoc('players', 'player-disposable');
    expect(deletedDoc.exists).toBe(false);
    const deletedPiiDoc = await getPlayerPiiDoc('player-disposable');
    expect(deletedPiiDoc.exists).toBe(false);

    // 2. Log out of Admin and verify re-login via LoginModal MUST FAIL (no orphan Auth record)
    await logoutViaNavbar(page);
    await loginViaModal(page, {
      roleMenuLabel: 'Athlete Login',
      email: CREDENTIALS.disposable.email,
      password: CREDENTIALS.disposable.password,
    });

    await expect(page.locator('.bg-rose-50')).toBeVisible({ timeout: 10000 });
    await expect(page).toHaveURL(/\/$/);

    // Confirm directly against Auth Emulator REST API that Auth account no longer exists
    const authSignIn = await signInWithPasswordEmulator(CREDENTIALS.disposable);
    expect(authSignIn.ok).toBe(false);
  });

  test('Permission Guard & Self-Delete Guard: adminDeleteUser rejects non-admins with permission-denied and blocks admin self-deletion', async () => {
    const deletePayload = {
      targetUid: seeded.disposableUser.uid,
      playerId: 'player-disposable',
      appId: APP_ID,
    };

    // Unauthenticated call MUST be rejected with unauthenticated
    const unauthRes = await invokeAdminDeleteUser(deletePayload, null);
    expect(unauthRes.ok).toBe(false);
    expect(unauthRes.body?.error?.status).toBe('UNAUTHENTICATED');

    // Athlete, Scout, and Parent callers MUST all be rejected with permission-denied
    for (const roleKey of ['athlete', 'scout', 'parent']) {
      const signIn = await signInWithPasswordEmulator(CREDENTIALS[roleKey]);
      expect(signIn.ok, `Expected ${roleKey} emulator sign-in to succeed`).toBe(true);

      const res = await invokeAdminDeleteUser(deletePayload, signIn.idToken);
      expect(res.ok, `Expected adminDeleteUser to reject ${roleKey}`).toBe(false);
      expect(res.body?.error?.status).toBe('PERMISSION_DENIED');
      expect(res.body?.error?.message).toBe('Admin access required.');
    }

    // Confirm target player document was NOT deleted by any non-admin attempt
    const stillExists = await getFirestoreDoc('players', 'player-disposable');
    expect(stillExists.exists).toBe(true);

    // Confirm Self-Delete Guard blocks an Admin from deleting their own UID
    const adminSignIn = await signInWithPasswordEmulator(CREDENTIALS.admin);
    expect(adminSignIn.ok).toBe(true);
    const selfDeleteRes = await invokeAdminDeleteUser(
      { targetUid: seeded.adminUser.uid, appId: APP_ID },
      adminSignIn.idToken
    );
    expect(selfDeleteRes.ok).toBe(false);
    expect(selfDeleteRes.body?.error?.status).toBe('FAILED_PRECONDITION');
  });

  test('Auth Bypass Regression: unverified fakeadmin@dnaflagfootball.com is rejected by adminDeleteUser and Firestore rules', async () => {
    const fakeAdminCreds = {
      email: 'fakeadmin@dnaflagfootball.com',
      password: 'FakeAdminPass123!',
      name: 'Fake Admin',
      emailVerified: false,
    };

    // Sign up unverified attacker with @dnaflagfootball.com email (NOT in admins/ and NO admin claim)
    await createAuthUser(fakeAdminCreds);
    const fakeSignIn = await signInWithPasswordEmulator(fakeAdminCreds);
    expect(fakeSignIn.ok).toBe(true);
    expect(fakeSignIn.idToken).toBeTruthy();

    // 1. adminDeleteUser callable MUST reject with PERMISSION_DENIED
    const deleteRes = await invokeAdminDeleteUser(
      {
        targetUid: seeded.disposableUser.uid,
        playerId: 'player-disposable',
        appId: APP_ID,
      },
      fakeSignIn.idToken
    );
    expect(deleteRes.ok).toBe(false);
    expect(deleteRes.body?.error?.status).toBe('PERMISSION_DENIED');
    expect(deleteRes.body?.error?.message).toBe('Admin access required.');

    // 2. Firestore rules MUST reject writes to players, news, and camps
    const baseDocUrl = `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/artifacts/${APP_ID}/public/data`;
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${fakeSignIn.idToken}`,
    };

    const playerWrite = await fetch(`${baseDocUrl}/players/player-fake-admin`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify(toFirestoreFields({ name: 'Injected Player', primaryPos: 'QB', gradYear: 2028 })),
    });
    expect(playerWrite.status).toBe(403);

    const newsWrite = await fetch(`${baseDocUrl}/news/news-fake-admin`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify(toFirestoreFields({ title: 'Injected News', category: 'GLOBAL', timestamp: Date.now() })),
    });
    expect(newsWrite.status).toBe(403);

    const campWrite = await fetch(`${baseDocUrl}/camps/camp-fake-admin`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify(toFirestoreFields({ title: 'Injected Camp', host: 'Fake', date: '2027-08-01' })),
    });
    expect(campWrite.status).toBe(403);

    // 3. Unverified email spoof (different UID matching a player's athleteEmail in playerPii) CANNOT update or delete that profile
    const spoofEmail = 'unverified.victim@test.com';
    await setFirestoreDoc('players', 'player-unverified-victim', {
      name: 'Victim Athlete',
      primaryPos: 'DB',
      gradYear: 2028,
      gpa: '3.9',
      athleteUid: 'uid-legit-victim-owner',
      isHidden: false,
    });
    await setPlayerPiiDoc('player-unverified-victim', {
      athleteUid: 'uid-legit-victim-owner',
      athleteEmail: spoofEmail,
      accessCode: 'VIC123',
    });

    const spoofCreds = {
      email: spoofEmail,
      password: 'SpoofPass123!',
      name: 'Spoof Attacker',
      emailVerified: false,
    };
    await createAuthUser(spoofCreds);
    const spoofSignIn = await signInWithPasswordEmulator(spoofCreds);
    expect(spoofSignIn.ok).toBe(true);

    const spoofUpdate = await fetch(
      `${baseDocUrl}/players/player-unverified-victim?updateMask.fieldPaths=gpa`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${spoofSignIn.idToken}`,
        },
        body: JSON.stringify(toFirestoreFields({ gpa: '1.0' })),
      }
    );
    expect(spoofUpdate.status).toBe(403);

    const spoofDelete = await fetch(`${baseDocUrl}/players/player-unverified-victim`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${spoofSignIn.idToken}` },
    });
    expect(spoofDelete.status).toBe(403);
  });

  test('Pass 1 Functions Hardening: unauthenticated, non-admin, oversized batch, path-traversal, and SSRF calls are rejected', async () => {
    // 1. Unauthenticated calls to all 7 Pass 1 functions MUST fail with UNAUTHENTICATED
    const unauthChecks = [
      ['fetchImageAsDataUrl', { url: 'https://firebasestorage.googleapis.com/v0/b/test/o/a.jpg' }],
      ['importExternalProfile', { url: 'https://www.hudl.com/video/3/12345/abc' }],
      ['importSeasonStats', { url: 'https://www.hudl.com/profile/12345', seasonYear: '2026' }],
      ['enrichMissingColleges', { appId: APP_ID, batchSize: 1 }],
      ['triggerCampScan', { appId: APP_ID }],
      ['batchFindCollegeDomains', { appId: APP_ID, schools: [{ id: 'c1', name: 'Keiser University' }] }],
      ['triggerCollegeScan', { appId: APP_ID }],
      ['scanNewsNow', { appId: APP_ID }],
      ['scanCollegesNow', { appId: APP_ID }],
    ];
    for (const [fnName, payload] of unauthChecks) {
      const res = await invokeCallable(fnName, payload, null);
      expect(res.ok, `Expected unauthenticated ${fnName} to fail`).toBe(false);
      expect(res.body?.error?.status, `Expected ${fnName} to return UNAUTHENTICATED`).toBe('UNAUTHENTICATED');
    }

    // 2. Non-admin authenticated users (athlete@test.com + fakeadmin@dnaflagfootball.com) MUST fail with PERMISSION_DENIED on admin functions
    const athleteSignIn = await signInWithPasswordEmulator(CREDENTIALS.athlete);
    expect(athleteSignIn.ok).toBe(true);

    const fakeAdminCreds = {
      email: 'fakeadmin@dnaflagfootball.com',
      password: 'FakeAdminPass123!',
      name: 'Fake Admin',
      emailVerified: false,
    };
    await createAuthUser(fakeAdminCreds);
    const fakeAdminSignIn = await signInWithPasswordEmulator(fakeAdminCreds);
    expect(fakeAdminSignIn.ok).toBe(true);

    const adminChecks = [
      ['enrichMissingColleges', { appId: APP_ID, batchSize: 1 }],
      ['triggerCampScan', { appId: APP_ID }],
      ['batchFindCollegeDomains', { appId: APP_ID, schools: [{ id: 'c1', name: 'Keiser University' }] }],
      ['triggerCollegeScan', { appId: APP_ID }],
      ['scanNewsNow', { appId: APP_ID }],
      ['scanCollegesNow', { appId: APP_ID }],
    ];
    for (const token of [athleteSignIn.idToken, fakeAdminSignIn.idToken]) {
      for (const [fnName, payload] of adminChecks) {
        const res = await invokeCallable(fnName, payload, token);
        expect(res.ok, `Expected non-admin ${fnName} to fail`).toBe(false);
        expect(res.body?.error?.status, `Expected non-admin ${fnName} -> PERMISSION_DENIED`).toBe('PERMISSION_DENIED');
      }
    }

    // 3. Allowlisted Admin calling batchFindCollegeDomains with 51 schools or unsafe appId MUST fail with INVALID_ARGUMENT
    const adminSignIn = await signInWithPasswordEmulator(CREDENTIALS.admin);
    expect(adminSignIn.ok).toBe(true);

    const fiftyOneSchools = Array.from({ length: 51 }, (_, i) => ({
      id: `college-${i}`,
      name: `Test University ${i}`,
    }));
    const overLimitRes = await invokeCallable(
      'batchFindCollegeDomains',
      { appId: APP_ID, schools: fiftyOneSchools },
      adminSignIn.idToken
    );
    expect(overLimitRes.ok).toBe(false);
    expect(overLimitRes.body?.error?.status).toBe('INVALID_ARGUMENT');

    const badAppIdRes = await invokeCallable(
      'batchFindCollegeDomains',
      { appId: 'demo/evil', schools: [{ id: 'c1', name: 'Keiser University' }] },
      adminSignIn.idToken
    );
    expect(badAppIdRes.ok).toBe(false);
    expect(badAppIdRes.body?.error?.status).toBe('INVALID_ARGUMENT');

    // 4. Authenticated user calling SSRF-hardened URL functions with metadata/evil URLs MUST fail with INVALID_ARGUMENT
    const ssrfUrls = [
      'http://169.254.169.254/?hudl.com',
      'https://evil.com/hudl.com',
    ];
    for (const url of ssrfUrls) {
      for (const [fnName, payload] of [
        ['fetchImageAsDataUrl', { url }],
        ['importExternalProfile', { url }],
        ['importSeasonStats', { url, seasonYear: '2026', appId: APP_ID, playerId: 'player-athlete-1' }],
      ]) {
        const res = await invokeCallable(fnName, payload, athleteSignIn.idToken);
        expect(res.ok, `Expected ${fnName}(${url}) to fail`).toBe(false);
        expect(res.body?.error?.status, `Expected ${fnName}(${url}) -> INVALID_ARGUMENT`).toBe('INVALID_ARGUMENT');
      }
    }

    // 5. importSeasonStats mandatory ownership/admin checks and per-UID hourly rate limit
    const validStatsUrl = 'https://www.hudl.com/profile/12345';

    // 5a. Missing playerId or appId -> INVALID_ARGUMENT
    const missingPlayerRes = await invokeCallable(
      'importSeasonStats',
      { url: validStatsUrl, seasonYear: '2026', appId: APP_ID },
      athleteSignIn.idToken
    );
    expect(missingPlayerRes.ok).toBe(false);
    expect(missingPlayerRes.body?.error?.status).toBe('INVALID_ARGUMENT');

    const missingAppRes = await invokeCallable(
      'importSeasonStats',
      { url: validStatsUrl, seasonYear: '2026', playerId: 'player-athlete-1' },
      athleteSignIn.idToken
    );
    expect(missingAppRes.ok).toBe(false);
    expect(missingAppRes.body?.error?.status).toBe('INVALID_ARGUMENT');

    // 5b. Authenticated non-owner (scout and different athlete) -> PERMISSION_DENIED
    const scoutSignIn = await signInWithPasswordEmulator(CREDENTIALS.scout);
    expect(scoutSignIn.ok).toBe(true);
    const scoutStatsRes = await invokeCallable(
      'importSeasonStats',
      { url: validStatsUrl, seasonYear: '2026', appId: APP_ID, playerId: 'player-athlete-1' },
      scoutSignIn.idToken
    );
    expect(scoutStatsRes.ok).toBe(false);
    expect(scoutStatsRes.body?.error?.status).toBe('PERMISSION_DENIED');

    const otherAthleteSignIn = await signInWithPasswordEmulator(CREDENTIALS.disposable);
    expect(otherAthleteSignIn.ok).toBe(true);
    const otherAthleteStatsRes = await invokeCallable(
      'importSeasonStats',
      { url: validStatsUrl, seasonYear: '2026', appId: APP_ID, playerId: 'player-athlete-1' },
      otherAthleteSignIn.idToken
    );
    expect(otherAthleteStatsRes.ok).toBe(false);
    expect(otherAthleteStatsRes.body?.error?.status).toBe('PERMISSION_DENIED');

    // 5c. Unverified email matching athleteEmail in playerPii (different UID) -> PERMISSION_DENIED
    const unverifiedEmail = 'stats.victim@test.com';
    await setFirestoreDoc('players', 'player-stats-victim', {
      name: 'Stats Victim',
      primaryPos: 'QB',
      gradYear: 2028,
      athleteUid: 'uid-real-stats-owner',
      isHidden: false,
    });
    await setPlayerPiiDoc('player-stats-victim', {
      athleteUid: 'uid-real-stats-owner',
      athleteEmail: unverifiedEmail,
      accessCode: 'STA123',
    });
    const unverifiedCreds = {
      email: unverifiedEmail,
      password: 'UnverifiedPass123!',
      name: 'Unverified Spoof',
      emailVerified: false,
    };
    await createAuthUser(unverifiedCreds);
    const unverifiedSignIn = await signInWithPasswordEmulator(unverifiedCreds);
    expect(unverifiedSignIn.ok).toBe(true);
    const unverifiedStatsRes = await invokeCallable(
      'importSeasonStats',
      { url: validStatsUrl, seasonYear: '2026', appId: APP_ID, playerId: 'player-stats-victim' },
      unverifiedSignIn.idToken
    );
    expect(unverifiedStatsRes.ok).toBe(false);
    expect(unverifiedStatsRes.body?.error?.status).toBe('PERMISSION_DENIED');

    // 5d. Exceeding 10 calls/hour -> RESOURCE_EXHAUSTED (seeded deterministically without calling live Gemini)
    const now = Date.now();
    await setRootFirestoreDoc(`_rateLimits/importSeasonStats_${seeded.athleteUser.uid}`, {
      uid: seeded.athleteUser.uid,
      timestamps: Array.from({ length: 10 }, (_, idx) => now - idx * 1000),
      updatedAt: now,
    });
    const rateLimitedRes = await invokeCallable(
      'importSeasonStats',
      { url: validStatsUrl, seasonYear: '2026', appId: APP_ID, playerId: 'player-athlete-1' },
      athleteSignIn.idToken
    );
    expect(rateLimitedRes.ok).toBe(false);
    expect(rateLimitedRes.body?.error?.status).toBe('RESOURCE_EXHAUSTED');

    // 5e. adminDeleteUser rejects falsy non-strings like 0 or false with INVALID_ARGUMENT
    const falsyPlayerIdRes = await invokeCallable(
      'adminDeleteUser',
      { appId: APP_ID, playerId: 0 },
      adminSignIn.idToken
    );
    expect(falsyPlayerIdRes.ok).toBe(false);
    expect(falsyPlayerIdRes.body?.error?.status).toBe('INVALID_ARGUMENT');

    const falsyTargetUidRes = await invokeCallable(
      'adminDeleteUser',
      { appId: APP_ID, targetUid: false },
      adminSignIn.idToken
    );
    expect(falsyTargetUidRes.ok).toBe(false);
    expect(falsyTargetUidRes.body?.error?.status).toBe('INVALID_ARGUMENT');
  });

  test('Pass 2 Functions Hardening: linkFamilyAccount, sendMessage, moderateMessage, and markMessageRead enforce auth, ownership, moderation, validation, and rate limits', async () => {
    const athleteSignIn = await signInWithPasswordEmulator(CREDENTIALS.athlete);
    const scoutSignIn = await signInWithPasswordEmulator(CREDENTIALS.scout);
    const parentSignIn = await signInWithPasswordEmulator(CREDENTIALS.parent);
    const adminSignIn = await signInWithPasswordEmulator(CREDENTIALS.admin);
    const outsiderSignIn = await signInWithPasswordEmulator(CREDENTIALS.disposable);
    expect(athleteSignIn.ok).toBe(true);
    expect(scoutSignIn.ok).toBe(true);
    expect(parentSignIn.ok).toBe(true);
    expect(adminSignIn.ok).toBe(true);
    expect(outsiderSignIn.ok).toBe(true);

    // 1. Unauthenticated calls to all 4 Pass 2 functions MUST fail with UNAUTHENTICATED
    const unauthCases = [
      ['linkFamilyAccount', { appId: APP_ID, athleteId: 'player-athlete-1', accessCode: 'A1B2C3', role: 'athlete' }],
      ['sendMessage', { appId: APP_ID, athleteId: 'player-athlete-1', scoutId: seeded.scoutUser.uid, content: 'Hello' }],
      ['moderateMessage', { appId: APP_ID, messageId: 'msg-1', action: 'approved' }],
      ['markMessageRead', { appId: APP_ID, messageId: 'msg-1' }],
    ];
    for (const [fnName, payload] of unauthCases) {
      const res = await invokeCallable(fnName, payload, null);
      expect(res.ok, `Expected unauthenticated ${fnName} to fail`).toBe(false);
      expect(res.body?.error?.status, `Expected ${fnName} -> UNAUTHENTICATED`).toBe('UNAUTHENTICATED');
    }

    // 2. Path-traversal appId / ID inputs MUST fail with INVALID_ARGUMENT
    const traversalCases = [
      ['linkFamilyAccount', { appId: 'demo/evil', athleteId: 'player-athlete-1', accessCode: 'A1B2C3', role: 'athlete' }],
      ['linkFamilyAccount', { appId: APP_ID, athleteId: '../players', accessCode: 'A1B2C3', role: 'athlete' }],
      ['sendMessage', { appId: 'demo/evil', athleteId: 'player-athlete-1', scoutId: seeded.scoutUser.uid, content: 'Hello' }],
      ['sendMessage', { appId: APP_ID, athleteId: '../x', scoutId: seeded.scoutUser.uid, content: 'Hello' }],
      ['moderateMessage', { appId: '../x', messageId: 'msg-1', action: 'approved' }],
      ['moderateMessage', { appId: APP_ID, messageId: 'msg/evil', action: 'approved' }],
      ['markMessageRead', { appId: 'demo/evil', messageId: 'msg-1' }],
      ['markMessageRead', { appId: APP_ID, messageId: '../x' }],
    ];
    for (const [fnName, payload] of traversalCases) {
      const res = await invokeCallable(fnName, payload, parentSignIn.idToken);
      expect(res.ok, `Expected path-traversal ${fnName} to fail`).toBe(false);
      expect(res.body?.error?.status, `Expected ${fnName} traversal -> INVALID_ARGUMENT`).toBe('INVALID_ARGUMENT');
    }

    // 3. linkFamilyAccount + Pass 3 PII Split: accessCode hidden from public/outsiders, claim reads playerPii and mirrors UIDs without leaking PII to public players
    const linkTargetEmail = 'newfamily.athlete@test.com';
    const linkParentEmail = 'newfamily.parent@test.com';
    await setFirestoreDoc('players', 'player-link-target', {
      name: 'Morgan Linkable',
      primaryPos: 'WR',
      gradYear: 2028,
      hasGuardianEmail: true,
      isHidden: false,
    });
    await setPlayerPiiDoc('player-link-target', {
      accessCode: 'LINK99',
      athleteEmail: linkTargetEmail,
      guardianEmail: linkParentEmail,
    });

    // 3.0 Pass 3 Regression: unauthenticated visitor and unrelated user CANNOT read accessCode from players/{id} or playerPii/{id}
    const publicTargetUrl = `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/artifacts/${APP_ID}/public/data/players/player-link-target`;
    const privateTargetUrl = `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/artifacts/${APP_ID}/private/data/playerPii/player-link-target`;

    const publicReadRes = await fetch(publicTargetUrl);
    expect(publicReadRes.status).toBe(200);
    const publicReadBody = await publicReadRes.json();
    expect(publicReadBody.fields?.accessCode).toBeUndefined();
    expect(publicReadBody.fields?.athleteEmail).toBeUndefined();
    expect(publicReadBody.fields?.guardianEmail).toBeUndefined();

    const unauthPiiRead = await fetch(privateTargetUrl);
    expect(unauthPiiRead.status).toBe(403);

    const outsiderPiiRead = await fetch(privateTargetUrl, {
      headers: { Authorization: `Bearer ${outsiderSignIn.idToken}` },
    });
    expect(outsiderPiiRead.status).toBe(403);

    const scoutPiiRead = await fetch(privateTargetUrl, {
      headers: { Authorization: `Bearer ${scoutSignIn.idToken}` },
    });
    expect(scoutPiiRead.status).toBe(403);

    // 3a. Invalid role ('admin') and path-traversal athleteId ('a/b') -> INVALID_ARGUMENT
    const invalidRoleRes = await invokeCallable(
      'linkFamilyAccount',
      {
        appId: APP_ID,
        athleteId: 'player-link-target',
        accessCode: 'LINK99',
        role: 'admin',
      },
      outsiderSignIn.idToken
    );
    expect(invalidRoleRes.ok).toBe(false);
    expect(invalidRoleRes.body?.error?.status).toBe('INVALID_ARGUMENT');

    const traversalAthleteRes = await invokeCallable(
      'linkFamilyAccount',
      {
        appId: APP_ID,
        athleteId: 'a/b',
        accessCode: 'LINK99',
        role: 'athlete',
      },
      outsiderSignIn.idToken
    );
    expect(traversalAthleteRes.ok).toBe(false);
    expect(traversalAthleteRes.body?.error?.status).toBe('INVALID_ARGUMENT');

    // 3b. Unclaimed athleteUid and guardianUid slots can be claimed with the valid accessCode (ignores spoofed client uid/email/isAdmin)
    const linkAthleteCreds = {
      email: linkTargetEmail,
      password: 'LinkPass123!',
      name: 'Morgan Linkable',
      emailVerified: false, // Mirrors newly created user in src/App.jsx:174
    };
    const linkAthleteUser = await createAuthUser(linkAthleteCreds);
    const linkAthleteSignIn = await signInWithPasswordEmulator(linkAthleteCreds);
    expect(linkAthleteSignIn.ok).toBe(true);

    const cleanAthleteLinkRes = await invokeCallable(
      'linkFamilyAccount',
      {
        appId: APP_ID,
        athleteId: 'player-link-target',
        accessCode: 'LINK99',
        role: 'athlete',
        fullName: 'Morgan Linkable',
        phone: '555-1212',
        uid: 'spoofed-uid',
        email: 'spoofed@evil.com',
        isAdmin: true,
      },
      linkAthleteSignIn.idToken
    );
    expect(cleanAthleteLinkRes.ok).toBe(true);
    expect(cleanAthleteLinkRes.body?.result?.success).toBe(true);

    const linkParentCreds = {
      email: linkParentEmail,
      password: 'LinkPass123!',
      name: 'Morgan Parent',
      emailVerified: false,
    };
    const linkParentUser = await createAuthUser(linkParentCreds);
    const linkParentSignIn = await signInWithPasswordEmulator(linkParentCreds);
    expect(linkParentSignIn.ok).toBe(true);

    const cleanParentLinkRes = await invokeCallable(
      'linkFamilyAccount',
      {
        appId: APP_ID,
        athleteId: 'player-link-target',
        accessCode: 'LINK99',
        role: 'parent',
        fullName: 'Morgan Parent',
        phone: '555-3434',
      },
      linkParentSignIn.idToken
    );
    expect(cleanParentLinkRes.ok).toBe(true);

    // Confirm public players doc has mirrored UIDs (including guardianUids) and ZERO PII, while private playerPii has mirrored UIDs + contact PII
    const linkedPlayerDoc = await getFirestoreDoc('players', 'player-link-target');
    expect(linkedPlayerDoc.data.athleteUid).toBe(linkAthleteUser.uid);
    expect(linkedPlayerDoc.data.guardianUid).toBe(linkParentUser.uid);
    expect(linkedPlayerDoc.data.guardianUids).toEqual([linkParentUser.uid]);
    expect(linkedPlayerDoc.data.accessCode).toBeUndefined();
    expect(linkedPlayerDoc.data.athleteEmail).toBeUndefined();
    expect(linkedPlayerDoc.data.guardianEmail).toBeUndefined();
    expect(linkedPlayerDoc.data.guardianName).toBeUndefined();
    expect(linkedPlayerDoc.data.guardianPhone).toBeUndefined();
    expect(linkedPlayerDoc.data.athletePhone).toBeUndefined();
    expect(linkedPlayerDoc.data.familyAddress).toBeUndefined();

    const linkedPiiDoc = await getPlayerPiiDoc('player-link-target');
    expect(linkedPiiDoc.exists).toBe(true);
    expect(linkedPiiDoc.data.athleteUid).toBe(linkAthleteUser.uid);
    expect(linkedPiiDoc.data.athleteEmail).toBe(linkTargetEmail);
    expect(linkedPiiDoc.data.guardianUid).toBe(linkParentUser.uid);
    expect(linkedPiiDoc.data.guardianEmail).toBe(linkParentEmail);

    // 3c. Second user attempting to hijack already-claimed athleteUid even with valid accessCode -> ALREADY_EXISTS
    const hijackAthleteRes = await invokeCallable(
      'linkFamilyAccount',
      {
        appId: APP_ID,
        athleteId: 'player-link-target',
        accessCode: 'LINK99',
        role: 'athlete',
        fullName: 'Hijacker',
        phone: '555-9999',
      },
      outsiderSignIn.idToken
    );
    expect(hijackAthleteRes.ok).toBe(false);
    expect(hijackAthleteRes.body?.error?.status).toBe('ALREADY_EXISTS');

    // Second parent linking with valid accessCode succeeds, preserves first guardianUid, and appends to guardianUids
    const secondParentCreds = {
      email: 'second.parent@test.com',
      password: 'LinkPass123!',
      name: 'Morgan Second Parent',
      emailVerified: true,
    };
    const secondParentUser = await createAuthUser(secondParentCreds);
    const secondParentSignIn = await signInWithPasswordEmulator(secondParentCreds);
    expect(secondParentSignIn.ok).toBe(true);

    const secondParentLinkRes = await invokeCallable(
      'linkFamilyAccount',
      {
        appId: APP_ID,
        athleteId: 'player-link-target',
        accessCode: 'LINK99',
        role: 'parent',
        fullName: 'Morgan Second Parent',
        phone: '555-7878',
      },
      secondParentSignIn.idToken
    );
    expect(secondParentLinkRes.ok).toBe(true);

    // Confirm athleteUid & primary guardianUid were NOT overwritten, both parents are in guardianUids, and primary playerPii stayed intact
    const afterSecondParentDoc = await getFirestoreDoc('players', 'player-link-target');
    expect(afterSecondParentDoc.data.athleteUid).toBe(linkAthleteUser.uid);
    expect(afterSecondParentDoc.data.guardianUid).toBe(linkParentUser.uid);
    expect(afterSecondParentDoc.data.guardianUids).toEqual(
      expect.arrayContaining([linkParentUser.uid, secondParentUser.uid])
    );
    expect(afterSecondParentDoc.data.guardianUids).toHaveLength(2);

    const afterSecondParentPii = await getPlayerPiiDoc('player-link-target');
    expect(afterSecondParentPii.data.guardianUid).toBe(linkParentUser.uid);
    expect(afterSecondParentPii.data.guardianEmail).toBe(linkParentEmail);

    // 3d. 5 consecutive wrong accessCode guesses from the same UID -> 6th attempt returns RESOURCE_EXHAUSTED
    await setFirestoreDoc('players', 'player-bruteforce-target', {
      name: 'Bruteforce Target',
      primaryPos: 'DB',
      gradYear: 2029,
      isHidden: false,
    });
    await setPlayerPiiDoc('player-bruteforce-target', {
      accessCode: 'SECRET77',
    });
    const bruteCreds = {
      email: 'bruteforce.tester@test.com',
      password: 'BrutePass123!',
      name: 'Brute Tester',
      emailVerified: true,
    };
    await createAuthUser(bruteCreds);
    const bruteSignIn = await signInWithPasswordEmulator(bruteCreds);
    expect(bruteSignIn.ok).toBe(true);

    for (let attempt = 1; attempt <= 5; attempt++) {
      const wrongCodeRes = await invokeCallable(
        'linkFamilyAccount',
        {
          appId: APP_ID,
          athleteId: attempt === 1 ? 'non-existent-athlete-id' : 'player-bruteforce-target',
          accessCode: `WRONG${attempt}`,
          role: 'athlete',
        },
        bruteSignIn.idToken
      );
      expect(wrongCodeRes.ok, `Expected wrong attempt ${attempt} to fail`).toBe(false);
      expect(wrongCodeRes.body?.error?.status).toBe('PERMISSION_DENIED');
      expect(wrongCodeRes.body?.error?.message).toBe('Invalid Access Code');
    }

    const lockedOutRes = await invokeCallable(
      'linkFamilyAccount',
      {
        appId: APP_ID,
        athleteId: 'player-bruteforce-target',
        accessCode: 'SECRET77',
        role: 'athlete',
      },
      bruteSignIn.idToken
    );
    expect(lockedOutRes.ok).toBe(false);
    expect(lockedOutRes.body?.error?.status).toBe('RESOURCE_EXHAUSTED');

    // 4. sendMessage: outsider & unverified athleteEmail blocked, content/role validation enforced, HTML escaped in mail doc, rate limit enforced
    const now = Date.now();
    // 4a. Unrelated authenticated user cannot inject into another family/scout thread -> PERMISSION_DENIED
    const outsiderSendRes = await invokeCallable(
      'sendMessage',
      {
        appId: APP_ID,
        athleteId: 'player-athlete-1',
        scoutId: seeded.scoutUser.uid,
        content: 'Injected spam message',
        senderRole: 'scout',
      },
      outsiderSignIn.idToken
    );
    expect(outsiderSendRes.ok).toBe(false);
    expect(outsiderSendRes.body?.error?.status).toBe('PERMISSION_DENIED');

    // 4a-ii. Unverified user matching athleteEmail in playerPii (with unset athleteUid) -> PERMISSION_DENIED
    const unverifiedAthEmail = 'unverified.sender@test.com';
    await setFirestoreDoc('players', 'player-unverified-sender', {
      name: 'Unverified Sender Athlete',
      primaryPos: 'WR',
      gradYear: 2028,
      hasGuardianEmail: true,
      isHidden: false,
    });
    await setPlayerPiiDoc('player-unverified-sender', {
      athleteEmail: unverifiedAthEmail,
      guardianEmail: CREDENTIALS.parent.email,
    });
    const unverifiedAthCreds = {
      email: unverifiedAthEmail,
      password: 'UnverifiedPass123!',
      name: 'Spoof Athlete',
      emailVerified: false,
    };
    await createAuthUser(unverifiedAthCreds);
    const unverifiedAthSignIn = await signInWithPasswordEmulator(unverifiedAthCreds);
    expect(unverifiedAthSignIn.ok).toBe(true);

    const unverifiedSendRes = await invokeCallable(
      'sendMessage',
      {
        appId: APP_ID,
        athleteId: 'player-unverified-sender',
        scoutId: seeded.scoutUser.uid,
        content: 'Impersonated athlete reply',
        senderRole: 'athlete',
      },
      unverifiedAthSignIn.idToken
    );
    expect(unverifiedSendRes.ok).toBe(false);
    expect(unverifiedSendRes.body?.error?.status).toBe('PERMISSION_DENIED');

    // 4b. Invalid senderRole, empty content, or oversized (>2,000 chars) message -> INVALID_ARGUMENT
    const invalidSenderRoleRes = await invokeCallable(
      'sendMessage',
      {
        appId: APP_ID,
        athleteId: 'player-athlete-1',
        scoutId: seeded.scoutUser.uid,
        content: 'Valid text',
        senderRole: 'admin',
      },
      scoutSignIn.idToken
    );
    expect(invalidSenderRoleRes.ok).toBe(false);
    expect(invalidSenderRoleRes.body?.error?.status).toBe('INVALID_ARGUMENT');

    const emptyMsgRes = await invokeCallable(
      'sendMessage',
      {
        appId: APP_ID,
        athleteId: 'player-athlete-1',
        scoutId: seeded.scoutUser.uid,
        content: '   ',
        senderRole: 'scout',
      },
      scoutSignIn.idToken
    );
    expect(emptyMsgRes.ok).toBe(false);
    expect(emptyMsgRes.body?.error?.status).toBe('INVALID_ARGUMENT');

    const oversizedMsgRes = await invokeCallable(
      'sendMessage',
      {
        appId: APP_ID,
        athleteId: 'player-athlete-1',
        scoutId: seeded.scoutUser.uid,
        content: 'A'.repeat(2001),
        senderRole: 'scout',
      },
      scoutSignIn.idToken
    );
    expect(oversizedMsgRes.ok).toBe(false);
    expect(oversizedMsgRes.body?.error?.status).toBe('INVALID_ARGUMENT');

    // 4c. Scout sending message with XSS payload + spoofed status/approved/senderRole -> forced scout + pending & escaped in mail doc
    const xssScoutContent = 'We loved your tape! <script>alert(1)</script>';
    const scoutSendRes = await invokeCallable(
      'sendMessage',
      {
        appId: APP_ID,
        athleteId: 'player-athlete-1',
        scoutId: seeded.scoutUser.uid,
        content: `  ${xssScoutContent}  `,
        senderRole: 'parent',
        status: 'approved',
        approved: true,
        maliciousField: 'should-not-persist',
      },
      scoutSignIn.idToken
    );
    expect(scoutSendRes.ok).toBe(true);
    const scoutMsgId = scoutSendRes.body?.result?.messageId;
    expect(scoutMsgId).toBeTruthy();

    const scoutMsgDoc = await getFirestoreDoc('messages', scoutMsgId);
    expect(scoutMsgDoc.exists).toBe(true);
    expect(scoutMsgDoc.data.senderRole).toBe('scout');
    expect(scoutMsgDoc.data.senderId).toBe(seeded.scoutUser.uid);
    expect(scoutMsgDoc.data.status).toBe('pending');
    expect(scoutMsgDoc.data.content).toBe(xssScoutContent);
    expect(scoutMsgDoc.data.guardianUid).toBe(seeded.parentUser.uid);
    expect(scoutMsgDoc.data.athleteUid).toBe(seeded.athleteUser.uid);
    expect(scoutMsgDoc.data.maliciousField).toBeUndefined();

    const mailAfterScoutSend = await listRootFirestoreDocs('mail');
    const scoutMailDoc = mailAfterScoutSend.find(
      (docObj) =>
        docObj.data?.to === CREDENTIALS.parent.email &&
        String(docObj.data?.message?.html || '').includes('&lt;script&gt;alert(1)&lt;/script&gt;')
    );
    expect(scoutMailDoc, 'Expected sendMessage mail doc to escape <script> payload').toBeTruthy();
    expect(scoutMailDoc.data.message.html).not.toContain('<script>');

    // Athlete reply forced to draft
    const athleteReplyRes = await invokeCallable(
      'sendMessage',
      {
        appId: APP_ID,
        athleteId: 'player-athlete-1',
        scoutId: seeded.scoutUser.uid,
        content: 'Thank you Coach! <img src=x onerror=alert(1)>',
        senderRole: 'athlete',
        status: 'approved',
      },
      athleteSignIn.idToken
    );
    expect(athleteReplyRes.ok).toBe(true);
    const athleteMsgId = athleteReplyRes.body?.result?.messageId;
    const athleteMsgDoc = await getFirestoreDoc('messages', athleteMsgId);
    expect(athleteMsgDoc.data.senderRole).toBe('athlete');
    expect(athleteMsgDoc.data.status).toBe('draft');

    // 4d. Exceeding 30 messages/hour -> RESOURCE_EXHAUSTED (seeded deterministically)
    await setRootFirestoreDoc(`_rateLimits/sendMessage_${seeded.scoutUser.uid}`, {
      uid: seeded.scoutUser.uid,
      timestamps: Array.from({ length: 30 }, (_, idx) => now - idx * 1000),
      updatedAt: now,
    });
    const sendRateLimitedRes = await invokeCallable(
      'sendMessage',
      {
        appId: APP_ID,
        athleteId: 'player-athlete-1',
        scoutId: seeded.scoutUser.uid,
        content: 'Message 31 should be rate-limited',
        senderRole: 'scout',
      },
      scoutSignIn.idToken
    );
    expect(sendRateLimitedRes.ok).toBe(false);
    expect(sendRateLimitedRes.body?.error?.status).toBe('RESOURCE_EXHAUSTED');

    // 5. moderateMessage: Athlete, Scout, unrelated outsider, and unverified guardianEmail rejected; Parent & verified guardianEmail succeed; HTML escaped in scout mail doc
    const unverifiedGuardianEmail = 'unverified.guardian@test.com';
    await setFirestoreDoc('players', 'player-unverified-guard', {
      name: '<b>XSS Athlete</b>\r\nBcc: evil@attacker.com',
      primaryPos: 'DB',
      gradYear: 2029,
      guardianUid: 'uid-real-guardian',
      hasGuardianEmail: true,
      isHidden: false,
    });
    await setPlayerPiiDoc('player-unverified-guard', {
      guardianUid: 'uid-real-guardian',
      guardianEmail: unverifiedGuardianEmail,
    });
    await setFirestoreDoc('messages', 'msg-unverified-guard', {
      threadId: `${seeded.scoutUser.uid}_player-unverified-guard`,
      athleteId: 'player-unverified-guard',
      athleteName: '<b>XSS Athlete</b>\r\nBcc: evil@attacker.com',
      scoutId: seeded.scoutUser.uid,
      guardianUid: 'uid-real-guardian',
      guardianEmail: unverifiedGuardianEmail,
      senderRole: 'athlete',
      senderId: 'uid-some-athlete',
      content: 'Approve me <script>alert(2)</script>',
      status: 'draft',
      timestamp: now,
      readAt: null,
    });
    const unverifiedGuardCreds = {
      email: unverifiedGuardianEmail,
      password: 'GuardPass123!',
      name: 'Unverified Guardian Spoof',
      emailVerified: false,
    };
    await createAuthUser(unverifiedGuardCreds);
    const unverifiedGuardSignIn = await signInWithPasswordEmulator(unverifiedGuardCreds);
    expect(unverifiedGuardSignIn.ok).toBe(true);

    // 5a. Athlete, Scout, unrelated outsider -> PERMISSION_DENIED on scoutMsgId
    for (const token of [athleteSignIn.idToken, scoutSignIn.idToken, outsiderSignIn.idToken]) {
      const modDeniedRes = await invokeCallable(
        'moderateMessage',
        { appId: APP_ID, messageId: scoutMsgId, action: 'approve' },
        token
      );
      expect(modDeniedRes.ok).toBe(false);
      expect(modDeniedRes.body?.error?.status).toBe('PERMISSION_DENIED');
    }

    // Unverified email matching guardianEmail -> PERMISSION_DENIED
    const unverifiedModRes = await invokeCallable(
      'moderateMessage',
      { appId: APP_ID, messageId: 'msg-unverified-guard', action: 'approve' },
      unverifiedGuardSignIn.idToken
    );
    expect(unverifiedModRes.ok).toBe(false);
    expect(unverifiedModRes.body?.error?.status).toBe('PERMISSION_DENIED');

    // 5b. Invalid moderation action -> INVALID_ARGUMENT
    const invalidActionRes = await invokeCallable(
      'moderateMessage',
      { appId: APP_ID, messageId: scoutMsgId, action: 'force_publish' },
      parentSignIn.idToken
    );
    expect(invalidActionRes.ok).toBe(false);
    expect(invalidActionRes.body?.error?.status).toBe('INVALID_ARGUMENT');

    // 5c. Owning Parent approves scoutMsgId & athleteMsgId -> succeeds and escapes HTML in outbound scout mail doc
    const parentApproveRes = await invokeCallable(
      'moderateMessage',
      { appId: APP_ID, messageId: scoutMsgId, action: 'approve' },
      parentSignIn.idToken
    );
    expect(parentApproveRes.ok).toBe(true);
    const approvedDoc = await getFirestoreDoc('messages', scoutMsgId);
    expect(approvedDoc.data.status).toBe('approved');
    expect(approvedDoc.data.moderatedBy).toBe(seeded.parentUser.uid);
    expect(typeof approvedDoc.data.moderatedAt).toBe('number');

    const parentApproveAthleteMsgRes = await invokeCallable(
      'moderateMessage',
      { appId: APP_ID, messageId: athleteMsgId, action: 'approve' },
      parentSignIn.idToken
    );
    expect(parentApproveAthleteMsgRes.ok).toBe(true);

    // Verified guardianEmail (legacy parent without matching guardianUid) can also approve + verify XSS escaping in scout mail
    const verifiedLegacyGuardEmail = 'verified.legacy.guardian@test.com';
    const verifiedLegacyGuardCreds = {
      email: verifiedLegacyGuardEmail,
      password: 'LegacyGuard123!',
      name: 'Legacy Verified Guardian',
      emailVerified: true,
    };
    await createAuthUser(verifiedLegacyGuardCreds);
    const verifiedLegacyGuardSignIn = await signInWithPasswordEmulator(verifiedLegacyGuardCreds);
    expect(verifiedLegacyGuardSignIn.ok).toBe(true);

    await setFirestoreDoc('messages', 'msg-xss-athlete-reply', {
      threadId: `${seeded.scoutUser.uid}_player-xss-test`,
      athleteId: 'player-unverified-guard',
      athleteName: '<script>evilName()</script>\r\nBcc: evil@attacker.com',
      scoutId: seeded.scoutUser.uid,
      guardianEmail: verifiedLegacyGuardEmail,
      senderRole: 'athlete',
      senderId: 'uid-xss-athlete',
      content: 'Hello <script>alert(99)</script>',
      status: 'draft',
      timestamp: now,
      readAt: null,
    });

    const verifiedGuardApproveRes = await invokeCallable(
      'moderateMessage',
      { appId: APP_ID, messageId: 'msg-xss-athlete-reply', action: 'approve' },
      verifiedLegacyGuardSignIn.idToken
    );
    expect(verifiedGuardApproveRes.ok).toBe(true);

    const mailAfterModerate = await listRootFirestoreDocs('mail');
    const scoutNotificationDoc = mailAfterModerate.find(
      (docObj) =>
        docObj.data?.to === CREDENTIALS.scout.email &&
        String(docObj.data?.message?.html || '').includes('&lt;script&gt;evilName()&lt;/script&gt;')
    );
    expect(scoutNotificationDoc, 'Expected moderateMessage scout mail to escape HTML').toBeTruthy();
    expect(scoutNotificationDoc.data.message.html).toContain('&lt;script&gt;alert(99)&lt;/script&gt;');
    expect(scoutNotificationDoc.data.message.html).not.toContain('<script>');
    expect(scoutNotificationDoc.data.message.subject).not.toMatch(/[\r\n]/);

    // 5d. Owning Parent rejects a pending message -> status='rejected'
    const parentRejectRes = await invokeCallable(
      'moderateMessage',
      { appId: APP_ID, messageId: 'msg-pending-1', action: 'reject' },
      parentSignIn.idToken
    );
    expect(parentRejectRes.ok).toBe(true);
    const rejectedDoc = await getFirestoreDoc('messages', 'msg-pending-1');
    expect(rejectedDoc.data.status).toBe('rejected');
    expect(rejectedDoc.data.moderatedBy).toBe(seeded.parentUser.uid);

    // 5e. Allowlisted Admin rejects a pending message -> status='rejected' + moderatedBy = adminUid
    await setFirestoreDoc('messages', 'msg-admin-mod-test', {
      threadId: `${seeded.scoutUser.uid}_player-athlete-1`,
      athleteId: 'player-athlete-1',
      scoutId: seeded.scoutUser.uid,
      guardianUid: seeded.parentUser.uid,
      guardianEmail: CREDENTIALS.parent.email,
      senderRole: 'scout',
      senderId: seeded.scoutUser.uid,
      content: 'Pending message for admin moderation test',
      status: 'pending',
      timestamp: now,
      readAt: null,
    });

    const adminRejectRes = await invokeCallable(
      'moderateMessage',
      { appId: APP_ID, messageId: 'msg-admin-mod-test', action: 'reject' },
      adminSignIn.idToken
    );
    expect(adminRejectRes.ok).toBe(true);
    const adminRejectedDoc = await getFirestoreDoc('messages', 'msg-admin-mod-test');
    expect(adminRejectedDoc.data.status).toBe('rejected');
    expect(adminRejectedDoc.data.moderatedBy).toBe(seeded.adminUser.uid);
    
    // 6. markMessageRead: strict recipient-only auth (blocks outsider, sender spoofing read receipt, and unverified email impersonator; allows intended recipient only)
    // 6a. Unrelated outsider -> PERMISSION_DENIED, readAt remains null
    const outsiderReadRes = await invokeCallable(
      'markMessageRead',
      { appId: APP_ID, messageId: scoutMsgId },
      outsiderSignIn.idToken
    );
    expect(outsiderReadRes.ok).toBe(false);
    expect(outsiderReadRes.body?.error?.status).toBe('PERMISSION_DENIED');

    // 6b. Scout cannot spoof read receipt on their OWN scout-sent message -> PERMISSION_DENIED
    const scoutSelfReadRes = await invokeCallable(
      'markMessageRead',
      { appId: APP_ID, messageId: scoutMsgId },
      scoutSignIn.idToken
    );
    expect(scoutSelfReadRes.ok).toBe(false);
    expect(scoutSelfReadRes.body?.error?.status).toBe('PERMISSION_DENIED');

    const unreadCheckDoc = await getFirestoreDoc('messages', scoutMsgId);
    expect(unreadCheckDoc.data.readAt).toBeNull();

    // 6c. Unverified email impersonator matching athleteEmail -> PERMISSION_DENIED, readAt stays null
    await setFirestoreDoc('messages', 'msg-scout-to-unverified', {
      threadId: `${seeded.scoutUser.uid}_player-unverified-sender`,
      athleteId: 'player-unverified-sender',
      athleteEmail: unverifiedAthEmail,
      scoutId: seeded.scoutUser.uid,
      senderRole: 'scout',
      senderId: seeded.scoutUser.uid,
      content: 'Scout invite for unverified test',
      status: 'approved',
      timestamp: now,
      readAt: null,
    });
    const unverifiedReadRes = await invokeCallable(
      'markMessageRead',
      { appId: APP_ID, messageId: 'msg-scout-to-unverified' },
      unverifiedAthSignIn.idToken
    );
    expect(unverifiedReadRes.ok).toBe(false);
    expect(unverifiedReadRes.body?.error?.status).toBe('PERMISSION_DENIED');
    const stillUnreadDoc = await getFirestoreDoc('messages', 'msg-scout-to-unverified');
    expect(stillUnreadDoc.data.readAt).toBeNull();

    // 6d. Athlete cannot mark their OWN athlete-sent message as read -> PERMISSION_DENIED
    const athleteSelfReadRes = await invokeCallable(
      'markMessageRead',
      { appId: APP_ID, messageId: athleteMsgId },
      athleteSignIn.idToken
    );
    expect(athleteSelfReadRes.ok).toBe(false);
    expect(athleteSelfReadRes.body?.error?.status).toBe('PERMISSION_DENIED');

    // 6e. Intended recipient (linked athlete) marks scout-sent message read (read-only fields only)
    const athleteReadRes = await invokeCallable(
      'markMessageRead',
      {
        appId: APP_ID,
        messageId: scoutMsgId,
        content: 'tampered content',
        status: 'hacked',
      },
      athleteSignIn.idToken
    );
    expect(athleteReadRes.ok).toBe(true);
    const readMsgDoc = await getFirestoreDoc('messages', scoutMsgId);
    expect(typeof readMsgDoc.data.readAt).toBe('number');
    expect(readMsgDoc.data.readBy).toBe(seeded.athleteUser.uid);
    expect(readMsgDoc.data.content).toBe(xssScoutContent);
    expect(readMsgDoc.data.status).toBe('approved');

    // 6f. Intended recipient (scoutId) marks athlete-sent message read -> succeeds
    const scoutReadAthleteMsgRes = await invokeCallable(
      'markMessageRead',
      { appId: APP_ID, messageId: athleteMsgId },
      scoutSignIn.idToken
    );
    expect(scoutReadAthleteMsgRes.ok).toBe(true);
    const readAthleteMsgDoc = await getFirestoreDoc('messages', athleteMsgId);
    expect(typeof readAthleteMsgDoc.data.readAt).toBe('number');
    expect(readAthleteMsgDoc.data.readBy).toBe(seeded.scoutUser.uid);
  });

  test('Forgot Password & Password Reset: generates PASSWORD_RESET oobCode, invalidates old password, accepts new password', async ({ page }) => {
    const newPassword = 'NewAthletePass456!';

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CREDENTIALS.athlete.name).first()).toBeVisible({ timeout: 15000 });

    // Open LoginModal -> Athlete Login -> Forgot Password?
    await openLoginModal(page, 'Athlete Login');
    await page.getByRole('button', { name: /Forgot Password\?/i }).click();
    await page.locator('input[placeholder="Enter your account email"]').fill(CREDENTIALS.athlete.email);
    await page.getByRole('button', { name: /Send Reset Link/i }).click();

    // Assert confirmation UI appears
    await expect(
      page.getByText(/If an account exists for that email, a password reset link has been sent/i)
    ).toBeVisible({ timeout: 10000 });

    // Fetch generated reset code from Auth Emulator REST endpoint
    const oobCodes = await getOobCodes();
    const resetEntry = oobCodes.find(
      (entry) =>
        entry.email?.toLowerCase() === CREDENTIALS.athlete.email.toLowerCase() &&
        entry.requestType === 'PASSWORD_RESET'
    );
    expect(resetEntry, `Expected PASSWORD_RESET code for ${CREDENTIALS.athlete.email}`).toBeTruthy();
    expect(resetEntry.oobCode).toBeTruthy();

    // Complete password reset with the new password via Auth Emulator
    await confirmPasswordReset(resetEntry.oobCode, newPassword);

    // Return to LoginModal sign-in form
    await page.getByRole('button', { name: /Back to Sign In/i }).click();

    // Assert logging in with the OLD password FAILS
    await page.locator('input[placeholder="Enter email"]').fill(CREDENTIALS.athlete.email);
    await page.locator('input[placeholder="Enter password"]').fill(CREDENTIALS.athlete.password);
    await page.getByRole('button', { name: /Authenticate & Enter/i }).click();

    await expect(page.locator('.bg-rose-50')).toBeVisible({ timeout: 10000 });
    await expect(page).toHaveURL(/\/$/);

    // Assert logging in with the NEW password SUCCEEDS
    await page.locator('input[placeholder="Enter password"]').fill(newPassword);
    await page.getByRole('button', { name: /Authenticate & Enter/i }).click();

    await expect(page).toHaveURL(/\/athlete$/, { timeout: 10000 });
    await dismissTutorialIfOpen(page);
    await expect(page.getByRole('heading', { name: /Athlete Locker Room/i })).toBeVisible();
  });

  test('Pass 3 Zero Permission-Denied Regression: logged-out visitors and approved scouts browse public pages with zero Firestore permission-denied console errors', async ({ page }) => {
    const permissionErrors = [];
    page.on('console', (msg) => {
      const text = msg.text();
      if (/permission-denied|Missing or insufficient permissions/i.test(text)) {
        permissionErrors.push(text);
      }
    });

    // 1. Logged-out visitor browsing public pages
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CREDENTIALS.athlete.name).first()).toBeVisible({ timeout: 15000 });

    await page.goto('/player/player-athlete-1', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CREDENTIALS.athlete.name).first()).toBeVisible({ timeout: 10000 });

    await page.goto('/colleges', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Keiser University').first()).toBeVisible({ timeout: 10000 });

    expect(permissionErrors, `Unexpected guest permission-denied errors: ${permissionErrors.join(' | ')}`).toEqual([]);

    // 2. Approved scout browsing Scout Portal & athlete profile
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await loginViaModal(page, {
      roleMenuLabel: 'College Scout Login',
      email: CREDENTIALS.scout.email,
      password: CREDENTIALS.scout.password,
    });
    await expect(page).toHaveURL(/\/scout(\?.*)?$/);
    await dismissTutorialIfOpen(page);
    await expect(page.getByText(/Scout Portal: Keiser University/i)).toBeVisible();

    await page.goto('/player/player-athlete-1', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CREDENTIALS.athlete.name).first()).toBeVisible({ timeout: 10000 });

    expect(permissionErrors, `Unexpected scout permission-denied errors: ${permissionErrors.join(' | ')}`).toEqual([]);
  });

  test('Pass 4 Cloud Functions Hardening: preview privacy, moderateMessage idempotency, per-athlete lockout, markMessageRead scout check, and bucket-scoped image proxy', async () => {
    const athleteSignIn = await signInWithPasswordEmulator(CREDENTIALS.athlete);
    const scoutSignIn = await signInWithPasswordEmulator(CREDENTIALS.scout);
    const parentSignIn = await signInWithPasswordEmulator(CREDENTIALS.parent);
    expect(athleteSignIn.ok).toBe(true);
    expect(scoutSignIn.ok).toBe(true);
    expect(parentSignIn.ok).toBe(true);

    // 1. sendMessage with draft/pending MUST NOT leak raw message content into threads.lastMessagePreview
    const secretDraftText = 'PRIVATE_UNAPPROVED_DRAFT_BODY_9911';
    const draftRes = await invokeCallable(
      'sendMessage',
      {
        appId: APP_ID,
        athleteId: 'player-athlete-1',
        scoutId: seeded.scoutUser.uid,
        content: secretDraftText,
        senderRole: 'athlete',
      },
      athleteSignIn.idToken
    );
    expect(draftRes.ok).toBe(true);
    const draftMsgId = draftRes.body?.result?.messageId;
    expect(draftMsgId).toBeTruthy();

    const threadDocAfterDraft = await getFirestoreDoc(
      'threads',
      `${seeded.scoutUser.uid}_player-athlete-1`
    );
    expect(threadDocAfterDraft.data.lastMessagePreview).not.toContain(secretDraftText);
    expect(threadDocAfterDraft.data.lastMessagePreview).toMatch(/Pending parent approval/i);

    // 2. markMessageRead rejects scout attempting to mark a draft message as read
    const draftReadByScout = await invokeCallable(
      'markMessageRead',
      { appId: APP_ID, messageId: draftMsgId },
      scoutSignIn.idToken
    );
    expect(draftReadByScout.ok).toBe(false);
    expect(draftReadByScout.body?.error?.status).toBe('PERMISSION_DENIED');

    // 2b. markMessageRead rejects pending & rejected scout messages without mutating readAt,
    //     and succeeds for an approved scout message
    const baseScoutMsg = {
      threadId: `${seeded.scoutUser.uid}_player-athlete-1`,
      athleteId: 'player-athlete-1',
      athleteUid: seeded.athleteUser.uid,
      athleteEmail: CREDENTIALS.athlete.email,
      guardianUid: seeded.parentUser.uid,
      guardianEmail: CREDENTIALS.parent.email,
      scoutId: seeded.scoutUser.uid,
      senderRole: 'scout',
      senderId: seeded.scoutUser.uid,
      content: 'Camp invitation details',
      timestamp: Date.now(),
      readAt: null,
    };
    await setFirestoreDoc('messages', 'msg-scout-pending-read', { ...baseScoutMsg, status: 'pending' });
    await setFirestoreDoc('messages', 'msg-scout-rejected-read', { ...baseScoutMsg, status: 'rejected' });
    await setFirestoreDoc('messages', 'msg-scout-approved-read', { ...baseScoutMsg, status: 'approved' });

    for (const unapprovedMsgId of ['msg-scout-pending-read', 'msg-scout-rejected-read']) {
      for (const token of [athleteSignIn.idToken, parentSignIn.idToken]) {
        const res = await invokeCallable(
          'markMessageRead',
          { appId: APP_ID, messageId: unapprovedMsgId },
          token
        );
        expect(res.ok, `Expected markMessageRead on ${unapprovedMsgId} to fail`).toBe(false);
        expect(res.body?.error?.status).toBe('PERMISSION_DENIED');
      }
      const unchangedDoc = await getFirestoreDoc('messages', unapprovedMsgId);
      expect(unchangedDoc.data?.readAt).toBeNull();
    }

    const approvedScoutReadRes = await invokeCallable(
      'markMessageRead',
      { appId: APP_ID, messageId: 'msg-scout-approved-read' },
      athleteSignIn.idToken
    );
    expect(approvedScoutReadRes.ok).toBe(true);
    const approvedScoutReadDoc = await getFirestoreDoc('messages', 'msg-scout-approved-read');
    expect(typeof approvedScoutReadDoc.data?.readAt).toBe('number');
    expect(approvedScoutReadDoc.data?.readBy).toBe(seeded.athleteUser.uid);

    // 3. moderateMessage approves draft once (queues 1 mail doc) and rejects 2nd approval with FAILED_PRECONDITION
    const mailBefore = await listRootFirestoreDocs('mail');
    const firstApprove = await invokeCallable(
      'moderateMessage',
      { appId: APP_ID, messageId: draftMsgId, action: 'approve' },
      parentSignIn.idToken
    );
    expect(firstApprove.ok).toBe(true);

    const secondApprove = await invokeCallable(
      'moderateMessage',
      { appId: APP_ID, messageId: draftMsgId, action: 'approve' },
      parentSignIn.idToken
    );
    expect(secondApprove.ok).toBe(false);
    expect(secondApprove.body?.error?.status).toBe('FAILED_PRECONDITION');

    const mailAfter = await listRootFirestoreDocs('mail');
    expect(mailAfter.length - mailBefore.length).toBe(1);

    // 4. markMessageRead rejects an UNAPPROVED scout even on an approved message
    const unapprovedScoutCreds = {
      email: 'unapproved.coach@college.edu',
      password: 'ScoutPass123!',
      name: 'Pending Coach',
      emailVerified: true,
    };
    const unapprovedScoutUser = await createAuthUser(unapprovedScoutCreds);
    await setFirestoreDoc('recruiters', unapprovedScoutUser.uid, {
      name: 'Pending Coach',
      school: 'Pending U',
      email: unapprovedScoutCreds.email,
      role: 'recruiter',
      approved: false,
      createdAt: Date.now(),
    });
    await setFirestoreDoc('messages', 'msg-unapproved-scout-read', {
      threadId: `${unapprovedScoutUser.uid}_player-athlete-1`,
      athleteId: 'player-athlete-1',
      scoutId: unapprovedScoutUser.uid,
      senderRole: 'athlete',
      senderId: seeded.athleteUser.uid,
      content: 'Approved reply',
      status: 'approved',
      timestamp: Date.now(),
      readAt: null,
    });
    const unapprovedScoutSignIn = await signInWithPasswordEmulator(unapprovedScoutCreds);
    const unapprovedReadRes = await invokeCallable(
      'markMessageRead',
      { appId: APP_ID, messageId: 'msg-unapproved-scout-read' },
      unapprovedScoutSignIn.idToken
    );
    expect(unapprovedReadRes.ok).toBe(false);
    expect(unapprovedReadRes.body?.error?.status).toBe('PERMISSION_DENIED');

    // 5. linkFamilyAccount per-athlete lockout: 10 failed attempts from 10 distinct UIDs -> 11th UID gets RESOURCE_EXHAUSTED
    await setFirestoreDoc('players', 'player-distributed-brute', {
      name: 'Distributed Target',
      primaryPos: 'QB',
      gradYear: 2029,
      isHidden: false,
    });
    await setPlayerPiiDoc('player-distributed-brute', {
      accessCode: 'K7M9P2Q4W8',
    });

    for (let i = 1; i <= 10; i++) {
      const creds = {
        email: `dist.attacker.${i}@test.com`,
        password: 'AttackerPass123!',
        name: `Attacker ${i}`,
        emailVerified: true,
      };
      await createAuthUser(creds);
      const signIn = await signInWithPasswordEmulator(creds);
      const attemptRes = await invokeCallable(
        'linkFamilyAccount',
        {
          appId: APP_ID,
          athleteId: 'player-distributed-brute',
          accessCode: `BADCODE${i}`,
          role: 'athlete',
        },
        signIn.idToken
      );
      expect(attemptRes.ok).toBe(false);
      expect(attemptRes.body?.error?.status).toBe('PERMISSION_DENIED');
    }

    const eleventhCreds = {
      email: 'dist.attacker.11@test.com',
      password: 'AttackerPass123!',
      name: 'Attacker 11',
      emailVerified: true,
    };
    await createAuthUser(eleventhCreds);
    const eleventhSignIn = await signInWithPasswordEmulator(eleventhCreds);
    const lockedRes = await invokeCallable(
      'linkFamilyAccount',
      {
        appId: APP_ID,
        athleteId: 'player-distributed-brute',
        accessCode: 'K7M9P2Q4W8',
        role: 'athlete',
      },
      eleventhSignIn.idToken
    );
    expect(lockedRes.ok).toBe(false);
    expect(lockedRes.body?.error?.status).toBe('RESOURCE_EXHAUSTED');

    // 6. fetchImageAsDataUrl rejects other GCS buckets and enforces per-UID rate limiting
    const foreignBucketRes = await invokeCallable(
      'fetchImageAsDataUrl',
      { url: 'https://storage.googleapis.com/other-bucket/img.png' },
      athleteSignIn.idToken
    );
    expect(foreignBucketRes.ok).toBe(false);
    expect(foreignBucketRes.body?.error?.status).toBe('INVALID_ARGUMENT');

    const now = Date.now();
    await setRootFirestoreDoc(`_rateLimits/fetchImageAsDataUrl_${seeded.athleteUser.uid}`, {
      uid: seeded.athleteUser.uid,
      timestamps: Array.from({ length: 30 }, (_, idx) => now - idx * 1000),
      updatedAt: now,
    });
    const proxyRateLimitedRes = await invokeCallable(
      'fetchImageAsDataUrl',
      { url: 'https://storage.googleapis.com/dna-ranking-app/avatars/test.jpg' },
      athleteSignIn.idToken
    );
    expect(proxyRateLimitedRes.ok).toBe(false);
    expect(proxyRateLimitedRes.body?.error?.status).toBe('RESOURCE_EXHAUSTED');
  });

  test('Pass 4 Auth Role Integrity: sessionStorage role spoofing, non-admin Admin tab logins, and javascript: URL XSS sinks are blocked', async ({ page }) => {
    // Seed a player with a malicious javascript: hudlLink and a live camp with a javascript: registrationUrl
    await setFirestoreDoc('players', 'player-xss-test', {
      name: 'XSS Safety Test',
      primaryPos: 'WR',
      gradYear: 2028,
      city: 'Dover',
      state: 'NJ',
      dnaScore: 8.1,
      hudlLink: 'javascript:alert(1)//hudl.com/embed/video/123',
      isHidden: false,
      views: 1,
      createdAt: Date.now(),
    });
    await setFirestoreDoc('camps', 'camp-xss-test', {
      title: 'XSS Safety Camp',
      host: 'Test University',
      date: '2029-07-15',
      city: 'Succasunna',
      state: 'NJ',
      division: 'NCAA D1',
      registrationUrl: 'javascript:alert(1)',
      isDnaFeatured: false,
    });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CREDENTIALS.athlete.name).first()).toBeVisible({ timeout: 15000 });

    // 1. Spoofing sessionStorage while signed out MUST NOT grant /admin or /scout access
    await page.evaluate(() => {
      sessionStorage.setItem('dna_auth_role', 'admin');
    });
    await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('button', { name: /Athlete Entry/i })).toHaveCount(0);

    await page.evaluate(() => {
      sessionStorage.setItem('dna_auth_role', 'recruiter');
    });
    await page.goto('/scout', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText(/Scout Portal:/i)).toHaveCount(0);

    await page.evaluate(() => {
      sessionStorage.setItem('dna_auth_role', 'admin');
    });
    await page.goto('/scout', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText(/Scout Portal:/i)).toHaveCount(0);

    // 2. Malicious javascript: URLs on player profile & live camps MUST NOT render javascript: iframes or anchors
    await page.goto('/player/player-xss-test', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('XSS Safety Test').first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator('iframe[src^="javascript:"]')).toHaveCount(0);
    await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);

    const filmTabBtn = page.getByRole('button', { name: /Film/i }).first();
    if (await filmTabBtn.isVisible().catch(() => false)) {
      await filmTabBtn.click();
      await expect(page.locator('iframe[src^="javascript:"]')).toHaveCount(0);
      await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
    }

    await page.goto('/camps', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText('XSS Safety Camp').first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator('iframe[src^="javascript:"]')).toHaveCount(0);
    await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);

    // 3. Athlete attempting to sign in via Coach / Admin Login tab MUST be rejected and signed out
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await loginViaModal(page, {
      roleMenuLabel: 'Coach / Admin Login',
      email: CREDENTIALS.athlete.email,
      password: CREDENTIALS.athlete.password,
    });
    await expect(page.getByText(/Not authorized as an administrator/i)).toBeVisible({ timeout: 10000 });
    await expect(page).toHaveURL(/\/$/);
  });

  test('Public Leaderboard Preview, Backfill Auth Gate, Verification Badges, and RecruiterPortal Verified Only Filter', async ({ page }) => {
    // Seed 5 additional players (total 7 active) including a rating tie (9.1 Verified vs 9.1 Athlete Submitted) and ranks #6-#7
    const extraPlayers = [
      { id: 'player-extra-1', name: 'Avery Unverified Tie', primaryPos: 'WR', gradYear: 2027, city: 'Miami', state: 'FL', gpa: '3.80', dnaScore: 9.1, isVerified: false, isHidden: false, metrics: { sprint: '4.85s', shuttle: '4.30s' } },
      { id: 'player-extra-2', name: 'Zoe Verified Tie', primaryPos: 'QB', gradYear: 2027, city: 'Newark', state: 'NJ', gpa: '3.95', dnaScore: 9.1, isVerified: true, verifiedEvent: 'Nov 2026 Combine', isHidden: false, metrics: { sprint: '4.88s', shuttle: '4.28s' } },
      { id: 'player-extra-3', name: 'Maya Top Verified', primaryPos: 'DB', gradYear: 2026, city: 'Austin', state: 'TX', gpa: '4.00', dnaScore: 9.5, isVerified: true, verifiedEvent: 'Oct 2026 Showcase', isHidden: false, metrics: { sprint: '4.75s', shuttle: '4.18s' } },
      { id: 'player-extra-4', name: 'Sienna Rank Five', primaryPos: 'ATH', gradYear: 2028, city: 'Tampa', state: 'FL', gpa: '3.60', dnaScore: 8.4, isVerified: false, isHidden: false, metrics: { sprint: '5.01s' } },
      { id: 'player-extra-6', name: 'Rank Six Secret Prospect', primaryPos: 'LB', gradYear: 2029, city: 'Erie', state: 'PA', gpa: '3.50', dnaScore: 7.5, isVerified: false, isHidden: false, metrics: { sprint: '5.12s' } },
    ];
    for (const p of extraPlayers) {
      await setFirestoreDoc('players', p.id, p);
    }

    // 1. Verify backfillLeaderboardPreview enforces Admin auth and path-traversal protection
    const unauthBackfill = await invokeCallable('backfillLeaderboardPreview', { appId: APP_ID }, null);
    expect(unauthBackfill.ok).toBe(false);
    expect(unauthBackfill.body?.error?.status).toBe('UNAUTHENTICATED');

    const scoutSignIn = await signInWithPasswordEmulator(CREDENTIALS.scout);
    const scoutBackfill = await invokeCallable('backfillLeaderboardPreview', { appId: APP_ID }, scoutSignIn.idToken);
    expect(scoutBackfill.ok).toBe(false);
    expect(scoutBackfill.body?.error?.status).toBe('PERMISSION_DENIED');

    const adminSignIn = await signInWithPasswordEmulator(CREDENTIALS.admin);
    const badPathBackfill = await invokeCallable('backfillLeaderboardPreview', { appId: '../evil' }, adminSignIn.idToken);
    expect(badPathBackfill.ok).toBe(false);

    const okBackfill = await invokeCallable('backfillLeaderboardPreview', { appId: APP_ID }, adminSignIn.idToken);
    expect(okBackfill.ok).toBe(true);
    expect(okBackfill.body?.result?.totalActive).toBe(7);
    expect(okBackfill.body?.result?.verifiedCount).toBe(3);
    // Top Performers public preview includes strictly verified >= 6.0 athletes with public score ON (3 verified: Maya 9.5, Zoe 9.1, Taylor 8.6)
    expect(okBackfill.body?.result?.topFiveCount).toBe(3);
    expect(okBackfill.body?.result?.topPerformersCount).toBe(3);

    // 2. Logged-out Top Performers preview: real counts, strictly verified >= 6.0 rows, locked splits, zero unverified leaks
    const consoleErrors = [];
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      const url = msg.location()?.url || '';
      if (/(google\.com\/s2\/favicons|gstatic\.com\/faviconV2)/i.test(url) && /404/.test(text)) {
        return;
      }
      if (url.includes('/_vercel/insights') || /_vercel\/insights/i.test(text)) {
        return;
      }
      consoleErrors.push(url ? `${text} (${url})` : text);
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });

    const headerStats = page.getByTestId('leaderboard-header-stats');
    await expect(headerStats).toContainText('7', { timeout: 15000 });
    await expect(headerStats).toContainText('Active Athletes');
    await expect(headerStats).toContainText('3');
    await expect(headerStats).toContainText('Verified');

    const previewRows = page.getByTestId('leaderboard-preview-row');
    await expect(previewRows).toHaveCount(3);

    // Rank #1 Maya (9.5) -> #2 Zoe Verified Tie (9.1) -> #3 Taylor Athlete (8.6) — unverified athletes excluded
    await expect(previewRows.nth(0)).toContainText('Maya Top Verified');
    await expect(previewRows.nth(1)).toContainText('Zoe Verified Tie');
    await expect(previewRows.nth(2)).toContainText(CREDENTIALS.athlete.name);
    await expect(page.getByTestId('locked-metric-cell').first()).toBeVisible();

    const signupGate = page.getByTestId('leaderboard-signup-gate');
    await expect(signupGate).toBeVisible();
    await expect(signupGate).toContainText(/Create a free account to view all 7 ranked athletes/i);

    const bodyText = await page.evaluate(() => document.body.innerText || '');
    expect(bodyText).not.toContain('Avery Unverified Tie');
    expect(bodyText).not.toContain('Rank Six Secret Prospect');
    expect(bodyText).not.toContain('4.75s');

    // Clicking Rank #2 opens sanitized preview profile with Verified badge + event attribution and zero errors
    await previewRows.nth(1).click();
    await expect(page).toHaveURL(/\/player\/player-extra-2$/);
    await expect(page.getByRole('heading', { name: 'Zoe Verified Tie' })).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('verification-badge-verified').first()).toContainText('Nov 2026 Combine');
    await expect(page.getByText(/Verified Metrics & Contact Locked/i)).toBeVisible();

    // 3. Log in as approved .edu Scout -> RecruiterPortal Verified Only defaults OFF, toggles ON cleanly, updates counts, shows unlocked metrics
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await loginViaModal(page, {
      roleMenuLabel: 'College Scout Login',
      email: CREDENTIALS.scout.email,
      password: CREDENTIALS.scout.password,
    });
    await expect(page).toHaveURL(/\/scout(\?.*)?$/);
    await dismissTutorialIfOpen(page);

    const verifiedToggle = page.getByTestId('recruiter-verified-only-toggle');
    await expect(verifiedToggle).toBeVisible();
    await expect(verifiedToggle).toHaveAttribute('aria-pressed', 'false');

    const filteredCount = page.getByTestId('recruiter-filtered-count');
    await expect(filteredCount).toHaveText('Showing 7 athletes (3 verified)');
    await expect(page.getByText('Avery Unverified Tie').first()).toBeVisible();
    await expect(page.getByText('Rank Six Secret Prospect').first()).toBeVisible();

    // Toggle Verified Only ON -> hides Athlete Submitted rows and updates count
    await verifiedToggle.click();
    await expect(verifiedToggle).toHaveAttribute('aria-pressed', 'true');
    await expect(filteredCount).toHaveText('Showing 3 verified athletes');
    await expect(page.getByText('Zoe Verified Tie').first()).toBeVisible();
    await expect(page.getByText('Avery Unverified Tie')).toHaveCount(0);
    await expect(page.getByText('Rank Six Secret Prospect')).toHaveCount(0);

    // Authenticated profile view shows unlocked combine splits cleanly
    await page.getByText('Zoe Verified Tie').first().click();
    await expect(page).toHaveURL(/\/player\/player-extra-2$/);
    await expect(page.getByText('4.88s').first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/Verified Metrics & Contact Locked/i)).toHaveCount(0);

    expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('Dedicated Signup Flow (/signup): modal CTA deep-links, Athlete & Parent self-signup (isVerified: false + playerPii isolation + auto-login), Recruiter .edu gate & pending approval, email-already-in-use recovery', async ({ page }) => {
    const consoleErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (/permission-denied|Missing or insufficient permissions/i.test(text)) {
          consoleErrors.push(text);
        }
      }
    });

    // 1. LoginModal prominent "Create Free Account" CTA routes to /signup?role=... for all 3 roles
    for (const { menuLabel, expectedRole } of [
      { menuLabel: 'Athlete Login', expectedRole: 'athlete' },
      { menuLabel: 'Parent Login', expectedRole: 'parent' },
      { menuLabel: 'College Scout Login', expectedRole: 'recruiter' },
    ]) {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await openLoginModal(page, menuLabel);
      const cta = page.getByTestId('login-modal-create-account');
      await expect(cta).toBeVisible();
      await cta.click();
      await expect(page).toHaveURL(new RegExp(`/signup\\?role=${expectedRole}`));
      await expect(page.getByTestId(`signup-role-${expectedRole}`)).toHaveAttribute('aria-selected', 'true');
    }

    // 2. Trust & clarity microcopy + password mismatch + email-already-in-use recovery prompt on /signup?role=athlete
    await page.goto('/signup?role=athlete', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('signup-trust-microcopy')).toContainText(/Athlete Submitted/i);
    await expect(page.getByTestId('signup-trust-microcopy')).toContainText(/RushLine Verified/i);

    await page.locator('#signup-full-name').fill('Duplicate Athlete');
    await page.locator('#signup-email').fill(CREDENTIALS.athlete.email);
    await page.locator('#signup-password').fill('ValidPass123!');
    await page.locator('#signup-confirm-password').fill('MismatchPass123!');
    await page.locator('#signup-state').fill('NJ');
    await page.getByTestId('signup-submit').click();
    await expect(page.getByTestId('signup-error')).toContainText(/Passwords do not match\./i);

    await page.locator('#signup-confirm-password').fill('ValidPass123!');
    await page.getByTestId('signup-submit').click();

    await expect(page.getByTestId('signup-email-in-use')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('signup-recovery-signin')).toBeVisible();
    await expect(page.getByTestId('signup-recovery-reset')).toBeVisible();

    // 3. Valid Athlete self-signup -> creates Auth user, isVerified: false, PII only in playerPii, auto-login into Athlete Portal
    const newAthleteEmail = 'maya.selfsignup@example.com';
    await page.locator('#signup-full-name').fill('Maya SelfSignup');
    await page.locator('#signup-phone').fill('555-867-5309');
    await page.locator('#signup-email').fill(newAthleteEmail);
    await page.locator('#signup-password').fill('AthleteNew123!');
    await page.locator('#signup-confirm-password').fill('AthleteNew123!');
    await page.locator('#signup-grad-year').selectOption('2028');
    await page.locator('#signup-position').selectOption('QB');
    await page.locator('#signup-state').fill('NJ');
    await page.locator('#signup-city').fill('Morristown');
    await page.locator('#signup-club').fill('DNA Flag');
    await page.locator('#signup-guardian-email').fill('maya.parent@example.com');
    await page.getByTestId('signup-submit').click();

    await expect(page).toHaveURL(/\/athlete\?welcome=1/, { timeout: 15000 });
    await expect(page.getByText(/Athlete Locker Room/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('portal-welcome-banner')).toBeVisible();
    await expect(page.getByTestId('email-verification-banner')).toBeVisible();
    await expect(page.getByTestId('resend-verification-btn')).toBeVisible();
    await expect(page.getByText(/10-Second Readiness Checklist/i).first()).toBeVisible({ timeout: 15000 });

    // Confirm Firestore records: athletes/{uid}, public players/{id} with isVerified: false & ZERO PII, private playerPii/{id} with PII
    const athletesListRes = await fetch(
      `${FIRESTORE_EMULATOR_URL}/v1/projects/${PROJECT_ID}/databases/(default)/documents/artifacts/${APP_ID}/public/data/athletes`,
      { headers: { Authorization: 'Bearer owner' } }
    );
    const athletesBody = await athletesListRes.json();
    const createdAthleteRoleDoc = (athletesBody.documents || [])
      .map((d) => {
        const data = {};
        for (const [k, v] of Object.entries(d.fields || {})) data[k] = fromFirestoreValue(v);
        return data;
      })
      .find((d) => d.email === newAthleteEmail);

    expect(createdAthleteRoleDoc).toBeTruthy();
    expect(createdAthleteRoleDoc.selfRegistered).toBe(true);
    expect(createdAthleteRoleDoc.linkedAthleteId).toBeTruthy();

    const createdPlayerId = createdAthleteRoleDoc.linkedAthleteId;
    const createdPlayerDoc = await getFirestoreDoc('players', createdPlayerId);
    expect(createdPlayerDoc.exists).toBe(true);
    expect(createdPlayerDoc.data.name).toBe('Maya SelfSignup');
    expect(createdPlayerDoc.data.isVerified).toBe(false);
    expect(createdPlayerDoc.data.athleteUid).toBe(createdAthleteRoleDoc.uid);
    for (const forbiddenKey of [
      'athleteEmail',
      'guardianEmail',
      'parentEmail',
      'email',
      'athletePhone',
      'guardianPhone',
      'accessCode',
      'guardianName',
      'familyAddress',
    ]) {
      expect(createdPlayerDoc.data).not.toHaveProperty(forbiddenKey);
    }

    const createdPiiDoc = await getPlayerPiiDoc(createdPlayerId);
    expect(createdPiiDoc.exists).toBe(true);
    expect(createdPiiDoc.data.athleteEmail).toBe(newAthleteEmail);
    expect(createdPiiDoc.data.guardianEmail).toBe('maya.parent@example.com');
    expect(createdPiiDoc.data.athletePhone).toBe('555-867-5309');
    expect(createdPiiDoc.data.accessCode).toMatch(/^[A-Z0-9]{10}$/);

    // Verify Firebase sendEmailVerification generated a VERIFY_EMAIL oobCode
    const oobCodes = await getOobCodes();
    expect(
      oobCodes.some((c) => c.email === newAthleteEmail && c.requestType === 'VERIFY_EMAIL')
    ).toBe(true);

    // Verify cross-role duplicate prevention: existing athlete UID calling registerSelfSignupProfile as 'parent' returns existing athleteId without creating duplicate profile
    const athleteAuth = await signInWithPasswordEmulator({
      email: newAthleteEmail,
      password: 'AthleteNew123!',
    });
    const crossRoleRes = await invokeCallable(
      'registerSelfSignupProfile',
      {
        appId: APP_ID,
        role: 'parent',
        fullName: 'Duplicate Attempt',
        athleteName: 'Duplicate Athlete',
        gradYear: 2029,
        primaryPos: 'WR',
        state: 'NJ',
      },
      athleteAuth.idToken
    );
    expect(crossRoleRes.ok).toBe(true);
    expect(crossRoleRes.body?.result?.alreadyRegistered).toBe(true);
    expect(crossRoleRes.body?.result?.athleteId).toBe(createdPlayerId);

    // Sign out before testing Parent & Recruiter signups
    await logoutViaNavbar(page);

    // 4. Valid Parent self-signup on /signup?role=parent -> lands directly in Parent Dashboard
    const newParentEmail = 'jordan.parent@example.com';
    await page.goto('/signup?role=parent', { waitUntil: 'domcontentloaded' });
    await page.locator('#signup-full-name').fill('Jordan Parent');
    await page.locator('#signup-athlete-name').fill('Chloe ParentSignup');
    await page.locator('#signup-email').fill(newParentEmail);
    await page.locator('#signup-password').fill('ParentNew123!');
    await page.locator('#signup-confirm-password').fill('ParentNew123!');
    await page.locator('#signup-grad-year').selectOption('2029');
    await page.locator('#signup-position').selectOption('WR');
    await page.locator('#signup-state').fill('FL');
    await page.locator('#signup-parent-phone').fill('555-222-3333');
    await page.getByTestId('signup-submit').click();

    await expect(page).toHaveURL(/\/parent\?welcome=1/, { timeout: 15000 });
    await expect(page.getByText(/Family Inbox/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('portal-welcome-banner')).toBeVisible();

    await logoutViaNavbar(page);

    // 5. Recruiter signup: non-.edu blocked inline; valid .edu persists title, lands on /scout with Pending Admin Approval banner & zero permission-denied errors
    await page.goto('/signup?role=recruiter', { waitUntil: 'domcontentloaded' });
    await page.locator('#signup-coach-name').fill('Coach Pending');
    await page.locator('#signup-coach-title').fill('Recruiting Coordinator');
    await page.locator('#signup-email').fill('coach.blocked@gmail.com');
    await page.locator('#signup-password').fill('CoachPass123!');
    await page.locator('#signup-confirm-password').fill('CoachPass123!');
    await page.locator('#signup-college-select').selectOption({ index: 1 });
    await page.getByTestId('signup-submit').click();
    await expect(page.getByTestId('signup-error')).toContainText(/valid \.edu university email/i);

    await page.locator('#signup-email').fill('coach.pending@keiser.edu');
    await page.getByTestId('signup-submit').click();
    await expect(page).toHaveURL(/\/scout(\?.*)?$/, { timeout: 15000 });
    await expect(page.getByTestId('scout-pending-approval')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('[data-tour="scout-search"]')).toHaveCount(0);

    // Verify recruiter title persisted and recruiter UID cannot call registerSelfSignupProfile
    const pendingCoachAuth = await signInWithPasswordEmulator({
      email: 'coach.pending@keiser.edu',
      password: 'CoachPass123!',
    });
    const pendingRecruiterDoc = await getFirestoreDoc('recruiters', pendingCoachAuth.body.localId);
    expect(pendingRecruiterDoc.exists).toBe(true);
    expect(pendingRecruiterDoc.data.title).toBe('Recruiting Coordinator');
    expect(pendingRecruiterDoc.data.approved).toBe(false);

    const recruiterSelfSignupRes = await invokeCallable(
      'registerSelfSignupProfile',
      {
        appId: APP_ID,
        role: 'athlete',
        fullName: 'Coach Pretending',
        gradYear: 2028,
        primaryPos: 'QB',
        state: 'FL',
      },
      pendingCoachAuth.idToken
    );
    expect(recruiterSelfSignupRes.ok).toBe(false);
    expect(recruiterSelfSignupRes.body?.error?.status).toBe('FAILED_PRECONDITION');

    expect(consoleErrors, `Unexpected permission-denied console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('Mobile (390x844) Danger Zone Account Deletion: in-app modal, Cancel guard, inline re-auth on requires-recent-login, zero native dialogs', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    const nativeDialogs = [];
    const pageErrors = [];
    const consoleErrors = [];
    page.on('dialog', async (dialog) => {
      nativeDialogs.push(`${dialog.type()}: ${dialog.message()}`);
      await dialog.dismiss();
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        if (
          !text.includes('_vercel/insights') &&
          !text.includes('faviconV2') &&
          !text.includes('s2/favicons') &&
          !text.includes('CREDENTIAL_TOO_OLD_LOGIN_AGAIN') &&
          !text.includes('INVALID_LOGIN_CREDENTIALS') &&
          !text.includes('INVALID_PASSWORD') &&
          !text.includes('Failed to load resource: the server responded with a status of 400')
        ) {
          consoleErrors.push(text);
        }
      }
    });

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CREDENTIALS.disposable.name).first()).toBeVisible({ timeout: 15000 });

    await loginViaModal(page, {
      roleMenuLabel: 'Athlete Login',
      email: CREDENTIALS.disposable.email,
      password: CREDENTIALS.disposable.password,
    });
    await expect(page).toHaveURL(/\/athlete$/, { timeout: 15000 });
    await dismissTutorialIfOpen(page);

    // Navigate to Account Settings via mobile menu
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await page.getByRole('button', { name: /Account Settings/i }).click();
    await expect(page).toHaveURL(/\/account$/, { timeout: 10000 });

    const dangerSection = page.getByTestId('danger-zone-section');
    await expect(dangerSection).toBeVisible({ timeout: 10000 });

    // Assert zero horizontal overflow on mobile /account
    const pageOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(pageOverflow.scrollWidth).toBeLessThanOrEqual(pageOverflow.innerWidth + 1);

    // 1. Open modal -> confirm button disabled until DELETE typed -> Cancel closes with zero deletion
    const deleteCompleteBtn = page.getByTestId('delete-complete-account-button');
    await deleteCompleteBtn.scrollIntoViewIfNeeded();
    await deleteCompleteBtn.click();

    const modal = page.getByTestId('delete-account-modal');
    await expect(modal).toBeVisible();
    await expect(modal).toHaveAttribute('role', 'dialog');
    await expect(modal).toHaveAttribute('aria-modal', 'true');

    // Assert zero horizontal overflow while modal is open at 390x844
    const modalOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(modalOverflow.scrollWidth).toBeLessThanOrEqual(modalOverflow.innerWidth + 1);

    const confirmInput = page.getByTestId('delete-account-confirm-input');
    const submitBtn = page.getByTestId('delete-account-submit-button');
    const cancelBtn = page.getByTestId('delete-account-cancel-button');

    await expect(submitBtn).toBeDisabled();
    await confirmInput.fill('DEL');
    await expect(submitBtn).toBeDisabled();
    await confirmInput.fill('DELETE');
    await expect(submitBtn).toBeEnabled();

    await cancelBtn.click();
    await expect(modal).toBeHidden();
    await expect(page).toHaveURL(/\/account$/);

    // Verify Cancel did NOT delete profile or Auth account
    const playerAfterCancel = await getFirestoreDoc('players', 'player-disposable');
    expect(playerAfterCancel.exists).toBe(true);

    // 2. Escape key closes modal cleanly
    await deleteCompleteBtn.click();
    await expect(modal).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();

    // 3. Simulate auth/requires-recent-login once on accounts:delete -> inline re-auth inside modal (no popups)
    let interceptedDeleteOnce = false;
    await page.route('**/accounts:delete**', async (route) => {
      if (!interceptedDeleteOnce) {
        interceptedDeleteOnce = true;
        await route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({
            error: {
              code: 400,
              message: 'CREDENTIAL_TOO_OLD_LOGIN_AGAIN',
              errors: [{ message: 'CREDENTIAL_TOO_OLD_LOGIN_AGAIN', domain: 'global', reason: 'invalid' }],
            },
          }),
        });
        return;
      }
      await route.continue();
    });

    await deleteCompleteBtn.click();
    await expect(modal).toBeVisible();
    await confirmInput.fill('DELETE');
    await submitBtn.click();

    // Modal should transition inline to password re-authentication (zero popups/dialogs)
    const reauthForm = page.getByTestId('delete-account-reauth-form');
    await expect(reauthForm).toBeVisible({ timeout: 10000 });
    const reauthPassword = page.getByTestId('delete-account-reauth-password');
    const reauthSubmit = page.getByTestId('delete-account-reauth-submit');

    // Wrong password shows inline error inside modal
    await reauthPassword.fill('WrongPassword999!');
    await reauthSubmit.click();
    await expect(page.getByTestId('delete-account-error')).toBeVisible({ timeout: 10000 });

    // Correct password re-authenticates, retries deletion, signs out & redirects to /
    await reauthPassword.fill(CREDENTIALS.disposable.password);
    await reauthSubmit.click();

    await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
    await expect(modal).toBeHidden();

    // Verify backend cleanup: player doc deleted and Auth login removed
    const playerAfterDelete = await getFirestoreDoc('players', 'player-disposable');
    expect(playerAfterDelete.exists).toBe(false);
    const athleteRoleAfterDelete = await getFirestoreDoc('athletes', seeded.disposableUser.uid);
    expect(athleteRoleAfterDelete.exists).toBe(false);
    const authSignIn = await signInWithPasswordEmulator(CREDENTIALS.disposable);
    expect(authSignIn.ok).toBe(false);

    expect(nativeDialogs, `Expected zero native browser dialogs, saw: ${nativeDialogs.join(' | ')}`).toEqual([]);
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('Desktop (1280x800) Scout Danger Zone Account Deletion: in-app modal, Cancel guard, direct deletion, zero native dialogs', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    const nativeDialogs = [];
    const pageErrors = [];
    page.on('dialog', async (dialog) => {
      nativeDialogs.push(`${dialog.type()}: ${dialog.message()}`);
      await dialog.dismiss();
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CREDENTIALS.athlete.name).first()).toBeVisible({ timeout: 15000 });

    await loginViaModal(page, {
      roleMenuLabel: 'College Scout Login',
      email: CREDENTIALS.scout.email,
      password: CREDENTIALS.scout.password,
    });
    await expect(page).toHaveURL(/\/scout(\?.*)?$/, { timeout: 15000 });
    await dismissTutorialIfOpen(page);

    await page.getByRole('button', { name: /^Account$/i }).click();
    await expect(page).toHaveURL(/\/account$/, { timeout: 10000 });
    await expect(page.getByTestId('danger-zone-section')).toBeVisible({ timeout: 10000 });

    const desktopOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(desktopOverflow.scrollWidth).toBeLessThanOrEqual(desktopOverflow.innerWidth + 1);

    const deleteScoutBtn = page.getByTestId('delete-scout-account-button');
    await deleteScoutBtn.scrollIntoViewIfNeeded();
    await deleteScoutBtn.click();

    const modal = page.getByTestId('delete-account-modal');
    await expect(modal).toBeVisible();
    await expect(page.getByTestId('delete-account-submit-button')).toBeDisabled();

    // Cancel preserves scout account
    await page.getByTestId('delete-account-cancel-button').click();
    await expect(modal).toBeHidden();
    const recruiterAfterCancel = await getFirestoreDoc('recruiters', seeded.scoutUser.uid);
    expect(recruiterAfterCancel.exists).toBe(true);

    // Re-open, type DELETE, submit -> deletes recruiter doc & Auth user, redirects to /
    await deleteScoutBtn.click();
    await expect(modal).toBeVisible();
    await page.getByTestId('delete-account-confirm-input').fill('DELETE');
    await expect(page.getByTestId('delete-account-submit-button')).toBeEnabled();
    await page.getByTestId('delete-account-submit-button').click();

    await expect(page).toHaveURL(/\/$/, { timeout: 15000 });

    const recruiterAfterDelete = await getFirestoreDoc('recruiters', seeded.scoutUser.uid);
    expect(recruiterAfterDelete.exists).toBe(false);
    const scoutSignIn = await signInWithPasswordEmulator(CREDENTIALS.scout);
    expect(scoutSignIn.ok).toBe(false);

    expect(nativeDialogs, `Expected zero native browser dialogs, saw: ${nativeDialogs.join(' | ')}`).toEqual([]);
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('Mobile (390x844) ProfilePage Edit Modal Permanently Delete uses in-app modal with zero native dialogs', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    const nativeDialogs = [];
    const pageErrors = [];
    page.on('dialog', async (dialog) => {
      nativeDialogs.push(`${dialog.type()}: ${dialog.message()}`);
      await dialog.dismiss();
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CREDENTIALS.disposable.name).first()).toBeVisible({ timeout: 15000 });

    await loginViaModal(page, {
      roleMenuLabel: 'Athlete Login',
      email: CREDENTIALS.disposable.email,
      password: CREDENTIALS.disposable.password,
    });
    await expect(page).toHaveURL(/\/athlete$/, { timeout: 15000 });
    await dismissTutorialIfOpen(page);

    await page.getByTestId('athlete-tab-profile').click();
    await page.getByRole('button', { name: /Customize Profile/i }).click();
    const deleteProfileBtn = page.getByRole('button', { name: /Permanently Delete/i });
    await deleteProfileBtn.scrollIntoViewIfNeeded();
    await deleteProfileBtn.click();

    const modal = page.getByTestId('delete-account-modal');
    await expect(modal).toBeVisible();
    await expect(page.getByTestId('delete-account-submit-button')).toBeDisabled();

    // Cancel closes delete modal without deleting profile
    await page.getByTestId('delete-account-cancel-button').click();
    await expect(modal).toBeHidden();
    expect((await getFirestoreDoc('players', 'player-disposable')).exists).toBe(true);

    // Re-open, type DELETE, confirm -> deletes profile and redirects cleanly without native alert
    await deleteProfileBtn.click();
    await expect(modal).toBeVisible();
    await page.getByTestId('delete-account-confirm-input').fill('DELETE');
    await page.getByTestId('delete-account-submit-button').click();

    await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
    expect((await getFirestoreDoc('players', 'player-disposable')).exists).toBe(false);

    expect(nativeDialogs, `Expected zero native browser dialogs, saw: ${nativeDialogs.join(' | ')}`).toEqual([]);
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('EventCard Tier 3 header has zero overlap on 1280x800 & 390x844 and Admin edits DNA Flag events in-place without duplicating', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // Seed a Tier 3 DNA Flag / MCYFL verified event + a non-DNA college camp
    await setFirestoreDoc('camps', 'dna-mcyfl-clinic', {
      title: 'MCYFL Charities & DNA Flag Football Spring Combine & Clinic',
      host: 'MCYFL Charities & DNA Flag Football',
      categorySlug: 'combine_showcase',
      date: '2027-06-15',
      endDate: '2027-06-16',
      city: 'Succasunna',
      state: 'NJ',
      format: '7v7',
      division: 'DNA Clinic',
      grades: 'Grades 3-12',
      cost: '$65',
      registrationUrl: 'https://www.dnaflagfootball.com/mcyfl',
      status: 'active',
      source: 'admin_manual',
      isDnaFeatured: true,
      isRushLineVerified: true,
      createdAt: Date.now() - 60000,
    });

    await setFirestoreDoc('camps', 'third-party-college-camp', {
      title: 'Independent University Prospect Day',
      host: 'Independent University',
      categorySlug: 'college_id_camp',
      date: '2027-07-20',
      city: 'Tampa',
      state: 'FL',
      format: '7v7',
      division: 'NAIA',
      grades: 'Grades 9-12',
      cost: '$75',
      registrationUrl: 'https://example.edu/camp',
      status: 'active',
      source: 'director_submission',
      isDnaFeatured: false,
      isRushLineVerified: false,
      createdAt: Date.now() - 30000,
    });

    // 1. Verify zero Tier 3 header overlap on both 1280x800 and 390x844 (logged out)
    for (const viewport of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto('/events', { waitUntil: 'domcontentloaded' });

      const dnaCard = page
        .getByTestId('event-card')
        .filter({ hasText: 'MCYFL Charities & DNA Flag Football' })
        .first();
      await expect(dnaCard).toBeVisible({ timeout: 15000 });
      await expect(dnaCard).toHaveAttribute('data-visual-tier', 'tier3');

      // Logged-out visitor must NOT see Edit Event button
      await expect(dnaCard.getByTestId('event-edit-btn')).toHaveCount(0);

      const categoryEl = dnaCard.getByTestId('event-tier3-category');
      const hostEl = dnaCard.getByTestId('event-tier3-host');
      const verifiedEl = dnaCard.getByTestId('event-verified-badge');
      const dateBlockEl = dnaCard.locator('div.absolute.top-3.left-3').first();
      const headerEl = dnaCard.locator('div.relative.w-full.overflow-hidden').first();

      await expect(categoryEl).toBeVisible();
      await expect(hostEl).toBeVisible();
      await expect(verifiedEl).toBeVisible();

      const [headerBox, dateBox, categoryBox, hostBox, verifiedBox] = await Promise.all([
        headerEl.boundingBox(),
        dateBlockEl.boundingBox(),
        categoryEl.boundingBox(),
        hostEl.boundingBox(),
        verifiedEl.boundingBox(),
      ]);

      expect(headerBox && dateBox && categoryBox && hostBox && verifiedBox).toBeTruthy();

      // Strict vertical stacking with zero collision
      expect(
        dateBox.y + dateBox.height,
        `Date block overlapped category at ${viewport.width}x${viewport.height}`
      ).toBeLessThanOrEqual(categoryBox.y + 1);
      expect(
        categoryBox.y + categoryBox.height,
        `Category overlapped host text at ${viewport.width}x${viewport.height}`
      ).toBeLessThanOrEqual(hostBox.y + 1);
      expect(
        hostBox.y + hostBox.height,
        `Host text overlapped RushLine Verified badge at ${viewport.width}x${viewport.height}`
      ).toBeLessThanOrEqual(verifiedBox.y + 1);
      expect(
        verifiedBox.y + verifiedBox.height,
        `Verified badge overflowed header bottom at ${viewport.width}x${viewport.height}`
      ).toBeLessThanOrEqual(headerBox.y + headerBox.height + 1);
    }

    // 2. Log in as Admin and edit DNA Flag event in-place from the unified /events view
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await loginViaModal(page, {
      roleMenuLabel: 'Coach / Admin Login',
      email: CREDENTIALS.admin.email,
      password: CREDENTIALS.admin.password,
    });
    await expect(page).toHaveURL(/\/admin$/, { timeout: 15000 });

    await page.goto('/events', { waitUntil: 'domcontentloaded' });
    const dnaCardAdmin = page
      .getByTestId('event-card')
      .filter({ hasText: 'MCYFL Charities & DNA Flag Football' })
      .first();
    await expect(dnaCardAdmin).toBeVisible({ timeout: 15000 });
    await expect(dnaCardAdmin.getByTestId('event-edit-btn')).toBeVisible();

    const thirdPartyCard = page
      .getByTestId('event-card')
      .filter({ hasText: 'Independent University Prospect Day' })
      .first();
    await expect(thirdPartyCard).toBeVisible();
    await expect(thirdPartyCard.getByTestId('event-edit-btn')).toHaveCount(0);

    // Open pre-populated edit modal on /events
    await dnaCardAdmin.getByTestId('event-edit-btn').click();
    const modal = page.getByTestId('submit-event-modal');
    await expect(modal).toBeVisible();
    await expect(modal.getByTestId('event-modal-title')).toHaveValue(
      'MCYFL Charities & DNA Flag Football Spring Combine & Clinic'
    );
    await expect(modal.getByTestId('event-modal-host')).toHaveValue(
      'MCYFL Charities & DNA Flag Football'
    );
    await expect(modal.getByTestId('event-modal-date')).toHaveValue('2027-06-15');
    await expect(modal.getByTestId('event-modal-end-date')).toHaveValue('2027-06-16');
    await expect(modal.getByTestId('event-modal-cost')).toHaveValue('$65');
    await expect(modal.getByTestId('event-modal-verified')).toBeChecked();

    // Update fields and save in-place
    await modal.getByTestId('event-modal-title').fill('MCYFL & DNA Flag Updated Summer Clinic');
    await modal.getByTestId('event-modal-cost').fill('$70');
    await modal.getByTestId('event-modal-format').selectOption('5v5');
    await modal.getByTestId('event-edit-save-btn').click();

    await expect(modal).toBeHidden({ timeout: 10000 });
    await expect(page.getByTestId('admin-event-saved-banner')).toContainText(
      'MCYFL & DNA Flag Updated Summer Clinic'
    );

    // Confirm existing Firestore doc was updated in-place and NO duplicate doc was created
    const campsAfterEventsEdit = await listPublicFirestoreDocs('camps');
    expect(campsAfterEventsEdit).toHaveLength(2);
    const updatedFromEvents = await getFirestoreDoc('camps', 'dna-mcyfl-clinic');
    expect(updatedFromEvents.exists).toBe(true);
    expect(updatedFromEvents.data.title).toBe('MCYFL & DNA Flag Updated Summer Clinic');
    expect(updatedFromEvents.data.cost).toBe('$70');
    expect(updatedFromEvents.data.format).toBe('5v5');

    // 3. Navigate to Admin Events Manager and edit the same DNA Flag event in-place
    await page.goto('/admin', { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: /Camps & Clinics/i }).click();
    await page.getByTestId('admin-events-tab-live').click();

    const adminRow = page
      .locator('[data-testid="admin-live-event-row"][data-event-id="dna-mcyfl-clinic"]')
      .first();
    await expect(adminRow).toBeVisible({ timeout: 10000 });
    await adminRow.getByTestId('admin-event-edit-btn').click();

    const adminForm = page.getByTestId('admin-event-form');
    await expect(adminForm.getByTestId('admin-event-title')).toHaveValue(
      'MCYFL & DNA Flag Updated Summer Clinic'
    );
    await expect(adminForm.getByTestId('admin-event-host')).toHaveValue(
      'MCYFL Charities & DNA Flag Football'
    );
    await expect(adminForm.getByTestId('admin-event-cost')).toHaveValue('$70');
    await expect(adminForm.getByTestId('admin-event-format')).toHaveValue('5v5');

    await adminForm.getByTestId('admin-event-title').fill('MCYFL & DNA Flag Final Verified Clinic');
    await adminForm.getByTestId('admin-event-grades').fill('Grades 4-12');
    await adminForm.getByTestId('admin-event-submit-btn').click();

    await expect(page.getByText(/Updated "MCYFL & DNA Flag Final Verified Clinic"/i)).toBeVisible({
      timeout: 10000,
    });

    // Confirm Firestore doc updated in-place again with zero duplicates
    const campsAfterAdminEdit = await listPublicFirestoreDocs('camps');
    expect(campsAfterAdminEdit).toHaveLength(2);
    const updatedFromAdmin = await getFirestoreDoc('camps', 'dna-mcyfl-clinic');
    expect(updatedFromAdmin.exists).toBe(true);
    expect(updatedFromAdmin.data.title).toBe('MCYFL & DNA Flag Final Verified Clinic');
    expect(updatedFromAdmin.data.grades).toBe('Grades 4-12');

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('Athlete & linked Parent submit, validate, and persist Athlete-Submitted Metrics on 1280x800 and 390x844 while Scout sees read-only Unverified badge', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // 1. Desktop (1280x800): Athlete logs in to My Profile, tests validation, submits valid metrics, reloads
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CREDENTIALS.athlete.name).first()).toBeVisible({ timeout: 15000 });

    await loginViaModal(page, {
      roleMenuLabel: 'Athlete Login',
      email: CREDENTIALS.athlete.email,
      password: CREDENTIALS.athlete.password,
    });
    await expect(page).toHaveURL(/\/athlete$/, { timeout: 15000 });
    await dismissTutorialIfOpen(page);
    await page.getByTestId('athlete-tab-profile').click();

    const selfSection = page.getByTestId('athlete-submitted-metrics-section');
    await expect(selfSection).toBeVisible({ timeout: 10000 });
    await expect(selfSection.getByTestId('self-reported-unverified-badge')).toContainText(
      /Unverified \/ Athlete Submitted/i
    );

    // Open Edit Athlete-Submitted Metrics modal
    await selfSection.getByTestId('edit-self-reported-metrics-btn').click();
    const modal = page.getByTestId('self-reported-metrics-modal');
    await expect(modal).toBeVisible();

    // Catching %, Throwing %, and Flag Pull % are locked to RushLine Verified clinics only
    await expect(modal.getByTestId('self-metric-input-catching')).toHaveCount(0);
    await expect(modal.getByTestId('self-metric-input-throwing')).toHaveCount(0);
    await expect(modal.getByTestId('self-metric-input-flag')).toHaveCount(0);
    await expect(modal.getByTestId('verified-only-skills-note')).toBeVisible();

    // Verify invalid / out-of-bounds inputs are rejected client-side
    await modal.getByTestId('self-metric-input-sprint').fill('abc');
    await modal.getByTestId('self-metric-input-broad').fill('200');
    await modal.getByTestId('self-reported-metrics-save-btn').click();
    await expect(modal.getByTestId('self-reported-form-error')).toBeVisible();
    await expect(modal.getByTestId('self-metric-error-sprint')).toBeVisible();
    await expect(modal.getByTestId('self-metric-error-broad')).toBeVisible();

    // Submit valid values; leave remaining fields blank (must save as null, never NaN)
    await modal.getByTestId('self-metric-input-sprint').fill('5.18');
    await modal.getByTestId('self-metric-input-shuttle').fill('4.68');
    await modal.getByTestId('self-metric-input-lDrill').fill('7.55');
    await modal.getByTestId('self-metric-input-mph').fill('17.6');
    await modal.getByTestId('self-metric-input-broad').fill('84');
    await modal.getByTestId('self-reported-metrics-save-btn').click();

    await expect(modal).toBeHidden({ timeout: 10000 });
    await expect(selfSection.getByTestId('self-reported-value-sprint')).toHaveText('5.18s');
    await expect(selfSection.getByTestId('self-reported-value-shuttle')).toHaveText('4.68s');
    await expect(selfSection.getByTestId('self-reported-value-mph')).toHaveText('17.6 mph');
    await expect(selfSection.getByTestId('self-reported-value-broad')).toHaveText(`7'0" (84")`);
    await expect(selfSection.getByTestId('self-reported-value-catching')).toHaveCount(0);
    await expect(selfSection.getByTestId('self-reported-value-throwing')).toHaveCount(0);
    await expect(selfSection.getByTestId('self-reported-value-flag')).toHaveCount(0);

    // Confirm Firestore doc persisted numeric values + null blanks + server timestamp without altering verified fields
    const afterDesktopSave = await getFirestoreDoc('players', 'player-athlete-1');
    expect(afterDesktopSave.data?.selfReportedMetrics?.sprint).toBe(5.18);
    expect(afterDesktopSave.data?.selfReportedMetrics?.shuttle).toBe(4.68);
    expect(afterDesktopSave.data?.selfReportedMetrics?.lDrill).toBe(7.55);
    expect(afterDesktopSave.data?.selfReportedMetrics?.mph).toBe(17.6);
    expect(afterDesktopSave.data?.selfReportedMetrics?.broad).toBe(84);
    expect(afterDesktopSave.data?.selfReportedMetrics?.tenYd).toBeNull();
    expect(afterDesktopSave.data?.selfReportedMetrics?.twentyYd).toBeNull();
    expect(afterDesktopSave.data?.selfReportedMetrics?.vertical).toBeNull();
    expect(afterDesktopSave.data?.selfReportedMetrics?.catching).toBeNull();
    expect(afterDesktopSave.data?.selfReportedMetrics?.throwing).toBeNull();
    expect(afterDesktopSave.data?.selfReportedMetrics?.flag).toBeNull();
    expect(afterDesktopSave.data?.dnaScore).toBe(8.6);
    expect(afterDesktopSave.data?.isVerified).toBe(true);
    expect(afterDesktopSave.data?.metrics?.sprint).toBe('4.92s');

    // Reload on Desktop (1280x800) and verify persisted values survive reload with zero overflow
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('athlete-tab-profile').click();
    await expect(page.getByTestId('athlete-submitted-metrics-section')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('self-reported-value-sprint')).toHaveText('5.18s');
    await expect(page.getByTestId('self-reported-value-shuttle')).toHaveText('4.68s');
    await expect(page.getByTestId('self-reported-value-lDrill')).toHaveText('7.55s');
    await expect(page.getByTestId('self-reported-value-broad')).toHaveText(`7'0" (84")`);
    await expect(page.getByTestId('self-reported-value-catching')).toHaveCount(0);

    const desktopOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(desktopOverflow.scrollWidth).toBeLessThanOrEqual(desktopOverflow.innerWidth);

    // 2. Mobile (390x844): Edit metric on mobile viewport, reload, confirm persisted & zero overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('athlete-tab-profile').click();
    const mobileSelfSection = page.getByTestId('athlete-submitted-metrics-section');
    await expect(mobileSelfSection).toBeVisible({ timeout: 15000 });
    await expect(mobileSelfSection.getByTestId('self-reported-value-sprint')).toHaveText('5.18s');

    await mobileSelfSection.getByTestId('edit-self-reported-metrics-btn').click();
    const mobileModal = page.getByTestId('self-reported-metrics-modal');
    await expect(mobileModal).toBeVisible();
    await expect(mobileModal.getByTestId('self-metric-input-catching')).toHaveCount(0);
    await expect(mobileModal.getByTestId('self-metric-input-throwing')).toHaveCount(0);
    await expect(mobileModal.getByTestId('self-metric-input-flag')).toHaveCount(0);
    await mobileModal.getByTestId('self-metric-input-sprint').fill('5.14');
    await mobileModal.getByTestId('self-metric-input-tenYd').fill('1.72');
    await mobileModal.getByTestId('self-reported-metrics-save-btn').click();
    await expect(mobileModal).toBeHidden({ timeout: 10000 });

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('athlete-tab-profile').click();
    await expect(page.getByTestId('self-reported-value-sprint')).toHaveText('5.14s', { timeout: 15000 });
    await expect(page.getByTestId('self-reported-value-tenYd')).toHaveText('1.72s');
    await expect(page.getByTestId('self-reported-value-flag')).toHaveCount(0);

    const mobileOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(mobileOverflow.scrollWidth).toBeLessThanOrEqual(mobileOverflow.innerWidth);

    // 3. Linked Parent can also edit on /player/player-athlete-1
    await page.setViewportSize({ width: 1280, height: 800 });
    await logoutViaNavbar(page);
    await loginViaModal(page, {
      roleMenuLabel: 'Parent Login',
      email: CREDENTIALS.parent.email,
      password: CREDENTIALS.parent.password,
    });
    await expect(page).toHaveURL(/\/parent$/, { timeout: 15000 });
    await dismissTutorialIfOpen(page);

    await page.goto('/player/player-athlete-1', { waitUntil: 'domcontentloaded' });
    const parentSection = page.getByTestId('athlete-submitted-metrics-section');
    await expect(parentSection).toBeVisible({ timeout: 15000 });
    await parentSection.getByTestId('edit-self-reported-metrics-btn').click();
    const parentModal = page.getByTestId('self-reported-metrics-modal');
    await expect(parentModal).toBeVisible();
    await parentModal.getByTestId('self-metric-input-vertical').fill('23.5');
    await parentModal.getByTestId('self-reported-metrics-save-btn').click();
    await expect(parentModal).toBeHidden({ timeout: 10000 });
    await expect(parentSection.getByTestId('self-reported-value-vertical')).toHaveText('23.5"');

    // 4. Approved Scout sees Athlete-Submitted Metrics as read-only (no Edit button)
    await logoutViaNavbar(page);
    await loginViaModal(page, {
      roleMenuLabel: 'College Scout Login',
      email: CREDENTIALS.scout.email,
      password: CREDENTIALS.scout.password,
    });
    await expect(page).toHaveURL(/\/scout(\?.*)?$/, { timeout: 15000 });
    await dismissTutorialIfOpen(page);

    await page.goto('/player/player-athlete-1', { waitUntil: 'domcontentloaded' });
    const scoutSection = page.getByTestId('athlete-submitted-metrics-section');
    await expect(scoutSection).toBeVisible({ timeout: 15000 });
    await expect(scoutSection.getByTestId('self-reported-unverified-badge')).toBeVisible();
    await expect(scoutSection.getByTestId('self-reported-value-sprint')).toHaveText('5.14s');
    await expect(scoutSection.getByTestId('edit-self-reported-metrics-btn')).toHaveCount(0);
    // Verified athlete's official RushLine Score (8.6) must remain unchanged and NOT show unverified score card
    await expect(page.getByTestId('profile-header-score-value')).toHaveText('8.6');
    await expect(page.getByTestId('profile-header-unverified-score-badge')).toHaveCount(0);
    await expect(scoutSection.getByTestId('self-reported-score-card')).toHaveCount(0);

    // 5. Unverified athlete (isVerified: false) submitting self-reported metrics displays hand-timed adjusted score
    await setFirestoreDoc('players', 'player-disposable', {
      name: CREDENTIALS.disposable.name,
      primaryPos: 'WR',
      gradYear: 2029,
      grade: 10,
      city: 'Dover',
      state: 'NJ',
      gpa: '3.70',
      isVerified: false,
      metrics: {},
      athleteUid: seeded.disposableUser.uid,
      isHidden: false,
      views: 2,
      createdAt: Date.now() - 86400000,
    });
    await logoutViaNavbar(page);
    await loginViaModal(page, {
      roleMenuLabel: 'Athlete Login',
      email: CREDENTIALS.disposable.email,
      password: CREDENTIALS.disposable.password,
    });
    await expect(page).toHaveURL(/\/athlete$/, { timeout: 15000 });
    await dismissTutorialIfOpen(page);
    await expect(page.getByTestId('get-recruited-ready-bar')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('athlete-tab-profile').click();

    const unverifiedSection = page.getByTestId('athlete-submitted-metrics-section');
    await expect(unverifiedSection).toBeVisible({ timeout: 10000 });
    await unverifiedSection.getByTestId('edit-self-reported-metrics-btn').click();
    const unverifiedModal = page.getByTestId('self-reported-metrics-modal');
    await expect(unverifiedModal).toBeVisible();

    // Skill percentages remain absent for unverified athletes too
    await expect(unverifiedModal.getByTestId('self-metric-input-catching')).toHaveCount(0);
    await expect(unverifiedModal.getByTestId('self-metric-input-throwing')).toHaveCount(0);
    await expect(unverifiedModal.getByTestId('self-metric-input-flag')).toHaveCount(0);

    // 8.0 laser timed anchors -> +0.20s hand-timed adjustment (Max Speed display-only) yields 6.7 (strictly lower than laser 8.0)
    await unverifiedModal.getByTestId('self-metric-input-sprint').fill('5.44');
    await unverifiedModal.getByTestId('self-metric-input-shuttle').fill('4.84');
    await unverifiedModal.getByTestId('self-metric-input-lDrill').fill('7.74');
    await unverifiedModal.getByTestId('self-metric-input-mph').fill('19.2');
    await expect(unverifiedModal.getByTestId('self-reported-modal-score-preview')).toContainText('6.7');
    await unverifiedModal.getByTestId('self-reported-metrics-save-btn').click();
    await expect(unverifiedModal).toBeHidden({ timeout: 10000 });

    await expect(unverifiedSection.getByTestId('self-reported-score-card')).toBeVisible();
    await expect(unverifiedSection.getByTestId('self-reported-score-value')).toHaveText('6.7');
    await expect(unverifiedSection.getByTestId('self-reported-hand-timed-note')).toContainText(/Hand-timed/i);
    await expect(page.getByTestId('profile-header-score-value')).toHaveText('6.7');
    await expect(page.getByTestId('profile-header-unverified-score-badge')).toContainText(/Unverified/i);

    // Tier Progress & Standing renders hand-timed score (6.7 -> Index 67.0 / Good) with Athlete Submitted badge
    const tierSection = page.getByTestId('tier-progress-section');
    await tierSection.scrollIntoViewIfNeeded();
    await expect(tierSection).toBeVisible();
    await expect(tierSection).toHaveAttribute('data-rating-source', 'self_reported');
    await expect(tierSection.getByTestId('tier-progress-current-tier')).toHaveText('Good');
    await expect(tierSection.getByTestId('tier-progress-source-badge')).toContainText(/Athlete Submitted/i);
    await expect(tierSection.getByTestId('tier-progress-score-value')).toHaveText('6.7');
    await expect(tierSection.getByTestId('tier-progress-index-value')).toContainText('Index 67.0 / 100');

    // Share Rating Card thumbnail renders hand-timed score (6.7 / Good) with Athlete Submitted badge and non-blank canvas
    const ratingCardThumb = page.getByTestId('rating-card-thumbnail');
    await ratingCardThumb.scrollIntoViewIfNeeded();
    await expect(ratingCardThumb).toBeVisible();
    await expect(ratingCardThumb).toHaveAttribute('data-rating-source', 'self_reported');
    await expect(ratingCardThumb.getByTestId('thumbnail-verification-badge')).toHaveText('Athlete Submitted');
    await expect(ratingCardThumb.getByTestId('thumbnail-rating-score')).toHaveText('6.7');
    await expect(ratingCardThumb.getByTestId('thumbnail-rating-tier')).toHaveText('Good');
    const thumbHasPixels = await ratingCardThumb
      .getByTestId('rating-card-thumbnail-canvas')
      .evaluate((canvas) => {
        const ctx = canvas.getContext('2d');
        if (!ctx) return false;
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let nonZero = 0;
        for (let i = 3; i < data.length; i += 400) {
          if (data[i] > 0) nonZero += 1;
        }
        return canvas.width === 1080 && canvas.height === 1350 && nonZero > 10;
      });
    expect(thumbHasPixels).toBe(true);

    // Reload and confirm computed unverified score persists across Profile, Tier Progress, and Share Rating Card
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByTestId('athlete-tab-profile').click();
    await expect(page.getByTestId('self-reported-score-value')).toHaveText('6.7', { timeout: 15000 });
    await expect(page.getByTestId('profile-header-score-value')).toHaveText('6.7');
    await expect(page.getByTestId('tier-progress-score-value')).toHaveText('6.7');
    await expect(page.getByTestId('thumbnail-rating-score')).toHaveText('6.7');
    await expect(page.getByTestId('thumbnail-verification-badge')).toHaveText('Athlete Submitted');
    const unverifiedDoc = await getFirestoreDoc('players', 'player-disposable');
    expect(unverifiedDoc.data?.isVerified).toBe(false);
    expect(unverifiedDoc.data?.dnaScore).toBeUndefined();

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('Pass 1 Profile Auto-Claim Banner, Connect a Parent modal, and /claim magic link + backup code (desktop 1280x800 & mobile 390x844)', async ({ page }) => {
    test.setTimeout(90000);
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const sha256 = (val) => createHash('sha256').update(String(val), 'utf8').digest('hex');
    const assertNoHorizontalOverflow = async (label) => {
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Horizontal overflow detected on ${label}: scrollWidth=${overflow.scrollWidth}, innerWidth=${overflow.innerWidth}`
      ).toBeLessThanOrEqual(overflow.innerWidth);
    };

    const autoAthEmail = 'autoclaim.athlete@test.com';
    const autoAthPass = 'AutoClaimPass123!';
    const momEmail = 'mom.invite@test.com';
    const momPass = 'MomInvitePass123!';
    const dadEmail = 'dad.backup@test.com';
    const dadPass = 'DadBackupPass123!';

    const autoAthUser = await createAuthUser({
      email: autoAthEmail,
      password: autoAthPass,
      name: 'Maya Clinic Star',
      emailVerified: true,
    });
    const momUser = await createAuthUser({
      email: momEmail,
      password: momPass,
      name: 'Mom Invite',
      emailVerified: true,
    });
    const dadUser = await createAuthUser({
      email: dadEmail,
      password: dadPass,
      name: 'Dad Backup',
      emailVerified: true,
    });

    // Seed free unverified profile currently linked to autoAthUser
    await setFirestoreDoc('players', 'player-free-autoclaim', {
      name: 'Maya Clinic Star',
      primaryPos: 'WR',
      gradYear: 2028,
      grade: 10,
      city: 'Succasunna',
      state: 'NJ',
      gpa: '3.92',
      hudlLink: 'https://www.hudl.com/video/3/777777',
      isVerified: false,
      isHidden: false,
      athleteUid: autoAthUser.uid,
      ownerUid: autoAthUser.uid,
      metrics: {},
      createdAt: Date.now() - 86400000,
    });
    await setPlayerPiiDoc('player-free-autoclaim', {
      athleteUid: autoAthUser.uid,
      ownerUid: autoAthUser.uid,
      athleteEmail: autoAthEmail,
    });
    await setFirestoreDoc('athletes', autoAthUser.uid, {
      uid: autoAthUser.uid,
      email: autoAthEmail,
      role: 'athlete',
      linkedAthleteId: 'player-free-autoclaim',
    });
    await setFirestoreDoc('families', autoAthUser.uid, {
      uid: autoAthUser.uid,
      email: autoAthEmail,
      role: 'athlete',
      linkedAthleteId: 'player-free-autoclaim',
    });

    // Seed UNCLAIMED verified clinic profile matching autoAthEmail in server-only playerPii
    await setFirestoreDoc('players', 'player-clinic-autoclaim', {
      name: 'Maya Clinic Star',
      primaryPos: 'WR',
      gradYear: 2028,
      grade: 10,
      city: 'Succasunna',
      state: 'NJ',
      isVerified: true,
      isHidden: false,
      dnaScore: 8.8,
      metrics: { sprint: '4.98s', shuttle: '4.45s', lDrill: '7.18s' },
      verifiedMetrics: { sprint: '4.98s', shuttle: '4.45s', lDrill: '7.18s' },
      parentLinkPending: true,
      hasGuardianEmail: false,
      createdAt: Date.now() - 43200000,
    });
    await setPlayerPiiDoc('player-clinic-autoclaim', {
      athleteEmail: autoAthEmail,
      parentEmail: null,
      guardianEmail: null,
    });

    // --- 1. DESKTOP (1280x800): FLOW 1 AUTO-CLAIM BANNER ---
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await loginViaModal(page, {
      roleMenuLabel: 'Athlete Login',
      email: autoAthEmail,
      password: autoAthPass,
    });
    await expect(page).toHaveURL(/\/athlete(\?.*)?$/, { timeout: 15000 });
    await dismissTutorialIfOpen(page);

    const autoClaimBanner = page.getByTestId('auto-claim-profile-banner');
    await expect(autoClaimBanner).toBeVisible({ timeout: 15000 });
    await expect(autoClaimBanner).toContainText('We found your verified RushLine combine profile');
    await expect(autoClaimBanner).toContainText('Maya Clinic Star');
    await assertNoHorizontalOverflow('desktop /athlete auto-claim banner');

    await autoClaimBanner.getByTestId('auto-claim-profile-btn').click();
    await expect(page.getByTestId('auto-claim-success-banner')).toBeVisible({ timeout: 15000 });

    // Confirm free duplicate was deleted and clinic profile upgraded with backfilled GPA & verified score intact
    const freeAfterClaim = await getFirestoreDoc('players', 'player-free-autoclaim');
    expect(freeAfterClaim.exists).toBe(false);
    const clinicAfterClaim = await getFirestoreDoc('players', 'player-clinic-autoclaim');
    expect(clinicAfterClaim.exists).toBe(true);
    expect(clinicAfterClaim.data?.athleteUid).toBe(autoAthUser.uid);
    expect(clinicAfterClaim.data?.isVerified).toBe(true);
    expect(clinicAfterClaim.data?.dnaScore).toBe(8.8);
    expect(clinicAfterClaim.data?.gpa).toBe('3.92');

    // --- 2. MOBILE (390x844): FLOW 2 "CONNECT A PARENT" MODAL ---
    await page.setViewportSize({ width: 390, height: 844 });
    const connectParentCard = page.getByTestId('connect-parent-card');
    await expect(connectParentCard).toBeVisible({ timeout: 10000 });
    await assertNoHorizontalOverflow('mobile /athlete connect-parent-card');

    await connectParentCard.getByTestId('open-connect-parent-btn').click();
    const connectModal = page.getByTestId('connect-parent-modal');
    await expect(connectModal).toBeVisible();
    await assertNoHorizontalOverflow('mobile connect-parent-modal');

    await connectModal.getByTestId('connect-parent-email-input').fill(momEmail);
    await connectModal.getByTestId('connect-parent-submit-btn').click();
    await expect(connectModal.getByTestId('connect-parent-success')).toContainText(
      'Invite sent! Your parent can tap the link in their email or enter the backup code within 72 hours.',
      { timeout: 15000 }
    );

    const createdInvites = await listPublicFirestoreDocs('profileInvites');
    expect(
      createdInvites.some(
        (inv) =>
          inv.data?.playerId === 'player-clinic-autoclaim' &&
          inv.data?.targetParentEmail === momEmail &&
          inv.data?.status === 'pending'
      )
    ).toBe(true);

    await connectModal.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(connectModal).toBeHidden();

    // Switch back to desktop to sign out cleanly
    await page.setViewportSize({ width: 1280, height: 800 });
    await logoutViaNavbar(page);

    // --- 3. FLOW 2: /claim?token=... MAGIC LINK (LOGGED-OUT -> LOGIN -> AUTO-ACCEPT -> /parent?claimed=1) ---
    const knownMagicToken = 'e2e-magic-token-pass1-xyz987654321';
    const knownMagicHash = sha256(knownMagicToken);
    await setFirestoreDoc('profileInvites', knownMagicHash, {
      playerId: 'player-clinic-autoclaim',
      athleteUid: autoAthUser.uid,
      athleteName: 'Maya Clinic Star',
      targetParentEmail: momEmail,
      tokenHash: knownMagicHash,
      fallbackCodeHash: sha256('PR-MOMS-2345'),
      status: 'pending',
      expiresAt: Date.now() + 72 * 60 * 60 * 1000,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/claim?token=${encodeURIComponent(knownMagicToken)}`, {
      waitUntil: 'domcontentloaded',
    });
    await expect(page.getByTestId('claim-logged-out-prompt')).toBeVisible({ timeout: 15000 });
    await assertNoHorizontalOverflow('mobile /claim logged-out');

    await page.getByTestId('claim-signin-btn').click();
    const emailInput = page.locator('input[placeholder="Enter email"]');
    await expect(emailInput).toBeVisible({ timeout: 10000 });
    await emailInput.fill(momEmail);
    await page.locator('input[placeholder="Enter password"]').fill(momPass);
    await page.getByRole('button', { name: /Authenticate & Enter/i }).click();

    // Login preserves returnTo=/claim?token=... -> auto-accepts -> navigates to /parent?claimed=1
    await expect(page).toHaveURL(/\/parent\?claimed=1/, { timeout: 20000 });
    await dismissTutorialIfOpen(page);
    await expect(page.getByTestId('parent-invite-claimed-toast')).toBeVisible({ timeout: 15000 });
    await assertNoHorizontalOverflow('mobile /parent?claimed=1');

    await page.setViewportSize({ width: 1280, height: 800 });
    await assertNoHorizontalOverflow('desktop /parent?claimed=1');

    const clinicAfterMom = await getFirestoreDoc('players', 'player-clinic-autoclaim');
    expect(clinicAfterMom.data?.guardianUid).toBe(momUser.uid);
    expect(clinicAfterMom.data?.parentLinkPending).toBe(false);
    expect(clinicAfterMom.data?.hasGuardianEmail).toBe(true);
    const inviteAfterMom = await getFirestoreDoc('profileInvites', knownMagicHash);
    expect(inviteAfterMom.data?.status).toBe('claimed');
    expect(inviteAfterMom.data?.claimedByUid).toBe(momUser.uid);

    // --- 4. FLOW 2: BACKUP CODE ENTRY ON /claim ---
    await logoutViaNavbar(page);
    const dadTokenHash = sha256('e2e-dad-token-pass1-abc123');
    const dadBackupCode = 'PR-DADS-5678';
    await setFirestoreDoc('profileInvites', dadTokenHash, {
      playerId: 'player-clinic-autoclaim',
      athleteUid: autoAthUser.uid,
      athleteName: 'Maya Clinic Star',
      targetParentEmail: dadEmail,
      tokenHash: dadTokenHash,
      fallbackCodeHash: sha256(dadBackupCode),
      status: 'pending',
      expiresAt: Date.now() + 72 * 60 * 60 * 1000,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    await page.goto('/claim', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('claim-logged-out-prompt')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('claim-signin-btn').click();
    await expect(page.locator('input[placeholder="Enter email"]')).toBeVisible({ timeout: 10000 });
    await page.locator('input[placeholder="Enter email"]').fill(dadEmail);
    await page.locator('input[placeholder="Enter password"]').fill(dadPass);
    await page.getByRole('button', { name: /Authenticate & Enter/i }).click();

    await expect(page).toHaveURL(/\/claim/, { timeout: 15000 });
    await page.getByTestId('claim-fallback-code-input').fill(dadBackupCode);
    await page.getByTestId('claim-fallback-code-submit').click();

    await expect(page).toHaveURL(/\/parent\?claimed=1/, { timeout: 20000 });
    await dismissTutorialIfOpen(page);
    await expect(page.getByTestId('parent-invite-claimed-toast')).toBeVisible({ timeout: 15000 });

    const clinicAfterDad = await getFirestoreDoc('players', 'player-clinic-autoclaim');
    expect(clinicAfterDad.data?.guardianUids).toEqual(
      expect.arrayContaining([momUser.uid, dadUser.uid])
    );

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('Pass 2 Flow 3: Claim This Profile modal, AdminPanel 1-click Pending Claims approval, and /claim?token=... zero-duplicate upgrade (desktop 1280x800 & mobile 390x844)', async ({ page }) => {
    test.setTimeout(90000);
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const sha256 = (val) => createHash('sha256').update(String(val), 'utf8').digest('hex');
    const assertNoHorizontalOverflow = async (label) => {
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Horizontal overflow detected on ${label}: scrollWidth=${overflow.scrollWidth}, innerWidth=${overflow.innerWidth}`
      ).toBeLessThanOrEqual(overflow.innerWidth);
    };

    const claimantEmail = 'sofia.flow3@test.com';
    const claimantPass = 'SofiaFlow3Pass123!';
    const claimantUser = await createAuthUser({
      email: claimantEmail,
      password: claimantPass,
      name: 'Sofia Flow3',
      emailVerified: true,
    });

    // Seed an unclaimed verified clinic profile with a DIFFERENT old clinic email
    await setFirestoreDoc('players', 'player-claim-flow3', {
      name: 'Sofia Flow3',
      primaryPos: 'DB',
      gradYear: 2028,
      grade: 10,
      city: 'Succasunna',
      state: 'NJ',
      isVerified: true,
      isHidden: false,
      dnaScore: 8.9,
      metrics: { sprint: '4.95s', shuttle: '4.40s', lDrill: '7.15s' },
      verifiedMetrics: { sprint: '4.95s', shuttle: '4.40s', lDrill: '7.15s' },
      createdAt: Date.now() - 86400000,
    });
    await setPlayerPiiDoc('player-claim-flow3', {
      athleteEmail: 'old.clinic.sofia@test.com',
      parentEmail: null,
      guardianEmail: null,
    });

    // Seed claimant's unverified free-signup profile (must be merged/deleted upon accepting approved invite)
    await setFirestoreDoc('players', 'player-free-flow3', {
      name: 'Sofia Flow3',
      primaryPos: 'DB',
      gradYear: 2028,
      grade: 10,
      city: 'Succasunna',
      state: 'NJ',
      gpa: '3.96',
      hudlLink: 'https://www.hudl.com/video/3/555555',
      isVerified: false,
      isHidden: false,
      athleteUid: claimantUser.uid,
      ownerUid: claimantUser.uid,
      metrics: {},
      createdAt: Date.now() - 43200000,
    });
    await setPlayerPiiDoc('player-free-flow3', {
      athleteUid: claimantUser.uid,
      ownerUid: claimantUser.uid,
      athleteEmail: claimantEmail,
    });
    await setFirestoreDoc('athletes', claimantUser.uid, {
      uid: claimantUser.uid,
      email: claimantEmail,
      role: 'athlete',
      linkedAthleteId: 'player-free-flow3',
    });
    await setFirestoreDoc('families', claimantUser.uid, {
      uid: claimantUser.uid,
      email: claimantEmail,
      role: 'athlete',
      linkedAthleteId: 'player-free-flow3',
    });

    // --- 1. MOBILE (390x844): SUBMIT "CLAIM THIS PROFILE" REQUEST FROM UNCLAIMED PROFILE ---
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/player/player-claim-flow3', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('open-request-claim-btn')).toBeVisible({ timeout: 15000 });
    await assertNoHorizontalOverflow('mobile unclaimed profile page');

    await page.getByTestId('open-request-claim-btn').click();
    const claimModal = page.getByTestId('request-profile-claim-modal');
    await expect(claimModal).toBeVisible();
    await assertNoHorizontalOverflow('mobile request-profile-claim-modal');

    await claimModal.getByTestId('request-claim-role-athlete').click();
    await claimModal.getByTestId('request-claim-name-input').fill('Sofia Flow3');
    await claimModal.getByTestId('request-claim-email-input').fill(claimantEmail);
    await claimModal
      .getByTestId('request-claim-note-input')
      .fill('Attended the Nov 29 Turkey Bowl Clinic at Horseshoe Lake');
    await claimModal.getByTestId('request-claim-submit-btn').click();

    await expect(claimModal.getByTestId('request-claim-success')).toContainText(
      "If your email matches our clinic records, you'll receive an invite right away. Otherwise, our team will review your request and follow up.",
      { timeout: 15000 }
    );
    await claimModal.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(claimModal).toBeHidden();

    // --- 2. DESKTOP (1280x800): ADMIN REVIEWS & APPROVES IN 1 CLICK ---
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await loginViaModal(page, {
      roleMenuLabel: 'Coach / Admin Login',
      email: CREDENTIALS.admin.email,
      password: CREDENTIALS.admin.password,
    });
    await expect(page).toHaveURL(/\/admin(\?.*)?$/, { timeout: 15000 });

    const claimsTab = page.getByTestId('admin-tab-claims');
    await expect(claimsTab).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('admin-tab-claims-badge')).toHaveText('1', { timeout: 15000 });
    await claimsTab.click();

    const claimsQueue = page.getByTestId('admin-pending-claims-queue');
    await expect(claimsQueue).toBeVisible();
    await expect(claimsQueue).toContainText('Sofia Flow3');
    await expect(claimsQueue).toContainText(claimantEmail);
    await expect(claimsQueue).toContainText('Nov 29 Turkey Bowl Clinic');
    await assertNoHorizontalOverflow('desktop /admin pending claims queue');

    // Approve with 1 click
    await claimsQueue.locator('[data-testid^="approve-claim-btn-"]').first().click();
    await expect(page.getByTestId('admin-claim-resolve-toast')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('admin-pending-claims-empty')).toBeVisible({ timeout: 15000 });

    // Confirm server created a single-use profile_claim invite in profileInvites
    const invitesAfterApprove = await listPublicFirestoreDocs('profileInvites');
    expect(
      invitesAfterApprove.some(
        (inv) =>
          inv.data?.playerId === 'player-claim-flow3' &&
          inv.data?.inviteType === 'profile_claim' &&
          inv.data?.targetEmail === claimantEmail &&
          inv.data?.targetRole === 'athlete' &&
          inv.data?.status === 'pending'
      )
    ).toBe(true);

    // --- 3. MOBILE (390x844) & DESKTOP: COMPLETE /claim?token=... FLOW -> ZERO DUPLICATE UPGRADE ---
    await logoutViaNavbar(page);
    const knownClaimToken = 'e2e-flow3-approved-claim-token-987654';
    const knownClaimHash = sha256(knownClaimToken);
    await setFirestoreDoc('profileInvites', knownClaimHash, {
      playerId: 'player-claim-flow3',
      athleteUid: null,
      athleteName: 'Sofia Flow3',
      targetEmail: claimantEmail,
      targetParentEmail: null,
      targetRole: 'athlete',
      inviteType: 'profile_claim',
      tokenHash: knownClaimHash,
      fallbackCodeHash: sha256('PR-SOFA-2345'),
      status: 'pending',
      expiresAt: Date.now() + 72 * 60 * 60 * 1000,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/claim?token=${encodeURIComponent(knownClaimToken)}`, {
      waitUntil: 'domcontentloaded',
    });
    await expect(page.getByTestId('claim-logged-out-prompt')).toBeVisible({ timeout: 15000 });
    await assertNoHorizontalOverflow('mobile /claim flow3 logged-out');

    await page.getByTestId('claim-signin-btn').click();
    await expect(page.locator('input[placeholder="Enter email"]')).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: 'Athlete', exact: true }).click();
    await page.locator('input[placeholder="Enter email"]').fill(claimantEmail);
    await page.locator('input[placeholder="Enter password"]').fill(claimantPass);
    await page.getByRole('button', { name: /Authenticate & Enter/i }).click();

    await expect(page).toHaveURL(/\/athlete\?claimed=1/, { timeout: 20000 });
    await dismissTutorialIfOpen(page);
    await expect(page.getByTestId('parent-invite-claimed-toast')).toBeVisible({ timeout: 15000 });
    await assertNoHorizontalOverflow('mobile /athlete?claimed=1 flow3');

    await page.setViewportSize({ width: 1280, height: 800 });
    await assertNoHorizontalOverflow('desktop /athlete?claimed=1 flow3');

    // Confirm free duplicate was deleted and clinic profile upgraded cleanly
    const freeAfter = await getFirestoreDoc('players', 'player-free-flow3');
    expect(freeAfter.exists).toBe(false);
    const clinicAfter = await getFirestoreDoc('players', 'player-claim-flow3');
    expect(clinicAfter.exists).toBe(true);
    expect(clinicAfter.data?.athleteUid).toBe(claimantUser.uid);
    expect(clinicAfter.data?.isVerified).toBe(true);
    expect(clinicAfter.data?.dnaScore).toBe(8.9);
    expect(clinicAfter.data?.gpa).toBe('3.96');

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('Pass 1 Public Score Visibility & Top Performers (6.0+): < 6.0 toggle defaults OFF, public visitor sees Baseline Recorded with no numeric score, approved .edu scout sees exact score, toggling ON persists across reload & reveals score publicly (desktop 1280x800 & mobile 390x844)', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const assertNoHorizontalOverflow = async (label) => {
      const dims = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(dims.scrollWidth, `Horizontal overflow at ${label}`).toBeLessThanOrEqual(dims.innerWidth);
    };

    // Seed a verified < 6.0 athlete (showPublicScore unset -> defaults OFF)
    const devEmail = 'baseline.athlete@test.com';
    const devPass = 'BaselinePass123!';
    const devUser = await createAuthUser({
      email: devEmail,
      password: devPass,
      name: 'Morgan Baseline',
      emailVerified: true,
    });

    await setFirestoreDoc('players', 'player-baseline-54', {
      name: 'Morgan Baseline',
      primaryPos: 'WR',
      gradYear: 2028,
      grade: 10,
      city: 'Morristown',
      state: 'NJ',
      gpa: '3.92',
      externalClub: 'Morristown HS',
      hudlLink: 'https://www.hudl.com/video/3/777777',
      dnaScore: 5.4,
      isVerified: true,
      verifiedEvent: 'Nov 2026 Combine',
      isHidden: false,
      athleteUid: devUser.uid,
      ownerUid: devUser.uid,
      metrics: {
        sprint: '5.88s',
        shuttle: '5.12s',
        lDrill: '8.20s',
      },
      verifiedMetrics: {
        sprint: '5.88s',
        shuttle: '5.12s',
        lDrill: '8.20s',
      },
      createdAt: Date.now() - 86400000,
    });
    await setPlayerPiiDoc('player-baseline-54', {
      athleteUid: devUser.uid,
      ownerUid: devUser.uid,
      athleteEmail: devEmail,
    });
    await setFirestoreDoc('athletes', devUser.uid, {
      uid: devUser.uid,
      email: devEmail,
      role: 'athlete',
      linkedAthleteId: 'player-baseline-54',
    });
    await setFirestoreDoc('families', devUser.uid, {
      uid: devUser.uid,
      email: devEmail,
      role: 'athlete',
      linkedAthleteId: 'player-baseline-54',
    });

    // Backfill public_leaderboard/preview -> confirm < 6.0 athlete is excluded from Top Performers preview
    const adminSignIn = await signInWithPasswordEmulator(CREDENTIALS.admin);
    const backfillRes = await invokeCallable('backfillLeaderboardPreview', { appId: APP_ID }, adminSignIn.idToken);
    expect(backfillRes.ok).toBe(true);
    const previewDoc = await getFirestoreDoc('public_leaderboard', 'preview');
    expect(JSON.stringify(previewDoc.data)).not.toContain('Morgan Baseline');
    expect(JSON.stringify(previewDoc.data)).not.toContain('player-baseline-54');

    // 1. Logged-out public visitor on /player/player-baseline-54 (Desktop 1280x800 & Mobile 390x844):
    //    MUST see "RushLine Verified — Baseline Recorded" + Position, Grad Year, GPA, Film — NO numeric score (5.4) or /100 index
    for (const vp of [
      { width: 1280, height: 800, label: 'desktop logged-out baseline profile' },
      { width: 390, height: 844, label: 'mobile logged-out baseline profile' },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/player/player-baseline-54', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { name: 'Morgan Baseline' })).toBeVisible({ timeout: 15000 });
      await expect(page.getByTestId('profile-public-score-hidden-badge')).toContainText(
        /RushLine Verified — Baseline Recorded/i
      );
      await expect(page.getByTestId('profile-header-score-value')).toHaveCount(0);
      await expect(page.getByText('GPA 3.92')).toBeVisible();
      await expect(page.getByText(/Class of 2028/i)).toBeVisible();
      const publicBody = await page.evaluate(() => document.body.innerText || '');
      expect(publicBody).not.toMatch(/\b5\.4\b/);
      expect(publicBody).not.toMatch(/\/100/);
      await assertNoHorizontalOverflow(vp.label);
    }

    // 2. Approved .edu Scout views RecruiterPortal (/scout) & /player/player-baseline-54:
    //    MUST always see exact score (5.4) and coach-only note
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await loginViaModal(page, {
      roleMenuLabel: 'College Scout Login',
      email: CREDENTIALS.scout.email,
      password: CREDENTIALS.scout.password,
    });
    await expect(page).toHaveURL(/\/scout(\?.*)?$/, { timeout: 15000 });
    await dismissTutorialIfOpen(page);
    await expect(page.getByText('Morgan Baseline').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('5.4').first()).toBeVisible();
    await expect(page.getByTestId('recruiter-coach-only-score-note').first()).toBeVisible();

    await page.goto('/player/player-baseline-54', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('profile-header-score-value')).toHaveText('5.4', { timeout: 15000 });
    await expect(page.getByTestId('coach-only-hidden-score-note')).toBeVisible();
    await expect(page.getByText('5.88s').first()).toBeVisible();

    // Regression guard: athlete name <h1> never crushes into vertical 1-char stack & zero horizontal overflow (desktop & mobile)
    for (const vp of [
      { width: 1280, height: 800, label: 'desktop scout view of <6.0 profile with coach-only badge' },
      { width: 390, height: 844, label: 'mobile scout view of <6.0 profile with coach-only badge' },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const nameHeading = page.getByRole('heading', { level: 1, name: 'Morgan Baseline' });
      await expect(nameHeading).toBeVisible({ timeout: 10000 });
      const box = await nameHeading.boundingBox();
      expect(box, `Expected <h1> bounding box on ${vp.label}`).not.toBeNull();
      expect(box.width, `<h1> crushed horizontally on ${vp.label}: width=${box.width}`).toBeGreaterThanOrEqual(120);
      expect(box.height, `<h1> stacked vertically on ${vp.label}: height=${box.height}`).toBeLessThanOrEqual(120);
      const clientOverflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        clientOverflow.scrollWidth,
        `Horizontal overflow on ${vp.label}: scrollWidth=${clientOverflow.scrollWidth}, clientWidth=${clientOverflow.clientWidth}`
      ).toBeLessThanOrEqual(clientOverflow.clientWidth);
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    // 3. Another athlete checks /leaderboard Top Performers (excludes < 6.0) & Athlete Directory (shows Baseline Recorded, NO 5.4)
    await logoutViaNavbar(page);
    await loginViaModal(page, {
      roleMenuLabel: 'Athlete Login',
      email: CREDENTIALS.athlete.email,
      password: CREDENTIALS.athlete.password,
    });
    await expect(page).toHaveURL(/\/athlete(\?.*)?$/, { timeout: 15000 });
    await dismissTutorialIfOpen(page);

    await page.goto('/leaderboard', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('leaderboard-section-heading')).toContainText(/Top Performers/i, { timeout: 15000 });
    await expect(page.getByText('Morgan Baseline')).toHaveCount(0);

    await page.getByTestId('public-hub-tab-directory').click();
    await expect(page.getByTestId('directory-filters')).toBeVisible();
    await page.getByTestId('directory-filter-position').selectOption('WR');
    const dirRow = page.getByTestId('directory-athlete-row').filter({ hasText: 'Morgan Baseline' }).first();
    await expect(dirRow).toBeVisible({ timeout: 10000 });
    await expect(dirRow).toContainText(/RushLine Verified — Baseline Recorded/i);
    await expect(dirRow).not.toContainText('5.4');
    await expect(dirRow.getByTestId('directory-film-indicator')).toBeVisible();
    await assertNoHorizontalOverflow('desktop leaderboard directory');

    // 4. < 6.0 Athlete logs into FamilyDashboard -> My Profile -> toggle defaults OFF -> toggle ON -> persists across reload
    await logoutViaNavbar(page);
    await loginViaModal(page, {
      roleMenuLabel: 'Athlete Login',
      email: devEmail,
      password: devPass,
    });
    await expect(page).toHaveURL(/\/athlete(\?.*)?$/, { timeout: 15000 });
    await dismissTutorialIfOpen(page);

    await page.getByTestId('athlete-tab-profile').click();
    const toggleBtn = page.getByTestId('public-score-visibility-toggle');
    await expect(toggleBtn).toBeVisible({ timeout: 15000 });
    await expect(toggleBtn).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('public-score-visibility-card')).toContainText(
      /Display RushLine Score on Public Profile/i
    );
    await assertNoHorizontalOverflow('desktop family dashboard visibility toggle');

    // Check mobile viewport (390x844) zero overflow before toggling ON
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow('mobile family dashboard visibility toggle');

    await toggleBtn.click();
    await expect(toggleBtn).toHaveAttribute('aria-checked', 'true', { timeout: 10000 });
    await expect(page.getByTestId('public-score-toggle-feedback')).toBeVisible();

    // Reload and verify persistence
    await page.reload({ waitUntil: 'domcontentloaded' });
    await dismissTutorialIfOpen(page);
    await page.getByTestId('athlete-tab-profile').click();
    await expect(page.getByTestId('public-score-visibility-toggle')).toHaveAttribute('aria-checked', 'true', {
      timeout: 15000,
    });

    // 5. Public visitor (logged out) now sees the numeric score (5.4) revealed on /player/player-baseline-54
    await logoutViaNavbar(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/player/player-baseline-54', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('profile-header-score-value')).toHaveText('5.4', { timeout: 15000 });
    await expect(page.getByTestId('profile-public-score-hidden-badge')).toHaveCount(0);
    await assertNoHorizontalOverflow('desktop public profile after toggle ON');

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow('mobile public profile after toggle ON');

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('Pass 2 Growth-First Dashboard Framing: < 6.0 athlete sees Baseline Established, +0.5 Improvement delta pill, Next Milestone hint & softened index (no /100), while 6.0+ keeps standard /100 index (desktop 1280x800 & mobile 390x844)', async ({ page }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const assertNoHorizontalOverflow = async (label) => {
      const dims = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(dims.scrollWidth, `Horizontal overflow at ${label}`).toBeLessThanOrEqual(dims.innerWidth);
    };

    // Seed a verified < 6.0 athlete with a single combine session (Baseline Established)
    const growthEmail = 'growth.athlete@test.com';
    const growthPass = 'GrowthPass123!';
    const growthUser = await createAuthUser({
      email: growthEmail,
      password: growthPass,
      name: 'Riley Growth',
      emailVerified: true,
    });

    await setFirestoreDoc('players', 'player-growth-55', {
      name: 'Riley Growth',
      primaryPos: 'WR',
      gradYear: 2028,
      grade: 10,
      city: 'Wayne',
      state: 'NJ',
      gpa: '3.85',
      dnaScore: 5.5,
      isVerified: true,
      verifiedEvent: 'Oct 2026 Combine',
      isHidden: false,
      athleteUid: growthUser.uid,
      ownerUid: growthUser.uid,
      metrics: {
        sprint: '5.88s',
        shuttle: '5.12s',
        lDrill: '8.20s',
        vertical: '17.5',
        broad: '75',
      },
      verifiedMetrics: {
        sprint: '5.88s',
        shuttle: '5.12s',
        lDrill: '8.20s',
        vertical: '17.5',
        broad: '75',
      },
      combineHistory: [
        {
          date: '2026-10-15',
          location: 'Wayne Combine',
          dnaScore: 5.5,
          metrics: { sprint: '5.88s', shuttle: '5.12s', lDrill: '8.20s' },
        },
      ],
      createdAt: Date.now() - 86400000,
    });
    await setPlayerPiiDoc('player-growth-55', {
      athleteUid: growthUser.uid,
      ownerUid: growthUser.uid,
      athleteEmail: growthEmail,
    });
    await setFirestoreDoc('athletes', growthUser.uid, {
      uid: growthUser.uid,
      email: growthEmail,
      role: 'athlete',
      linkedAthleteId: 'player-growth-55',
    });
    await setFirestoreDoc('families', growthUser.uid, {
      uid: growthUser.uid,
      email: growthEmail,
      role: 'athlete',
      linkedAthleteId: 'player-growth-55',
    });

    // 1. Log in as < 6.0 single-session athlete -> Desktop (1280x800) & Mobile (390x844)
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await loginViaModal(page, {
      roleMenuLabel: 'Athlete Login',
      email: growthEmail,
      password: growthPass,
    });
    await expect(page).toHaveURL(/\/athlete(\?.*)?$/, { timeout: 15000 });
    await dismissTutorialIfOpen(page);

    // Home tab Growth Card: Baseline Established + Next Milestone + zero /100 readout
    const growthCard = page.getByTestId('family-growth-score-card');
    await expect(growthCard).toBeVisible({ timeout: 15000 });
    await expect(growthCard.getByTestId('baseline-established-badge')).toHaveText(/Baseline Established/i);
    await expect(growthCard.getByTestId('next-milestone-callout')).toContainText(/Next Milestone:/i);
    await expect(growthCard.getByTestId('next-milestone-callout')).toContainText(/Good tier/i);
    await expect(growthCard.getByTestId('family-growth-index-label')).toHaveCount(0);
    const growthCardText = await growthCard.innerText();
    expect(growthCardText).not.toMatch(/\/\s*100/);
    await assertNoHorizontalOverflow('desktop <6.0 family home growth card');

    // My Profile tab -> TierProgressSection: Baseline Established + Next Milestone + softened index (no /100)
    await page.getByTestId('athlete-tab-profile').click();
    const tierSection = page.getByTestId('tier-progress-section');
    await tierSection.scrollIntoViewIfNeeded();
    await expect(tierSection).toBeVisible({ timeout: 15000 });
    await expect(tierSection.getByTestId('tier-baseline-established-badge')).toHaveText(/Baseline Established/i);
    await expect(tierSection.getByTestId('tier-progress-foundation-label')).toContainText(/Developing/i);
    await expect(tierSection.getByTestId('tier-next-milestone-callout')).toContainText(/Next Milestone:/i);
    await expect(tierSection.getByTestId('tier-progress-index-value')).toHaveCount(0);
    const tierText = await tierSection.innerText();
    expect(tierText).not.toMatch(/\/\s*100/);
    await assertNoHorizontalOverflow('desktop <6.0 tier progress section');

    // Mobile (390x844) overflow check on < 6.0 TierProgressSection & Home
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow('mobile <6.0 tier progress section');
    await page.getByTestId('athlete-tab-home').click();
    await expect(page.getByTestId('family-growth-score-card')).toBeVisible();
    await assertNoHorizontalOverflow('mobile <6.0 family home growth card');

    // 2. Add a second combine session (+0.5 improvement: 5.3 -> 5.8) -> verify "+0.5 Improvement" pill renders
    await setFirestoreDoc('players', 'player-growth-55', {
      name: 'Riley Growth',
      primaryPos: 'WR',
      gradYear: 2028,
      grade: 10,
      city: 'Wayne',
      state: 'NJ',
      gpa: '3.85',
      dnaScore: 5.8,
      isVerified: true,
      verifiedEvent: 'Nov 2026 Combine',
      isHidden: false,
      athleteUid: growthUser.uid,
      ownerUid: growthUser.uid,
      metrics: {
        sprint: '5.84s',
        shuttle: '5.10s',
        lDrill: '8.15s',
        vertical: '18.0',
        broad: '76',
      },
      verifiedMetrics: {
        sprint: '5.84s',
        shuttle: '5.10s',
        lDrill: '8.15s',
        vertical: '18.0',
        broad: '76',
      },
      combineHistory: [
        {
          date: '2026-10-15',
          location: 'Wayne Combine',
          dnaScore: 5.3,
          metrics: { sprint: '5.92s', shuttle: '5.18s', lDrill: '8.28s' },
        },
        {
          date: '2026-11-18',
          location: 'Nov Combine',
          dnaScore: 5.8,
          metrics: { sprint: '5.84s', shuttle: '5.10s', lDrill: '8.15s' },
        },
      ],
      createdAt: Date.now() - 86400000,
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await dismissTutorialIfOpen(page);
    await expect(page.getByTestId('score-delta-pill')).toHaveText('+0.5 Improvement', { timeout: 15000 });
    await expect(page.getByTestId('next-milestone-callout')).toContainText(/Next Milestone:/i);

    await page.getByTestId('athlete-tab-profile').click();
    await expect(page.getByTestId('tier-score-delta-pill')).toHaveText('+0.5 Improvement', { timeout: 15000 });
    await expect(page.getByTestId('tier-progress-index-value')).toHaveCount(0);

    // 3. 6.0+ athlete (Taylor Athlete, dnaScore: 8.6) STILL sees standard /100 index unchanged on desktop & mobile
    await logoutViaNavbar(page);
    await loginViaModal(page, {
      roleMenuLabel: 'Athlete Login',
      email: CREDENTIALS.athlete.email,
      password: CREDENTIALS.athlete.password,
    });
    await expect(page).toHaveURL(/\/athlete(\?.*)?$/, { timeout: 15000 });
    await dismissTutorialIfOpen(page);

    await expect(page.getByTestId('family-growth-index-label')).toContainText('Index 86.0 / 100', {
      timeout: 15000,
    });
    await expect(page.getByTestId('next-milestone-callout')).toHaveCount(0);

    await page.getByTestId('athlete-tab-profile').click();
    const aboveSixTier = page.getByTestId('tier-progress-section');
    await aboveSixTier.scrollIntoViewIfNeeded();
    await expect(aboveSixTier.getByTestId('tier-progress-score-value')).toHaveText('8.6', { timeout: 15000 });
    await expect(aboveSixTier.getByTestId('tier-progress-index-value')).toContainText('Index 86.0 / 100');
    await assertNoHorizontalOverflow('desktop 6.0+ tier progress section');

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow('mobile 6.0+ tier progress section');

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('Standalone Profile Claim Request Flow: /leaderboard link, FamilyDashboard unverified banner, /claim?mode=request auto-open, Admin athlete picker + 1-click approve, and /claim?token=... zero-duplicate upgrade (desktop 1280x800 & mobile 390x844)', async ({ page }) => {
    test.setTimeout(90000);
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const sha256 = (val) => createHash('sha256').update(String(val), 'utf8').digest('hex');
    const assertNoHorizontalOverflow = async (label) => {
      const dims = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(dims.scrollWidth, `Horizontal overflow at ${label}`).toBeLessThanOrEqual(dims.innerWidth);
    };

    const standaloneEmail = 'casey.standalone@test.com';
    const standalonePass = 'CaseyStandPass123!';
    const standaloneUser = await createAuthUser({
      email: standaloneEmail,
      password: standalonePass,
      name: 'Casey Standalone',
      emailVerified: true,
    });

    // Seed a hidden < 6.0 verified clinic profile with a different clinic email (not visible on Top Performers)
    await setFirestoreDoc('players', 'player-hidden-standalone', {
      name: 'Casey Standalone',
      primaryPos: 'WR',
      gradYear: 2029,
      grade: 9,
      city: 'Roxbury',
      state: 'NJ',
      isVerified: true,
      isHidden: true,
      dnaScore: 5.6,
      metrics: { sprint: '5.80s', shuttle: '5.05s', lDrill: '8.10s' },
      verifiedMetrics: { sprint: '5.80s', shuttle: '5.05s', lDrill: '8.10s' },
      createdAt: Date.now() - 86400000,
    });
    await setPlayerPiiDoc('player-hidden-standalone', {
      athleteEmail: 'old.roxbury.clinic@test.com',
      parentEmail: null,
      guardianEmail: null,
    });

    // Seed user's unverified free-signup profile (no automatic Flow 1 email match)
    await setFirestoreDoc('players', 'player-free-standalone', {
      name: 'Casey Standalone',
      primaryPos: 'WR',
      gradYear: 2029,
      grade: 9,
      city: 'Roxbury',
      state: 'NJ',
      gpa: '3.91',
      isVerified: false,
      isHidden: false,
      athleteUid: standaloneUser.uid,
      ownerUid: standaloneUser.uid,
      metrics: {},
      createdAt: Date.now() - 43200000,
    });
    await setPlayerPiiDoc('player-free-standalone', {
      athleteUid: standaloneUser.uid,
      ownerUid: standaloneUser.uid,
      athleteEmail: standaloneEmail,
    });
    await setFirestoreDoc('athletes', standaloneUser.uid, {
      uid: standaloneUser.uid,
      email: standaloneEmail,
      role: 'athlete',
      linkedAthleteId: 'player-free-standalone',
    });
    await setFirestoreDoc('families', standaloneUser.uid, {
      uid: standaloneUser.uid,
      email: standaloneEmail,
      role: 'athlete',
      linkedAthleteId: 'player-free-standalone',
    });

    // --- 1. /leaderboard ENTRY POINT (MOBILE 390x844 & DESKTOP 1280x800) ---
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/leaderboard', { waitUntil: 'domcontentloaded' });
    const leaderboardClaimLink = page.getByTestId('leaderboard-claim-profile-link');
    await expect(leaderboardClaimLink).toBeVisible({ timeout: 15000 });
    await expect(leaderboardClaimLink).toHaveAttribute('href', '/claim?mode=request');
    await assertNoHorizontalOverflow('mobile /leaderboard claim link');

    // Click through to /claim?mode=request -> modal auto-opens in standalone mode
    await leaderboardClaimLink.click();
    await expect(page).toHaveURL(/\/claim\?mode=request/, { timeout: 15000 });
    const claimModal = page.getByTestId('request-profile-claim-modal');
    await expect(claimModal).toBeVisible({ timeout: 15000 });
    await assertNoHorizontalOverflow('mobile /claim?mode=request modal');

    // Submit standalone claim request (Athlete Full Name + Grad Year + Email + Note)
    await claimModal.getByTestId('request-claim-athlete-name-input').fill('Casey Standalone');
    await claimModal.getByTestId('request-claim-grad-year-input').fill('2029');
    await claimModal.getByTestId('request-claim-role-athlete').click();
    await claimModal.getByTestId('request-claim-name-input').fill('Casey Standalone');
    await claimModal.getByTestId('request-claim-email-input').fill(standaloneEmail);
    await claimModal
      .getByTestId('request-claim-note-input')
      .fill('Attended Nov 29 Roxbury clinic');
    await claimModal.getByTestId('request-claim-submit-btn').click();

    await expect(claimModal.getByTestId('request-claim-success')).toContainText(
      "If your email matches our clinic records, you'll receive an invite right away. Otherwise, our team will review your request and follow up.",
      { timeout: 15000 }
    );
    await claimModal.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(claimModal).toBeHidden();
    await expect(page.getByTestId('claim-page-request-btn')).toBeVisible();
    await assertNoHorizontalOverflow('mobile /claim standalone request card');

    // --- 2. FAMILY DASHBOARD ENTRY POINT FOR UNVERIFIED ACCOUNT (NO FLOW 1 MATCH) ---
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await loginViaModal(page, {
      roleMenuLabel: 'Athlete Login',
      email: standaloneEmail,
      password: standalonePass,
    });
    await expect(page).toHaveURL(/\/athlete(\?.*)?$/, { timeout: 15000 });
    await dismissTutorialIfOpen(page);

    const familyBanner = page.getByTestId('family-standalone-claim-banner');
    await expect(familyBanner).toBeVisible({ timeout: 15000 });
    await expect(familyBanner).toContainText(
      /Attended a DNA \/ RushLine clinic\? Request to link your verified profile\./i
    );
    await assertNoHorizontalOverflow('desktop /athlete standalone claim banner');

    await page.getByTestId('family-open-standalone-claim-btn').click();
    await expect(claimModal).toBeVisible();
    await expect(claimModal.getByTestId('request-claim-email-input')).toHaveValue(standaloneEmail);
    await claimModal.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(claimModal).toBeHidden();

    // --- 3. ADMIN SELECTS MATCHING HIDDEN ATHLETE & APPROVES IN 1 CLICK ---
    await logoutViaNavbar(page);
    await loginViaModal(page, {
      roleMenuLabel: 'Coach / Admin Login',
      email: CREDENTIALS.admin.email,
      password: CREDENTIALS.admin.password,
    });
    await expect(page).toHaveURL(/\/admin(\?.*)?$/, { timeout: 15000 });

    const claimsTab = page.getByTestId('admin-tab-claims');
    await expect(claimsTab).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('admin-tab-claims-badge')).toHaveText('1', { timeout: 15000 });
    await claimsTab.click();

    const claimsQueue = page.getByTestId('admin-pending-claims-queue');
    await expect(claimsQueue).toBeVisible();
    await expect(claimsQueue).toContainText('Casey Standalone');
    await expect(claimsQueue).toContainText('Class of 2029');
    await expect(claimsQueue).toContainText('Attended Nov 29 Roxbury clinic');

    const approveBtn = claimsQueue.locator('[data-testid^="approve-claim-btn-"]').first();
    // Approve button MUST be disabled on standalone row until an athlete is selected
    await expect(approveBtn).toBeDisabled();

    // Search & select the hidden clinic athlete
    const searchInput = claimsQueue.locator('[data-testid^="claim-athlete-search-"]').first();
    await searchInput.fill('Casey Standalone');
    const athleteSelect = claimsQueue.locator('[data-testid^="claim-athlete-select-"]').first();
    await athleteSelect.selectOption('player-hidden-standalone');
    await expect(approveBtn).toBeEnabled();
    await assertNoHorizontalOverflow('desktop /admin standalone claim picker');

    await approveBtn.click();
    await expect(page.getByTestId('admin-claim-resolve-toast')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('admin-pending-claims-empty')).toBeVisible({ timeout: 15000 });

    // Confirm server created a single-use profile_claim invite for player-hidden-standalone
    const invitesAfterApprove = await listPublicFirestoreDocs('profileInvites');
    expect(
      invitesAfterApprove.some(
        (inv) =>
          inv.data?.playerId === 'player-hidden-standalone' &&
          inv.data?.inviteType === 'profile_claim' &&
          inv.data?.targetEmail === standaloneEmail &&
          inv.data?.targetRole === 'athlete' &&
          inv.data?.status === 'pending'
      )
    ).toBe(true);

    // --- 4. CLAIM VIA /claim?token=... -> ZERO-DUPLICATE UPGRADE (MOBILE & DESKTOP) ---
    await logoutViaNavbar(page);
    const knownStandaloneToken = 'e2e-standalone-approved-claim-token-445566';
    const knownStandaloneHash = sha256(knownStandaloneToken);
    await setFirestoreDoc('profileInvites', knownStandaloneHash, {
      playerId: 'player-hidden-standalone',
      athleteUid: null,
      athleteName: 'Casey Standalone',
      targetEmail: standaloneEmail,
      targetParentEmail: null,
      targetRole: 'athlete',
      inviteType: 'profile_claim',
      tokenHash: knownStandaloneHash,
      fallbackCodeHash: sha256('PR-CASE-2345'),
      status: 'pending',
      expiresAt: Date.now() + 72 * 60 * 60 * 1000,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/claim?token=${encodeURIComponent(knownStandaloneToken)}`, {
      waitUntil: 'domcontentloaded',
    });
    await expect(page.getByTestId('claim-logged-out-prompt')).toBeVisible({ timeout: 15000 });
    await page.getByTestId('claim-signin-btn').click();
    await expect(page.locator('input[placeholder="Enter email"]')).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: 'Athlete', exact: true }).click();
    await page.locator('input[placeholder="Enter email"]').fill(standaloneEmail);
    await page.locator('input[placeholder="Enter password"]').fill(standalonePass);
    await page.getByRole('button', { name: /Authenticate & Enter/i }).click();

    await expect(page).toHaveURL(/\/athlete\?claimed=1/, { timeout: 20000 });
    await dismissTutorialIfOpen(page);
    await expect(page.getByTestId('parent-invite-claimed-toast')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('family-standalone-claim-banner')).toHaveCount(0);
    await assertNoHorizontalOverflow('mobile /athlete?claimed=1 standalone');

    await page.setViewportSize({ width: 1280, height: 800 });
    await assertNoHorizontalOverflow('desktop /athlete?claimed=1 standalone');

    const freeAfter = await getFirestoreDoc('players', 'player-free-standalone');
    expect(freeAfter.exists).toBe(false);
    const clinicAfter = await getFirestoreDoc('players', 'player-hidden-standalone');
    expect(clinicAfter.exists).toBe(true);
    expect(clinicAfter.data?.athleteUid).toBe(standaloneUser.uid);
    expect(clinicAfter.data?.isVerified).toBe(true);
    expect(clinicAfter.data?.isHidden).toBe(false);
    expect(clinicAfter.data?.dnaScore).toBe(5.6);
    expect(clinicAfter.data?.gpa).toBe('3.91');

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('Parent Portal Pass 1 4-Tab Mirror (/parent): 4 tabs, hero Edit/Public/Account links, Readiness Checklist, Visibility Status Line ON/OFF, zero duplicates & zero overflow (1280x800 & 390x844)', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        const url = msg.location()?.url || '';
        const combined = `${text} ${url}`;
        if (
          !combined.includes('_vercel/insights') &&
          !combined.includes('faviconV2') &&
          !combined.includes('s2/favicons')
        ) {
          consoleErrors.push(`${text}${url ? ` (${url})` : ''}`);
        }
      }
    });

    const assertNoHorizontalOverflow = async (label) => {
      const dims = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        dims.scrollWidth,
        `Horizontal overflow at ${label}: scrollWidth=${dims.scrollWidth}, clientWidth=${dims.clientWidth}`
      ).toBeLessThanOrEqual(dims.clientWidth);
    };

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CREDENTIALS.athlete.name).first()).toBeVisible({ timeout: 15000 });

    await loginViaModal(page, {
      roleMenuLabel: 'Parent Login',
      email: CREDENTIALS.parent.email,
      password: CREDENTIALS.parent.password,
    });
    await expect(page).toHaveURL(/\/parent(\?.*)?$/, { timeout: 15000 });
    await dismissTutorialIfOpen(page);

    // 1. Desktop (1280x800): Hero links + 4 tabs with zero duplicates
    const heroCard = page.getByTestId('parent-athlete-hero-card');
    await expect(heroCard).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('parent-edit-profile-link')).toHaveAttribute(
      'href',
      '/player/player-athlete-1'
    );
    await expect(page.getByTestId('parent-view-public-profile-link')).toHaveAttribute(
      'href',
      '/profile/player-athlete-1'
    );
    await expect(page.getByTestId('parent-account-settings-link')).toHaveAttribute(
      'href',
      '/account'
    );

    await expect(page.getByTestId('parent-primary-tabs')).toHaveCount(1);
    for (const tabId of ['home', 'profile', 'colleges', 'inbox']) {
      await expect(page.getByTestId(`parent-tab-${tabId}`)).toHaveCount(1);
      await expect(page.getByTestId(`parent-tab-${tabId}`)).toBeVisible();
    }

    // Home tab: single GrowthScoreSummaryCard + 4-step Readiness Checklist
    await expect(page.getByTestId('family-growth-score-card')).toHaveCount(1);
    const checklist = page.getByTestId('parent-readiness-checklist');
    await expect(checklist).toBeVisible();
    await expect(checklist.getByTestId('parent-readiness-step-gpa_grad')).toBeVisible();
    await expect(checklist.getByTestId('parent-readiness-step-highlight_film')).toBeVisible();
    await expect(checklist.getByTestId('parent-readiness-step-public_score_setting')).toBeVisible();
    await expect(checklist.getByTestId('parent-readiness-step-target_colleges')).toBeVisible();
    await assertNoHorizontalOverflow('desktop /parent Home');

    // 2. Player Profile tab: Visibility Status Line accurate for ON and OFF
    await page.getByTestId('parent-tab-profile').click();
    await expect(page.getByTestId('parent-panel-profile')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('family-growth-score-card')).toHaveCount(0);

    const visibilityLine = page.getByTestId('parent-visibility-status-line');
    const toggleBtn = page.getByTestId('public-score-visibility-toggle');
    await expect(toggleBtn).toBeVisible({ timeout: 15000 });
    await expect(toggleBtn).toHaveAttribute('aria-checked', 'true');
    await expect(visibilityLine).toHaveText(
      'Public visitors see: Numeric RushLine Score | Approved .edu coaches see: Full Metrics'
    );

    // Toggle OFF -> status line immediately reflects RushLine Verified — Baseline Recorded (no numeric score)
    await toggleBtn.click();
    await expect(toggleBtn).toHaveAttribute('aria-checked', 'false', { timeout: 10000 });
    await expect(visibilityLine).toHaveText(
      'Public visitors see: RushLine Verified — Baseline Recorded (no numeric score) | Approved .edu coaches see: Full Metrics'
    );

    // Toggle back ON -> restores numeric score visibility line
    await toggleBtn.click();
    await expect(toggleBtn).toHaveAttribute('aria-checked', 'true', { timeout: 10000 });
    await expect(visibilityLine).toHaveText(
      'Public visitors see: Numeric RushLine Score | Approved .edu coaches see: Full Metrics'
    );
    await assertNoHorizontalOverflow('desktop /parent Player Profile');

    // 3. Colleges tab: dynamic college directory renders cleanly
    await page.getByTestId('parent-tab-colleges').click();
    await expect(page.getByTestId('parent-panel-colleges')).toBeVisible({ timeout: 15000 });
    const quickFilterBar = page.getByTestId('parent-colleges-quick-filter-bar');
    await expect(quickFilterBar).toBeVisible();
    await quickFilterBar.getByRole('button', { name: /All Schools/i }).click();
    await expect(page.getByText('Keiser University').first()).toBeVisible({ timeout: 10000 });
    await assertNoHorizontalOverflow('desktop /parent Colleges');

    // 4. Inbox tab: compliance moderation queues + unread badge
    await expect(page.getByTestId('parent-tab-inbox-badge')).toBeVisible();
    await page.getByTestId('parent-tab-inbox').click();
    await expect(page.getByTestId('parent-panel-inbox')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Action Required: Inbound Scout Messages/i)).toBeVisible();
    await expect(page.getByText(/loved your clinic film/i)).toBeVisible({ timeout: 10000 });
    await assertNoHorizontalOverflow('desktop /parent Inbox');

    // 5. Mobile (390x844): verify all 4 tabs switch cleanly with zero horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [tabId, panelTestId] of [
      ['home', 'parent-panel-home'],
      ['profile', 'parent-panel-profile'],
      ['colleges', 'parent-panel-colleges'],
      ['inbox', 'parent-panel-inbox'],
    ]) {
      await page.getByTestId(`parent-tab-${tabId}`).click();
      await expect(page.getByTestId(panelTestId)).toBeVisible({ timeout: 15000 });
      await assertNoHorizontalOverflow(`mobile 390x844 /parent ${tabId}`);
    }

    // 6. Verify "Edit Daughter's Profile" and "View Public Profile" links navigate cleanly
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByTestId('parent-edit-profile-link').click();
    await expect(page).toHaveURL(/\/player\/player-athlete-1$/, { timeout: 15000 });
    await expect(page.getByTestId('profile-action-customize')).toBeVisible({ timeout: 15000 });

    await page.goto('/parent', { waitUntil: 'domcontentloaded' });
    await dismissTutorialIfOpen(page);
    await page.getByTestId('parent-view-public-profile-link').click();
    await expect(page).toHaveURL(/\/profile\/player-athlete-1$/, { timeout: 15000 });
    await expect(page.getByRole('heading', { level: 1, name: CREDENTIALS.athlete.name })).toBeVisible({
      timeout: 15000,
    });

    expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('Parent Portal Pass 2: Copy Profile Link, Share Rating Card, Film Status Check (unlinked & linked), Upcoming Verified Events (empty & live), Coach Outreach Templates, and Multi-Athlete Switcher (1280x800 & 390x844)', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        const url = msg.location()?.url || '';
        const combined = `${text} ${url}`;
        if (
          !combined.includes('_vercel/insights') &&
          !combined.includes('faviconV2') &&
          !combined.includes('s2/favicons')
        ) {
          consoleErrors.push(`${text}${url ? ` (${url})` : ''}`);
        }
      }
    });

    const assertNoHorizontalOverflow = async (label) => {
      const dims = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        dims.scrollWidth,
        `Horizontal overflow at ${label}: scrollWidth=${dims.scrollWidth}, clientWidth=${dims.clientWidth}`
      ).toBeLessThanOrEqual(dims.clientWidth);
    };

    // Log in as single-athlete parent first
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CREDENTIALS.athlete.name).first()).toBeVisible({ timeout: 15000 });

    await loginViaModal(page, {
      roleMenuLabel: 'Parent Login',
      email: CREDENTIALS.parent.email,
      password: CREDENTIALS.parent.password,
    });
    await expect(page).toHaveURL(/\/parent(\?.*)?$/, { timeout: 15000 });
    await dismissTutorialIfOpen(page);

    // 1. Single-athlete family: Multi-Athlete Switcher MUST stay hidden
    await expect(page.getByTestId('parent-hero-athlete-name')).toHaveText(CREDENTIALS.athlete.name, {
      timeout: 15000,
    });
    await expect(page.getByTestId('parent-athlete-switcher')).toHaveCount(0);

    // 2. "Copy Profile Link" confirmation state + "Share Rating Card" modal
    const copyLinkBtn = page.getByTestId('parent-copy-profile-link-btn');
    await expect(copyLinkBtn).toContainText(/Copy Profile Link/i);
    await copyLinkBtn.click();
    await expect(copyLinkBtn).toContainText(/Copied!/i);

    await page.getByTestId('parent-share-rating-card-btn').click();
    await expect(page.getByTestId('rating-card-modal')).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: 'Close Rating Card Generator' }).click();
    await expect(page.getByTestId('rating-card-modal')).toBeHidden();

    // 3. Upcoming Verified Events: empty-state fallback first (zero invented placeholder dates)
    const eventsCard = page.getByTestId('parent-upcoming-events-card');
    await expect(eventsCard).toBeVisible();
    await expect(page.getByTestId('parent-upcoming-events-empty')).toContainText(
      'No upcoming combines listed yet — check the full events calendar for new dates.'
    );

    // Seed 1 past expired event (must be excluded) + 2 future events (must render soonest-first in MM/DD/YYYY)
    await setFirestoreDoc('camps', 'camp-past-expired', {
      title: 'Expired Past Combine 2024',
      date: '2024-06-15',
      city: 'Old Town',
      state: 'NJ',
      isRushLineVerified: true,
      status: 'active',
    });
    await setFirestoreDoc('camps', 'camp-future-later', {
      title: 'Summer National Showcase',
      date: '2029-08-19',
      city: 'Orlando',
      state: 'FL',
      isRushLineVerified: true,
      status: 'active',
    });
    await setFirestoreDoc('camps', 'camp-future-sooner', {
      title: 'Spring RushLine Verification Combine',
      date: '2029-04-05',
      city: 'Succasunna',
      state: 'NJ',
      isRushLineVerified: true,
      status: 'active',
    });

    await expect(page.getByTestId('parent-upcoming-event-camp-future-sooner')).toBeVisible({
      timeout: 15000,
    });
    await expect(eventsCard).toContainText('Spring RushLine Verification Combine');
    await expect(eventsCard).toContainText('04/05/2029');
    await expect(eventsCard).toContainText('Succasunna, NJ');
    await expect(eventsCard).toContainText('Summer National Showcase');
    await expect(eventsCard).toContainText('08/19/2029');
    await expect(eventsCard).not.toContainText('Expired Past Combine 2024');
    await assertNoHorizontalOverflow('desktop /parent Home Pass 2');

    // 4. Highlight Film Status Check (Linked Hudl state on Taylor Athlete)
    await page.getByTestId('parent-tab-profile').click();
    const filmCard = page.getByTestId('parent-film-status-card');
    await expect(filmCard).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('parent-film-status-badge')).toHaveText(/Hudl Linked/i);
    await expect(page.getByTestId('parent-film-open-link')).toHaveAttribute(
      'href',
      'https://www.hudl.com/video/3/99999/testclip'
    );

    // 5. Coach Outreach Templates (default collapsed -> expand -> compliance note + pre-filled + copy feedback)
    await page.getByTestId('parent-tab-inbox').click();
    await expect(page.getByTestId('parent-outreach-templates-card')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('parent-outreach-templates-body')).toHaveCount(0);

    await page.getByTestId('parent-outreach-templates-toggle').click();
    await expect(page.getByTestId('parent-outreach-templates-body')).toBeVisible();
    await expect(page.getByTestId('parent-outreach-compliance-note')).toContainText(
      'Compliance tip: Always CC a parent/guardian when emailing college coaches.'
    );
    await expect(page.getByTestId('parent-outreach-template-intro')).toContainText(
      CREDENTIALS.athlete.name
    );
    await expect(page.getByTestId('parent-outreach-template-followup')).toContainText(
      CREDENTIALS.athlete.name
    );

    const copyIntroBtn = page.getByTestId('parent-copy-template-intro');
    await copyIntroBtn.click();
    await expect(copyIntroBtn).toContainText(/Copied!/i);
    await assertNoHorizontalOverflow('desktop /parent Inbox outreach templates');

    // 6. Multi-Athlete Switcher: link a 2nd daughter initially UNLINKED film + <6.0 score -> switcher appears & re-scopes all tabs
    await setPlayerPiiDoc('player-sister-2', {
      guardianUid: seeded.parentUser.uid,
      guardianEmail: CREDENTIALS.parent.email,
      guardianName: CREDENTIALS.parent.name,
      updatedAt: Date.now() - 43200000,
    });
    const sisterBaseDoc = {
      name: 'Chloe Sister',
      primaryPos: 'DB',
      gradYear: 2030,
      grade: 8,
      city: 'Succasunna',
      state: 'NJ',
      gpa: '4.00',
      hudlLink: '',
      dnaScore: 5.5,
      isVerified: true,
      isHidden: false,
      guardianUid: seeded.parentUser.uid,
      guardianUids: [seeded.parentUser.uid],
      metrics: { sprint: '5.72s', shuttle: '4.95s' },
      verifiedMetrics: { sprint: '5.72s', shuttle: '4.95s' },
      createdAt: Date.now() - 43200000,
    };
    await setFirestoreDoc('players', 'player-sister-2', sisterBaseDoc);

    const switcher = page.getByTestId('parent-athlete-switcher');
    await expect(switcher).toBeVisible({ timeout: 15000 });
    await switcher.selectOption('player-sister-2');
    await expect(page.getByTestId('parent-hero-athlete-name')).toHaveText('Chloe Sister');

    // Outreach templates re-scoped to Chloe Sister
    await expect(page.getByTestId('parent-outreach-template-intro')).toContainText('Chloe Sister');

    // Player Profile tab re-scoped to Chloe Sister: Unlinked film first -> then live YouTube film + OFF visibility status line
    await page.getByTestId('parent-tab-profile').click();
    await expect(page.getByTestId('parent-film-status-badge')).toHaveText(/Unlinked/i, {
      timeout: 10000,
    });
    await expect(page.getByTestId('parent-film-add-btn')).toBeVisible();
    await expect(page.getByTestId('parent-visibility-status-line')).toHaveText(
      'Public visitors see: RushLine Verified — Baseline Recorded (no numeric score) | Approved .edu coaches see: Full Metrics'
    );

    // Link YouTube film on Chloe Sister and verify live badge + Preview link update
    await setFirestoreDoc('players', 'player-sister-2', {
      ...sisterBaseDoc,
      hudlLink: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    });
    await expect(page.getByTestId('parent-film-status-badge')).toHaveText(/YouTube Linked/i, {
      timeout: 10000,
    });
    await expect(page.getByTestId('parent-film-open-link')).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
    );

    // Home tab re-scoped to Chloe Sister: single GrowthScoreSummaryCard (5.5)
    await page.getByTestId('parent-tab-home').click();
    await expect(page.getByTestId('family-growth-score-card')).toHaveCount(1);
    await expect(page.getByTestId('family-growth-score-value')).toHaveText('5.5');

    // Mobile (390x844): zero horizontal overflow across all 4 tabs with switcher, events, film status, and templates
    await page.setViewportSize({ width: 390, height: 844 });
    for (const tabId of ['home', 'profile', 'colleges', 'inbox']) {
      await page.getByTestId(`parent-tab-${tabId}`).click();
      await assertNoHorizontalOverflow(`mobile 390x844 /parent Pass 2 ${tabId}`);
    }

    expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });

  test('Mobile Pass 2 Regression Check: Leaderboard pills & trailing dot, Sanctioning Tracker map/cards, Recruiter sticky table/inbox, Parent/Colleges/Events touch targets (390x844 & 375x667)', async ({ page }) => {
    const pageErrors = [];
    const consoleErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const text = msg.text();
        const url = msg.location()?.url || '';
        const combined = `${text} ${url}`;
        if (
          !combined.includes('_vercel/insights') &&
          !combined.includes('faviconV2') &&
          !combined.includes('s2/favicons')
        ) {
          consoleErrors.push(`${text}${url ? ` (${url})` : ''}`);
        }
      }
    });

    const assertNoOverflow = async (label) => {
      const dims = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        dims.scrollWidth,
        `Overflow at ${label}: scrollWidth=${dims.scrollWidth}, clientWidth=${dims.clientWidth}`
      ).toBeLessThanOrEqual(dims.clientWidth);
    };

    // Seed a verified top performer WITHOUT a state to prove zero trailing bullet separator
    await setPlayerPiiDoc('player-no-state', {
      athleteEmail: 'nostate@test.com',
      updatedAt: Date.now() - 30000,
    });
    await setFirestoreDoc('players', 'player-no-state', {
      name: 'Riley NoState',
      primaryPos: 'WR',
      gradYear: 2028,
      state: '',
      dnaScore: 8.9,
      isVerified: true,
      showPublicScore: true,
      isHidden: false,
      metrics: { sprint: '4.88s', shuttle: '4.30s' },
      verifiedMetrics: { sprint: '4.88s', shuttle: '4.30s' },
      createdAt: Date.now() - 30000,
    });

    // Log in as Parent so authenticated /leaderboard tabs + /parent + /colleges + /events are all testable
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByText(CREDENTIALS.athlete.name).first()).toBeVisible({ timeout: 15000 });
    await loginViaModal(page, {
      roleMenuLabel: 'Parent Login',
      email: CREDENTIALS.parent.email,
      password: CREDENTIALS.parent.password,
    });
    await expect(page).toHaveURL(/\/parent(\?.*)?$/, { timeout: 15000 });
    await dismissTutorialIfOpen(page);

    for (const vp of [
      { name: '390x844', width: 390, height: 844 },
      { name: '375x667', width: 375, height: 667 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // 1. /parent hero utility buttons >= 44px & zero overflow
      await page.goto('/parent', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('parent-copy-profile-link-btn')).toBeVisible({ timeout: 15000 });
      for (const tid of ['parent-copy-profile-link-btn', 'parent-share-rating-card-btn', 'parent-account-settings-link']) {
        const box = await page.getByTestId(tid).boundingBox();
        expect(box.height, `${tid} height @ ${vp.name}`).toBeGreaterThanOrEqual(43.5);
      }
      await assertNoOverflow(`/parent @ ${vp.name}`);

      // 2. /leaderboard: pill edge alignment, >=44px height, zero right-edge text overflow, zero trailing "•"
      await page.goto('/leaderboard', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('public-hub-tab-top-performers')).toBeVisible({ timeout: 15000 });
      const pillStats = await page.evaluate(() => {
        const checkPair = (idA, idB) => {
          const a = document.querySelector(`[data-testid="${idA}"]`);
          const b = document.querySelector(`[data-testid="${idB}"]`);
          const parent = a?.parentElement?.getBoundingClientRect();
          const ra = a?.getBoundingClientRect();
          const rb = b?.getBoundingClientRect();
          return {
            parentRight: parent?.right || 0,
            aHeight: ra?.height || 0,
            bHeight: rb?.height || 0,
            bRight: rb?.right || 0,
            aTextOverflow: a ? a.scrollWidth - a.clientWidth : 99,
            bTextOverflow: b ? b.scrollWidth - b.clientWidth : 99,
          };
        };
        return {
          modePair: checkPair('public-hub-tab-top-performers', 'public-hub-tab-directory'),
          divPair: checkPair('public-hub-division-hs', 'public-hub-division-ms'),
        };
      });
      for (const [key, st] of Object.entries(pillStats)) {
        expect(st.aHeight, `${key} A height @ ${vp.name}`).toBeGreaterThanOrEqual(43.5);
        expect(st.bHeight, `${key} B height @ ${vp.name}`).toBeGreaterThanOrEqual(43.5);
        expect(st.bRight, `${key} right edge inside container @ ${vp.name}`).toBeLessThanOrEqual(st.parentRight + 1);
        expect(st.aTextOverflow, `${key} A text overflow @ ${vp.name}`).toBeLessThanOrEqual(1);
        expect(st.bTextOverflow, `${key} B text overflow @ ${vp.name}`).toBeLessThanOrEqual(1);
      }
      const noStateRow = page.getByTestId('top-performer-row').filter({ hasText: 'Riley NoState' });
      await expect(noStateRow).toBeVisible({ timeout: 10000 });
      const noStateMeta = (await noStateRow.getByTestId('top-performer-meta').innerText()).trim();
      expect(noStateMeta, `No trailing bullet @ ${vp.name}: "${noStateMeta}"`).not.toMatch(/•\s*$/);
      await assertNoOverflow(`/leaderboard @ ${vp.name}`);

      // 3. /high-school-flag-football-sanctioning-tracker: mobile state select, >=44px map tiles, stacked cards
      await page.goto('/high-school-flag-football-sanctioning-tracker', { waitUntil: 'domcontentloaded' });
      const mobileStateSelect = page.getByTestId('mobile-sanctioning-state-select');
      await expect(mobileStateSelect).toBeVisible({ timeout: 15000 });
      const selectBox = await mobileStateSelect.boundingBox();
      expect(selectBox.height, `mobile-sanctioning-state-select height @ ${vp.name}`).toBeGreaterThanOrEqual(43.5);
      const mapTileBox = await page.locator('[data-testid="us-sanctioning-map"] [role="grid"] button').first().boundingBox();
      expect(mapTileBox.width, `US map tile width @ ${vp.name}`).toBeGreaterThanOrEqual(43.5);
      expect(mapTileBox.height, `US map tile height @ ${vp.name}`).toBeGreaterThanOrEqual(43.5);
      await expect(page.getByTestId('sanctioning-mobile-cards')).toBeVisible();
      const firstCardBtn = page.getByTestId('sanctioning-mobile-cards').locator('a').first();
      const cardBtnBox = await firstCardBtn.boundingBox();
      expect(cardBtnBox.height, `Sanctioning mobile card CTA height @ ${vp.name}`).toBeGreaterThanOrEqual(43.5);
      await assertNoOverflow(`/high-school-flag-football-sanctioning-tracker @ ${vp.name}`);

      // 4. /colleges & /events quick-filter pills >= 44px & zero overflow
      await page.goto('/colleges', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('colleges-quick-all')).toBeVisible({ timeout: 15000 });
      expect((await page.getByTestId('colleges-quick-all').boundingBox()).height).toBeGreaterThanOrEqual(43.5);
      await assertNoOverflow(`/colleges @ ${vp.name}`);

      await page.goto('/events', { waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId('events-quick-all')).toBeVisible({ timeout: 15000 });
      expect((await page.getByTestId('events-quick-all').boundingBox()).height).toBeGreaterThanOrEqual(43.5);
      await assertNoOverflow(`/events @ ${vp.name}`);
    }

    // 5. Log out Parent -> Log in as approved .edu Scout -> verify /scout sticky Athlete column, >=44px row controls, responsive Inbox
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await page.getByRole('button', { name: /Sign Out/i }).click();
    await expect(page).toHaveURL(/\/(\?.*)?$/, { timeout: 15000 });

    await loginViaModal(page, {
      roleMenuLabel: 'College Scout Login',
      email: CREDENTIALS.scout.email,
      password: CREDENTIALS.scout.password,
    });
    await expect(page).toHaveURL(/\/scout(\?.*)?$/, { timeout: 15000 });
    await dismissTutorialIfOpen(page);

    for (const vp of [
      { name: '390x844', width: 390, height: 844 },
      { name: '375x667', width: 375, height: 667 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const scoutTableStats = await page.evaluate(() => {
        const th = document.querySelector('table thead th:nth-child(2)');
        const td = document.querySelector('table tbody tr td:nth-child(2)');
        const msgBtn = Array.from(document.querySelectorAll('table tbody button')).find((b) => /Message/i.test(b.innerText));
        const boardSel = document.querySelector('table tbody select');
        return {
          thPos: th ? getComputedStyle(th).position : '',
          tdPos: td ? getComputedStyle(td).position : '',
          msgH: msgBtn ? Math.round(msgBtn.getBoundingClientRect().height) : 0,
          selH: boardSel ? Math.round(boardSel.getBoundingClientRect().height) : 0,
          selFs: boardSel ? parseFloat(getComputedStyle(boardSel).fontSize) : 0,
        };
      });
      expect(scoutTableStats.thPos, `Recruiter th sticky @ ${vp.name}`).toBe('sticky');
      expect(scoutTableStats.tdPos, `Recruiter td sticky @ ${vp.name}`).toBe('sticky');
      expect(scoutTableStats.msgH, `Recruiter row Message btn height @ ${vp.name}`).toBeGreaterThanOrEqual(44);
      expect(scoutTableStats.selH, `Recruiter BoardStatus select height @ ${vp.name}`).toBeGreaterThanOrEqual(44);
      expect(scoutTableStats.selFs, `Recruiter BoardStatus select fontSize @ ${vp.name}`).toBeGreaterThanOrEqual(16);
      await assertNoOverflow(`/scout Database @ ${vp.name}`);
    }

    // Scroll Database table right to reveal Contact column beside sticky Athlete column, then open Scout Inbox at 375x667
    await page.evaluate(() => {
      const scroller = document.querySelector('table')?.closest('.overflow-x-auto');
      if (scroller) scroller.scrollLeft = scroller.scrollWidth;
    });
    const firstMsgBtn = page.locator('table tbody button', { hasText: /Message/i }).first();
    await firstMsgBtn.scrollIntoViewIfNeeded();
    await firstMsgBtn.click();
    const sendBtn = page.getByRole('button', { name: 'Send message' });
    await expect(sendBtn).toBeVisible({ timeout: 10000 });
    const sendBox = await sendBtn.boundingBox();
    expect(sendBox.width).toBeGreaterThanOrEqual(43.5);
    expect(sendBox.height).toBeGreaterThanOrEqual(43.5);
    await assertNoOverflow('/scout Inbox @ 375x667');

    expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });
});
