// src/components/admin/AdminCampManager.jsx
import React, { useState, useEffect, useMemo } from 'react';
import {
  collection, query, orderBy, onSnapshot, addDoc, deleteDoc, doc, updateDoc
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import {
  Calendar, Sparkles, Check, X, Trash2, Pin, ExternalLink,
  Plus, Loader2, MapPin, Zap, Flag, AlertTriangle, RefreshCw
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useColleges } from '../../hooks/useColleges';
import { safeHttpUrl } from '../../utils/safeUrl';
import { CATEGORY_META, inferCategorySlug, normalizeEventFormat } from '../../utils/eventsHub';

const DIVISIONS = ['DNA Clinic', 'NCAA DI', 'NCAA DII', 'NCAA DIII', 'NAIA', 'NJCAA', 'Open / Club', 'Showcase'];

const EMPTY_CLINIC = {
  title: '',
  categorySlug: 'combine_showcase',
  host: 'DNA Flag Football',
  collegeId: '',
  date: '',
  endDate: '',
  city: 'Succasunna',
  state: 'NJ',
  format: '7v7',
  division: 'DNA Clinic',
  grades: 'Grades 3-12',
  cost: '',
  registrationUrl: 'https://www.dnaflagfootball.com',
  ogImageUrl: '',
  isDnaFeatured: true,
};

export const AdminCampManager = () => {
  const { app, db, appId, isFirebaseActive } = useApp();
  const { colleges } = useColleges(db, appId, isFirebaseActive);

  const [activeSubTab, setActiveSubTab] = useState('pending'); // 'pending' | 'reports' | 'live'
  const [pendingEvents, setPendingEvents] = useState([]);
  const [pendingCamps, setPendingCamps] = useState([]);
  const [linkReports, setLinkReports] = useState([]);
  const [liveCamps, setLiveCamps] = useState([]);
  const [scanning, setScanning] = useState(false);
  const [scanMsg, setScanMsg] = useState('');
  const [form, setForm] = useState(EMPTY_CLINIC);
  const [saving, setSaving] = useState(false);
  const [fixUrlDrafts, setFixUrlDrafts] = useState({});
  const [busyReportId, setBusyReportId] = useState(null);

  const sortedColleges = useMemo(
    () => [...colleges].sort((a, b) => (a.name || '').localeCompare(b.name || '')),
    [colleges]
  );

  // 1. Subscribe to pendingEvents, legacy pendingCamps, eventLinkReports, and live camps
  useEffect(() => {
    if (!isFirebaseActive || !db) return;

    const pendingEventsQ = query(
      collection(db, 'artifacts', appId, 'public', 'data', 'pendingEvents'),
      orderBy('createdAt', 'desc')
    );
    const pendingCampsQ = query(
      collection(db, 'artifacts', appId, 'public', 'data', 'pendingCamps'),
      orderBy('createdAt', 'desc')
    );
    const reportsQ = query(
      collection(db, 'artifacts', appId, 'public', 'data', 'eventLinkReports'),
      orderBy('createdAt', 'desc')
    );
    const liveQ = query(
      collection(db, 'artifacts', appId, 'public', 'data', 'camps'),
      orderBy('date', 'asc')
    );

    const unsubPendingEvents = onSnapshot(
      pendingEventsQ,
      (snap) => {
        const items = [];
        snap.forEach((d) => items.push({ id: d.id, _queue: 'pendingEvents', ...d.data() }));
        setPendingEvents(items);
      },
      (err) => {
        console.error('pendingEvents read error:', err);
      }
    );

    const unsubPendingCamps = onSnapshot(
      pendingCampsQ,
      (snap) => {
        const items = [];
        snap.forEach((d) => items.push({ id: d.id, _queue: 'pendingCamps', ...d.data() }));
        setPendingCamps(items);
      },
      (err) => {
        console.error('pendingCamps read error:', err);
        setScanMsg(`Queue read error: ${err.message}`);
      }
    );

    const unsubReports = onSnapshot(
      reportsQ,
      (snap) => {
        const items = [];
        snap.forEach((d) => items.push({ id: d.id, ...d.data() }));
        setLinkReports(items);
      },
      (err) => {
        console.error('eventLinkReports read error:', err);
      }
    );

    const unsubLive = onSnapshot(liveQ, (snap) => {
      const items = [];
      snap.forEach((d) => items.push({ id: d.id, ...d.data() }));
      setLiveCamps(items);
    });

    return () => {
      unsubPendingEvents();
      unsubPendingCamps();
      unsubReports();
      unsubLive();
    };
  }, [db, appId, isFirebaseActive]);

  const combinedPending = useMemo(
    () =>
      [...pendingEvents, ...pendingCamps].sort(
        (a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)
      ),
    [pendingEvents, pendingCamps]
  );

  // Fire server-side Vercel deploy hook on approval/update (never exposes hook URL to client)
  const triggerServerRebuildHook = async (eventId, reason = 'event_approved') => {
    if (!app) return;
    try {
      const hookFn = httpsCallable(getFunctions(app), 'adminTriggerEventDeployHook');
      await hookFn({ appId, eventId, reason });
    } catch (err) {
      // Non-blocking: approval succeeds even if deploy hook is unconfigured locally
      console.warn('Deploy hook skipped or unavailable:', err?.message || err);
    }
  };

  // 2. Manual AI Camp Radar Scan
  const handleScanNow = async () => {
    if (!app) return;
    setScanning(true);
    setScanMsg('');
    try {
      const scanFn = httpsCallable(getFunctions(app), 'triggerCampScan', { timeout: 180000 });
      const { data } = await scanFn({ appId });
      setScanMsg(
        `Scan complete: ${data?.added ?? 0} new event(s) added to review queue (${data?.skipped ?? 0} duplicates/past skipped).`
      );
    } catch (err) {
      console.error('Camp scan failed:', err);
      setScanMsg(`Scan failed: ${err?.message || 'Check Firebase Functions logs.'}`);
    } finally {
      setScanning(false);
    }
  };

  // 3. Approve pending event/camp -> publish ONLY allowlisted public fields (never contactEmail)
  const handleApprove = async (item) => {
    const safeRegUrl = safeHttpUrl(item.registrationUrl) || '';
    const safeBanner = safeHttpUrl(item.bannerUrl || item.uploadedBannerUrl || '') || '';
    const safeLogo = safeHttpUrl(item.logoUrl || item.uploadedLogoUrl || '') || '';
    const safeOg = safeHttpUrl(item.ogImageUrl || '') || '';

    const publicEventPayload = {
      title: String(item.title || '').trim(),
      categorySlug: inferCategorySlug(item),
      host: String(item.host || '').trim(),
      date: String(item.date || '').trim(),
      city: String(item.city || '').trim(),
      state: String(item.state || '').trim().toUpperCase().slice(0, 2),
      format: normalizeEventFormat(item),
      division: String(item.division || 'Showcase').trim(),
      grades: String(item.grades || 'Grades 9-12').trim(),
      cost: String(item.cost || 'See Link').trim(),
      registrationUrl: safeRegUrl,
      status: safeRegUrl ? 'active' : 'needs_review',
      source: String(item.source || 'director_submission').trim(),
      isDnaFeatured: false,
      isRushLineVerified: false,
      createdAt: item.createdAt || Date.now(),
      approvedAt: Date.now(),
    };

    if (item.endDate) publicEventPayload.endDate = String(item.endDate).trim();
    if (item.collegeId) publicEventPayload.collegeId = String(item.collegeId).trim();
    if (safeBanner) publicEventPayload.bannerUrl = safeBanner;
    if (safeLogo) publicEventPayload.logoUrl = safeLogo;
    if (safeOg) publicEventPayload.ogImageUrl = safeOg;

    const createdRef = await addDoc(
      collection(db, 'artifacts', appId, 'public', 'data', 'camps'),
      publicEventPayload
    );

    const queueName = item._queue === 'pendingEvents' ? 'pendingEvents' : 'pendingCamps';
    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', queueName, item.id));
    await triggerServerRebuildHook(createdRef.id, 'event_approved');
    setScanMsg(`Approved "${publicEventPayload.title}" and synced to /events.`);
  };

  // 4. Dismiss pending event/camp
  const handleDismiss = async (item) => {
    const queueName = item._queue === 'pendingEvents' ? 'pendingEvents' : 'pendingCamps';
    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', queueName, item.id));
  };

  // 5. Broken-Link Review Queue Actions
  const handleFlagNeedsReview = async (report) => {
    if (!report?.eventId) return;
    setBusyReportId(report.id);
    try {
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'camps', report.eventId), {
        status: 'needs_review',
        updatedAt: Date.now(),
      });
      await updateDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'eventLinkReports', report.id),
        { status: 'flagged_needs_review', reviewedAt: Date.now() }
      );
      setScanMsg(`Flagged "${report.eventTitle || report.eventId}" as Registration Link Updating.`);
    } catch (err) {
      setScanMsg(`Could not flag event: ${err?.message || 'Event may already be deleted.'}`);
    } finally {
      setBusyReportId(null);
    }
  };

  const handleResolveReportWithNewUrl = async (report) => {
    const candidate = String(fixUrlDrafts[report.id] || '').trim();
    const safeNewUrl = safeHttpUrl(candidate);
    if (!safeNewUrl) {
      setScanMsg('Please enter a valid https:// replacement URL before saving.');
      return;
    }
    setBusyReportId(report.id);
    try {
      if (report.eventId) {
        await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'camps', report.eventId), {
          registrationUrl: safeNewUrl,
          status: 'active',
          updatedAt: Date.now(),
        });
      }
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'eventLinkReports', report.id));
      await triggerServerRebuildHook(report.eventId || report.id, 'broken_link_fixed');
      setFixUrlDrafts((prev) => {
        const next = { ...prev };
        delete next[report.id];
        return next;
      });
      setScanMsg(`Updated registration URL for "${report.eventTitle || report.eventId}" and resolved report.`);
    } catch (err) {
      setScanMsg(`Failed to update registration URL: ${err?.message || 'Check event ID.'}`);
    } finally {
      setBusyReportId(null);
    }
  };

  const handleDismissReport = async (reportId) => {
    setBusyReportId(reportId);
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'eventLinkReports', reportId));
    } finally {
      setBusyReportId(null);
    }
  };

  // 6. Quick-Add / Pin DNA Clinic or Event directly to live calendar
  const handleAddClinic = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.date) return;
    setSaving(true);
    try {
      const safeReg = safeHttpUrl(form.registrationUrl.trim()) || '';
      const safeOg = safeHttpUrl(form.ogImageUrl.trim()) || '';
      const payload = {
        title: form.title.trim(),
        categorySlug: form.categorySlug,
        host: form.host.trim() || 'DNA Flag Football',
        date: form.date,
        city: form.city.trim(),
        state: form.state.trim().toUpperCase().slice(0, 2),
        format: form.format,
        division: form.division,
        grades: form.grades.trim() || 'Grades 3-12',
        cost: form.cost.trim() || 'See Link',
        registrationUrl: safeReg,
        status: safeReg ? 'active' : 'needs_review',
        isDnaFeatured: Boolean(form.isDnaFeatured),
        isRushLineVerified: Boolean(form.isDnaFeatured),
        source: 'admin_manual',
        createdAt: Date.now(),
      };
      if (form.endDate) payload.endDate = form.endDate;
      if (form.collegeId) payload.collegeId = form.collegeId;
      if (safeOg) payload.ogImageUrl = safeOg;

      const createdRef = await addDoc(
        collection(db, 'artifacts', appId, 'public', 'data', 'camps'),
        payload
      );
      setForm(EMPTY_CLINIC);
      await triggerServerRebuildHook(createdRef.id, 'admin_manual_publish');
      setScanMsg(`Published "${payload.title}" to /events.`);
    } finally {
      setSaving(false);
    }
  };

  // 7. Live Event Actions (Toggle Pin, Toggle Needs Review, Delete)
  const handleTogglePin = async (camp) => {
    const nextVal = !camp.isDnaFeatured;
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'camps', camp.id), {
      isDnaFeatured: nextVal,
      isRushLineVerified: nextVal,
    });
  };

  const handleToggleNeedsReview = async (camp) => {
    const nextStatus = camp.status === 'needs_review' ? 'active' : 'needs_review';
    await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'camps', camp.id), {
      status: nextStatus,
      updatedAt: Date.now(),
    });
  };

  const handleDeleteLive = async (id) => {
    if (!window.confirm('Remove this event from the live calendar?')) return;
    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'camps', id));
  };

  return (
    <div className="space-y-6">
      {/* HEADER + AI SCANNER */}
      <div className="bg-slate-950 text-white rounded-2xl p-6 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#00E5FF]">
            <Sparkles size={12} /> Unified Events Hub Manager
          </span>
          <h2 className="text-xl font-extrabold uppercase tracking-tight mt-0.5">
            Events, Camps &amp; Tournaments Admin
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Review director submissions, resolve broken registration links, and manage live events.
          </p>
        </div>

        <button
          type="button"
          onClick={handleScanNow}
          disabled={scanning}
          className="px-5 py-3 rounded-xl text-xs font-extrabold uppercase tracking-wider text-white inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50 shrink-0"
          style={{ background: 'linear-gradient(135deg, #0A192F 0%, #132F4C 100%)' }}
        >
          {scanning ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
          {scanning ? 'Scanning Web...' : 'Scan Now'}
        </button>
      </div>

      {scanMsg && (
        <div className="p-3.5 rounded-xl bg-slate-100 border border-[#B8C4D0] text-xs font-semibold text-slate-800 flex items-center justify-between gap-3">
          <span>{scanMsg}</span>
          <button
            type="button"
            onClick={() => setScanMsg('')}
            className="text-slate-400 hover:text-slate-700 shrink-0"
            aria-label="Dismiss status message"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* ADMIN QUEUE SUB-TABS (Zero Duplicate Tabs) */}
      <div
        role="tablist"
        aria-label="Events manager queues"
        className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'pending'}
          data-testid="admin-events-tab-pending"
          onClick={() => setActiveSubTab('pending')}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-2 border transition-colors ${
            activeSubTab === 'pending'
              ? 'bg-[#0A192F] text-white border-[#0A192F]'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          Pending Event Submissions
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-metric ${
              activeSubTab === 'pending'
                ? 'bg-[#00E5FF] text-[#0A192F]'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            {combinedPending.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'reports'}
          data-testid="admin-events-tab-reports"
          onClick={() => setActiveSubTab('reports')}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-2 border transition-colors ${
            activeSubTab === 'reports'
              ? 'bg-[#0A192F] text-white border-[#0A192F]'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Flag size={12} />
          Broken-Link Review Queue
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-metric ${
              linkReports.length > 0
                ? 'bg-rose-500 text-white'
                : activeSubTab === 'reports'
                ? 'bg-[#132F4C] text-[#00E5FF]'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            {linkReports.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'live'}
          data-testid="admin-events-tab-live"
          onClick={() => setActiveSubTab('live')}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-2 border transition-colors ${
            activeSubTab === 'live'
              ? 'bg-[#0A192F] text-white border-[#0A192F]'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          Live Events &amp; Quick-Add
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-metric ${
              activeSubTab === 'live'
                ? 'bg-[#132F4C] text-[#00E5FF]'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            {liveCamps.length}
          </span>
        </button>
      </div>

      {/* TAB 1: PENDING EVENT SUBMISSIONS */}
      {activeSubTab === 'pending' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
              Pending Event Submissions ({combinedPending.length})
            </h3>
            <span className="text-[11px] font-semibold text-slate-500">
              Director Submissions, College Staffs &amp; AI Radar
            </span>
          </div>

          {combinedPending.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center bg-slate-50 rounded-xl border border-slate-100">
              No pending event submissions. Click <strong>Scan Now</strong> above or check the Live Events tab.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {combinedPending.map((item) => {
                const catMeta =
                  CATEGORY_META[inferCategorySlug(item)] || CATEGORY_META.college_id_camp;
                const mediaPreview = safeHttpUrl(item.bannerUrl || item.logoUrl || '');
                return (
                  <div
                    key={`${item._queue}-${item.id}`}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      {mediaPreview && (
                        <img
                          src={mediaPreview}
                          alt="Uploaded preview"
                          className="w-16 h-12 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-50"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-full border text-[10px] font-extrabold uppercase ${catMeta.pillClasses}`}
                          >
                            {catMeta.label}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold font-metric uppercase">
                            {normalizeEventFormat(item)}
                          </span>
                          <span className="text-[10px] font-bold uppercase text-amber-600">
                            {item._queue === 'pendingEvents' ? 'Unified Intake' : 'Legacy Camp'}
                          </span>
                          <span className="text-xs font-bold font-metric text-slate-500 flex items-center gap-1">
                            <Calendar size={11} /> {item.date}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-slate-900 mt-1 break-words">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                          <span>{item.host}</span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-0.5">
                            <MapPin size={11} /> {item.city ? `${item.city}, ` : ''}
                            {item.state || 'US'}
                          </span>
                          {safeHttpUrl(item.registrationUrl) && (
                            <a
                              href={safeHttpUrl(item.registrationUrl)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#007A99] inline-flex items-center gap-0.5 hover:underline"
                            >
                              Verify Link <ExternalLink size={10} />
                            </a>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleApprove(item)}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1"
                      >
                        <Check size={13} /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDismiss(item)}
                        className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-rose-100 hover:text-rose-700 text-slate-600 text-xs font-bold inline-flex items-center gap-1"
                      >
                        <X size={13} /> Dismiss
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: BROKEN-LINK REVIEW QUEUE */}
      {activeSubTab === 'reports' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
              Broken-Link Review Queue ({linkReports.length})
            </h3>
            <span className="text-[11px] font-semibold text-slate-500">
              Flag events as Updating or paste a verified replacement URL
            </span>
          </div>

          {linkReports.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center bg-slate-50 rounded-xl border border-slate-100">
              No open broken-link reports.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {linkReports.map((report) => {
                const isBusy = busyReportId === report.id;
                return (
                  <div key={report.id} className="py-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-extrabold uppercase">
                            {report.status || 'open'}
                          </span>
                          <span className="text-[11px] font-semibold font-metric text-slate-400">
                            {report.createdAt
                              ? new Date(report.createdAt).toLocaleDateString()
                              : 'Recent'}
                          </span>
                        </div>
                        <p className="text-sm font-bold text-slate-900 mt-1 break-words">
                          {report.eventTitle || report.eventId}
                        </p>
                        {report.reportedUrl && (
                          <p className="text-xs text-slate-500 break-all mt-0.5">
                            Reported URL: <span className="font-metric">{report.reportedUrl}</span>
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleFlagNeedsReview(report)}
                          className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold inline-flex items-center gap-1"
                        >
                          <AlertTriangle size={12} /> Set Needs Review
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDismissReport(report.id)}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 hover:text-rose-700 text-slate-600 text-xs font-bold inline-flex items-center gap-1"
                        >
                          <X size={12} /> Dismiss
                        </button>
                      </div>
                    </div>

                    {/* Inline URL fix bar */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="url"
                        placeholder="Paste fixed https:// registration URL..."
                        value={fixUrlDrafts[report.id] || ''}
                        onChange={(e) =>
                          setFixUrlDrafts((prev) => ({ ...prev, [report.id]: e.target.value }))
                        }
                        className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium focus:bg-white focus:outline-none focus:border-[#007A99]"
                      />
                      <button
                        type="button"
                        disabled={isBusy || !(fixUrlDrafts[report.id] || '').trim()}
                        onClick={() => handleResolveReportWithNewUrl(report)}
                        className="px-4 py-2 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                      >
                        <RefreshCw size={12} /> Update URL &amp; Resolve
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: QUICK-ADD + LIVE CALENDAR EVENTS */}
      {activeSubTab === 'live' && (
        <div className="space-y-6">
          <form
            onSubmit={handleAddClinic}
            className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-900 flex items-center gap-2">
                <Zap size={15} className="text-[#007A99]" /> Quick-Add &amp; Pin Event / Clinic
              </h3>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isDnaFeatured}
                  onChange={(e) => setForm({ ...form, isDnaFeatured: e.target.checked })}
                  className="rounded border-slate-300 text-[#007A99]"
                />
                Pin &amp; Mark RushLine Verified
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                type="text"
                required
                placeholder="Event / Clinic Title *"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="sm:col-span-2 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
              />
              <select
                value={form.categorySlug}
                onChange={(e) => setForm({ ...form, categorySlug: e.target.value })}
                className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-[#007A99]"
              >
                <option value="combine_showcase">Combine &amp; Showcase</option>
                <option value="college_id_camp">College ID Camp</option>
                <option value="tournament">Tournament</option>
              </select>
              <select
                value={form.format}
                onChange={(e) => setForm({ ...form, format: e.target.value })}
                className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-[#007A99]"
              >
                <option value="7v7">7v7</option>
                <option value="5v5">5v5</option>
                <option value="5v5 / 7v7">5v5 / 7v7</option>
              </select>

              <input
                type="date"
                required
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
              />
              <select
                value={form.division}
                onChange={(e) => setForm({ ...form, division: e.target.value })}
                className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-[#007A99]"
              >
                {DIVISIONS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Host (e.g., DNA Flag Football)"
                value={form.host}
                onChange={(e) => setForm({ ...form, host: e.target.value })}
                className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
              />
              <select
                value={form.collegeId}
                onChange={(e) => setForm({ ...form, collegeId: e.target.value })}
                className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold focus:outline-none focus:border-[#007A99]"
              >
                <option value="">Link College (Optional)</option>
                {sortedColleges.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.state})
                  </option>
                ))}
              </select>

              <input
                type="text"
                placeholder="City (e.g., Succasunna)"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
              />
              <input
                type="text"
                maxLength={2}
                placeholder="State (NJ)"
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value.toUpperCase() })}
                className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-bold uppercase focus:outline-none focus:border-[#007A99]"
              />
              <input
                type="text"
                placeholder="Cost (e.g., $65)"
                value={form.cost}
                onChange={(e) => setForm({ ...form, cost: e.target.value })}
                className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
              />
              <input
                type="text"
                placeholder="Grades (e.g., Grades 3-12)"
                value={form.grades}
                onChange={(e) => setForm({ ...form, grades: e.target.value })}
                className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
              />

              <input
                type="url"
                placeholder="Registration URL (https://...)"
                value={form.registrationUrl}
                onChange={(e) => setForm({ ...form, registrationUrl: e.target.value })}
                className="sm:col-span-2 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
              />
              <input
                type="url"
                placeholder="Optional OG Image URL (https://...)"
                value={form.ogImageUrl}
                onChange={(e) => setForm({ ...form, ogImageUrl: e.target.value })}
                className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:border-[#007A99]"
              />
              <button
                type="submit"
                disabled={saving}
                className="bg-slate-900 hover:bg-[#132F4C] text-white rounded-xl px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <Plus size={14} /> {saving ? 'Publishing...' : 'Publish Live'}
              </button>
            </div>
          </form>

          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
              Live Calendar Events ({liveCamps.length})
            </h3>

            {liveCamps.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center bg-slate-50 rounded-xl border border-slate-100">
                No live events published yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {liveCamps.map((camp) => (
                  <div
                    key={camp.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {camp.isDnaFeatured && (
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-[#007A99] text-[10px] font-extrabold uppercase">
                            RushLine Verified
                          </span>
                        )}
                        {camp.status === 'needs_review' && (
                          <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-extrabold uppercase">
                            Needs Review
                          </span>
                        )}
                        <span className="text-xs font-bold font-metric text-slate-500">{camp.date}</span>
                        <span className="text-xs text-slate-400">•</span>
                        <span className="text-xs font-semibold text-slate-600">{camp.state}</span>
                        <span className="text-xs text-slate-400">•</span>
                        <span className="text-xs font-metric font-semibold text-slate-500">
                          {normalizeEventFormat(camp)}
                        </span>
                      </div>
                      <p className="text-sm font-bold text-slate-900 mt-0.5 break-words">{camp.title}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleNeedsReview(camp)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border ${
                          camp.status === 'needs_review'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {camp.status === 'needs_review' ? 'Mark Active' : 'Flag Link'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTogglePin(camp)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 border ${
                          camp.isDnaFeatured
                            ? 'bg-slate-100 text-[#007A99] border-[#B8C4D0]'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <Pin size={12} /> {camp.isDnaFeatured ? 'Unpin' : 'Pin'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteLive(camp.id)}
                        className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Delete event"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
