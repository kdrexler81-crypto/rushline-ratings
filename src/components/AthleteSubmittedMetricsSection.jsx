// src/components/AthleteSubmittedMetricsSection.jsx
// Clean light-mode card + modal allowing the owning athlete or linked parent
// to submit/update strictly allowlisted self-reported athletic metrics while
// keeping verified combine metrics, dnaScore, isVerified, isHidden, and playerPii locked.

import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { Edit3, X, Save, Loader2, AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react';
import {
  SELF_REPORTED_METRIC_FIELDS,
  HAND_TIME_PENALTY,
  buildSelfReportedFormState,
  validateSelfReportedMetricsForm,
  formatSelfReportedMetricValue,
  calculateSelfReportedDNAScore,
} from '../utils/selfReportedMetrics';
import { getPositiveTierLabel } from '../utils/ratingBenchmarks';
import { isAthleteVerified } from '../config/verification';
import {
  InfoTooltip,
  RUSHLINE_SCORE_TOOLTIP,
  MAX_SPEED_TOOLTIP,
  UNVERIFIED_METRIC_TOOLTIP,
  UNTESTED_METRICS_PROMPT,
} from './InfoTooltip';

// Catching %, Throwing Accuracy %, and Flag Pull % are tracked exclusively at RushLine Verified clinics.
export const VERIFIED_ONLY_SKILL_KEYS = new Set(['catching', 'throwing', 'flag']);

export const VISIBLE_SELF_REPORTED_FIELDS = Object.freeze(
  SELF_REPORTED_METRIC_FIELDS.filter((field) => !VERIFIED_ONLY_SKILL_KEYS.has(field.key))
);

export function hasVisibleSelfReportedMetrics(player) {
  const map = player?.selfReportedMetrics;
  if (!map || typeof map !== 'object') return false;
  return VISIBLE_SELF_REPORTED_FIELDS.some(
    (field) => typeof map[field.key] === 'number' && Number.isFinite(map[field.key])
  );
}

const CATEGORY_GROUPS = [
  { id: 'speed', title: 'Speed & Agility' },
  { id: 'explosiveness', title: 'Explosiveness' },
];

export const AthleteSubmittedMetricsSection = ({
  player,
  db,
  appId,
  canEdit = false,
  showVerifiedCtaFooter = false,
  onSaved,
}) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [formState, setFormState] = useState(() => buildSelfReportedFormState(player));
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const hasMetrics = hasVisibleSelfReportedMetrics(player);
  const isVerifiedProfile = isAthleteVerified(player);
  const savedScoreResult = useMemo(
    () => calculateSelfReportedDNAScore(player),
    [player]
  );

  const liveModalScoreResult = useMemo(() => {
    if (!isModalOpen || isVerifiedProfile) return null;
    const { payload } = validateSelfReportedMetricsForm(formState);
    return calculateSelfReportedDNAScore({
      metrics: payload,
      position: player?.primaryPos || player?.pos || 'ATH',
      gradYear: player?.gradYear,
      grade: player?.grade,
    });
  }, [isModalOpen, isVerifiedProfile, formState, player?.primaryPos, player?.pos, player?.gradYear, player?.grade]);

  useEffect(() => {
    if (!isModalOpen) {
      setFormState(buildSelfReportedFormState(player));
    }
  }, [player, isModalOpen]);

  useEffect(() => {
    if (!isModalOpen) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !saving) {
        setIsModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isModalOpen, saving]);

  // For non-owners (e.g. scouts), only render when the athlete has submitted metrics
  if (!canEdit && !hasMetrics) {
    return null;
  }

  const openModal = () => {
    setFormState(buildSelfReportedFormState(player));
    setFieldErrors({});
    setSubmitError('');
    setSavedNotice(false);
    setIsModalOpen(true);
  };

  const handleInputChange = (key, value) => {
    setFormState((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
    if (submitError) setSubmitError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canEdit || !db || !appId || !player?.id) return;

    const { valid, errors, payload } = validateSelfReportedMetricsForm(formState);
    if (!valid) {
      setFieldErrors(errors);
      setSubmitError('Please fix the highlighted metric values before saving.');
      return;
    }

    setSaving(true);
    setFieldErrors({});
    setSubmitError('');

    try {
      const playerRef = doc(db, 'artifacts', appId, 'public', 'data', 'players', String(player.id));
      await updateDoc(playerRef, {
        selfReportedMetrics: payload,
        updatedAt: serverTimestamp(),
      });

      if (onSaved) {
        onSaved(payload);
      }
      setIsModalOpen(false);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 4000);
    } catch (err) {
      setSubmitError(err?.message || 'Unable to save athlete-submitted metrics. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const currentMap =
    player?.selfReportedMetrics && typeof player.selfReportedMetrics === 'object'
      ? player.selfReportedMetrics
      : {};

  const populatedFields = VISIBLE_SELF_REPORTED_FIELDS.filter(
    (field) => typeof currentMap[field.key] === 'number' && Number.isFinite(currentMap[field.key])
  );

  // When populated, show all non-skill populated fields; when empty (owner view), show core speed preview slots
  const displayFields =
    populatedFields.length > 0
      ? populatedFields
      : VISIBLE_SELF_REPORTED_FIELDS.slice(0, 6);

  const savedPositiveTier = savedScoreResult.isUnverifiedPreview
    ? getPositiveTierLabel(savedScoreResult.score) || 'Developing'
    : null;

  const liveModalPositiveTier = liveModalScoreResult?.isUnverifiedPreview
    ? getPositiveTierLabel(liveModalScoreResult.score) || 'Developing'
    : null;

  return (
    <section
      data-testid="athlete-submitted-metrics-section"
      className="w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5"
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 mb-4 border-b border-slate-100">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm sm:text-base font-extrabold uppercase tracking-tight text-[#0A192F] font-display">
              Athlete-Submitted Metrics
            </h3>
            <span
              data-testid="self-reported-unverified-badge"
              className="inline-flex items-center text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-[#B8C4D0]"
            >
              Unverified / Athlete Submitted
            </span>
            <InfoTooltip
              text={UNVERIFIED_METRIC_TOOLTIP}
              label="What does Unverified mean?"
              testId="tooltip-self-reported-unverified"
            />
          </div>
          <p className="text-xs font-medium text-[#475569] leading-relaxed">
            {isVerifiedProfile
              ? 'Self-reported baseline numbers entered by the athlete or parent. Your official RushLine Verified score and staff-locked laser combine results remain unchanged.'
              : `Self-reported baseline numbers entered by the athlete or parent. Unverified RushLine Scores apply hand-timed adjustments (+${HAND_TIME_PENALTY.forty.toFixed(2)}s 40-yd, +${HAND_TIME_PENALTY.shuttle.toFixed(2)}s 5-10-5, +${HAND_TIME_PENALTY.threeCone.toFixed(2)}s L-drill) and keep Max Speed display-only.`}
          </p>
        </div>

        {canEdit && (
          <button
            type="button"
            data-testid="edit-self-reported-metrics-btn"
            onClick={openModal}
            className="min-h-[42px] w-full sm:w-auto justify-center shrink-0 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#00E5FF] hover:bg-[#00CCE5] text-[#0A192F] font-extrabold text-xs uppercase tracking-wider shadow-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A192F]"
          >
            <Edit3 size={14} aria-hidden="true" />
            <span>Edit Athlete-Submitted Metrics</span>
          </button>
        )}
      </div>

      {savedNotice && (
        <div
          data-testid="self-reported-save-success"
          role="status"
          className="mb-4 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2"
        >
          <CheckCircle2 size={15} className="shrink-0" aria-hidden="true" />
          <span>Athlete-submitted metrics saved. Values display as Unverified / Athlete Submitted.</span>
        </div>
      )}

      {/* Unverified Hand-Timed RushLine Score Preview (unverified athletes only) */}
      {!isVerifiedProfile && savedScoreResult.isUnverifiedPreview && (
        <div
          data-testid="self-reported-score-card"
          className="mb-4 rounded-xl border border-slate-200 bg-[#F8FAFC] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-[#0A192F] font-display">
                {savedScoreResult.isMS
                  ? `Estimated MS Grade ${savedScoreResult.grade} RushLine Score`
                  : 'Estimated RushLine Score'}
                <InfoTooltip
                  text={RUSHLINE_SCORE_TOOLTIP}
                  label="What is RushLine Score?"
                  testId="tooltip-self-reported-score"
                />
              </span>
              <span className="inline-flex items-center text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white text-slate-700 border border-[#B8C4D0]">
                Unverified / Athlete Submitted
              </span>
              <span className="inline-flex items-center text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                Hand-Timed Adjusted
              </span>
            </div>
            <p
              data-testid="self-reported-hand-timed-note"
              className="text-xs text-[#475569] leading-relaxed"
            >
              Hand-timed penalties applied (+{HAND_TIME_PENALTY.forty.toFixed(2)}s 40-yd, +{HAND_TIME_PENALTY.shuttle.toFixed(2)}s 5-10-5, +{HAND_TIME_PENALTY.threeCone.toFixed(2)}s L-drill). Max Speed is display-only.{' '}
              <span className="font-semibold text-[#0A192F] font-metric tabular-nums">
                {Math.round(savedScoreResult.weightCoverage * 100)}% station weight coverage.
              </span>
            </p>
          </div>
          <div className="flex sm:flex-col items-baseline sm:items-end justify-between sm:justify-center gap-2 shrink-0 bg-white border border-slate-200 rounded-xl px-4 py-2.5">
            <div className="flex items-baseline gap-1">
              <span
                data-testid="self-reported-score-value"
                className="text-2xl sm:text-3xl font-extrabold text-[#0A192F] font-metric tabular-nums leading-none"
              >
                {savedScoreResult.score.toFixed(1)}
              </span>
              <span className="text-xs font-bold text-slate-400 font-metric tabular-nums">/ 10.0</span>
            </div>
            <span
              data-testid="self-reported-score-tier"
              className="text-[11px] font-bold text-[#007A99] text-right truncate max-w-[200px]"
              title={savedPositiveTier || undefined}
            >
              {savedPositiveTier}
            </span>
          </div>
        </div>
      )}

      {!hasMetrics ? (
        <div
          data-testid="self-reported-empty-prompt"
          className="rounded-xl bg-[#00E5FF]/10 border border-[#00E5FF] px-4 py-5 text-center space-y-2"
        >
          <p className="text-sm font-bold text-[#0A192F]">
            {UNTESTED_METRICS_PROMPT}
          </p>
          <p className="text-xs text-[#475569] max-w-lg mx-auto">
            Add your training or camp baseline splits (40-yd dash, 5-10-5 shuttle, L-drill, or jumps) so coaches can see your current numbers while you schedule an official RushLine Verified combine.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {displayFields.map((field) => {
            const rawVal = currentMap[field.key];
            const formatted = formatSelfReportedMetricValue(field.key, rawVal);
            const isMaxSpeed = field.key === 'mph';
            return (
              <div
                key={field.key}
                data-testid={`self-reported-tile-${field.key}`}
                className="rounded-xl p-3.5 border border-slate-200/90 bg-[#F8FAFC] text-center min-w-0"
              >
                <span className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  <span className="truncate">{isMaxSpeed ? 'Max Speed (10m fly)' : field.label}</span>
                  {isMaxSpeed && (
                    <InfoTooltip
                      text={MAX_SPEED_TOOLTIP}
                      label="About Max Speed (10m fly)"
                      align="right"
                      testId="tooltip-self-reported-max-speed"
                    />
                  )}
                </span>
                <span
                  data-testid={`self-reported-value-${field.key}`}
                  className="block mt-1 text-lg sm:text-xl font-extrabold text-[#0A192F] font-metric tabular-nums truncate"
                >
                  {formatted}
                </span>
                <span className="mt-1 inline-block text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white text-slate-600 border border-slate-200">
                  Unverified
                </span>
              </div>
            );
          })}
        </div>
      )}

      {showVerifiedCtaFooter && hasMetrics && (
        <div
          data-testid="self-reported-verified-cta-footer"
          className="mt-4 pt-3.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]"
        >
          <span className="inline-flex items-center gap-1.5 font-medium leading-relaxed">
            <ShieldCheck size={14} className="text-[#007A99] shrink-0" aria-hidden="true" />
            <span>
              Want official RushLine Verified times and skill metrics?{' '}
              <Link
                to="/events"
                className="font-bold text-[#007A99] hover:text-[#0A192F] underline underline-offset-2"
              >
                Attend a RushLine Clinic
              </Link>{' '}
              or enter your Clinic Access Code.
            </span>
          </span>
        </div>
      )}

      {/* EDIT ATHLETE-SUBMITTED METRICS MODAL */}
      {isModalOpen && canEdit && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-self-metrics-title"
          data-testid="self-reported-metrics-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A192F]/70 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto animate-in fade-in"
        >
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden my-6">
            {/* Modal Header */}
            <div className="bg-[#0A192F] text-white px-5 py-4 sm:px-6 sm:py-5 flex items-start justify-between gap-3 border-b-2 border-[#00E5FF]">
              <div className="min-w-0">
                <span className="inline-block text-[10px] font-extrabold uppercase tracking-widest text-[#00E5FF]">
                  Unverified / Athlete Submitted
                </span>
                <h3
                  id="edit-self-metrics-title"
                  className="text-lg sm:text-xl font-extrabold tracking-tight text-white mt-0.5 font-display"
                >
                  Edit Athlete-Submitted Metrics
                </h3>
                <p className="text-xs text-[#B8C4D0] mt-1 leading-relaxed">
                  Leave any field blank to clear it. Official staff-verified combine times and your RushLine Score remain protected.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close Edit Athlete-Submitted Metrics modal"
                onClick={() => !saving && setIsModalOpen(false)}
                className="text-[#B8C4D0] hover:text-white bg-white/10 hover:bg-white/20 p-2 rounded-lg transition-colors shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSubmit} noValidate className="p-5 sm:p-6 max-h-[75vh] overflow-y-auto space-y-6">
              {!isVerifiedProfile && liveModalScoreResult && (
                <div
                  data-testid="self-reported-modal-score-preview"
                  className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="block text-[10px] font-extrabold uppercase tracking-wider text-[#0A192F]">
                      Live Preview &bull; Unverified / Athlete Submitted (Hand-Timed Adj.)
                    </span>
                    <span className="block text-[11px] text-[#475569] mt-0.5">
                      Hand-timed penalties (+{HAND_TIME_PENALTY.forty.toFixed(2)}s / +{HAND_TIME_PENALTY.shuttle.toFixed(2)}s / +{HAND_TIME_PENALTY.threeCone.toFixed(2)}s) apply automatically. Max Speed is display-only.
                    </span>
                  </div>
                  <div className="shrink-0 text-left sm:text-right">
                    <span className="text-xl font-extrabold text-[#0A192F] font-metric tabular-nums">
                      {liveModalScoreResult.isUnverifiedPreview
                        ? liveModalScoreResult.score.toFixed(1)
                        : '—'}
                    </span>
                    <span className="block text-[10px] font-bold text-[#007A99]">
                      {liveModalPositiveTier || 'Enter timed sprint or agility marks'}
                    </span>
                  </div>
                </div>
              )}

              {submitError && (
                <div
                  role="alert"
                  data-testid="self-reported-form-error"
                  className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-start gap-2"
                >
                  <AlertCircle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{submitError}</span>
                </div>
              )}

              {CATEGORY_GROUPS.map((group) => {
                const fields = VISIBLE_SELF_REPORTED_FIELDS.filter((f) => f.category === group.id);
                return (
                  <div key={group.id} className="space-y-3">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#0A192F] border-b border-slate-200 pb-2 font-display">
                      {group.title}
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {fields.map((field) => {
                        const inputId = `self-metric-${field.key}`;
                        const err = fieldErrors[field.key];
                        return (
                          <div key={field.key} className="min-w-0">
                            <div className="flex items-baseline justify-between gap-2 mb-1">
                              <label
                                htmlFor={inputId}
                                className="text-[11px] font-bold uppercase tracking-wider text-[#0A192F]"
                              >
                                {field.label}
                              </label>
                              <span className="text-[10px] font-semibold text-slate-500 font-metric tabular-nums">
                                {field.helper}
                              </span>
                            </div>
                            <div className="relative">
                              <input
                                id={inputId}
                                name={field.key}
                                data-testid={`self-metric-input-${field.key}`}
                                type="text"
                                inputMode="decimal"
                                autoComplete="off"
                                placeholder={field.placeholder}
                                value={formState[field.key] ?? ''}
                                onChange={(e) => handleInputChange(field.key, e.target.value)}
                                aria-invalid={Boolean(err)}
                                className={`w-full min-h-[42px] bg-[#F8FAFC] border rounded-lg pl-3.5 pr-12 py-2.5 text-sm font-semibold text-[#0A192F] font-metric tabular-nums focus:outline-none focus:bg-white transition-colors ${
                                  err
                                    ? 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-200'
                                    : 'border-slate-200 focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/25'
                                }`}
                              />
                              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-slate-400 font-metric tabular-nums">
                                {field.unitLabel}
                              </span>
                            </div>
                            {err && (
                              <p
                                data-testid={`self-metric-error-${field.key}`}
                                className="mt-1 text-[11px] font-semibold text-rose-600"
                              >
                                {err}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              <div
                data-testid="verified-only-skills-note"
                className="rounded-xl bg-[#F8FAFC] border border-slate-200 px-4 py-3 flex items-start gap-2.5 text-xs text-[#475569]"
              >
                <ShieldCheck size={15} className="text-[#007A99] shrink-0 mt-0.5" aria-hidden="true" />
                <p className="font-medium leading-relaxed">
                  Catching %, Throwing Accuracy %, and Flag Pull % are tracked exclusively at RushLine Verified clinics.
                </p>
              </div>

              {/* Footer Actions */}
              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setIsModalOpen(false)}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="self-reported-metrics-save-btn"
                  disabled={saving}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl font-extrabold uppercase tracking-wider text-xs bg-[#00E5FF] hover:bg-[#00CCE5] disabled:opacity-60 text-[#0A192F] shadow-sm transition-colors inline-flex items-center justify-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A192F]"
                >
                  {saving ? (
                    <Loader2 size={15} className="animate-spin" />
                  ) : (
                    <>
                      <Save size={15} aria-hidden="true" />
                      <span>Save Metrics</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
