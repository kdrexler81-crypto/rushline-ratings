#!/usr/bin/env node
// scripts/backfill-player-uids.js
// Safe, one-time backfill script to sync linked user/role docs:
//   /artifacts/{appId}/public/data/{athletes|parents|families}/{uid} (linkedAthleteId, uid, role)
// onto the public player document:
//   /artifacts/{appId}/public/data/players/{linkedAthleteId} (athleteUid / guardianUid, updatedAt)
//
// Defaults to --dry-run mode (prints planned updates, writes nothing).
// Requires explicit --apply flag to execute batched Firestore writes.
// Never reads, logs, or copies minor PII (emails, phones, addresses, access codes).
//
// Usage:
//   Dry run (default, zero writes):
//     node scripts/backfill-player-uids.js --dry-run
//     node scripts/backfill-player-uids.js --app-id="<FIREBASE_APP_ID>" --dry-run
//   Apply writes:
//     node scripts/backfill-player-uids.js --apply
//     node scripts/backfill-player-uids.js --app-id="<FIREBASE_APP_ID>" --apply
//   Against local Firestore emulator:
//     node scripts/backfill-player-uids.js --emulator --dry-run

import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const functionsRequire = createRequire(new URL('../functions/package.json', import.meta.url));

let admin;
let FieldValue;
try {
  admin = functionsRequire('firebase-admin');
  ({ FieldValue } = functionsRequire('firebase-admin/firestore'));
} catch (err) {
  if (err?.code === 'MODULE_NOT_FOUND') {
    console.error(
      'Missing functions dependencies (firebase-admin not found). Run `npm --prefix functions install` and retry.'
    );
    process.exit(1);
  }
  throw err;
}

const DEFAULT_APP_ID = '1:1017762631786:web:1663a6a926887b6173fa13';
const MAX_BATCH_OPS = 400;
const ROLE_COLLECTIONS = [
  { name: 'athletes', defaultRole: 'athlete' },
  { name: 'parents', defaultRole: 'parent' },
  { name: 'families', defaultRole: null },
];

function isSafeDocId(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 128) return false;
  if (trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('..')) return false;
  return true;
}

function parseArgs(argv) {
  const args = {
    appId: '',
    projectId: '',
    dryRun: false,
    apply: false,
    emulator: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--dry-run') {
      args.dryRun = true;
    } else if (token === '--apply') {
      args.apply = true;
    } else if (token === '--emulator') {
      args.emulator = true;
    } else if (token === '--help' || token === '-h') {
      args.help = true;
    } else if (token === '--app-id') {
      args.appId = String(argv[++i] || '').trim();
    } else if (token.startsWith('--app-id=')) {
      args.appId = token.slice('--app-id='.length).trim();
    } else if (token === '--project-id') {
      args.projectId = String(argv[++i] || '').trim();
    } else if (token.startsWith('--project-id=')) {
      args.projectId = token.slice('--project-id='.length).trim();
    } else {
      throw new Error(`Unknown CLI flag: ${token}`);
    }
  }

  if (args.dryRun && args.apply) {
    throw new Error('Cannot pass both --dry-run and --apply.');
  }

  return args;
}

function printUsage() {
  console.log(
    [
      'Usage: node scripts/backfill-player-uids.js [options]',
      '',
      'Options:',
      '  --dry-run             Preview planned updates without writing (default)',
      '  --apply               Execute batched Firestore updates (max 400 ops/batch)',
      '  --app-id <appId>      Target a specific /artifacts/{appId} root',
      '  --project-id <id>     Override Firebase project ID',
      '  --emulator            Target local Firestore emulator (FIRESTORE_EMULATOR_HOST or 127.0.0.1:8080)',
      '  -h, --help            Show this help message',
    ].join('\n')
  );
}

function initFirestore(args) {
  const projectId =
    args.projectId ||
    process.env.GOOGLE_CLOUD_PROJECT ||
    process.env.GCLOUD_PROJECT ||
    (args.emulator ? 'demo-dna-test' : '');

  if (args.emulator) {
    process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  }

  if (admin.apps.length === 0) {
    admin.initializeApp(projectId ? { projectId } : undefined);
  }

  return admin.firestore();
}

async function resolveAppIds(db, args) {
  const explicitAppId =
    args.appId || process.env.DNA_APP_ID || process.env.VITE_FIREBASE_APP_ID || '';

  if (explicitAppId) {
    if (!isSafeDocId(explicitAppId)) {
      throw new Error(`Invalid appId: "${explicitAppId}"`);
    }
    return [explicitAppId.trim()];
  }

  if (args.emulator) {
    return ['demo-dna-app'];
  }

  const artifactRefs = await db.collection('artifacts').listDocuments();
  const discovered = artifactRefs.map((ref) => ref.id).filter(isSafeDocId);
  if (discovered.length > 0) {
    return discovered;
  }

  return [DEFAULT_APP_ID];
}

async function processAppId(db, appId, { apply }) {
  const basePath = `artifacts/${appId}/public/data`;
  const playersCol = db.collection(`${basePath}/players`);

  // Collect all candidate linked role docs across athletes, parents, and families
  const roleSnaps = await Promise.all(
    ROLE_COLLECTIONS.map(async (colMeta) => ({
      ...colMeta,
      snap: await db.collection(`${basePath}/${colMeta.name}`).get(),
    }))
  );

  // Cache player fetches by linkedAthleteId so each player doc is fetched at most once
  const playerCache = new Map();
  const fetchPlayer = async (playerId) => {
    if (playerCache.has(playerId)) {
      return playerCache.get(playerId);
    }
    const snap = await playersCol.doc(playerId).get();
    const record = snap.exists ? { exists: true, ref: snap.ref, data: snap.data() || {} } : { exists: false };
    playerCache.set(playerId, record);
    return record;
  };

  let scanned = 0;
  let alreadySynced = 0;
  let notFound = 0;
  let conflicts = 0;

  // Athlete single-owner queue: playerId -> { playerId, ref, uid, sourceCollection, docId }
  const queuedAthleteUpdates = new Map();
  const conflictAthletePlayerIds = new Set();

  // Parent multi-owner queue: playerId -> { playerId, ref, setPrimaryGuardianUid, guardianUidsToAdd: Set<string>, sources: string[] }
  const queuedParentUpdates = new Map();
  let queuedParentLinkCount = 0;

  const notFoundLogs = [];
  const conflictLogs = [];

  for (const { name: sourceCollection, defaultRole, snap } of roleSnaps) {
    for (const docSnap of snap.docs) {
      const data = docSnap.data() || {};
      const rawLinkedId = typeof data.linkedAthleteId === 'string' ? data.linkedAthleteId.trim() : '';
      const rawUid = typeof data.uid === 'string' ? data.uid.trim() : '';

      if (!rawLinkedId || !rawUid) {
        continue;
      }

      const rawRole = typeof data.role === 'string' ? data.role.trim().toLowerCase() : '';
      const role =
        rawRole === 'athlete' || rawRole === 'parent'
          ? rawRole
          : defaultRole;

      if (role !== 'athlete' && role !== 'parent') {
        continue;
      }

      if (!isSafeDocId(rawLinkedId) || !isSafeDocId(rawUid)) {
        conflicts += 1;
        conflictLogs.push({
          status: 'CONFLICT',
          reason: 'invalid_id_format',
          appId,
          sourceCollection,
          docId: docSnap.id,
          role,
        });
        continue;
      }

      scanned += 1;

      const playerRecord = await fetchPlayer(rawLinkedId);
      if (!playerRecord.exists) {
        notFound += 1;
        notFoundLogs.push({
          status: 'NOT_FOUND',
          appId,
          sourceCollection,
          docId: docSnap.id,
          uid: rawUid,
          role,
          linkedAthleteId: rawLinkedId,
        });
        continue;
      }

      if (role === 'parent') {
        const existingGuardianUid =
          typeof playerRecord.data.guardianUid === 'string'
            ? playerRecord.data.guardianUid.trim()
            : '';
        const existingGuardianUids = Array.isArray(playerRecord.data.guardianUids)
          ? playerRecord.data.guardianUids
              .filter((v) => typeof v === 'string' && v.trim() !== '')
              .map((v) => v.trim())
          : [];

        if (existingGuardianUid === rawUid || existingGuardianUids.includes(rawUid)) {
          alreadySynced += 1;
          continue;
        }

        let parentEntry = queuedParentUpdates.get(rawLinkedId);
        if (!parentEntry) {
          parentEntry = {
            playerId: rawLinkedId,
            ref: playerRecord.ref,
            setPrimaryGuardianUid: existingGuardianUid ? null : rawUid,
            guardianUidsToAdd: new Set(),
            sources: [],
          };
          if (existingGuardianUid) {
            parentEntry.guardianUidsToAdd.add(existingGuardianUid);
          }
          queuedParentUpdates.set(rawLinkedId, parentEntry);
        }

        if (parentEntry.guardianUidsToAdd.has(rawUid)) {
          // Same parent UID linked in another role collection (e.g., parents + families); deduplicate cleanly
          alreadySynced += 1;
          continue;
        }

        parentEntry.guardianUidsToAdd.add(rawUid);
        parentEntry.sources.push(`${sourceCollection}/${docSnap.id}`);
        queuedParentLinkCount += 1;
        continue;
      }

      // role === 'athlete' (single athlete per profile; never overwrite a different UID)
      const existingAthleteUid =
        typeof playerRecord.data.athleteUid === 'string'
          ? playerRecord.data.athleteUid.trim()
          : '';

      if (existingAthleteUid === rawUid) {
        alreadySynced += 1;
        continue;
      }

      if (existingAthleteUid !== '') {
        conflicts += 1;
        conflictLogs.push({
          status: 'CONFLICT',
          reason: 'existing_different_uid',
          appId,
          sourceCollection,
          docId: docSnap.id,
          playerId: rawLinkedId,
          field: 'athleteUid',
          existingUid: existingAthleteUid,
          candidateUid: rawUid,
        });
        continue;
      }

      if (conflictAthletePlayerIds.has(rawLinkedId)) {
        conflicts += 1;
        conflictLogs.push({
          status: 'CONFLICT',
          reason: 'multiple_role_docs_disagree',
          appId,
          sourceCollection,
          docId: docSnap.id,
          playerId: rawLinkedId,
          field: 'athleteUid',
          candidateUid: rawUid,
        });
        continue;
      }

      const priorQueued = queuedAthleteUpdates.get(rawLinkedId);
      if (priorQueued) {
        if (priorQueued.uid === rawUid) {
          alreadySynced += 1;
          continue;
        }
        queuedAthleteUpdates.delete(rawLinkedId);
        conflictAthletePlayerIds.add(rawLinkedId);
        conflicts += 2;
        conflictLogs.push(
          {
            status: 'CONFLICT',
            reason: 'multiple_role_docs_disagree',
            appId,
            sourceCollection: priorQueued.sourceCollection,
            docId: priorQueued.docId,
            playerId: rawLinkedId,
            field: 'athleteUid',
            candidateUid: priorQueued.uid,
          },
          {
            status: 'CONFLICT',
            reason: 'multiple_role_docs_disagree',
            appId,
            sourceCollection,
            docId: docSnap.id,
            playerId: rawLinkedId,
            field: 'athleteUid',
            candidateUid: rawUid,
          }
        );
        continue;
      }

      queuedAthleteUpdates.set(rawLinkedId, {
        playerId: rawLinkedId,
        ref: playerRecord.ref,
        uid: rawUid,
        sourceCollection,
        docId: docSnap.id,
      });
    }
  }

  // Group field patches by playerId so each player document is updated once per batch
  const now = Date.now();
  const patchesByPlayerId = new Map();

  for (const item of queuedAthleteUpdates.values()) {
    patchesByPlayerId.set(item.playerId, {
      playerId: item.playerId,
      ref: item.ref,
      patch: { athleteUid: item.uid, updatedAt: now },
      logFields: [`athleteUid=${item.uid}`],
      sources: [`${item.sourceCollection}/${item.docId}`],
    });
  }

  for (const item of queuedParentUpdates.values()) {
    const existing = patchesByPlayerId.get(item.playerId) || {
      playerId: item.playerId,
      ref: item.ref,
      patch: { updatedAt: now },
      logFields: [],
      sources: [],
    };
    const uidsToAdd = Array.from(item.guardianUidsToAdd);
    if (item.setPrimaryGuardianUid) {
      existing.patch.guardianUid = item.setPrimaryGuardianUid;
      existing.logFields.push(`guardianUid=${item.setPrimaryGuardianUid}`);
    }
    if (uidsToAdd.length > 0) {
      existing.patch.guardianUids = FieldValue.arrayUnion(...uidsToAdd);
      existing.logFields.push(`guardianUids+=arrayUnion(${uidsToAdd.join(', ')})`);
    }
    existing.sources.push(...item.sources);
    patchesByPlayerId.set(item.playerId, existing);
  }

  const plannedUpdates = Array.from(patchesByPlayerId.values());
  const totalQueuedLinks = queuedAthleteUpdates.size + queuedParentLinkCount;

  if (notFoundLogs.length > 0) {
    console.log(`\n[${appId}] NOT_FOUND (${notFoundLogs.length}):`);
    for (const entry of notFoundLogs) {
      console.log(`  NOT_FOUND ${entry.sourceCollection}/${entry.docId} (uid=${entry.uid}, role=${entry.role}) -> players/${entry.linkedAthleteId}`);
    }
  }

  if (conflictLogs.length > 0) {
    console.log(`\n[${appId}] CONFLICTS (${conflictLogs.length}) -- manual review required (skipped):`);
    for (const entry of conflictLogs) {
      if (entry.reason === 'existing_different_uid') {
        console.log(
          `  CONFLICT ${entry.sourceCollection}/${entry.docId} -> players/${entry.playerId}.${entry.field} (existing=${entry.existingUid}, candidate=${entry.candidateUid})`
        );
      } else {
        console.log(
          `  CONFLICT ${entry.sourceCollection}/${entry.docId} (${entry.reason}${entry.playerId ? `, player=${entry.playerId}.${entry.field}` : ''})`
        );
      }
    }
  }

  if (plannedUpdates.length > 0) {
    const header = apply ? 'Applying' : 'Planned (dry-run)';
    console.log(`\n[${appId}] ${header} updates (${plannedUpdates.length} player doc(s)):`);
    for (const item of plannedUpdates) {
      console.log(`  UPDATE players/${item.playerId} { ${item.logFields.join(', ')}, updatedAt: ${item.patch.updatedAt} } [from ${item.sources.join(', ')}]`);
    }
  }

  let updated = 0;
  let batchesCommitted = 0;

  if (apply && plannedUpdates.length > 0) {
    for (let i = 0; i < plannedUpdates.length; i += MAX_BATCH_OPS) {
      const chunk = plannedUpdates.slice(i, i + MAX_BATCH_OPS);
      const batch = db.batch();
      for (const item of chunk) {
        batch.update(item.ref, item.patch);
      }
      await batch.commit();
      batchesCommitted += 1;
      updated += chunk.length;
    }
  }

  return {
    appId,
    scanned,
    alreadySynced,
    toUpdate: apply ? 0 : totalQueuedLinks,
    updated: apply ? totalQueuedLinks : 0,
    playerDocsTargeted: plannedUpdates.length,
    playerDocsUpdated: updated,
    batchesCommitted,
    notFound,
    conflicts,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printUsage();
    return;
  }

  const apply = args.apply === true;
  const db = initFirestore(args);
  const appIds = await resolveAppIds(db, args);

  console.log(
    `Backfill player UIDs starting in ${apply ? 'APPLY' : 'DRY-RUN'} mode for appId(s): ${appIds.join(', ')}`
  );

  const totals = {
    mode: apply ? 'apply' : 'dry-run',
    appIds,
    scanned: 0,
    alreadySynced: 0,
    ...(apply ? { updated: 0 } : { toUpdate: 0 }),
    notFound: 0,
    conflicts: 0,
  };

  for (const appId of appIds) {
    const result = await processAppId(db, appId, { apply });
    totals.scanned += result.scanned;
    totals.alreadySynced += result.alreadySynced;
    if (apply) {
      totals.updated += result.updated;
    } else {
      totals.toUpdate += result.toUpdate;
    }
    totals.notFound += result.notFound;
    totals.conflicts += result.conflicts;
  }

  console.log('\n--- Backfill Summary ---');
  console.log(JSON.stringify(totals, null, 2));

  if (!apply) {
    console.log('\nDry run complete. No Firestore documents were modified.');
    console.log('Re-run with --apply to commit planned updates.');
  }
}

export {
  DEFAULT_APP_ID,
  MAX_BATCH_OPS,
  ROLE_COLLECTIONS,
  isSafeDocId,
  parseArgs,
  resolveAppIds,
  processAppId,
};

const isDirectExecution =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  main().catch((err) => {
    console.error('Backfill failed:', err?.message || err);
    process.exit(1);
  });
}
