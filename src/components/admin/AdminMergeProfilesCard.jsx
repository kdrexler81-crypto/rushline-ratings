// src/components/admin/AdminMergeProfilesCard.jsx
// Admin UI card for auto-detecting likely duplicate athlete records, manually selecting
// primary vs duplicate profiles, previewing side-by-side merged values & v2.2 score,
// applying fieldOverrides, and invoking transactional `adminMergeAthleteRecords`.

import React, { useState, useMemo } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import {
  GitMerge,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  ArrowLeftRight,
  Users,
} from 'lucide-react';
import {
  findLikelyDuplicatePairs,
  buildMergePreviewState,
} from '../../utils/mergeDuplicates';

const OVERRIDE_FIELDS = [
  { key: 'name', label: 'Athlete Name', placeholder: 'Corrected full name' },
  { key: 'gradYear', label: 'Grad Year', placeholder: '2028' },
  { key: 'primaryPos', label: 'Primary Position', placeholder: 'WR' },
  { key: 'secondaryPos', label: 'Secondary Position', placeholder: 'DB' },
  { key: 'city', label: 'City', placeholder: 'City' },
  { key: 'externalClub', label: 'Club / High School', placeholder: 'Club or High School' },
];

const PREVIEW_METRIC_ROWS = [
  { key: 'sprint', label: '40-Yd Dash' },
  { key: 'shuttle', label: '5-10-5 Shuttle' },
  { key: 'lDrill', label: 'L-Drill' },
  { key: 'mph', label: 'Max Speed (Display)' },
  { key: 'broad', label: 'Broad Jump' },
  { key: 'vertical', label: 'Vertical Jump' },
];

export const AdminMergeProfilesCard = ({
  appId,
  app,
  functions,
  dbConfigured,
  players = [],
  playerPiiById = {},
  onMerged,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [targetId, setTargetId] = useState('');
  const [sourceId, setSourceId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [mergedRemovedIds, setMergedRemovedIds] = useState(() => new Set());
  const [overrides, setOverrides] = useState({
    name: '',
    gradYear: '',
    primaryPos: '',
    secondaryPos: '',
    city: '',
    externalClub: '',
  });
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [merging, setMerging] = useState(false);
  const [error, setError] = useState('');
  const [mergeResult, setMergeResult] = useState(null);

  const duplicatePairs = useMemo(
    () => findLikelyDuplicatePairs(players, playerPiiById, mergedRemovedIds),
    [players, playerPiiById, mergedRemovedIds]
  );

  const enrichedPlayers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = (Array.isArray(players) ? players : [])
      .filter((p) => p && p.id && !mergedRemovedIds.has(p.id) && !p.mergedIntoId)
      .map((p) => {
        const pii = playerPiiById?.[p.id] || {};
        return {
          ...p,
          _athleteEmail: pii.athleteEmail || '',
          _guardianEmail: pii.guardianEmail || pii.parentEmail || '',
        };
      })
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));

    if (!q) return list;
    return list.filter(
      (p) =>
        p.id === targetId ||
        p.id === sourceId ||
        String(p.name || '').toLowerCase().includes(q) ||
        String(p._athleteEmail || '').toLowerCase().includes(q) ||
        String(p._guardianEmail || '').toLowerCase().includes(q) ||
        String(p.city || '').toLowerCase().includes(q)
    );
  }, [players, playerPiiById, mergedRemovedIds, searchQuery, targetId, sourceId]);

  const targetPlayer = useMemo(
    () => enrichedPlayers.find((p) => p.id === targetId) || null,
    [enrichedPlayers, targetId]
  );
  const sourcePlayer = useMemo(
    () => enrichedPlayers.find((p) => p.id === sourceId) || null,
    [enrichedPlayers, sourceId]
  );

  const previewState = useMemo(
    () => buildMergePreviewState(targetPlayer, sourcePlayer, overrides),
    [targetPlayer, sourcePlayer, overrides]
  );

  const syncDefaultOverrides = (nextTarget, nextSource) => {
    if (!nextTarget && !nextSource) return;
    setOverrides({
      name: nextTarget?.name || nextSource?.name || '',
      gradYear:
        nextTarget?.gradYear !== undefined && nextTarget?.gradYear !== null && nextTarget?.gradYear !== ''
          ? String(nextTarget.gradYear)
          : nextSource?.gradYear !== undefined && nextSource?.gradYear !== null
          ? String(nextSource.gradYear)
          : '',
      primaryPos: nextTarget?.primaryPos || nextSource?.primaryPos || '',
      secondaryPos: nextTarget?.secondaryPos || nextSource?.secondaryPos || '',
      city: nextTarget?.city || nextSource?.city || '',
      externalClub: nextTarget?.externalClub || nextSource?.externalClub || '',
    });
  };

  const handleSelectTarget = (id) => {
    setTargetId(id);
    setConfirming(false);
    setError('');
    setMergeResult(null);
    const nextTarget = enrichedPlayers.find((p) => p.id === id) || null;
    syncDefaultOverrides(nextTarget, sourcePlayer);
  };

  const handleSelectSource = (id) => {
    setSourceId(id);
    setConfirming(false);
    setError('');
    setMergeResult(null);
    const nextSource = enrichedPlayers.find((p) => p.id === id) || null;
    syncDefaultOverrides(targetPlayer, nextSource);
  };

  const handleReviewSuggestedPair = (pair) => {
    setTargetId(pair.primary.id);
    setSourceId(pair.duplicate.id);
    setConfirming(false);
    setError('');
    setMergeResult(null);
    syncDefaultOverrides(pair.primary, pair.duplicate);
  };

  const handleSwap = () => {
    const prevTarget = targetPlayer;
    const prevSource = sourcePlayer;
    setTargetId(sourceId);
    setSourceId(targetId);
    setConfirming(false);
    setError('');
    setMergeResult(null);
    syncDefaultOverrides(prevSource, prevTarget);
  };

  const handleUseSideValue = (fieldKey, value) => {
    setOverrides((prev) => ({
      ...prev,
      [fieldKey]: value !== undefined && value !== null ? String(value) : '',
    }));
  };

  const canMerge =
    !merging &&
    Boolean(targetId) &&
    Boolean(sourceId) &&
    targetId !== sourceId &&
    Boolean(targetPlayer) &&
    Boolean(sourcePlayer);

  const handleConfirmMerge = async () => {
    if (!canMerge) return;
    if (!dbConfigured || !app) {
      setError('Firebase is not connected right now.');
      return;
    }

    setMerging(true);
    setConfirming(false);
    setError('');
    setMergeResult(null);

    try {
      const fnInstance = functions || getFunctions(app);
      const callMerge = httpsCallable(fnInstance, 'adminMergeAthleteRecords');

      const cleanOverrides = {};
      for (const { key } of OVERRIDE_FIELDS) {
        const val = String(overrides[key] ?? '').trim();
        if (val) {
          cleanOverrides[key] = key === 'gradYear' ? Number(val) : val;
        }
      }

      const response = await callMerge({
        appId,
        targetPlayerId: targetId,
        sourcePlayerId: sourceId,
        fieldOverrides: cleanOverrides,
        reason: reason.trim() || 'Admin duplicate athlete merge',
      });

      const payload = response.data || {
        success: true,
        targetPlayerId: targetId,
        sourcePlayerId: sourceId,
      };
      setMergeResult({
        ...payload,
        mergedName: cleanOverrides.name || targetPlayer?.name || 'Athlete',
      });
      setMergedRemovedIds((prev) => {
        const next = new Set(prev);
        next.add(sourceId);
        return next;
      });
      if (typeof onMerged === 'function') {
        onMerged({ targetPlayerId: targetId, sourcePlayerId: sourceId, result: payload });
      }
      setSourceId('');
      setReason('');
    } catch (err) {
      setError(err?.message || 'Unable to merge athlete records right now.');
    } finally {
      setMerging(false);
    }
  };

  const formatAccountStatus = (p) => {
    if (!p) return '—';
    const roles = [];
    if (p.guardianUid || (Array.isArray(p.guardianUids) && p.guardianUids.length > 0)) roles.push('Parent');
    if (p.athleteUid) roles.push('Athlete');
    if (roles.length === 0 && p.ownerUid) roles.push('Owner');
    return roles.length > 0 ? `Claimed (${roles.join(' + ')})` : 'Unclaimed';
  };

  return (
    <section
      aria-label="Merge Duplicate Profiles"
      data-testid="admin-merge-profiles-card"
      className="bg-white border border-[#B8C4D0] rounded-2xl mb-6 shadow-2xs overflow-hidden"
    >
      <button
        type="button"
        data-testid="admin-merge-profiles-toggle"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
      >
        <div className="min-w-0 flex items-center gap-2.5">
          <GitMerge size={16} className="text-[#007A99] shrink-0" aria-hidden="true" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-extrabold uppercase tracking-widest text-[#0A192F]">
                Merge Duplicate Profiles
              </h3>
              {duplicatePairs.length > 0 && (
                <span
                  data-testid="duplicate-count-badge"
                  className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 tabular-nums"
                >
                  <Users size={11} aria-hidden="true" />
                  {duplicatePairs.length} Possible {duplicatePairs.length === 1 ? 'Duplicate' : 'Duplicates'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Auto-detect likely duplicates or pick any two profiles to combine best verified marks, multi-clinic history, and claimed family accounts.
            </p>
          </div>
        </div>
        {isOpen ? (
          <ChevronUp size={18} className="text-slate-500 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronDown size={18} className="text-slate-500 shrink-0" aria-hidden="true" />
        )}
      </button>

      {isOpen && (
        <div className="px-6 pb-6 pt-3 border-t border-slate-100 space-y-5">
          {/* 1. AUTO-DETECTED DUPLICATES LIST */}
          {duplicatePairs.length > 0 && (
            <div
              data-testid="auto-detected-duplicates-list"
              className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-900">
                  Auto-Detected Possible Duplicates ({duplicatePairs.length})
                </span>
                <span className="text-[11px] text-amber-800">
                  Click Review Merge to load both records side-by-side
                </span>
              </div>
              <div className="divide-y divide-amber-200/60 max-h-56 overflow-y-auto">
                {duplicatePairs.slice(0, 15).map((pair) => (
                  <div
                    key={pair.key}
                    className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0 text-xs">
                      <p className="font-bold text-[#0A192F] truncate">
                        {pair.primary.name || 'Unnamed'} ({pair.primary.gradYear || '—'}){' '}
                        <span className="text-slate-400 font-normal">&harr;</span>{' '}
                        {pair.duplicate.name || 'Unnamed'} ({pair.duplicate.gradYear || '—'})
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        {pair.reasons.map((r) => (
                          <span
                            key={r}
                            className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-amber-900 border border-amber-200"
                          >
                            {r}
                          </span>
                        ))}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid={`review-merge-btn-${pair.primary.id}-${pair.duplicate.id}`}
                      onClick={() => handleReviewSuggestedPair(pair)}
                      disabled={merging}
                      className="bg-[#0A192F] hover:bg-[#132F4C] text-white text-[11px] font-bold uppercase tracking-wider px-3.5 py-1.5 rounded-lg shrink-0 cursor-pointer"
                    >
                      Review Merge
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2. MANUAL PICKER */}
          <div className="grid grid-cols-1 md:grid-cols-11 gap-3 items-end">
            <div className="md:col-span-11">
              <label
                htmlFor="merge-athlete-search"
                className="text-[10px] font-bold text-slate-500 block mb-1 uppercase tracking-widest"
              >
                Search Profiles (Name, Email, or City)
              </label>
              <input
                id="merge-athlete-search"
                type="text"
                placeholder="Search any two profiles..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                disabled={merging}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-medium text-[#0A192F] focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
              />
            </div>

            <div className="md:col-span-5">
              <label
                htmlFor="merge-target-select"
                className="text-[10px] font-bold text-emerald-700 block mb-1 uppercase tracking-widest"
              >
                Keep (Primary)
              </label>
              <select
                id="merge-target-select"
                data-testid="merge-target-select"
                value={targetId}
                onChange={(e) => handleSelectTarget(e.target.value)}
                disabled={merging}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-[#0A192F] focus:outline-none focus:border-[#00E5FF]"
              >
                <option value="">Select primary profile to keep...</option>
                {enrichedPlayers.map((p) => (
                  <option key={`target-${p.id}`} value={p.id}>
                    {p.name || 'Unnamed'} ({p.gradYear || '—'}) {p.isVerified ? '★ Verified' : 'Unverified'}{' '}
                    {p.guardianUid || p.athleteUid ? '· Claimed' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-1 flex justify-center">
              <button
                type="button"
                data-testid="merge-swap-btn"
                title="Swap Keep (Primary) and Merge & Remove (Duplicate)"
                onClick={handleSwap}
                disabled={merging || (!targetId && !sourceId)}
                className="p-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[#0A192F] disabled:opacity-40 cursor-pointer"
              >
                <ArrowLeftRight size={15} aria-hidden="true" />
              </button>
            </div>

            <div className="md:col-span-5">
              <label
                htmlFor="merge-source-select"
                className="text-[10px] font-bold text-rose-700 block mb-1 uppercase tracking-widest"
              >
                Merge &amp; Remove (Duplicate)
              </label>
              <select
                id="merge-source-select"
                data-testid="merge-source-select"
                value={sourceId}
                onChange={(e) => handleSelectSource(e.target.value)}
                disabled={merging}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs font-semibold text-[#0A192F] focus:outline-none focus:border-[#00E5FF]"
              >
                <option value="">Select duplicate profile to remove...</option>
                {enrichedPlayers.map((p) => (
                  <option key={`source-${p.id}`} value={p.id} disabled={p.id === targetId}>
                    {p.name || 'Unnamed'} ({p.gradYear || '—'}) {p.isVerified ? '★ Verified' : 'Unverified'}{' '}
                    {p.guardianUid || p.athleteUid ? '· Claimed' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 3. SIDE-BY-SIDE PREVIEW */}
          {targetPlayer && sourcePlayer && previewState && (
            <div
              data-testid="merge-preview-panel"
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0A192F] inline-flex items-center gap-1.5">
                  <ShieldCheck size={14} className="text-[#007A99]" aria-hidden="true" />
                  Side-by-Side Merge Preview
                </span>
                <span className="text-[11px] font-bold text-[#007A99] tabular-nums">
                  Projected RushLine Score v2.2:{' '}
                  {previewState.projectedScore !== null ? previewState.projectedScore.toFixed(1) : '—'}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2 pr-3">Field</th>
                      <th className="py-2 pr-3">Keep (Primary)</th>
                      <th className="py-2 pr-3">Merge &amp; Remove</th>
                      <th className="py-2">Resulting Merged Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70">
                    {OVERRIDE_FIELDS.map(({ key, label, placeholder }) => {
                      const tVal = targetPlayer[key] ?? '';
                      const sVal = sourcePlayer[key] ?? '';
                      return (
                        <tr key={key}>
                          <td className="py-2 pr-3 font-bold text-[#0A192F] whitespace-nowrap">{label}</td>
                          <td className="py-2 pr-3">
                            <button
                              type="button"
                              onClick={() => handleUseSideValue(key, tVal)}
                              className="text-left text-slate-700 hover:text-[#007A99] underline-offset-2 hover:underline cursor-pointer"
                            >
                              {tVal !== '' ? String(tVal) : '—'}
                            </button>
                          </td>
                          <td className="py-2 pr-3">
                            <button
                              type="button"
                              onClick={() => handleUseSideValue(key, sVal)}
                              className="text-left text-slate-700 hover:text-[#007A99] underline-offset-2 hover:underline cursor-pointer"
                            >
                              {sVal !== '' ? String(sVal) : '—'}
                            </button>
                          </td>
                          <td className="py-2">
                            <input
                              type="text"
                              value={overrides[key]}
                              placeholder={placeholder}
                              onChange={(e) =>
                                setOverrides((prev) => ({ ...prev, [key]: e.target.value }))
                              }
                              disabled={merging}
                              className="w-full min-w-[140px] bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#0A192F] focus:outline-none focus:border-[#00E5FF]"
                            />
                          </td>
                        </tr>
                      );
                    })}

                    <tr>
                      <td className="py-2 pr-3 font-bold text-[#0A192F]">Verification</td>
                      <td className="py-2 pr-3">{targetPlayer.isVerified ? 'RushLine Verified' : 'Unverified'}</td>
                      <td className="py-2 pr-3">{sourcePlayer.isVerified ? 'RushLine Verified' : 'Unverified'}</td>
                      <td className="py-2 font-bold text-emerald-700">
                        {previewState.isVerified ? 'RushLine Verified' : 'Unverified'}
                      </td>
                    </tr>

                    <tr>
                      <td className="py-2 pr-3 font-bold text-[#0A192F]">Account Link</td>
                      <td className="py-2 pr-3">{formatAccountStatus(targetPlayer)}</td>
                      <td className="py-2 pr-3">{formatAccountStatus(sourcePlayer)}</td>
                      <td className="py-2 font-bold text-[#0A192F]">
                        {previewState.hasClaimedAccount ? 'Preserved (No re-claim needed)' : 'Unclaimed'}
                      </td>
                    </tr>

                    <tr>
                      <td className="py-2 pr-3 font-bold text-[#0A192F]">Emails (Private PII)</td>
                      <td className="py-2 pr-3 text-slate-600">
                        {[targetPlayer._guardianEmail, targetPlayer._athleteEmail].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td className="py-2 pr-3 text-slate-600">
                        {[sourcePlayer._guardianEmail, sourcePlayer._athleteEmail].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td className="py-2 font-semibold text-[#007A99]">
                        {[previewState.mergedGuardianEmail, previewState.mergedAthleteEmail]
                          .filter(Boolean)
                          .join(' · ') || '—'}{' '}
                        <span className="text-[10px] text-slate-500 font-normal">(playerPii only)</span>
                      </td>
                    </tr>

                    <tr>
                      <td className="py-2 pr-3 font-bold text-[#0A192F]">RushLine Score</td>
                      <td className="py-2 pr-3 font-bold tabular-nums">
                        {targetPlayer.dnaScore ? Number(targetPlayer.dnaScore).toFixed(1) : '—'}
                      </td>
                      <td className="py-2 pr-3 font-bold tabular-nums">
                        {sourcePlayer.dnaScore ? Number(sourcePlayer.dnaScore).toFixed(1) : '—'}
                      </td>
                      <td className="py-2 font-extrabold text-[#007A99] tabular-nums">
                        {previewState.projectedScore !== null
                          ? `${previewState.projectedScore.toFixed(1)} (v2.2)`
                          : '—'}
                      </td>
                    </tr>

                    {PREVIEW_METRIC_ROWS.map(({ key, label }) => {
                      const tMetric = targetPlayer.metrics?.[key] || '—';
                      const sMetric = sourcePlayer.metrics?.[key] || '—';
                      const mMetric = previewState.mergedMetrics?.[key] || '—';
                      if (tMetric === '—' && sMetric === '—') return null;
                      return (
                        <tr key={`metric-${key}`}>
                          <td className="py-1.5 pr-3 font-semibold text-slate-700">{label}</td>
                          <td className="py-1.5 pr-3 tabular-nums text-slate-600">{tMetric}</td>
                          <td className="py-1.5 pr-3 tabular-nums text-slate-600">{sMetric}</td>
                          <td className="py-1.5 font-bold tabular-nums text-[#0A192F]">{mMetric}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-2">
                <div className="flex-1">
                  <label
                    htmlFor="merge-reason-input"
                    className="text-[10px] font-bold text-slate-500 block mb-1 uppercase tracking-widest"
                  >
                    Merge Reason (Logged to adminMergeLogs)
                  </label>
                  <input
                    id="merge-reason-input"
                    type="text"
                    placeholder="e.g., Duplicate created during clinic CSV import"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    maxLength={300}
                    disabled={merging}
                    className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-[#0A192F] focus:outline-none focus:border-[#00E5FF]"
                  />
                </div>

                {!confirming && (
                  <button
                    type="button"
                    data-testid="merge-review-confirm-btn"
                    disabled={!canMerge}
                    onClick={() => {
                      setError('');
                      setConfirming(true);
                    }}
                    className="bg-[#0A192F] hover:bg-[#132F4C] disabled:bg-slate-300 text-white text-xs font-bold uppercase tracking-wider px-5 py-2.5 rounded-xl inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0"
                  >
                    <GitMerge size={14} className="text-[#00E5FF]" aria-hidden="true" />
                    Merge &amp; Remove Duplicate
                  </button>
                )}
              </div>

              {confirming && (
                <div
                  role="region"
                  aria-label="Confirm merging duplicate athlete profiles"
                  data-testid="merge-inline-confirm"
                  className="rounded-xl bg-[#0A192F] text-white px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border border-[#00E5FF]"
                >
                  <p className="text-xs font-semibold leading-relaxed">
                    Merge <strong className="text-[#00E5FF]">{sourcePlayer.name}</strong> into{' '}
                    <strong className="text-[#00E5FF]">{overrides.name || targetPlayer.name}</strong> and permanently remove the duplicate record?
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirming(false)}
                      disabled={merging}
                      className="bg-white/10 hover:bg-white/20 text-white text-xs font-bold uppercase tracking-wider px-3 py-2 rounded-lg cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      data-testid="merge-execute-btn"
                      onClick={handleConfirmMerge}
                      disabled={merging}
                      className="bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-xs font-extrabold uppercase tracking-wider px-4 py-2 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {merging ? (
                        <>
                          <Loader2 size={13} className="animate-spin" /> Merging...
                        </>
                      ) : (
                        <>
                          <GitMerge size={13} aria-hidden="true" /> Merge &amp; Remove Duplicate
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 text-red-800 rounded-xl px-4 py-3 text-xs font-semibold flex items-start gap-2"
            >
              <AlertTriangle size={15} className="shrink-0 mt-0.5 text-red-600" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {mergeResult && (
            <div
              role="status"
              data-testid="merge-success-banner"
              className="bg-emerald-50 border border-emerald-200 text-emerald-950 rounded-xl px-4 py-3 text-xs font-semibold flex items-start gap-2 tabular-nums"
            >
              <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600" aria-hidden="true" />
              <div>
                <p className="font-bold">
                  Merged duplicate into {mergeResult.mergedName}
                  {mergeResult.dnaScore ? ` · New RushLine Score v2.2: ${Number(mergeResult.dnaScore).toFixed(1)}` : ''}.
                </p>
                <p className="text-slate-600 font-medium mt-0.5">
                  Re-pointed {mergeResult.repointedClinicCodesCount || 0} clinic code(s) · Preserved{' '}
                  {mergeResult.clinicHistoryCount || 0} clinic record(s) · Unioned{' '}
                  {mergeResult.mergedSentEmailsCount || 0} tracked email(s) · Log ID: {mergeResult.mergeLogId}.
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
