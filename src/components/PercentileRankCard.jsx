// src/components/PercentileRankCard.jsx
// Interactive light-mode MileSplit-style Percentile Comparison widget & shared hook.
// Enforces 0–100 scale parity for dnaScore with Tier Progress, and never exposes peer PII.

import React, { useEffect, useMemo, useState } from 'react';
import {
  BENCHMARK_METRICS,
  POSITION_FILTER_OPTIONS,
  GRADE_FILTER_OPTIONS,
  toBenchmarkScore,
  calculatePercentileRank,
  extractPlayerMetricValue,
  parseMetricInputValue,
  formatBenchmarkMetricValue,
  getDefaultGradeFilterForPlayer,
  getFilteredMetricCohort,
  buildSelectedGroupLabel,
  resolveAthleteRatingForDisplay,
  computeNextMilestoneHint,
} from '../utils/ratingBenchmarks';

function getFirstName(name) {
  const clean = typeof name === 'string' ? name.trim() : '';
  if (!clean) return 'This athlete';
  return clean.split(/\s+/)[0];
}

function normalizeValueForScale(metricKey, numericValue) {
  if (numericValue === null || numericValue === undefined || !Number.isFinite(numericValue)) {
    return null;
  }
  if (metricKey === 'dnaScore') {
    return toBenchmarkScore(numericValue);
  }
  return numericValue;
}

function formatInputDefault(metricKey, numericValue) {
  if (numericValue === null || numericValue === undefined || !Number.isFinite(numericValue)) {
    return '';
  }
  if (metricKey === 'dnaScore' || metricKey === 'mph') {
    return numericValue.toFixed(1);
  }
  if (metricKey === 'sprint' || metricKey === 'shuttle' || metricKey === 'lDrill') {
    return numericValue.toFixed(2);
  }
  if (metricKey === 'broad') {
    return String(Number(numericValue.toFixed(1)));
  }
  return String(numericValue);
}

/**
 * Shared stateful hook for interactive percentile filtering, scale parity, and what-if comparisons.
 */
export function usePercentileRankState({ player, roster = [], isLocked = false }) {
  const availableMetrics = useMemo(() => {
    if (!player) return [];
    const allowedPool = isLocked
      ? BENCHMARK_METRICS.filter((m) => m.key === 'dnaScore')
      : BENCHMARK_METRICS;

    return allowedPool
      .map((metric) => {
        const rawVal = extractPlayerMetricValue(player, metric.key);
        const scaledVal = normalizeValueForScale(metric.key, rawVal);
        return {
          ...metric,
          placeholder: metric.key === 'dnaScore' ? 'e.g. 82.0' : metric.placeholder,
          athleteValue: scaledVal,
        };
      })
      .filter((m) => m.athleteValue !== null);
  }, [player, isLocked]);

  const hasAnyRankableMetric = useMemo(() => {
    if (!Array.isArray(roster) || roster.length < 5 || availableMetrics.length === 0) {
      return false;
    }
    return availableMetrics.some((metric) => {
      const rawCohort = getFilteredMetricCohort(roster, {
        metricKey: metric.key,
        positionFilter: 'all',
        gradeFilter: 'all',
      });
      const scaledCohort =
        metric.key === 'dnaScore'
          ? rawCohort.map((v) => toBenchmarkScore(v)).filter((v) => v !== null)
          : rawCohort;
      return (
        calculatePercentileRank(metric.athleteValue, scaledCohort, {
          higherIsBetter: metric.higherIsBetter,
        }) !== null
      );
    });
  }, [roster, availableMetrics]);

  const defaultMetricKey = availableMetrics[0]?.key || 'dnaScore';

  const resolvedDefaultGrade = useMemo(() => {
    if (!player || availableMetrics.length === 0) return 'all';
    const ownGrade = getDefaultGradeFilterForPlayer(player);
    const firstMetric = availableMetrics[0];
    const rawGradeCohort = getFilteredMetricCohort(roster, {
      metricKey: firstMetric.key,
      positionFilter: 'all',
      gradeFilter: ownGrade,
    });
    const scaledGradeCohort =
      firstMetric.key === 'dnaScore'
        ? rawGradeCohort.map((v) => toBenchmarkScore(v)).filter((v) => v !== null)
        : rawGradeCohort;
    const ownGradeRank = calculatePercentileRank(firstMetric.athleteValue, scaledGradeCohort, {
      higherIsBetter: firstMetric.higherIsBetter,
    });
    return ownGradeRank ? ownGrade : 'all';
  }, [player, roster, availableMetrics]);

  const [selectedMetricKey, setSelectedMetricKey] = useState(defaultMetricKey);
  const [positionFilter, setPositionFilter] = useState('all');
  const [gradeFilter, setGradeFilter] = useState(resolvedDefaultGrade);
  const [inputDraft, setInputDraft] = useState('');
  const [comparedValue, setComparedValue] = useState(null);
  const [inputError, setInputError] = useState('');

  useEffect(() => {
    setSelectedMetricKey(defaultMetricKey);
    setPositionFilter('all');
    setGradeFilter(resolvedDefaultGrade);
    setComparedValue(null);
    setInputError('');
  }, [player?.id, defaultMetricKey, resolvedDefaultGrade]);

  const activeMetric = useMemo(
    () =>
      availableMetrics.find((m) => m.key === selectedMetricKey) || availableMetrics[0] || null,
    [availableMetrics, selectedMetricKey]
  );

  useEffect(() => {
    if (!activeMetric) {
      setInputDraft('');
      setComparedValue(null);
      setInputError('');
      return;
    }
    setInputDraft(formatInputDefault(activeMetric.key, activeMetric.athleteValue));
    setComparedValue(null);
    setInputError('');
  }, [activeMetric?.key, activeMetric?.athleteValue]);

  const activeNumericValue =
    comparedValue !== null ? comparedValue : activeMetric?.athleteValue ?? null;

  const cohortValues = useMemo(() => {
    if (!activeMetric) return [];
    const rawCohort = getFilteredMetricCohort(roster, {
      metricKey: activeMetric.key,
      positionFilter,
      gradeFilter,
    });
    if (activeMetric.key === 'dnaScore') {
      return rawCohort.map((v) => toBenchmarkScore(v)).filter((v) => v !== null);
    }
    return rawCohort;
  }, [roster, activeMetric, positionFilter, gradeFilter]);

  const rankResult = useMemo(() => {
    if (!activeMetric || activeNumericValue === null) return null;
    return calculatePercentileRank(activeNumericValue, cohortValues, {
      higherIsBetter: activeMetric.higherIsBetter,
    });
  }, [activeMetric, activeNumericValue, cohortValues]);

  const handleCompareSubmit = (e) => {
    e.preventDefault();
    if (!activeMetric) return;
    const parsed = parseMetricInputValue(activeMetric.key, inputDraft);
    const normalized = normalizeValueForScale(activeMetric.key, parsed);
    if (normalized === null) {
      setInputError('Enter a valid value.');
      return;
    }
    setInputError('');
    setComparedValue(normalized);
    setInputDraft(formatInputDefault(activeMetric.key, normalized));
  };

  const handleResetCompare = () => {
    if (!activeMetric) return;
    setComparedValue(null);
    setInputDraft(formatInputDefault(activeMetric.key, activeMetric.athleteValue));
    setInputError('');
  };

  return {
    availableMetrics,
    hasAnyRankableMetric,
    activeMetric,
    activeNumericValue,
    positionFilter,
    setPositionFilter,
    gradeFilter,
    setGradeFilter,
    setSelectedMetricKey,
    inputDraft,
    setInputDraft,
    comparedValue,
    isWhatIfMode: comparedValue !== null,
    inputError,
    setInputError,
    rankResult,
    selectedGroupLabel: buildSelectedGroupLabel(gradeFilter, positionFilter),
    formattedActiveValue: activeMetric
      ? formatBenchmarkMetricValue(activeMetric.key, activeNumericValue)
      : '—',
    handleCompareSubmit,
    handleResetCompare,
  };
}

/**
 * Compact interior body for embedding seamlessly inside the unified Tier Progress & Standing card.
 */
export const PercentileRankBody = ({ player, state, isOwnProfile = false, isSelfReported = false }) => {
  const {
    availableMetrics,
    hasAnyRankableMetric,
    activeMetric,
    positionFilter,
    setPositionFilter,
    gradeFilter,
    setGradeFilter,
    setSelectedMetricKey,
    inputDraft,
    setInputDraft,
    isWhatIfMode,
    inputError,
    setInputError,
    rankResult,
    selectedGroupLabel,
    formattedActiveValue,
    handleCompareSubmit,
    handleResetCompare,
  } = state;

  if (!player || !activeMetric || !hasAnyRankableMetric) {
    return null;
  }

  const firstName = getFirstName(player.name);
  const resolvedRating = resolveAthleteRatingForDisplay(player);
  const isDevelopingBelowSix =
    resolvedRating.score !== null && resolvedRating.score > 0 && resolvedRating.score < 6.0;
  const softenDnaScoreDisplay = isDevelopingBelowSix && activeMetric.key === 'dnaScore';
  const formatDisplayMetric = (val) => {
    if (softenDnaScoreDisplay) {
      const n = Number(val);
      if (Number.isFinite(n) && n > 10) return (n / 10).toFixed(1);
    }
    return formatBenchmarkMetricValue(activeMetric.key, val);
  };
  const headlineText = softenDnaScoreDisplay
    ? isWhatIfMode
      ? `Target RushLine Score: ${formatDisplayMetric(state.activeNumericValue)}`
      : `${resolvedRating.tier || 'Developing'} — Building Toward Good (6.0+)`
    : rankResult
    ? isWhatIfMode
      ? `Target puts you in the top ${rankResult.topPercent}%`
      : isOwnProfile
      ? `${firstName} is in the top ${rankResult.topPercent}%`
      : `${firstName} is in the top ${rankResult.topPercent}%`
    : 'Compare Standing';

  return (
    <div data-testid="percentile-rank-card" className="pt-4 border-t border-slate-200/80 space-y-3.5">
      {/* Compact Headline + One-Line Summary */}
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h4
            data-testid="percentile-rank-headline"
            className="text-base font-bold tracking-tight text-[#0A192F] font-display uppercase"
          >
            {headlineText}
          </h4>
          {isSelfReported && (
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-[#B8C4D0]">
              Athlete Submitted
            </span>
          )}
        </div>
        {softenDnaScoreDisplay ? (
          <p
            data-testid="percentile-rank-summary"
            className="text-sm font-medium text-[#475569] leading-relaxed"
          >
            Current RushLine Score:{' '}
            <strong className="font-metric tabular-nums text-[#0A192F]">
              {resolvedRating.score.toFixed(1)}
            </strong>{' '}
            &mdash; {computeNextMilestoneHint(player, resolvedRating.score)}
          </p>
        ) : rankResult ? (
          <p
            data-testid="percentile-rank-summary"
            className="text-sm font-medium text-[#475569] leading-relaxed"
          >
            {activeMetric.shortLabel} of{' '}
            <strong className="font-metric tabular-nums text-[#0A192F]">{formattedActiveValue}</strong> — better
            than <strong className="font-metric tabular-nums text-[#0A192F]">{rankResult.percentileBetterThan}%</strong>{' '}
            of {selectedGroupLabel}.
          </p>
        ) : (
          <p className="text-sm font-medium text-[#475569]">
            Select a broader position or grade filter to compare this mark.
          </p>
        )}
      </div>

      {/* Compact Neighboring Position Ladder Table (zero PII) */}
      {rankResult && rankResult.ladder.length > 0 && (
        <div className="rounded-xl border border-slate-200/80 overflow-hidden">
          <table className="w-full text-left border-collapse" data-testid="percentile-ladder-table">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-slate-200/80 text-xs font-bold uppercase tracking-wider text-[#475569]">
                <th className="px-4 py-2">Standing</th>
                <th className="px-4 py-2 text-right">{activeMetric.shortLabel}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60 text-sm">
              {rankResult.ladder.map((row, idx) => (
                <tr
                  key={`${row.label}-${row.percentile}-${idx}`}
                  data-testid={row.isCurrent ? 'ladder-row-current' : 'ladder-row-peer'}
                  className={
                    row.isCurrent
                      ? 'bg-sky-50/90 text-[#0A192F] font-bold'
                      : 'bg-white text-[#475569] font-medium'
                  }
                >
                  <td className="px-4 py-2 whitespace-nowrap">
                    {row.isCurrent ? (
                      <span className="inline-flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-[#007A99] shrink-0" aria-hidden="true" />
                        <span>{isWhatIfMode ? 'Target Mark' : 'Your Position'}</span>
                        <span className="text-xs font-metric tabular-nums text-[#007A99]">
                          ({row.percentile}%)
                        </span>
                      </span>
                    ) : (
                      <span className="font-metric tabular-nums">{row.label}</span>
                    )}
                  </td>
                  <td className="px-4 py-2 text-right font-metric tabular-nums whitespace-nowrap">
                    {formatDisplayMetric(row.value)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Compact 3-Column Filter Dropdowns */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="block min-w-0">
          <span className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1">
            Metric
          </span>
          <select
            aria-label="Select metric"
            value={activeMetric.key}
            onChange={(e) => setSelectedMetricKey(e.target.value)}
            className="w-full bg-white border border-slate-200/80 rounded-xl px-3 py-2 text-sm font-semibold text-[#0A192F] focus:outline-none focus:border-[#007A99]"
          >
            {availableMetrics.map((metric) => (
              <option key={metric.key} value={metric.key}>
                {metric.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block min-w-0">
          <span className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1">
            Position / Pool
          </span>
          <select
            aria-label="Select position pool"
            value={positionFilter}
            onChange={(e) => setPositionFilter(e.target.value)}
            className="w-full bg-white border border-slate-200/80 rounded-xl px-3 py-2 text-sm font-semibold text-[#0A192F] focus:outline-none focus:border-[#007A99]"
          >
            {POSITION_FILTER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block min-w-0">
          <span className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1">
            Grade / Age Group
          </span>
          <select
            aria-label="Select grade or age group"
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
            className="w-full bg-white border border-slate-200/80 rounded-xl px-3 py-2 text-sm font-semibold text-[#0A192F] focus:outline-none focus:border-[#007A99]"
          >
            {GRADE_FILTER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Slim Inline Compare Row */}
      <form onSubmit={handleCompareSubmit} className="flex items-center gap-2.5">
        <input
          type="text"
          inputMode="decimal"
          aria-label="Compare target value"
          value={inputDraft}
          onChange={(e) => {
            setInputDraft(e.target.value);
            if (inputError) setInputError('');
          }}
          placeholder={`Test ${activeMetric.shortLabel} (${activeMetric.placeholder})`}
          className="flex-1 min-w-0 bg-[#F8FAFC] border border-slate-200/80 rounded-xl px-3.5 py-2 text-sm font-bold font-metric tabular-nums text-[#0A192F] focus:bg-white focus:outline-none focus:border-[#007A99]"
        />
        <button
          type="submit"
          data-testid="percentile-compare-btn"
          className="px-4 py-2 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-white text-sm font-bold uppercase tracking-wider transition-colors shrink-0"
        >
          Compare
        </button>
        {isWhatIfMode && (
          <button
            type="button"
            onClick={handleResetCompare}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#F8FAFC] border border-slate-200/80 text-[#0A192F] text-sm font-bold uppercase tracking-wider transition-colors shrink-0"
          >
            Reset
          </button>
        )}
      </form>

      {inputError && <p className="text-xs font-semibold text-rose-600">{inputError}</p>}
    </div>
  );
};

/**
 * Standalone wrapper retained for direct usage when rendered outside TierProgressSection.
 */
export const PercentileRankCard = ({
  player,
  roster = [],
  isOwnProfile = false,
  isLocked = false,
  className = '',
}) => {
  const state = usePercentileRankState({ player, roster, isLocked });
  if (!player || !state.activeMetric || !state.hasAnyRankableMetric) {
    return null;
  }

  return (
    <section
      className={`w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200 shadow-xs p-4 ${className}`}
    >
      <PercentileRankBody player={player} state={state} isOwnProfile={isOwnProfile} />
    </section>
  );
};
