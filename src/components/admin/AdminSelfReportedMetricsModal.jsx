// src/components/admin/AdminSelfReportedMetricsModal.jsx
// Admin-only modal for inspecting, correcting, or clearing an athlete's
// selfReportedMetrics without modifying verified clinic records, dnaScore, or playerPii.

import React, { useState, useEffect, useMemo } from 'react';
import { doc, updateDoc, deleteField } from 'firebase/firestore';
import { X, Save, RotateCcw, Loader2, AlertCircle, ShieldCheck } from 'lucide-react';
import {
  SELF_REPORTED_METRIC_KEYS,
  HAND_TIME_PENALTY,
  validateSelfReportedMetricsForm,
  calculateSelfReportedDNAScore,
  hasOfficialVerifiedRating,
} from '../../utils/selfReportedMetrics';
import { getPositiveTierLabel } from '../../utils/ratingBenchmarks';
import { isAthleteVerified } from '../../config/verification';
import {
  VERIFIED_ONLY_SKILL_KEYS,
  VISIBLE_SELF_REPORTED_FIELDS,
} from '../AthleteSubmittedMetricsSection';

export const ADMIN_EDITABLE_SELF_REPORTED_FIELDS = VISIBLE_SELF_REPORTED_FIELDS;

const LEGACY_PUBLIC_PII_KEYS = [
  'accessCode',
  'athleteEmail',
  'guardianEmail',
  'parentEmail',
  'email',
  'athletePhone',
  'guardianPhone',
  'parentPhone',
  'guardianName',
  'familyAddress',
];

/**
 * Builds the exact Firestore updateDoc payload for Admin selfReportedMetrics saves:
 * writes strictly `selfReportedMetrics`, `updatedAt`, and `deleteField()` for any
 * legacy forbidden PII keys present on the raw public player document so
 * `hasNoPublicPlayerPii(request.resource.data)` always passes.
 * Never touches `dnaScore`, `isVerified`, `metrics`, `combineHistory`, or `playerPii`.
 */
export function buildAdminSelfReportedUpdatePayload(player, payload, legacyPiiCleanupPatch = null) {
  const cleanup = {};
  if (legacyPiiCleanupPatch && typeof legacyPiiCleanupPatch === 'object') {
    Object.assign(cleanup, legacyPiiCleanupPatch);
  } else if (player && typeof player === 'object') {
    for (const key of LEGACY_PUBLIC_PII_KEYS) {
      if (Object.prototype.hasOwnProperty.call(player, key)) {
        cleanup[key] = deleteField();
      }
    }
  }
  return {
    ...cleanup,
    selfReportedMetrics: payload,
    updatedAt: Date.now(),
  };
}

const CATEGORY_GROUPS = [
  { id: 'speed', title: 'Speed & Agility' },
  { id: 'explosiveness', title: 'Explosiveness' },
];

/**
 * Builds controlled string state for the admin-editable self-reported fields
 * (excludes verified-only skill percentages: catching, throwing, flag).
 */
export function buildAdminSelfReportedFormState(player) {
  const source =
    player?.selfReportedMetrics && typeof player.selfReportedMetrics === 'object'
      ? player.selfReportedMetrics
      : {};
  const form = {};
  for (const field of ADMIN_EDITABLE_SELF_REPORTED_FIELDS) {
    const val = source[field.key];
    form[field.key] = typeof val === 'number' && Number.isFinite(val) ? String(val) : '';
  }
  return form;
}

/**
 * Returns a fully cleared controlled form object (all editable fields blank).
 */
export function createEmptyAdminSelfReportedForm() {
  const form = {};
  for (const field of ADMIN_EDITABLE_SELF_REPORTED_FIELDS) {
    form[field.key] = '';
  }
  return form;
}

/**
 * Validates and normalizes admin edits to selfReportedMetrics by reusing
 * validateSelfReportedMetricsForm from src/utils/selfReportedMetrics.js.
 * Verified-only skill keys (catching, throwing, flag) are normalized to null
 * so admins never need to enter them and stale athlete-submitted skill values are cleared.
 */
export function validateAdminSelfReportedForm(rawForm = {}) {
  const sanitizedInput = {};
  for (const key of SELF_REPORTED_METRIC_KEYS) {
    if (VERIFIED_ONLY_SKILL_KEYS.has(key)) {
      sanitizedInput[key] = '';
    } else {
      sanitizedInput[key] = rawForm[key] ?? '';
    }
  }

  const { valid, errors, payload } = validateSelfReportedMetricsForm(sanitizedInput);
  return { valid, errors, payload };
}

export const AdminSelfReportedMetricsModal = ({
  player,
  db,
  appId,
  isAdmin = false,
  legacyPiiCleanupPatch = null,
  onClose,
  onSaved,
}) => {
  const [formState, setFormState] = useState(() => buildAdminSelfReportedFormState(player));
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (player) {
      setFormState(buildAdminSelfReportedFormState(player));
      setFieldErrors({});
      setSubmitError('');
    }
  }, [player]);

  useEffect(() => {
    if (!player || !isAdmin) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !saving && onClose) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [player, isAdmin, saving, onClose]);

  const isVerifiedProfile = hasOfficialVerifiedRating(player);

  const liveScorePreview = useMemo(() => {
    if (!player || isVerifiedProfile) return null;
    const { payload } = validateAdminSelfReportedForm(formState);
    return calculateSelfReportedDNAScore({
      metrics: payload,
      position: player.primaryPos || player.pos || 'ATH',
      gradYear: player.gradYear,
      grade: player.grade,
    });
  }, [player, isVerifiedProfile, formState]);

  if (!player || !isAdmin) return null;

  const hasAnyPopulatedInput = ADMIN_EDITABLE_SELF_REPORTED_FIELDS.some(
    (field) => String(formState[field.key] ?? '').trim() !== ''
  );

  const livePositiveTier = liveScorePreview?.isUnverifiedPreview
    ? getPositiveTierLabel(liveScorePreview.score) || 'Developing'
    : null;

  const handleFieldChange = (key, value) => {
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

  const handleClearField = (key) => {
    handleFieldChange(key, '');
  };

  const handleClearAll = () => {
    setFormState(createEmptyAdminSelfReportedForm());
    setFieldErrors({});
    setSubmitError('');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!isAdmin || !db || !appId || !player?.id) return;

    const { valid, errors, payload } = validateAdminSelfReportedForm(formState);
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
      // Strictly update selfReportedMetrics + updatedAt + legacy public PII deleteField() cleanup only —
      // never alter dnaScore, isVerified, metrics, combineHistory, or playerPii.
      await updateDoc(
        playerRef,
        buildAdminSelfReportedUpdatePayload(player, payload, legacyPiiCleanupPatch)
      );
      if (onSaved) onSaved(player.id, payload);
      if (onClose) onClose();
    } catch (err) {
      setSubmitError(err?.message || 'Unable to save self-reported metrics. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-self-reported-modal-title"
      data-testid="admin-self-reported-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A192F]/70 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto animate-in fade-in"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden my-6">
        {/* Header */}
        <div className="bg-[#0A192F] text-white px-5 py-4 sm:px-6 sm:py-5 flex items-start justify-between gap-3 border-b-2 border-[#00E5FF]">
          <div className="min-w-0">
            <span className="inline-block text-[10px] font-extrabold uppercase tracking-widest text-[#00E5FF]">
              Admin Override &bull; Unverified Metrics
            </span>
            <h3
              id="admin-self-reported-modal-title"
              className="text-lg sm:text-xl font-extrabold tracking-tight text-white mt-0.5"
            >
              Edit Athlete-Submitted Metrics — {player.name || 'Athlete'}
            </h3>
            <p className="text-xs text-[#B8C4D0] mt-1 leading-relaxed">
              Correct or clear athlete-submitted numbers. Verified clinic metrics, RushLine Verified status, official dnaScore, and playerPii remain completely untouched.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close Edit Athlete-Submitted Metrics modal"
            onClick={() => !saving && onClose && onClose()}
            className="text-[#B8C4D0] hover:text-white bg-white/10 hover:bg-white/20 p-2 rounded-lg transition-colors shrink-0 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSave} noValidate className="p-5 sm:p-6 max-h-[75vh] overflow-y-auto space-y-5">
          {/* Status / Preview Banner */}
          <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              {isVerifiedProfile ? (
                <>
                  <span className="block text-[10px] font-extrabold uppercase tracking-wider text-[#0A192F]">
                    RushLine Verified Profile Protected
                  </span>
                  <span className="block text-[11px] text-[#475569] mt-0.5">
                    Editing self-reported fields will never overwrite this athlete&apos;s verified clinic metrics or official RushLine Score.
                  </span>
                </>
              ) : (
                <>
                  <span className="block text-[10px] font-extrabold uppercase tracking-wider text-[#0A192F]">
                    Live Unverified Preview (Hand-Timed Adj.)
                  </span>
                  <span className="block text-[11px] text-[#475569] mt-0.5">
                    Hand-timed penalties (+{HAND_TIME_PENALTY.forty.toFixed(2)}s each on 40-yd, 5-10-5, and L-drill) apply automatically. Max Speed is display-only.
                  </span>
                </>
              )}
            </div>

            {!isVerifiedProfile && liveScorePreview && (
              <div className="shrink-0 text-left sm:text-right">
                <span className="text-xl font-extrabold text-[#0A192F] font-metric tabular-nums">
                  {liveScorePreview.isUnverifiedPreview ? liveScorePreview.score.toFixed(1) : '—'}
                </span>
                <span className="block text-[10px] font-bold text-[#007A99]">
                  {livePositiveTier || 'No timed marks'}
                </span>
              </div>
            )}
          </div>

          {submitError && (
            <div
              role="alert"
              data-testid="admin-self-reported-error"
              className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-start gap-2"
            >
              <AlertCircle size={15} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>{submitError}</span>
            </div>
          )}

          {CATEGORY_GROUPS.map((group) => {
            const fields = ADMIN_EDITABLE_SELF_REPORTED_FIELDS.filter((f) => f.category === group.id);
            return (
              <div key={group.id} className="space-y-3">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#0A192F] border-b border-slate-200 pb-2">
                  {group.title}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {fields.map((field) => {
                    const inputId = `admin-self-metric-${field.key}`;
                    const valueStr = formState[field.key] ?? '';
                    const hasValue = valueStr.trim() !== '';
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
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-semibold text-slate-500 font-metric tabular-nums">
                              {field.helper}
                            </span>
                            {hasValue && (
                              <button
                                type="button"
                                data-testid={`admin-self-metric-clear-${field.key}`}
                                onClick={() => handleClearField(field.key)}
                                className="text-[10px] font-bold uppercase tracking-wider text-rose-600 hover:text-rose-800 cursor-pointer"
                                title={`Clear ${field.label}`}
                              >
                                Clear
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="relative">
                          <input
                            id={inputId}
                            name={field.key}
                            data-testid={`admin-self-metric-input-${field.key}`}
                            type="text"
                            inputMode="decimal"
                            autoComplete="off"
                            placeholder={field.placeholder}
                            value={valueStr}
                            onChange={(e) => handleFieldChange(field.key, e.target.value)}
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
                            data-testid={`admin-self-metric-error-${field.key}`}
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
            data-testid="admin-verified-only-skills-note"
            className="rounded-xl bg-[#F8FAFC] border border-slate-200 px-4 py-3 flex items-start gap-2.5 text-xs text-[#475569]"
          >
            <ShieldCheck size={15} className="text-[#007A99] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="font-medium leading-relaxed">
              Catching %, Throwing Accuracy %, and Flag Pull % are tracked exclusively at RushLine Verified clinics.
            </p>
          </div>

          {/* Footer Actions */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              data-testid="admin-self-reported-clear-all"
              disabled={saving || !hasAnyPopulatedInput}
              onClick={handleClearAll}
              className="min-h-[44px] px-4 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 disabled:opacity-50 disabled:cursor-not-allowed transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span>Clear All</span>
            </button>

            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => onClose && onClose()}
                className="min-h-[44px] px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                data-testid="admin-self-reported-save"
                disabled={saving}
                className="min-h-[44px] px-6 py-2.5 rounded-xl font-extrabold uppercase tracking-wider text-xs bg-[#00E5FF] hover:bg-[#33ECFF] disabled:opacity-60 text-[#0A192F] shadow-sm transition-colors inline-flex items-center justify-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A192F] cursor-pointer"
              >
                {saving ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <>
                    <Save size={15} aria-hidden="true" />
                    <span>Save Self-Reported</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
