// src/components/RequestProfileClaimModal.jsx
// Plainspoken light-mode modal allowing an athlete or parent/guardian to request
// access to an unclaimed RushLine Ratings profile (`requestProfileClaim`).

import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { X, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const RequestProfileClaimModal = ({
  isOpen,
  onClose,
  playerId = '',
  athleteName = '',
  selectablePlayers = [],
}) => {
  const { app, appId, authUser } = useApp();

  const [selectedPlayerId, setSelectedPlayerId] = useState(playerId || '');
  const [requestedRole, setRequestedRole] = useState('athlete');
  const [requesterName, setRequesterName] = useState('');
  const [requesterEmail, setRequesterEmail] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setSelectedPlayerId(playerId || '');
    setRequesterEmail((prev) => prev || authUser?.email || '');
    setErrorMsg('');
    setSuccessMsg('');
  }, [isOpen, playerId, authUser?.email]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, submitting, onClose]);

  const sortedSelectablePlayers = useMemo(() => {
    if (!Array.isArray(selectablePlayers) || selectablePlayers.length === 0) return [];
    return selectablePlayers
      .filter((p) => (p?.id || p?.playerId) && (p?.name || p?.displayName))
      .map((p) => ({
        id: p.id || p.playerId,
        name: p.name || p.displayName,
        gradYear: p.gradYear || '',
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [selectablePlayers]);

  if (!isOpen) return null;

  const effectivePlayerId = (playerId || selectedPlayerId || '').trim();
  const displayAthleteName =
    athleteName ||
    sortedSelectablePlayers.find((p) => p.id === effectivePlayerId)?.name ||
    '';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!effectivePlayerId) {
      setErrorMsg('Please select the athlete profile you want to claim.');
      return;
    }
    const cleanName = requesterName.trim();
    if (!cleanName) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    const cleanEmail = requesterEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (!app || !appId) {
      setErrorMsg('Unable to submit your claim right now. Please refresh and try again.');
      return;
    }

    setSubmitting(true);
    try {
      const requestFn = httpsCallable(getFunctions(app), 'requestProfileClaim');
      const res = await requestFn({
        appId,
        playerId: effectivePlayerId,
        requesterName: cleanName,
        requesterEmail: cleanEmail,
        requestedRole,
        note: note.trim(),
      });
      setSuccessMsg(
        res?.data?.message ||
          "If your email matches our clinic records, you'll receive an invite right away. Otherwise, our team will review your request and follow up."
      );
      setNote('');
    } catch (err) {
      setErrorMsg(
        err?.message || 'Unable to submit your claim request right now. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="request-profile-claim-title"
      data-testid="request-profile-claim-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A192F]/70 backdrop-blur-xs p-3.5 sm:p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden my-auto">
        <div className="bg-[#0A192F] text-white px-5 py-4 flex items-start justify-between gap-3 border-b-2 border-[#00E5FF]">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#00E5FF]">
              Profile Verification
            </p>
            <h3
              id="request-profile-claim-title"
              className="text-lg font-extrabold tracking-tight text-white mt-0.5"
            >
              Claim This Profile
            </h3>
            {displayAthleteName && (
              <p className="text-xs text-[#B8C4D0] mt-0.5 truncate">
                {displayAthleteName}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close Claim This Profile modal"
            onClick={() => !submitting && onClose()}
            className="text-[#B8C4D0] hover:text-white bg-white/10 hover:bg-white/20 p-2 rounded-lg transition-colors shrink-0 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-5 sm:p-6 space-y-4">
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Use the email address from your clinic registration for an instant invite link, or add a short note so our coaching staff can verify and send your link.
          </p>

          {!playerId && (
            <div>
              <label
                htmlFor="request-claim-player-select"
                className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
              >
                Athlete Profile
              </label>
              {sortedSelectablePlayers.length > 0 ? (
                <select
                  id="request-claim-player-select"
                  data-testid="request-claim-player-select"
                  value={selectedPlayerId}
                  onChange={(e) => {
                    setSelectedPlayerId(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  disabled={submitting}
                  className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#0A192F] focus:outline-none focus:bg-white focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
                >
                  <option value="">Select an athlete profile...</option>
                  {sortedSelectablePlayers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}{p.gradYear ? ` (${p.gradYear})` : ''}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-xs text-slate-600 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-3">
                  Open the athlete&apos;s profile from the{' '}
                  <Link
                    to="/leaderboard"
                    onClick={onClose}
                    className="font-bold text-[#007A99] hover:underline"
                  >
                    Prospect Leaderboard
                  </Link>{' '}
                  and tap &ldquo;Is this your profile? Claim it.&rdquo;
                </p>
              )}
            </div>
          )}

          <div>
            <span className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5">
              I am the...
            </span>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Requested role">
              {[
                { id: 'athlete', label: 'Athlete' },
                { id: 'parent', label: 'Parent or Guardian' },
              ].map((opt) => {
                const active = requestedRole === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    data-testid={`request-claim-role-${opt.id}`}
                    onClick={() => setRequestedRole(opt.id)}
                    disabled={submitting}
                    className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#0A192F] text-[#00E5FF] border-[#0A192F]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="request-claim-name"
              className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
            >
              Your Name
            </label>
            <input
              id="request-claim-name"
              data-testid="request-claim-name-input"
              type="text"
              autoComplete="name"
              placeholder="First and last name"
              value={requesterName}
              onChange={(e) => {
                setRequesterName(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              disabled={submitting}
              className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#0A192F] focus:outline-none focus:bg-white focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
            />
          </div>

          <div>
            <label
              htmlFor="request-claim-email"
              className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
            >
              Email Address
            </label>
            <input
              id="request-claim-email"
              data-testid="request-claim-email-input"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={requesterEmail}
              onChange={(e) => {
                setRequesterEmail(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              disabled={submitting}
              className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#0A192F] focus:outline-none focus:bg-white focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
            />
          </div>

          <div>
            <label
              htmlFor="request-claim-note"
              className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
            >
              Optional Note
            </label>
            <textarea
              id="request-claim-note"
              data-testid="request-claim-note-input"
              rows={3}
              maxLength={500}
              placeholder="e.g., Attended the Nov 29 Turkey Bowl Clinic at Horseshoe Lake"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={submitting}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[#0A192F] focus:outline-none focus:bg-white focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30 resize-none"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              data-testid="request-claim-error"
              className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700 flex items-start gap-2"
            >
              <AlertCircle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              data-testid="request-claim-success"
              className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-3 text-xs font-semibold text-emerald-900 flex items-start gap-2 leading-relaxed"
            >
              <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-600" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              data-testid="request-claim-submit-btn"
              disabled={submitting || !effectivePlayerId}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] disabled:opacity-50 text-[#0A192F] text-xs font-extrabold uppercase tracking-wider shadow-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A192F]"
            >
              {submitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Submitting...
                </>
              ) : (
                'Submit Claim Request'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
