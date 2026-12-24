// src/components/admin/AdminCollegeManager.jsx
import React, { useState, useEffect, useMemo } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection, doc, onSnapshot, addDoc, setDoc, updateDoc, deleteDoc, writeBatch, runTransaction
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { useApp } from '../../context/AppContext';
import { safeHttpUrl } from '../../utils/safeUrl';
import {
  formatScannerTimestamp,
  parseCollegeHintsFromHeadline,
  sanitizeMergedCollegeWebsite,
} from '../../utils/newsWire';
import {
  GraduationCap, Upload, Plus, Search, Trash2, Edit3, Save, X,
  Loader2, Radar, ExternalLink, Database, CheckCircle2, AlertCircle, Mail, MapPin, Clock, Check
} from 'lucide-react';
import COLLEGES_JSON from '../../data/colleges.json';
const DIVISIONS = [
  'NCAA DI', 'NCAA DII', 'NCAA DIII', 'NAIA', 'NJCAA', '3C2A', 'USCAA', 'Club'
];

const COLLEGE_STATUS_OPTIONS = [
  'Active', 'Announced', 'Launching 2026-27', 'Launching 2027-28', 'Club', 'Inactive'
];

const QUEUE_DIFF_FIELDS = [
  { key: 'headCoach', label: 'Head Coach' },
  { key: 'email', label: 'Coach Email' },
  { key: 'division', label: 'Division' },
  { key: 'status', label: 'Program Status' },
];

const buildQueueDraftFromItem = (item) => {
  const proposed = item?.proposedValues || {};
  const headlineSource = item?.sourceTitle || item?.title || item?.headline || '';
  const hints = parseCollegeHintsFromHeadline(headlineSource, item?.discoveryType || item?.type || '');
  const rawSchoolName = item?.schoolName || item?.collegeName || item?.school || item?.name || '';
  const cleanSchoolName = rawSchoolName || hints.schoolName || headlineSource.replace(/\s+[-|]\s+[^-|]+$/, '').trim();

  return {
    schoolName: cleanSchoolName,
    state: item?.state || proposed.state || '',
    conference: item?.conference || proposed.conference || '',
    phone: item?.phone || proposed.phone || '',
    website: sanitizeMergedCollegeWebsite(
      item?.website || proposed.website || '',
      item?.sourceUrl || ''
    ),
    questionnaireUrl: item?.questionnaireUrl || proposed.questionnaireUrl || '',
    headCoach: proposed.headCoach || item?.headCoach || item?.coach || hints.headCoach || '',
    email: proposed.email || item?.email || '',
    division: proposed.division || item?.division || hints.division || (item?.collegeId ? '' : 'NCAA DIII'),
    status: proposed.status || hints.status || (item?.collegeId ? '' : 'Announced'),
  };
};

const EMPTY_FORM = {
  name: '',
  state: '',
  division: 'NCAA DIII',
  conference: '',
  coach: '',
  email: '',
  phone: '',
  questionnaireUrl: ''
};

// Handles quoted CSV values (e.g., "University of Texas, Austin")
const parseCSVLine = (line) => {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
};

const normalizeName = (name = '') =>
  name.toLowerCase().replace(/[^a-z0-9]/g, '');

export const AdminCollegeManager = ({ db, appId }) => {
  const [colleges, setColleges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [divisionFilter, setDivisionFilter] = useState('All');
  const { app, auth, authUser, authLoading, authRole } = useApp();
  const [authState, setAuthState] = useState(() => ({
    ready: !auth,
    user: auth?.currentUser || authUser || null,
  }));
  const [pendingUpdates, setPendingUpdates] = useState([]);
  const [collegeQueue, setCollegeQueue] = useState([]);
  const [sanctioningQueue, setSanctioningQueue] = useState([]);
  const [queueDrafts, setQueueDrafts] = useState({});
  const [scannerMeta, setScannerMeta] = useState(null);
  const [metaReadError, setMetaReadError] = useState('');
  const [queueReadError, setQueueReadError] = useState('');
  const [pendingReadError, setPendingReadError] = useState('');
  const [busyQueueId, setBusyQueueId] = useState(null);
  const [scanningRadar, setScanningRadar] = useState(false);
  const [activePendingId, setActivePendingId] = useState(null);

  useEffect(() => {
    if (!auth) {
      setAuthState({ ready: true, user: authUser || null });
      return undefined;
    }
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthState({ ready: true, user: user || null });
    });
    return () => unsub();
  }, [auth, authUser]);

  const activeAdminUser = authState.user || authUser || null;
  const isAdminSubscriptionsReady = Boolean(
    db && appId && !authLoading && authState.ready && activeAdminUser && authRole === 'admin'
  );

  // Form State
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formSaveStatus, setFormSaveStatus] = useState(null);

  // Bulk Import State
  const [importing, setImporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null);
  const [findingLogos, setFindingLogos] = useState(false);
  const [logoProgress, setLogoProgress] = useState('');
  const [enriching, setEnriching] = useState(false);

  const handleEnrichBatch = async () => {
    setEnriching(true);
    setStatusMsg(null);
    try {
      const enrichFn = httpsCallable(getFunctions(app), 'enrichMissingColleges', {
        timeout: 60000,
      });
      const { data } = await enrichFn({ appId, batchSize: 4 });
      setStatusMsg({
        type: 'success',
        text: `Checked ${data.processed} schools: auto-filled ${data.updated}. (${data.remaining} incomplete schools remaining)`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: 'Enrichment failed: ' + err.message,
      });
    } finally {
      setEnriching(false);
    }
  };

const handleBatchFindLogos = async () => {
  // Only process schools that don't already have a saved logoUrl
  const missing = colleges.filter((c) => c.id && !c.logoUrl);
  if (missing.length === 0) {
    alert('All schools in Firestore already have a saved logo!');
    return;
  }

  if (!window.confirm(`Auto-find official domains & logos for ${missing.length} schools? This takes ~30–60 seconds.`)) {
    return;
  }

  setFindingLogos(true);
  let updatedCount = 0;

  try {
    const batchFn = httpsCallable(getFunctions(app), 'batchFindCollegeDomains');
    const CHUNK_SIZE = 25;

    for (let i = 0; i < missing.length; i += CHUNK_SIZE) {
      const chunk = missing.slice(i, i + CHUNK_SIZE);
      setLogoProgress(`Scanning ${Math.min(i + CHUNK_SIZE, missing.length)} / ${missing.length}...`);

      const { data } = await batchFn({
        appId,
        schools: chunk.map((s) => ({ id: s.id, name: s.name, state: s.state || '' })),
      });

      const domainMap = data?.domains || {};

      for (const school of chunk) {
        const rawDomain = (domainMap[school.id] || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
        if (!rawDomain || !rawDomain.includes('.')) continue;

        const logoUrl = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(rawDomain)}&sz=128`;
        const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'colleges', school.id);

        await updateDoc(docRef, {
          website: school.website || `https://${rawDomain}`,
          logoUrl,
          updatedAt: Date.now(),
        });
        updatedCount++;
      }
    }

    alert(`Done! Saved official domains & logos for ${updatedCount} schools.`);
  } catch (err) {
    alert('Batch logo finder error: ' + err.message);
  } finally {
    setFindingLogos(false);
    setLogoProgress('');
  }
};
  // Live Firestore Listener
  useEffect(() => {
    if (!db || !appId) {
      setLoading(false);
      return;
    }
    const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'colleges');
    const unsub = onSnapshot(
      colRef,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        setColleges(list);
        setLoading(false);
      },
      (err) => {
        console.error('[AdminCollegeManager] colleges listener error:', err);
        setStatusMsg({
          type: 'error',
          text: `Unable to load live colleges from Firestore: ${err?.message || 'Permission or network error.'}`,
        });
        setLoading(false);
      }
    );
    return () => unsub();
  }, [db, appId]);
  useEffect(() => {
    if (!isAdminSubscriptionsReady) return undefined;

    const pendingPath = `artifacts/${appId}/public/data/pendingCollegeUpdates`;
    const queuePath = `artifacts/${appId}/public/data/collegeScanQueue`;
    const sanctioningQueuePath = `artifacts/${appId}/public/data/sanctioningScanQueue`;
    const metaPath = `artifacts/${appId}/public/data/scannerMeta/colleges`;

    const pendingRef = collection(db, 'artifacts', appId, 'public', 'data', 'pendingCollegeUpdates');
    const queueRef = collection(db, 'artifacts', appId, 'public', 'data', 'collegeScanQueue');
    const sanctioningQueueRef = collection(db, 'artifacts', appId, 'public', 'data', 'sanctioningScanQueue');
    const metaRef = doc(db, 'artifacts', appId, 'public', 'data', 'scannerMeta', 'colleges');

    const logPermissionContext = (label, firestorePath, err) => {
      console.error(`[AdminCollegeManager] ${label} listener error`, {
        path: firestorePath,
        code: err?.code || 'unknown',
        message: err?.message || 'Permission error',
        uid: activeAdminUser?.uid || null,
        email: activeAdminUser?.email || null,
      });
    };

    const unsubPending = onSnapshot(
      pendingRef,
      (snap) => {
        setPendingReadError('');
        const items = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((item) => item.status === 'pending')
          .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        setPendingUpdates(items);
      },
      (err) => {
        logPermissionContext('pendingCollegeUpdates', pendingPath, err);
        setPendingReadError(err?.message || `Unable to read ${pendingPath}`);
      }
    );

    const unsubQueue = onSnapshot(
      queueRef,
      (snap) => {
        setQueueReadError('');
        const items = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((item) => item.status === 'pending')
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setCollegeQueue(items);
      },
      (err) => {
        logPermissionContext('collegeScanQueue', queuePath, err);
        setQueueReadError(err?.message || `Unable to read ${queuePath}`);
      }
    );

    const unsubSanctioningQueue = onSnapshot(
      sanctioningQueueRef,
      (snap) => {
        const items = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((item) => item.status === 'pending')
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setSanctioningQueue(items);
      },
      (err) => {
        logPermissionContext('sanctioningScanQueue', sanctioningQueuePath, err);
      }
    );

    const unsubMeta = onSnapshot(
      metaRef,
      (snap) => {
        setMetaReadError('');
        setScannerMeta(snap.exists() ? snap.data() : null);
      },
      (err) => {
        logPermissionContext('scannerMeta/colleges', metaPath, err);
        setMetaReadError(err?.message || `Unable to read ${metaPath}`);
      }
    );

    return () => {
      unsubPending();
      unsubQueue();
      unsubSanctioningQueue();
      unsubMeta();
    };
  }, [db, appId, isAdminSubscriptionsReady, activeAdminUser?.uid, activeAdminUser?.email]);
  const filteredColleges = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return colleges.filter((c) => {
      const matchesTerm =
        !term ||
        (c.name || '').toLowerCase().includes(term) ||
        (c.state || '').toLowerCase().includes(term) ||
        (c.coach || '').toLowerCase().includes(term);
      const matchesDiv =
        divisionFilter === 'All' ||
        new RegExp(`\\b${divisionFilter}\\b`, 'i').test(c.division || '');
      return matchesTerm && matchesDiv;
    });
  }, [colleges, searchTerm, divisionFilter]);
  const handleRunRadarNow = async () => {
    if (!app) return;
    setScanningRadar(true);
    setStatusMsg(null);
    try {
      const scanFn = httpsCallable(getFunctions(app), 'scanCollegesNow', { timeout: 180000 });
      const { data } = await scanFn({ appId });
      if (data?.lastRunAt) {
        setScannerMeta((prev) => ({
          ...(prev || {}),
          lastRunAt: data.lastRunAt,
          lastRunStatus: data.lastRunStatus || (data.success ? 'success' : 'error'),
          lastRunError: data.lastRunError || '',
          lastRunBy: data.lastRunBy || activeAdminUser?.email || activeAdminUser?.uid || '',
          newStagedCount: data.newStagedCount ?? data.added ?? 0,
          warnings: Array.isArray(data.warnings) ? data.warnings : [],
        }));
      }
      const staged = data?.newStagedCount ?? data?.added ?? 0;
      const errDetail = data?.lastRunError
        ? ` (${data.lastRunError})`
        : Array.isArray(data?.warnings) && data.warnings.length > 0
        ? ` (${data.warnings.length} feed notice${data.warnings.length > 1 ? 's' : ''})`
        : '';
      setStatusMsg({
        type: data?.lastRunStatus === 'error' ? 'error' : 'success',
        text: staged > 0
          ? `College scan complete: staged ${staged} new school or field update${staged > 1 ? 's' : ''} for side-by-side review.${errDetail}`
          : data?.lastRunStatus === 'error'
          ? `College scan finished with errors: ${data.lastRunError || 'All RSS feeds failed.'}`
          : `College scan complete: 0 new updates found (${data?.scannedCount ?? 0} articles checked).${errDetail}`
      });
    } catch (err) {
      setStatusMsg({ type: 'error', text: 'College scan failed: ' + err.message });
    } finally {
      setScanningRadar(false);
    }
  };

  const getQueueDraft = (item) => queueDrafts[item.id] || buildQueueDraftFromItem(item);

  const updateQueueDraft = (item, field, value) => {
    setQueueDrafts((prev) => ({
      ...prev,
      [item.id]: {
        ...(prev[item.id] || buildQueueDraftFromItem(item)),
        [field]: value,
      },
    }));
  };

  // Transactional Approve & Merge from collegeScanQueue -> live colleges doc (with inline reviewed edits)
  const handleApproveAndMergeQueueItem = async (item) => {
    if (!db || !item?.id) return;
    setBusyQueueId(item.id);
    setStatusMsg(null);
    const draft = getQueueDraft(item);
    try {
      const queueDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'collegeScanQueue', item.id);
      const collegesColRef = collection(db, 'artifacts', appId, 'public', 'data', 'colleges');

      const mergeResult = await runTransaction(db, async (tx) => {
        const queueSnap = await tx.get(queueDocRef);
        if (!queueSnap.exists()) {
          throw new Error('Queue item no longer exists.');
        }
        const queueData = queueSnap.data() || {};
        if (queueData.status !== 'pending') {
          throw new Error(`Queue item is already ${queueData.status}.`);
        }

        const now = Date.now();
        const proposed = queueData.proposedValues || {};
        const current = queueData.currentValues || {};

        const cleanHeadCoach = String(draft.headCoach ?? proposed.headCoach ?? '').trim();
        const cleanEmail = String(draft.email ?? proposed.email ?? '').trim();
        const cleanDivision = String(draft.division ?? proposed.division ?? '').trim();
        const cleanStatus = String(draft.status ?? proposed.status ?? '').trim();
        const cleanSchoolName = String(draft.schoolName ?? queueData.schoolName ?? proposed.name ?? '').trim();
        const cleanState = String(draft.state ?? queueData.state ?? proposed.state ?? '').trim().toUpperCase().slice(0, 2);
        const cleanConference = String(draft.conference ?? queueData.conference ?? proposed.conference ?? '').trim();
        const cleanPhone = String(draft.phone ?? queueData.phone ?? proposed.phone ?? '').trim();
        const cleanWebsite = sanitizeMergedCollegeWebsite(
          String(draft.website ?? queueData.website ?? '').trim(),
          queueData.sourceUrl || item.sourceUrl || ''
        );
        const cleanQuestionnaire = safeHttpUrl(String(draft.questionnaireUrl ?? queueData.questionnaireUrl ?? '').trim()) || '';

        let targetCollegeRef;
        let actionType = 'updated';

        if (queueData.collegeId) {
          targetCollegeRef = doc(collegesColRef, queueData.collegeId);
          const collegeSnap = await tx.get(targetCollegeRef);
          if (!collegeSnap.exists()) {
            throw new Error(`Target college (${queueData.collegeId}) not found.`);
          }

          const updates = { updatedAt: now };
          if (cleanHeadCoach && cleanHeadCoach !== (current.headCoach || '')) {
            updates.coach = cleanHeadCoach;
            updates.headCoach = cleanHeadCoach;
          }
          if (cleanEmail && cleanEmail !== (current.email || '')) {
            updates.email = cleanEmail;
          }
          if (cleanDivision && cleanDivision !== (current.division || '')) {
            updates.division = cleanDivision;
          }
          if (cleanStatus && cleanStatus !== (current.status || '')) {
            updates.status = cleanStatus;
          }
          if (cleanConference) updates.conference = cleanConference;
          if (cleanPhone) updates.phone = cleanPhone;
          if (cleanWebsite) updates.website = cleanWebsite;
          if (cleanQuestionnaire) updates.questionnaireUrl = cleanQuestionnaire;

          tx.update(targetCollegeRef, updates);
        } else {
          targetCollegeRef = doc(collegesColRef);
          actionType = 'created';
          tx.set(targetCollegeRef, {
            name: cleanSchoolName || 'Unnamed College',
            state: cleanState,
            division: cleanDivision || 'NCAA DIII',
            conference: cleanConference,
            coach: cleanHeadCoach || 'TBA',
            headCoach: cleanHeadCoach || 'TBA',
            email: cleanEmail,
            phone: cleanPhone,
            status: cleanStatus || 'Announced',
            website: cleanWebsite,
            questionnaireUrl: cleanQuestionnaire,
            createdAt: now,
            updatedAt: now,
          });
        }

        tx.update(queueDocRef, {
          status: 'merged',
          mergedAt: now,
          mergedCollegeId: targetCollegeRef.id,
          mergedValues: {
            schoolName: cleanSchoolName,
            state: cleanState,
            conference: cleanConference,
            headCoach: cleanHeadCoach,
            email: cleanEmail,
            phone: cleanPhone,
            division: cleanDivision,
            status: cleanStatus,
            website: cleanWebsite,
            questionnaireUrl: cleanQuestionnaire,
          },
          updatedAt: now,
        });

        return { actionType, collegeId: targetCollegeRef.id, schoolName: cleanSchoolName || item.schoolName };
      });

      setQueueDrafts((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      if (app) {
        try {
          const hookFn = httpsCallable(getFunctions(app), 'adminTriggerEventDeployHook');
          await hookFn({ appId, eventId: mergeResult.collegeId, reason: 'college_approved' });
        } catch (hookErr) {
          console.warn('Deploy hook skipped after college merge:', hookErr?.message || hookErr);
        }
      }
      setStatusMsg({
        type: 'success',
        text: `Approved & merged "${mergeResult.schoolName}" (${mergeResult.actionType} live directory record).`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: `Merge failed: ${err?.message || 'Unable to merge queue item.'}`,
      });
    } finally {
      setBusyQueueId(null);
    }
  };

  const handleRejectQueueItem = async (item) => {
    if (!db || !item?.id) return;
    setBusyQueueId(item.id);
    setStatusMsg(null);
    try {
      await updateDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'collegeScanQueue', item.id),
        {
          status: 'rejected',
          rejectedAt: Date.now(),
          updatedAt: Date.now(),
        }
      );
      setStatusMsg({
        type: 'success',
        text: `Rejected proposed update for "${item.schoolName}".`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: `Reject failed: ${err?.message || 'Unable to reject queue item.'}`,
      });
    } finally {
      setBusyQueueId(null);
    }
  };

  const handleApproveSanctioningItem = async (item) => {
    if (!db || !item?.id || !item?.stateSlug) return;
    setBusyQueueId(item.id);
    setStatusMsg(null);
    try {
      const todayIso = new Date().toISOString().split('T')[0];
      const now = Date.now();
      const targetStateRef = doc(db, 'artifacts', appId, 'public', 'data', 'state_sanctioning', item.stateSlug);
      const stateUpdate = {
        stateSlug: item.stateSlug,
        stateCode: item.stateCode || '',
        stateName: item.stateName || item.stateSlug,
        status: item.proposedStatus || 'sanctioned',
        lastUpdated: todayIso,
        updatedAt: now,
      };
      if (item.proposedSanctionedYear) {
        stateUpdate.sanctionedYear = Number(item.proposedSanctionedYear);
      }
      if (safeHttpUrl(item.sourceUrl)) {
        stateUpdate.lastNewsUrl = safeHttpUrl(item.sourceUrl);
      }
      await setDoc(targetStateRef, stateUpdate, { merge: true });
      await updateDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'sanctioningScanQueue', item.id),
        { status: 'merged', mergedAt: now, updatedAt: now }
      );
      if (app) {
        try {
          const hookFn = httpsCallable(getFunctions(app), 'adminTriggerEventDeployHook');
          await hookFn({ appId, eventId: item.stateSlug, reason: 'sanctioning_approved' });
        } catch (hookErr) {
          console.warn('Deploy hook skipped after sanctioning approval:', hookErr?.message || hookErr);
        }
      }
      setStatusMsg({
        type: 'success',
        text: `Approved & updated high school sanctioning status for ${item.stateName}.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: `Sanctioning merge failed: ${err?.message || 'Unable to update state_sanctioning.'}`,
      });
    } finally {
      setBusyQueueId(null);
    }
  };

  const handleRejectSanctioningItem = async (item) => {
    if (!db || !item?.id) return;
    setBusyQueueId(item.id);
    setStatusMsg(null);
    try {
      await updateDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'sanctioningScanQueue', item.id),
        { status: 'rejected', rejectedAt: Date.now(), updatedAt: Date.now() }
      );
      setStatusMsg({
        type: 'success',
        text: `Rejected state sanctioning alert for ${item.stateName || item.stateSlug}.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text: `Reject failed: ${err?.message || 'Unable to reject sanctioning item.'}`,
      });
    } finally {
      setBusyQueueId(null);
    }
  };

  const handleDismissPending = async (pendingId) => {
    if (!db) return;
    await updateDoc(
      doc(db, 'artifacts', appId, 'public', 'data', 'pendingCollegeUpdates', pendingId),
      { status: 'dismissed', reviewedAt: Date.now() }
    );
    if (activePendingId === pendingId) setActivePendingId(null);
  };

  const handleStartFromPending = (item) => {
    const rawHeadline = item.title || item.headline || item.sourceTitle || '';
    const cleanHeadline = rawHeadline.replace(/\s*[-|]\s*[^-|]+$/, '').trim();
    const hints = parseCollegeHintsFromHeadline(rawHeadline, item.type || '');
    const candidateName = item.schoolName || item.collegeName || item.school || hints.schoolName || cleanHeadline;

    // If this matches an existing college in Firestore, pre-fill its current fields too
    const existingMatch = colleges.find(
      (c) =>
        normalizeName(c.name) === normalizeName(candidateName) ||
        (c.name && c.name.length >= 5 && rawHeadline.toLowerCase().includes(c.name.toLowerCase()))
    );

    setEditingId(existingMatch ? existingMatch.id : null);
    setActivePendingId(item.id);
    setForm({
      ...EMPTY_FORM,
      name: existingMatch?.name || candidateName,
      state: item.state || existingMatch?.state || '',
      division: item.division || hints.division || existingMatch?.division || 'NCAA DIII',
      conference: item.conference || existingMatch?.conference || '',
      coach: item.headCoach || item.coach || hints.headCoach || existingMatch?.coach || '',
      email: item.email || existingMatch?.email || '',
      phone: item.phone || existingMatch?.phone || '',
      questionnaireUrl: item.questionnaireUrl || existingMatch?.questionnaireUrl || '',
    });
    setStatusMsg({
      type: 'success',
      text: existingMatch
        ? `Pre-filled existing program "${existingMatch.name}" from alert. Review changes and click Save.`
        : 'Pre-filled program form from alert. Review details and click Add Program to publish and clear this alert.'
    });
  };
  // --- MANUAL SAVE (ADD OR UPDATE) ---
  const handleSaveCollege = async (e) => {
    e.preventDefault();
    const reportOutcome = (msg) => {
      setFormSaveStatus(msg);
      setStatusMsg(msg);
    };

    if (!db || !appId) {
      reportOutcome({
        type: 'error',
        text: 'Save failed: Firestore is not connected. Refresh the page and verify your admin session.',
      });
      return;
    }

    const trimmedName = (form.name || '').trim();
    if (!trimmedName) {
      reportOutcome({
        type: 'error',
        text: 'School Name is required before saving.',
      });
      return;
    }

    const trimmedEmail = (form.email || '').trim();
    if (trimmedEmail) {
      const hasSpaces = /\s/.test(trimmedEmail);
      const parts = trimmedEmail.split('@');
      const isBasicEmail =
        !hasSpaces &&
        parts.length === 2 &&
        parts[0].length > 0 &&
        parts[1].includes('.') &&
        !parts[1].startsWith('.') &&
        !parts[1].endsWith('.');
      if (!isBasicEmail) {
        reportOutcome({
          type: 'error',
          text: 'Coach Email must be a valid email address with no spaces (e.g. coach@university.edu).',
        });
        return;
      }
    }

    setSaving(true);
    setFormSaveStatus(null);
    setStatusMsg(null);
    try {
      const payload = {
        name: trimmedName,
        state: (form.state || '').trim().toUpperCase(),
        division: form.division || 'NCAA DIII',
        conference: (form.conference || '').trim(),
        coach: (form.coach || '').trim() || 'TBA',
        email: trimmedEmail,
        phone: (form.phone || '').trim(),
        questionnaireUrl: (form.questionnaireUrl || '').trim(),
        updatedAt: Date.now()
      };

      const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'colleges');
      if (editingId) {
        await updateDoc(doc(colRef, editingId), payload);
        reportOutcome({ type: 'success', text: `Saved changes for ${payload.name}.` });
      } else {
        // Deduplicate by school name on manual add
        const existing = colleges.find(
          (c) => normalizeName(c.name) === normalizeName(payload.name)
        );
        if (existing) {
          await updateDoc(doc(colRef, existing.id), payload);
          reportOutcome({ type: 'success', text: `${payload.name} already existed — updated in place.` });
        } else {
          await addDoc(colRef, { ...payload, createdAt: Date.now() });
          reportOutcome({ type: 'success', text: `Added ${payload.name} to live directory.` });
        }
      }
      setForm(EMPTY_FORM);
      setEditingId(null);
    } catch (err) {
      reportOutcome({ type: 'error', text: 'Save failed: ' + (err?.message || 'Unable to write to Firestore.') });
    } finally {
      setSaving(false);
    }
  };

  const handleEditClick = (college) => {
    setEditingId(college.id);
    setFormSaveStatus(null);
    setForm({
      name: college.name || '',
      state: college.state || '',
      division: college.division || 'NCAA DIII',
      conference: college.conference || '',
      coach: college.coach || '',
      email: college.email || '',
      phone: college.phone || '',
      questionnaireUrl: college.questionnaireUrl || ''
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteCollege = async (college) => {
    if (!window.confirm(`Remove ${college.name} from the college directory?`)) return;
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'colleges', college.id));
      if (editingId === college.id) {
        setEditingId(null);
        setForm(EMPTY_FORM);
      }
    } catch (err) {
      alert('Delete failed: ' + err.message);
    }
  };

  // --- SHARED BATCH UPSERT WITH DEDUPLICATION ---
  const batchUpsertColleges = async (records) => {
    if (!db || records.length === 0) return;
    setImporting(true);
    setStatusMsg(null);
    try {
      const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'colleges');
      const existingByKey = new Map(
        colleges.map((c) => [normalizeName(c.name), c])
      );

      let added = 0;
      let updated = 0;
      const CHUNK_SIZE = 400; // Firestore batch limit is 500

      for (let i = 0; i < records.length; i += CHUNK_SIZE) {
        const chunk = records.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);

        chunk.forEach((rec) => {
          if (!rec.name || !rec.name.trim()) return;
          const key = normalizeName(rec.name);
          const existing = existingByKey.get(key);

          const payload = {
            name: rec.name.trim(),
            state: (rec.state || '').trim().toUpperCase(),
            division: (rec.division || 'NCAA DIII').trim(),
            conference: (rec.conference || '').trim(),
            coach: (rec.coach || '').trim() || 'TBA',
            email: (rec.email || '').trim(),
            phone: (rec.phone || '').trim(),
            questionnaireUrl: (rec.questionnaireUrl || '').trim(),
            updatedAt: Date.now()
          };

          if (existing) {
            batch.update(doc(colRef, existing.id), payload);
            updated++;
          } else {
            const newDocRef = doc(colRef);
            batch.set(newDocRef, { ...payload, createdAt: Date.now() });
            existingByKey.set(key, { id: newDocRef.id, ...payload });
            added++;
          }
        });

        await batch.commit();
      }

      setStatusMsg({
        type: 'success',
        text: `Import complete: ${added} new schools added, ${updated} existing schools updated.`
      });
    } catch (err) {
      setStatusMsg({ type: 'error', text: 'Bulk import failed: ' + err.message });
    } finally {
      setImporting(false);
    }
  };

  // --- 1-CLICK SEED FROM colleges.json ---
  const handleSeedFromJson = async () => {
    const ok = window.confirm(
      `Import all ${COLLEGES_JSON.length} schools from colleges.json into Firestore? Existing schools will be updated without creating duplicates.`
    );
    if (!ok) return;
    await batchUpsertColleges(COLLEGES_JSON);
  };

  // --- BULK CSV UPLOAD ---
  const handleCsvUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      const text = String(event.target?.result || '').replace(/\r/g, '');
      const lines = text.split('\n').filter((l) => l.trim().length > 0);
      if (lines.length < 2) {
        setStatusMsg({ type: 'error', text: 'CSV must include a header row and at least one school.' });
        return;
      }

      const headers = parseCSVLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
      const findCol = (aliases) => headers.findIndex((h) => aliases.includes(h));

      const nameIdx = findCol(['name', 'school', 'schoolname', 'college', 'university', 'program']);
      const stateIdx = findCol(['state', 'st', 'location']);
      const divIdx = findCol(['division', 'div', 'level', 'association']);
      const confIdx = findCol(['conference', 'conf']);
      const coachIdx = findCol(['coach', 'headcoach', 'coachname']);
      const emailIdx = findCol(['email', 'coachemail', 'contactemail']);
      const phoneIdx = findCol(['phone', 'coachphone']);
      const questIdx = findCol(['questionnaire', 'questionnaireurl', 'recruitingurl', 'url']);

      if (nameIdx === -1) {
        setStatusMsg({
          type: 'error',
          text: 'Could not find a "Name" or "School" column in your CSV header.'
        });
        return;
      }

      const parsedRecords = lines.slice(1).map((line) => {
        const cols = parseCSVLine(line);
        return {
          name: cols[nameIdx] || '',
          state: stateIdx !== -1 ? cols[stateIdx] : '',
          division: divIdx !== -1 ? cols[divIdx] : 'NCAA DIII',
          conference: confIdx !== -1 ? cols[confIdx] : '',
          coach: coachIdx !== -1 ? cols[coachIdx] : '',
          email: emailIdx !== -1 ? cols[emailIdx] : '',
          phone: phoneIdx !== -1 ? cols[phoneIdx] : '',
          questionnaireUrl: questIdx !== -1 ? cols[questIdx] : ''
        };
      }).filter((r) => r.name.trim().length > 0);

      await batchUpsertColleges(parsedRecords);
      e.target.value = '';
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-8 animate-in fade-in">
      {/* TOP ACTION BAR: SEED + CSV UPLOAD */}
      <div className="bg-slate-900 text-white rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400 flex items-center gap-1.5">
            <GraduationCap size={14} /> Live College Directory Database
          </span>
          <h3 className="text-xl font-extrabold uppercase tracking-tight mt-1">
            {colleges.length} Programs in Firestore
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            Upload a CSV (columns: Name, State, Division, Coach, Email) or sync your built-in 320-school list. Duplicates are automatically merged by school name.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleSeedFromJson}
            disabled={importing}
            className="bg-white/10 hover:bg-white/20 disabled:opacity-50 text-white text-[11px] font-bold uppercase tracking-wider px-4 py-2.5 rounded-xl flex items-center gap-2 transition-colors border border-white/15"
          >
            {importing ? <Loader2 size={14} className="animate-spin" /> : <Database size={14} className="text-emerald-400" />}
            Sync {COLLEGES_JSON.length} from JSON
          </button>

          <label className="cursor-pointer bg-[#0A192F] hover:bg-[#132F4C] text-white text-[11px] font-bold uppercase tracking-wider px-4 py-2.5 rounded-xl flex items-center gap-2 transition-colors shadow-md">
            <Upload size={14} /> Bulk Upload CSV
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvUpload}
              disabled={importing}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {statusMsg && (
        <div className={`p-4 rounded-2xl text-xs font-bold flex items-center gap-2 border ${
          statusMsg.type === 'success'
            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
            : 'bg-rose-50 text-rose-800 border-rose-200'
        }`}>
          <CheckCircle2 size={16} className="shrink-0" />
          {statusMsg.text}
        </div>
      )}
      {/* COLLEGE SCANNER PENDING QUEUE (collegeScanQueue) */}
      <div
        data-testid="college-scan-queue-section"
        className="bg-slate-50/70 border border-slate-200 rounded-2xl p-5 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="text-[10px] font-black uppercase tracking-widest text-[#007A99] flex items-center gap-1.5">
              <Radar size={14} /> College Scanner Pending Queue (collegeScanQueue)
            </span>
            <h4 className="text-sm font-extrabold text-slate-900 mt-0.5">
              {collegeQueue.length} Pending Diff{collegeQueue.length !== 1 ? 's' : ''} Staged for Side-by-Side Review
            </h4>
            <div
              data-testid="college-scanner-last-run"
              className="mt-1.5 flex flex-wrap items-center gap-2.5 text-[11px] font-semibold text-slate-500"
            >
              <span className="inline-flex items-center gap-1">
                <Clock size={11} className="text-[#007A99]" />
                Last Scan: {formatScannerTimestamp(scannerMeta?.lastRunAt)}
              </span>
              {scannerMeta?.lastRunStatus && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                    scannerMeta.lastRunStatus === 'success'
                      ? 'bg-emerald-100 text-emerald-800'
                      : scannerMeta.lastRunStatus === 'partial'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {scannerMeta.lastRunStatus}
                </span>
              )}
              {typeof scannerMeta?.newStagedCount === 'number' && (
                <span className="text-slate-500">
                  Last staged: {scannerMeta.newStagedCount}
                </span>
              )}
              {scannerMeta?.lastRunBy && (
                <span className="text-slate-400">
                  By: {scannerMeta.lastRunBy}
                </span>
              )}
            </div>
            {metaReadError && (
              <p className="mt-1.5 text-[11px] font-semibold text-rose-700 break-words">
                Metadata sync error ({`artifacts/${appId}/public/data/scannerMeta/colleges`}): {metaReadError}
              </p>
            )}
            {queueReadError && (
              <p className="mt-1.5 text-[11px] font-semibold text-rose-700 break-words">
                Queue sync error ({`artifacts/${appId}/public/data/collegeScanQueue`}): {queueReadError}
              </p>
            )}
            {(scannerMeta?.lastRunError || (Array.isArray(scannerMeta?.warnings) && scannerMeta.warnings.length > 0)) && (
              <p className="mt-1.5 text-[11px] font-semibold text-amber-800 break-words">
                {scannerMeta?.lastRunError
                  ? `Last error: ${scannerMeta.lastRunError}`
                  : `Feed notices: ${scannerMeta.warnings.join(' | ')}`}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="college-scan-now-btn"
              onClick={handleRunRadarNow}
              disabled={scanningRadar}
              className="bg-slate-900 hover:bg-[#132F4C] disabled:bg-slate-400 text-white text-[10px] font-bold uppercase tracking-wider px-4 py-2.5 rounded-xl flex items-center gap-1.5 transition-colors shadow-sm"
            >
              {scanningRadar ? <><Loader2 size={13} className="animate-spin" /> Scanning Colleges...</> : <><Radar size={13} /> Scan Now</>}
            </button>
            <button
              type="button"
              onClick={handleBatchFindLogos}
              disabled={findingLogos}
              className="bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-400 text-white text-[11px] font-bold uppercase tracking-wider px-4 py-2.5 rounded-xl flex items-center gap-2 transition-colors shadow-sm"
            >
              {findingLogos ? (logoProgress || 'Finding Logos...') : 'Auto-Find Missing Logos'}
            </button>
            <button
              type="button"
              onClick={handleEnrichBatch}
              disabled={enriching}
              className="bg-[#0A192F] hover:bg-[#132F4C] disabled:bg-slate-400 text-white text-[11px] font-bold uppercase tracking-wider px-4 py-2.5 rounded-xl flex items-center gap-2 transition-colors shadow-sm"
            >
              {enriching ? (
                <><Loader2 size={13} className="animate-spin" /> Enriching 4 Schools...</>
              ) : (
                'Auto-Fill Missing Info (Batch of 4)'
              )}
            </button>
          </div>
        </div>

        {/* SIDE-BY-SIDE DIFF CARDS (collegeScanQueue) */}
        {collegeQueue.length > 0 ? (
          <div className="space-y-4 max-h-[680px] overflow-y-auto pr-1">
            {collegeQueue.map((item) => {
              const currentVals = item.currentValues || {};
              const draft = getQueueDraft(item);
              const changedSet = new Set(Array.isArray(item.changedFields) ? item.changedFields : []);
              const isBusy = busyQueueId === item.id;
              const safeSource = safeHttpUrl(item.sourceUrl);
              const isNewSchool = !item.collegeId;

              return (
                <div
                  key={item.id}
                  data-testid={`college-queue-item-${item.id}`}
                  className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-2xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 mb-1">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider ${
                            item.collegeId
                              ? 'bg-slate-100 text-[#0A192F]'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {item.collegeId ? 'Field Update' : 'New Program'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                            item.validationStatus === 'passed'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {item.validationStatus || 'needs_review'}
                        </span>
                        {safeSource && (
                          <a
                            href={safeSource}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] font-bold text-[#007A99] hover:underline inline-flex items-center gap-1"
                          >
                            Verify Source <ExternalLink size={10} />
                          </a>
                        )}
                      </div>
                      <h5 className="text-sm font-extrabold text-slate-900">
                        {draft.schoolName || item.schoolName} {draft.state ? `(${draft.state})` : ''}
                      </h5>
                      {item.sourceTitle && (
                        <p className="text-xs text-slate-500 mt-0.5 break-words">{item.sourceTitle}</p>
                      )}
                      {(item.summary || item.description) && (
                        <p
                          data-testid={`college-queue-summary-${item.id}`}
                          className="mt-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 leading-relaxed"
                        >
                          {item.summary || item.description}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        data-testid={`college-queue-approve-${item.id}`}
                        onClick={() => handleApproveAndMergeQueueItem(item)}
                        disabled={isBusy}
                        className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                      >
                        {isBusy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                        Approve &amp; Merge
                      </button>
                      <button
                        type="button"
                        data-testid={`college-queue-reject-${item.id}`}
                        onClick={() => handleRejectQueueItem(item)}
                        disabled={isBusy}
                        className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-700 hover:text-rose-700 disabled:opacity-50 text-xs font-bold inline-flex items-center gap-1 transition-colors"
                      >
                        <X size={13} /> Reject
                      </button>
                    </div>
                  </div>

                  {/* PRE-FILLED PROGRAM METADATA INPUTS (ALWAYS SHOWN FOR NEW SCHOOLS, OR WHEN EXTRACTED) */}
                  {(isNewSchool || item.conference || item.phone || item.website || item.questionnaireUrl) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 bg-slate-50/70 border border-slate-200 rounded-lg p-3">
                      {isNewSchool && (
                        <>
                          <div>
                            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                              School Name
                            </label>
                            <input
                              type="text"
                              value={draft.schoolName}
                              onChange={(e) => updateQueueDraft(item, 'schoolName', e.target.value)}
                              className="w-full bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#00E5FF]"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                              State (2-Letter)
                            </label>
                            <input
                              type="text"
                              maxLength={2}
                              placeholder="NJ"
                              value={draft.state}
                              onChange={(e) => updateQueueDraft(item, 'state', e.target.value.toUpperCase())}
                              className="w-full bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-xs font-semibold text-slate-900 uppercase focus:outline-none focus:border-[#00E5FF]"
                            />
                          </div>
                        </>
                      )}
                      <div>
                        <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                          Conference
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Sun Conference"
                          value={draft.conference}
                          onChange={(e) => updateQueueDraft(item, 'conference', e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#00E5FF]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                          Phone
                        </label>
                        <input
                          type="text"
                          placeholder="Optional direct phone"
                          value={draft.phone}
                          onChange={(e) => updateQueueDraft(item, 'phone', e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#00E5FF]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                          Official Website
                        </label>
                        <input
                          type="url"
                          placeholder="https://school.edu/athletics"
                          value={draft.website}
                          onChange={(e) => updateQueueDraft(item, 'website', e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#00E5FF]"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                          Questionnaire URL
                        </label>
                        <input
                          type="url"
                          placeholder="https://..."
                          value={draft.questionnaireUrl}
                          onChange={(e) => updateQueueDraft(item, 'questionnaireUrl', e.target.value)}
                          className="w-full bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#00E5FF]"
                        />
                      </div>
                    </div>
                  )}

                  {/* SIDE-BY-SIDE DIFF TABLE (CURRENT VS. INLINE EDITABLE PROPOSED) */}
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                          <th className="py-2 px-3 w-32">Field</th>
                          <th className="py-2 px-3 w-1/3">Current</th>
                          <th className="py-2 px-3">Proposed (Editable)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {QUEUE_DIFF_FIELDS.map(({ key, label }) => {
                          const cur = currentVals[key] || '';
                          const propVal = draft[key] ?? '';
                          const isChanged = changedSet.has(key) || (cur !== propVal && Boolean(propVal));
                          return (
                            <tr
                              key={key}
                              className={isChanged ? 'bg-cyan-50/40' : 'bg-white'}
                            >
                              <td className="py-2 px-3 font-bold text-slate-700">{label}</td>
                              <td className={`py-2 px-3 ${isChanged && cur ? 'text-rose-700 line-through' : 'text-slate-500'}`}>
                                {cur || <span className="italic text-slate-400">Empty</span>}
                              </td>
                              <td className="py-1.5 px-3">
                                {key === 'division' ? (
                                  <select
                                    aria-label={`Proposed ${label}`}
                                    value={propVal}
                                    onChange={(e) => updateQueueDraft(item, key, e.target.value)}
                                    className="w-full bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#00E5FF]"
                                  >
                                    <option value="">Unchanged / Select Division</option>
                                    {DIVISIONS.map((d) => (
                                      <option key={d} value={d}>{d}</option>
                                    ))}
                                  </select>
                                ) : key === 'status' ? (
                                  <select
                                    aria-label={`Proposed ${label}`}
                                    value={propVal}
                                    onChange={(e) => updateQueueDraft(item, key, e.target.value)}
                                    className="w-full bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#00E5FF]"
                                  >
                                    <option value="">Unchanged / Select Status</option>
                                    {COLLEGE_STATUS_OPTIONS.map((st) => (
                                      <option key={st} value={st}>{st}</option>
                                    ))}
                                  </select>
                                ) : (
                                  <input
                                    type={key === 'email' ? 'email' : 'text'}
                                    aria-label={`Proposed ${label}`}
                                    placeholder={key === 'email' ? 'coach@school.edu' : `Enter ${label.toLowerCase()}`}
                                    value={propVal}
                                    onChange={(e) => updateQueueDraft(item, key, e.target.value)}
                                    className={`w-full bg-white border border-slate-200 rounded-md px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:border-[#00E5FF] ${
                                      isChanged ? 'text-emerald-900 border-emerald-300' : 'text-slate-900'
                                    }`}
                                  />
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        ) : queueReadError ? (
          <p className="text-xs font-semibold text-rose-700">
            Unable to load pending scanner records from <code>collegeScanQueue</code>. Check browser console for path and UID diagnostics.
          </p>
        ) : (
          <p className="text-xs font-semibold text-slate-600">
            All caught up. Click <strong>Scan Now</strong> to check for newly announced programs or coaching changes.
          </p>
        )}
      </div>

      {/* STATE SANCTIONING SCANNER QUEUE (sanctioningScanQueue) */}
      {sanctioningQueue.length > 0 && (
        <div
          data-testid="sanctioning-scan-queue-section"
          className="bg-emerald-50/40 border border-emerald-200/80 rounded-2xl p-5 space-y-3"
        >
          <h5 className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
            High School State Sanctioning Queue ({sanctioningQueue.length})
          </h5>
          <div className="space-y-3">
            {sanctioningQueue.map((item) => (
              <div
                key={item.id}
                className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#0A192F]">
                    {item.stateName} ({item.stateCode}) - Proposed: <span className="uppercase text-emerald-700">{item.proposedStatus}</span>
                    {item.proposedSanctionedYear ? ` (${item.proposedSanctionedYear})` : ''}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 truncate">{item.sourceTitle}</p>
                  {safeHttpUrl(item.sourceUrl) && (
                    <a
                      href={safeHttpUrl(item.sourceUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#007A99] hover:underline mt-1"
                    >
                      Source Article <ExternalLink size={11} />
                    </a>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyQueueId === item.id}
                    onClick={() => handleApproveSanctioningItem(item)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase tracking-wider"
                  >
                    Approve &amp; Merge
                  </button>
                  <button
                    type="button"
                    disabled={busyQueueId === item.id}
                    onClick={() => handleRejectSanctioningItem(item)}
                    className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 text-xs font-bold uppercase tracking-wider"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SEPARATE QUEUE: COMMUNITY / MANUAL COLLEGE REPORTS (pendingCollegeUpdates) */}
      <div
        data-testid="community-college-reports-section"
        className="bg-amber-50/40 border border-amber-200/80 rounded-2xl p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h5 className="text-xs font-extrabold uppercase tracking-wider text-amber-900">
              Community / Manual College Reports ({pendingUpdates.length})
            </h5>
            <p className="text-[11px] font-medium text-amber-800/80 mt-0.5">
              Separate from the automated College Scanner Pending Queue above — user-submitted reports and manual alerts from <code>pendingCollegeUpdates</code>.
            </p>
          </div>
        </div>

        {pendingReadError && (
          <p className="text-[11px] font-semibold text-rose-700 break-words">
            Reports sync error ({`artifacts/${appId}/public/data/pendingCollegeUpdates`}): {pendingReadError}
          </p>
        )}

        {pendingUpdates.length > 0 ? (
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {pendingUpdates.map((item) => (
              <div key={item.id} className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-wider ${
                      item.type === 'COACH HIRE' ? 'bg-slate-100 text-[#007A99]' : 'bg-emerald-100 text-emerald-700'
                    }`}>
                      {item.type || 'REPORT'}
                    </span>
                    {safeHttpUrl(item.link) && (
                      <a
                        href={safeHttpUrl(item.link)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] font-bold text-[#007A99] hover:underline flex items-center gap-1"
                      >
                        Read Article <ExternalLink size={10} />
                      </a>
                    )}
                  </div>
                  <p className="text-xs font-bold text-slate-800 leading-snug">{item.title}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleStartFromPending(item)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold uppercase tracking-wider transition-colors"
                  >
                    Use in Form
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDismissPending(item.id)}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-600 text-[10px] font-bold uppercase tracking-wider transition-colors"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : !pendingReadError ? (
          <p className="text-xs font-medium text-amber-900/75">
            No pending community or manual college reports.
          </p>
        ) : null}
      </div>
      {/* MANUAL ADD / EDIT FORM */}
      <form noValidate onSubmit={handleSaveCollege} className="bg-slate-50/80 border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-extrabold uppercase tracking-widest text-slate-800 flex items-center gap-2">
            <Plus size={15} className="text-[#007A99]" />
            {editingId ? `Editing: ${form.name}` : 'Add or Update Single Program'}
          </h4>
          {editingId && (
            <button
              type="button"
              onClick={() => { setEditingId(null); setForm(EMPTY_FORM); setFormSaveStatus(null); }}
              className="text-xs font-bold text-slate-500 hover:text-slate-800 flex items-center gap-1"
            >
              <X size={14} /> Cancel Edit
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="sm:col-span-2">
            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-1.5">School Name *</label>
            <input
              required
              type="text"
              placeholder="e.g. Montclair State University"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:border-[#00E5FF]"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-1.5">State (2-Letter) *</label>
            <input
              required
              type="text"
              maxLength={2}
              placeholder="NJ"
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value.toUpperCase() })}
              className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold uppercase focus:outline-none focus:border-[#00E5FF]"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-1.5">Division</label>
            <select
              value={form.division}
              onChange={(e) => setForm({ ...form, division: e.target.value })}
              className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:border-[#00E5FF]"
            >
              {DIVISIONS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>

          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-1.5">Head Coach</label>
            <input
              type="text"
              placeholder="e.g. Jane Smith"
              value={form.coach}
              onChange={(e) => setForm({ ...form, coach: e.target.value })}
              className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:border-[#00E5FF]"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-1.5">Coach Email</label>
            <input
              type="email"
              placeholder="coach@university.edu"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:border-[#00E5FF]"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-1.5">Conference</label>
            <input
              type="text"
              placeholder="e.g. NJAC"
              value={form.conference}
              onChange={(e) => setForm({ ...form, conference: e.target.value })}
              className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:border-[#00E5FF]"
            />
          </div>

          <div>
            <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block mb-1.5">Questionnaire URL</label>
            <input
              type="text"
              placeholder="https://... or bare domain / TBA"
              value={form.questionnaireUrl}
              onChange={(e) => setForm({ ...form, questionnaireUrl: e.target.value })}
              className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-semibold focus:outline-none focus:border-[#00E5FF]"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <div className="flex-1 min-w-0">
            {formSaveStatus && (
              <div
                data-testid="college-form-save-status"
                role={formSaveStatus.type === 'error' ? 'alert' : 'status'}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 border ${
                  formSaveStatus.type === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-rose-50 text-rose-800 border-rose-200'
                }`}
              >
                {formSaveStatus.type === 'success' ? (
                  <CheckCircle2 size={15} className="shrink-0" aria-hidden="true" />
                ) : (
                  <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
                )}
                <span className="break-words">{formSaveStatus.text}</span>
              </div>
            )}
          </div>
          <button
            type="submit"
            disabled={saving}
            className="bg-slate-900 hover:bg-[#132F4C] disabled:bg-slate-400 text-white text-xs font-bold uppercase tracking-wider px-6 py-3 rounded-xl flex items-center justify-center gap-2 transition-colors shadow-sm shrink-0 cursor-pointer"
          >
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
            {editingId ? 'Save Changes' : 'Add Program'}
          </button>
        </div>
      </form>

      {/* SEARCHABLE LIVE DIRECTORY LIST */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search live colleges by name, state, or coach..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-11 pr-4 py-2.5 text-sm font-semibold focus:outline-none focus:border-[#00E5FF]"
            />
          </div>
          <select
            value={divisionFilter}
            onChange={(e) => setDivisionFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-bold text-slate-700 focus:outline-none focus:border-[#00E5FF]"
          >
            <option value="All">All Divisions ({colleges.length})</option>
            {DIVISIONS.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>

        {loading ? (
          <div className="py-12 text-center text-slate-400 text-xs font-bold uppercase">Loading directory...</div>
        ) : filteredColleges.length === 0 ? (
          <div className="py-12 text-center bg-slate-50 rounded-2xl border border-slate-200 text-slate-500 text-xs font-bold">
            No colleges in Firestore yet. Click "Sync {COLLEGES_JSON.length} from JSON" or "Bulk Upload CSV" above to populate your directory.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden max-h-[520px] overflow-y-auto">
            {filteredColleges.map((school) => (
              <div key={school.id} className="p-4 bg-white hover:bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h5 className="text-sm font-extrabold text-slate-900 truncate">{school.name}</h5>
                    <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[9px] font-black uppercase tracking-wider">
                      {school.division}
                    </span>
                    <span className="text-[11px] font-bold text-slate-500 flex items-center gap-0.5">
                      <MapPin size={11} className="text-[#007A99]" /> {school.state}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 font-semibold mt-1 flex flex-wrap items-center gap-3">
                    <span>Coach: <strong className="text-slate-800">{school.coach || 'TBA'}</strong></span>
                    {school.email && (
                      <span className="flex items-center gap-1 text-[#007A99]">
                        <Mail size={11} /> {school.email}
                      </span>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleEditClick(school)}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-[#132F4C] text-slate-700 hover:text-white text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 transition-colors"
                  >
                    <Edit3 size={12} /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteCollege(school)}
                    className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white transition-colors"
                    title="Delete Program"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};