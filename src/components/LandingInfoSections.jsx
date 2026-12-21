// src/components/LandingInfoSections.jsx
import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { GraduationCap, ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useCollegeActions } from '../hooks/useCollegeActions';
import { useCollegeCount } from '../hooks/useCollegeCount';
import { CollegeTradingCard } from './CollegeTradingCard';
import { CoachEmailModal } from './CoachEmailModal';

const getTimestampMs = (school = {}) => {
  const raw = school.createdAt ?? school.addedAt ?? school.updatedAt ?? 0;
  if (raw && typeof raw.toMillis === 'function') return raw.toMillis();
  if (raw && typeof raw.seconds === 'number') return raw.seconds * 1000;
  return Number(raw) || 0;
};

export const LandingInfoSections = ({ colleges = [] }) => {
  const navigate = useNavigate();
  const { db, appId, authUser, authRole, players, playerPiiById, familyData, user } = useApp();
  const { collegeCountExact, collegeCountLabel } = useCollegeCount(colleges.length);
  const [emailModalSchool, setEmailModalSchool] = useState(null);

  const hasValidRole = ['admin', 'recruiter', 'scout', 'parent', 'athlete'].includes(authRole);
  const isLocked = !hasValidRole;

  const activeEmail = (familyData?.email || authUser?.email || user?.email || '').toLowerCase();
  const activeUid = authUser?.uid || familyData?.uid || null;
  const linkedPlayer = useMemo(() => {
    if (!['parent', 'athlete'].includes(authRole) || !Array.isArray(players)) return null;
    const matched =
      players.find(
        (p) =>
          (activeUid && (p.athleteUid === activeUid || p.guardianUid === activeUid)) ||
          (familyData?.athleteId && p.id === familyData.athleteId) ||
          Boolean(playerPiiById?.[p.id])
      ) || null;
    if (!matched) return null;
    const pii = playerPiiById?.[matched.id];
    return pii ? { ...matched, ...pii } : matched;
  }, [authRole, players, activeUid, familyData?.athleteId, playerPiiById]);

  const {
    isTargetSchool,
    toggleTargetSchool,
    reportOutdatedSchool,
    savingTarget
  } = useCollegeActions({
    db,
    appId,
    linkedPlayer,
    userEmail: activeEmail
  });

  // Pull the 4 most recently added college programs
  const newestColleges = useMemo(() => {
    if (!Array.isArray(colleges) || colleges.length === 0) return [];
    return [...colleges]
      .sort((a, b) => {
        const diff = getTimestampMs(b) - getTimestampMs(a);
        if (diff !== 0) return diff;
        return String(b.id || '').localeCompare(String(a.id || ''));
      })
      .slice(0, 4);
  }, [colleges]);

  return (
    <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 py-12 md:py-16 overflow-x-clip box-border">
      {/* 1. RECENTLY ADDED COLLEGE PROGRAMS */}
      <section className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="min-w-0">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#007A99] flex items-center gap-2">
              <GraduationCap size={15} /> National Program Directory
            </span>
            <h2 className="text-3xl sm:text-5xl font-bold tracking-tight leading-tight text-[#0A192F] font-display uppercase mt-2">
              Recently Added College Programs
            </h2>
          </div>

          <button
            type="button"
            onClick={() => navigate('/colleges')}
            className="min-h-[46px] w-full sm:w-auto justify-center inline-flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white bg-[#0A192F] hover:bg-[#132F4C] px-6 py-3 rounded-xl transition-colors shadow-xs self-stretch sm:self-auto"
          >
            Browse All <span className="font-metric tabular-nums">{colleges.length > 0 ? collegeCountExact : collegeCountLabel}</span> Schools <ArrowRight size={15} />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 md:gap-8">
          {newestColleges.map((school, idx) => (
            <CollegeTradingCard
              key={school.id || `${school.name}-${idx}`}
              school={school}
              isLocked={isLocked}
              starred={isTargetSchool(school.name)}
              savingTarget={savingTarget === school.name}
              canStar={Boolean(linkedPlayer)}
              onToggleStar={toggleTargetSchool}
              onReport={reportOutdatedSchool}
              onEmailClick={(s) => setEmailModalSchool(s)}
            />
          ))}
        </div>
      </section>

      {/* SHARED WEBMAIL LAUNCHER MODAL */}
      <CoachEmailModal
        college={emailModalSchool}
        athlete={linkedPlayer}
        onClose={() => setEmailModalSchool(null)}
      />
    </div>
  );
};