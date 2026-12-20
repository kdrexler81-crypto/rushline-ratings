// src/components/PercentileRankCard.jsx
// Interactive light-mode MileSplit-style Percentile Comparison Card.
// Renders strictly aggregate percentile stops and numeric values — zero peer names or PII.

import React, { useEffect, useMemo, useState } from 'react';
import {
  BENCHMARK_METRICS,
  POSITION_FILTER_OPTIONS,
  GRADE_FILTER_OPTIONS,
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

export const PercentileRankCard = ({
  player,
  roster = [],
  isOwnProfile = false,
  isLocked = false,
  className = '',
}) => {
  // Available metrics where the athlete has recorded data (strictly honor public-profile gating)
  const availableMetrics = useMemo(() => {
    if (!player) return [];
    const allowedPool = isLocked
      ? BENCHMARK_METRICS.filter((m) => m.key === 'dnaScore')
      : BENCHMARK_METRICS;

    return allowedPool
      .map((metric) => ({
        ...metric,
        athleteValue: extractPlayerMetricValue(player, metric.key),
      }))
      .filter((m) => m.athleteValue !== null);
  }, [player, isLocked]);

  // Verify at least one available metric can be ranked against the roster (>= 5 peers overall)
  const hasAnyRankableMetric = useMemo(() => {
    if (!Array.isArray(roster) || roster.length < 5 || availableMetrics.length === 0) {
      return false;
    }
    return availableMetrics.some((metric) => {
      const allCohort = getFilteredMetricCohort(roster, {
        metricKey: metric.key,
        positionFilter: 'all',
        gradeFilter: 'all',
      });
      return (
        calculatePercentileRank(metric.athleteValue, allCohort, {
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
    const gradeCohort = getFilteredMetricCohort(roster, {
      metricKey: firstMetric.key,
      positionFilter: 'all',
      gradeFilter: ownGrade,
    });
    const ownGradeRank = calculatePercentileRank(firstMetric.athleteValue, gradeCohort, {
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

  // Reset defaults cleanly when viewing a different player or metric list changes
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

  // Sync pre-filled input whenever the selected metric or athlete's recorded value changes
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
    return getFilteredMetricCohort(roster, {
      metricKey: activeMetric.key,
      positionFilter,
      gradeFilter,
    });
  }, [roster, activeMetric, positionFilter, gradeFilter]);

  const rankResult = useMemo(() => {
    if (!activeMetric || activeNumericValue === null) return null;
    return calculatePercentileRank(activeNumericValue, cohortValues, {
      higherIsBetter: activeMetric.higherIsBetter,
    });
  }, [activeMetric, activeNumericValue, cohortValues]);

  // Silently hide the widget when no metric can be ranked (no sample-size or cohort explainer text)
  if (!player || !activeMetric || !hasAnyRankableMetric) {
    return null;
  }

  const firstName = getFirstName(player.name);
  const isWhatIfMode = comparedValue !== null;
  const formattedActiveValue = formatBenchmarkMetricValue(activeMetric.key, activeNumericValue);
  const selectedGroupLabel = buildSelectedGroupLabel(gradeFilter, positionFilter);

  const handleCompareSubmit = (e) => {
    e.preventDefault();
    const parsed = parseMetricInputValue(activeMetric.key, inputDraft);
    if (parsed === null) {
      setInputError('Enter a valid positive value to compare.');
      return;
    }
    setInputError('');
    setComparedValue(parsed);
  };

  const handleResetCompare = () => {
    setComparedValue(null);
    setInputDraft(formatInputDefault(activeMetric.key, activeMetric.athleteValue));
    setInputError('');
  };

  const headlineText = rankResult
    ? isOwnProfile || isWhatIfMode
      ? `You're in the top ${rankResult.topPercent}%`
      : `${firstName} is in the top ${rankResult.topPercent}%`
    : 'Compare Your Rank';

  return (
    <section
      data-testid="percentile-rank-card"
      className={`w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-6 ${className}`}
    >
      {/* Headline & One-Line Summary */}
      <div className="space-y-1.5 pb-4 border-b border-slate-100">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3
            data-testid="percentile-rank-headline"
            className="text-lg sm:text-xl font-extrabold tracking-tight text-[#0A192F]"
          >
            {headlineText}
          </h3>
          {rankResult && (
            <span className="text-xs font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full bg-slate-100 text-[#007A99] border border-slate-200 font-metric">
              Top {rankResult.topPercent}%
            </span>
          )}
        </div>

        {rankResult ? (
          <p
            data-testid="percentile-rank-summary"
            className="text-xs sm:text-sm font-medium text-slate-600 leading-relaxed"
          >
            This {activeMetric.shortLabel} of{' '}
            <strong className="font-metric text-[#0A192F]">{formattedActiveValue}</strong> is better
            than <strong className="font-metric text-[#0A192F]">{rankResult.percentileBetterThan}%</strong>{' '}
            of {selectedGroupLabel}.
          </p>
        ) : (
          <p className="text-xs sm:text-sm font-medium text-slate-500">
            Select a broader position or grade filter to compare this mark.
          </p>
        )}
      </div>

      {/* Neighboring Position Ladder Table (aggregate percentile stops only — zero PII) */}
      {rankResult && rankResult.ladder.length > 0 && (
        <div className="py-4 border-b border-slate-100">
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-left border-collapse" data-testid="percentile-ladder-table">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  <th className="px-3.5 py-2">Standing</th>
                  <th className="px-3.5 py-2 text-right">{activeMetric.shortLabel}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                {rankResult.ladder.map((row, idx) => (
                  <tr
                    key={`${row.label}-${row.percentile}-${idx}`}
                    data-testid={row.isCurrent ? 'ladder-row-current' : 'ladder-row-peer'}
                    className={
                      row.isCurrent
                        ? 'bg-sky-50/80 text-[#0A192F] font-extrabold'
                        : 'bg-white text-slate-600 font-semibold'
                    }
                  >
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      {row.isCurrent ? (
                        <span className="inline-flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-[#007A99] shrink-0" aria-hidden="true" />
                          <span>{isWhatIfMode ? 'Target Mark' : 'Your Position'}</span>
                          <span className="text-[11px] font-metric text-[#007A99]">
                            ({row.percentile}%)
                          </span>
                        </span>
                      ) : (
                        <span className="font-metric">{row.label}</span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-metric whitespace-nowrap">
                      {formatBenchmarkMetricValue(activeMetric.key, row.value)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Interactive Filter Dropdowns + What-If Target Compare */}
      <div className="pt-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="block min-w-0">
            <span className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
              Metric
            </span>
            <select
              aria-label="Select metric"
              value={activeMetric.key}
              onChange={(e) => setSelectedMetricKey(e.target.value)}
              className="w-full min-h-[40px] bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-[#0A192F] focus:outline-none focus:border-[#007A99]"
            >
              {availableMetrics.map((metric) => (
                <option key={metric.key} value={metric.key}>
                  {metric.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block min-w-0">
            <span className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
              Position / Pool
            </span>
            <select
              aria-label="Select position pool"
              value={positionFilter}
              onChange={(e) => setPositionFilter(e.target.value)}
              className="w-full min-h-[40px] bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-[#0A192F] focus:outline-none focus:border-[#007A99]"
            >
              {POSITION_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block min-w-0">
            <span className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
              Grade / Age Group
            </span>
            <select
              aria-label="Select grade or age group"
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              className="w-full min-h-[40px] bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-[#0A192F] focus:outline-none focus:border-[#007A99]"
            >
              {GRADE_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Optional What-If Compare Form */}
        <form onSubmit={handleCompareSubmit} className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2">
          <label className="flex-1 min-w-0">
            <span className="block text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
              Test Target {activeMetric.shortLabel}
            </span>
            <input
              type="text"
              inputMode="decimal"
              aria-label="Compare target value"
              value={inputDraft}
              onChange={(e) => {
                setInputDraft(e.target.value);
                if (inputError) setInputError('');
              }}
              placeholder={activeMetric.placeholder}
              className="w-full min-h-[40px] bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold font-metric text-[#0A192F] focus:bg-white focus:outline-none focus:border-[#007A99]"
            />
          </label>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              data-testid="percentile-compare-btn"
              className="flex-1 sm:flex-none min-h-[40px] px-4 py-2 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-white text-xs font-extrabold uppercase tracking-wider transition-colors"
            >
              Compare
            </button>
            {isWhatIfMode && (
              <button
                type="button"
                onClick={handleResetCompare}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold uppercase tracking-wider transition-colors"
              >
                Reset
              </button>
            )}
          </div>
        </form>

        {inputError && (
          <p className="text-xs font-semibold text-rose-600">{inputError}</p>
        )}
      </div>
    </section>
  );
};
