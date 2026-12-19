// src/components/admin/AdminClinicCsvUploadCard.jsx
import React, { useState, useRef } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { Upload, Download, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';

const MAX_BATCH_ROWS = 250;

const HEADER_ALIASES = {
  athlete_name: 'athlete_name',
  athletename: 'athlete_name',
  name: 'athlete_name',
  player_name: 'athlete_name',
  playername: 'athlete_name',
  guardian_email: 'guardian_email',
  guardianemail: 'guardian_email',
  parent_email: 'guardian_email',
  parentemail: 'guardian_email',
  email: 'guardian_email',
  primary_pos: 'primaryPos',
  primarypos: 'primaryPos',
  position: 'primaryPos',
  pos: 'primaryPos',
  grad_year: 'gradYear',
  gradyear: 'gradYear',
  class_year: 'gradYear',
  class: 'gradYear',
  clinic_date: 'clinicDate',
  clinicdate: 'clinicDate',
  clinic_event: 'clinicEvent',
  clinicevent: 'clinicEvent',
  clinic_location: 'clinicLocation',
  cliniclocation: 'clinicLocation',
  sprint: 'sprint',
  forty: 'forty',
  forty_yd: 'forty',
  '40_yard': 'forty',
  '40yd': 'forty',
  shuttle: 'shuttle',
  pro_shuttle: 'shuttle',
  '5_10_5': 'shuttle',
  l_drill: 'lDrill',
  ldrill: 'lDrill',
  three_cone: 'threeCone',
  threecone: 'threeCone',
  '3_cone': 'threeCone',
  flag: 'flagPull',
  flag_pull: 'flagPull',
  flagpull: 'flagPull',
  flag_pull_pct: 'flagPull',
  catching: 'catching',
  catching_pct: 'catching',
  throwing: 'throwing',
  throwing_pct: 'throwing',
  mph: 'mph',
  max_speed: 'mph',
  maxspeed: 'mph',
  fly_10m: 'fly10m',
  fly10m: 'fly10m',
  broad_jump: 'broadJump',
  broadjump: 'broadJump',
  vertical: 'vertical',
};

function normalizeHeaderKey(rawHeader) {
  const cleaned = String(rawHeader || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^a-z0-9_]/g, '');
  return HEADER_ALIASES[cleaned] || cleaned;
}

/**
 * Lightweight RFC-4180 browser CSV parser returning clean JSON row objects.
 */
export function parseClinicCsvText(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const matrix = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      matrix.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      matrix.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    matrix.push(row);
  }

  const nonEmptyRows = matrix.filter((r) => r.some((v) => v !== ''));
  if (nonEmptyRows.length < 2) return [];

  const headers = nonEmptyRows[0].map(normalizeHeaderKey);
  const parsed = [];

  for (let r = 1; r < nonEmptyRows.length; r++) {
    const values = nonEmptyRows[r];
    const obj = {};
    let hasValue = false;
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c];
      if (!key) continue;
      const val = values[c] !== undefined ? values[c].trim() : '';
      if (val !== '') {
        obj[key] = val;
        hasValue = true;
      }
    }
    if (hasValue) parsed.push(obj);
  }

  return parsed;
}

function escapeCsvCell(value) {
  const str = String(value ?? '').replace(/[\r\n]+/g, ' ');
  const neutralized = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildMailerLiteCsvContent(mailerliteRows = []) {
  const header = ['email', 'athlete_name', 'clinic_access_code', 'clinic_cohort_id'].join(',');
  const lines = mailerliteRows.map((r) =>
    [
      escapeCsvCell(r.email),
      escapeCsvCell(r.athlete_name),
      escapeCsvCell(r.clinic_access_code),
      escapeCsvCell(r.clinic_cohort_id),
    ].join(',')
  );
  return [header, ...lines].join('\r\n');
}

export const AdminClinicCsvUploadCard = ({ appId, app, functions, dbConfigured }) => {
  const [cohortId, setCohortId] = useState('');
  const [expiresDays, setExpiresDays] = useState(60);
  const [fileName, setFileName] = useState('');
  const [parsedRows, setParsedRows] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const fileInputRef = useRef(null);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    setError('');
    setResult(null);

    if (!file) {
      setFileName('');
      setParsedRows([]);
      return;
    }

    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
      setError('Please choose a valid .csv file.');
      setFileName('');
      setParsedRows([]);
      return;
    }

    try {
      const text = await file.text();
      const rows = parseClinicCsvText(text);
      setFileName(file.name);
      setParsedRows(rows);
      if (rows.length === 0) {
        setError('No data rows found in that CSV. Check that it has a header row and athlete rows.');
      } else if (rows.length > MAX_BATCH_ROWS) {
        setError(
          `This CSV has ${rows.length} rows. Please split it into batches of ${MAX_BATCH_ROWS} rows or fewer.`
        );
      }
    } catch {
      setError('Could not read that CSV file. Please try selecting it again.');
      setFileName('');
      setParsedRows([]);
    }
  };

  const handleGenerateCodes = async (e) => {
    e.preventDefault();
    setError('');

    const trimmedCohort = cohortId.trim();
    if (!trimmedCohort) {
      setError('Enter a Cohort ID (for example: feb-2027-tryouts).');
      return;
    }
    if (parsedRows.length === 0 || parsedRows.length > MAX_BATCH_ROWS) {
      setError(`Upload a CSV with 1 to ${MAX_BATCH_ROWS} athlete rows before generating codes.`);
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
      const response = await callImport({
        appId,
        clinicCohortId: trimmedCohort,
        expiresDays: clampedDays,
        rows: parsedRows,
      });

      setResult(response.data || null);
      setParsedRows([]);
      setFileName('');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (err) {
      setError(err?.message || 'Unable to generate clinic codes right now. Please try again.');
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

  const canSubmit =
    !uploading &&
    cohortId.trim().length > 0 &&
    parsedRows.length > 0 &&
    parsedRows.length <= MAX_BATCH_ROWS;

  return (
    <section
      aria-label="Upload Clinic CSV"
      className="bg-white border border-[#B8C4D0] rounded-2xl p-6 mb-6 shadow-2xs"
    >
      <div className="mb-4">
        <h3 className="text-sm font-extrabold uppercase tracking-widest text-[#0A192F]">
          Upload Clinic CSV
        </h3>
        <p className="text-xs text-slate-600 mt-1">
          Generate one-time RushLine Verified access codes (up to {MAX_BATCH_ROWS} athletes per upload).
          Plaintext codes are returned once for MailerLite export and are never stored in Firestore.
        </p>
      </div>

      <form onSubmit={handleGenerateCodes} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
              htmlFor="clinic-csv-expires-days"
              className="text-[10px] font-bold text-slate-500 block mb-1.5 uppercase tracking-widest"
            >
              Expiration (Days)
            </label>
            <input
              id="clinic-csv-expires-days"
              type="number"
              min={1}
              max={180}
              value={expiresDays}
              onChange={(e) => setExpiresDays(e.target.value)}
              disabled={uploading}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#0A192F] focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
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
            {fileName && parsedRows.length > 0 && (
              <p className="text-xs font-semibold text-[#007A99] mt-1.5">
                Ready to send: {parsedRows.length} {parsedRows.length === 1 ? 'row' : 'rows'} parsed from {fileName}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={!canSubmit}
            className="bg-[#0A192F] hover:bg-[#132F4C] disabled:bg-slate-300 disabled:text-slate-500 text-white text-xs font-bold uppercase tracking-wider px-5 py-2.5 rounded-xl inline-flex items-center justify-center gap-2 transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            {uploading ? (
              <>
                <Loader2 size={14} className="animate-spin text-[#00E5FF]" /> Generating...
              </>
            ) : (
              <>
                <Upload size={14} className="text-[#00E5FF]" /> Generate Clinic Codes
              </>
            )}
          </button>
        </div>
      </form>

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
        <div className="mt-4 bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2 text-xs font-semibold text-emerald-950">
              <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600" />
              <div>
                <p className="font-bold">
                  Created {result.createdCount} clinic {result.createdCount === 1 ? 'code' : 'codes'} for{' '}
                  {result.clinicCohortId}. {result.skippedRows?.length || 0} skipped.
                </p>
                <p className="text-slate-600 font-medium mt-1">
                  Reminder: Delete the downloaded CSV from your computer after importing it into MailerLite.
                </p>
              </div>
            </div>

            {result.mailerliteRows?.length > 0 && (
              <button
                type="button"
                onClick={handleDownloadMailerLiteCsv}
                className="bg-[#007A99] hover:bg-[#0A192F] text-white text-xs font-bold uppercase tracking-wider px-4 py-2.5 rounded-xl inline-flex items-center justify-center gap-2 transition-colors shrink-0 cursor-pointer"
              >
                <Download size={14} /> Download MailerLite CSV
              </button>
            )}
          </div>

          {result.skippedRows?.length > 0 && (
            <div className="bg-white border border-amber-200 rounded-lg p-3 text-xs text-amber-900">
              <p className="font-bold mb-1">Skipped rows:</p>
              <ul className="list-disc pl-4 space-y-0.5">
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
