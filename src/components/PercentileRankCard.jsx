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
export const PercentileRankBody = ({ player, state, isOwnProfile = false }) => {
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
  const headlineText = rankResult
    ? isWhatIfMode
      ? `Target puts you in the top ${rankResult.topPercent}%`
      : isOwnProfile
      ? `${firstName} is in the top ${rankResult.topPercent}%`
      : `${firstName} is in the top ${rankResult.topPercent}%`
    : 'Compare Standing';

  return (
    <div data-testid="percentile-rank-card" className="pt-3 border-t border-slate-100 space-y-2.5">
      {/* Compact Headline + One-Line Summary */}
      <div className="space-y-0.5">
        <h4
          data-testid="percentile-rank-headline"
          className="text-sm font-extrabold tracking-tight text-[#0A192F]"
        >
          {headlineText}
        </h4>
        {rankResult ? (
          <p
            data-testid="percentile-rank-summary"
            className="text-xs font-medium text-slate-600 leading-snug"
          >
            {activeMetric.shortLabel} of{' '}
            <strong className="font-metric text-[#0A192F]">{formattedActiveValue}</strong> — better
            than <strong className="font-metric text-[#0A192F]">{rankResult.percentileBetterThan}%</strong>{' '}
            of {selectedGroupLabel}.
          </p>
        ) : (
          <p className="text-xs font-medium text-slate-500">
            Select a broader position or grade filter to compare this mark.
          </p>
        )}
      </div>

      {/* Compact Neighboring Position Ladder Table (py-1.5 text-xs, zero PII) */}
      {rankResult && rankResult.ladder.length > 0 && (
        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-left border-collapse" data-testid="percentile-ladder-table">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                <th className="px-3 py-1.5">Standing</th>
                <th className="px-3 py-1.5 text-right">{activeMetric.shortLabel}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {rankResult.ladder.map((row, idx) => (
                <tr
                  key={`${row.label}-${row.percentile}-${idx}`}
                  data-testid={row.isCurrent ? 'ladder-row-current' : 'ladder-row-peer'}
                  className={
                    row.isCurrent
                      ? 'bg-sky-50/90 text-[#0A192F] font-extrabold'
                      : 'bg-white text-slate-600 font-semibold'
                  }
                >
                  <td className="px-3 py-1.5 whitespace-nowrap">
                    {row.isCurrent ? (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#007A99] shrink-0" aria-hidden="true" />
                        <span>{isWhatIfMode ? 'Target Mark' : 'Your Position'}</span>
                        <span className="text-[11px] font-metric text-[#007A99]">
                          ({row.percentile}%)
                        </span>
                      </span>
                    ) : (
                      <span className="font-metric">{row.label}</span>
                    )}
                  </td>
                  <td className="px-3 py-1.5 text-right font-metric whitespace-nowrap">
                    {formatBenchmarkMetricValue(activeMetric.key, row.value)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Compact 3-Column Filter Dropdowns */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <label className="block min-w-0">
          <span className="block text-[9px] font-extrabold uppercase tracking-wider text-slate-500 mb-0.5">
            Metric
          </span>
          <select
            aria-label="Select metric"
            value={activeMetric.key}
            onChange={(e) => setSelectedMetricKey(e.target.value)}
            className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#0A192F] focus:outline-none focus:border-[#007A99]"
          >
            {availableMetrics.map((metric) => (
              <option key={metric.key} value={metric.key}>
                {metric.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block min-w-0">
          <span className="block text-[9px] font-extrabold uppercase tracking-wider text-slate-500 mb-0.5">
            Position / Pool
          </span>
          <select
            aria-label="Select position pool"
            value={positionFilter}
            onChange={(e) => setPositionFilter(e.target.value)}
            className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#0A192F] focus:outline-none focus:border-[#007A99]"
          >
            {POSITION_FILTER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className="block min-w-0">
          <span className="block text-[9px] font-extrabold uppercase tracking-wider text-slate-500 mb-0.5">
            Grade / Age Group
          </span>
          <select
            aria-label="Select grade or age group"
            value={gradeFilter}
            onChange={(e) => setGradeFilter(e.target.value)}
            className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#0A192F] focus:outline-none focus:border-[#007A99]"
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
      <form onSubmit={handleCompareSubmit} className="flex items-center gap-2">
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
          className="flex-1 min-w-0 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold font-metric text-[#0A192F] focus:bg-white focus:outline-none focus:border-[#007A99]"
        />
        <button
          type="submit"
          data-testid="percentile-compare-btn"
          className="px-3.5 py-1.5 rounded-lg bg-[#0A192F] hover:bg-[#132F4C] text-white text-xs font-extrabold uppercase tracking-wider transition-colors shrink-0"
        >
          Compare
        </button>
        {isWhatIfMode && (
          <button
            type="button"
            onClick={handleResetCompare}
            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold uppercase tracking-wider transition-colors shrink-0"
          >
            Reset
          </button>
        )}
      </form>

      {inputError && <p className="text-[11px] font-semibold text-rose-600">{inputError}</p>}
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
