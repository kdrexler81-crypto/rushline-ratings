// src/pages/EventHubPage.jsx
// Programmatic SEO hub & event detail page for:
//   - /events/college-id-camps
//   - /events/combines-showcases
//   - /events/tournaments
//   - /events/state/:stateSlug
//   - /events/:slug (active SportsEvent JSON-LD vs expired noindex + completion banner)

import React, { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  MapPin,
  ExternalLink,
  AlertCircle,
  Building2,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useEvents } from '../hooks/useEvents';
import { useStateSanctioning } from '../hooks/useStateSanctioning';
import { usePageMeta } from '../hooks/usePageMeta';
import { EventCard } from '../components/EventCard';
import {
  EVENT_CATEGORY_HUBS,
  findEventCategoryHub,
  findStateBySlug,
  findStateByCode,
  getEventSlug,
  isEventExpired,
  getNearbyRegionalEvents,
  formatLastUpdatedDate,
  buildEventSummaryText,
  buildItemListJsonLd,
  buildSportsEventJsonLd,
  buildBreadcrumbJsonLd,
  combineJsonLdGraph,
} from '../utils/pseo';
import { inferCategorySlug, compareEventsOfficialFirst } from '../utils/eventsHub';
import { SANCTIONING_LAST_UPDATED } from '../data/stateSanctioning';
import { FALLBACK_EVENTS } from '../data/fallbackEvents';
import { safeHttpUrl } from '../utils/safeUrl';

export const EventHubPage = ({ mode, categorySlugProp }) => {
  const params = useParams();
  const { db, appId, isFirebaseActive } = useApp();
  const { events } = useEvents(db, appId, isFirebaseActive);
  const { states } = useStateSanctioning(db, appId, isFirebaseActive);

  const categoryHub =
    mode === 'category' ? findEventCategoryHub(categorySlugProp || params.categorySlug) : null;
  const stateMeta = mode === 'state' ? findStateBySlug(params.stateSlug) : null;
  const liveStateRecord = useMemo(() => {
    if (!stateMeta) return null;
    return states.find((s) => s.stateSlug === stateMeta.stateSlug) || stateMeta;
  }, [stateMeta, states]);

  const matchedEvent = useMemo(() => {
    if (mode !== 'detail') return null;
    const target = String(params.slug || '').trim().toLowerCase();
    return (
      events.find((ev) => getEventSlug(ev) === target || String(ev.id || '').toLowerCase() === target) ||
      FALLBACK_EVENTS.find((ev) => getEventSlug(ev) === target || String(ev.id || '').toLowerCase() === target) ||
      null
    );
  }, [mode, params.slug, events]);

  const upcomingFilteredEvents = useMemo(() => {
    const active = events.filter((ev) => !isEventExpired(ev));
    if (mode === 'category' && categoryHub) {
      return active
        .filter((ev) => inferCategorySlug(ev) === categoryHub.categorySlug)
        .sort(compareEventsOfficialFirst);
    }
    if (mode === 'state' && liveStateRecord) {
      return active
        .filter((ev) => String(ev.state || '').trim().toUpperCase() === liveStateRecord.stateCode)
        .sort(compareEventsOfficialFirst);
    }
    return [];
  }, [mode, categoryHub, liveStateRecord, events]);

  const nearbyRegional = useMemo(() => {
    if (mode !== 'state' || !liveStateRecord || upcomingFilteredEvents.length > 0) return null;
    return getNearbyRegionalEvents(events, liveStateRecord.stateCode);
  }, [mode, liveStateRecord, upcomingFilteredEvents.length, events]);

  const pageMeta = useMemo(() => {
    if (mode === 'detail') {
      if (!matchedEvent) {
        return {
          title: 'Girls Flag Football Event | RushLine Ratings',
          description: 'Browse verified upcoming girls flag football combines, college ID camps, and tournaments on RushLine Ratings.',
          canonicalPath: `/events/${params.slug || ''}`,
          robots: 'noindex',
          jsonLd: null,
        };
      }
      const evSlug = getEventSlug(matchedEvent);
      const expired = isEventExpired(matchedEvent);
      const st = findStateByCode(matchedEvent.state);
      const catSlug = inferCategorySlug(matchedEvent);
      const matchedCatHub = EVENT_CATEGORY_HUBS.find((c) => c.categorySlug === catSlug);
      const breadcrumbNode = buildBreadcrumbJsonLd([
        { name: 'Home', url: '/' },
        { name: 'Events', url: '/events' },
        ...(st
          ? [{ name: st.stateName, url: `/events/state/${st.stateSlug}` }]
          : matchedCatHub
          ? [{ name: matchedCatHub.shortLabel, url: `/events/${matchedCatHub.slug}` }]
          : []),
        { name: matchedEvent.title || 'Girls Flag Football Event', url: `/events/${evSlug}` },
      ]);
      return {
        title: `${matchedEvent.title}${st ? ` (${st.stateCode})` : ''} | RushLine Ratings`,
        description: expired
          ? `${matchedEvent.title} has completed. Browse upcoming girls flag football events in ${st ? st.stateName : 'your region'} on RushLine Ratings.`
          : `${matchedEvent.title} on ${matchedEvent.date || 'Upcoming Date'} in ${matchedEvent.city || ''}, ${matchedEvent.state || ''}. Verified registration details and recruiting context on RushLine Ratings.`,
        canonicalPath: `/events/${evSlug}`,
        robots: expired ? 'noindex' : undefined,
        jsonLd: expired
          ? null
          : combineJsonLdGraph([buildSportsEventJsonLd(matchedEvent, evSlug), breadcrumbNode]),
      };
    }

    if (mode === 'category' && categoryHub) {
      const summary = buildEventSummaryText({
        scopeLabel: categoryHub.shortLabel,
        upcomingEvents: upcomingFilteredEvents,
      });
      return {
        title: `${categoryHub.label} — Girls Flag Football | RushLine Ratings`,
        description: summary,
        canonicalPath: `/events/${categoryHub.slug}`,
        jsonLd: combineJsonLdGraph([
          buildItemListJsonLd({
            name: categoryHub.label,
            urlPath: `/events/${categoryHub.slug}`,
            description: summary,
            items: upcomingFilteredEvents.map((ev) => ({
              name: ev.title,
              url: `/events/${getEventSlug(ev)}`,
            })),
          }),
          buildBreadcrumbJsonLd([
            { name: 'Home', url: '/' },
            { name: 'Events', url: '/events' },
            { name: categoryHub.shortLabel, url: `/events/${categoryHub.slug}` },
          ]),
        ]),
      };
    }

    if (mode === 'state' && liveStateRecord) {
      const summary = buildEventSummaryText({
        scopeLabel: liveStateRecord.stateName,
        upcomingEvents: upcomingFilteredEvents,
        stateRecord: liveStateRecord,
      });
      return {
        title: `${liveStateRecord.stateName} Girls Flag Football Events, Camps & Combines | RushLine Ratings`,
        description: summary,
        canonicalPath: `/events/state/${liveStateRecord.stateSlug}`,
        jsonLd: combineJsonLdGraph([
          buildItemListJsonLd({
            name: `${liveStateRecord.stateName} Girls Flag Football Events`,
            urlPath: `/events/state/${liveStateRecord.stateSlug}`,
            description: summary,
            items: upcomingFilteredEvents.map((ev) => ({
              name: ev.title,
              url: `/events/${getEventSlug(ev)}`,
            })),
          }),
          buildBreadcrumbJsonLd([
            { name: 'Home', url: '/' },
            { name: 'Events', url: '/events' },
            { name: liveStateRecord.stateName, url: `/events/state/${liveStateRecord.stateSlug}` },
          ]),
        ]),
      };
    }

    return {
      title: 'Girls Flag Football Events | RushLine Ratings',
      description: 'Verified girls flag football camps, combines, and tournaments.',
      canonicalPath: '/events',
    };
  }, [mode, matchedEvent, categoryHub, liveStateRecord, upcomingFilteredEvents, params.slug]);

  usePageMeta(pageMeta);

  // EVENT DETAIL VIEW (/events/:slug)
  if (mode === 'detail') {
    if (!matchedEvent) {
      return (
        <div className="min-h-screen bg-white text-[#0A192F] py-20">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 text-center space-y-5">
            <h1 className="text-3xl font-bold uppercase font-display">Event Not Found</h1>
            <p className="text-sm sm:text-base text-[#475569]">
              That event link could not be matched. Explore upcoming verified combines, college ID camps, and tournaments below.
            </p>
            <Link
              to="/events"
              className="min-h-[46px] px-6 py-3 rounded-xl bg-[#00E5FF] text-[#0A192F] text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2"
            >
              Browse Upcoming Events <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      );
    }

    const expired = isEventExpired(matchedEvent);
    const eventState = findStateByCode(matchedEvent.state);
    const regUrl = safeHttpUrl(matchedEvent.registrationUrl);

    return (
      <div className="min-h-screen w-full max-w-full overflow-x-clip bg-white text-[#0A192F] pb-24">
        {/* SINGLE MIDNIGHT NAVY HERO */}
        <section className="w-full bg-[#0A192F] text-white border-b border-[#132F4C] py-16 md:py-24">
          <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <Link
                to="/events"
                className="inline-flex items-center gap-2 text-sm font-semibold text-[#B8C4D0] hover:text-[#00E5FF] transition-colors"
              >
                <ArrowLeft size={16} aria-hidden="true" /> All Upcoming Events
              </Link>
              <span
                data-testid="last-updated-badge"
                className="inline-flex items-center px-3 py-1 rounded-full bg-[#132F4C] border border-slate-700/60 text-xs font-semibold text-[#B8C4D0] font-metric tabular-nums"
              >
                Last Updated: {formatLastUpdatedDate(matchedEvent.lastUpdated || matchedEvent.updatedAt)}
              </span>
            </div>

            {expired && (
              <div
                data-testid="expired-event-banner"
                role="status"
                className="mb-6 bg-amber-500/15 border border-amber-400/50 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3">
                  <AlertCircle size={20} className="text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="text-base font-bold text-white">
                      Event Completed — See Upcoming Events in {eventState ? eventState.stateName : 'Your Area'}
                    </p>
                    <p className="text-sm text-[#B8C4D0] mt-1">
                      This event date has already passed and is excluded from search indexing.
                    </p>
                  </div>
                </div>
                <Link
                  to={eventState ? `/events/state/${eventState.stateSlug}` : '/events'}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-sm font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 shrink-0"
                >
                  See Upcoming Events in {eventState ? eventState.stateName : 'All States'} <ArrowRight size={15} />
                </Link>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 mb-3">
              <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
                {matchedEvent.division || 'Girls Flag Football Event'}
              </span>
              {matchedEvent.isRushLineVerified && (
                <span className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/40 px-2.5 py-0.5 rounded-full">
                  <ShieldCheck size={13} aria-hidden="true" /> RushLine Verified
                </span>
              )}
            </div>

            <h1 className="text-3xl sm:text-5xl font-bold uppercase tracking-tight text-white font-display leading-tight max-w-4xl">
              {matchedEvent.title}
            </h1>

            <div className="mt-5 flex flex-wrap items-center gap-6 text-sm sm:text-base text-[#B8C4D0]">
              {matchedEvent.date && (
                <span className="inline-flex items-center gap-2 font-metric tabular-nums">
                  <Calendar size={16} className="text-[#00E5FF]" aria-hidden="true" />
                  {matchedEvent.date}
                  {matchedEvent.endDate && matchedEvent.endDate !== matchedEvent.date
                    ? ` – ${matchedEvent.endDate}`
                    : ''}
                </span>
              )}
              {(matchedEvent.city || matchedEvent.state) && (
                <span className="inline-flex items-center gap-2">
                  <MapPin size={16} className="text-[#00E5FF]" aria-hidden="true" />
                  {[matchedEvent.city, matchedEvent.state].filter(Boolean).join(', ')}
                </span>
              )}
            </div>

            {!expired && regUrl && (
              <div className="mt-8 flex flex-wrap gap-4">
                <a
                  href={regUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[48px] px-7 py-3 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2 transition-colors"
                >
                  Official Registration <ExternalLink size={15} aria-hidden="true" />
                </a>
                {eventState && (
                  <Link
                    to={`/colleges/state/${eventState.stateSlug}`}
                    className="min-h-[48px] px-6 py-3 rounded-xl bg-[#132F4C] hover:bg-[#132F4C]/80 border border-slate-700/60 text-white text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2 transition-colors"
                  >
                    <Building2 size={15} aria-hidden="true" /> {eventState.stateName} College Programs
                  </Link>
                )}
              </div>
            )}
          </div>
        </section>

        <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16 space-y-10">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-6">
              <div className="text-xs font-bold uppercase tracking-wider text-[#475569]">Host</div>
              <div className="text-base font-bold text-[#0A192F] mt-1.5">{matchedEvent.host || 'Verified Host'}</div>
            </div>
            <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-6">
              <div className="text-xs font-bold uppercase tracking-wider text-[#475569]">Grades</div>
              <div className="text-base font-bold text-[#0A192F] mt-1.5">{matchedEvent.grades || 'Grades 9–12'}</div>
            </div>
            <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-6">
              <div className="text-xs font-bold uppercase tracking-wider text-[#475569]">Format</div>
              <div className="text-base font-bold text-[#0A192F] font-metric mt-1.5">{matchedEvent.format || '7v7'}</div>
            </div>
            <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-6">
              <div className="text-xs font-bold uppercase tracking-wider text-[#475569]">Registration Fee</div>
              <div className="text-base font-bold text-[#0A192F] font-metric tabular-nums mt-1.5">
                {matchedEvent.cost || 'See official link'}
              </div>
            </div>
          </div>

          <div
            data-testid="pseo-conversion-cta"
            className="bg-[#0A192F] text-white rounded-2xl border border-[#132F4C] p-6 md:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
          >
            <div className="max-w-2xl">
              <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
                Before You Step On The Turf
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-white font-display mt-1.5">
                Build Your Free Verified Athlete Profile
              </h2>
              <p className="text-sm sm:text-[15px] text-[#B8C4D0] mt-2 leading-relaxed">
                Have your QR code, GPA, highlight film, and verified RushLine Score ready so college coaches evaluating at this event can pull up your full profile immediately.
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

  // CATEGORY & STATE HUBS
  const heading =
    mode === 'category' && categoryHub
      ? categoryHub.label
      : mode === 'state' && liveStateRecord
      ? `${liveStateRecord.stateName} Girls Flag Football Events`
      : 'Girls Flag Football Events';

  const summaryText = buildEventSummaryText({
    scopeLabel:
      mode === 'category' && categoryHub
        ? categoryHub.shortLabel
        : liveStateRecord?.stateName || 'National',
    upcomingEvents: upcomingFilteredEvents,
    stateRecord: liveStateRecord,
  });

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-white text-[#0A192F] pb-24">
      {/* SINGLE MIDNIGHT NAVY HERO */}
      <section className="w-full bg-[#0A192F] text-white border-b border-[#132F4C] py-16 md:py-24">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <Link
              to="/events"
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#B8C4D0] hover:text-[#00E5FF] transition-colors"
            >
              <ArrowLeft size={16} aria-hidden="true" /> All Upcoming Events
            </Link>
            <span
              data-testid="last-updated-badge"
              className="inline-flex items-center px-3 py-1 rounded-full bg-[#132F4C] border border-slate-700/60 text-xs font-semibold text-[#B8C4D0] font-metric tabular-nums"
            >
              Last Updated: {SANCTIONING_LAST_UPDATED}
            </span>
          </div>

          <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
            {mode === 'state' && liveStateRecord
              ? `${liveStateRecord.region} Events Calendar`
              : 'Verified Events Hub'}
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

          <div className="mt-8 flex flex-wrap items-center gap-3">
            {EVENT_CATEGORY_HUBS.map((hub) => (
              <Link
                key={hub.slug}
                to={`/events/${hub.slug}`}
                className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider inline-flex items-center border transition-colors ${
                  mode === 'category' && categoryHub?.slug === hub.slug
                    ? 'bg-[#00E5FF] text-[#0A192F] border-[#00E5FF]'
                    : 'bg-[#132F4C] text-white border-slate-700/60 hover:border-[#00E5FF]'
                }`}
              >
                {hub.shortLabel}
              </Link>
            ))}

            {mode === 'state' && liveStateRecord && (
              <Link
                to={`/colleges/state/${liveStateRecord.stateSlug}`}
                data-testid="crosslink-state-colleges"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors"
              >
                <Building2 size={14} aria-hidden="true" /> {liveStateRecord.stateName} Colleges
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* UPCOMING EVENTS OR NEARBY REGIONAL FALLBACK */}
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-16 md:py-20">
        {upcomingFilteredEvents.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
            {upcomingFilteredEvents.map((ev) => (
              <div key={ev.id || getEventSlug(ev)} className="flex flex-col gap-2">
                <EventCard event={ev} />
                <Link
                  to={`/events/${getEventSlug(ev)}`}
                  className="text-xs font-bold uppercase tracking-wider text-[#007A99] hover:text-[#0A192F] inline-flex items-center gap-1 px-1"
                >
                  View Full Event Details <ArrowRight size={13} aria-hidden="true" />
                </Link>
              </div>
            ))}
          </div>
        ) : (
          <div data-testid="nearby-regional-events" className="space-y-10">
            <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-6 md:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="max-w-2xl">
                <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#007A99]">
                  0 Upcoming In-State Listings
                </span>
                <h2 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-[#0A192F] font-display mt-1.5">
                  Nearby Regional Events{nearbyRegional?.region ? ` (${nearbyRegional.region})` : ''}
                </h2>
                <p className="text-sm sm:text-[15px] text-[#475569] mt-2 leading-relaxed">
                  Hosting a college ID camp, combine, or girls flag football tournament in{' '}
                  {liveStateRecord ? liveStateRecord.stateName : 'this category'}? Submit it for free review so local families and coaches can register.
                </p>
              </div>
              <Link
                to="/events"
                data-testid="submit-event-cta"
                className="min-h-[48px] px-6 py-3 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-sm font-bold uppercase tracking-wider inline-flex items-center gap-2 shrink-0"
              >
                <Plus size={16} aria-hidden="true" /> Submit an Event
              </Link>
            </div>

            {nearbyRegional?.events?.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
                {nearbyRegional.events.map((ev) => (
                  <div key={ev.id || getEventSlug(ev)} className="flex flex-col gap-2">
                    <EventCard event={ev} />
                    <Link
                      to={`/events/${getEventSlug(ev)}`}
                      className="text-xs font-bold uppercase tracking-wider text-[#007A99] hover:text-[#0A192F] inline-flex items-center gap-1 px-1"
                    >
                      View Full Event Details <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* CONTEXTUAL FREE-PROFILE SIGN-UP CTA */}
        <div
          data-testid="pseo-conversion-cta"
          className="mt-14 bg-[#0A192F] text-white rounded-2xl border border-[#132F4C] p-6 md:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
        >
          <div className="max-w-2xl">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
              Free Athlete Recruiting Profile
            </span>
            <h3 className="text-2xl sm:text-3xl font-bold uppercase tracking-tight text-white font-display mt-1.5">
              Turn Event Reps Into Verified Recruiting Proof
            </h3>
            <p className="text-sm sm:text-[15px] text-[#B8C4D0] mt-2 leading-relaxed">
              Create your free RushLine profile before camp season so college coaches can review your laser-timed speed, GPA, and game film in one spot.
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
