#!/usr/bin/env node
// scripts/normalizeSlugsAndSanctioning.mjs
// Dry-run / staging validation & normalization utility for:
//   1. `colleges` missing/malformed `slug` fields (detects duplicate collisions before write)
//   2. `camps` (events) missing/malformed `slug` fields
//   3. `state_sanctioning` canonical 50-state schema validation & seed staging
//
// Usage:
//   node scripts/normalizeSlugsAndSanctioning.mjs                 # Dry-run against local JSON + canonical dataset
//   node scripts/normalizeSlugsAndSanctioning.mjs --firestore     # Dry-run against live Firestore (requires ADC)
//   node scripts/normalizeSlugsAndSanctioning.mjs --firestore --apply  # Apply normalized slugs & state_sanctioning docs (batches <= 400)

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STATE_SANCTIONING_DATA } from '../src/data/stateSanctioning.js';
import { FALLBACK_EVENTS } from '../src/data/fallbackEvents.js';
import { slugify, getCollegeSlug, getEventSlug } from '../src/utils/pseo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const REQUIRED_SANCTIONING_FIELDS = [
  'stateSlug',
  'stateCode',
  'stateName',
  'status',
  'governingBody',
  'participatingSchools',
  'sourceUrl',
  'lastUpdated',
];

const VALID_SANCTIONING_STATUSES = new Set(['sanctioned', 'pilot', 'emerging', 'club']);

function validateAndPlanSlugs(docs, getSlugFn, labelField) {
  const seen = new Map();
  const plannedUpdates = [];
  const collisions = [];
  let alreadyNormalized = 0;

  for (const docItem of docs) {
    const baseSlug = getSlugFn(docItem);
    if (!baseSlug) {
      collisions.push({ id: docItem.id || docItem[labelField], reason: 'empty_slug' });
      continue;
    }

    let finalSlug = baseSlug;
    if (seen.has(finalSlug)) {
      const stateSuffix = slugify(docItem.state || '');
      const disambiguated = stateSuffix ? `${baseSlug}-${stateSuffix}` : `${baseSlug}-${seen.get(finalSlug) + 1}`;
      collisions.push({
        id: docItem.id || docItem[labelField],
        label: docItem[labelField] || '',
        baseSlug,
        resolvedSlug: disambiguated,
      });
      finalSlug = disambiguated;
    }
    seen.set(finalSlug, (seen.get(finalSlug) || 0) + 1);

    if (docItem.slug === finalSlug) {
      alreadyNormalized += 1;
    } else {
      plannedUpdates.push({
        id: docItem.id || null,
        label: docItem[labelField] || '',
        previousSlug: docItem.slug || null,
        slug: finalSlug,
      });
    }
  }

  return { total: docs.length, alreadyNormalized, plannedUpdates, collisions };
}

function validateSanctioningRecords(records) {
  const errors = [];
  const slugs = new Set();

  for (const rec of records) {
    for (const field of REQUIRED_SANCTIONING_FIELDS) {
      if (rec[field] === undefined || rec[field] === null || rec[field] === '') {
        errors.push(`${rec.stateSlug || rec.stateCode || 'unknown'}: missing required field "${field}"`);
      }
    }
    if (!VALID_SANCTIONING_STATUSES.has(rec.status)) {
      errors.push(`${rec.stateSlug}: invalid status "${rec.status}"`);
    }
    if (rec.status === 'sanctioned' && (!Number.isInteger(rec.sanctionedYear) || rec.sanctionedYear < 1990)) {
      errors.push(`${rec.stateSlug}: sanctioned state missing valid numeric sanctionedYear`);
    }
    if (typeof rec.participatingSchools !== 'number' || rec.participatingSchools < 0) {
      errors.push(`${rec.stateSlug}: invalid participatingSchools`);
    }
    if (!/^https?:\/\//i.test(String(rec.sourceUrl || ''))) {
      errors.push(`${rec.stateSlug}: invalid sourceUrl "${rec.sourceUrl}"`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(rec.lastUpdated || ''))) {
      errors.push(`${rec.stateSlug}: invalid lastUpdated "${rec.lastUpdated}"`);
    }
    if (slugs.has(rec.stateSlug)) {
      errors.push(`Duplicate stateSlug "${rec.stateSlug}"`);
    }
    slugs.add(rec.stateSlug);
  }

  return { total: records.length, errors };
}

async function run() {
  const args = new Set(process.argv.slice(2));
  const useFirestore = args.has('--firestore');
  const apply = args.has('--apply');

  if (apply && !useFirestore) {
    console.error('Refusing --apply without --firestore. Run dry-run first.');
    process.exit(1);
  }

  const sanctioningValidation = validateSanctioningRecords(STATE_SANCTIONING_DATA);
  console.log(
    `[sanctioning] Validated ${sanctioningValidation.total} state_sanctioning records (${sanctioningValidation.errors.length} schema errors)`
  );
  if (sanctioningValidation.errors.length > 0) {
    for (const err of sanctioningValidation.errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  if (!useFirestore) {
    const rawColleges = JSON.parse(
      await fs.readFile(path.join(rootDir, 'src', 'data', 'colleges.json'), 'utf8')
    );
    const collegePlan = validateAndPlanSlugs(rawColleges, getCollegeSlug, 'name');
    const eventPlan = validateAndPlanSlugs(FALLBACK_EVENTS, getEventSlug, 'title');

    console.log(
      `[dry-run:local] colleges: ${collegePlan.total} total, ${collegePlan.alreadyNormalized} normalized, ${collegePlan.plannedUpdates.length} need slug, ${collegePlan.collisions.length} collisions resolved`
    );
    if (collegePlan.collisions.length > 0) {
      console.log('  College slug collisions (auto-disambiguated):', collegePlan.collisions.slice(0, 10));
    }
    console.log(
      `[dry-run:local] events: ${eventPlan.total} total, ${eventPlan.alreadyNormalized} normalized, ${eventPlan.plannedUpdates.length} need slug, ${eventPlan.collisions.length} collisions`
    );
    console.log('[dry-run:local] Complete. Zero production writes performed.');
    return;
  }

  // Firestore mode (dry-run by default; requires explicit --apply for writes)
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const admin = require('../functions/node_modules/firebase-admin');
  if (!admin.apps.length) {
    admin.initializeApp();
  }
  const db = admin.firestore();
  const appId =
    process.env.VITE_FIREBASE_APP_ID || '1:1017762631786:web:1663a6a926887b6173fa13';
  const baseRef = db.collection('artifacts').doc(appId).collection('public').doc('data');

  const [collegesSnap, campsSnap, sanctioningSnap] = await Promise.all([
    baseRef.collection('colleges').get(),
    baseRef.collection('camps').get(),
    baseRef.collection('state_sanctioning').get(),
  ]);

  const liveColleges = collegesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const liveEvents = campsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const existingSanctioningIds = new Set(sanctioningSnap.docs.map((d) => d.id));

  const collegePlan = validateAndPlanSlugs(liveColleges, getCollegeSlug, 'name');
  const eventPlan = validateAndPlanSlugs(liveEvents, getEventSlug, 'title');
  const sanctioningToSeed = STATE_SANCTIONING_DATA.filter(
    (s) => !existingSanctioningIds.has(s.stateSlug)
  );

  console.log(
    `[${apply ? 'apply' : 'dry-run'}:firestore] colleges: ${collegePlan.plannedUpdates.length}/${collegePlan.total} updates (${collegePlan.collisions.length} disambiguated)`
  );
  console.log(
    `[${apply ? 'apply' : 'dry-run'}:firestore] camps: ${eventPlan.plannedUpdates.length}/${eventPlan.total} updates (${eventPlan.collisions.length} disambiguated)`
  );
  console.log(
    `[${apply ? 'apply' : 'dry-run'}:firestore] state_sanctioning: ${sanctioningToSeed.length} new state docs to seed (${existingSanctioningIds.size} already exist)`
  );

  if (!apply) {
    console.log('[dry-run:firestore] Pass --apply to commit normalized slugs and state_sanctioning docs.');
    return;
  }

  const ops = [];
  for (const item of collegePlan.plannedUpdates) {
    if (!item.id) continue;
    ops.push({
      ref: baseRef.collection('colleges').doc(item.id),
      data: { slug: item.slug, updatedAt: Date.now() },
      merge: true,
    });
  }
  for (const item of eventPlan.plannedUpdates) {
    if (!item.id) continue;
    ops.push({
      ref: baseRef.collection('camps').doc(item.id),
      data: { slug: item.slug, updatedAt: Date.now() },
      merge: true,
    });
  }
  for (const stateDoc of sanctioningToSeed) {
    const { grid, ...firestorePayload } = stateDoc;
    void grid;
    ops.push({
      ref: baseRef.collection('state_sanctioning').doc(stateDoc.stateSlug),
      data: firestorePayload,
      merge: true,
    });
  }

  const BATCH_LIMIT = 400;
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const chunk = ops.slice(i, i + BATCH_LIMIT);
    const batch = db.batch();
    for (const op of chunk) {
      batch.set(op.ref, op.data, { merge: op.merge });
    }
    await batch.commit();
  }

  console.log(`[apply:firestore] Committed ${ops.length} normalized documents in batches of <= ${BATCH_LIMIT}.`);
}

run().catch((err) => {
  console.error('[normalizeSlugsAndSanctioning] Failed:', err);
  process.exit(1);
});
