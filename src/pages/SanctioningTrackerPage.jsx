// src/pages/SanctioningTrackerPage.jsx
// /high-school-flag-football-sanctioning-tracker
// 50-state high school girls flag football sanctioning map, table, and New Jersey flagship showcase.

import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ExternalLink,
  Search,
  MapPin,
  CheckCircle2,
  Calendar,
  Building2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useStateSanctioning } from '../hooks/useStateSanctioning';
import { useCollegeCount } from '../hooks/useCollegeCount';
import { usePageMeta } from '../hooks/usePageMeta';
import {
  NJ_FLAGSHIP_HIGHLIGHT,
  SANCTIONING_LAST_UPDATED,
  SANCTIONING_STATUS_META,
  US_TILE_MAP_POSITIONS,
} from '../data/stateSanctioning';
import {
  buildSanctioningSummaryText,
  buildItemListJsonLd,
  buildSanctioningDatasetJsonLd,
  buildBreadcrumbJsonLd,
  combineJsonLdGraph,
  formatLastUpdatedDate,
} from '../utils/pseo';
import { safeHttpUrl } from '../utils/safeUrl';

export const SanctioningTrackerPage = () => {
  const { db, appId, isFirebaseActive } = useApp();
  const { states } = useStateSanctioning(db, appId, isFirebaseActive);
  const { collegeCountLabel } = useCollegeCount();

  const [statusFilter, setStatusFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStateSlug, setSelectedStateSlug] = useState('new-jersey');

  const summaryText = useMemo(() => buildSanctioningSummaryText(states), [states]);

  const counts = useMemo(() => {
    const sanctioned = states.filter((s) => s.status === 'sanctioned').length;
    const pilot = states.filter((s) => s.status === 'pilot').length;
    const emerging = states.filter((s) => s.status === 'emerging').length;
    const totalSchools = states.reduce((sum, s) => sum + (Number(s.participatingSchools) || 0), 0);
    return { sanctioned, pilot, emerging, totalSchools };
  }, [states]);

  const trackerJsonLd = useMemo(
    () =>
      combineJsonLdGraph([
        buildItemListJsonLd({
          name: '50-State High School Girls Flag Football Sanctioning Tracker',
          urlPath: '/high-school-flag-football-sanctioning-tracker',
          description: summaryText,
          items: states.map((s) => ({
            name: `${s.stateName} (${s.governingBody}) — ${SANCTIONING_STATUS_META[s.status]?.label || s.status}`,
            url: `/colleges/state/${s.stateSlug}`,
          })),
        }),
        buildSanctioningDatasetJsonLd({ states, description: summaryText }),
        buildBreadcrumbJsonLd([
          { name: 'Home', url: '/' },
          {
            name: 'High School Sanctioning Tracker',
            url: '/high-school-flag-football-sanctioning-tracker',
          },
        ]),
      ]),
    [states, summaryText]
  );

  usePageMeta({
    title: 'High School Girls Flag Football Sanctioning Tracker (50 States) | RushLine Ratings',
    description: summaryText,
    canonicalPath: '/high-school-flag-football-sanctioning-tracker',
    jsonLd: trackerJsonLd,
  });

  const filteredStates = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return states.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!term) return true;
      return (
        String(s.stateName || '').toLowerCase().includes(term) ||
        String(s.stateCode || '').toLowerCase().includes(term) ||
        String(s.governingBody || '').toLowerCase().includes(term)
      );
    });
  }, [states, statusFilter, searchTerm]);

  const selectedState = useMemo(
    () => states.find((s) => s.stateSlug === selectedStateSlug) || states.find((s) => s.stateSlug === 'new-jersey') || states[0],
    [states, selectedStateSlug]
  );

  const statesByCode = useMemo(
    () => new Map(states.map((s) => [s.stateCode, s])),
    [states]
  );

  const njRecord = useMemo(
    () => states.find((s) => s.stateSlug === 'new-jersey'),
    [states]
  );

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-white text-[#0A192F] pb-24">
      {/* SINGLE MIDNIGHT NAVY HERO */}
      <section
        data-testid="sanctioning-hero"
        className="w-full bg-[#0A192F] text-white border-b border-[#132F4C] py-16 md:py-24"
      >
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
              50-State High School Sanctioning Tracker
            </span>
            <span
              data-testid="last-updated-badge"
              className="inline-flex items-center px-3 py-1 rounded-full bg-[#132F4C] border border-slate-700/60 text-xs font-semibold text-[#B8C4D0] font-metric tabular-nums"
            >
              Last Updated: {SANCTIONING_LAST_UPDATED}
            </span>
          </div>

          <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold uppercase tracking-tight text-white font-display leading-[1.05] max-w-4xl">
            High School Girls Flag Football Sanctioning Tracker
          </h1>

          {/* 2-SENTENCE AUTO-GENERATED DATA SUMMARY BLOCK */}
          <p
            data-testid="pseo-data-summary"
            className="mt-5 text-[15px] sm:text-lg text-[#B8C4D0] leading-relaxed max-w-3xl"
          >
            {summaryText}
          </p>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mt-10">
            <div className="bg-[#132F4C]/90 border border-slate-700/60 rounded-2xl p-5">
              <div className="text-3xl font-bold text-[#00E5FF] font-metric tabular-nums">
                {counts.sanctioned}
              </div>
              <div className="text-sm font-semibold text-white mt-1">Sanctioned States</div>
            </div>
            <div className="bg-[#132F4C]/90 border border-slate-700/60 rounded-2xl p-5">
              <div className="text-3xl font-bold text-white font-metric tabular-nums">
                {counts.pilot}
              </div>
              <div className="text-sm font-semibold text-[#B8C4D0] mt-1">Formal Pilot States</div>
            </div>
            <div className="bg-[#132F4C]/90 border border-slate-700/60 rounded-2xl p-5">
              <div className="text-3xl font-bold text-white font-metric tabular-nums">
                {counts.totalSchools.toLocaleString('en-US')}+
              </div>
              <div className="text-sm font-semibold text-[#B8C4D0] mt-1">Participating High Schools</div>
            </div>
            <div className="bg-[#132F4C]/90 border border-slate-700/60 rounded-2xl p-5">
              <div className="text-3xl font-bold text-[#00E5FF] font-metric tabular-nums">
                {collegeCountLabel}
              </div>
              <div className="text-sm font-semibold text-[#B8C4D0] mt-1">College Programs Tracked</div>
            </div>
          </div>
        </div>
      </section>

      {/* NEW JERSEY FLAGSHIP SHOWCASE */}
      <section
        data-testid="nj-flagship-showcase"
        aria-labelledby="nj-flagship-heading"
        className="w-full bg-[#F8FAFC] border-b border-slate-200/80 py-16 md:py-20"
      >
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
          <div className="bg-white rounded-2xl border border-slate-200/80 p-6 md:p-10 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.2em] text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                <CheckCircle2 size={14} aria-hidden="true" /> Flagship State Spotlight • New Jersey
              </span>
              <a
                href={safeHttpUrl(njRecord?.sourceUrl || NJ_FLAGSHIP_HIGHLIGHT.sourceUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-bold text-[#007A99] hover:text-[#0A192F] transition-colors"
              >
                Official NJSIAA Source <ExternalLink size={14} aria-hidden="true" />
              </a>
            </div>

            <h2
              id="nj-flagship-heading"
              className="text-2xl sm:text-3xl md:text-4xl font-bold uppercase tracking-tight text-[#0A192F] font-display leading-tight"
            >
              {NJ_FLAGSHIP_HIGHLIGHT.headline}
            </h2>
            <p className="mt-3 text-[15px] sm:text-base text-[#475569] leading-relaxed max-w-3xl">
              {NJ_FLAGSHIP_HIGHLIGHT.summary}
            </p>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mt-8">
              {NJ_FLAGSHIP_HIGHLIGHT.milestones.map((item) => (
                <div
                  key={item.label}
                  className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-5"
                >
                  <div className="text-xs font-bold uppercase tracking-wider text-[#475569]">
                    {item.label}
                  </div>
                  <div className="text-xl sm:text-2xl font-bold text-[#0A192F] font-metric tabular-nums mt-1.5">
                    {item.value}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to="/colleges/state/new-jersey"
                className="min-h-[46px] px-6 py-3 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2 transition-colors"
              >
                New Jersey College Programs <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <Link
                to="/events/state/new-jersey"
                className="min-h-[46px] px-6 py-3 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-white text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2 transition-colors"
              >
                Upcoming New Jersey Events <Calendar size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* INTERACTIVE COLOR-CODED US TILE MAP */}
      <section
        data-testid="us-sanctioning-map"
        aria-labelledby="us-map-heading"
        className="w-full bg-white py-16 md:py-24 border-b border-slate-200/80"
      >
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
            <div>
              <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#007A99]">
                Interactive National Map
              </span>
              <h2
                id="us-map-heading"
                className="text-3xl sm:text-4xl font-bold uppercase tracking-tight text-[#0A192F] font-display mt-1.5"
              >
                Sanctioning Status Across All 50 States
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {Object.values(SANCTIONING_STATUS_META).map((meta) => (
                <span
                  key={meta.key}
                  className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#475569]"
                >
                  <span className={`w-3.5 h-3.5 rounded-sm ${meta.swatchClass}`} aria-hidden="true" />
                  {meta.shortLabel}
                </span>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* 11-COLUMN RESPONSIVE US TILE GRID + MOBILE STATE PICKER */}
            <div className="lg:col-span-8 bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-4 sm:p-6">
              {/* Mobile Quick State Picker */}
              <div className="sm:hidden mb-4">
                <label
                  htmlFor="mobile-sanctioning-state-select"
                  className="block text-xs font-bold uppercase tracking-wider text-[#007A99] mb-1.5"
                >
                  Jump to a State
                </label>
                <select
                  id="mobile-sanctioning-state-select"
                  data-testid="mobile-sanctioning-state-select"
                  value={selectedState?.stateSlug || 'new-jersey'}
                  onChange={(e) => setSelectedStateSlug(e.target.value)}
                  className="w-full min-h-[44px] bg-white border border-slate-200/80 rounded-xl px-3.5 py-2.5 text-base font-semibold text-[#0A192F] focus:outline-none focus:ring-2 focus:ring-[#00E5FF]"
                >
                  {states.map((s) => (
                    <option key={s.stateSlug} value={s.stateSlug}>
                      {s.stateName} ({s.stateCode}) — {(SANCTIONING_STATUS_META[s.status] || SANCTIONING_STATUS_META.club).shortLabel}
                    </option>
                  ))}
                </select>
              </div>

              <div className="overflow-x-auto pb-2 -mx-1 px-1">
                <div
                  className="grid grid-cols-11 gap-1.5 sm:gap-2 min-w-[540px]"
                  role="grid"
                  aria-label="United States high school girls flag football sanctioning map"
                >
                  {Array.from({ length: 7 }).map((_, rowIdx) =>
                    Array.from({ length: 11 }).map((__, colIdx) => {
                      const entry = Object.entries(US_TILE_MAP_POSITIONS).find(
                        ([, coords]) => coords[0] === colIdx && coords[1] === rowIdx
                      );
                      if (!entry) {
                        return <div key={`empty-${rowIdx}-${colIdx}`} aria-hidden="true" />;
                      }
                      const [code] = entry;
                      const rec = statesByCode.get(code);
                      if (!rec) {
                        return <div key={`missing-${code}`} aria-hidden="true" />;
                      }
                      const meta = SANCTIONING_STATUS_META[rec.status] || SANCTIONING_STATUS_META.club;
                      const isSelected = selectedState?.stateSlug === rec.stateSlug;
                      return (
                        <button
                          key={code}
                          type="button"
                          onClick={() => setSelectedStateSlug(rec.stateSlug)}
                          aria-label={`${rec.stateName}: ${meta.label}`}
                          aria-pressed={isSelected}
                          className={`min-w-[44px] min-h-[44px] aspect-square rounded-lg border text-xs font-bold font-metric flex items-center justify-center transition-all cursor-pointer ${meta.tileClass} ${
                            isSelected ? 'ring-2 ring-offset-1 ring-[#0A192F] scale-105' : ''
                          }`}
                        >
                          {code}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
              <p className="mt-3 text-xs sm:text-sm text-[#475569]">
                Select any state tile (scroll sideways on compact screens or use the dropdown above) to inspect governing body details, school participation, college programs, and local events.
              </p>
            </div>

            {/* SELECTED STATE DETAIL CARD */}
            {selectedState && (
              <div className="lg:col-span-4 bg-white border border-slate-200/80 rounded-2xl p-6 shadow-xs space-y-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-[#007A99]">
                      {selectedState.region} Region
                    </span>
                    <h3 className="text-2xl font-bold uppercase text-[#0A192F] font-display mt-1">
                      {selectedState.stateName}
                    </h3>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold border ${
                      (SANCTIONING_STATUS_META[selectedState.status] || SANCTIONING_STATUS_META.club)
                        .badgeClass
                    }`}
                  >
                    {(SANCTIONING_STATUS_META[selectedState.status] || SANCTIONING_STATUS_META.club).label}
                  </span>
                </div>

                <dl className="grid grid-cols-2 gap-4 text-sm">
                  <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-3.5">
                    <dt className="text-xs font-semibold text-[#475569]">Governing Body</dt>
                    <dd className="font-bold text-[#0A192F] mt-1">{selectedState.governingBody}</dd>
                  </div>
                  <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-3.5">
                    <dt className="text-xs font-semibold text-[#475569]">Sanctioned Year</dt>
                    <dd className="font-bold text-[#0A192F] font-metric tabular-nums mt-1">
                      {selectedState.sanctionedYear || 'Pending'}
                    </dd>
                  </div>
                  <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-3.5">
                    <dt className="text-xs font-semibold text-[#475569]">Schools</dt>
                    <dd className="font-bold text-[#0A192F] font-metric tabular-nums mt-1">
                      {selectedState.participatingSchools}+
                    </dd>
                  </div>
                  <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl p-3.5">
                    <dt className="text-xs font-semibold text-[#475569]">Last Updated</dt>
                    <dd className="font-bold text-[#0A192F] font-metric tabular-nums mt-1">
                      {formatLastUpdatedDate(selectedState.lastUpdated)}
                    </dd>
                  </div>
                </dl>

                {selectedState.notes && (
                  <p className="text-sm text-[#475569] leading-relaxed">{selectedState.notes}</p>
                )}

                <div className="space-y-2.5 pt-1">
                  <Link
                    to={`/colleges/state/${selectedState.stateSlug}`}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-sm font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Building2 size={15} aria-hidden="true" /> {selectedState.stateName} Colleges
                  </Link>
                  <Link
                    to={`/events/state/${selectedState.stateSlug}`}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-white text-sm font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Calendar size={15} aria-hidden="true" /> {selectedState.stateName} Events
                  </Link>
                  {safeHttpUrl(selectedState.sourceUrl) && (
                    <a
                      href={safeHttpUrl(selectedState.sourceUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-slate-200/80 hover:border-[#007A99] text-[#007A99] text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      Official {selectedState.governingBody} Source <ExternalLink size={13} aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* FULL 50-STATE DIRECTORY TABLE */}
      <section
        data-testid="sanctioning-state-table"
        aria-labelledby="sanctioning-table-heading"
        className="w-full bg-[#F8FAFC] py-16 md:py-24"
      >
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
            <div>
              <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#007A99]">
                Complete 50-State Index
              </span>
              <h2
                id="sanctioning-table-heading"
                className="text-3xl sm:text-4xl font-bold uppercase tracking-tight text-[#0A192F] font-display mt-1.5"
              >
                State-by-State Sanctioning Directory
              </h2>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search state or association..."
                  aria-label="Search state or governing association"
                  className="w-full min-h-[44px] bg-white border border-slate-200/80 rounded-xl pl-10 pr-4 py-2.5 text-base sm:text-sm font-medium text-[#0A192F] focus:outline-none focus:ring-2 focus:ring-[#00E5FF]"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by sanctioning status"
                className="min-h-[44px] bg-white border border-slate-200/80 rounded-xl px-4 py-2.5 text-base sm:text-sm font-semibold text-[#0A192F] focus:outline-none focus:ring-2 focus:ring-[#00E5FF]"
              >
                <option value="all">All Statuses (50 States)</option>
                <option value="sanctioned">Sanctioned Only</option>
                <option value="pilot">Pilot Program Only</option>
                <option value="emerging">Emerging Only</option>
                <option value="club">Club / Youth Only</option>
              </select>
            </div>
          </div>

          {/* MOBILE STACKED STATE CARDS (< md) */}
          <div data-testid="sanctioning-mobile-cards" className="md:hidden space-y-3">
            {filteredStates.map((rec) => {
              const meta = SANCTIONING_STATUS_META[rec.status] || SANCTIONING_STATUS_META.club;
              const safeSource = safeHttpUrl(rec.sourceUrl);
              return (
                <article
                  key={rec.stateSlug}
                  className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-2xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-[#0A192F] flex items-center gap-1.5">
                        <MapPin size={14} className="text-[#007A99] shrink-0" aria-hidden="true" />
                        <span className="truncate">{rec.stateName}</span>
                        <span className="text-xs font-semibold text-[#475569] font-metric tabular-nums shrink-0">
                          ({rec.stateCode})
                        </span>
                      </h3>
                      <p className="text-xs font-semibold text-[#475569] mt-0.5">
                        {rec.governingBody}
                      </p>
                    </div>
                    <span className={`inline-flex px-2.5 py-1 rounded-full text-xs font-bold border shrink-0 ${meta.badgeClass}`}>
                      {meta.shortLabel}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl px-3 py-2">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                        Sanctioned Year
                      </span>
                      <span className="block font-bold text-[#0A192F] font-metric tabular-nums mt-0.5">
                        {rec.sanctionedYear || '—'}
                      </span>
                    </div>
                    <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-xl px-3 py-2">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-[#475569]">
                        Schools
                      </span>
                      <span className="block font-bold text-[#0A192F] font-metric tabular-nums mt-0.5">
                        {rec.participatingSchools}+
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to={`/colleges/state/${rec.stateSlug}`}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center transition-colors"
                    >
                      Colleges
                    </Link>
                    <Link
                      to={`/events/state/${rec.stateSlug}`}
                      className="min-h-[44px] px-3 py-2 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center transition-colors"
                    >
                      Events
                    </Link>
                  </div>

                  {safeSource && (
                    <a
                      href={safeSource}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] w-full px-3 py-2 rounded-xl border border-slate-200/80 hover:border-[#007A99] text-xs font-bold text-[#007A99] hover:text-[#0A192F] inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      Official {rec.governingBody} Source <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  )}
                </article>
              );
            })}
          </div>

          {/* DESKTOP 50-STATE DIRECTORY TABLE (>= md) WITH STICKY STATE COLUMN */}
          <div className="hidden md:block bg-white rounded-2xl border border-slate-200/80 overflow-x-auto shadow-2xs">
            <table className="w-full text-left border-collapse min-w-[720px]">
              <thead>
                <tr className="bg-[#0A192F] text-white text-xs font-bold uppercase tracking-wider">
                  <th className="sticky left-0 z-10 bg-[#0A192F] py-3.5 px-5">State</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Governing Body</th>
                  <th className="py-3.5 px-4 text-right">Sanctioned Year</th>
                  <th className="py-3.5 px-4 text-right">Schools</th>
                  <th className="py-3.5 px-4">Official Source</th>
                  <th className="py-3.5 px-5 text-right">State Hubs</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 text-sm">
                {filteredStates.map((rec) => {
                  const meta = SANCTIONING_STATUS_META[rec.status] || SANCTIONING_STATUS_META.club;
                  const safeSource = safeHttpUrl(rec.sourceUrl);
                  return (
                    <tr
                      key={rec.stateSlug}
                      className="hover:bg-[#F8FAFC] transition-colors group"
                    >
                      <td className="sticky left-0 z-10 bg-white group-hover:bg-[#F8FAFC] shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)] py-3.5 px-5 font-bold text-[#0A192F]">
                        <span className="inline-flex items-center gap-2">
                          <MapPin size={14} className="text-[#007A99] shrink-0" aria-hidden="true" />
                          {rec.stateName}
                          <span className="text-xs font-semibold text-[#475569] font-metric tabular-nums">
                            ({rec.stateCode})
                          </span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold border ${meta.badgeClass}`}>
                          {meta.shortLabel}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-[#475569]">{rec.governingBody}</td>
                      <td className="py-3.5 px-4 text-right font-metric tabular-nums font-semibold text-[#0A192F]">
                        {rec.sanctionedYear || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-metric tabular-nums font-semibold text-[#0A192F]">
                        {rec.participatingSchools}+
                      </td>
                      <td className="py-3.5 px-4">
                        {safeSource ? (
                          <a
                            href={safeSource}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[44px] inline-flex items-center gap-1 text-xs font-bold text-[#007A99] hover:text-[#0A192F]"
                          >
                            {rec.governingBody} <ExternalLink size={12} aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3 text-xs font-bold uppercase tracking-wider">
                          <Link
                            to={`/colleges/state/${rec.stateSlug}`}
                            className="min-h-[44px] inline-flex items-center text-[#007A99] hover:text-[#0A192F]"
                          >
                            Colleges
                          </Link>
                          <span className="text-slate-300">|</span>
                          <Link
                            to={`/events/state/${rec.stateSlug}`}
                            className="min-h-[44px] inline-flex items-center text-[#0A192F] hover:text-[#007A99]"
                          >
                            Events
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* CONTEXTUAL FREE-PROFILE SIGN-UP CTA */}
          <div
            data-testid="pseo-conversion-cta"
            className="mt-12 bg-[#0A192F] text-white rounded-2xl border border-[#132F4C] p-6 md:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
          >
            <div className="max-w-2xl">
              <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
                Free Athlete Recruiting Profile
              </span>
              <h3 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-white font-display mt-1.5">
                Get Verified Before College Rosters Fill
              </h3>
              <p className="text-sm sm:text-[15px] text-[#B8C4D0] mt-2 leading-relaxed">
                Claim a free RushLine athlete profile to track target schools across all {collegeCountLabel} college programs, share game film, and lock in laser-timed combine results.
              </p>
            </div>
            <div className="flex flex-wrap gap-3 shrink-0">
              <Link
                to="/signup?role=athlete"
                className="min-h-[48px] px-6 py-3 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2 transition-colors"
              >
                Create Free Profile <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <Link
                to="/colleges"
                className="min-h-[48px] px-6 py-3 rounded-xl bg-[#132F4C] hover:bg-[#132F4C]/80 border border-slate-700/60 text-white text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2 transition-colors"
              >
                Browse Colleges
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
