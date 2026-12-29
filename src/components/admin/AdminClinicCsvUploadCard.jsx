// src/components/admin/AdminClinicCsvUploadCard.jsx
import React, { useState, useRef, useMemo } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { collection, doc, deleteField, writeBatch } from 'firebase/firestore';
import {
  Upload,
  Download,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Copy,
  Check,
  ShieldCheck,
  FileSpreadsheet,
  Send,
  RefreshCw,
} from 'lucide-react';
import {
  MAX_CLINIC_CSV_BATCH_ROWS,
  CLINIC_CSV_TEMPLATE_FILENAME,
  CLINIC_CSV_TEMPLATE_HEADERS,
  FORBIDDEN_PUBLIC_PII_KEYS,
  buildClinicCsvTemplateContent,
  parseClinicCsvDocument,
  parseClinicCsvText,
  buildClinicImportRowPlan,
  buildMailerLiteCsvContent,
} from '../../utils/clinicCsv';
import { generateRandomAccessCode } from '../../utils/accessCode';

export {
  CLINIC_CSV_TEMPLATE_HEADERS,
  buildClinicCsvTemplateContent,
  parseClinicCsvText,
  buildMailerLiteCsvContent,
};

const FIRESTORE_BATCH_ROW_CHUNK = 180; // <= 360 write ops per batch (well below Firestore's 500-op limit)
const MAX_DISPATCH_CHUNK_ROWS = 200; // matches dispatchClinicAccessCodes server cap

function buildLegacyPiiCleanupPatch(rawPublicPlayer) {
  const patch = {};
  if (!rawPublicPlayer || typeof rawPublicPlayer !== 'object') return patch;
  for (const key of FORBIDDEN_PUBLIC_PII_KEYS) {
    if (Object.prototype.hasOwnProperty.call(rawPublicPlayer, key)) {
      patch[key] = deleteField();
    }
  }
  return patch;
}

export const AdminClinicCsvUploadCard = ({
  appId,
  app,
  db,
  functions,
  dbConfigured,
  players = [],
  playerPiiById = {},
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const [cohortId, setCohortId] = useState('');
  const [clinicDate, setClinicDate] = useState(today);
  const [expiresDays, setExpiresDays] = useState(60);
  const [fileName, setFileName] = useState('');
  const [parsedDoc, setParsedDoc] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [sendToAthletes, setSendToAthletes] = useState(true);
  const [confirmingSend, setConfirmingSend] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [dispatchError, setDispatchError] = useState('');
  const [dispatchStatusByIndex, setDispatchStatusByIndex] = useState({});
  const fileInputRef = useRef(null);

  const rowPlans = useMemo(() => {
    if (!parsedDoc?.rows?.length) return [];
    return parsedDoc.rows.map((rawRow, idx) =>
      buildClinicImportRowPlan(rawRow, idx + 1, {
        players,
        playerPiiById,
        clinicCohortId: cohortId.trim(),
        clinicDate: clinicDate || today,
        clinicEvent: cohortId.trim() || 'RushLine Verified Clinic',
        clinicLocation: 'RushLine Verified Clinic',
      })
    );
  }, [parsedDoc, players, playerPiiById, cohortId, clinicDate, today]);

  const previewSummary = useMemo(() => {
    let validCount = 0;
    let createCount = 0;
    let updateCount = 0;
    let warningCount = 0;
    let errorCount = 0;

    for (const plan of rowPlans) {
      if (plan.valid) {
        validCount += 1;
        if (plan.action === 'update') updateCount += 1;
        else createCount += 1;
      } else {
        errorCount += 1;
      }
      if (plan.warnings.length > 0) {
        warningCount += 1;
      }
    }

    return { validCount, createCount, updateCount, warningCount, errorCount };
  }, [rowPlans]);

  const handleDownloadTemplate = () => {
    const csvContent = buildClinicCsvTemplateContent();
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.setAttribute('download', CLINIC_CSV_TEMPLATE_FILENAME);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    setError('');
    setResult(null);
    setCopiedCodes(false);
    setConfirmingSend(false);
    setDispatchError('');
    setDispatchStatusByIndex({});

    if (!file) {
      setFileName('');
      setParsedDoc(null);
      return;
    }

    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
      setError('Please choose a valid .csv file.');
      setFileName('');
      setParsedDoc(null);
      return;
    }

    try {
      const text = await file.text();
      const docData = parseClinicCsvDocument(text);
      setFileName(file.name);
      setParsedDoc(docData);

      if (docData.missingRequiredHeaders.length > 0) {
        setError(
          `Missing required CSV header(s): ${docData.missingRequiredHeaders.join(', ')}. Download the 14-column RushLine CSV template for the exact column format.`
        );
      } else if (docData.rows.length === 0) {
        setError('No data rows found in that CSV. Check that it has a header row and athlete rows.');
      } else if (docData.rows.length > MAX_CLINIC_CSV_BATCH_ROWS) {
        setError(
          `This CSV has ${docData.rows.length} rows. Please split it into batches of ${MAX_CLINIC_CSV_BATCH_ROWS} rows or fewer.`
        );
      }
    } catch {
      setError('Could not read that CSV file. Please try selecting it again.');
      setFileName('');
      setParsedDoc(null);
    }
  };

  const handleGenerateCodesAndImport = async (e) => {
    e.preventDefault();
    setError('');
    setCopiedCodes(false);
    setConfirmingSend(false);
    setDispatchError('');
    setDispatchStatusByIndex({});

    const trimmedCohort = cohortId.trim();
    if (!trimmedCohort) {
      setError('Enter a Cohort ID (for example: feb-2027-tryouts).');
      return;
    }
    if (parsedDoc?.missingRequiredHeaders?.length > 0) {
      setError(
        `Missing required CSV header(s): ${parsedDoc.missingRequiredHeaders.join(', ')}.`
      );
      return;
    }
    const validPlans = rowPlans.filter((p) => p.valid);
    if (validPlans.length === 0 || rowPlans.length > MAX_CLINIC_CSV_BATCH_ROWS) {
      setError(
        `Upload a CSV with 1 to ${MAX_CLINIC_CSV_BATCH_ROWS} valid athlete rows before importing.`
      );
      return;
    }
    if (!dbConfigured || !app) {
      setError('Firebase is not connected right now.');
      return;
    }

    setUploading(true);
    try {
      const fnInstance = functions || getFunctions(app);
      const callImport = httpsCallable(fnInstance, 'adminImportClinicCodes');
      const clampedDays = Math.max(1, Math.min(180, Math.round(Number(expiresDays) || 60)));

      // 1. Generate server-side RL-XXXX-XXXX clinic access codes tied to Parent Email (or Athlete Email when Parent Email is blank)
      const response = await callImport({
        appId,
        clinicCohortId: trimmedCohort,
        clinicDate: clinicDate || today,
        clinicEvent: trimmedCohort,
        expiresDays: clampedDays,
        rows: validPlans.map((p) => p.backendCodeRow),
      });

      const fnData = response.data || {};

      // 2. Upsert public non-PII player profiles + private playerPii docs in chunked Firestore batches
      let createdProfiles = 0;
      let updatedProfiles = 0;
      const resolvedPlayerIdByPlan = new Map();

      if (db) {
        const now = Date.now();
        for (let start = 0; start < validPlans.length; start += FIRESTORE_BATCH_ROW_CHUNK) {
          const chunk = validPlans.slice(start, start + FIRESTORE_BATCH_ROW_CHUNK);
          const batch = writeBatch(db);

          for (const plan of chunk) {
            if (plan.action === 'update' && plan.existingPlayerId) {
              resolvedPlayerIdByPlan.set(plan, plan.existingPlayerId);
              const playerRef = doc(
                db,
                'artifacts',
                appId,
                'public',
                'data',
                'players',
                plan.existingPlayerId
              );
              const piiRef = doc(
                db,
                'artifacts',
                appId,
                'private',
                'data',
                'playerPii',
                plan.existingPlayerId
              );
              const legacyCleanup = buildLegacyPiiCleanupPatch(plan.existingPlayer);
              batch.update(playerRef, {
                ...plan.publicPlayerPayload,
                ...legacyCleanup,
                updatedAt: now,
              });
              batch.set(
                piiRef,
                {
                  ...plan.playerPiiPayload,
                  ...(plan.existingPlayer?.athleteUid
                    ? { athleteUid: plan.existingPlayer.athleteUid }
                    : {}),
                  ...(plan.existingPlayer?.guardianUid
                    ? { guardianUid: plan.existingPlayer.guardianUid }
                    : {}),
                  updatedAt: now,
                },
                { merge: true }
              );
              updatedProfiles += 1;
            } else {
              const newPlayerRef = doc(collection(db, 'artifacts', appId, 'public', 'data', 'players'));
              resolvedPlayerIdByPlan.set(plan, newPlayerRef.id);
              const newPiiRef = doc(
                db,
                'artifacts',
                appId,
                'private',
                'data',
                'playerPii',
                newPlayerRef.id
              );
              batch.set(newPlayerRef, {
                ...plan.publicPlayerPayload,
                createdAt: now,
                updatedAt: now,
              });
              batch.set(
                newPiiRef,
                {
                  ...plan.playerPiiPayload,
                  accessCode: generateRandomAccessCode(),
                  updatedAt: now,
                },
                { merge: true }
              );
              createdProfiles += 1;
            }
          }

          await batch.commit();
        }
      }

      const clientSkipped = rowPlans
        .filter((p) => !p.valid)
        .map((p) => ({ rowNumber: p.rowNumber, reason: p.errors.join('; ') }));
      const combinedSkipped = [...clientSkipped, ...(fnData.skippedRows || [])];

      // Pair generated RL-XXXX-XXXX codes with parentEmail/athleteEmail & clinicDate for one-click Resend dispatch
      const planQueueByKey = new Map();
      for (const plan of validPlans) {
        const primaryEmail = (plan.parsedFields.parentEmail || plan.parsedFields.athleteEmail || '')
          .trim()
          .toLowerCase();
        const key = `${(plan.parsedFields.athleteName || '').trim().toLowerCase()}|${primaryEmail}`;
        if (!planQueueByKey.has(key)) planQueueByKey.set(key, []);
        planQueueByKey.get(key).push(plan);
      }

      const dispatchRows = (fnData.mailerliteRows || []).map((mlRow, idx) => {
        const primaryEmail = String(mlRow.parent_email || mlRow.email || '')
          .trim()
          .toLowerCase();
        const key = `${String(mlRow.athlete_name || '').trim().toLowerCase()}|${primaryEmail}`;
        const matchedPlan = planQueueByKey.get(key)?.shift() || null;
        return {
          rowIndex: idx,
          playerId: matchedPlan ? resolvedPlayerIdByPlan.get(matchedPlan) || '' : '',
          athleteName: mlRow.athlete_name || '',
          parentEmail: matchedPlan
            ? matchedPlan.parsedFields.parentEmail || ''
            : mlRow.parent_email !== undefined
            ? mlRow.parent_email || ''
            : mlRow.email || '',
          athleteEmail: matchedPlan
            ? matchedPlan.parsedFields.athleteEmail || ''
            : mlRow.athlete_email || '',
          accessCode: mlRow.clinic_access_code || '',
          clinicDate: matchedPlan?.backendCodeRow?.clinicDate || clinicDate || today,
        };
      });

      setResult({
        ...fnData,
        clinicCohortId: fnData.clinicCohortId || trimmedCohort,
        createdProfiles,
        updatedProfiles,
        skippedRows: combinedSkipped,
        dispatchRows,
      });
      setParsedDoc(null);
      setFileName('');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (err) {
      setError(err?.message || 'Unable to import clinic CSV right now. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const handleDownloadMailerLiteCsv = () => {
    if (!result?.mailerliteRows?.length) return;
    const csvContent = buildMailerLiteCsvContent(result.mailerliteRows);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const blobUrl = URL.createObjectURL(blob);
    const safeCohort = String(result.clinicCohortId || 'clinic-codes')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-');

    const link = document.createElement('a');
    link.href = blobUrl;
    link.setAttribute('download', `mailerlite-${safeCohort}-codes.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  };

  const handleCopyCodes = async () => {
    if (!result?.mailerliteRows?.length) return;
    const text = result.mailerliteRows
      .map((r) => `${r.athlete_name}\t${r.email}\t${r.clinic_access_code}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCodes(true);
      window.setTimeout(() => setCopiedCodes(false), 3000);
    } catch {
      setError('Unable to copy codes to clipboard. Use Download MailerLite CSV instead.');
    }
  };

  const dispatchRows = result?.dispatchRows || [];

  const dispatchMetrics = useMemo(() => {
    let parentTargetCount = 0;
    let athleteTargetCount = 0;
    let attemptedCount = 0;
    let sentCount = 0;
    let skippedCount = 0;
    let failedCount = 0;
    let mailerLiteSyncedCount = 0;
    const failedRows = [];
    const unsentRows = [];

    for (const row of dispatchRows) {
      const status = dispatchStatusByIndex[row.rowIndex];
      const hasParentEmail = Boolean(row.parentEmail);
      const hasDistinctAthleteEmail =
        Boolean(row.athleteEmail) &&
        row.athleteEmail.toLowerCase() !== (row.parentEmail || '').toLowerCase();

      if (!status) {
        unsentRows.push(row);
        if (hasParentEmail) {
          parentTargetCount += 1;
          if (sendToAthletes && hasDistinctAthleteEmail) {
            athleteTargetCount += 1;
          }
        } else if (row.athleteEmail) {
          athleteTargetCount += 1;
        }
      } else {
        attemptedCount += 1;
        if (status.mailerLiteSynced) mailerLiteSyncedCount += 1;
        if (status.error) {
          failedCount += 1;
          failedRows.push(row);
        } else if (status.skipped) {
          skippedCount += 1;
        } else if (status.parentSent || status.athleteSent) {
          sentCount += 1;
        } else {
          failedCount += 1;
          failedRows.push(row);
        }
      }
    }

    return {
      parentTargetCount,
      athleteTargetCount,
      attemptedCount,
      sentCount,
      skippedCount,
      failedCount,
      mailerLiteSyncedCount,
      failedRows,
      unsentRows,
      summary: {
        sent: sentCount,
        skipped: skippedCount,
        failed: failedCount,
      },
      allSent: dispatchRows.length > 0 && unsentRows.length === 0 && failedRows.length === 0,
    };
  }, [dispatchRows, dispatchStatusByIndex, sendToAthletes]);

  const runDispatchForRows = async (targetRows) => {
    if (!targetRows.length || dispatching) return;
    if (!dbConfigured || !app) {
      setDispatchError('Firebase is not connected right now.');
      return;
    }

    setDispatching(true);
    setConfirmingSend(false);
    setDispatchError('');

    try {
      const fnInstance = functions || getFunctions(app);
      const callDispatch = httpsCallable(fnInstance, 'dispatchClinicAccessCodes');

      for (let start = 0; start < targetRows.length; start += MAX_DISPATCH_CHUNK_ROWS) {
        const chunk = targetRows.slice(start, start + MAX_DISPATCH_CHUNK_ROWS);
        const response = await callDispatch({
          appId,
          clinicCohortId: result?.clinicCohortId || '',
          sendToAthletes,
          rows: chunk.map((r) => ({
            rowIndex: r.rowIndex,
            ...(r.playerId ? { playerId: r.playerId } : {}),
            athleteName: r.athleteName,
            parentEmail: r.parentEmail,
            athleteEmail: r.athleteEmail,
            accessCode: r.accessCode,
            clinicDate: r.clinicDate,
          })),
        });

        const payload = response.data || {};
        const returnedResults = Array.isArray(payload.results) ? payload.results : [];
        setDispatchStatusByIndex((prev) => {
          const next = { ...prev };
          for (const item of returnedResults) {
            if (typeof item.rowIndex === 'number') {
              next[item.rowIndex] = {
                parentSent: Boolean(item.parentSent),
                athleteSent: Boolean(item.athleteSent),
                skipped: Boolean(item.skipped),
                parentSkipped: Boolean(item.parentSkipped),
                athleteSkipped: Boolean(item.athleteSkipped),
                mailerLiteSynced: Boolean(item.mailerLiteSynced),
                accessCodeSentAt: item.accessCodeSentAt || null,
                error: item.error || null,
              };
            }
          }
          return next;
        });
      }
    } catch (err) {
      setDispatchError(
        err?.message || 'Unable to send access codes right now. You can retry or download the CSV.'
      );
    } finally {
      setDispatching(false);
    }
  };

  const handleConfirmSend = async () => {
    await runDispatchForRows(dispatchMetrics.unsentRows);
  };

  const handleRetryFailedRows = async () => {
    await runDispatchForRows(dispatchMetrics.failedRows);
  };

  const canSubmit =
    !uploading &&
    cohortId.trim().length > 0 &&
    !parsedDoc?.missingRequiredHeaders?.length &&
    previewSummary.validCount > 0 &&
    rowPlans.length <= MAX_CLINIC_CSV_BATCH_ROWS;

  return (
    <section
      aria-label="Upload Clinic CSV"
      data-testid="admin-clinic-csv-card"
      className="bg-white border border-[#B8C4D0] rounded-2xl p-6 mb-6 shadow-2xs"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h3 className="text-sm font-extrabold uppercase tracking-widest text-[#0A192F]">
            Upload Clinic CSV
          </h3>
          <p className="text-xs text-slate-600 mt-1 leading-relaxed">
            Import standardized 14-column RushLine clinic results (up to {MAX_CLINIC_CSV_BATCH_ROWS}{' '}
            athletes per batch), recalculate verified RushLine Scores, isolate emails in private{' '}
            <code className="font-mono text-[11px] text-[#0A192F]">playerPii</code>, and generate
            one-time <code className="font-mono text-[11px] text-[#0A192F]">RL-XXXX-XXXX</code>{' '}
            MailerLite access codes.
          </p>
        </div>

        <button
          type="button"
          data-testid="clinic-csv-download-template-btn"
          onClick={handleDownloadTemplate}
          className="bg-white hover:bg-slate-50 text-[#0A192F] border border-[#0A192F] text-xs font-bold uppercase tracking-wider px-4 py-2.5 rounded-xl inline-flex items-center justify-center gap-2 transition-colors shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
        >
          <FileSpreadsheet size={14} className="text-[#007A99]" aria-hidden="true" />
          Download CSV Template
        </button>
      </div>

      {/* 14-Column Template Reference & Privacy Notice */}
      <div className="mb-4 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 flex flex-col gap-1.5 text-[11px] text-slate-600">
        <div className="flex items-start gap-2">
          <ShieldCheck size={14} className="text-[#007A99] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            <span className="font-bold text-[#0A192F]">14 Standard Columns:</span>{' '}
            {CLINIC_CSV_TEMPLATE_HEADERS.join(', ')}.{' '}
            <span className="text-slate-500">
              (Accepts <code className="font-mono">L Drill</code> alias. Catching %, Throwing %, and
              Flag Pull % are excluded; existing historical drill data on updated athletes is
              preserved.)
            </span>
          </p>
        </div>
      </div>

      <form onSubmit={handleGenerateCodesAndImport} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div className="sm:col-span-2">
            <label
              htmlFor="clinic-csv-cohort-id"
              className="text-[10px] font-bold text-slate-500 block mb-1.5 uppercase tracking-widest"
            >
              Cohort ID
            </label>
            <input
              id="clinic-csv-cohort-id"
              type="text"
              placeholder="feb-2027-tryouts"
              value={cohortId}
              onChange={(e) => setCohortId(e.target.value)}
              maxLength={128}
              disabled={uploading}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#0A192F] focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
            />
          </div>

          <div>
            <label
              htmlFor="clinic-csv-date"
              className="text-[10px] font-bold text-slate-500 block mb-1.5 uppercase tracking-widest"
            >
              Clinic Date
            </label>
            <input
              id="clinic-csv-date"
              type="date"
              value={clinicDate}
              onChange={(e) => setClinicDate(e.target.value)}
              disabled={uploading}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#0A192F] tabular-nums focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
            />
          </div>

          <div>
            <label
              htmlFor="clinic-csv-expires-days"
              className="text-[10px] font-bold text-slate-500 block mb-1.5 uppercase tracking-widest"
            >
              Code Expiry (Days)
            </label>
            <input
              id="clinic-csv-expires-days"
              type="number"
              min={1}
              max={180}
              value={expiresDays}
              onChange={(e) => setExpiresDays(e.target.value)}
              disabled={uploading}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#0A192F] tabular-nums focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="flex-1 min-w-0">
            <label
              htmlFor="clinic-csv-file"
              className="text-[10px] font-bold text-slate-500 block mb-1.5 uppercase tracking-widest"
            >
              Clinic Results CSV (.csv)
            </label>
            <input
              ref={fileInputRef}
              id="clinic-csv-file"
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              disabled={uploading}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3.5 file:rounded-lg file:border file:border-slate-200 file:text-xs file:font-bold file:bg-slate-50 file:text-[#0A192F] hover:file:bg-slate-100 cursor-pointer"
            />
            {fileName && rowPlans.length > 0 && (
              <p className="text-xs font-semibold text-[#007A99] mt-1.5 tabular-nums">
                Parsed {rowPlans.length} {rowPlans.length === 1 ? 'row' : 'rows'} from {fileName} (
                {previewSummary.validCount} ready: {previewSummary.createCount} new,{' '}
                {previewSummary.updateCount} updated (returning)
                {previewSummary.warningCount > 0 ? `, ${previewSummary.warningCount} warning` : ''}
                {previewSummary.errorCount > 0 ? `, ${previewSummary.errorCount} skipped` : ''})
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={!canSubmit}
            data-testid="clinic-csv-submit-btn"
            className="bg-[#0A192F] hover:bg-[#132F4C] disabled:bg-slate-300 disabled:text-slate-500 text-white text-xs font-bold uppercase tracking-wider px-5 py-2.5 rounded-xl inline-flex items-center justify-center gap-2 transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
          >
            {uploading ? (
              <>
                <Loader2 size={14} className="animate-spin text-[#00E5FF]" /> Importing &amp; Generating...
              </>
            ) : (
              <>
                <Upload size={14} className="text-[#00E5FF]" /> Import &amp; Generate Codes
              </>
            )}
          </button>
        </div>
      </form>

      {parsedDoc?.ignoredDrillHeaders?.length > 0 && (
        <div
          role="status"
          className="mt-4 bg-slate-50 border border-slate-200 text-slate-700 rounded-xl px-4 py-2.5 text-xs font-medium flex items-start gap-2"
        >
          <ShieldCheck size={14} className="shrink-0 mt-0.5 text-[#007A99]" aria-hidden="true" />
          <span>
            Ignored excluded drill column(s):{' '}
            <strong className="text-[#0A192F]">{parsedDoc.ignoredDrillHeaders.join(', ')}</strong>.
            Existing historical drill data in Firestore will not be overwritten.
          </span>
        </div>
      )}

      {/* IMPORT PREVIEW TABLE (14 STANDARDIZED COLUMNS ONLY — ZERO CATCHING/THROWING/FLAG PULL) */}
      {rowPlans.length > 0 && !parsedDoc?.missingRequiredHeaders?.length && (
        <div
          data-testid="clinic-csv-preview-section"
          className="mt-5 border border-slate-200 rounded-xl overflow-hidden bg-white"
        >
          <div className="bg-[#0A192F] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#00E5FF]">
            <span className="text-[11px] font-extrabold uppercase tracking-widest">
              Import Preview ({rowPlans.length} {rowPlans.length === 1 ? 'Row' : 'Rows'})
            </span>
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-wider tabular-nums">
              <span className="px-2 py-0.5 rounded-full bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/40">
                {previewSummary.validCount} Ready
              </span>
              {previewSummary.warningCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-300/40">
                  {previewSummary.warningCount} Warning
                </span>
              )}
              {previewSummary.errorCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-200 border border-rose-400/40">
                  {previewSummary.errorCount} Skipped
                </span>
              )}
            </div>
          </div>

          <div className="overflow-x-auto max-h-80">
            <table
              data-testid="clinic-csv-preview-table"
              className="w-full text-left border-collapse text-xs"
            >
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-[#0A192F] sticky top-0">
                <tr>
                  <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Athlete Name</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Athlete Email (PII)</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Parent Email (PII)</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">City</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Club/High School</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">Grad Year</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Primary Pos</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Secondary Pos</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">40-Yd</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">5-10-5</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">L-Drill</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">Max Speed</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">Broad Jump</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">Vertical</th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-right">Score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rowPlans.map((plan) => (
                  <React.Fragment key={`csv-row-${plan.rowNumber}`}>
                    <tr
                      className={
                        !plan.valid
                          ? 'bg-rose-50/60 text-slate-600'
                          : plan.warnings.length > 0
                          ? 'bg-amber-50/50 text-[#0A192F]'
                          : 'bg-white text-[#0A192F]'
                      }
                    >
                      <td className="px-3 py-2 whitespace-nowrap">
                        {!plan.valid ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-rose-100 text-rose-700 border border-rose-200">
                            Skip
                          </span>
                        ) : plan.action === 'update' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-[#00E5FF]/15 text-[#007A99] border border-[#00E5FF]/50">
                            Updated (Returning Athlete)
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">
                            New
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-bold whitespace-nowrap">
                        {plan.parsedFields.athleteName || '—'}
                      </td>
                      <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                        {plan.parsedFields.athleteEmail || '—'}
                      </td>
                      <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                        {plan.parsedFields.parentEmail || '—'}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {plan.parsedFields.city || '—'}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {plan.parsedFields.externalClub || '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums whitespace-nowrap">
                        {plan.parsedFields.gradYear ?? '—'}
                      </td>
                      <td className="px-3 py-2 font-bold whitespace-nowrap">
                        {plan.parsedFields.primaryPos || (plan.existingPlayer?.primaryPos || 'ATH')}
                      </td>
                      <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                        {plan.parsedFields.secondaryPos || '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums whitespace-nowrap">
                        {plan.formattedMetrics.sprint || '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums whitespace-nowrap">
                        {plan.formattedMetrics.shuttle || '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums whitespace-nowrap">
                        {plan.formattedMetrics.lDrill || '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums whitespace-nowrap text-slate-600">
                        {plan.formattedMetrics.mph || '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums whitespace-nowrap">
                        {plan.formattedMetrics.broad || '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular-nums whitespace-nowrap">
                        {plan.formattedMetrics.vertical || '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-extrabold tabular-nums whitespace-nowrap text-[#0A192F]">
                        {plan.computedScore !== null ? plan.computedScore.toFixed(1) : '—'}
                      </td>
                    </tr>
                    {(plan.errors.length > 0 || plan.warnings.length > 0) && (
                      <tr className={!plan.valid ? 'bg-rose-50/80' : 'bg-amber-50/80'}>
                        <td colSpan={16} className="px-3 py-1.5 text-[11px]">
                          {plan.errors.length > 0 && (
                            <p className="font-bold text-rose-700 flex items-center gap-1.5">
                              <AlertTriangle size={12} className="shrink-0" aria-hidden="true" />
                              Row {plan.rowNumber} error: {plan.errors.join(' · ')}
                            </p>
                          )}
                          {plan.warnings.length > 0 && (
                            <p className="font-semibold text-amber-800 flex items-center gap-1.5">
                              <AlertTriangle size={12} className="shrink-0" aria-hidden="true" />
                              Row {plan.rowNumber} warning: {plan.warnings.join(' · ')}
                            </p>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 bg-red-50 border border-red-200 text-red-800 rounded-xl px-4 py-3 text-xs font-semibold flex items-start gap-2"
        >
          <AlertTriangle size={15} className="shrink-0 mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="mt-4 bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
            <div className="flex items-start gap-2 text-xs font-semibold text-emerald-950">
              <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600" />
              <div>
                <p className="font-bold tabular-nums">
                  Imported {result.createdProfiles || 0} new / {result.updatedProfiles || 0} updated (returning){' '}
                  {(result.createdProfiles || 0) + (result.updatedProfiles || 0) === 1
                    ? 'profile'
                    : 'profiles'}{' '}
                  and created {result.createdCount || 0} clinic{' '}
                  {result.createdCount === 1 ? 'code' : 'codes'} for {result.clinicCohortId}.{' '}
                  {result.skippedRows?.length || 0} skipped.
                </p>
                <p className="text-slate-600 font-medium mt-1">
                  Send codes directly via Resend below, or use the manual Copy Codes / MailerLite CSV fallbacks.
                </p>
              </div>
            </div>

            {result.mailerliteRows?.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {dispatchRows.length > 0 && !dispatchMetrics.allSent && dispatchMetrics.unsentRows.length > 0 && (
                  <button
                    type="button"
                    data-testid="clinic-csv-send-codes-btn"
                    disabled={dispatching || confirmingSend}
                    onClick={() => {
                      setDispatchError('');
                      setConfirmingSend(true);
                    }}
                    className="bg-[#00E5FF] hover:bg-[#33ECFF] disabled:bg-slate-200 disabled:text-slate-500 text-[#0A192F] font-sans text-xs font-extrabold uppercase tracking-wider px-4 py-2.5 rounded-xl inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed shadow-2xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A192F]"
                  >
                    {dispatching ? (
                      <>
                        <Loader2 size={14} className="animate-spin text-[#0A192F]" /> Sending Codes...
                      </>
                    ) : (
                      <>
                        <Send size={14} className="text-[#0A192F]" aria-hidden="true" /> Send Access Codes
                      </>
                    )}
                  </button>
                )}

                {dispatchMetrics.failedRows.length > 0 && (
                  <button
                    type="button"
                    data-testid="clinic-csv-retry-failed-btn"
                    disabled={dispatching}
                    onClick={handleRetryFailedRows}
                    className="bg-[#0A192F] hover:bg-[#132F4C] disabled:bg-slate-300 text-white text-xs font-bold uppercase tracking-wider px-3.5 py-2.5 rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed tabular-nums"
                  >
                    {dispatching ? (
                      <>
                        <Loader2 size={14} className="animate-spin text-[#00E5FF]" /> Retrying...
                      </>
                    ) : (
                      <>
                        <RefreshCw size={14} className="text-[#00E5FF]" aria-hidden="true" /> Retry Failed Rows (
                        {dispatchMetrics.failedRows.length})
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCopyCodes}
                  className="bg-white hover:bg-slate-50 text-[#0A192F] border border-[#0A192F] text-xs font-bold uppercase tracking-wider px-3.5 py-2.5 rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedCodes ? (
                    <>
                      <Check size={14} className="text-emerald-600" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy size={14} /> Copy Codes
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadMailerLiteCsv}
                  className="bg-[#007A99] hover:bg-[#0A192F] text-white text-xs font-bold uppercase tracking-wider px-4 py-2.5 rounded-xl inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Download size={14} /> Download MailerLite CSV
                </button>
              </div>
            )}
          </div>

          {/* Athlete Email Copy Checkbox & Inline Confirmation */}
          {dispatchRows.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#0A192F] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    data-testid="clinic-csv-send-athletes-checkbox"
                    checked={sendToAthletes}
                    onChange={(e) => setSendToAthletes(e.target.checked)}
                    disabled={dispatching || dispatchMetrics.allSent}
                    className="h-4 w-4 rounded border-slate-300 text-[#0A192F] focus:ring-[#00E5FF]"
                  />
                  <span>Also email Athlete Email when provided</span>
                </label>

                {dispatchMetrics.attemptedCount > 0 && (
                  <div
                    data-testid="clinic-csv-dispatch-summary"
                    className="flex flex-wrap items-center gap-2 text-[11px] font-bold tabular-nums"
                  >
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {dispatchMetrics.summary.sent} Sent
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                      {dispatchMetrics.summary.skipped} Skipped
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                      {dispatchMetrics.summary.failed} Failed
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[#00E5FF]/15 text-[#007A99] border border-[#00E5FF]/50">
                      {dispatchMetrics.mailerLiteSyncedCount} MailerLite Synced
                    </span>
                  </div>
                )}
              </div>

              {confirmingSend && dispatchMetrics.unsentRows.length > 0 && (
                <div
                  role="region"
                  aria-label="Confirm sending access codes"
                  data-testid="clinic-csv-send-confirm"
                  className="rounded-xl bg-[#0A192F] text-white px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-[#00E5FF]"
                >
                  <p className="text-xs font-semibold leading-relaxed tabular-nums">
                    {dispatchMetrics.parentTargetCount > 0 && dispatchMetrics.athleteTargetCount > 0
                      ? `Send access codes to ${dispatchMetrics.parentTargetCount} ${
                          dispatchMetrics.parentTargetCount === 1 ? 'parent' : 'parents'
                        } and ${dispatchMetrics.athleteTargetCount} ${
                          dispatchMetrics.athleteTargetCount === 1 ? 'athlete' : 'athletes'
                        }?`
                      : dispatchMetrics.parentTargetCount > 0
                      ? `Send access codes to ${dispatchMetrics.parentTargetCount} ${
                          dispatchMetrics.parentTargetCount === 1 ? 'parent' : 'parents'
                        }?`
                      : `Send access codes to ${dispatchMetrics.athleteTargetCount} ${
                          dispatchMetrics.athleteTargetCount === 1 ? 'athlete' : 'athletes'
                        }?`}
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid="clinic-csv-send-cancel-btn"
                      onClick={() => setConfirmingSend(false)}
                      disabled={dispatching}
                      className="bg-white/10 hover:bg-white/20 text-white text-xs font-bold uppercase tracking-wider px-3 py-2 rounded-lg transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      data-testid="clinic-csv-send-confirm-btn"
                      onClick={handleConfirmSend}
                      disabled={dispatching}
                      className="bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-xs font-extrabold uppercase tracking-wider px-3.5 py-2 rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Send size={13} aria-hidden="true" /> Confirm &amp; Send
                    </button>
                  </div>
                </div>
              )}

              {dispatchError && (
                <div
                  role="alert"
                  className="bg-red-50 border border-red-200 text-red-800 rounded-lg px-3 py-2 text-xs font-semibold flex items-start gap-2"
                >
                  <AlertTriangle size={14} className="shrink-0 mt-0.5 text-red-600" />
                  <span>{dispatchError}</span>
                </div>
              )}

              {/* Per-Row Delivery Status Table */}
              {dispatchMetrics.attemptedCount > 0 && (
                <div className="overflow-x-auto max-h-64 border border-slate-200 rounded-lg">
                  <table
                    data-testid="clinic-csv-dispatch-status-table"
                    className="w-full text-left border-collapse text-xs"
                  >
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-[#0A192F] sticky top-0">
                      <tr>
                        <th className="px-3 py-2 whitespace-nowrap">#</th>
                        <th className="px-3 py-2 whitespace-nowrap">Athlete</th>
                        <th className="px-3 py-2 whitespace-nowrap">Delivery Status</th>
                        <th className="px-3 py-2 whitespace-nowrap">MailerLite</th>
                        <th className="px-3 py-2 whitespace-nowrap">Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dispatchRows.map((row) => {
                        const status = dispatchStatusByIndex[row.rowIndex];
                        return (
                          <tr key={`dispatch-row-${row.rowIndex}`} className="bg-white">
                            <td className="px-3 py-2 font-semibold text-slate-500 tabular-nums whitespace-nowrap">
                              {row.rowIndex + 1}
                            </td>
                            <td className="px-3 py-2 font-bold text-[#0A192F] whitespace-nowrap">
                              {row.athleteName}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              {!status ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-600 border border-slate-200 tabular-nums">
                                  Pending
                                </span>
                              ) : status.skipped && !status.error ? (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-amber-50 text-amber-800 border border-amber-200 tabular-nums">
                                  Skipped (Already Sent)
                                </span>
                              ) : (status.parentSent || status.athleteSent) && !status.error ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums">
                                  {status.parentSent && status.athleteSent
                                    ? 'Sent (Parent + Athlete)'
                                    : !status.parentSent && status.athleteSent
                                    ? 'Athlete Sent'
                                    : 'Sent'}
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-rose-50 text-rose-700 border border-rose-200 tabular-nums">
                                  Failed
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              {status ? (
                                status.mailerLiteSynced ? (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-[#00E5FF]/15 text-[#007A99] border border-[#00E5FF]/50 tabular-nums">
                                    MailerLite Synced
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-600 border border-slate-200 tabular-nums">
                                    Not Synced
                                  </span>
                                )
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                            <td
                              className={`px-3 py-2 text-[11px] font-medium ${
                                status?.error ? 'text-rose-700' : 'text-slate-600'
                              }`}
                            >
                              {status?.error
                                ? status.error
                                : status?.skipped
                                ? !row.parentEmail
                                  ? 'Already delivered previously · No Parent Email'
                                  : 'Already delivered previously'
                                : !row.parentEmail && status?.athleteSent
                                ? 'No Parent Email'
                                : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              <p className="text-[11px] text-slate-500">
                Reminder: If you use the manual Download MailerLite CSV fallback, delete the CSV from your computer after importing.
              </p>
            </div>
          )}

          {result.skippedRows?.length > 0 && (
            <div className="bg-white border border-amber-200 rounded-lg p-3 text-xs text-amber-900">
              <p className="font-bold mb-1">Skipped rows:</p>
              <ul className="list-disc pl-4 space-y-0.5 tabular-nums">
                {result.skippedRows.slice(0, 10).map((item, idx) => (
                  <li key={`${item.rowNumber}-${idx}`}>
                    Row {item.rowNumber}: {item.reason}
                  </li>
                ))}
                {result.skippedRows.length > 10 && (
                  <li>And {result.skippedRows.length - 10} more skipped rows.</li>
                )}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
