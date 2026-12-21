// src/components/SeasonStatsSection.jsx
import React, { useState, useMemo } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { safeHttpUrl } from '../utils/safeUrl';
import { BarChart3, Download, Save, Loader2, ExternalLink } from 'lucide-react';

const EMPTY_SEASON = {
  team: '',
  gp: 0,
  passComp: 0, passAtt: 0, passYds: 0, passTd: 0, passInt: 0,
  rushAtt: 0, rushYds: 0, rushTd: 0, rushLong: 0,
  rec: 0, recYds: 0, recTd: 0,
  tries: 0, pts: 0,
  flagPulls: 0, sacks: 0, defInt: 0, pbu: 0, defTd: 0, safeties: 0,
};

const NUMERIC_KEYS = Object.keys(EMPTY_SEASON).filter((k) => k !== 'team');

export const SeasonStatsSection = ({
  player,
  db,
  app,
  appId,
  canEdit = false,
  embeddedInModal = false,
}) => {
  const seasonStats = player?.seasonStats || {};
  const availableYears = useMemo(
    () => Object.keys(seasonStats).sort((a, b) => Number(b) - Number(a)),
    [seasonStats]
  );

  const [selectedView, setSelectedView] = useState('career');
  const [editYear, setEditYear] = useState(String(new Date().getFullYear()));
  const [importUrl, setImportUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState(() => ({
    ...EMPTY_SEASON,
    ...(seasonStats[String(new Date().getFullYear())] || {}),
  }));

  const careerTotals = useMemo(() => {
    const totals = { ...EMPTY_SEASON };
    availableYears.forEach((yr) => {
      const s = seasonStats[yr] || {};
      NUMERIC_KEYS.forEach((key) => {
        const val = Number(s[key]) || 0;
        totals[key] = key === 'rushLong' ? Math.max(totals[key], val) : totals[key] + val;
      });
    });
    return totals;
  }, [seasonStats, availableYears]);

  const activeStats =
    selectedView === 'career'
      ? careerTotals
      : { ...EMPTY_SEASON, ...(seasonStats[selectedView] || {}) };

  const loadYearIntoEditor = (yr) => {
    setEditYear(yr);
    setDraft({ ...EMPTY_SEASON, ...(seasonStats[yr] || {}) });
  };

  const handleDirectImport = async () => {
    if (!importUrl.trim()) return;
    setImporting(true);
    try {
      const fn = httpsCallable(getFunctions(app), 'importSeasonStats', { timeout: 60000 });
      const { data } = await fn({
        url: importUrl.trim(),
        seasonYear: editYear,
        athleteName: player?.name || '',
        playerId: player?.id || '',
        appId: appId || '',
      });

      const merged = {
        ...EMPTY_SEASON,
        ...data.stats,
        source: data.source,
        sourceUrl: data.sourceUrl,
      };
      setDraft(merged);

      await updateDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'players', player.id),
        { [`seasonStats.${editYear}`]: merged }
      );
      setSelectedView(editYear);
      setImportUrl('');
      alert(`Imported ${editYear} stats from ${data.source}!`);
    } catch (err) {
      alert('Import failed: ' + err.message);
    } finally {
      setImporting(false);
    }
  };

  const handleSaveManual = async () => {
    if (!db || !player?.id || !editYear.trim()) return;
    setSaving(true);
    try {
      const cleanPayload = { ...draft };
      NUMERIC_KEYS.forEach((k) => {
        cleanPayload[k] = Number(draft[k]) || 0;
      });
      await updateDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'players', player.id),
        { [`seasonStats.${editYear.trim()}`]: cleanPayload }
      );
      setSelectedView(editYear.trim());
    } catch (err) {
      alert('Save failed: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const compPct =
    activeStats.passAtt > 0
      ? ((activeStats.passComp / activeStats.passAtt) * 100).toFixed(1) + '%'
      : '—';
  const ydsPerCarry =
    activeStats.rushAtt > 0 ? (activeStats.rushYds / activeStats.rushAtt).toFixed(1) : '—';
  const ydsPerCatch =
    activeStats.rec > 0 ? (activeStats.recYds / activeStats.rec).toFixed(1) : '—';

  if (!canEdit && availableYears.length === 0) return null;

  // --- MODAL EDITOR VIEW (Matches Sections 1, 2, 3) ---
  if (embeddedInModal) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
            4. In-Season &amp; Career Stats
          </h4>
          <div className="flex items-center gap-2">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Season Year:
            </label>
            <select
              value={editYear}
              onChange={(e) => loadYearIntoEditor(e.target.value)}
              className="bg-slate-50 border border-slate-200 text-slate-900 text-xs font-bold font-metric rounded-lg px-2.5 py-1 focus:outline-none focus:border-[#00E5FF]"
            >
              {['2027', '2026', '2025', '2024', '2023'].map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Direct Import Bar (Light Theme) */}
        <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 space-y-2.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#007A99] block">
            Direct Import from MaxPreps, Hudl, or NJ.com
          </span>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="url"
              placeholder="Paste MaxPreps, Hudl, or highschoolsports.nj.com player URL..."
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              className="flex-1 bg-white border border-slate-200 text-slate-900 placeholder-slate-400 rounded-lg px-3.5 py-2 text-xs font-medium focus:outline-none focus:border-[#00E5FF]"
            />
            <button
              type="button"
              onClick={handleDirectImport}
              disabled={importing || !importUrl.trim()}
              className="bg-slate-900 hover:bg-[#132F4C] disabled:bg-slate-200 disabled:text-slate-400 text-white text-[11px] font-bold uppercase tracking-wider px-4 py-2 rounded-lg flex items-center justify-center gap-1.5 transition-colors shrink-0"
            >
              {importing ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
              {importing ? 'Importing...' : `Import ${editYear}`}
            </button>
          </div>
        </div>

        {/* Manual Stat Inputs */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {NUMERIC_KEYS.map((key) => (
              <div key={key}>
                <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                  {key}
                </label>
                <input
                  type="number"
                  step="any"
                  value={draft[key] ?? 0}
                  onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold font-metric text-slate-900 focus:outline-none focus:border-[#00E5FF]"
                />
              </div>
            ))}
          </div>
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={handleSaveManual}
              disabled={saving}
              className="bg-slate-900 hover:bg-[#132F4C] text-white text-[11px] font-bold uppercase tracking-wider px-4 py-2 rounded-lg flex items-center gap-1.5 transition-colors"
            >
              {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
              Save {editYear} Season
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- PUBLIC PROFILE DISPLAY VIEW ---
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 md:p-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-4">
        <h3 className="text-lg font-bold text-[#0A192F] font-display uppercase tracking-tight flex items-center gap-2">
          <BarChart3 className="text-[#007A99]" size={18} /> In-Season &amp; Career Stats
        </h3>

        <div className="flex flex-wrap items-center gap-1.5 bg-[#F8FAFC] border border-slate-200/80 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setSelectedView('career')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider transition-all ${
              selectedView === 'career'
                ? 'bg-[#0A192F] text-white shadow-sm'
                : 'text-[#475569] hover:text-[#0A192F]'
            }`}
          >
            Career ({availableYears.length} {availableYears.length === 1 ? 'Yr' : 'Yrs'})
          </button>
          {availableYears.map((yr) => (
            <button
              key={yr}
              type="button"
              onClick={() => setSelectedView(yr)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold font-metric tabular-nums uppercase tracking-wider transition-all ${
                selectedView === yr
                  ? 'bg-[#0A192F] text-white shadow-sm'
                  : 'text-[#475569] hover:text-[#0A192F]'
              }`}
            >
              {yr}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        {selectedView !== 'career' && safeHttpUrl(activeStats.sourceUrl) && (
          <div className="flex items-center justify-between text-xs font-bold text-[#475569] bg-[#F8FAFC] px-4 py-2.5 rounded-xl border border-slate-200/80">
            <span>
              Season: <strong className="text-[#0A192F] font-metric tabular-nums">{selectedView}</strong>
              {activeStats.team ? ` • ${activeStats.team}` : ''}
            </span>
            <a
              href={safeHttpUrl(activeStats.sourceUrl)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#007A99] hover:underline flex items-center gap-1"
            >
              Source: {activeStats.source || 'Link'} <ExternalLink size={12} />
            </a>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
          {[
            { label: 'Games', val: activeStats.gp },
            { label: 'Pass Yds', val: activeStats.passYds },
            { label: 'Pass TD / INT', val: `${activeStats.passTd} / ${activeStats.passInt}` },
            { label: 'Comp %', val: compPct },
            { label: 'Rush Yds', val: activeStats.rushYds },
            { label: 'Yds / Carry', val: ydsPerCarry },
            { label: 'Rec / Yds', val: `${activeStats.rec} / ${activeStats.recYds}` },
            { label: 'Yds / Catch', val: ydsPerCatch },
            { label: 'Rec + Rush TD', val: (activeStats.recTd || 0) + (activeStats.rushTd || 0) },
            { label: 'Flag Pulls', val: activeStats.flagPulls },
            { label: 'Sacks', val: activeStats.sacks },
            { label: 'Def INT / PBU', val: `${activeStats.defInt} / ${activeStats.pbu}` },
          ].map((item) => (
            <div key={item.label} className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl p-4 text-center">
              <span className="text-xs font-bold uppercase tracking-wider text-[#475569] block">
                {item.label}
              </span>
              <span className="text-xl font-bold text-[#0A192F] font-metric tabular-nums mt-1 block">
                {item.val}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};