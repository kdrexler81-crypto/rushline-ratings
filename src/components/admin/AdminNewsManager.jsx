// src/components/admin/AdminNewsManager.jsx
import React, { useState, useEffect, useMemo } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import {
  Sparkles,
  Check,
  X,
  Pencil,
  Trash2,
  ExternalLink,
  Loader2,
  Calendar,
  Clock,
  Plus,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { safeHttpUrl } from '../../utils/safeUrl';
import {
  NEWS_CATEGORIES,
  normalizeNewsUrl,
  getArticlePublishedAtMs,
  formatNewsDate,
  buildNewsUpdatePayload,
  formatScannerTimestamp,
  newsItemToEditDraft,
} from '../../utils/newsWire';

const EMPTY_MANUAL_FORM = {
  title: '',
  category: 'COLLEGE',
  sourceUrl: '',
  sourceName: 'RushLine Ratings',
  summary: '',
};

const getCategoryPillClass = (category) => {
  switch (category) {
    case 'GLOBAL':
      return 'bg-[#0A192F] text-[#00E5FF] border-[#132F4C]';
    case 'COLLEGE':
      return 'bg-[#132F4C] text-white border-[#132F4C]';
    case 'INDUSTRY':
      return 'bg-slate-100 text-[#0A192F] border-[#B8C4D0]';
    default:
      return 'bg-slate-50 text-slate-800 border-slate-200';
  }
};

export const AdminNewsManager = ({ db, appId }) => {
  const { app, auth, authUser, authLoading, authRole } = useApp();
  const [authState, setAuthState] = useState(() => ({
    ready: !auth,
    user: auth?.currentUser || authUser || null,
  }));

  useEffect(() => {
    if (!auth) {
      setAuthState({ ready: true, user: authUser || null });
      return undefined;
    }
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthState({ ready: true, user: user || null });
    });
    return () => unsub();
  }, [auth, authUser]);

  const activeAdminUser = authState.user || authUser || null;
  const isAdminSubscriptionsReady = Boolean(
    db && appId && !authLoading && authState.ready && activeAdminUser && authRole === 'admin'
  );

  const [activeSubTab, setActiveSubTab] = useState('pending'); // 'pending' | 'approved' | 'rejected' | 'manual'
  const [allNews, setAllNews] = useState([]);
  const [scannerMeta, setScannerMeta] = useState(null);
  const [metaReadError, setMetaReadError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [busyId, setBusyId] = useState(null);

  // Inline Edit State (preserves original publishedAt)
  const [editingId, setEditingId] = useState(null);
  const [editDraft, setEditDraft] = useState({
    title: '',
    category: 'COLLEGE',
    sourceUrl: '',
    sourceName: '',
    summary: '',
  });

  // Manual Story Form
  const [manualForm, setManualForm] = useState(EMPTY_MANUAL_FORM);
  const [postingManual, setPostingManual] = useState(false);

  // Live subscription to all news items + scannerMeta/news (only after admin auth is ready)
  useEffect(() => {
    if (!isAdminSubscriptionsReady) return undefined;

    const newsPath = `artifacts/${appId}/public/data/news`;
    const metaPath = `artifacts/${appId}/public/data/scannerMeta/news`;

    const newsRef = collection(db, 'artifacts', appId, 'public', 'data', 'news');
    const metaRef = doc(db, 'artifacts', appId, 'public', 'data', 'scannerMeta', 'news');

    const logPermissionContext = (label, firestorePath, err) => {
      console.error(`[AdminNewsManager] ${label} listener error`, {
        path: firestorePath,
        code: err?.code || 'unknown',
        message: err?.message || 'Permission error',
        uid: activeAdminUser?.uid || null,
        email: activeAdminUser?.email || null,
      });
    };

    const unsubNews = onSnapshot(
      newsRef,
      (snap) => {
        const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        items.sort((a, b) => getArticlePublishedAtMs(b) - getArticlePublishedAtMs(a));
        setAllNews(items);
      },
      (err) => {
        logPermissionContext('news', newsPath, err);
        setStatusMsg(`News queue read error (${newsPath}): ${err?.message || 'Permission denied.'}`);
      }
    );

    const unsubMeta = onSnapshot(
      metaRef,
      (snap) => {
        setMetaReadError('');
        setScannerMeta(snap.exists() ? snap.data() : null);
      },
      (err) => {
        logPermissionContext('scannerMeta/news', metaPath, err);
        setMetaReadError(err?.message || `Unable to read ${metaPath}`);
      }
    );

    return () => {
      unsubNews();
      unsubMeta();
    };
  }, [db, appId, isAdminSubscriptionsReady, activeAdminUser?.uid, activeAdminUser?.email]);

  // Include legacy docs missing `status` in Pending Approval so none are hidden from review
  const pendingNews = useMemo(
    () => allNews.filter((item) => !item.status || item.status === 'pending'),
    [allNews]
  );
  const approvedNews = useMemo(
    () => allNews.filter((item) => item.status === 'approved'),
    [allNews]
  );
  const rejectedNews = useMemo(
    () => allNews.filter((item) => item.status === 'rejected'),
    [allNews]
  );

  // Trigger on-demand server-side news scanner (admin-only callable)
  const handleScanNow = async () => {
    if (!app) return;
    setScanning(true);
    setStatusMsg('');
    try {
      const scanFn = httpsCallable(getFunctions(app), 'scanNewsNow', { timeout: 120000 });
      const { data } = await scanFn({ appId });
      if (data?.lastRunAt) {
        setScannerMeta((prev) => ({
          ...(prev || {}),
          lastRunAt: data.lastRunAt,
          lastRunStatus: data.lastRunStatus || (data.success ? 'success' : 'error'),
          lastRunError: data.lastRunError || '',
          lastRunBy: data.lastRunBy || activeAdminUser?.email || activeAdminUser?.uid || '',
          newStagedCount: data.newStagedCount ?? 0,
          warnings: Array.isArray(data.warnings) ? data.warnings : [],
        }));
      }
      const warningNote = data?.lastRunError
        ? ` Error: ${data.lastRunError}`
        : Array.isArray(data?.warnings) && data.warnings.length > 0
        ? ` (${data.warnings.length} feed warning${data.warnings.length > 1 ? 's' : ''})`
        : '';
      setStatusMsg(
        `News scan complete: ${data?.newStagedCount ?? 0} new article(s) staged for review (${data?.skippedDuplicates ?? 0} duplicates skipped).${warningNote}`
      );
      if ((data?.newStagedCount ?? 0) > 0) {
        setActiveSubTab('pending');
      }
    } catch (err) {
      console.error('scanNewsNow failed:', err);
      setStatusMsg(`News scan failed: ${err?.message || 'Check Firebase Functions logs.'}`);
    } finally {
      setScanning(false);
    }
  };

  // Approve a pending/rejected/legacy article without overwriting original publishedAt
  const handleApprove = async (item) => {
    if (!db || !item?.id) return;
    setBusyId(item.id);
    setStatusMsg('');
    try {
      const patch = {
        status: 'approved',
        approvedAt: Date.now(),
      };
      if (!item.publishedAt) {
        const preservedMs = getArticlePublishedAtMs(item);
        if (preservedMs > 0) patch.publishedAt = preservedMs;
      }
      const payload = buildNewsUpdatePayload(item, patch);
      await updateDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'news', item.id),
        payload
      );
      if (editingId === item.id) setEditingId(null);
      setStatusMsg(`Approved "${item.title || item.headline}" for the Live News Wire.`);
    } catch (err) {
      setStatusMsg(`Approve failed: ${err?.message || 'Unable to update article.'}`);
    } finally {
      setBusyId(null);
    }
  };

  // Reject an article (keeps doc in Firestore as status: 'rejected' so dedup skips it on future scans)
  const handleReject = async (item) => {
    if (!db || !item?.id) return;
    setBusyId(item.id);
    setStatusMsg('');
    try {
      const payload = buildNewsUpdatePayload(item, {
        status: 'rejected',
        rejectedAt: Date.now(),
      });
      await updateDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'news', item.id),
        payload
      );
      if (editingId === item.id) setEditingId(null);
      setStatusMsg(`Rejected "${item.title || item.headline}". It will not be re-staged on future scans.`);
    } catch (err) {
      setStatusMsg(`Reject failed: ${err?.message || 'Unable to update article.'}`);
    } finally {
      setBusyId(null);
    }
  };

  // Start inline editing with all existing fields mapped cleanly
  const handleStartEdit = (item) => {
    setEditingId(item.id);
    setEditDraft(newsItemToEditDraft(item));
  };

  // Save inline edit (optionally approving in the same write; NEVER overwrites publishedAt)
  const handleSaveEdit = async (item, approveAfterSave = false) => {
    if (!db || !item?.id) return;
    const cleanTitle = editDraft.title.trim();
    if (!cleanTitle) {
      setStatusMsg('Headline cannot be empty.');
      return;
    }

    const rawUrl = editDraft.sourceUrl.trim();
    if (rawUrl && !safeHttpUrl(rawUrl)) {
      setStatusMsg('Source URL must start with https:// or http://.');
      return;
    }

    setBusyId(item.id);
    setStatusMsg('');
    try {
      const patch = {
        title: cleanTitle,
        category: editDraft.category || 'COLLEGE',
        sourceUrl: rawUrl,
        sourceName: editDraft.sourceName.trim(),
        summary: editDraft.summary.trim(),
      };
      if (approveAfterSave) {
        patch.status = 'approved';
        patch.approvedAt = Date.now();
      }
      if (!item.publishedAt) {
        const preservedMs = getArticlePublishedAtMs(item);
        if (preservedMs > 0) patch.publishedAt = preservedMs;
      }
      const payload = buildNewsUpdatePayload(item, patch);
      await updateDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'news', item.id),
        payload
      );
      setEditingId(null);
      setStatusMsg(
        approveAfterSave
          ? `Saved edits and approved "${cleanTitle}".`
          : `Saved edits to "${cleanTitle}" (original publish date preserved).`
      );
    } catch (err) {
      setStatusMsg(`Save failed: ${err?.message || 'Unable to save edits.'}`);
    } finally {
      setBusyId(null);
    }
  };

  // Hard delete (for manual cleanup on approved/rejected items)
  const handleDelete = async (item) => {
    if (!db || !item?.id) return;
    setBusyId(item.id);
    setStatusMsg('');
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'news', item.id));
      if (editingId === item.id) setEditingId(null);
      setStatusMsg(`Deleted "${item.title}".`);
    } catch (err) {
      setStatusMsg(`Delete failed: ${err?.message || 'Unable to delete headline.'}`);
    } finally {
      setBusyId(null);
    }
  };

  // Post manual approved headline directly to the Live News Wire
  const handlePostManual = async (e) => {
    e.preventDefault();
    const cleanTitle = manualForm.title.trim();
    if (!db || !cleanTitle) return;

    const rawUrl = manualForm.sourceUrl.trim();
    if (rawUrl && !safeHttpUrl(rawUrl)) {
      setStatusMsg('Source URL must start with https:// or http://.');
      return;
    }

    setPostingManual(true);
    setStatusMsg('');
    try {
      const now = Date.now();
      const normalizedUrl = normalizeNewsUrl(rawUrl);
      await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'news'), {
        title: cleanTitle,
        category: manualForm.category || 'COLLEGE',
        link: rawUrl,
        sourceUrl: rawUrl,
        source_url: rawUrl,
        normalizedSourceUrl: normalizedUrl,
        sourceName: manualForm.sourceName.trim() || 'RushLine Ratings',
        source: rawUrl ? 'web' : 'internal',
        summary: manualForm.summary.trim(),
        status: 'approved',
        publishedAt: now,
        timestamp: now,
        createdAt: now,
        approvedAt: now,
        updatedAt: now,
        automated: false,
      });
      setManualForm(EMPTY_MANUAL_FORM);
      setActiveSubTab('approved');
      setStatusMsg(`Published "${cleanTitle}" directly to the Live News Wire.`);
    } catch (err) {
      setStatusMsg(`Error posting news: ${err?.message || 'Failed to publish.'}`);
    } finally {
      setPostingManual(false);
    }
  };

  const renderArticleList = (items, emptyText, mode) => {
    if (items.length === 0) {
      return (
        <p className="text-xs text-slate-500 py-8 text-center bg-slate-50 rounded-xl border border-slate-100">
          {emptyText}
        </p>
      );
    }

    return (
      <div className="divide-y divide-slate-100">
        {items.map((item) => {
          const isEditing = editingId === item.id;
          const isBusy = busyId === item.id;
          const articleUrl = safeHttpUrl(item.sourceUrl || item.source_url || item.link);
          const dateLabel = formatNewsDate(item);

          return (
            <div
              key={item.id}
              data-testid={`admin-news-item-${item.id}`}
              className="py-4 space-y-3"
            >
              {isEditing ? (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                        Headline *
                      </label>
                      <input
                        type="text"
                        value={editDraft.title}
                        onChange={(e) => setEditDraft({ ...editDraft, title: e.target.value })}
                        className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#00E5FF]"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                        Category
                      </label>
                      <select
                        value={editDraft.category}
                        onChange={(e) => setEditDraft({ ...editDraft, category: e.target.value })}
                        className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#00E5FF]"
                      >
                        {NEWS_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                        Source Name
                      </label>
                      <input
                        type="text"
                        value={editDraft.sourceName}
                        onChange={(e) => setEditDraft({ ...editDraft, sourceName: e.target.value })}
                        className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#00E5FF]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                        Source URL
                      </label>
                      <input
                        type="url"
                        value={editDraft.sourceUrl}
                        onChange={(e) => setEditDraft({ ...editDraft, sourceUrl: e.target.value })}
                        placeholder="https://..."
                        className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 focus:outline-none focus:border-[#00E5FF]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                        Summary (Optional)
                      </label>
                      <textarea
                        rows={2}
                        value={editDraft.summary}
                        onChange={(e) => setEditDraft({ ...editDraft, summary: e.target.value })}
                        className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:border-[#00E5FF]"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] font-medium text-slate-500">
                      Original publish date ({dateLabel || 'Unset'}) is preserved automatically.
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        disabled={isBusy}
                        className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-100"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEdit(item, false)}
                        disabled={isBusy}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-bold hover:bg-slate-900 disabled:opacity-50"
                      >
                        Save Changes
                      </button>
                      {item.status !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(item, true)}
                          disabled={isBusy}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                        >
                          Save &amp; Approve
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase tracking-wider ${getCategoryPillClass(
                          item.category
                        )}`}
                      >
                        {item.category || 'INDUSTRY'}
                      </span>
                      {!item.status && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold uppercase tracking-wider">
                          Legacy
                        </span>
                      )}
                      {dateLabel && (
                        <span className="text-[11px] font-bold font-metric text-slate-500 inline-flex items-center gap-1">
                          <Calendar size={11} /> {dateLabel}
                        </span>
                      )}
                      {item.sourceName && (
                        <span className="text-[11px] font-semibold text-slate-500">
                          {item.sourceName}
                        </span>
                      )}
                      {articleUrl && (
                        <a
                          href={articleUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-bold text-[#007A99] hover:underline inline-flex items-center gap-0.5"
                        >
                          Verify Source <ExternalLink size={10} />
                        </a>
                      )}
                    </div>
                    <p className="text-sm font-bold text-slate-900 leading-snug break-words">
                      {item.title}
                    </p>
                    {item.summary && (
                      <p className="text-xs text-slate-600 mt-1 line-clamp-2 break-words">
                        {item.summary}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {mode !== 'approved' && (
                      <button
                        type="button"
                        data-testid={`news-approve-btn-${item.id}`}
                        onClick={() => handleApprove(item)}
                        disabled={isBusy}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors"
                      >
                        <Check size={13} /> Approve
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid={`news-edit-btn-${item.id}`}
                      onClick={() => handleStartEdit(item)}
                      disabled={isBusy}
                      className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1 transition-colors"
                    >
                      <Pencil size={12} /> Edit
                    </button>
                    {mode !== 'rejected' ? (
                      <button
                        type="button"
                        data-testid={`news-reject-btn-${item.id}`}
                        onClick={() => handleReject(item)}
                        disabled={isBusy}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-700 hover:text-rose-700 text-xs font-bold inline-flex items-center gap-1 transition-colors"
                      >
                        <X size={13} /> Reject
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        disabled={isBusy}
                        className="p-2 rounded-lg bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 hover:border-rose-200 transition-colors"
                        title="Delete Rejected Headline"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* HEADER + NEWS SCANNER CONTROLS (MATCHING CAMPS SCANNER UI) */}
      <div className="bg-slate-950 text-white rounded-2xl p-6 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#00E5FF]">
            <Sparkles size={12} /> Live News Wire &amp; Automated Scanner
          </span>
          <h2 className="text-xl font-extrabold uppercase tracking-tight mt-0.5">
            News Wire Approval Queue
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Review daily scanned stories before publishing to the public Live News Wire.
          </p>
          <div
            data-testid="news-scanner-last-run"
            className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-300"
          >
            <span className="inline-flex items-center gap-1">
              <Clock size={12} className="text-[#00E5FF]" />
              Last Scan: {formatScannerTimestamp(scannerMeta?.lastRunAt)}
            </span>
            {scannerMeta?.lastRunStatus && (
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                  scannerMeta.lastRunStatus === 'success'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : scannerMeta.lastRunStatus === 'partial'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-rose-500/20 text-rose-300'
                }`}
              >
                {scannerMeta.lastRunStatus}
              </span>
            )}
            {typeof scannerMeta?.newStagedCount === 'number' && (
              <span className="text-slate-400">
                Last staged: {scannerMeta.newStagedCount}
              </span>
            )}
            {scannerMeta?.lastRunBy && (
              <span className="text-slate-400">
                By: {scannerMeta.lastRunBy}
              </span>
            )}
          </div>
          {metaReadError && (
            <p className="mt-2 text-[11px] font-semibold text-rose-300 break-words">
              Metadata sync error ({`artifacts/${appId}/public/data/scannerMeta/news`}): {metaReadError}
            </p>
          )}
          {(scannerMeta?.lastRunError || (Array.isArray(scannerMeta?.warnings) && scannerMeta.warnings.length > 0)) && (
            <p className="mt-2 text-[11px] font-semibold text-amber-300 break-words">
              {scannerMeta?.lastRunError
                ? `Last error: ${scannerMeta.lastRunError}`
                : `Feed notices: ${scannerMeta.warnings.join(' | ')}`}
            </p>
          )}
        </div>

        <button
          type="button"
          data-testid="news-scan-now-btn"
          onClick={handleScanNow}
          disabled={scanning}
          className="px-5 py-3 rounded-xl text-xs font-extrabold uppercase tracking-wider text-white inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50 shrink-0 border border-[#00E5FF]/30"
          style={{ background: 'linear-gradient(135deg, #0A192F 0%, #132F4C 100%)' }}
        >
          {scanning ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
          {scanning ? 'Scanning News...' : 'Scan Now'}
        </button>
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-slate-100 border border-[#B8C4D0] text-xs font-semibold text-slate-800 flex items-center justify-between gap-3">
          <span>{statusMsg}</span>
          <button
            type="button"
            onClick={() => setStatusMsg('')}
            className="text-slate-400 hover:text-slate-700 shrink-0"
            aria-label="Dismiss status message"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* QUEUE SUB-TABS */}
      <div
        role="tablist"
        aria-label="News wire approval queues"
        className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'pending'}
          data-testid="admin-news-tab-pending"
          onClick={() => setActiveSubTab('pending')}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-2 border transition-colors ${
            activeSubTab === 'pending'
              ? 'bg-[#0A192F] text-white border-[#0A192F]'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          Pending Approval
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-metric ${
              activeSubTab === 'pending'
                ? 'bg-[#00E5FF] text-[#0A192F]'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            {pendingNews.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'approved'}
          data-testid="admin-news-tab-approved"
          onClick={() => setActiveSubTab('approved')}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-2 border transition-colors ${
            activeSubTab === 'approved'
              ? 'bg-[#0A192F] text-white border-[#0A192F]'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          Approved Live Wire
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-metric ${
              activeSubTab === 'approved'
                ? 'bg-[#132F4C] text-[#00E5FF]'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            {approvedNews.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'rejected'}
          data-testid="admin-news-tab-rejected"
          onClick={() => setActiveSubTab('rejected')}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-2 border transition-colors ${
            activeSubTab === 'rejected'
              ? 'bg-[#0A192F] text-white border-[#0A192F]'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          Rejected
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-metric ${
              activeSubTab === 'rejected'
                ? 'bg-[#132F4C] text-[#00E5FF]'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            {rejectedNews.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSubTab === 'manual'}
          data-testid="admin-news-tab-manual"
          onClick={() => setActiveSubTab('manual')}
          className={`px-4 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-2 border transition-colors ${
            activeSubTab === 'manual'
              ? 'bg-[#0A192F] text-white border-[#0A192F]'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          <Plus size={12} /> Post Manual Story
        </button>
      </div>

      {/* TAB CONTENT */}
      {activeSubTab === 'pending' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
              Pending Approval ({pendingNews.length})
            </h3>
            <span className="text-[11px] font-semibold text-slate-500">
              Daily 6:00 AM ET Scan &amp; Manual Scans
            </span>
          </div>
          {renderArticleList(
            pendingNews,
            'No pending news stories. Click Scan Now above to check for new headlines.',
            'pending'
          )}
        </div>
      )}

      {activeSubTab === 'approved' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
              Approved Live Wire ({approvedNews.length})
            </h3>
            <span className="text-[11px] font-semibold text-slate-500">
              Sorted by Original Publish Date Descending
            </span>
          </div>
          {renderArticleList(
            approvedNews,
            'No approved headlines yet. Approve stories from Pending Approval or post a manual update.',
            'approved'
          )}
        </div>
      )}

      {activeSubTab === 'rejected' && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
              Rejected Stories ({rejectedNews.length})
            </h3>
            <span className="text-[11px] font-semibold text-slate-500">
              Retained for URL Deduplication
            </span>
          </div>
          {renderArticleList(
            rejectedNews,
            'No rejected headlines.',
            'rejected'
          )}
        </div>
      )}

      {activeSubTab === 'manual' && (
        <form
          onSubmit={handlePostManual}
          className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs space-y-4 max-w-2xl"
        >
          <h3 className="text-sm font-extrabold uppercase tracking-wider text-slate-900">
            Post Approved Headline Directly
          </h3>
          <div>
            <label className="text-[10px] font-bold text-slate-500 block mb-1.5 uppercase tracking-widest">
              Headline *
            </label>
            <input
              required
              type="text"
              placeholder="e.g., NJSIAA Releases Spring 2027 Girls Flag Football Championship Schedule"
              value={manualForm.title}
              onChange={(e) => setManualForm({ ...manualForm, title: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 text-sm font-medium focus:outline-none focus:border-[#00E5FF]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-[10px] font-bold text-slate-500 block mb-1.5 uppercase tracking-widest">
                Category
              </label>
              <select
                value={manualForm.category}
                onChange={(e) => setManualForm({ ...manualForm, category: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold focus:outline-none focus:border-[#00E5FF]"
              >
                {NEWS_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] font-bold text-slate-500 block mb-1.5 uppercase tracking-widest">
                Source Name
              </label>
              <input
                type="text"
                value={manualForm.sourceName}
                onChange={(e) => setManualForm({ ...manualForm, sourceName: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 text-sm font-medium focus:outline-none focus:border-[#00E5FF]"
              />
            </div>
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-500 block mb-1.5 uppercase tracking-widest">
              Source URL (Optional)
            </label>
            <input
              type="url"
              placeholder="https://..."
              value={manualForm.sourceUrl}
              onChange={(e) => setManualForm({ ...manualForm, sourceUrl: e.target.value })}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 text-sm font-medium focus:outline-none focus:border-[#00E5FF]"
            />
          </div>
          <button
            type="submit"
            disabled={postingManual}
            className="w-full hover:-translate-y-0.5 transition-all text-white font-bold py-3.5 rounded-xl shadow-md disabled:opacity-50"
            style={{ background: 'linear-gradient(135deg, #0A192F 0%, #132F4C 100%)' }}
          >
            {postingManual ? 'Publishing...' : 'Publish to Live News Wire'}
          </button>
        </form>
      )}
    </div>
  );
};
