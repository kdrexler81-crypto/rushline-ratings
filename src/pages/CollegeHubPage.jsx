// src/pages/CollegeHubPage.jsx
// Programmatic SEO hub & program detail page for:
//   - /colleges/division/:divisionSlug
//   - /colleges/state/:stateSlug
//   - /colleges/conference/:conferenceSlug
//   - /colleges/program/:slug
// Zero minor PII and zero raw coach emails rendered in public static HTML.

import React, { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  MapPin,
  GraduationCap,
  Calendar,
  Building2,
  CheckCircle2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useColleges } from '../hooks/useColleges';
import { useCollegeCount } from '../hooks/useCollegeCount';
import { useStateSanctioning } from '../hooks/useStateSanctioning';
import { usePageMeta } from '../hooks/usePageMeta';
import { CollegeLogo } from '../components/CollegeLogo';
import {
  DIVISION_HUBS,
  findDivisionHub,
  findDivisionHubForCollege,
  findStateBySlug,
  findStateByCode,
  getCollegeSlug,
  getConferenceSlug,
  getOfficialCollegeLink,
  formatLastUpdatedDate,
  buildCollegeSummaryText,
  buildItemListJsonLd,
  buildBreadcrumbJsonLd,
  combineJsonLdGraph,
} from '../utils/pseo';
import { SANCTIONING_LAST_UPDATED, SANCTIONING_STATUS_META } from '../data/stateSanctioning';
import { SITE_URL } from '../config/site';

export const CollegeHubPage = ({ mode }) => {
  const params = useParams();
  const { db, appId, isFirebaseActive } = useApp();
  const { colleges } = useColleges(db, appId, isFirebaseActive);
  const { collegeCount, collegeCountLabel } = useCollegeCount(colleges.length);
  const { states } = useStateSanctioning(db, appId, isFirebaseActive);

  // Resolve target entities depending on route mode
  const divisionHub = mode === 'division' ? findDivisionHub(params.divisionSlug) : null;
  const stateMeta = mode === 'state' ? findStateBySlug(params.stateSlug) : null;
  const liveStateRecord = useMemo(() => {
    if (!stateMeta) return null;
    return states.find((s) => s.stateSlug === stateMeta.stateSlug) || stateMeta;
  }, [stateMeta, states]);

  const matchedCollege = useMemo(() => {
    if (mode !== 'program') return null;
    const target = String(params.slug || '').trim().toLowerCase();
    return colleges.find((c) => getCollegeSlug(c) === target) || null;
  }, [mode, params.slug, colleges]);

  const matchingColleges = useMemo(() => {
    if (mode === 'division' && divisionHub) {
      return colleges
        .filter((c) => divisionHub.matchRegex.test(String(c.division || '')))
        .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }
    if (mode === 'state' && liveStateRecord) {
      return colleges
        .filter((c) => String(c.state || '').trim().toUpperCase() === liveStateRecord.stateCode)
        .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }
    if (mode === 'conference') {
      const target = String(params.conferenceSlug || '').trim().toLowerCase();
      return colleges
        .filter((c) => getConferenceSlug(c.conference || '') === target)
        .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }
    return [];
  }, [mode, divisionHub, liveStateRecord, params.conferenceSlug, colleges]);

  const conferenceName = useMemo(() => {
    if (mode !== 'conference') return '';
    if (matchingColleges[0]?.conference) return matchingColleges[0].conference;
    return String(params.conferenceSlug || '')
      .split('-')
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
      .join(' ');
  }, [mode, matchingColleges, params.conferenceSlug]);

  const pageMeta = useMemo(() => {
    if (mode === 'program') {
      if (!matchedCollege) {
        return {
          title: 'College Flag Football Program | RushLine Ratings',
          description: `Browse ${collegeCountLabel} college women’s flag football programs on RushLine Ratings.`,
          canonicalPath: `/colleges/program/${params.slug || ''}`,
          robots: 'noindex',
          jsonLd: null,
        };
      }
      const progSlug = getCollegeSlug(matchedCollege);
      const stateObj = findStateByCode(matchedCollege.state);
      const desc = `${matchedCollege.name} (${matchedCollege.division || 'College'} Women’s Flag Football${
        stateObj ? `, ${stateObj.stateName}` : ''
      }): division, conference, official athletics recruiting link, and state high school pathway on RushLine Ratings.`;
      return {
        title: `${matchedCollege.name} Women’s Flag Football | RushLine Ratings`,
        description: desc,
        canonicalPath: `/colleges/program/${progSlug}`,
        jsonLd: combineJsonLdGraph([
          {
            '@type': 'CollegeOrUniversity',
            name: matchedCollege.name,
            url: getOfficialCollegeLink(matchedCollege) || `${SITE_URL}/colleges/program/${progSlug}`,
            address: {
              '@type': 'PostalAddress',
              addressRegion: matchedCollege.state || '',
              addressCountry: 'US',
            },
          },
          buildBreadcrumbJsonLd([
            { name: 'Home', url: '/' },
            { name: 'Colleges', url: '/colleges' },
            ...(stateObj ? [{ name: stateObj.stateName, url: `/colleges/state/${stateObj.stateSlug}` }] : []),
            { name: matchedCollege.name, url: `/colleges/program/${progSlug}` },
          ]),
        ]),
      };
    }

    if (mode === 'division' && divisionHub) {
      const summary = buildCollegeSummaryText({
        scopeLabel: divisionHub.label,
        colleges: matchingColleges,
        totalTrackedCount: collegeCount,
      });
      return {
        title: `${divisionHub.label} Women’s Flag Football Colleges (${matchingColleges.length}) | RushLine Ratings`,
        description: summary,
        canonicalPath: `/colleges/division/${divisionHub.slug}`,
        jsonLd: combineJsonLdGraph([
          buildItemListJsonLd({
            name: `${divisionHub.label} Women’s Flag Football Programs`,
            urlPath: `/colleges/division/${divisionHub.slug}`,
            description: summary,
            items: matchingColleges.map((c) => ({
              name: c.name,
              url: `/colleges/program/${getCollegeSlug(c)}`,
            })),
          }),
          buildBreadcrumbJsonLd([
            { name: 'Home', url: '/' },
            { name: 'Colleges', url: '/colleges' },
            { name: divisionHub.label, url: `/colleges/division/${divisionHub.slug}` },
          ]),
        ]),
      };
    }

    if (mode === 'state' && liveStateRecord) {
      const summary = buildCollegeSummaryText({
        scopeLabel: liveStateRecord.stateName,
        colleges: matchingColleges,
        totalTrackedCount: collegeCount,
        stateRecord: liveStateRecord,
      });
      return {
        title: `${liveStateRecord.stateName} Women’s Flag Football Colleges & Recruiting | RushLine Ratings`,
        description: summary,
        canonicalPath: `/colleges/state/${liveStateRecord.stateSlug}`,
        jsonLd: combineJsonLdGraph([
          buildItemListJsonLd({
            name: `${liveStateRecord.stateName} Women’s Flag Football College Programs`,
            urlPath: `/colleges/state/${liveStateRecord.stateSlug}`,
            description: summary,
            items: matchingColleges.map((c) => ({
              name: c.name,
              url: `/colleges/program/${getCollegeSlug(c)}`,
            })),
          }),
          buildBreadcrumbJsonLd([
            { name: 'Home', url: '/' },
            { name: 'Colleges', url: '/colleges' },
            { name: liveStateRecord.stateName, url: `/colleges/state/${liveStateRecord.stateSlug}` },
          ]),
        ]),
      };
    }

    const confSummary = buildCollegeSummaryText({
      scopeLabel: conferenceName || 'Conference',
      colleges: matchingColleges,
      totalTrackedCount: collegeCount,
    });
    return {
      title: `${conferenceName} Women’s Flag Football Programs | RushLine Ratings`,
      description: confSummary,
      canonicalPath: `/colleges/conference/${params.conferenceSlug || ''}`,
      jsonLd: combineJsonLdGraph([
        buildItemListJsonLd({
          name: `${conferenceName} Women’s Flag Football Programs`,
          urlPath: `/colleges/conference/${params.conferenceSlug || ''}`,
          description: confSummary,
          items: matchingColleges.map((c) => ({
            name: c.name,
            url: `/colleges/program/${getCollegeSlug(c)}`,
          })),
        }),
        buildBreadcrumbJsonLd([
          { name: 'Home', url: '/' },
          { name: 'Colleges', url: '/colleges' },
          { name: conferenceName, url: `/colleges/conference/${params.conferenceSlug || ''}` },
        ]),
      ]),
    };
  }, [mode, matchedCollege, divisionHub, liveStateRecord, conferenceName, matchingColleges, collegeCount, collegeCountLabel, params.slug, params.conferenceSlug]);

  usePageMeta(pageMeta);

  // PROGRAM DETAIL PAGE (/colleges/program/:slug)
  if (mode === 'program') {
    if (!matchedCollege) {
      return (
        <div className="min-h-screen bg-white text-[#0A192F] py-20">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center space-y-5">
            <h1 className="text-3xl font-bold uppercase font-display">Program Not Found</h1>
            <p className="text-sm sm:text-base text-[#475569]">
              We could not find a matching college program for that URL. Browse all {collegeCountLabel} tracked programs in the College Directory.
            </p>
            <Link
              to="/colleges"
              className="min-h-[46px] px-6 py-3 rounded-xl bg-[#00E5FF] text-[#0A192F] text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2"
            >
              Browse College Directory <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      );
    }

    const officialLink = getOfficialCollegeLink(matchedCollege);
    const programState = findStateByCode(matchedCollege.state);
    const programDivHub = findDivisionHubForCollege(matchedCollege);
    const programConfSlug = getConferenceSlug(matchedCollege.conference || '');
    const peerColleges = colleges
      .filter(
        (c) =>
          getCollegeSlug(c) !== getCollegeSlug(matchedCollege) &&
          String(c.state || '').toUpperCase() === String(matchedCollege.state || '').toUpperCase()
      )
      .slice(0, 6);

    return (
      <div className="min-h-screen w-full max-w-full overflow-x-clip bg-white text-[#0A192F] pb-24">
        <section className="w-full bg-[#0A192F] text-white border-b border-[#132F4C] py-16 md:py-24">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <Link
                to="/colleges"
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#B8C4D0] hover:text-[#00E5FF] transition-colors"
              >
                <ArrowLeft size={16} aria-hidden="true" /> College Directory
              </Link>
              <span
                data-testid="last-updated-badge"
                className="inline-flex items-center px-3 py-1 rounded-full bg-[#132F4C] border border-slate-700/60 text-xs font-semibold text-[#B8C4D0] font-metric tabular-nums"
              >
                Last Updated: {formatLastUpdatedDate(matchedCollege.updatedAt)}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-6">
              <div className="w-20 h-20 rounded-2xl bg-white p-2.5 border border-slate-200 flex items-center justify-center shrink-0">
                <CollegeLogo school={matchedCollege} sizeClass="w-16 h-16" />
              </div>
              <div className="min-w-0">
                <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
                  {matchedCollege.division || 'Women’s Flag Football'}
                  {matchedCollege.conference ? ` • ${matchedCollege.conference}` : ''}
                </span>
                <h1 className="text-3xl sm:text-5xl font-bold uppercase tracking-tight text-white font-display mt-1.5 leading-tight">
                  {matchedCollege.name}
                </h1>
                <p
                  data-testid="pseo-data-summary"
                  className="mt-3 text-[15px] sm:text-base text-[#B8C4D0] leading-relaxed max-w-2xl"
                >
                  {matchedCollege.name} competes in {matchedCollege.division || 'collegiate'} women’s flag football
                  {matchedCollege.conference ? ` within the ${matchedCollege.conference}` : ''}
                  {programState ? ` in ${programState.stateName}` : ''}. Families can use the official athletics link below to verify recruiting questionnaires and build a free verified RushLine profile to share laser-timed metrics.
                </p>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              {officialLink && (
                <a
                  href={officialLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[48px] px-6 py-3 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2 transition-colors"
                >
                  Official Recruiting / Athletics Link <ExternalLink size={15} aria-hidden="true" />
                </a>
              )}
              <Link
                to="/signup?role=athlete"
                className="min-h-[48px] px-6 py-3 rounded-xl bg-[#132F4C] hover:bg-[#132F4C]/80 border border-slate-700/60 text-white text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2 transition-colors"
              >
                Create Free Athlete Profile <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16 md:py-20 space-y-12">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
            <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-6">
              <div className="text-xs font-bold uppercase tracking-wider text-[#007A99]">Division</div>
              <div className="text-xl font-bold text-[#0A192F] mt-1.5">
                {matchedCollege.division || 'Collegiate'}
              </div>
              {programDivHub && (
                <Link
                  to={`/colleges/division/${programDivHub.slug}`}
                  className="min-h-[44px] inline-flex items-center gap-1.5 text-sm font-bold text-[#007A99] hover:text-[#0A192F] mt-2"
                >
                  All {programDivHub.shortLabel} Programs <ArrowRight size={14} />
                </Link>
              )}
            </div>

            <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-6">
              <div className="text-xs font-bold uppercase tracking-wider text-[#007A99]">Conference</div>
              <div className="text-xl font-bold text-[#0A192F] mt-1.5">
                {matchedCollege.conference || 'Independent / TBA'}
              </div>
              {programConfSlug && matchedCollege.conference && !/^independent$/i.test(matchedCollege.conference) && (
                <Link
                  to={`/colleges/conference/${programConfSlug}`}
                  className="min-h-[44px] inline-flex items-center gap-1.5 text-sm font-bold text-[#007A99] hover:text-[#0A192F] mt-2"
                >
                  Browse Conference Hub <ArrowRight size={14} />
                </Link>
              )}
            </div>

            <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-6">
              <div className="text-xs font-bold uppercase tracking-wider text-[#007A99]">State Pathway</div>
              <div className="text-xl font-bold text-[#0A192F] mt-1.5">
                {programState ? `${programState.stateName} (${programState.stateCode})` : matchedCollege.state || 'United States'}
              </div>
              {programState && (
                <div className="mt-2 flex flex-wrap gap-3 text-sm font-bold">
                  <Link to={`/colleges/state/${programState.stateSlug}`} className="min-h-[44px] inline-flex items-center text-[#007A99] hover:text-[#0A192F]">
                    State Colleges
                  </Link>
                  <Link to={`/events/state/${programState.stateSlug}`} className="min-h-[44px] inline-flex items-center text-[#0A192F] hover:text-[#007A99]">
                    State Events
                  </Link>
                </div>
              )}
            </div>
          </div>

          {peerColleges.length > 0 && programState && (
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-[#0A192F] font-display mb-6">
                More Women’s Flag Football Programs in {programState.stateName}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {peerColleges.map((peer) => (
                  <Link
                    key={getCollegeSlug(peer)}
                    to={`/colleges/program/${getCollegeSlug(peer)}`}
                    className="bg-white border border-slate-200/80 hover:border-[#007A99] rounded-2xl p-6 transition-colors flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="text-base font-bold text-[#0A192F] truncate">{peer.name}</div>
                      <div className="text-sm text-[#475569] mt-0.5">{peer.division || 'Varsity'}</div>
                    </div>
                    <ArrowRight size={16} className="text-[#007A99] shrink-0" />
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* CONTEXTUAL SIGN-UP CTA */}
          <div
            data-testid="pseo-conversion-cta"
            className="bg-[#0A192F] text-white rounded-2xl border border-[#132F4C] p-6 md:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
          >
            <div className="max-w-2xl">
              <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
                Free Recruiting Profile
              </span>
              <h3 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-white font-display mt-1.5">
                Interested in {matchedCollege.name}?
              </h3>
              <p className="text-sm sm:text-[15px] text-[#B8C4D0] mt-2 leading-relaxed">
                Sign up free to star target schools, access direct recruiting email templates inside your Locker Room, and share laser-verified combine times with college coaches.
              </p>
            </div>
            <Link
              to="/signup?role=athlete"
              className="min-h-[48px] px-6 py-3 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2 shrink-0"
            >
              Create Free Profile <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>
    );
  }

  // HUB MODE (division | state | conference)
  const heading =
    mode === 'division' && divisionHub
      ? `${divisionHub.label} Women’s Flag Football Colleges`
      : mode === 'state' && liveStateRecord
      ? `${liveStateRecord.stateName} Women’s Flag Football Colleges`
      : `${conferenceName} Women’s Flag Football Colleges`;

  const eyebrow =
    mode === 'division'
      ? 'Division Hub'
      : mode === 'state'
      ? `${liveStateRecord?.region || 'State'} College Directory`
      : 'Conference Hub';

  const summaryText = buildCollegeSummaryText({
    scopeLabel:
      mode === 'division' && divisionHub
        ? divisionHub.label
        : mode === 'state' && liveStateRecord
        ? liveStateRecord.stateName
        : conferenceName || 'Conference',
    colleges: matchingColleges,
    totalTrackedCount: collegeCount,
    stateRecord: liveStateRecord,
  });

  const statusMeta = liveStateRecord
    ? SANCTIONING_STATUS_META[liveStateRecord.status] || SANCTIONING_STATUS_META.club
    : null;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-white text-[#0A192F] pb-24">
      {/* SINGLE MIDNIGHT NAVY HERO */}
      <section className="w-full bg-[#0A192F] text-white border-b border-[#132F4C] py-16 md:py-24">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <Link
              to="/colleges"
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#B8C4D0] hover:text-[#00E5FF] transition-colors"
            >
              <ArrowLeft size={16} aria-hidden="true" /> All {collegeCountLabel} College Programs
            </Link>
            <span
              data-testid="last-updated-badge"
              className="inline-flex items-center px-3 py-1 rounded-full bg-[#132F4C] border border-slate-700/60 text-xs font-semibold text-[#B8C4D0] font-metric tabular-nums"
            >
              Last Updated: {SANCTIONING_LAST_UPDATED}
            </span>
          </div>

          <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
            {eyebrow}
          </span>
          <h1 className="text-4xl sm:text-5xl font-bold uppercase tracking-tight text-white font-display mt-2 leading-[1.06] max-w-4xl">
            {heading}
          </h1>

          {/* 2-SENTENCE DATA SUMMARY */}
          <p
            data-testid="pseo-data-summary"
            className="mt-4 text-[15px] sm:text-lg text-[#B8C4D0] leading-relaxed max-w-3xl"
          >
            {summaryText}
          </p>

          {/* CROSS-LINKS ON STATE COLLEGE HUBS */}
          {mode === 'state' && liveStateRecord && (
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                to={`/events/state/${liveStateRecord.stateSlug}`}
                data-testid="crosslink-state-events"
                className="min-h-[46px] px-6 py-3 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2 transition-colors"
              >
                <Calendar size={15} aria-hidden="true" /> {liveStateRecord.stateName} Events &amp; Camps
              </Link>
              <Link
                to="/high-school-flag-football-sanctioning-tracker"
                className="min-h-[46px] px-6 py-3 rounded-xl bg-[#132F4C] hover:bg-[#132F4C]/80 border border-slate-700/60 text-white text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2 transition-colors"
              >
                <CheckCircle2 size={15} className="text-[#00E5FF]" aria-hidden="true" />
                {liveStateRecord.stateName} HS Status: {statusMeta?.shortLabel}
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* PROGRAMS TABLE */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16 md:py-20">
        {matchingColleges.length === 0 ? (
          <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-8 md:p-12 text-center space-y-4">
            <GraduationCap size={28} className="mx-auto text-[#007A99]" aria-hidden="true" />
            <h2 className="text-2xl font-bold uppercase text-[#0A192F] font-display">
              Monitoring Emerging Programs
            </h2>
            <p className="text-sm sm:text-base text-[#475569] max-w-xl mx-auto leading-relaxed">
              No active college women’s flag football varsity programs are listed under this filter yet. Browse all {collegeCountLabel} national programs or explore nearby regional camps.
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <Link
                to="/colleges"
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00E5FF] text-[#0A192F] text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2"
              >
                Browse All {collegeCountLabel} Colleges <ArrowRight size={15} />
              </Link>
              {mode === 'state' && liveStateRecord && (
                <Link
                  to={`/events/state/${liveStateRecord.stateSlug}`}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0A192F] text-white text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2"
                >
                  View {liveStateRecord.stateName} &amp; Regional Events
                </Link>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200/80 overflow-x-auto shadow-2xs">
            <table className="w-full text-left border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-[#0A192F] text-white text-xs font-bold uppercase tracking-wider">
                  <th className="py-3.5 px-5">College Program</th>
                  <th className="py-3.5 px-4">Division</th>
                  <th className="py-3.5 px-4">Conference</th>
                  <th className="py-3.5 px-4">State</th>
                  <th className="py-3.5 px-5 text-right">Official Link</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 text-sm">
                {matchingColleges.map((c) => {
                  const progSlug = getCollegeSlug(c);
                  const officialUrl = getOfficialCollegeLink(c);
                  const st = findStateByCode(c.state);
                  return (
                    <tr key={c.id || progSlug} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="py-4 px-5 font-bold text-[#0A192F]">
                        <Link
                          to={`/colleges/program/${progSlug}`}
                          className="hover:text-[#007A99] transition-colors inline-flex items-center gap-2"
                        >
                          <Building2 size={15} className="text-[#007A99] shrink-0" aria-hidden="true" />
                          {c.name}
                        </Link>
                      </td>
                      <td className="py-4 px-4 font-semibold text-[#475569]">{c.division || 'Varsity'}</td>
                      <td className="py-4 px-4 text-[#475569]">{c.conference || '—'}</td>
                      <td className="py-4 px-4 font-metric font-semibold text-[#0A192F]">
                        {st ? (
                          <Link to={`/colleges/state/${st.stateSlug}`} className="hover:text-[#007A99]">
                            {st.stateCode}
                          </Link>
                        ) : (
                          c.state || '—'
                        )}
                      </td>
                      <td className="py-4 px-5 text-right whitespace-nowrap">
                        {officialUrl ? (
                          <a
                            href={officialUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[44px] inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-[#007A99] hover:text-[#0A192F]"
                          >
                            Official Site <ExternalLink size={12} aria-hidden="true" />
                          </a>
                        ) : (
                          <Link
                            to={`/colleges/program/${progSlug}`}
                            className="min-h-[44px] inline-flex items-center text-xs font-bold uppercase tracking-wider text-[#0A192F] hover:text-[#007A99]"
                          >
                            Program Details →
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* DIVISION QUICK LINKS */}
        <div className="mt-12 pt-10 border-t border-slate-200/80">
          <h2 className="text-lg font-bold uppercase tracking-tight text-[#0A192F] font-display mb-4">
            Browse by College Division
          </h2>
          <div className="flex flex-wrap gap-2.5">
            {DIVISION_HUBS.map((div) => (
              <Link
                key={div.slug}
                to={`/colleges/division/${div.slug}`}
                className={`min-h-[44px] inline-flex items-center px-4 py-2 rounded-xl border text-sm font-semibold transition-colors ${
                  mode === 'division' && divisionHub?.slug === div.slug
                    ? 'bg-[#0A192F] text-[#00E5FF] border-[#0A192F]'
                    : 'bg-[#F8FAFC] text-[#0A192F] border-slate-200/80 hover:border-[#007A99]'
                }`}
              >
                {div.shortLabel}
              </Link>
            ))}
          </div>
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
              Share Verified Metrics With These College Staffs
            </h3>
            <p className="text-sm sm:text-[15px] text-[#B8C4D0] mt-2 leading-relaxed">
              Create a free RushLine profile to save target colleges, unlock direct coach email templates, and send verified laser-timed combine data to recruiting coordinators.
            </p>
          </div>
          <Link
            to="/signup?role=athlete"
            className="min-h-[48px] px-6 py-3 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2 shrink-0"
          >
            Create Free Profile <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </div>
      </section>
    </div>
  );
};
