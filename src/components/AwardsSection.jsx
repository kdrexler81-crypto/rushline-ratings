// src/components/AwardsSection.jsx
import React, { useState } from 'react';
import { doc, updateDoc } from 'firebase/firestore';
import { Award, Plus, Trash2, Loader2 } from 'lucide-react';

const AWARD_LEVELS = ['State', 'County / Metro', 'Conference / Division', 'Team', 'National'];

export const AwardsSection = ({ player, db, appId, canEdit = false, embeddedInModal = false }) => {
  const awards = Array.isArray(player?.awards) ? player.awards : [];
  const [title, setTitle] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [level, setLevel] = useState('State');
  const [saving, setSaving] = useState(false);

  const handleAddAward = async () => {
    if (!title.trim() || !db || !player?.id) return;
    setSaving(true);
    try {
      const nextAwards = [
        ...awards,
        { id: String(Date.now()), title: title.trim(), year: year.trim(), level },
      ].sort((a, b) => Number(b.year || 0) - Number(a.year || 0));

      await updateDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'players', player.id),
        { awards: nextAwards }
      );
      setTitle('');
    } catch (err) {
      alert('Could not save award: ' + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAward = async (awardId) => {
    if (!db || !player?.id) return;
    const nextAwards = awards.filter((a) => a.id !== awardId);
    await updateDoc(
      doc(db, 'artifacts', appId, 'public', 'data', 'players', player.id),
      { awards: nextAwards }
    );
  };

  if (!canEdit && awards.length === 0) return null;

  const content = (
    <div className="space-y-4">
      {awards.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {awards.map((award) => (
            <div
              key={award.id}
              className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5"
            >
              <span className="text-[10px] font-bold bg-slate-900 text-white px-2 py-0.5 rounded-md font-metric">
                {award.year}
              </span>
              <span className="text-xs font-bold text-slate-900">{award.title}</span>
              {award.level && (
                <span className="text-[10px] font-semibold text-slate-500 uppercase">
                  • {award.level}
                </span>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => handleDeleteAward(award.id)}
                  className="ml-1 text-slate-400 hover:text-rose-600 transition-colors"
                  title="Remove award"
                >
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-500">
          No awards added yet (e.g. 1st Team All-State, All-County, Team Captain).
        </p>
      )}

      {canEdit && (
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            placeholder="e.g. 1st Team All-State, All-County, Offensive MVP"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="sm:col-span-6 bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3.5 py-2.5 text-xs font-medium focus:outline-none focus:bg-white focus:border-[#00E5FF]"
          />
          <input
            type="text"
            maxLength={4}
            placeholder="Year"
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="sm:col-span-2 bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3 py-2.5 text-xs font-medium font-metric focus:outline-none focus:bg-white focus:border-[#00E5FF]"
          />
          <select
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            className="sm:col-span-2 bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-2.5 py-2.5 text-xs font-medium focus:outline-none focus:bg-white focus:border-[#00E5FF]"
          >
            {AWARD_LEVELS.map((lvl) => (
              <option key={lvl} value={lvl}>{lvl}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleAddAward}
            disabled={saving || !title.trim()}
            className="sm:col-span-2 bg-slate-900 hover:bg-[#132F4C] disabled:bg-slate-200 disabled:text-slate-400 text-white text-[11px] font-bold uppercase tracking-wider rounded-lg px-3 py-2.5 flex items-center justify-center gap-1.5 transition-colors"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <><Plus size={14} /> Add</>}
          </button>
        </div>
      )}
    </div>
  );

  if (embeddedInModal) {
    return (
      <div>
        <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 mb-3 border-b border-slate-200 pb-2">
          3. Awards &amp; Accolades
        </h4>
        {content}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 md:p-8 space-y-5">
      <div className="flex items-center justify-between border-b border-slate-200/80 pb-4">
        <h3 className="text-lg font-bold text-[#0A192F] font-display uppercase tracking-tight flex items-center gap-2">
          <Award className="text-[#007A99]" size={18} /> Awards &amp; Accolades
        </h3>
        <span className="text-xs font-bold text-[#475569] uppercase font-metric tabular-nums">
          {awards.length} {awards.length === 1 ? 'Honor' : 'Honors'}
        </span>
      </div>
      {content}
    </div>
  );
};