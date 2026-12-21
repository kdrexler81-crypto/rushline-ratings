// src/components/SocialBioToolkit.jsx
import React, { useState, useMemo } from 'react';
import {
  Copy,
  Check,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Share2,
} from 'lucide-react';
import { getPlayerProfileUrl } from '../config/site';

const displayFont = { fontFamily: "'Barlow Condensed', 'Chakra Petch', 'Inter', sans-serif" };

export const SocialBioToolkit = ({ player, profileUrl }) => {
  const [copiedBio, setCopiedBio] = useState(false);

  if (!player) return null;

  // Canonical public profile URL (always resolves to rushlineratings.com)
  const directProfileUrl = profileUrl || getPlayerProfileUrl(player.id);

  const schoolName = player.highSchool || player.school || '';
  const hasCoreInfo = Boolean(
    player.gradYear && player.primaryPos && player.gpa && (schoolName || player.state)
  );
  const hasFilm = Boolean(player.hudlLink && player.hudlLink.trim());
  const hasGuardianEmail = Boolean(player.hasGuardianEmail || (player.guardianEmail && player.guardianEmail.trim()));
  const hasSocials = Boolean(
    player.twitter || player.instagram || player.tiktok || player.youtube
  );

  const checklist = [
    {
      label: 'Class, Position, GPA & School filled out',
      done: hasCoreInfo,
      hint: 'Missing one of: Grad Year, Position, GPA, or High School.',
    },
    {
      label: 'Highlight Film (Hudl / YouTube) added',
      done: hasFilm,
      hint: 'Add your highlight link, then pin that same video to the top of your IG & X.',
      doneHint: 'Pro tip: Pin this same highlight video to the top of your IG & X profiles.',
    },
    {
      label: 'Parent/Guardian Email verified for coach messages',
      done: hasGuardianEmail,
      hint: 'Coaches cannot message you until a Parent/Guardian email is linked.',
    },
    {
      label: 'Social handles linked (IG / X / YouTube)',
      done: hasSocials,
      hint: 'Add your Instagram or X handle so coaches can follow your film.',
    },
  ];

  const completedCount = checklist.filter((item) => item.done).length;

  const formattedBio = useMemo(() => {
    const positions = [player.primaryPos, player.secondaryPos]
      .filter(Boolean)
      .join(' / ');
    const line1 = [
      player.gradYear ? `Class of ${player.gradYear}` : null,
      positions || null,
    ]
      .filter(Boolean)
      .join(' | ');

    const schoolLoc = schoolName
      ? `${schoolName}${player.state ? ` (${player.state})` : ''}`
      : player.city && player.state
      ? `${player.city}, ${player.state}`
      : player.state || '';

    const line2 = [
      player.gpa ? `${player.gpa} GPA` : null,
      schoolLoc || null,
    ]
      .filter(Boolean)
      .join(' | ');

    const hasScore = player.dnaScore && Number(player.dnaScore) > 0;

    return [
      line1 ? `🏈 ${line1}` : null,
      line2 ? `📚 ${line2}` : null,
      hasScore ? `⚡ RushLine Score: ${player.dnaScore}` : null,
      '🎥 Film, Metrics & Coach Contact 👇',
      directProfileUrl.replace(/^https?:\/\//, ''),
    ]
      .filter(Boolean)
      .join('\n');
  }, [player, schoolName, directProfileUrl]);

  const copyText = async (text, setFlag) => {
    try {
      await navigator.clipboard.writeText(text);
      setFlag(true);
      setTimeout(() => setFlag(false), 2200);
    } catch {
      alert('Could not copy automatically—please highlight and copy the text manually.');
    }
  };

  return (
    <div className="w-full max-w-full bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
      {/* Header */}
      <div className="bg-slate-900 text-white p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 border-b border-slate-800">
        <div className="flex items-center gap-3 sm:gap-3.5 min-w-0 flex-1">
          <div className="p-2.5 sm:p-3 bg-white/10 rounded-2xl shrink-0">
            <Sparkles size={20} className="text-[#007A99] sm:w-[22px] sm:h-[22px]" />
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400 block break-words">
              10-Second Coach Eye Test
            </span>
            <h3
              className="text-base sm:text-xl font-extrabold uppercase tracking-tight leading-snug break-words"
              style={displayFont}
            >
              Recruiting Bio & Social Readiness
            </h3>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`text-xs font-black uppercase tracking-wider px-3.5 py-1.5 rounded-full ${
              completedCount === checklist.length
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
            }`}
          >
            {completedCount} / {checklist.length} Ready
          </span>
        </div>
      </div>

      <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6">
        {/* LEFT: 10-SECOND READINESS CHECKLIST */}
        <div className="space-y-3 min-w-0">
          <h4
            className="text-xs font-extrabold uppercase tracking-widest text-slate-500 mb-3"
            style={displayFont}
          >
            10-Second Readiness Checklist
          </h4>
          {checklist.map((item, idx) => (
            <div
              key={idx}
              className="w-full max-w-full overflow-hidden p-3.5 rounded-xl border bg-slate-50/70 border-slate-200/80 flex items-start gap-3"
            >
              {item.done ? (
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle size={18} className="text-rose-500 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1">
                <p
                  className={`text-xs font-extrabold break-words ${
                    item.done ? 'text-emerald-950' : 'text-rose-950'
                  }`}
                >
                  {item.label}
                </p>
                {!item.done && item.hint && (
                  <p className="text-[11px] font-semibold text-rose-700 mt-0.5 leading-snug break-words">
                    {item.hint}
                  </p>
                )}
                {item.done && item.doneHint && (
                  <p className="text-[11px] font-semibold text-emerald-700 mt-0.5 leading-snug break-words">
                    {item.doneHint}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* RIGHT: 1-CLICK BIO GENERATOR */}
        <div className="flex flex-col min-w-0">
          <div className="w-full max-w-full overflow-hidden bg-slate-50/70 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 h-full flex flex-col justify-between">
            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 flex items-center gap-1.5 min-w-0">
                <Share2 size={13} className="text-[#007A99] shrink-0" /> Copy-Paste IG / X Bio
              </span>
              <button
                type="button"
                onClick={() => copyText(formattedBio, setCopiedBio)}
                className="min-h-[40px] bg-[#0A192F] hover:bg-[#132F4C] text-white text-[10px] font-extrabold uppercase tracking-wider px-3.5 py-2 rounded-xl flex items-center gap-1.5 transition-colors shadow-sm shrink-0"
              >
                {copiedBio ? (
                  <>
                    <Check size={13} /> Copied Bio!
                  </>
                ) : (
                  <>
                    <Copy size={13} /> Copy Bio
                  </>
                )}
              </button>
            </div>

            <pre className="w-full max-w-full bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 text-xs font-semibold text-slate-800 whitespace-pre-wrap break-words [overflow-wrap:anywhere] overflow-x-auto leading-relaxed font-sans select-all flex-1">
              {formattedBio}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};