// src/pages/ClaimInvitePage.jsx
// Handles `/claim?token=...` magic links and secondary backup code entry for parent invites.
// Preserves `?token=...` across login, signup, and email verification redirects.

import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { sendEmailVerification } from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { RequestProfileClaimModal } from '../components/RequestProfileClaimModal';

const PENDING_CLAIM_TOKEN_KEY = 'rushline_pending_claim_token';

export const ClaimInvitePage = ({ onOpenLogin }) => {
  const { app, appId, authUser, authLoading, syncLinkedFamilyProfile } = useApp();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const queryToken = (searchParams.get('token') || '').trim();
  const modeParam = (searchParams.get('mode') || '').trim().toLowerCase();
  const [storedToken, setStoredToken] = useState('');
  const activeToken = queryToken || storedToken;

  const [submittingToken, setSubmittingToken] = useState(false);
  const [tokenError, setTokenError] = useState('');
  const [resendingEmail, setResendingEmail] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [reloadingVerify, setReloadingVerify] = useState(false);

  const [fallbackCode, setFallbackCode] = useState('');
  const [submittingCode, setSubmittingCode] = useState(false);
  const [codeError, setCodeError] = useState('');
  const [claimedSuccess, setClaimedSuccess] = useState('');
  const [isRequestClaimOpen, setIsRequestClaimOpen] = useState(modeParam === 'request');

  const autoSubmittedRef = useRef(false);

  useEffect(() => {
    if (modeParam === 'request') {
      setIsRequestClaimOpen(true);
    }
  }, [modeParam]);

  const handleCloseRequestClaim = () => {
    setIsRequestClaimOpen(false);
    if (searchParams.get('mode') === 'request') {
      const next = new URLSearchParams(searchParams);
      next.delete('mode');
      setSearchParams(next, { replace: true });
    }
  };

  // Persist ?token=... in sessionStorage so auth & email verification redirects never drop it
  useEffect(() => {
    try {
      if (queryToken) {
        sessionStorage.setItem(PENDING_CLAIM_TOKEN_KEY, queryToken);
        setStoredToken(queryToken);
      } else {
        const saved = sessionStorage.getItem(PENDING_CLAIM_TOKEN_KEY) || '';
        if (saved) setStoredToken(saved);
      }
    } catch {
      // Ignore storage errors
    }
  }, [queryToken]);

  const clearPendingToken = () => {
    try {
      sessionStorage.removeItem(PENDING_CLAIM_TOKEN_KEY);
    } catch {
      // Ignore storage errors
    }
    setStoredToken('');
  };

  const completeClaimAndRoute = (data) => {
    clearPendingToken();
    const resolvedRole = data?.role === 'athlete' ? 'athlete' : 'parent';
    if (typeof syncLinkedFamilyProfile === 'function') {
      syncLinkedFamilyProfile({
        playerId: data?.playerId || null,
        role: resolvedRole,
      });
    }
    setClaimedSuccess(
      resolvedRole === 'athlete'
        ? `Connected! ${data?.athleteName || 'Your athlete'}'s profile is now linked to your Athlete Locker Room.`
        : `Connected! ${data?.athleteName || 'Your athlete'}'s profile is now linked to your Family Dashboard.`
    );
    navigate(resolvedRole === 'athlete' ? '/athlete?claimed=1' : '/parent?claimed=1', {
      replace: true,
    });
  };

  // Auto-submit magic-link token once logged in and email is verified
  useEffect(() => {
    if (
      authLoading ||
      !authUser ||
      authUser.emailVerified !== true ||
      !activeToken ||
      !app ||
      !appId ||
      autoSubmittedRef.current
    ) {
      return;
    }

    autoSubmittedRef.current = true;
    let active = true;
    const submitMagicLink = async () => {
      setSubmittingToken(true);
      setTokenError('');
      try {
        const acceptFn = httpsCallable(getFunctions(app), 'acceptParentInvite');
        const res = await acceptFn({ appId, token: activeToken });
        if (!active) return;
        completeClaimAndRoute(res?.data || {});
      } catch (err) {
        if (!active) return;
        setTokenError(
          err?.message || 'Unable to accept this invite link. You can enter the backup code below.'
        );
      } finally {
        if (active) setSubmittingToken(false);
      }
    };

    submitMagicLink();
    return () => {
      active = false;
    };
  }, [authLoading, authUser, activeToken, app, appId]);

  const returnToPath = activeToken
    ? `/claim?token=${encodeURIComponent(activeToken)}`
    : '/claim';

  const handleResendVerification = async () => {
    if (!authUser || resendingEmail) return;
    setResendingEmail(true);
    setResendMessage('');
    try {
      await sendEmailVerification(authUser);
      setResendMessage('Verification email sent. Check your inbox and spam folder, then tap "I\'ve Verified — Continue".');
    } catch (err) {
      setResendMessage(
        err?.code === 'auth/too-many-requests'
          ? 'Verification email was sent recently. Please wait a minute before trying again.'
          : 'Unable to resend right now. Please try again in a moment.'
      );
    } finally {
      setResendingEmail(false);
    }
  };

  const handleReloadVerificationStatus = async () => {
    if (!authUser || reloadingVerify) return;
    setReloadingVerify(true);
    setTokenError('');
    try {
      await authUser.reload();
      await authUser.getIdToken(true);
      if (authUser.emailVerified && activeToken && app && appId) {
        autoSubmittedRef.current = true;
        setSubmittingToken(true);
        const acceptFn = httpsCallable(getFunctions(app), 'acceptParentInvite');
        const res = await acceptFn({ appId, token: activeToken });
        completeClaimAndRoute(res?.data || {});
      } else if (!authUser.emailVerified) {
        setResendMessage('Email is still unverified. Click the link in your inbox first, then try again.');
      }
    } catch (err) {
      setTokenError(err?.message || 'Unable to verify right now. Please try again.');
    } finally {
      setReloadingVerify(false);
      setSubmittingToken(false);
    }
  };

  const handleFallbackCodeSubmit = async (e) => {
    e.preventDefault();
    setCodeError('');
    const cleanCode = fallbackCode.trim().toUpperCase();
    if (!cleanCode) {
      setCodeError('Enter the backup code from your invite email (for example: PR-ABCD-2345).');
      return;
    }
    if (!authUser) {
      setCodeError('Please sign in or create a free Parent account first to enter your backup code.');
      return;
    }
    if (authUser.emailVerified !== true) {
      setCodeError('Please verify your email address before entering a backup code.');
      return;
    }
    if (!app || !appId) {
      setCodeError('Service unavailable right now. Please refresh and try again.');
      return;
    }

    setSubmittingCode(true);
    try {
      const acceptFn = httpsCallable(getFunctions(app), 'acceptParentInvite');
      const res = await acceptFn({ appId, fallbackCode: cleanCode });
      completeClaimAndRoute(res?.data || {});
    } catch (err) {
      setCodeError(
        err?.message || 'Could not accept that backup code. Check the code and your parent email address.'
      );
    } finally {
      setSubmittingCode(false);
    }
  };

  return (
    <div className="w-full max-w-xl mx-auto px-4 py-10 sm:py-14 overflow-x-clip box-border">
      <div
        data-testid="claim-invite-card"
        className="w-full bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden"
      >
        <div className="bg-[#0A192F] text-white px-6 py-5 border-b-2 border-[#00E5FF]">
          <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#00E5FF]">
            RushLine Family Link
          </p>
          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white mt-1">
            Accept Parent Invite
          </h1>
          <p className="text-xs sm:text-sm text-[#B8C4D0] mt-1 leading-relaxed">
            Connect your parent account to view verified metrics and manage college coach messages in your Family Compliance Inbox.
          </p>
        </div>

        <div className="p-6 space-y-6">
          {authLoading ? (
            <div className="py-8 flex flex-col items-center gap-3 text-center">
              <Loader2 size={28} className="animate-spin text-[#007A99]" />
              <p className="text-sm font-semibold text-slate-600">Checking your account...</p>
            </div>
          ) : !authUser ? (
            <div data-testid="claim-logged-out-prompt" className="space-y-4">
              <p className="text-sm text-slate-700 leading-relaxed">
                Sign in with the parent email address your invite was sent to—or create a free Parent account using that exact email. Your invite link will stay attached automatically.
              </p>
              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  data-testid="claim-signin-btn"
                  onClick={() => onOpenLogin && onOpenLogin('parent_login', { returnTo: returnToPath })}
                  className="min-h-[44px] flex-1 px-5 py-2.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-xs font-extrabold uppercase tracking-wider shadow-xs cursor-pointer transition-colors"
                >
                  Sign In as Parent
                </button>
                <button
                  type="button"
                  data-testid="claim-signup-btn"
                  onClick={() => onOpenLogin && onOpenLogin('parent_signup', { returnTo: returnToPath })}
                  className="min-h-[44px] flex-1 px-5 py-2.5 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-white text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors"
                >
                  Create Free Parent Account
                </button>
              </div>
            </div>
          ) : authUser.emailVerified !== true ? (
            <div data-testid="claim-verify-email-prompt" className="space-y-4">
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-1.5">
                <p className="text-sm font-bold text-[#0A192F]">
                  Verify your email ({authUser.email}) to accept this invite
                </p>
                <p className="text-xs text-slate-700 leading-relaxed">
                  For minor-safety compliance, we confirm your parent email address before connecting your athlete&apos;s profile.
                </p>
              </div>

              {resendMessage && (
                <p
                  data-testid="claim-verify-status"
                  className="text-xs font-semibold text-[#007A99]"
                >
                  {resendMessage}
                </p>
              )}

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  data-testid="claim-resend-verification-btn"
                  onClick={handleResendVerification}
                  disabled={resendingEmail}
                  className="min-h-[44px] flex-1 px-4 py-2.5 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] disabled:opacity-60 text-white text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {resendingEmail ? <Loader2 size={14} className="animate-spin" /> : null}
                  Resend Verification Email
                </button>
                <button
                  type="button"
                  data-testid="claim-check-verified-btn"
                  onClick={handleReloadVerificationStatus}
                  disabled={reloadingVerify}
                  className="min-h-[44px] flex-1 px-4 py-2.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] disabled:opacity-60 text-[#0A192F] text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  {reloadingVerify ? <Loader2 size={14} className="animate-spin" /> : null}
                  I&apos;ve Verified — Continue
                </button>
              </div>
            </div>
          ) : submittingToken ? (
            <div data-testid="claim-submitting-state" className="py-8 flex flex-col items-center gap-3 text-center">
              <Loader2 size={28} className="animate-spin text-[#007A99]" />
              <p className="text-sm font-bold text-[#0A192F]">Connecting your parent account...</p>
            </div>
          ) : null}

          {claimedSuccess && (
            <div
              role="status"
              data-testid="claim-success-banner"
              className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-semibold text-emerald-900 flex items-start gap-2"
            >
              <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{claimedSuccess}</span>
            </div>
          )}

          {tokenError && (
            <div
              role="alert"
              data-testid="claim-token-error"
              className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-700 flex items-start gap-2"
            >
              <AlertCircle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>{tokenError}</span>
            </div>
          )}

          {/* SECONDARY FALLBACK CODE ENTRY */}
          <div className="pt-5 border-t border-slate-200 space-y-3">
            <div>
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#0A192F]">
                Have a backup code instead?
              </h2>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                Enter the 11-character code from your athlete&apos;s invite email (for example: <span className="font-mono font-bold tabular-nums text-[#0A192F]">PR-ABCD-2345</span>).
              </p>
            </div>

            <form
              data-testid="claim-fallback-code-form"
              onSubmit={handleFallbackCodeSubmit}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <input
                type="text"
                data-testid="claim-fallback-code-input"
                aria-label="Backup invite code"
                placeholder="PR-XXXX-XXXX"
                value={fallbackCode}
                onChange={(e) => {
                  setFallbackCode(e.target.value.toUpperCase());
                  if (codeError) setCodeError('');
                }}
                disabled={submittingCode}
                className="flex-1 min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-base sm:text-sm font-mono font-bold uppercase tracking-wider tabular-nums text-[#0A192F] focus:outline-none focus:bg-white focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
              />
              <button
                type="submit"
                data-testid="claim-fallback-code-submit"
                disabled={submittingCode || !authUser || authUser.emailVerified !== true}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] disabled:opacity-50 text-[#0A192F] text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 cursor-pointer transition-colors shrink-0"
              >
                {submittingCode ? (
                  <>
                    <Loader2 size={14} className="animate-spin" /> Linking...
                  </>
                ) : (
                  'Accept Backup Code'
                )}
              </button>
            </form>

            {codeError && (
              <p
                role="alert"
                data-testid="claim-fallback-code-error"
                className="text-xs font-semibold text-rose-700 flex items-start gap-1.5"
              >
                <AlertCircle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                <span>{codeError}</span>
              </p>
            )}
          </div>

          <div
            data-testid="claim-standalone-request-card"
            className="pt-5 border-t border-slate-200"
          >
            <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-[#0A192F]">
                  Don&apos;t have a link or code?
                </p>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                  Request your profile using your athlete&apos;s name, graduation year, and email.
                </p>
              </div>
              <button
                type="button"
                data-testid="claim-page-request-btn"
                onClick={() => setIsRequestClaimOpen(true)}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-[#00E5FF] text-xs font-extrabold uppercase tracking-wider shrink-0 cursor-pointer transition-colors"
              >
                Request your profile
              </button>
            </div>
          </div>
        </div>
      </div>

      <RequestProfileClaimModal
        isOpen={isRequestClaimOpen}
        onClose={handleCloseRequestClaim}
      />
    </div>
  );
};
