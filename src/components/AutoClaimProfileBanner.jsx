// src/components/AutoClaimProfileBanner.jsx
// Checks on FamilyDashboard load whether the verified signed-in user matches
// an unclaimed RushLine Verified clinic profile via server-only playerPii lookup.

import React, { useState, useEffect } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const AutoClaimProfileBanner = ({
  isAlreadyVerified = false,
  onClaimed,
  onCheckStatusChange,
}) => {
  const { app, appId, authUser, syncLinkedFamilyProfile } = useApp();
  const [checking, setChecking] = useState(false);
  const [match, setMatch] = useState(null);
  const [claiming, setClaiming] = useState(false);
  const [claimedSuccess, setClaimedSuccess] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    const runCheck = async () => {
      if (isAlreadyVerified) {
        setMatch(null);
        onCheckStatusChange?.('verified');
        return;
      }
      if (!app || !appId || !authUser?.uid) {
        setMatch(null);
        onCheckStatusChange?.('idle');
        return;
      }
      if (authUser.emailVerified !== true) {
        setMatch(null);
        onCheckStatusChange?.('not_found');
        return;
      }
      setChecking(true);
      onCheckStatusChange?.('checking');
      try {
        const checkFn = httpsCallable(getFunctions(app), 'checkUnclaimedProfileByEmail');
        const res = await checkFn({ appId });
        if (!active) return;
        const data = res?.data || {};
        if (data.found && data.playerId) {
          setMatch(data);
          onCheckStatusChange?.('found');
        } else {
          setMatch(null);
          onCheckStatusChange?.('not_found');
        }
      } catch {
        if (active) {
          setMatch(null);
          onCheckStatusChange?.('not_found');
        }
      } finally {
        if (active) setChecking(false);
      }
    };

    runCheck();
    return () => {
      active = false;
    };
  }, [app, appId, authUser?.uid, authUser?.emailVerified, isAlreadyVerified, onCheckStatusChange]);

  if (checking || (!match && !claimedSuccess)) {
    return null;
  }

  const handleClaim = async () => {
    if (!app || !appId || !match?.playerId || claiming) return;
    setClaiming(true);
    setErrorMsg('');
    try {
      const claimFn = httpsCallable(getFunctions(app), 'claimVerifiedProfileByEmail');
      const res = await claimFn({ appId, playerId: match.playerId });
      const data = res?.data || {};
      if (typeof syncLinkedFamilyProfile === 'function') {
        syncLinkedFamilyProfile({
          playerId: data.playerId || match.playerId,
          role: data.matchRole || match.matchRole || null,
        });
      }
      setClaimedSuccess(
        `Verified combine profile linked for ${data.athleteName || match.athleteName}. Your official laser times and RushLine Verified badge are now active.`
      );
      setMatch(null);
      onCheckStatusChange?.('claimed');
      if (typeof onClaimed === 'function') {
        onClaimed(data);
      }
    } catch (err) {
      setErrorMsg(
        err?.message || 'Unable to claim your verified profile right now. Please try again.'
      );
    } finally {
      setClaiming(false);
    }
  };

  if (claimedSuccess) {
    return (
      <div
        role="status"
        data-testid="auto-claim-success-banner"
        className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 flex items-start gap-3 text-emerald-950"
      >
        <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
        <p className="text-xs sm:text-sm font-semibold leading-relaxed">{claimedSuccess}</p>
      </div>
    );
  }

  return (
    <section
      data-testid="auto-claim-profile-banner"
      aria-label="Claim Verified Combine Profile"
      className="mb-6 w-full max-w-full overflow-hidden rounded-2xl border-2 border-[#00E5FF] bg-white shadow-sm"
    >
      <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#007A99]">
            RushLine Verified Match Found
          </p>
          <h3 className="text-base sm:text-lg font-extrabold tracking-tight text-[#0A192F]">
            We found your verified RushLine combine profile
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed tabular-nums">
            <strong className="text-[#0A192F]">{match.athleteName}</strong>
            {match.primaryPos ? ` · ${match.primaryPos}` : ''}
            {match.gradYear ? ` · Class of ${match.gradYear}` : ''}
            {typeof match.dnaScore === 'number'
              ? ` · RushLine Score ${match.dnaScore.toFixed(1)}`
              : ''}
          </p>
          {errorMsg && (
            <p
              role="alert"
              data-testid="auto-claim-error"
              className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700"
            >
              <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
              <span>{errorMsg}</span>
            </p>
          )}
        </div>

        <button
          type="button"
          data-testid="auto-claim-profile-btn"
          onClick={handleClaim}
          disabled={claiming}
          className="min-h-[44px] w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] disabled:opacity-60 text-[#0A192F] text-xs font-extrabold uppercase tracking-wider shadow-xs inline-flex items-center justify-center gap-2 transition-colors shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A192F]"
        >
          {claiming ? (
            <>
              <Loader2 size={14} className="animate-spin" /> Claiming...
            </>
          ) : (
            'Claim Verified Profile'
          )}
        </button>
      </div>
    </section>
  );
};
