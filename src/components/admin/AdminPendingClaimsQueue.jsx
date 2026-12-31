// src/components/admin/AdminPendingClaimsQueue.jsx
// Admin-only Pending Profile Claims queue powered by `adminListPendingClaims`
// and `adminResolveProfileClaim` (strictly Admin SDK server callables).
// Supports both profile-bound claims and standalone (`playerId: null`) claims
// with an inline searchable athlete picker for 1-click match + approve.

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { Loader2, RefreshCw, CheckCircle2, AlertCircle, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';

const formatClaimDate = (ts) => {
  if (!ts || typeof ts !== 'number') return '—';
  try {
    return new Date(ts).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '—';
  }
};

const formatPlayerOptionLabel = (player) => {
  const parts = [player.name || 'Unnamed Athlete'];
  const meta = [];
  if (player.gradYear) meta.push(`Class of ${player.gradYear}`);
  if (player.primaryPos) meta.push(player.primaryPos);
  if (player.state) meta.push(player.state);
  if (player.isVerified === true) meta.push('Verified');
  if (player.isHidden === true) meta.push('Hidden');
  if (player.athleteUid) meta.push('Claimed');
  return meta.length > 0 ? `${parts[0]} — ${meta.join(' · ')}` : parts[0];
};

export const AdminPendingClaimsQueue = ({
  app,
  appId,
  functionsInstance,
  players: playersProp,
  onPendingCountChange,
}) => {
  const appCtx = useApp();
  const availablePlayers = useMemo(() => {
    const source = Array.isArray(playersProp)
      ? playersProp
      : Array.isArray(appCtx?.players)
      ? appCtx.players
      : [];
    return source
      .filter((p) => p?.id && !p.mergedIntoId)
      .sort((a, b) => {
        const verifiedDiff = (b.isVerified === true ? 1 : 0) - (a.isVerified === true ? 1 : 0);
        if (verifiedDiff !== 0) return verifiedDiff;
        const unclaimedDiff = (a.athleteUid ? 1 : 0) - (b.athleteUid ? 1 : 0);
        if (unclaimedDiff !== 0) return unclaimedDiff;
        return String(a.name || '').localeCompare(String(b.name || ''));
      });
  }, [playersProp, appCtx?.players]);

  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState([]);
  const [recentResolved, setRecentResolved] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [toast, setToast] = useState(null);
  const [resolvingId, setResolvingId] = useState(null);
  const [rejectNotes, setRejectNotes] = useState({});
  const [selectedPlayerIds, setSelectedPlayerIds] = useState({});
  const [athleteSearchTerms, setAthleteSearchTerms] = useState({});

  const loadClaims = useCallback(async () => {
    if (!app || !appId) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const fn = httpsCallable(functionsInstance || getFunctions(app), 'adminListPendingClaims');
      const res = await fn({ appId });
      const data = res?.data || {};
      const nextPending = Array.isArray(data.pending) ? data.pending : [];
      const nextResolved = Array.isArray(data.recentResolved) ? data.recentResolved : [];
      setPending(nextPending);
      setRecentResolved(nextResolved);
      if (typeof onPendingCountChange === 'function') {
        onPendingCountChange(nextPending.length);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Unable to load pending profile claims.');
    } finally {
      setLoading(false);
    }
  }, [app, appId, functionsInstance, onPendingCountChange]);

  useEffect(() => {
    loadClaims();
  }, [loadClaims]);

  const getFilteredPlayersForClaim = useCallback(
    (claim) => {
      const term = (athleteSearchTerms[claim.claimId] || '').trim().toLowerCase();
      const targetName = String(claim.requestedAthleteName || claim.athleteDisplayName || '')
        .trim()
        .toLowerCase();
      const targetGrad = String(claim.requestedGradYear || '').trim();

      const filtered = term
        ? availablePlayers.filter((p) => {
            const hay = [p.name, p.gradYear, p.primaryPos, p.state, p.city, p.id]
              .filter(Boolean)
              .join(' ')
              .toLowerCase();
            return hay.includes(term);
          })
        : availablePlayers;

      return [...filtered].sort((a, b) => {
        const scorePlayer = (p) => {
          let s = 0;
          const pName = String(p.name || '').trim().toLowerCase();
          if (targetName && pName === targetName) s += 100;
          else if (targetName && pName.includes(targetName)) s += 40;
          if (targetGrad && String(p.gradYear || '').trim() === targetGrad) s += 20;
          if (p.isVerified === true) s += 10;
          if (!p.athleteUid) s += 5;
          return s;
        };
        const diff = scorePlayer(b) - scorePlayer(a);
        if (diff !== 0) return diff;
        return String(a.name || '').localeCompare(String(b.name || ''));
      });
    },
    [availablePlayers, athleteSearchTerms]
  );

  const handleResolve = async (claim, action) => {
    if (!app || !appId || !claim?.claimId || resolvingId) return;
    const isStandalone = !claim.playerId;
    const chosenPlayerId = isStandalone
      ? (selectedPlayerIds[claim.claimId] || '').trim()
      : claim.playerId;

    if (action === 'approve' && isStandalone && !chosenPlayerId) {
      setErrorMsg('Please select the matching athlete profile before approving.');
      return;
    }

    setResolvingId(`${claim.claimId}:${action}`);
    setToast(null);
    setErrorMsg('');
    try {
      const fn = httpsCallable(functionsInstance || getFunctions(app), 'adminResolveProfileClaim');
      const payload = {
        appId,
        claimId: claim.claimId,
        action,
        rejectionNote: action === 'reject' ? (rejectNotes[claim.claimId] || '').trim() : '',
      };
      if (action === 'approve' && isStandalone && chosenPlayerId) {
        payload.playerId = chosenPlayerId;
        payload.targetPlayerId = chosenPlayerId;
      }

      const res = await fn(payload);
      const data = res?.data || {};
      const matchedPlayer = chosenPlayerId
        ? availablePlayers.find((p) => p.id === chosenPlayerId)
        : null;
      const resolvedDisplayName =
        matchedPlayer?.name || claim.requestedAthleteName || claim.athleteDisplayName || 'Athlete';

      if (action === 'approve') {
        setToast({
          type: 'success',
          text: data.inviteSent
            ? `Approved ${resolvedDisplayName} for ${claim.requesterEmail}. Single-use 72-hour invite link & backup code emailed.`
            : `Approved ${resolvedDisplayName} for ${claim.requesterEmail}. Single-use 72-hour invite created.`,
        });
      } else {
        setToast({
          type: 'neutral',
          text: `Rejected claim request from ${claim.requesterEmail} for ${resolvedDisplayName}.`,
        });
      }
      await loadClaims();
    } catch (err) {
      setErrorMsg(err?.message || `Unable to ${action} this claim request.`);
    } finally {
      setResolvingId(null);
    }
  };

  return (
    <div data-testid="admin-pending-claims-queue" className="space-y-6 animate-in fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#007A99]">
            Human-Approved Claim Review
          </p>
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#0A192F] mt-0.5">
            Pending Profile Claims
          </h2>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Review unmatched athlete and parent profile claim requests. For standalone requests, match the clinic athlete record and approve to email a single-use 72-hour magic link and backup code.
          </p>
        </div>

        <button
          type="button"
          onClick={loadClaims}
          disabled={loading}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0A192F] text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {toast && (
        <div
          role="status"
          data-testid="admin-claim-resolve-toast"
          className={`rounded-2xl border px-4 py-3.5 text-xs sm:text-sm font-semibold flex items-start gap-2.5 ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-slate-50 border-slate-200 text-slate-800'
          }`}
        >
          <CheckCircle2
            size={17}
            className={toast.type === 'success' ? 'text-emerald-600 shrink-0 mt-0.5' : 'text-slate-500 shrink-0 mt-0.5'}
            aria-hidden="true"
          />
          <span>{toast.text}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          data-testid="admin-claims-error"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-700 flex items-start gap-2"
        >
          <AlertCircle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2.5 text-slate-500">
          <Loader2 size={24} className="animate-spin text-[#007A99]" />
          <p className="text-xs font-bold uppercase tracking-wider">Loading claim requests...</p>
        </div>
      ) : pending.length === 0 ? (
        <div
          data-testid="admin-pending-claims-empty"
          className="rounded-2xl border border-slate-200 bg-slate-50/70 p-8 text-center"
        >
          <p className="text-sm font-bold text-[#0A192F]">No pending profile claims</p>
          <p className="text-xs text-slate-500 mt-1">
            When an athlete or parent submits an unmatched claim request, it will appear here for 1-click approval.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {pending.map((claim) => {
            const isStandalone = !claim.playerId;
            const selectedTargetId = selectedPlayerIds[claim.claimId] || '';
            const approving = resolvingId === `${claim.claimId}:approve`;
            const rejecting = resolvingId === `${claim.claimId}:reject`;
            const busy = Boolean(resolvingId);
            const approveDisabled = busy || (isStandalone && !selectedTargetId);
            const displayAthleteName =
              claim.requestedAthleteName || claim.athleteDisplayName || 'Athlete';
            const filteredPlayers = isStandalone ? getFilteredPlayersForClaim(claim) : [];

            return (
              <div
                key={claim.claimId}
                data-testid={`pending-claim-row-${claim.claimId}`}
                className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3.5"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-extrabold text-[#0A192F] tracking-tight">
                        {displayAthleteName}
                      </h3>
                      {claim.requestedGradYear && (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-slate-100 text-[#0A192F] border border-slate-200 tabular-nums">
                          Class of {claim.requestedGradYear}
                        </span>
                      )}
                      {isStandalone && (
                        <span
                          data-testid={`standalone-claim-badge-${claim.claimId}`}
                          className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-amber-50 text-amber-900 border border-amber-200"
                        >
                          Select Athlete to Match
                        </span>
                      )}
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                          claim.requestedRole === 'parent'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-[#0A192F] text-[#00E5FF]'
                        }`}
                      >
                        {claim.requestedRole === 'parent' ? 'Parent / Guardian' : 'Athlete'}
                      </span>
                      <span className="text-xs font-semibold text-slate-500 tabular-nums">
                        Submitted {formatClaimDate(claim.createdAt)}
                      </span>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-700 break-words">
                      <strong className="text-[#0A192F]">{claim.requesterName}</strong> ·{' '}
                      <span className="font-mono text-xs text-[#007A99] break-all">
                        {claim.requesterEmail}
                      </span>
                    </p>

                    {claim.note && (
                      <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl px-3 py-2 mt-2 leading-relaxed break-words">
                        &ldquo;{claim.note}&rdquo;
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid={`approve-claim-btn-${claim.claimId}`}
                      disabled={approveDisabled}
                      onClick={() => handleResolve(claim, 'approve')}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] disabled:opacity-50 text-[#0A192F] text-xs font-extrabold uppercase tracking-wider shadow-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition-colors"
                    >
                      {approving ? (
                        <>
                          <Loader2 size={14} className="animate-spin" /> Sending...
                        </>
                      ) : (
                        'Approve & Send Link'
                      )}
                    </button>

                    <button
                      type="button"
                      data-testid={`reject-claim-btn-${claim.claimId}`}
                      disabled={busy}
                      onClick={() => handleResolve(claim, 'reject')}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-rose-700 border border-slate-200 hover:border-rose-200 disabled:opacity-50 text-slate-700 text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      {rejecting ? (
                        <>
                          <Loader2 size={14} className="animate-spin" /> Rejecting...
                        </>
                      ) : (
                        'Reject'
                      )}
                    </button>
                  </div>
                </div>

                {isStandalone && (
                  <div
                    data-testid={`claim-athlete-picker-${claim.claimId}`}
                    className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5"
                  >
                    <label
                      htmlFor={`claim-athlete-select-${claim.claimId}`}
                      className="block text-[11px] font-extrabold uppercase tracking-wider text-[#0A192F]"
                    >
                      Select Athlete Record to Link
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <div className="relative sm:col-span-5">
                        <Search
                          size={14}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          aria-label={`Search athletes for ${displayAthleteName}`}
                          data-testid={`claim-athlete-search-${claim.claimId}`}
                          placeholder="Filter athletes by name or grad year..."
                          value={athleteSearchTerms[claim.claimId] || ''}
                          onChange={(e) =>
                            setAthleteSearchTerms((prev) => ({
                              ...prev,
                              [claim.claimId]: e.target.value,
                            }))
                          }
                          disabled={busy}
                          className="w-full min-h-[40px] bg-white border border-slate-200 rounded-xl pl-8 pr-3 py-2 text-xs font-medium text-[#0A192F] focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
                        />
                      </div>

                      <div className="sm:col-span-7">
                        <select
                          id={`claim-athlete-select-${claim.claimId}`}
                          data-testid={`claim-athlete-select-${claim.claimId}`}
                          value={selectedTargetId}
                          onChange={(e) => {
                            setSelectedPlayerIds((prev) => ({
                              ...prev,
                              [claim.claimId]: e.target.value,
                            }));
                            if (errorMsg) setErrorMsg('');
                          }}
                          disabled={busy}
                          className="w-full min-h-[40px] bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-[#0A192F] focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
                        >
                          <option value="">
                            Select Athlete ({filteredPlayers.length} available)...
                          </option>
                          {filteredPlayers.map((p) => (
                            <option key={p.id} value={p.id}>
                              {formatPlayerOptionLabel(p)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <input
                    type="text"
                    aria-label={`Optional rejection note for ${claim.requesterName}`}
                    placeholder="Optional rejection note (internal log)..."
                    value={rejectNotes[claim.claimId] || ''}
                    onChange={(e) =>
                      setRejectNotes((prev) => ({ ...prev, [claim.claimId]: e.target.value }))
                    }
                    disabled={busy}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-700 focus:outline-none focus:bg-white focus:border-[#00E5FF]"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {recentResolved.length > 0 && (
        <div className="pt-4 border-t border-slate-200 space-y-2.5">
          <h3 className="text-xs font-extrabold uppercase tracking-widest text-slate-500">
            Recent Resolved Claims ({recentResolved.length})
          </h3>
          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-slate-50/50 overflow-hidden">
            {recentResolved.map((item) => (
              <div
                key={item.claimId}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-bold text-[#0A192F]">{item.athleteDisplayName}</span>
                  {item.requestedGradYear && (
                    <span className="text-slate-500 tabular-nums"> ({item.requestedGradYear})</span>
                  )}
                  <span className="text-slate-500">
                    {' '}· {item.requesterName} ({item.requesterEmail}) · {item.requestedRole}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                      item.status === 'approved'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {item.status}
                  </span>
                  <span className="text-slate-400">
                    {formatClaimDate(item.resolvedAt || item.createdAt)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
