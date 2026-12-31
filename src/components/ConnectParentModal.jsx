// src/components/ConnectParentModal.jsx
// Plainspoken light-mode modal allowing a verified-email athlete to invite a parent/guardian
// via magic link + 72-hour backup code (`createParentInvite`).

import React, { useState, useEffect } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { X, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const ConnectParentModal = ({ isOpen, onClose, playerId, onInviteSent }) => {
  const { app, appId, authUser } = useApp();
  const [parentEmail, setParentEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !sending) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, sending, onClose]);

  if (!isOpen) return null;

  const isEmailVerified = authUser?.emailVerified === true;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    const cleanEmail = parentEmail.trim().toLowerCase();
    if (!cleanEmail) {
      setErrorMsg('Please enter your parent or guardian email address.');
      return;
    }
    if (!isEmailVerified) {
      setErrorMsg('Please verify your own email address before inviting a parent.');
      return;
    }
    if (!app || !appId || !playerId) {
      setErrorMsg('Unable to send invite right now. Please refresh and try again.');
      return;
    }

    setSending(true);
    try {
      const inviteFn = httpsCallable(getFunctions(app), 'createParentInvite');
      const res = await inviteFn({
        appId,
        playerId,
        parentEmail: cleanEmail,
      });
      setSuccessMsg(
        'Invite sent! Your parent can tap the link in their email or enter the backup code within 72 hours.'
      );
      setParentEmail('');
      if (typeof onInviteSent === 'function') {
        onInviteSent({
          parentEmail: cleanEmail,
          expiresAt: res?.data?.expiresAt || null,
        });
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Unable to send parent invite right now.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-parent-modal-title"
      data-testid="connect-parent-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A192F]/70 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-md max-h-[calc(100dvh-1.5rem)] flex flex-col overflow-hidden my-auto">
        <div className="bg-[#0A192F] text-white px-5 py-4 flex items-start justify-between gap-3 border-b-2 border-[#00E5FF] shrink-0">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#00E5FF]">
              Family Connection
            </p>
            <h3
              id="connect-parent-modal-title"
              className="text-lg font-extrabold tracking-tight text-white mt-0.5"
            >
              Connect a Parent or Guardian
            </h3>
          </div>
          <button
            type="button"
            aria-label="Close Connect a Parent modal"
            onClick={() => !sending && onClose()}
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-[#B8C4D0] hover:text-white bg-white/10 hover:bg-white/20 rounded-xl transition-colors shrink-0 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Linking a parent or guardian unlocks college coach messaging on RushLine Ratings. All messages between college staffs and minor athletes pass through your family&apos;s Compliance Inbox for safety.
          </p>

          {!isEmailVerified && (
            <div
              role="alert"
              className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs font-semibold text-amber-900"
            >
              Verify your email address first using the reminder bar at the top of your dashboard before inviting a parent.
            </div>
          )}

          <div>
            <label
              htmlFor="connect-parent-email"
              className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
            >
              Parent / Guardian Email
            </label>
            <input
              id="connect-parent-email"
              data-testid="connect-parent-email-input"
              type="email"
              autoComplete="email"
              placeholder="parent@example.com"
              value={parentEmail}
              onChange={(e) => {
                setParentEmail(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              disabled={sending}
              className="w-full min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-base sm:text-sm font-medium text-[#0A192F] focus:outline-none focus:bg-white focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              data-testid="connect-parent-error"
              className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700 flex items-start gap-2"
            >
              <AlertCircle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              data-testid="connect-parent-success"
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
              disabled={sending}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              data-testid="connect-parent-submit-btn"
              disabled={sending || !isEmailVerified}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] disabled:opacity-50 text-[#0A192F] text-xs font-extrabold uppercase tracking-wider shadow-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A192F]"
            >
              {sending ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Sending Invite...
                </>
              ) : (
                'Send Parent Invite'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
