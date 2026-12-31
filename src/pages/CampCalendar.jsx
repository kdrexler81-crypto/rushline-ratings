// src/pages/CampCalendar.jsx
// Unified /events Hub — merges College ID Camps, Combines & Showcases, and Tournaments
// with 3-Tier EventCard visuals, broken-link reporting, and free event/tournament intake.

import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { collection, query, orderBy, onSnapshot, addDoc, doc, updateDoc } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import {
  Calendar,
  Search,
  Plus,
  X,
  CheckCircle2,
  Upload,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useColleges } from '../hooks/useColleges';
import { useCollegeCount } from '../hooks/useCollegeCount';
import { usePageMeta } from '../hooks/usePageMeta';
import { getSeoForPath } from '../config/seo';
import {
  EVENT_CATEGORY_HUBS,
  buildItemListJsonLd,
  getEventSlug,
  findStateByCode,
  getNearbyRegionalEvents,
} from '../utils/pseo';
import { safeHttpUrl } from '../utils/safeUrl';
import { EventCard } from '../components/EventCard';
import { EventFilmBanner } from '../components/showcase/EventFilmBanner';
import {
  EVENT_CATEGORY_PILLS,
  EVENT_REGIONS,
  DATE_RANGE_OPTIONS,
  FORMAT_FILTER_OPTIONS,
  EVENT_DIVISION_OPTIONS,
  EVENT_STATUS_OPTIONS,
  getRegionForState,
  matchesDateRange,
  normalizeEventRecord,
  isDnaOwnedEvent,
  compareEventsOfficialFirst,
  eventToFormValues,
  buildAdminEventUpdatePayload,
} from '../utils/eventsHub';

const ALLOWED_MEDIA_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_MEDIA_BYTES = 2 * 1024 * 1024; // 2MB hard cap matching storage.rules

const PUBLIC_DIVISION_OPTIONS = [
  'NCAA DI',
  'NCAA DII',
  'NCAA DIII',
  'NAIA',
  'NJCAA',
  'Open / Club',
  'Showcase',
];

const EMPTY_FORM = {
  title: '',
  categorySlug: 'college_id_camp',
  host: '',
  collegeId: '',
  date: '',
  endDate: '',
  city: '',
  state: '',
  format: '7v7',
  division: 'NCAA DI',
  grades: 'Grades 9-12',
  cost: '',
  registrationUrl: '',
  status: 'active',
  isVerified: false,
  bannerUrl: '',
  logoUrl: '',
  ogImageUrl: '',
  contactEmail: '',
  mediaKind: 'banner', // 'banner' | 'logo'
};

export const CampCalendar = () => {
  const { app, db, storage, appId, isFirebaseActive, authUser, authRole, players, playerPiiById, familyData } = useApp();
  const { colleges } = useColleges(db, appId, isFirebaseActive);
  const { collegeCountLabel } = useCollegeCount(colleges.length);
  const isAdmin = authRole === 'admin';

  // Resolve logged-in athlete's home state for "My State" default quick filter
  const activeUid = authUser?.uid || familyData?.uid || null;
  const linkedPlayer = useMemo(() => {
    if (!['parent', 'athlete'].includes(authRole) || !Array.isArray(players)) return null;
    const matched =
      players.find(
        (p) =>
          (activeUid && (p.ownerUid === activeUid || p.athleteUid === activeUid || p.guardianUid === activeUid)) ||
          (familyData?.athleteId && p.id === familyData.athleteId) ||
          Boolean(playerPiiById?.[p.id])
      ) || null;
    if (!matched) return null;
    const pii = playerPiiById?.[matched.id];
    return pii ? { ...matched, ...pii } : matched;
  }, [authRole, players, activeUid, familyData?.athleteId, playerPiiById]);

  const athleteStateCode = (linkedPlayer?.state || '').trim().toUpperCase();
  const athleteStateName = findStateByCode(athleteStateCode)?.stateName || athleteStateCode;
  const athleteRegion = getRegionForState(athleteStateCode);
  const activeNearbyRegion =
    athleteRegion && athleteRegion !== 'Other' ? athleteRegion : 'Northeast';

  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  // Unified filters
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLocation, setSelectedLocation] = useState('All'); // 'All' | 'region:Northeast' | 'NJ'
  const [quickScopeTouched, setQuickScopeTouched] = useState(false);
  const [selectedDateRange, setSelectedDateRange] = useState('all');
  const [selectedFormat, setSelectedFormat] = useState('All');
  const [verifiedOnly, setVerifiedOnly] = useState(false);

  // Auto-select "My State" when the logged-in athlete has a state on file
  useEffect(() => {
    if (authRole === 'athlete' && athleteStateCode && !quickScopeTouched) {
      setSelectedLocation(athleteStateCode);
    }
  }, [authRole, athleteStateCode, quickScopeTouched]);

  // One-click Broken Link Report state
  const [reportingIds, setReportingIds] = useState({});
  const [reportedIds, setReportedIds] = useState({});
  const [reportBanner, setReportBanner] = useState('');
  const [adminEditBanner, setAdminEditBanner] = useState('');

  // Submit / Admin-Edit Event Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [mediaFile, setMediaFile] = useState(null);
  const [mediaError, setMediaError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedOk, setSubmittedOk] = useState(false);
  const [formError, setFormError] = useState('');

  // 1. Subscribe to live unified events collection (`camps`)
  useEffect(() => {
    if (!isFirebaseActive || !db) {
      setLoading(false);
      return;
    }
    const q = query(
      collection(db, 'artifacts', appId, 'public', 'data', 'camps'),
      orderBy('date', 'asc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = [];
        snap.forEach((docSnap) =>
          list.push(normalizeEventRecord({ id: docSnap.id, ...docSnap.data() }))
        );
        setEvents(list);
        setLoading(false);
      },
      (err) => {
        console.error('Events read error:', err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [db, appId, isFirebaseActive]);

  // Escape key closes submit modal
  useEffect(() => {
    if (!isModalOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setIsModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isModalOpen]);

  // 2. Auto-hide past & archived events & sort (official DNA/RushLine events pinned first, then verified, then soonest date)
  const todayStr = new Date().toISOString().split('T')[0];

  const upcomingEvents = useMemo(() => {
    return events
      .filter((ev) => {
        if (String(ev.status || '').trim().toLowerCase() === 'archived') return false;
        const cutoff = ev.endDate || ev.date;
        return !cutoff || cutoff >= todayStr;
      })
      .sort(compareEventsOfficialFirst);
  }, [events, todayStr]);

  const eventsSeo = useMemo(() => {
    const base = getSeoForPath('/events');
    const itemList = buildItemListJsonLd({
      name: 'Upcoming Girls Flag Football Events, Camps & Combines',
      urlPath: '/events',
      description: base.description,
      items: upcomingEvents.slice(0, 50).map((ev) => ({
        name: ev.title,
        url: `/events/${getEventSlug(ev)}`,
      })),
    });
    const { '@context': _c1, ...collectionPageNode } = base.jsonLd || {};
    const { '@context': _c2, ...itemListNode } = itemList;
    void _c1;
    void _c2;
    return {
      ...base,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [collectionPageNode, itemListNode],
      },
    };
  }, [upcomingEvents]);
  usePageMeta(eventsSeo);

  const availableStates = useMemo(() => {
    const set = new Set(upcomingEvents.map((e) => e.state).filter(Boolean));
    return Array.from(set).sort();
  }, [upcomingEvents]);

  const filteredEvents = useMemo(() => {
    return upcomingEvents.filter((ev) => {
      if (selectedCategory !== 'all' && ev.categorySlug !== selectedCategory) {
        return false;
      }
      if (verifiedOnly && !ev.isRushLineVerified) {
        return false;
      }
      if (selectedFormat !== 'All') {
        const fmt = String(ev.format || '').toLowerCase();
        if (!fmt.includes(selectedFormat.toLowerCase())) {
          return false;
        }
      }
      if (selectedLocation !== 'All') {
        if (selectedLocation.startsWith('region:')) {
          const targetRegion = selectedLocation.slice('region:'.length);
          if (getRegionForState(ev.state) !== targetRegion) return false;
        } else if (ev.state !== selectedLocation) {
          return false;
        }
      }
      if (!matchesDateRange(ev.date, selectedDateRange, todayStr)) {
        return false;
      }
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const hay = `${ev.title || ''} ${ev.host || ''} ${ev.city || ''} ${ev.state || ''} ${
          ev.division || ''
        } ${ev.categorySlug || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    upcomingEvents,
    selectedCategory,
    verifiedOnly,
    selectedFormat,
    selectedLocation,
    selectedDateRange,
    todayStr,
    searchTerm,
  ]);

  const sortedColleges = useMemo(() => {
    return [...colleges].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [colleges]);

  // 3. One-click "Report Broken Link" -> writes to artifacts/{appId}/public/data/eventLinkReports
  const handleReportBrokenLink = async (event) => {
    if (!event?.id || reportingIds[event.id] || reportedIds[event.id]) return;
    if (!db || !isFirebaseActive) {
      setReportBanner('Unable to submit link report while offline.');
      return;
    }

    setReportingIds((prev) => ({ ...prev, [event.id]: true }));
    setReportBanner('');
    try {
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'eventLinkReports'), {
        eventId: String(event.id).slice(0, 128),
        eventTitle: String(event.title || 'Untitled Event').trim().slice(0, 200),
        reportedUrl: String(event.registrationUrl || '').trim().slice(0, 500),
        reason: 'broken_registration_link',
        status: 'open',
        createdAt: Date.now(),
      });
      setReportedIds((prev) => ({ ...prev, [event.id]: true }));
    } catch (err) {
      console.error('Broken link report failed:', err);
      setReportBanner('Could not submit broken link report right now. Please try again.');
    } finally {
      setReportingIds((prev) => ({ ...prev, [event.id]: false }));
    }
  };

  // 4. Optional media file selection (PNG/JPEG/WEBP, <= 2MB)
  const handleMediaFileChange = (e) => {
    const file = e.target.files?.[0] || null;
    setMediaError('');
    if (!file) {
      setMediaFile(null);
      return;
    }
    if (!ALLOWED_MEDIA_TYPES.has(file.type)) {
      setMediaError('Please upload a PNG, JPEG, or WebP image.');
      setMediaFile(null);
      return;
    }
    if (file.size > MAX_MEDIA_BYTES) {
      setMediaError('Image must be 2 MB or smaller.');
      setMediaFile(null);
      return;
    }
    setMediaFile(file);
  };

  // 5. Open Submit or Admin-Edit Modal
  const openSubmitModal = () => {
    setEditingEvent(null);
    setForm(EMPTY_FORM);
    setSubmittedOk(false);
    setFormError('');
    setMediaError('');
    setMediaFile(null);
    setIsModalOpen(true);
  };

  const openEditModal = (ev) => {
    if (!isAdmin || !ev?.id) return;
    setEditingEvent(ev);
    setForm(eventToFormValues(ev));
    setSubmittedOk(false);
    setFormError('');
    setMediaError('');
    setMediaFile(null);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingEvent(null);
  };

  // 6. Submit new Event / Tournament (pendingEvents) OR Admin in-place update (camps/{id})
  const handleSubmitEvent = async (e) => {
    e.preventDefault();
    setFormError('');

    const isEditMode = Boolean(editingEvent && isAdmin);

    if (mediaError) {
      setFormError(mediaError);
      return;
    }
    if (!db || !isFirebaseActive) {
      setFormError('Submission is temporarily unavailable offline.');
      return;
    }

    if (isEditMode) {
      if (!form.title.trim() || !form.host.trim() || !form.date) {
        setFormError('Please enter Event Title, Host/Organization, and Start Date.');
        return;
      }
    } else {
      const cleanRegUrl = safeHttpUrl(form.registrationUrl.trim());
      if (!form.title.trim() || !form.host.trim() || !form.date || !cleanRegUrl) {
        setFormError(
          'Please enter Event Title, Host/Organization, Date, and a valid https:// Registration URL.'
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      let uploadedMediaUrl = '';
      if (mediaFile && storage) {
        const ext =
          mediaFile.type === 'image/png'
            ? 'png'
            : mediaFile.type === 'image/webp'
            ? 'webp'
            : 'jpg';
        const safeSlug = form.title
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 32) || 'event';
        const fileName = `${Date.now()}_${safeSlug}.${ext}`;
        const fileRef = storageRef(storage, `event-media/${fileName}`);
        await uploadBytes(fileRef, mediaFile, { contentType: mediaFile.type });
        uploadedMediaUrl = await getDownloadURL(fileRef);
      }

      if (isEditMode) {
        const { payload, error: buildError } = buildAdminEventUpdatePayload(form, {
          uploadedMediaUrl,
          mediaKind: form.mediaKind,
        });
        if (buildError) {
          setFormError(buildError);
          setSubmitting(false);
          return;
        }

        await updateDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'camps', editingEvent.id),
          payload
        );

        if (app) {
          try {
            const hookFn = httpsCallable(getFunctions(app), 'adminTriggerEventDeployHook');
            await hookFn({ appId, eventId: editingEvent.id, reason: 'admin_event_updated' });
          } catch (hookErr) {
            console.warn('Deploy hook skipped or unavailable:', hookErr?.message || hookErr);
          }
        }

        setAdminEditBanner(`Saved changes to "${payload.title}".`);
        setEditingEvent(null);
        setForm(EMPTY_FORM);
        setMediaFile(null);
        setIsModalOpen(false);
        return;
      }

      const cleanRegUrl = safeHttpUrl(form.registrationUrl.trim());
      const payload = {
        title: form.title.trim().slice(0, 200),
        categorySlug: form.categorySlug,
        host: form.host.trim().slice(0, 200),
        date: form.date,
        city: form.city.trim().slice(0, 100),
        state: form.state.trim().toUpperCase().slice(0, 2),
        format: form.format,
        division: form.division,
        grades: (form.grades.trim() || 'Grades 9-12').slice(0, 100),
        cost: (form.cost.trim() || 'See Link').slice(0, 100),
        registrationUrl: cleanRegUrl.slice(0, 500),
        contactEmail: form.contactEmail.trim().slice(0, 254),
        source: 'director_submission',
        status: 'pending',
        isDnaFeatured: false,
        isRushLineVerified: false,
        createdAt: Date.now(),
      };

      if (form.endDate) payload.endDate = form.endDate;
      if (form.collegeId) payload.collegeId = form.collegeId.slice(0, 128);
      if (uploadedMediaUrl) {
        if (form.mediaKind === 'logo') {
          payload.logoUrl = uploadedMediaUrl;
        } else {
          payload.bannerUrl = uploadedMediaUrl;
        }
      }

      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'pendingEvents'), payload);
      setSubmittedOk(true);
      setForm(EMPTY_FORM);
      setMediaFile(null);
    } catch (err) {
      console.error(isEditMode ? 'Update event error:' : 'Submit event error:', err);
      setFormError(
        isEditMode
          ? 'Could not save event changes. Please verify your admin session and try again.'
          : 'Could not submit event right now. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const resetAllFilters = () => {
    setQuickScopeTouched(true);
    setSelectedCategory('all');
    setSearchTerm('');
    setSelectedLocation('All');
    setSelectedDateRange('all');
    setSelectedFormat('All');
    setVerifiedOnly(false);
  };

  const quickScope =
    selectedLocation === 'All'
      ? 'all'
      : athleteStateCode && selectedLocation === athleteStateCode
      ? 'my_state'
      : selectedLocation === `region:${activeNearbyRegion}`
      ? 'nearby_region'
      : 'custom';

  const nearbyRegionalFallback = useMemo(() => {
    if (filteredEvents.length > 0 || !selectedLocation || selectedLocation === 'All' || selectedLocation.startsWith('region:')) {
      return null;
    }
    return getNearbyRegionalEvents(upcomingEvents, selectedLocation);
  }, [filteredEvents.length, selectedLocation, upcomingEvents]);

  const hasActiveFilters =
    selectedCategory !== 'all' ||
    Boolean(searchTerm.trim()) ||
    selectedLocation !== 'All' ||
    selectedDateRange !== 'all' ||
    selectedFormat !== 'All' ||
    verifiedOnly;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#F8FAFC] text-[#0A192F] pb-24 animate-in fade-in">
      {/* FULL-BLEED MIDNIGHT NAVY HERO BAND */}
      <section className="bg-[#0A192F] text-white border-b border-[#132F4C] py-16 md:py-24">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl min-w-0">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF] block">
              National Girls Flag Football Calendar
            </span>
            <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold uppercase tracking-tight text-white font-display mt-2 leading-[1.04]">
              Events, Camps &amp; Tournaments
            </h1>
            <p className="text-[15px] sm:text-base text-[#B8C4D0] mt-3 leading-relaxed">
              Verified college ID camps, national combines, showcases, and 5v5 / 7v7 tournaments in one directory. Past dates clear automatically.
            </p>
          </div>

          <button
            type="button"
            data-testid="submit-event-open-btn"
            onClick={openSubmitModal}
            className="self-start lg:self-auto min-h-[48px] inline-flex items-center gap-2 px-6 py-3.5 rounded-xl text-sm font-bold uppercase tracking-wider text-[#0A192F] bg-[#00E5FF] hover:bg-[#33ECFF] shadow-md transition-colors"
          >
            <Plus size={16} /> Submit an Event / Tournament
          </button>
        </div>
      </section>

      {/* UNIFIED FILTER BAR & EVENTS GRID */}
      <div id="events-directory" className="max-w-[1600px] mx-auto px-4 sm:px-6 -mt-8 relative z-10">
        <div className="bg-white border border-slate-200/80 rounded-2xl p-6 md:p-8 shadow-sm space-y-5">
          {/* 3-BUTTON QUICK FILTER PILL BAR: MY STATE / NEARBY REGION / ALL SCHOOLS & EVENTS */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200/80">
            <div
              data-testid="events-quick-filter-bar"
              role="group"
              aria-label="Quick location filter"
              className="flex flex-wrap items-center gap-2"
            >
              <button
                type="button"
                data-testid="events-quick-my-state"
                disabled={!athleteStateCode}
                title={
                  athleteStateCode
                    ? `Show events in ${athleteStateName}`
                    : 'Sign in with a state on your profile to filter by My State'
                }
                aria-pressed={quickScope === 'my_state'}
                onClick={() => {
                  if (!athleteStateCode) return;
                  setQuickScopeTouched(true);
                  setSelectedLocation(athleteStateCode);
                }}
                className={`min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-full text-xs sm:text-sm font-bold uppercase tracking-wider border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${
                  quickScope === 'my_state'
                    ? 'bg-[#0A192F] text-[#00E5FF] border-[#00E5FF] shadow-xs'
                    : 'bg-[#F8FAFC] text-[#0A192F] border-slate-200/80 hover:border-[#007A99] disabled:opacity-55 disabled:cursor-not-allowed'
                }`}
              >
                My State{athleteStateName ? ` (${athleteStateName})` : ''}
              </button>

              <button
                type="button"
                data-testid="events-quick-nearby-region"
                aria-pressed={quickScope === 'nearby_region'}
                onClick={() => {
                  setQuickScopeTouched(true);
                  setSelectedLocation(`region:${activeNearbyRegion}`);
                }}
                className={`min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-full text-xs sm:text-sm font-bold uppercase tracking-wider border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${
                  quickScope === 'nearby_region'
                    ? 'bg-[#0A192F] text-[#00E5FF] border-[#00E5FF] shadow-xs'
                    : 'bg-[#F8FAFC] text-[#0A192F] border-slate-200/80 hover:border-[#007A99]'
                }`}
              >
                Nearby Region{athleteStateCode ? ` (${activeNearbyRegion})` : ''}
              </button>

              <button
                type="button"
                data-testid="events-quick-all"
                aria-pressed={quickScope === 'all'}
                onClick={() => {
                  setQuickScopeTouched(true);
                  setSelectedLocation('All');
                }}
                className={`min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-full text-xs sm:text-sm font-bold uppercase tracking-wider border transition-colors font-metric tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${
                  quickScope === 'all'
                    ? 'bg-[#0A192F] text-[#00E5FF] border-[#00E5FF] shadow-xs'
                    : 'bg-[#F8FAFC] text-[#0A192F] border-slate-200/80 hover:border-[#007A99]'
                }`}
              >
                All Schools ({collegeCountLabel})
              </button>
            </div>

            {!athleteStateCode && (
              <span className="text-xs font-medium text-[#475569]">
                Showing all nationwide events — sign in to default to your state.
              </span>
            )}
          </div>

          {/* Row 1: Category Pills + RushLine Verified Toggle */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div
              data-testid="events-category-pills"
              className="flex flex-wrap items-center gap-2"
              role="tablist"
              aria-label="Event categories"
            >
              {EVENT_CATEGORY_PILLS.map((pill) => {
                const active = selectedCategory === pill.slug;
                return (
                  <button
                    key={pill.slug}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`category-pill-${pill.slug}`}
                    onClick={() => setSelectedCategory(pill.slug)}
                    className={`min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-full text-sm font-bold uppercase tracking-wider border transition-colors ${
                      active
                        ? 'bg-[#0A192F] text-white border-[#0A192F] shadow-2xs'
                        : 'bg-[#F8FAFC] text-[#0A192F] border-slate-200/80 hover:bg-slate-100'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={verifiedOnly}
              data-testid="rushline-verified-toggle"
              onClick={() => setVerifiedOnly((v) => !v)}
              className={`min-h-[44px] sm:min-h-[40px] self-start md:self-auto px-4 py-2 rounded-full text-sm font-bold uppercase tracking-wider border inline-flex items-center gap-2 transition-colors shrink-0 ${
                verifiedOnly
                  ? 'bg-[#0A192F] text-[#00E5FF] border-[#00E5FF]/60 shadow-2xs'
                  : 'bg-white text-[#0A192F] border-slate-200/80 hover:bg-[#F8FAFC]'
              }`}
            >
              <ShieldCheck size={15} className={verifiedOnly ? 'text-[#00E5FF]' : 'text-[#007A99]'} />
              RushLine Verified Only
            </button>
          </div>

          {/* Row 2: Search + State/Region + Date Range + Format */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4">
            <div className="relative sm:col-span-2 lg:col-span-5">
              <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                aria-label="Search events"
                placeholder="Search school, event, tournament, or city..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full min-h-[44px] bg-[#F8FAFC] border border-slate-200/80 rounded-xl pl-11 pr-4 py-2.5 text-base sm:text-sm font-medium text-[#0A192F] focus:bg-white focus:outline-none focus:border-[#007A99]"
              />
            </div>

            <select
              aria-label="Filter by state or region"
              data-testid="events-location-filter"
              value={selectedLocation}
              onChange={(e) => {
                setQuickScopeTouched(true);
                setSelectedLocation(e.target.value);
              }}
              className="lg:col-span-3 min-h-[44px] bg-[#F8FAFC] border border-slate-200/80 rounded-xl px-4 py-2.5 text-base sm:text-sm font-semibold text-[#0A192F] focus:bg-white focus:outline-none focus:border-[#007A99]"
            >
              <option value="All">All States &amp; Regions</option>
              <optgroup label="Regions">
                {Object.keys(EVENT_REGIONS).map((region) => (
                  <option key={region} value={`region:${region}`}>
                    {region} Region
                  </option>
                ))}
              </optgroup>
              {availableStates.length > 0 && (
                <optgroup label="States">
                  {availableStates.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            <select
              aria-label="Filter by date range"
              data-testid="events-date-filter"
              value={selectedDateRange}
              onChange={(e) => setSelectedDateRange(e.target.value)}
              className="lg:col-span-2 min-h-[44px] bg-[#F8FAFC] border border-slate-200/80 rounded-xl px-4 py-2.5 text-base sm:text-sm font-semibold text-[#0A192F] focus:bg-white focus:outline-none focus:border-[#007A99]"
            >
              {DATE_RANGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by format"
              data-testid="events-format-filter"
              value={selectedFormat}
              onChange={(e) => setSelectedFormat(e.target.value)}
              className="lg:col-span-2 min-h-[44px] bg-[#F8FAFC] border border-slate-200/80 rounded-xl px-4 py-2.5 text-base sm:text-sm font-semibold text-[#0A192F] focus:bg-white focus:outline-none focus:border-[#007A99]"
            >
              {FORMAT_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* RESULTS COUNT & CLEAR */}
        <div className="flex flex-wrap items-center justify-between gap-3 mt-6 mb-6">
          <p className="text-sm font-semibold text-[#475569]">
            Showing <span className="font-metric font-bold text-[#0A192F] tabular-nums">{filteredEvents.length}</span>{' '}
            upcoming {filteredEvents.length === 1 ? 'event' : 'events'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="text-sm font-bold text-[#007A99] hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>

        {adminEditBanner && (
          <div
            data-testid="admin-event-saved-banner"
            className="mb-6 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-semibold text-emerald-900 flex items-center justify-between gap-2"
          >
            <span>{adminEditBanner}</span>
            <button
              type="button"
              onClick={() => setAdminEditBanner('')}
              className="text-emerald-700 hover:text-emerald-950"
              aria-label="Dismiss save confirmation"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {reportBanner && (
          <div className="mb-6 p-4 rounded-xl bg-amber-50 border border-amber-200 text-sm font-semibold text-amber-900">
            {reportBanner}
          </div>
        )}

        {/* EVENTS GRID */}
        {loading ? (
          <div className="py-20 text-center">
            <div className="animate-spin w-8 h-8 border-2 border-[#007A99] border-t-transparent rounded-full mx-auto mb-3" />
            <p className="text-sm font-medium text-[#475569]">Loading upcoming events...</p>
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="space-y-8">
            <div className="bg-white border border-slate-200/80 rounded-2xl p-10 sm:p-14 text-center">
              <Calendar size={34} className="mx-auto text-slate-300 mb-3" />
              <h2 className="text-xl font-bold text-[#0A192F] font-display uppercase">No matching upcoming events</h2>
              <p className="text-sm text-[#475569] mt-2 max-w-md mx-auto">
                Try broadening your filters, or submit your college ID camp, combine, or tournament free.
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="mt-5 px-5 py-2.5 rounded-xl bg-[#0A192F] text-white text-sm font-bold uppercase tracking-wider"
                >
                  Reset Filters
                </button>
              )}
            </div>

            {nearbyRegionalFallback?.events?.length > 0 && (
              <div data-testid="events-nearby-regional-fallback" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-[0.18em] text-[#007A99]">
                      Nearby Regional Events ({nearbyRegionalFallback.region})
                    </span>
                    <h3 className="text-lg sm:text-xl font-bold text-[#0A192F] font-display uppercase mt-0.5">
                      Upcoming Events Near {findStateByCode(selectedLocation)?.stateName || selectedLocation}
                    </h3>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
                  {nearbyRegionalFallback.events.map((ev) => (
                    <EventCard
                      key={ev.id}
                      event={ev}
                      colleges={colleges}
                      onReportBrokenLink={handleReportBrokenLink}
                      reported={Boolean(reportedIds[ev.id])}
                      reporting={Boolean(reportingIds[ev.id])}
                      onEdit={isAdmin && isDnaOwnedEvent(ev) ? openEditModal : undefined}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 md:gap-8">
            {filteredEvents.map((ev) => (
              <EventCard
                key={ev.id}
                event={ev}
                colleges={colleges}
                onReportBrokenLink={handleReportBrokenLink}
                reported={Boolean(reportedIds[ev.id])}
                reporting={Boolean(reportingIds[ev.id])}
                onEdit={isAdmin && isDnaOwnedEvent(ev) ? openEditModal : undefined}
              />
            ))}
          </div>
        )}

        {/* DEDICATED CATEGORY HUB LINKS & FREE PROFILE CTA */}
        <div className="mt-12 pt-8 border-t border-slate-200/80 space-y-8">
          <div className="flex flex-wrap items-center gap-2.5">
            {EVENT_CATEGORY_HUBS.map((hub) => (
              <Link
                key={hub.slug}
                to={`/events/${hub.slug}`}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200/80 hover:border-[#007A99] text-sm font-semibold text-[#0A192F] transition-colors"
              >
                {hub.shortLabel} →
              </Link>
            ))}
            <Link
              to="/high-school-flag-football-sanctioning-tracker"
              className="px-4 py-2 rounded-xl bg-[#0A192F] text-[#00E5FF] border border-[#132F4C] text-sm font-bold transition-colors"
            >
              50-State HS Sanctioning Tracker →
            </Link>
          </div>

          <div
            data-testid="pseo-conversion-cta"
            className="bg-[#0A192F] text-white rounded-2xl border border-[#132F4C] p-6 md:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
          >
            <div className="max-w-2xl">
              <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
                Free Athlete Recruiting Profile
              </span>
              <h3 className="text-2xl font-bold uppercase tracking-tight text-white font-display mt-1">
                Bring Your Verified Profile to Every Camp &amp; Combine
              </h3>
              <p className="text-sm sm:text-[15px] text-[#B8C4D0] mt-2 leading-relaxed">
                Create a free RushLine profile so college coaches evaluating at combines and prospect days can view your verified times, GPA, and highlight film immediately.
              </p>
            </div>
            <Link
              to="/signup?role=athlete"
              className="min-h-[48px] px-6 py-3 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-sm font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 shrink-0"
            >
              Create Free Profile →
            </Link>
          </div>
        </div>

        {/* ATMOSPHERIC VERIFIED EVENT FILM & COMBINES PROMO BAND */}
        <div className="mt-16 md:mt-20">
          <EventFilmBanner
            onSeeEvents={() => {
              setSelectedCategory('combine_showcase');
              const el = document.getElementById('events-directory');
              if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
          />
        </div>
      </div>

      {/* SUBMIT OR ADMIN-EDIT EVENT MODAL */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingEvent ? 'Edit Event' : 'Submit an Event or Tournament'}
          data-testid="submit-event-modal"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-5">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#007A99]">
                  {editingEvent
                    ? 'Admin Event Editor'
                    : 'Free For College Staffs & Directors'}
                </span>
                <h2 className="text-2xl font-extrabold text-[#0A192F] font-display uppercase tracking-tight">
                  {editingEvent ? 'Edit Event' : 'Submit an Event / Tournament'}
                </h2>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close event modal"
                className="p-2 rounded-full hover:bg-slate-100 text-slate-500"
              >
                <X size={18} />
              </button>
            </div>

            {submittedOk ? (
              <div className="py-8 text-center space-y-3">
                <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 size={26} />
                </div>
                <h3 className="text-lg font-extrabold text-slate-900">Event Submitted!</h3>
                <p className="text-xs text-slate-600 max-w-sm mx-auto leading-relaxed">
                  Your submission is in the RushLine review queue and will publish to the National Events Hub once approved.
                </p>
                <button
                  type="button"
                  onClick={closeModal}
                  className="mt-2 px-6 py-2.5 rounded-xl bg-[#0A192F] text-white text-xs font-bold uppercase tracking-wider"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitEvent} className="space-y-4">
                {formError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                    {formError}
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    Event Title *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    data-testid="event-modal-title"
                    placeholder="e.g., Spring Women's Flag Football Prospect Day or East Coast 7v7 Classic"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Category *
                    </label>
                    <select
                      data-testid="event-modal-category"
                      value={form.categorySlug}
                      onChange={(e) => setForm({ ...form, categorySlug: e.target.value })}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-[#007A99]"
                    >
                      <option value="college_id_camp">College ID Camp</option>
                      <option value="combine_showcase">Combine &amp; Showcase</option>
                      <option value="tournament">Tournament</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Format *
                    </label>
                    <select
                      data-testid="event-modal-format"
                      value={form.format}
                      onChange={(e) => setForm({ ...form, format: e.target.value })}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-[#007A99]"
                    >
                      <option value="7v7">7v7</option>
                      <option value="5v5">5v5</option>
                      <option value="5v5 / 7v7">5v5 / 7v7</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      College / Host Organization *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={200}
                      data-testid="event-modal-host"
                      placeholder="e.g., Keiser University"
                      value={form.host}
                      onChange={(e) => setForm({ ...form, host: e.target.value })}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Link Directory College (Optional)
                    </label>
                    <select
                      value={form.collegeId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        const match = sortedColleges.find((c) => String(c.id) === nextId);
                        setForm((prev) => ({
                          ...prev,
                          collegeId: nextId,
                          host: match && !prev.host.trim() ? match.name : prev.host,
                          state: match?.state && !prev.state.trim() ? match.state : prev.state,
                          division: match?.division || prev.division,
                        }));
                      }}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-[#007A99]"
                    >
                      <option value="">None / Non-College Host</option>
                      {sortedColleges.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.state})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Start Date *
                    </label>
                    <input
                      type="date"
                      required
                      data-testid="event-modal-date"
                      value={form.date}
                      onChange={(e) => setForm({ ...form, date: e.target.value })}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      End Date (Optional)
                    </label>
                    <input
                      type="date"
                      data-testid="event-modal-end-date"
                      value={form.endDate}
                      onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Division
                    </label>
                    <select
                      data-testid="event-modal-division"
                      value={form.division}
                      onChange={(e) => setForm({ ...form, division: e.target.value })}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-[#007A99]"
                    >
                      {(editingEvent
                        ? Array.from(new Set([...EVENT_DIVISION_OPTIONS, form.division].filter(Boolean)))
                        : PUBLIC_DIVISION_OPTIONS
                      ).map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      City
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      data-testid="event-modal-city"
                      placeholder="e.g., Tampa"
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      State (2-Letter)
                    </label>
                    <input
                      type="text"
                      maxLength={2}
                      data-testid="event-modal-state"
                      placeholder="FL"
                      value={form.state}
                      onChange={(e) => setForm({ ...form, state: e.target.value.toUpperCase() })}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold uppercase focus:outline-none focus:border-[#007A99]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Price / Cost
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      data-testid="event-modal-cost"
                      placeholder="e.g., $75 or Free"
                      value={form.cost}
                      onChange={(e) => setForm({ ...form, cost: e.target.value })}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                      Eligible Grades / Ages
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      data-testid="event-modal-grades"
                      placeholder="e.g., Grades 9-12"
                      value={form.grades}
                      onChange={(e) => setForm({ ...form, grades: e.target.value })}
                      className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
                    />
                  </div>

                  {editingEvent ? (
                    <div>
                      <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                        Status
                      </label>
                      <select
                        data-testid="event-modal-status"
                        value={form.status}
                        onChange={(e) => setForm({ ...form, status: e.target.value })}
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-[#007A99]"
                      >
                        {EVENT_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div>
                      <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                        Director / Coach Email (Private)
                      </label>
                      <input
                        type="email"
                        maxLength={254}
                        placeholder="director@organization.com"
                        value={form.contactEmail}
                        onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                        className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
                      />
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    {editingEvent ? 'Registration URL' : 'Registration URL *'}
                  </label>
                  <input
                    type="url"
                    required={!editingEvent}
                    maxLength={500}
                    data-testid="event-modal-registration-url"
                    placeholder="https://..."
                    value={form.registrationUrl}
                    onChange={(e) => setForm({ ...form, registrationUrl: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
                  />
                </div>

                {editingEvent && (
                  <>
                    <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        data-testid="event-modal-verified"
                        checked={Boolean(form.isVerified)}
                        onChange={(e) => setForm({ ...form, isVerified: e.target.checked })}
                        className="rounded border-slate-300 text-[#007A99]"
                      />
                      RushLine Verified &amp; Featured (Pinned to Top of /events)
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          16:9 Banner URL (Optional)
                        </label>
                        <input
                          type="url"
                          maxLength={1000}
                          data-testid="event-modal-banner-url"
                          placeholder="https://..."
                          value={form.bannerUrl}
                          onChange={(e) => setForm({ ...form, bannerUrl: e.target.value })}
                          className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                          Logo URL (Optional)
                        </label>
                        <input
                          type="url"
                          maxLength={1000}
                          data-testid="event-modal-logo-url"
                          placeholder="https://..."
                          value={form.logoUrl}
                          onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
                          className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
                        />
                      </div>
                    </div>
                  </>
                )}

                {/* Optional Media Upload -> event-media/ */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase text-slate-600">
                      {editingEvent
                        ? 'Upload Replacement Logo / Banner (PNG, JPEG, WebP — Max 2 MB)'
                        : 'Optional Event Image (PNG, JPEG, WebP — Max 2 MB)'}
                    </span>
                    <div className="inline-flex bg-white p-0.5 rounded-lg border border-slate-200 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, mediaKind: 'banner' })}
                        className={`px-2 py-1 rounded-md ${
                          form.mediaKind === 'banner' ? 'bg-[#0A192F] text-white' : 'text-slate-600'
                        }`}
                      >
                        16:9 Banner
                      </button>
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, mediaKind: 'logo' })}
                        className={`px-2 py-1 rounded-md ${
                          form.mediaKind === 'logo' ? 'bg-[#0A192F] text-white' : 'text-slate-600'
                        }`}
                      >
                        Logo
                      </button>
                    </div>
                  </div>
                  <label className="cursor-pointer inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-bold text-[#0A192F]">
                    <Upload size={13} className="text-[#007A99]" />
                    <span>{mediaFile ? mediaFile.name : 'Choose Image File'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleMediaFileChange}
                      className="hidden"
                    />
                  </label>
                  {mediaError && <p className="text-[11px] font-semibold text-rose-600">{mediaError}</p>}
                </div>

                <div className="flex items-center gap-2.5">
                  {editingEvent && (
                    <button
                      type="button"
                      onClick={closeModal}
                      className="px-4 min-h-[44px] py-3 rounded-xl text-xs font-extrabold uppercase tracking-wider text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={submitting}
                    data-testid={editingEvent ? 'event-edit-save-btn' : 'event-submit-btn'}
                    className="flex-1 min-h-[44px] py-3 rounded-xl text-xs font-extrabold uppercase tracking-wider text-white bg-[#0A192F] hover:bg-[#132F4C] shadow-sm disabled:opacity-50 transition-colors"
                  >
                    {submitting
                      ? editingEvent
                        ? 'Saving...'
                        : 'Submitting...'
                      : editingEvent
                      ? 'Save Changes'
                      : 'Submit Event for Review'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
