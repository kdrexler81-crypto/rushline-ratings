// src/pages/CollegeDirectory.jsx
import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Search, MapPin, GraduationCap, Lock, Mail, User, Phone, ClipboardList,
  ExternalLink, Building2, Filter, ArrowLeft, Eye, EyeOff, Star, Flag,
  X, Copy, Check, Send
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useColleges } from '../hooks/useColleges';
import { useCollegeCount } from '../hooks/useCollegeCount';
import { useCollegeActions } from '../hooks/useCollegeActions';
import { CollegeLogo } from '../components/CollegeLogo';
import { CollegeTradingCard, getQuestionnaireUrl } from '../components/CollegeTradingCard';
import { CoachEmailModal } from '../components/CoachEmailModal';
import { getPlayerProfileUrl } from '../config/site';
import { usePageMeta } from '../hooks/usePageMeta';
import { getSeoForPath } from '../config/seo';
import { DIVISION_HUBS, buildItemListJsonLd, getCollegeSlug, getConferenceSlug, findStateByCode } from '../utils/pseo';
import { getRegionForState } from '../utils/eventsHub';

const DIVISIONS = [
  { value: 'All', label: 'All Divisions' },
  { value: 'NCAA DI', label: 'NCAA Division I' },
  { value: 'NCAA DII', label: 'NCAA Division II' },
  { value: 'NCAA DIII', label: 'NCAA Division III' },
  { value: 'NAIA', label: 'NAIA' },
  { value: 'NJCAA', label: 'NJCAA (JuCo)' },
  { value: '3C2A', label: '3C2A (Cali JuCo)' },
  { value: 'USCAA', label: 'USCAA' },
  { value: 'Club', label: 'Club' },
];

const ensureHttps = (url = '') => {
  const clean = String(url || '').trim();
  if (!clean) return '';
  return /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
};

const matchesCollegeDivision = (college, divisionValue) => {
  if (!divisionValue || divisionValue === 'All') return true;
  return new RegExp(`\\b${divisionValue}\\b`, 'i').test(college?.division || '');
};

const matchesCollegeState = (college, stateValue) => {
  if (!stateValue || stateValue === 'All') return true;
  return (college?.state || '').trim().toUpperCase() === stateValue.trim().toUpperCase();
};

const getScopedConferences = (colleges, divisionValue, stateValue) => {
  const conferences = new Set(
    (colleges || [])
      .filter((c) => matchesCollegeDivision(c, divisionValue) && matchesCollegeState(c, stateValue))
      .map((c) => String(c.conference || '').trim())
      .filter(Boolean)
  );
  return ['All', ...Array.from(conferences).sort((a, b) => a.localeCompare(b))];
};

export const CollegeDirectory = ({ onBack }) => {
  const navigate = useNavigate();
  const { db, appId, isFirebaseActive, authUser, authRole, players, playerPiiById, familyData, user } = useApp();
  const { colleges: COLLEGES_DB, loadingColleges } = useColleges(db, appId, isFirebaseActive);
  const { collegeCount, collegeCountExact, collegeCountLabel } = useCollegeCount(COLLEGES_DB.length);
  const directorySeo = useMemo(() => {
    const base = getSeoForPath('/colleges', collegeCount);
    return {
      ...base,
      jsonLd: buildItemListJsonLd({
        name: "College Women's Flag Football Directory",
        urlPath: '/colleges',
        description: base.description,
        items: COLLEGES_DB.slice(0, 50).map((c) => ({
          name: c.name,
          url: `/colleges/program/${getCollegeSlug(c)}`,
        })),
      }),
    };
  }, [collegeCount, COLLEGES_DB]);
  usePageMeta(directorySeo);

  // Find the logged-in family/athlete's linked player profile (for Target Schools & Email Template)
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
    targetSchools,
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

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDivision, setSelectedDivision] = useState('All');
  const [selectedConference, setSelectedConference] = useState('All');
  const [selectedState, setSelectedState] = useState('All');
  const [quickScope, setQuickScope] = useState('all'); // 'my_state' | 'nearby_region' | 'all' | 'custom'
  const [quickScopeTouched, setQuickScopeTouched] = useState(false);
  const [showTargetsOnly, setShowTargetsOnly] = useState(false);
  const [showQuestionnaireOnly, setShowQuestionnaireOnly] = useState(false);
  const [showRecruitingOnly, setShowRecruitingOnly] = useState(false);
  const [forceBlurPreview, setForceBlurPreview] = useState(false);

  const athleteStateCode = (linkedPlayer?.state || '').trim().toUpperCase();
  const athleteStateName = findStateByCode(athleteStateCode)?.stateName || athleteStateCode;
  const athleteRegion = getRegionForState(athleteStateCode);
  const activeNearbyRegion =
    athleteRegion && athleteRegion !== 'Other'
      ? athleteRegion
      : selectedState !== 'All' && getRegionForState(selectedState) !== 'Other'
      ? getRegionForState(selectedState)
      : 'Northeast';

  // Auto-select "My State" when the logged-in athlete has a state on file
  useEffect(() => {
    if (authRole === 'athlete' && athleteStateCode && !quickScopeTouched) {
      setQuickScope('my_state');
      setSelectedState(athleteStateCode);
    }
  }, [authRole, athleteStateCode, quickScopeTouched]);

  const questionnaireCount = useMemo(
    () =>
      COLLEGES_DB.filter((c) =>
        Boolean(ensureHttps(c.questionnaireUrl || c.questionnaire || c.recruitUrl || ''))
      ).length,
    [COLLEGES_DB]
  );

  const recruitingCount = useMemo(
    () => COLLEGES_DB.filter((c) => Boolean(c.activelyRecruiting)).length,
    [COLLEGES_DB]
  );

  // Email Coach Modal State
  const [emailModalSchool, setEmailModalSchool] = useState(null);
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [copiedEmail, setCopiedEmail] = useState(false);

  const openEmailModal = (school) => {
    const coachFirst = school.coach ? school.coach.split(' ')[0] : 'Coach';
    const athleteName = linkedPlayer?.name || '[Athlete Name]';
    const gradYear = linkedPlayer?.gradYear || '[Grad Year]';
    const pos = linkedPlayer?.primaryPos || '[Position]';
    const score = linkedPlayer?.dnaScore ? ` | RushLine Score: ${linkedPlayer.dnaScore}` : '';
    const gpa = linkedPlayer?.gpa ? ` | GPA: ${linkedPlayer.gpa}` : '';
    const profileUrl = getPlayerProfileUrl(linkedPlayer?.id);

    setEmailModalSchool(school);
    setEmailSubject(
      `${athleteName} | Class of ${gradYear} ${pos} — ${school.name} Women's Flag Football`
    );
    setEmailBody(
      `Coach ${coachFirst},\n\n` +
      `My name is ${athleteName} (Class of ${gradYear}, ${pos}${gpa}${score}). I am very interested in ${school.name}'s Women's Flag Football program and would love to learn more about your recruiting process and upcoming camps.\n\n` +
      `You can view my verified laser-timed metrics, highlight film, and academic profile here:\n${profileUrl}\n\n` +
      `Thank you for your time and consideration!\n\n` +
      `Best regards,\n${athleteName}`
    );
    setCopiedEmail(false);
  };

  const handleCopyEmail = () => {
    navigator.clipboard.writeText(`Subject: ${emailSubject}\n\n${emailBody}`);
    setCopiedEmail(true);
    setTimeout(() => setCopiedEmail(false), 2000);
  };

  const hasValidRole = ['admin', 'recruiter', 'scout', 'parent', 'athlete'].includes(authRole);
  const isLocked = !hasValidRole || forceBlurPreview;

  const availableStates = useMemo(() => {
    const states = new Set(
      COLLEGES_DB.map((c) => (c.state || '').trim().toUpperCase()).filter(Boolean)
    );
    return ['All', ...Array.from(states).sort()];
  }, [COLLEGES_DB]);

  const availableConferences = useMemo(
    () => getScopedConferences(COLLEGES_DB, selectedDivision, selectedState),
    [COLLEGES_DB, selectedDivision, selectedState]
  );

  const syncConferenceToScope = (nextDivision, nextState) => {
    if (selectedConference === 'All') return;
    const nextScopedConfs = getScopedConferences(COLLEGES_DB, nextDivision, nextState);
    const stillValid = nextScopedConfs.some(
      (conf) => conf !== 'All' && conf.toLowerCase() === selectedConference.toLowerCase()
    );
    if (!stillValid) {
      setSelectedConference('All');
    }
  };

  const handleDivisionChange = (nextDivision) => {
    setSelectedDivision(nextDivision);
    syncConferenceToScope(nextDivision, selectedState);
  };

  const handleStateChange = (nextState) => {
    setQuickScopeTouched(true);
    setSelectedState(nextState);
    if (nextState === 'All') {
      setQuickScope('all');
    } else if (athleteStateCode && nextState === athleteStateCode) {
      setQuickScope('my_state');
    } else {
      setQuickScope('custom');
    }
    syncConferenceToScope(selectedDivision, nextState);
  };

  const handleQuickScopeSelect = (scope) => {
    setQuickScopeTouched(true);
    setQuickScope(scope);
    if (scope === 'my_state' && athleteStateCode) {
      setSelectedState(athleteStateCode);
      syncConferenceToScope(selectedDivision, athleteStateCode);
    } else {
      setSelectedState('All');
      syncConferenceToScope(selectedDivision, 'All');
    }
  };

  useEffect(() => {
    if (selectedConference === 'All') return;
    const stillAvailable = availableConferences.some(
      (conf) => conf !== 'All' && conf.toLowerCase() === selectedConference.toLowerCase()
    );
    if (!stillAvailable) {
      setSelectedConference('All');
    }
  }, [availableConferences, selectedConference]);

  const filteredColleges = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return COLLEGES_DB.filter((c) => {
      const needsText = Array.isArray(c.recruitingNeeds) ? c.recruitingNeeds.join(' ').toLowerCase() : '';
      const confValue = String(c.conference || '').trim();
      const confSlug = String(c.conferenceSlug || getConferenceSlug(confValue)).toLowerCase();
      const matchesSearch =
        !term ||
        (c.name || '').toLowerCase().includes(term) ||
        (c.city || '').toLowerCase().includes(term) ||
        (c.state || '').toLowerCase().includes(term) ||
        (c.division || '').toLowerCase().includes(term) ||
        confValue.toLowerCase().includes(term) ||
        confSlug.includes(term) ||
        needsText.includes(term);

      const matchesDiv = matchesCollegeDivision(c, selectedDivision);

      const matchesConference =
        selectedConference === 'All' ||
        confValue.toLowerCase() === selectedConference.toLowerCase();

      const matchesState =
        quickScope === 'nearby_region'
          ? getRegionForState(c.state) === activeNearbyRegion
          : matchesCollegeState(c, selectedState);

      const matchesTarget = !showTargetsOnly || isTargetSchool(c.name);
      const matchesQuestionnaire =
        !showQuestionnaireOnly ||
        Boolean(ensureHttps(c.questionnaireUrl || c.questionnaire || c.recruitUrl || ''));
      const matchesRecruiting = !showRecruitingOnly || Boolean(c.activelyRecruiting);

      return matchesSearch && matchesDiv && matchesConference && matchesState && matchesTarget && matchesQuestionnaire && matchesRecruiting;
    }).sort((a, b) => {
      if (Boolean(b.activelyRecruiting) !== Boolean(a.activelyRecruiting)) {
        return b.activelyRecruiting ? 1 : -1;
      }
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [COLLEGES_DB, searchTerm, selectedDivision, selectedConference, selectedState, quickScope, activeNearbyRegion, showTargetsOnly, showQuestionnaireOnly, showRecruitingOnly, targetSchools]);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#F8FAFC] text-[#0A192F] pb-24 animate-in fade-in">
      {/* FULL-BLEED MIDNIGHT NAVY HERO BAND */}
      <section className="bg-[#0A192F] text-white border-b border-[#132F4C] pt-10 pb-20 md:pt-14 md:pb-24">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 box-border">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <button
              onClick={() => (onBack ? onBack() : navigate('/'))}
              className="flex items-center gap-2 text-[#B8C4D0] hover:text-[#00E5FF] transition-colors text-sm font-semibold uppercase tracking-wider"
            >
              <ArrowLeft size={16} /> Back to Hub
            </button>

            {hasValidRole && (
              <button
                onClick={() => setForceBlurPreview(!forceBlurPreview)}
                className={`text-sm font-bold px-4 py-2.5 rounded-xl border flex items-center gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${
                  forceBlurPreview
                    ? 'bg-[#00E5FF] text-[#0A192F] border-[#00E5FF]'
                    : 'bg-[#132F4C] text-white border-slate-700/60 hover:border-[#00E5FF]'
                }`}
              >
                {forceBlurPreview ? (
                  <>
                    <Eye size={15} /> Exit Guest Preview
                  </>
                ) : (
                  <>
                    <EyeOff size={15} /> Preview Public Blur
                  </>
                )}
              </button>
            )}
          </div>

          <div className="max-w-3xl">
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF] flex items-center gap-2 mb-3">
              <GraduationCap size={15} /> National Recruiting Directory
            </span>
            <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold tracking-tight text-white mb-4 font-display uppercase leading-[1.04]">
              College Women&apos;s Flag Football Database
            </h1>
            <p className="text-[15px] sm:text-base text-[#B8C4D0] leading-relaxed max-w-2xl">
              Browse all <span className="font-metric font-bold text-white tabular-nums">{COLLEGES_DB.length > 0 ? collegeCountExact : collegeCountLabel}</span> active and emerging collegiate women&apos;s flag football programs across NCAA, NAIA, and JuCo divisions. Direct coaching staff contact info unlocks for signed-in families and athletes.
            </p>
          </div>
        </div>
      </section>

      {/* FILTER BAR & TRADING-CARD GRID */}
      <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 -mt-10 relative z-10 box-border">
        <div className="bg-white rounded-2xl p-6 md:p-8 border border-slate-200/80 shadow-sm mb-10">
          {/* 3-BUTTON QUICK FILTER PILL BAR: MY STATE / NEARBY REGION / ALL SCHOOLS */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-5 mb-5 border-b border-slate-200/80">
            <div
              data-testid="colleges-quick-filter-bar"
              role="group"
              aria-label="Quick location filter"
              className="flex flex-wrap items-center gap-2"
            >
              <button
                type="button"
                data-testid="colleges-quick-my-state"
                disabled={!athleteStateCode}
                title={
                  athleteStateCode
                    ? `Filter to colleges in ${athleteStateName}`
                    : 'Sign in with a state on your profile to filter by My State'
                }
                aria-pressed={quickScope === 'my_state'}
                onClick={() => handleQuickScopeSelect('my_state')}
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
                data-testid="colleges-quick-nearby-region"
                aria-pressed={quickScope === 'nearby_region'}
                onClick={() => handleQuickScopeSelect('nearby_region')}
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
                data-testid="colleges-quick-all"
                aria-pressed={quickScope === 'all'}
                onClick={() => handleQuickScopeSelect('all')}
                className={`min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-full text-xs sm:text-sm font-bold uppercase tracking-wider border transition-colors font-metric tabular-nums focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${
                  quickScope === 'all'
                    ? 'bg-[#0A192F] text-[#00E5FF] border-[#00E5FF] shadow-xs'
                    : 'bg-[#F8FAFC] text-[#0A192F] border-slate-200/80 hover:border-[#007A99]'
                }`}
              >
                All Schools ({COLLEGES_DB.length > 0 ? collegeCountExact : collegeCountLabel})
              </button>
            </div>

            {!athleteStateCode && (
              <span className="text-xs font-medium text-[#475569]">
                Pick a state below or sign in to auto-filter to your home state.
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-center">
            <div className="sm:col-span-2 lg:col-span-4 relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={17} />
              <input
                type="text"
                aria-label="Search colleges by school, city, state, or conference"
                data-testid="college-directory-search"
                placeholder="Search school, city, state, or conference..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-[#F8FAFC] border border-slate-200/80 text-[#0A192F] placeholder-slate-400 rounded-xl pl-11 pr-4 py-3 text-base sm:text-[15px] font-medium focus:bg-white focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
              />
            </div>

            <div className="lg:col-span-3 flex items-center gap-2.5">
              <Filter size={16} className="text-slate-400 shrink-0 hidden sm:block" />
              <select
                aria-label="Filter by division"
                data-testid="college-division-filter"
                value={selectedDivision}
                onChange={(e) => handleDivisionChange(e.target.value)}
                className="w-full bg-[#F8FAFC] border border-slate-200/80 rounded-xl px-4 py-3 text-base sm:text-[15px] font-semibold text-[#0A192F] focus:bg-white focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
              >
                {DIVISIONS.map((div) => (
                  <option key={div.value} value={div.value}>{div.label}</option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3">
              <select
                aria-label="Filter by conference"
                data-testid="college-conference-filter"
                data-colleges-hydrated={loadingColleges ? 'false' : 'true'}
                value={selectedConference}
                disabled={availableConferences.length <= 1}
                onChange={(e) => setSelectedConference(e.target.value)}
                className="w-full bg-[#F8FAFC] border border-slate-200/80 rounded-xl px-4 py-3 text-base sm:text-[15px] font-semibold text-[#0A192F] focus:bg-white focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {availableConferences.map((conf) => (
                  <option key={conf} value={conf}>
                    {conf === 'All' ? 'All Conferences' : conf}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2">
              <select
                aria-label="Filter by state"
                data-testid="college-state-filter"
                value={selectedState}
                onChange={(e) => handleStateChange(e.target.value)}
                className="w-full bg-[#F8FAFC] border border-slate-200/80 rounded-xl px-4 py-3 text-base sm:text-[15px] font-semibold text-[#0A192F] focus:bg-white focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
              >
                {availableStates.map((st) => (
                  <option key={st} value={st}>{st === 'All' ? 'All States' : st}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 mt-5 pt-5 border-t border-slate-200/80 text-sm font-medium text-[#475569]">
            <div className="flex flex-wrap items-center gap-3">
              <span>
                Showing <span className="font-metric font-bold text-[#0A192F] tabular-nums">{filteredColleges.length}</span> of{' '}
                <span className="font-metric font-bold text-[#0A192F] tabular-nums">{COLLEGES_DB.length}</span> programs
              </span>

              {linkedPlayer && (
                <button
                  type="button"
                  onClick={() => setShowTargetsOnly(!showTargetsOnly)}
                  className={`min-h-[44px] sm:min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-bold transition-colors border focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${
                    showTargetsOnly
                      ? 'bg-[#0A192F] text-[#00E5FF] border-[#00E5FF]'
                      : 'bg-white text-[#0A192F] border-slate-200/80 hover:border-[#0A192F]'
                  }`}
                >
                  <Star size={14} className={showTargetsOnly ? 'fill-[#00E5FF] text-[#00E5FF]' : 'text-[#007A99]'} />
                  My Target Schools (<span className="font-metric tabular-nums">{targetSchools.length}</span>)
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowQuestionnaireOnly(!showQuestionnaireOnly)}
                className={`min-h-[44px] sm:min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-bold transition-colors border focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${
                  showQuestionnaireOnly
                    ? 'bg-[#0A192F] text-white border-[#00E5FF]'
                    : 'bg-white text-[#0A192F] border-slate-200/80 hover:border-[#007A99] hover:text-[#007A99]'
                }`}
              >
                <ClipboardList size={14} className={showQuestionnaireOnly ? 'text-[#00E5FF]' : 'text-[#007A99]'} />
                Has Questionnaire (<span className="font-metric tabular-nums">{questionnaireCount}</span>)
              </button>

              <button
                type="button"
                onClick={() => setShowRecruitingOnly(!showRecruitingOnly)}
                className={`min-h-[44px] sm:min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-bold transition-colors border focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${
                  showRecruitingOnly
                    ? 'bg-[#0A192F] text-[#00E5FF] border-[#00E5FF]'
                    : 'bg-white text-[#0A192F] border-slate-200/80 hover:border-[#007A99] hover:text-[#007A99]'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${showRecruitingOnly ? 'bg-[#00E5FF]' : 'bg-[#007A99] animate-pulse'}`} />
                Actively Recruiting (<span className="font-metric tabular-nums">{recruitingCount}</span>)
              </button>
            </div>

            {isLocked && (
              <span className="flex items-center gap-2 text-[#007A99] font-semibold text-sm">
                <Lock size={14} /> Sign in via Menu to unlock Coach Names, Phones &amp; Emails
              </span>
            )}
          </div>
        </div>

        {/* VERTICAL TRADING-CARD GRID */}
        {filteredColleges.length === 0 ? (
          <div className="bg-white rounded-2xl p-12 text-center border border-slate-200/80">
            <Building2 size={36} className="mx-auto text-slate-400 mb-3" />
            <h3 className="text-xl font-bold text-[#0A192F] font-display uppercase mb-2">No Programs Match Your Filters</h3>
            <p className="text-sm text-[#475569]">
              Try clearing your search or switching to All Divisions / All Conferences / All States.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 md:gap-8">
            {filteredColleges.map((school, idx) => (
              <CollegeTradingCard
                key={school.id || idx}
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
        )}
        {/* DIVISION HUB QUICK LINKS + FREE PROFILE CTA */}
        <div className="mt-12 pt-8 border-t border-slate-200/80 space-y-8">
          <div>
            <h2 className="text-base font-bold uppercase tracking-wider text-[#0A192F] font-display mb-3">
              Browse Dedicated Division &amp; State Hubs
            </h2>
            <div className="flex flex-wrap gap-2.5">
              {DIVISION_HUBS.map((div) => (
                <Link
                  key={div.slug}
                  to={`/colleges/division/${div.slug}`}
                  className="min-h-[44px] sm:min-h-[40px] inline-flex items-center px-3.5 py-2 rounded-xl bg-white border border-slate-200/80 hover:border-[#007A99] text-sm font-semibold text-[#0A192F] transition-colors"
                >
                  {div.shortLabel}
                </Link>
              ))}
              <Link
                to="/high-school-flag-football-sanctioning-tracker"
                className="min-h-[44px] sm:min-h-[40px] inline-flex items-center px-3.5 py-2 rounded-xl bg-[#0A192F] text-[#00E5FF] border border-[#132F4C] text-sm font-bold transition-colors"
              >
                50-State HS Sanctioning Tracker →
              </Link>
            </div>
          </div>

          <div
            data-testid="pseo-conversion-cta"
            className="bg-[#0A192F] text-white rounded-2xl border border-[#132F4C] p-6 md:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
          >
            <div className="max-w-2xl">
              <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#00E5FF]">
                Free Recruiting Profile
              </span>
              <h3 className="text-2xl font-bold uppercase tracking-tight text-white font-display mt-1">
                Build Your Target List Across All {collegeCountLabel} Programs
              </h3>
              <p className="text-sm sm:text-[15px] text-[#B8C4D0] mt-2 leading-relaxed">
                Sign up free to star target colleges, unlock direct recruiting email templates, and share verified laser-timed metrics with college flag coaches.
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
      </div>

      <CoachEmailModal
        college={emailModalSchool}
        athlete={linkedPlayer}
        onClose={() => setEmailModalSchool(null)}
      />
    </div>
  );
};