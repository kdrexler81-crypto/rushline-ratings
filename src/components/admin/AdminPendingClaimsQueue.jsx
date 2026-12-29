// src/components/admin/AdminPendingClaimsQueue.jsx
// Admin-only Pending Profile Claims queue powered by `adminListPendingClaims`
// and `adminResolveProfileClaim` (strictly Admin SDK server callables).

import React, { useState, useEffect, useCallback } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { Loader2, RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';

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

export const AdminPendingClaimsQueue = ({ app, appId, functionsInstance, onPendingCountChange }) => {
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState([]);
  const [recentResolved, setRecentResolved] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [toast, setToast] = useState(null);
  const [resolvingId, setResolvingId] = useState(null);
  const [rejectNotes, setRejectNotes] = useState({});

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

  const handleResolve = async (claim, action) => {
    if (!app || !appId || !claim?.claimId || resolvingId) return;
    setResolvingId(`${claim.claimId}:${action}`);
    setToast(null);
    setErrorMsg('');
    try {
      const fn = httpsCallable(functionsInstance || getFunctions(app), 'adminResolveProfileClaim');
      const res = await fn({
        appId,
        claimId: claim.claimId,
        action,
        rejectionNote: action === 'reject' ? (rejectNotes[claim.claimId] || '').trim() : '',
      });
      const data = res?.data || {};
      if (action === 'approve') {
        setToast({
          type: 'success',
          text: data.inviteSent
            ? `Approved ${claim.athleteDisplayName} for ${claim.requesterEmail}. Single-use 72-hour invite link & backup code emailed.`
            : `Approved ${claim.athleteDisplayName} for ${claim.requesterEmail}. Single-use 72-hour invite created.`,
        });
      } else {
        setToast({
          type: 'neutral',
          text: `Rejected claim request from ${claim.requesterEmail} for ${claim.athleteDisplayName}.`,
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
            Review unmatched athlete and parent profile claim requests. Approving sends a single-use 72-hour magic link and backup code to the requester&apos;s email.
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
            const approving = resolvingId === `${claim.claimId}:approve`;
            const rejecting = resolvingId === `${claim.claimId}:reject`;
            const busy = Boolean(resolvingId);
            return (
              <div
                key={claim.claimId}
                data-testid={`pending-claim-row-${claim.claimId}`}
                className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs space-y-3"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-extrabold text-[#0A192F] tracking-tight">
                        {claim.athleteDisplayName}
                      </h3>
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
                      disabled={busy}
                      onClick={() => handleResolve(claim, 'approve')}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] disabled:opacity-50 text-[#0A192F] text-xs font-extrabold uppercase tracking-wider shadow-xs inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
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
