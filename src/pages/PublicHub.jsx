// src/pages/PublicHub.jsx
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import {
  Activity, Megaphone, ExternalLink, Globe,
  Calendar, ChevronRight, Zap, Search, Lock, Video
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useColleges } from '../hooks/useColleges';
import { useCollegeCount } from '../hooks/useCollegeCount';
import { HeroSlideshow } from '../components/HeroSlideshow';
import { FeaturedAthleteBanner } from '../components/FeaturedAthleteBanner';
import { LandingInfoSections } from '../components/LandingInfoSections';
import { HomepageShowcase } from '../components/HomepageShowcase';
import { HeroPhoneShowcase } from '../components/showcase/HeroPhoneShowcase';
import { WhyJoinRushLineBand } from '../components/showcase/WhyJoinRushLineBand';
import { PhoneCalloutShowcase } from '../components/showcase/PhoneCalloutShowcase';
import { CodedUiPreviewCards } from '../components/showcase/CodedUiPreviewCards';
import { EventFilmBanner } from '../components/showcase/EventFilmBanner';
import { LiveOnRushLineBand } from '../components/showcase/LiveOnRushLineBand';
import { VerificationBadge } from '../components/VerificationBadge';
import { AthleteAvatar } from '../components/AthleteAvatar';
import { InfoTooltip, RUSHLINE_SCORE_TOOLTIP } from '../components/InfoTooltip';
import { usePageMeta } from '../hooks/usePageMeta';
import { getSeoForPath } from '../config/seo';
import { isMiddleSchool, getGradeFromGradYear } from '../utils/dnaScore';
import {
  getResolvedRushLineScore,
  formatResolvedRushLineScore,
} from '../utils/ratingBenchmarks';
import {
  PUBLIC_LEADERBOARD_MIN_SCORE,
  PUBLIC_LEADERBOARD_MAX_ENTRIES,
  resolvePublicScoreVisibility,
  getHiddenPublicScoreLabel,
} from '../utils/scoreVisibility';
import {
  isAthleteVerified,
  isPreviewUnbackfilled,
  isPreviewEntryVerified,
  getVerifiedEventAttribution,
} from '../config/verification';
import { safeHttpUrl } from '../utils/safeUrl';
import { sortApprovedNews, formatNewsDate } from '../utils/newsWire';

const LOCKED_SPLIT_TOOLTIP = 'Sign up for a free account to view full combine splits';

const PLACEHOLDER_GATED_RANKS = [
  { rank: 6, pos: 'WR', year: '28', state: 'NJ', score: '8.4' },
  { rank: 7, pos: 'DB', year: '27', state: 'FL', score: '8.3' },
  { rank: 8, pos: 'QB', year: '28', state: 'TX', score: '8.2' },
  { rank: 9, pos: 'ATH', year: '29', state: 'CA', score: '8.1' },
  { rank: 10, pos: 'RUSH', year: '27', state: 'NY', score: '8.0' },
];

// HELPER FUNCTIONS
const getCategoryBadge = (category) => {
  switch (category) {
    case 'ANNOUNCEMENT': return 'bg-[#0A192F] text-[#00E5FF] border-[#132F4C]';
    case 'COMBINE': return 'bg-[#132F4C] text-white border-[#00E5FF]/40';
    case 'RECRUITING': return 'bg-[#0A192F] text-white border-[#132F4C]';
    case 'GLOBAL': return 'bg-[#0A192F] text-[#00E5FF] border-[#132F4C]';
    case 'COLLEGE': return 'bg-[#132F4C] text-white border-[#132F4C]';
    case 'INDUSTRY': return 'bg-slate-100 text-[#0A192F] border-[#B8C4D0]';
    default: return 'bg-slate-100 text-[#0A192F] border-[#B8C4D0]';
  }
};

const getRankColorClass = (index) => {
  if (index === 0) return 'text-[#007A99]';
  if (index === 1) return 'text-[#0A192F]';
  if (index === 2) return 'text-[#132F4C]';
  return 'text-slate-500';
};

const getNewsIcon = (news) => {
  if (news.source === 'web') return <Globe size={17} className="text-[#007A99]" />;
  if (news.category === 'COMBINE') return <Zap size={17} className="text-[#0A192F]" />;
  return <Megaphone size={17} className="text-[#0A192F]" />;
};

export const PublicHub = ({ onSelect, onOpenLogin }) => {
  const location = useLocation();
  const isLeaderboardPath = location.pathname === '/leaderboard';
  usePageMeta(getSeoForPath(isLeaderboardPath ? '/leaderboard' : '/'));

  const {
    db,
    appId,
    players,
    leaderboardPreview,
    leaderboardPreviewLoading,
    isFirebaseActive,
    authUser,
    authRole,
    recruiterData,
  } = useApp();
  const { colleges } = useColleges(db, appId, isFirebaseActive);
  const { collegeCountLabel } = useCollegeCount(colleges.length);
  const leaderboardRef = useRef(null);

  const [newsFeed, setNewsFeed] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [leaderboardMode, setLeaderboardMode] = useState('top_performers'); // 'top_performers' | 'directory'
  const [divisionTab, setDivisionTab] = useState('HS'); // 'HS' | 'MS'
  const [dirGradYear, setDirGradYear] = useState('all');
  const [dirPosition, setDirPosition] = useState('all');
  const [dirState, setDirState] = useState('all');

  const isAuthenticated = Boolean(authUser);
  const isApprovedCoachOrAdmin =
    authRole === 'admin' ||
    Boolean(
      (authRole === 'recruiter' || authRole === 'scout') &&
        recruiterData?.approved === true
    );
  const returnToPath = location.pathname === '/leaderboard' ? '/leaderboard' : '/';

  // 1. FETCH APPROVED NEWS STRICTLY FROM FIRESTORE (SORTED BY ORIGINAL publishedAt DESC)
  useEffect(() => {
    if (!isFirebaseActive || !db) {
      setLoading(false);
      return;
    }
    const q = query(
      collection(db, 'artifacts', appId, 'public', 'data', 'news'),
      where('status', '==', 'approved')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const newsItems = [];
        snap.forEach((docSnap) =>
          newsItems.push({ id: docSnap.id, ...docSnap.data() })
        );
        setNewsFeed(sortApprovedNews(newsItems, 15));
        setLoading(false);
      },
      (err) => {
        console.error('News wire listener error:', err?.code, err?.message, err);
        setNewsFeed([]);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [db, appId, isFirebaseActive]);

  const approvedNewsFeed = useMemo(() => sortApprovedNews(newsFeed, 15), [newsFeed]);

  // 3. AUTHENTICATED TOP PERFORMERS (VERIFIED, 6.0+, PUBLIC SCORE ON, CAPPED AT TOP 25) + FULL ATHLETE DIRECTORY
  const visiblePlayers = useMemo(
    () => (players || []).filter((p) => p.isHidden !== true && p.profileHidden !== true),
    [players]
  );

  const divisionTopPerformers = useMemo(() => {
    return visiblePlayers
      .filter((p) => {
        if (!isAthleteVerified(p)) return false;
        if (divisionTab === 'MS' ? !isMiddleSchool(p) : isMiddleSchool(p)) return false;
        const score = getResolvedRushLineScore(p) ?? 0;
        if (score < PUBLIC_LEADERBOARD_MIN_SCORE) return false;
        return resolvePublicScoreVisibility(p, score);
      })
      .sort((a, b) => {
        const diff = (getResolvedRushLineScore(b) ?? 0) - (getResolvedRushLineScore(a) ?? 0);
        if (diff !== 0) return diff;
        return (a.name || '').localeCompare(b.name || '');
      })
      .slice(0, PUBLIC_LEADERBOARD_MAX_ENTRIES);
  }, [visiblePlayers, divisionTab]);

  const filteredTopPerformers = useMemo(() => {
    if (!searchTerm.trim()) return divisionTopPerformers;
    const lower = searchTerm.toLowerCase();
    return divisionTopPerformers.filter((p) =>
      p.name?.toLowerCase().includes(lower) ||
      p.primaryPos?.toLowerCase().includes(lower) ||
      p.state?.toLowerCase().includes(lower) ||
      String(p.gradYear || '').includes(lower)
    );
  }, [divisionTopPerformers, searchTerm]);

  const directoryFilterOptions = useMemo(() => {
    const years = new Set();
    const positions = new Set();
    const states = new Set();
    for (const p of visiblePlayers) {
      const y = Number(p.gradYear);
      if (Number.isInteger(y) && y >= 2020 && y <= 2040) years.add(String(y));
      if (p.primaryPos) positions.add(String(p.primaryPos).trim().toUpperCase());
      if (p.state) states.add(String(p.state).trim().toUpperCase());
    }
    return {
      gradYears: Array.from(years).sort((a, b) => Number(a) - Number(b)),
      positions: Array.from(positions).sort(),
      states: Array.from(states).sort(),
    };
  }, [visiblePlayers]);

  const filteredDirectory = useMemo(() => {
    const lower = searchTerm.trim().toLowerCase();
    return visiblePlayers
      .filter((p) => {
        if (dirGradYear !== 'all' && String(p.gradYear || '') !== dirGradYear) return false;
        if (
          dirPosition !== 'all' &&
          String(p.primaryPos || '').trim().toUpperCase() !== dirPosition &&
          String(p.secondaryPos || '').trim().toUpperCase() !== dirPosition
        ) {
          return false;
        }
        if (
          dirState !== 'all' &&
          String(p.state || '').trim().toUpperCase() !== dirState
        ) {
          return false;
        }
        if (!lower) return true;
        return (
          p.name?.toLowerCase().includes(lower) ||
          p.primaryPos?.toLowerCase().includes(lower) ||
          p.state?.toLowerCase().includes(lower) ||
          p.externalClub?.toLowerCase().includes(lower) ||
          p.highSchool?.toLowerCase().includes(lower) ||
          String(p.gradYear || '').includes(lower)
        );
      })
      .sort((a, b) => {
        const verifiedDiff = (isAthleteVerified(b) ? 1 : 0) - (isAthleteVerified(a) ? 1 : 0);
        if (verifiedDiff !== 0) return verifiedDiff;
        return (a.name || '').localeCompare(b.name || '');
      });
  }, [visiblePlayers, searchTerm, dirGradYear, dirPosition, dirState]);

  // 4. LOGGED-OUT SANITIZED PREVIEW DATA (STRICTLY FROM public_leaderboard/preview)
  const previewTopPerformers = useMemo(() => {
    const source = Array.isArray(leaderboardPreview?.topPerformers)
      ? leaderboardPreview.topPerformers
      : Array.isArray(leaderboardPreview?.topFive)
      ? leaderboardPreview.topFive
      : [];
    return source.slice(0, PUBLIC_LEADERBOARD_MAX_ENTRIES);
  }, [leaderboardPreview]);

  const previewTopFive = useMemo(
    () => previewTopPerformers.slice(0, 5),
    [previewTopPerformers]
  );
  const previewTotalActive = Number(leaderboardPreview?.totalActive) || 0;
  const previewVerifiedCount = isPreviewUnbackfilled(leaderboardPreview)
    ? previewTotalActive
    : Number(leaderboardPreview?.verifiedCount) || 0;
  const previewGradYears = useMemo(
    () => (Array.isArray(leaderboardPreview?.gradYears) ? leaderboardPreview.gradYears : []),
    [leaderboardPreview]
  );

  const authVerifiedCount = useMemo(
    () => visiblePlayers.filter((p) => isAthleteVerified(p)).length,
    [visiblePlayers]
  );
  const authGradYears = useMemo(() => {
    const yrs = new Set();
    visiblePlayers.forEach((p) => {
      const y = Number(p.gradYear);
      if (Number.isInteger(y) && y >= 2020 && y <= 2040) yrs.add(y);
    });
    return Array.from(yrs).sort((a, b) => a - b);
  }, [visiblePlayers]);

  const headerTotalActive = isAuthenticated ? visiblePlayers.length : previewTotalActive;
  const headerVerifiedCount = isAuthenticated ? authVerifiedCount : previewVerifiedCount;
  const headerGradYears = isAuthenticated ? authGradYears : previewGradYears;

  const gradClassLabel = useMemo(() => {
    if (headerGradYears.length === 0) return 'All Classes';
    if (headerGradYears.length === 1) return `Class of ${headerGradYears[0]}`;
    return `${headerGradYears.length} Grad Classes (${headerGradYears[0]}–${headerGradYears[headerGradYears.length - 1]})`;
  }, [headerGradYears]);

  const scrollToLeaderboard = () => {
    leaderboardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    if (isLeaderboardPath && location.hash === '#live-news-wire') {
      const target = document.getElementById('live-news-wire');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [isLeaderboardPath, location.hash]);

  // Featured athletes for compact "Live on RushLine" band on /:
  // Authenticated: featured players first, padded with top visible athletes (up to 4).
  // Logged out: strictly sanitized leaderboardPreview.topFive (zero raw players reads).
  const homeFeaturedAthletes = useMemo(() => {
    if (isAuthenticated) {
      const tagged = visiblePlayers
        .filter((p) => Boolean(p.isFeatured || p.featured))
        .sort((a, b) => (getResolvedRushLineScore(b) ?? 0) - (getResolvedRushLineScore(a) ?? 0));
      const seen = new Set(tagged.map((p) => p.id));
      const rest = [...visiblePlayers]
        .filter((p) => !seen.has(p.id))
        .sort((a, b) => (getResolvedRushLineScore(b) ?? 0) - (getResolvedRushLineScore(a) ?? 0));
      return [...tagged, ...rest].slice(0, 4);
    }
    return previewTopFive.slice(0, 4);
  }, [isAuthenticated, visiblePlayers, previewTopFive]);

  const handleOpenSignup = () => {
    if (onOpenLogin) onOpenLogin('athlete_signup', { returnTo: returnToPath });
  };

  const handleOpenSignIn = () => {
    if (onOpenLogin) onOpenLogin('athlete_login', { returnTo: returnToPath });
  };

  // HOMEPAGE (/) — PITCH-FIRST LANDING PAGE WITH SINGLE HERO & COMPACT "LIVE ON RUSHLINE" BAND ABOVE FOOTER
  if (!isLeaderboardPath) {
    return (
      <div className="min-h-screen w-full max-w-full overflow-x-clip bg-white text-slate-900 animate-in fade-in">
        {/* 1. SINGLE MIDNIGHT NAVY HERO (PHONE MOCKUP + FLOATING ACTIVITY PILLS + PRIMARY CTAS) */}
        <HeroPhoneShowcase
          headingTag="h1"
          primaryCtaLabel="Create Free Profile"
          primaryCtaTo="/signup?role=athlete"
          secondaryCtaTo="/colleges"
        />

        {/* 2. WHY JOIN RUSHLINE RATINGS? (3-COLUMN ICON BAND) */}
        <WhyJoinRushLineBand />

        {/* 3. TILTED MOBILE PHONE CALLOUT SHOWCASE */}
        <PhoneCalloutShowcase />

        {/* 4. ALTERNATING SHOWCASE BANDS & ATMOSPHERIC EVENT FILM BANNER */}
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 py-16 md:py-24 space-y-16 md:space-y-20 box-border">
          <CodedUiPreviewCards />
          <EventFilmBanner />
        </div>

        {/* 5. GRAPHICS STUDIO 50/50 SPLIT (#0A192F) */}
        <HomepageShowcase onOpenLogin={onOpenLogin} />

        {/* 6. RECENTLY ADDED COLLEGE PROGRAMS (#FFFFFF) */}
        <LandingInfoSections colleges={colleges} />

        {/* 7. COMPACT "LIVE ON RUSHLINE" BAND (#F8FAFC) DIRECTLY ABOVE FOOTER */}
        <LiveOnRushLineBand
          featuredAthletes={homeFeaturedAthletes}
          previewTopFive={previewTopFive}
          leaderboardPreview={leaderboardPreview}
          headerTotalActive={headerTotalActive}
          headerVerifiedCount={headerVerifiedCount}
          gradClassLabel={gradClassLabel}
          collegeCountLabel={collegeCountLabel}
          isAuthenticated={isAuthenticated}
          canBypassPublicScore={isApprovedCoachOrAdmin}
          athletesLoading={!isAuthenticated && leaderboardPreviewLoading}
          newsItems={approvedNewsFeed}
          newsLoading={loading}
          onSelectPlayer={onSelect}
          onOpenSignup={handleOpenSignup}
          onOpenSignIn={handleOpenSignIn}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-white text-slate-900 pb-24 sm:pb-12 animate-in fade-in">
      {/* 1. FULL-WIDTH ACTION SLIDESHOW HERO */}
      <HeroSlideshow onScrollToLeaderboard={scrollToLeaderboard} />

      {/* 2. FEATURED ATHLETE SPOTLIGHT (AUTHENTICATED ONLY — ZERO LOGGED-OUT RAW PLAYERS READS) */}
      {isAuthenticated && (
        <FeaturedAthleteBanner
          players={visiblePlayers}
          onSelect={onSelect}
          canBypassPublicScore={isApprovedCoachOrAdmin}
        />
      )}

      {/* 3. MAIN CONTENT: LEADERBOARD (LEFT) & LIVE NEWS WIRE (RIGHT) */}
      <div ref={leaderboardRef} className="max-w-[1600px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8 pb-16 md:pb-24 scroll-mt-28">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 md:gap-8 items-start">

          {/* LEFT COLUMN: TOP PERFORMERS LEADERBOARD & ATHLETE DIRECTORY */}
          <div className="lg:col-span-7 min-w-0">
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="p-6 md:p-8 border-b border-slate-200/80 bg-[#F8FAFC]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <h2
                      data-testid="leaderboard-section-heading"
                      className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-[#0A192F] font-display uppercase"
                    >
                      {isAuthenticated && leaderboardMode === 'directory'
                        ? 'Athlete Directory'
                        : isAuthenticated && divisionTab === 'MS'
                        ? 'Middle School Top Performers'
                        : 'Top Performers'}
                    </h2>
                    <p className="text-sm font-medium text-[#475569] mt-1.5">
                      {isAuthenticated && leaderboardMode === 'directory'
                        ? `Browse all ${visiblePlayers.length} verified and athlete-submitted profiles by grad year, position, and state.`
                        : 'Showcasing verified top-scoring athletes (6.0+ RushLine Score, Top 25). All verified and athlete-submitted profiles remain searchable in the Athlete Directory.'}
                    </p>
                    <p className="text-xs sm:text-sm font-medium text-slate-600 mt-2">
                      Attended a clinic and don&apos;t see your profile?{' '}
                      <Link
                        to="/claim?mode=request"
                        data-testid="leaderboard-claim-profile-link"
                        className="font-bold text-[#007A99] hover:text-[#0A192F] hover:underline"
                      >
                        Claim it here &rarr;
                      </Link>
                    </p>
                  </div>

                  {/* Quick Search (Authenticated Top Performers & Directory) */}
                  {isAuthenticated && (
                    <div className="relative w-full sm:w-64">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                      <input
                        type="text"
                        placeholder={
                          leaderboardMode === 'directory'
                            ? 'Search name, school, state...'
                            : 'Filter name, pos, state...'
                        }
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="w-full min-h-[44px] bg-white border border-slate-200/80 text-[#0A192F] placeholder-slate-400 rounded-xl pl-10 pr-4 py-2.5 text-base sm:text-sm font-medium focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
                      />
                    </div>
                  )}
                </div>

                {/* HEADER STATS STRIP */}
                <div
                  data-testid="leaderboard-header-stats"
                  className="mt-5 flex flex-wrap items-center gap-2.5"
                >
                  {!isAuthenticated && leaderboardPreviewLoading ? (
                    <div aria-hidden="true" className="flex flex-wrap items-center gap-2.5">
                      <div className="h-8 w-36 rounded-lg bg-slate-200/80 animate-pulse" />
                      <div className="h-8 w-28 rounded-lg bg-slate-200/80 animate-pulse" />
                      <div className="h-8 w-40 rounded-lg bg-slate-200/80 animate-pulse" />
                    </div>
                  ) : headerTotalActive > 0 ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200/80 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#475569]">
                        <span className="font-metric font-bold text-[#0A192F] tabular-nums">{headerTotalActive}</span>
                        <span>Active Athletes</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200/80 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#475569]">
                        <span className="font-metric font-bold text-[#007A99] tabular-nums">{headerVerifiedCount}</span>
                        <span>Verified</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200/80 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#475569] font-metric tabular-nums">
                        {gradClassLabel}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200/80 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#475569]">
                        <span className="font-bold text-[#0A192F]">Top Performers</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200/80 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#475569]">
                        <span className="font-bold text-[#007A99]">RushLine Verified</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 bg-white border border-slate-200/80 rounded-xl px-3 py-1.5 text-sm font-semibold text-[#475569] font-metric tabular-nums">
                        {collegeCountLabel} College Programs
                      </span>
                    </>
                  )}
                </div>

                {/* VIEW SWITCHER: TOP PERFORMERS vs ATHLETE DIRECTORY (AUTHENTICATED) */}
                {isAuthenticated && (
                  <div className="mt-5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3">
                      <div
                        role="tablist"
                        aria-label="Leaderboard and Directory View"
                        className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto bg-[#0A192F] p-1 rounded-xl border border-slate-700/60 gap-1"
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={leaderboardMode === 'top_performers'}
                          data-testid="public-hub-tab-top-performers"
                          onClick={() => setLeaderboardMode('top_performers')}
                          className={`min-w-0 w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-2 sm:px-4 py-2 rounded-lg text-[11px] sm:text-sm font-bold uppercase tracking-tight sm:tracking-wider text-center leading-tight transition-all truncate cursor-pointer ${
                            leaderboardMode === 'top_performers'
                              ? 'bg-[#132F4C] text-white border-b-2 border-[#00E5FF] shadow-2xs'
                              : 'text-[#B8C4D0] hover:text-white'
                          }`}
                        >
                          Top Performers
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={leaderboardMode === 'directory'}
                          data-testid="public-hub-tab-directory"
                          onClick={() => setLeaderboardMode('directory')}
                          className={`min-w-0 w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-2 sm:px-4 py-2 rounded-lg text-[11px] sm:text-sm font-bold uppercase tracking-tight sm:tracking-wider text-center leading-tight transition-all truncate cursor-pointer ${
                            leaderboardMode === 'directory'
                              ? 'bg-[#132F4C] text-white border-b-2 border-[#00E5FF] shadow-2xs'
                              : 'text-[#B8C4D0] hover:text-white'
                          }`}
                        >
                          Athlete Directory
                        </button>
                      </div>

                      {leaderboardMode === 'top_performers' && (
                        <div className="grid grid-cols-2 sm:inline-flex w-full sm:w-auto bg-white p-1 rounded-xl border border-slate-200/80 gap-1">
                          <button
                            type="button"
                            data-testid="public-hub-division-hs"
                            onClick={() => setDivisionTab('HS')}
                            className={`min-w-0 w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-2 sm:px-3.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold uppercase tracking-tight sm:tracking-wider text-center leading-tight transition-all truncate cursor-pointer ${
                              divisionTab === 'HS'
                                ? 'bg-[#0A192F] text-[#00E5FF] shadow-2xs'
                                : 'text-[#475569] hover:text-[#0A192F]'
                            }`}
                          >
                            <span className="sm:hidden">HS (9–12)</span>
                            <span className="hidden sm:inline">High School (9–12)</span>
                          </button>
                          <button
                            type="button"
                            data-testid="public-hub-division-ms"
                            onClick={() => setDivisionTab('MS')}
                            className={`min-w-0 w-full sm:w-auto min-h-[44px] sm:min-h-[40px] px-2 sm:px-3.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold uppercase tracking-tight sm:tracking-wider text-center leading-tight transition-all truncate cursor-pointer ${
                              divisionTab === 'MS'
                                ? 'bg-[#0A192F] text-[#00E5FF] shadow-2xs'
                                : 'text-[#475569] hover:text-[#0A192F]'
                            }`}
                          >
                            <span className="sm:hidden">MS (6–8)</span>
                            <span className="hidden sm:inline">Middle School (6–8)</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* DIRECTORY FILTERS: GRAD YEAR, POSITION, STATE */}
                    {leaderboardMode === 'directory' && (
                      <div
                        data-testid="directory-filters"
                        className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1"
                      >
                        <select
                          aria-label="Filter by graduation year"
                          data-testid="directory-filter-grad-year"
                          value={dirGradYear}
                          onChange={(e) => setDirGradYear(e.target.value)}
                          className="min-h-[44px] sm:min-h-[40px] w-full bg-white border border-slate-200/80 rounded-xl px-3 py-2 text-base sm:text-xs font-bold text-[#0A192F] focus:outline-none focus:border-[#00E5FF]"
                        >
                          <option value="all">All Grad Years</option>
                          {directoryFilterOptions.gradYears.map((yr) => (
                            <option key={yr} value={yr}>
                              Class of {yr}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="Filter by position"
                          data-testid="directory-filter-position"
                          value={dirPosition}
                          onChange={(e) => setDirPosition(e.target.value)}
                          className="min-h-[44px] sm:min-h-[40px] w-full bg-white border border-slate-200/80 rounded-xl px-3 py-2 text-base sm:text-xs font-bold text-[#0A192F] focus:outline-none focus:border-[#00E5FF]"
                        >
                          <option value="all">All Positions</option>
                          {directoryFilterOptions.positions.map((pos) => (
                            <option key={pos} value={pos}>
                              {pos}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label="Filter by state"
                          data-testid="directory-filter-state"
                          value={dirState}
                          onChange={(e) => setDirState(e.target.value)}
                          className="min-h-[44px] sm:min-h-[40px] w-full bg-white border border-slate-200/80 rounded-xl px-3 py-2 text-base sm:text-xs font-bold text-[#0A192F] focus:outline-none focus:border-[#00E5FF]"
                        >
                          <option value="all">All States</option>
                          {directoryFilterOptions.states.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                )}

                {!isAuthenticated && (
                  <div className="mt-5 bg-[#0A192F] border border-slate-700/60 rounded-xl px-4 py-3">
                    <span className="text-sm font-medium text-[#B8C4D0] flex items-center gap-2">
                      <Lock size={14} className="text-[#00E5FF] shrink-0" />
                      Showing verified Top Performers (6.0+, Top 25) • Create a free account to search the full Athlete Directory and view combine splits
                    </span>
                  </div>
                )}
              </div>

              {/* BODY: LOGGED-OUT TOP PERFORMERS PREVIEW vs AUTHENTICATED TOP PERFORMERS / DIRECTORY */}
              {!isAuthenticated ? (
                <div className="w-full max-w-full overflow-hidden">
                  {leaderboardPreviewLoading ? (
                    <div aria-hidden="true" className="divide-y divide-slate-100">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <div key={n} className="p-4 sm:px-6 flex items-center gap-3.5 animate-pulse">
                          <div className="w-8 h-5 bg-slate-200 rounded" />
                          <div className="w-11 h-11 rounded-full bg-slate-200 shrink-0" />
                          <div className="flex-1 space-y-2">
                            <div className="h-4 w-36 bg-slate-200 rounded" />
                            <div className="h-3 w-24 bg-slate-100 rounded" />
                          </div>
                          <div className="w-14 h-6 bg-slate-200 rounded" />
                        </div>
                      ))}
                    </div>
                  ) : previewTopPerformers.length === 0 ? (
                    <div className="p-8 sm:p-12 text-center space-y-4">
                      <p className="text-sm font-bold text-slate-900">
                        Verified Top Performers are syncing
                      </p>
                      <p className="text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                        Sign in or create a free family or college coach account to browse the full Athlete Directory and verified combine splits.
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={handleOpenSignup}
                          className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-white text-xs font-extrabold uppercase tracking-wider transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
                        >
                          Create Free Account
                        </button>
                        <button
                          type="button"
                          onClick={handleOpenSignIn}
                          className="min-h-[44px] sm:min-h-[40px] px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-[#B8C4D0] text-[#0A192F] text-xs font-extrabold uppercase tracking-wider transition-colors"
                        >
                          Sign In
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Column Sub-Header (Desktop) — Midnight Navy Table Bar */}
                      <div className="hidden sm:grid sm:grid-cols-12 items-center gap-3 px-6 py-3 bg-[#0A192F] border-b border-slate-700/60 text-xs font-bold uppercase tracking-wider text-[#B8C4D0]">
                        <div className="col-span-6 text-white">Rank &amp; Athlete</div>
                        <div className="col-span-2 text-center">40-Yd</div>
                        <div className="col-span-2 text-center">5-10-5</div>
                        <div className="col-span-2 flex items-center justify-end gap-1 text-[#00E5FF]">
                          <span>RushLine Score</span>
                          <InfoTooltip
                            text={RUSHLINE_SCORE_TOOLTIP}
                            label="What is RushLine Score?"
                            tone="dark"
                            align="right"
                            placement="bottom"
                            testId="tooltip-leaderboard-score"
                          />
                        </div>
                      </div>

                      {/* Verified Top Performers Rows (6.0+, up to Top 25) */}
                      <div className="divide-y divide-slate-200/80">
                        {previewTopPerformers.map((entry, idx) => {
                          const rankNum = Number(entry.rank) || idx + 1;
                          return (
                            <div
                              key={entry.playerId}
                              data-testid="leaderboard-preview-row"
                              onClick={() => onSelect(entry)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  onSelect(entry);
                                }
                              }}
                              className="p-4 sm:px-6 sm:py-5 grid grid-cols-12 items-center gap-3 hover:bg-[#F8FAFC] cursor-pointer transition-colors group"
                            >
                              {/* Rank + Avatar + Identity */}
                              <div className="col-span-8 sm:col-span-6 flex items-center gap-3 min-w-0">
                                <div className="shrink-0 w-8 text-center">
                                  <span className={`text-base font-bold font-metric tabular-nums ${getRankColorClass(rankNum - 1)}`}>
                                    #{rankNum}
                                  </span>
                                </div>

                                <AthleteAvatar
                                  src={entry.photoUrl}
                                  alt={entry.displayName}
                                  sizeClass="w-11 h-11"
                                  className="shrink-0"
                                />

                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <p className="text-[15px] font-bold text-[#0A192F] truncate group-hover:text-[#007A99] transition-colors">
                                      {entry.displayName}
                                    </p>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 mt-1">
                                    <VerificationBadge
                                      isVerified={isPreviewEntryVerified(entry, leaderboardPreview)}
                                      eventLabel={entry.verifiedEvent || ''}
                                      size="sm"
                                      variant="shield-compact"
                                    />
                                    <span className="text-xs sm:text-sm font-medium text-[#475569] font-metric tabular-nums truncate">
                                      {entry.position || 'ATH'}
                                      {entry.gradYear ? ` • '${String(entry.gradYear).slice(-2)}` : ''}
                                      {String(entry.state || '').trim() ? ` • ${String(entry.state).trim()}` : ''}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              {/* Locked Combine Split Cell 1 (40-Yd) */}
                              <div className="hidden sm:flex sm:col-span-2 justify-center">
                                <span
                                  data-testid="locked-metric-cell"
                                  title={LOCKED_SPLIT_TOOLTIP}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F8FAFC] border border-slate-200/80 text-xs font-semibold text-[#475569] select-none"
                                >
                                  <Lock size={12} className="shrink-0" aria-hidden="true" />
                                  <span className="font-metric">Locked</span>
                                </span>
                              </div>

                              {/* Locked Combine Split Cell 2 (5-10-5) */}
                              <div className="hidden sm:flex sm:col-span-2 justify-center">
                                <span
                                  data-testid="locked-metric-cell"
                                  title={LOCKED_SPLIT_TOOLTIP}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F8FAFC] border border-slate-200/80 text-xs font-semibold text-[#475569] select-none"
                                >
                                  <Lock size={12} className="shrink-0" aria-hidden="true" />
                                  <span className="font-metric">Locked</span>
                                </span>
                              </div>

                              {/* Overall Rating + Mobile Locked Splits Indicator */}
                              <div className="col-span-4 sm:col-span-2 flex items-center justify-end gap-2 shrink-0">
                                <div className="text-right">
                                  <span className="inline-flex items-center justify-end gap-1 text-[11px] font-bold text-[#475569] uppercase tracking-wider whitespace-nowrap">
                                    <span>RushLine Score</span>
                                    {idx === 0 && (
                                      <span className="sm:hidden">
                                        <InfoTooltip
                                          text={RUSHLINE_SCORE_TOOLTIP}
                                          label="What is RushLine Score?"
                                          align="right"
                                          placement="bottom"
                                          testId="tooltip-leaderboard-score-mobile"
                                        />
                                      </span>
                                    )}
                                  </span>
                                  <span
                                    data-testid="leaderboard-row-score"
                                    className="text-lg sm:text-xl font-bold text-[#007A99] font-metric tabular-nums leading-tight"
                                  >
                                    {formatResolvedRushLineScore(entry, '—')}
                                  </span>
                                  <span
                                    data-testid="locked-metric-cell-mobile"
                                    title={LOCKED_SPLIT_TOOLTIP}
                                    className="sm:hidden mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-[#475569]"
                                  >
                                    <Lock size={11} aria-hidden="true" /> Splits
                                  </span>
                                </div>
                                <ChevronRight size={16} className="text-slate-400 group-hover:text-[#007A99] transition-colors shrink-0" />
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Athlete Directory & Combine Splits Free Signup Gate (ZERO Unsanitized Athlete Data in DOM) */}
                      <div
                        data-testid="leaderboard-signup-gate"
                        className="relative border-t border-slate-200/80 overflow-hidden bg-white"
                      >
                        {/* Static Client-Generated Placeholder Skeleton Rows */}
                        <div
                          aria-hidden="true"
                          className="divide-y divide-slate-100 blur-[4px] opacity-60 select-none pointer-events-none"
                        >
                          {PLACEHOLDER_GATED_RANKS.map((row) => (
                            <div
                              key={row.rank}
                              className="p-4 sm:px-6 sm:py-5 grid grid-cols-12 items-center gap-3"
                            >
                              <div className="col-span-8 sm:col-span-6 flex items-center gap-3">
                                <span className="w-8 text-center text-sm font-bold font-metric tabular-nums text-slate-400">
                                  #{row.rank}
                                </span>
                                <AthleteAvatar sizeClass="w-10 h-10" aria-hidden="true" />
                                <div className="flex-1 space-y-1.5 min-w-0">
                                  <div className="h-3.5 w-32 bg-slate-300 rounded" />
                                  <div className="h-2.5 w-24 bg-slate-200 rounded" />
                                </div>
                              </div>
                              <div className="hidden sm:flex sm:col-span-2 justify-center">
                                <div className="h-5 w-14 bg-slate-200 rounded-md" />
                              </div>
                              <div className="hidden sm:flex sm:col-span-2 justify-center">
                                <div className="h-5 w-14 bg-slate-200 rounded-md" />
                              </div>
                              <div className="col-span-4 sm:col-span-2 text-right">
                                <span className="text-base font-bold text-slate-400 font-metric tabular-nums">
                                  {row.score}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>

                        {/* Crisp White Gradient Fade + Free Signup Overlay Card */}
                        <div className="absolute inset-0 bg-gradient-to-b from-white/30 via-white/85 to-white flex items-center justify-center p-6">
                          <div className="w-full max-w-md bg-white border border-slate-200/80 rounded-2xl shadow-lg p-6 md:p-8 text-center space-y-4">
                            <span className="inline-flex items-center gap-1.5 font-metric text-xs font-bold uppercase tracking-wider text-[#00E5FF] bg-[#0A192F] border border-slate-700/60 px-3 py-1 rounded-full">
                              <Lock size={12} aria-hidden="true" /> Free Recruiting Access
                            </span>
                            <h3 className="text-xl font-bold text-[#0A192F] font-display uppercase leading-snug">
                              Create a free account to search all {previewTotalActive} athletes and view verified combine splits
                            </h3>
                            <p className="text-sm text-[#475569] leading-relaxed">
                              Parents, athletes, and verified .edu college coaches get free access to the full searchable Athlete Directory, laser-timed splits, and compliance-ready profiles.
                            </p>
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-1">
                              <button
                                type="button"
                                onClick={handleOpenSignup}
                                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-sm font-bold uppercase tracking-wider transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
                              >
                                Create Free Account
                              </button>
                              <button
                                type="button"
                                onClick={handleOpenSignIn}
                                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white hover:bg-[#F8FAFC] border border-[#0A192F] text-[#0A192F] text-sm font-bold uppercase tracking-wider transition-colors"
                              >
                                Sign In
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              ) : leaderboardMode === 'top_performers' ? (
                /* AUTHENTICATED TOP PERFORMERS LIST (VERIFIED, 6.0+, PUBLIC SCORE ON, TOP 25) */
                <div className="divide-y divide-slate-100 max-h-[720px] overflow-y-auto">
                  {filteredTopPerformers.length === 0 ? (
                    <div className="text-center p-10 space-y-3">
                      <p className="text-sm font-bold text-[#0A192F]">
                        No verified Top Performers (6.0+) match this filter.
                      </p>
                      <button
                        type="button"
                        onClick={() => setLeaderboardMode('directory')}
                        className="min-h-[44px] sm:min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0A192F] text-[#00E5FF] text-xs font-bold uppercase tracking-wider cursor-pointer"
                      >
                        Search Full Athlete Directory
                      </button>
                    </div>
                  ) : (
                    filteredTopPerformers.map((player) => {
                      const trueRank = divisionTopPerformers.findIndex((p) => p.id === player.id);
                      const gradeNum = player.grade ? Number(player.grade) : getGradeFromGradYear(player.gradYear);
                      return (
                        <div
                          key={player.id}
                          data-testid="top-performer-row"
                          onClick={() => onSelect(player)}
                          className="p-3.5 sm:px-6 sm:py-4 flex items-center gap-3 sm:gap-4 hover:bg-slate-50 cursor-pointer transition-colors group"
                        >
                          {/* RANK NUMBER */}
                          <div className="shrink-0 w-9 text-center">
                            <span className={`text-base font-bold font-metric tabular-nums ${getRankColorClass(trueRank)}`}>
                              #{trueRank + 1}
                            </span>
                          </div>

                          {/* AVATAR */}
                          <AthleteAvatar
                            src={player.avatar || player.photo || player.photoUrl}
                            alt={player.name}
                            sizeClass="w-11 h-11"
                          />

                          {/* DETAILS */}
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-sm sm:text-base font-bold text-[#0A192F] truncate group-hover:text-[#007A99] transition-colors">
                                {player.name}
                              </p>
                              <VerificationBadge
                                player={player}
                                eventLabel={getVerifiedEventAttribution(player)}
                                size="sm"
                                variant="shield-compact"
                              />
                            </div>
                            <p
                              data-testid="top-performer-meta"
                              className="text-xs font-medium text-slate-500 truncate mt-0.5"
                            >
                              {player.primaryPos || 'ATH'}
                              <span className="text-slate-300 mx-1">•</span>
                              <span className="font-metric tabular-nums">
                                &apos;{String(player.gradYear || '').slice(-2) || 'N/A'}
                              </span>
                              {String(player.state || '').trim() ? (
                                <>
                                  <span className="text-slate-300 mx-1">•</span>{' '}
                                  <span>{String(player.state).trim()}</span>
                                </>
                              ) : null}
                            </p>
                          </div>

                          {/* SCORE */}
                          <div className="text-right shrink-0 flex items-center gap-3">
                            <div>
                              <div className="flex items-center justify-end gap-1">
                                <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                                  {divisionTab === 'MS' ? 'MS Score' : 'RushLine Score'}
                                </span>
                                {divisionTab === 'MS' && (
                                  <span className="text-[9px] font-extrabold bg-[#0A192F] text-[#00E5FF] border border-[#132F4C] px-1.5 py-0.2 rounded">
                                    Gr {gradeNum}
                                  </span>
                                )}
                              </div>
                              <span
                                data-testid="leaderboard-row-score"
                                className="text-lg sm:text-xl font-bold text-[#007A99] font-metric tabular-nums"
                              >
                                {formatResolvedRushLineScore(player, '—')}
                              </span>
                            </div>
                            <ChevronRight size={16} className="text-slate-400 group-hover:text-[#007A99] transition-colors" />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              ) : (
                /* AUTHENTICATED FULL ATHLETE DIRECTORY (RESPECTS resolvePublicScoreVisibility) */
                <div
                  data-testid="athlete-directory-list"
                  className="divide-y divide-slate-100 max-h-[720px] overflow-y-auto"
                >
                  {filteredDirectory.length === 0 ? (
                    <p className="text-center text-xs font-medium text-slate-500 p-12">
                      No athletes match your selected filters.
                    </p>
                  ) : (
                    filteredDirectory.map((player) => {
                      const effScore = getResolvedRushLineScore(player);
                      const isPublicScoreVisible = resolvePublicScoreVisibility(player, effScore ?? 0);
                      const showNumericScore =
                        (isApprovedCoachOrAdmin || isPublicScoreVisible) && effScore !== null;
                      const schoolLabel =
                        player.highSchool || player.externalClub || player.thirdPartyClub || '';
                      const hasHighlightFilm = Boolean(
                        player.hudlLink ||
                          player.highlightUrl ||
                          player.videoUrl ||
                          player.filmLink
                      );
                      const hiddenBadgeLabel = getHiddenPublicScoreLabel(player);

                      return (
                        <div
                          key={player.id}
                          data-testid="directory-athlete-row"
                          onClick={() => onSelect(player)}
                          className="p-3.5 sm:px-6 sm:py-4 flex items-center justify-between gap-3 sm:gap-4 hover:bg-slate-50 cursor-pointer transition-colors group"
                        >
                          <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                            <AthleteAvatar
                              src={player.avatar || player.photo || player.photoUrl}
                              alt={player.name}
                              sizeClass="w-11 h-11"
                              className="shrink-0"
                            />

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="text-sm sm:text-base font-bold text-[#0A192F] truncate group-hover:text-[#007A99] transition-colors">
                                  {player.name}
                                </p>
                                {showNumericScore && (
                                  <VerificationBadge
                                    player={player}
                                    eventLabel={getVerifiedEventAttribution(player)}
                                    size="sm"
                                    variant="shield-compact"
                                  />
                                )}
                                {hasHighlightFilm && (
                                  <span
                                    data-testid="directory-film-indicator"
                                    className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#0A192F] text-[#00E5FF]"
                                  >
                                    <Video size={10} aria-hidden="true" /> Film
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-medium text-slate-500 truncate mt-0.5">
                                {player.primaryPos || 'ATH'}
                                <span className="text-slate-300 mx-1">•</span>
                                <span className="font-metric tabular-nums">
                                  &apos;{String(player.gradYear || '').slice(-2) || 'N/A'}
                                </span>
                                {schoolLabel ? (
                                  <>
                                    <span className="text-slate-300 mx-1">•</span>
                                    <span>{schoolLabel}</span>
                                  </>
                                ) : null}
                                {String(player.state || '').trim() ? (
                                  <>
                                    <span className="text-slate-300 mx-1">•</span>
                                    <span>{String(player.state).trim()}</span>
                                  </>
                                ) : null}
                              </p>
                            </div>
                          </div>

                          {/* SCORE OR BASELINE STATUS BADGE */}
                          <div className="text-right shrink-0 flex items-center gap-2.5">
                            {showNumericScore ? (
                              <div>
                                <span className="block text-[9px] font-bold text-slate-400 uppercase tracking-wider">
                                  RushLine Score
                                </span>
                                <span
                                  data-testid="directory-row-score"
                                  className="text-lg sm:text-xl font-bold text-[#007A99] font-metric tabular-nums"
                                >
                                  {effScore.toFixed(1)}
                                </span>
                                {isApprovedCoachOrAdmin && !isPublicScoreVisible && (
                                  <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-500">
                                    Coach View
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span
                                data-testid="directory-hidden-score-badge"
                                className="inline-flex items-center px-2.5 py-1 rounded-xl bg-[#F8FAFC] border border-slate-200/80 text-[11px] font-bold text-[#0A192F] text-right max-w-[170px] sm:max-w-none leading-tight"
                              >
                                {hiddenBadgeLabel}
                              </span>
                            )}
                            <ChevronRight size={16} className="text-slate-400 group-hover:text-[#007A99] transition-colors shrink-0" />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: LIVE NEWS WIRE */}
          <div id="live-news-wire" className="lg:col-span-5 min-w-0 scroll-mt-28">
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
              <div className="p-6 md:p-8 border-b border-slate-200/80 bg-[#F8FAFC]">
                <h2 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight text-[#0A192F] font-display uppercase">
                  Live News Wire
                </h2>
                <p className="text-sm font-medium text-[#475569] mt-1.5">
                  Latest RushLine &amp; National Flag Football Headlines
                </p>
              </div>

              <div className="p-5 sm:p-6 space-y-4 max-h-[760px] overflow-y-auto">
                {loading ? (
                  <div className="bg-[#F8FAFC] p-12 rounded-2xl border border-slate-200/80 text-center">
                    <div className="animate-spin w-7 h-7 border-2 border-[#007A99] border-t-transparent rounded-full mx-auto mb-3" />
                    <p className="text-sm font-medium text-[#475569]">Loading latest updates...</p>
                  </div>
                ) : approvedNewsFeed.length === 0 ? (
                  <div className="bg-[#F8FAFC] p-12 rounded-2xl border border-slate-200/80 text-center">
                    <Activity size={28} className="mx-auto text-slate-400 mb-3" />
                    <p className="text-sm font-medium text-[#475569]">No approved news articles yet.</p>
                  </div>
                ) : (
                  approvedNewsFeed.map((news) => {
                    const articleUrl = safeHttpUrl(news.link || news.sourceUrl || news.source_url);
                    const formattedDate = formatNewsDate(news);
                    return (
                    <div
                      key={news.id}
                      data-testid="news-wire-item"
                      className="bg-[#F8FAFC] p-5 sm:p-6 rounded-2xl border border-slate-200/80 hover:bg-white hover:border-[#007A99]/50 hover:shadow-xs transition-all flex gap-4"
                    >
                      {/* FEED ICON */}
                      <div className="shrink-0">
                        <div className="w-10 h-10 rounded-xl bg-white border border-slate-200/80 flex items-center justify-center shadow-2xs">
                          {getNewsIcon(news)}
                        </div>
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5 mb-2">
                          <span className={`text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md border ${getCategoryBadge(news.category)}`}>
                            {news.category || 'INDUSTRY'}
                          </span>
                          {formattedDate && (
                            <span className="text-xs font-semibold text-[#475569] font-metric tabular-nums flex items-center gap-1">
                              <Calendar size={12} /> {formattedDate}
                            </span>
                          )}
                        </div>
                        <h3 className="text-[15px] font-bold text-[#0A192F] leading-snug break-words">
                          {news.title}
                        </h3>

                        {articleUrl && (
                          <a
                            href={articleUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-sm font-bold text-[#007A99] hover:text-[#0A192F] mt-3 hover:underline"
                          >
                            Read Full Article <ExternalLink size={13} />
                          </a>
                        )}
                      </div>
                    </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

        </div>
      </div>

      {/* 4. NEWEST COLLEGE PROGRAMS */}
      <LandingInfoSections colleges={colleges} />
    </div>
  );
};
