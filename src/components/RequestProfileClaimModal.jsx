// src/components/RequestProfileClaimModal.jsx
// Plainspoken light-mode modal allowing an athlete or parent/guardian to request
// access to a RushLine Ratings profile (`requestProfileClaim`), either bound to a
// specific `playerId` or in standalone mode (`playerId: null`) with Athlete Full Name + Grad Year.

import React, { useState, useEffect } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { X, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const RequestProfileClaimModal = ({
  isOpen,
  onClose,
  playerId = '',
  athleteName = '',
  initialRole = 'athlete',
  initialEmail = '',
  initialRequesterName = '',
  initialAthleteName = '',
  initialGradYear = '',
}) => {
  const { app, appId, authUser } = useApp();

  const normalizedPlayerId = String(playerId || '').trim();
  const isStandalone = !normalizedPlayerId;

  const [requestedAthleteName, setRequestedAthleteName] = useState('');
  const [requestedGradYear, setRequestedGradYear] = useState('');
  const [requestedRole, setRequestedRole] = useState(
    initialRole === 'parent' ? 'parent' : 'athlete'
  );
  const [requesterName, setRequesterName] = useState('');
  const [requesterEmail, setRequesterEmail] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setRequestedRole(initialRole === 'parent' ? 'parent' : 'athlete');
    setRequestedAthleteName(initialAthleteName || '');
    setRequestedGradYear(initialGradYear ? String(initialGradYear) : '');
    setRequesterName(initialRequesterName || '');
    setRequesterEmail(initialEmail || authUser?.email || '');
    setNote('');
    setErrorMsg('');
    setSuccessMsg('');
  }, [
    isOpen,
    normalizedPlayerId,
    initialRole,
    initialEmail,
    initialRequesterName,
    initialAthleteName,
    initialGradYear,
    authUser?.email,
  ]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const cleanAthleteName = requestedAthleteName.trim();
    const cleanGradYear = requestedGradYear.trim();

    if (isStandalone) {
      if (!cleanAthleteName) {
        setErrorMsg("Please enter the athlete's full name.");
        return;
      }
      if (cleanAthleteName.length > 120) {
        setErrorMsg('Athlete full name must be 120 characters or fewer.');
        return;
      }
      if (!/^\d{4}$/.test(cleanGradYear)) {
        setErrorMsg('Please enter a valid 4-digit graduation year (for example: 2028).');
        return;
      }
      const gradNum = Number(cleanGradYear);
      if (!Number.isInteger(gradNum) || gradNum < 2020 || gradNum > 2045) {
        setErrorMsg('Please enter a valid 4-digit graduation year.');
        return;
      }
    }

    const cleanName =
      requesterName.trim() ||
      (isStandalone && requestedRole === 'athlete' ? cleanAthleteName : '');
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
      const payload = {
        appId,
        playerId: isStandalone ? null : normalizedPlayerId,
        requesterName: cleanName,
        requesterEmail: cleanEmail,
        requestedRole,
        requesterRole: requestedRole,
        note: note.trim(),
      };
      if (isStandalone) {
        payload.requestedAthleteName = cleanAthleteName;
        payload.requestedGradYear = cleanGradYear;
      }

      const res = await requestFn(payload);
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A192F]/70 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md max-h-[calc(100dvh-1.5rem)] flex flex-col overflow-hidden my-auto">
        <div className="bg-[#0A192F] text-white px-5 py-4 flex items-start justify-between gap-3 border-b-2 border-[#00E5FF] shrink-0">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#00E5FF]">
              Profile Verification
            </p>
            <h3
              id="request-profile-claim-title"
              className="text-lg font-extrabold tracking-tight text-white mt-0.5"
            >
              {isStandalone ? 'Request Your Profile' : 'Claim This Profile'}
            </h3>
            {!isStandalone && athleteName && (
              <p className="text-xs text-[#B8C4D0] mt-0.5 truncate">
                {athleteName}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close Claim This Profile modal"
            onClick={() => !submitting && onClose()}
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[#B8C4D0] hover:text-white bg-white/10 hover:bg-white/20 rounded-xl transition-colors shrink-0 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Use the email address from your clinic registration for an instant invite link, or add a short note so our coaching staff can verify and send your link.
          </p>

          {isStandalone && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor="request-claim-athlete-name"
                  className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                >
                  Athlete Full Name
                </label>
                <input
                  id="request-claim-athlete-name"
                  data-testid="request-claim-athlete-name-input"
                  type="text"
                  required
                  maxLength={120}
                  placeholder="Athlete first and last name"
                  value={requestedAthleteName}
                  onChange={(e) => {
                    setRequestedAthleteName(e.target.value);
                    if (errorMsg) setErrorMsg('');
                  }}
                  disabled={submitting}
                  className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-base sm:text-sm font-medium text-[#0A192F] focus:outline-none focus:bg-white focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
                />
              </div>

              <div>
                <label
                  htmlFor="request-claim-grad-year"
                  className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                >
                  Grad Year
                </label>
                <input
                  id="request-claim-grad-year"
                  data-testid="request-claim-grad-year-input"
                  type="text"
                  inputMode="numeric"
                  required
                  maxLength={4}
                  placeholder="2028"
                  value={requestedGradYear}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 4);
                    setRequestedGradYear(digitsOnly);
                    if (errorMsg) setErrorMsg('');
                  }}
                  disabled={submitting}
                  className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-base sm:text-sm font-semibold tabular-nums text-[#0A192F] focus:outline-none focus:bg-white focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
                />
              </div>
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
              className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-base sm:text-sm font-medium text-[#0A192F] focus:outline-none focus:bg-white focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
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
              className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-base sm:text-sm font-medium text-[#0A192F] focus:outline-none focus:bg-white focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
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
              placeholder="e.g., Attended Nov 29 Roxbury clinic"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              disabled={submitting}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-base sm:text-sm font-medium text-[#0A192F] focus:outline-none focus:bg-white focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30 resize-none"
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
              disabled={submitting}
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
