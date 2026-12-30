// src/components/PublicScoreVisibilityToggle.jsx
// Accessible Profile Settings / Score Visibility switch for FamilyDashboard.
// Persists `showPublicScore` (boolean) directly to players/{playerId} with instant feedback.

import React, { useState, useEffect } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { getResolvedRushLineScore } from '../utils/ratingBenchmarks';
import { resolvePublicScoreVisibility } from '../utils/scoreVisibility';

export const PublicScoreVisibilityToggle = ({ player, db, appId }) => {
  const effectiveScore = getResolvedRushLineScore(player) ?? 0;
  const derivedVisible = resolvePublicScoreVisibility(player, effectiveScore);

  const [optimisticValue, setOptimisticValue] = useState(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: 'success' | 'error', text: string }

  // Clear local override whenever Firestore syncs an updated player or showPublicScore value
  useEffect(() => {
    setOptimisticValue(null);
  }, [player?.id, player?.showPublicScore]);

  if (!player?.id) return null;

  const isPublicScoreVisible =
    optimisticValue !== null ? optimisticValue : derivedVisible;

  const handleToggle = async () => {
    if (!db || !appId || !player?.id || saving) return;
    const nextValue = !isPublicScoreVisible;
    setOptimisticValue(nextValue);
    setSaving(true);
    setFeedback(null);

    try {
      const playerRef = doc(
        db,
        'artifacts',
        appId,
        'public',
        'data',
        'players',
        String(player.id)
      );
      await updateDoc(playerRef, { showPublicScore: nextValue });
      setFeedback({
        type: 'success',
        text: nextValue
          ? 'Saved. Your RushLine Score is now visible on your public profile.'
          : 'Saved. Your numeric score is private from public visitors. Approved college coaches can still view your full profile.',
      });
    } catch (err) {
      setOptimisticValue(null);
      setFeedback({
        type: 'error',
        text:
          err?.message ||
          'Could not update public score visibility. Please try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      data-testid="public-score-visibility-card"
      aria-labelledby="public-score-toggle-label"
      className="w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#007A99]">
              Profile Settings &amp; Visibility
            </span>
            <span
              data-testid="public-score-visibility-status"
              className={`text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                isPublicScoreVisible
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-100 text-[#0A192F] border-slate-200'
              }`}
            >
              {isPublicScoreVisible ? 'Publicly Shown' : 'Coaches & Family Only'}
            </span>
          </div>

          <h3
            id="public-score-toggle-label"
            className="text-base sm:text-lg font-extrabold tracking-tight text-[#0A192F]"
          >
            Display RushLine Score on Public Profile
          </h3>

          <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
            College coaches can always view your full verified profile. Toggle this off to keep your numeric score private from public visitors.
          </p>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
          <span className="text-xs font-bold uppercase tracking-wider text-[#475569] sm:hidden">
            {isPublicScoreVisible ? 'On' : 'Off'}
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={isPublicScoreVisible}
            aria-labelledby="public-score-toggle-label"
            data-testid="public-score-visibility-toggle"
            disabled={saving || !db || !appId}
            onClick={handleToggle}
            className={`relative inline-flex items-center w-14 h-8 rounded-full p-1 transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] focus-visible:ring-offset-2 ${
              isPublicScoreVisible ? 'bg-[#0A192F]' : 'bg-slate-300'
            } ${saving || !db || !appId ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
          >
            <span
              className={`w-6 h-6 rounded-full bg-white shadow-sm transition-transform flex items-center justify-center ${
                isPublicScoreVisible ? 'translate-x-6' : 'translate-x-0'
              }`}
            >
              {saving && (
                <Loader2
                  size={12}
                  className="animate-spin text-[#007A99]"
                  aria-hidden="true"
                />
              )}
            </span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          data-testid={
            feedback.type === 'error'
              ? 'public-score-toggle-error'
              : 'public-score-toggle-feedback'
          }
          className={`mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-semibold flex items-start gap-2 ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-600" aria-hidden="true" />
          ) : (
            <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-600" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}
    </section>
  );
};
