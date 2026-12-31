// src/pages/FamilyDashboard.jsx
import React, { useState, useEffect, useMemo } from 'react';
import { collection, query, where, orderBy, onSnapshot, doc, updateDoc } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { 
  Shield, Clock, CheckCircle2, XCircle, Loader2, User, Mail, 
  Building, Send, Check, CheckCheck, AlertCircle, Search, 
  ExternalLink, Copy, GraduationCap, Eye, EyeOff, TrendingUp, 
  BarChart3, Sparkles, Compass, ListChecks, Star, Square, CheckSquare, HelpCircle,
  Home, Calendar, Key, Share2, X, ChevronRight, Video, Edit3, Settings, ChevronDown, ChevronUp, MapPin
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useColleges } from '../hooks/useColleges';
import { useCollegeCount } from '../hooks/useCollegeCount';
import { useCollegeActions } from '../hooks/useCollegeActions';
import { GraphicStudio } from '../components/GraphicStudio';
import { SocialBioToolkit } from '../components/SocialBioToolkit';
import { AthleteAvatar } from '../components/AthleteAvatar';
import { ProfilePage } from './ProfilePage';
import { ClipboardList } from 'lucide-react';
import { CollegeTradingCard, getQuestionnaireUrl } from '../components/CollegeTradingCard';
import { CoachEmailModal } from '../components/CoachEmailModal';
import { getPlayerProfileUrl } from '../config/site';
import { isAthleteVerified } from '../config/verification';
import {
  resolvePublicScoreVisibility,
  getHiddenPublicScoreLabel,
} from '../utils/scoreVisibility';
import { getHighlightEmbed } from '../utils/highlightEmbed';
import { safeHttpUrl } from '../utils/safeUrl';
import { TutorialModal } from '../components/TutorialModal';
import { EmailVerificationBanner } from '../components/EmailVerificationBanner';
import { AutoClaimProfileBanner } from '../components/AutoClaimProfileBanner';
import { ConnectParentModal } from '../components/ConnectParentModal';
import { RequestProfileClaimModal } from '../components/RequestProfileClaimModal';
import { getBestEverMetrics } from '../utils/bestMetrics';
import {
  getResolvedRushLineScore,
  formatResolvedRushLineScore,
  resolveAthleteRatingForDisplay,
  computeScoreDelta,
  computeNextMilestoneHint,
} from '../utils/ratingBenchmarks';
import { TierProgressSection } from '../components/TierProgressSection';
import { RatingCardGenerator, RatingCardThumbnail } from '../components/RatingCardGenerator';
import { PublicScoreVisibilityToggle } from '../components/PublicScoreVisibilityToggle';
import { getPlayerPercentileBenchmark } from '../utils/ratingBenchmarks';
import { getConferenceSlug, findStateByCode, getEventSlug } from '../utils/pseo';
import {
  buildFriendlyIntroTemplate,
  buildParentOutreachTemplates,
} from '../utils/outreachTemplates';
import {
  normalizeEventRecord,
  isEventRushLineVerified,
} from '../utils/eventsHub';

const displayFont = { fontFamily: "'Inter', sans-serif" };

const REGION_GROUPS = {
  Northeast: ['NJ', 'NY', 'PA', 'CT', 'MA', 'DE', 'MD', 'RI', 'VT', 'NH', 'ME', 'DC'],
  Southeast: ['FL', 'GA', 'NC', 'SC', 'VA', 'WV', 'AL', 'MS', 'TN', 'KY', 'LA'],
  Midwest: ['OH', 'MI', 'IN', 'IL', 'WI', 'MN', 'IA', 'MO', 'KS', 'NE', 'ND', 'SD'],
  Southwest: ['TX', 'OK', 'AR', 'AZ', 'NM'],
  West: ['CA', 'NV', 'OR', 'WA', 'UT', 'CO', 'ID', 'MT', 'WY', 'AK', 'HI']
};

const getRegion = (stateCode) => {
  if (!stateCode) return 'Unknown';
  const clean = stateCode.trim().toUpperCase();
  for (const [region, states] of Object.entries(REGION_GROUPS)) {
    if (states.includes(clean)) return region;
  }
  return 'Other';
};

const GrowthScoreSummaryCard = ({ player }) => {
  if (!player) return null;
  const rating = resolveAthleteRatingForDisplay(player);
  if (rating.score === null || rating.score <= 0) return null;

  const isBelowSix = rating.score < 6.0;
  const scoreDelta = computeScoreDelta(player.combineHistory, rating.score);
  const showBaselineEstablished =
    !scoreDelta.improved &&
    (!scoreDelta.hasHistory ||
      (Array.isArray(player.combineHistory) && player.combineHistory.length <= 1));
  const nextMilestoneHint = isBelowSix
    ? computeNextMilestoneHint(player, rating.score)
    : null;

  return (
    <section
      data-testid="family-growth-score-card"
      className="w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6 space-y-3"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <span className="block text-[11px] font-bold uppercase tracking-[0.16em] text-[#007A99]">
            RushLine Score &amp; Progress
          </span>
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              data-testid="family-growth-score-value"
              className="text-3xl font-extrabold text-[#0A192F] font-metric tabular-nums leading-none"
            >
              {rating.score.toFixed(1)}
            </span>
            <span className="text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#F8FAFC] text-[#0A192F] border border-slate-200/80">
              {rating.tier || 'Developing'}
            </span>
            {showBaselineEstablished && (
              <span
                data-testid="baseline-established-badge"
                className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#F8FAFC] text-[#0A192F] border border-[#0A192F]/20"
              >
                Baseline Established
              </span>
            )}
            {scoreDelta.improved && (
              <span
                data-testid="score-delta-pill"
                className="text-[11px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-[#00E5FF] text-[#0A192F] font-metric tabular-nums"
              >
                +{scoreDelta.delta.toFixed(1)} Improvement
              </span>
            )}
          </div>
        </div>

        <div className="text-left sm:text-right shrink-0">
          {isBelowSix ? (
            <span
              data-testid="family-growth-stage-label"
              className="inline-block text-xs font-bold text-[#007A99]"
            >
              Foundation Stage &bull; Building toward Good (6.0+)
            </span>
          ) : (
            <span
              data-testid="family-growth-index-label"
              className="inline-block text-xs font-bold text-[#475569] font-metric tabular-nums"
            >
              Index {rating.benchmarkScore.toFixed(1)} / 100
            </span>
          )}
        </div>
      </div>

      {nextMilestoneHint && (
        <div
          data-testid="next-milestone-callout"
          className="rounded-xl bg-[#F8FAFC] border border-slate-200/80 border-l-4 border-l-[#00E5FF] px-4 py-3 text-xs sm:text-sm font-medium text-[#0A192F] leading-relaxed"
        >
          <span className="font-extrabold text-[#007A99]">Next Milestone:</span>{' '}
          <span>{nextMilestoneHint}</span>
        </div>
      )}
    </section>
  );
};

export const FamilyDashboard = ({ viewMode }) => {
  const { app, appId, db, isFirebaseActive, authUser, familyData: user, players, playerPiiById, syncLinkedFamilyProfile } = useApp();
  const { colleges: COLLEGES_DB } = useColleges(db, appId, isFirebaseActive);
  const { collegeCountLabel } = useCollegeCount(COLLEGES_DB.length);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isWelcomeArrival = searchParams.get('welcome') === '1';
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);
  const isClaimedArrival = searchParams.get('claimed') === '1';
  const [claimedToastDismissed, setClaimedToastDismissed] = useState(false);

  const handleDismissWelcome = () => {
    setWelcomeDismissed(true);
    if (searchParams.has('welcome')) {
      const next = new URLSearchParams(searchParams);
      next.delete('welcome');
      setSearchParams(next, { replace: true });
    }
  };

  const handleDismissClaimedToast = () => {
    setClaimedToastDismissed(true);
    if (searchParams.has('claimed')) {
      const next = new URLSearchParams(searchParams);
      next.delete('claimed');
      setSearchParams(next, { replace: true });
    }
  };

  const activeUid = authUser?.uid || user?.uid || null;
  const linkedAthletes = useMemo(() => {
    const seen = new Set();
    const list = [];
    for (const p of players || []) {
      if (!p?.id || seen.has(p.id)) continue;
      const matches =
        (activeUid &&
          (p.ownerUid === activeUid ||
            p.athleteUid === activeUid ||
            p.guardianUid === activeUid ||
            (Array.isArray(p.guardianUids) && p.guardianUids.includes(activeUid)))) ||
        (user?.athleteId && p.id === user.athleteId) ||
        Boolean(playerPiiById?.[p.id]);
      if (!matches) continue;
      seen.add(p.id);
      const pii = playerPiiById?.[p.id];
      list.push(pii ? { ...p, ...pii } : p);
    }
    return list;
  }, [players, activeUid, user?.athleteId, playerPiiById]);

  const [selectedParentAthleteId, setSelectedParentAthleteId] = useState('');

  const myLinkedAthlete = useMemo(() => {
    if (linkedAthletes.length === 0) return undefined;
    if (viewMode === 'parent' && selectedParentAthleteId) {
      const chosen = linkedAthletes.find((a) => a.id === selectedParentAthleteId);
      if (chosen) return chosen;
    }
    return linkedAthletes[0];
  }, [linkedAthletes, viewMode, selectedParentAthleteId]);
  
  // --- PARENT STATE ---
  const [parentMessages, setParentMessages] = useState([]);
  const [loadingAction, setLoadingAction] = useState(null);
  const [parentBackupCode, setParentBackupCode] = useState('');
  const [submittingParentBackupCode, setSubmittingParentBackupCode] = useState(false);
  const [parentBackupCodeError, setParentBackupCodeError] = useState('');
  const [parentBackupCodeSuccess, setParentBackupCodeSuccess] = useState('');
  const [upcomingEvents, setUpcomingEvents] = useState([]);
  const [loadingUpcomingEvents, setLoadingUpcomingEvents] = useState(false);
  const [outreachTemplatesOpen, setOutreachTemplatesOpen] = useState(false);

  // --- CONNECT A PARENT MODAL STATE (ATHLETE PORTAL) ---
  const [isConnectParentOpen, setIsConnectParentOpen] = useState(false);
  const [parentInviteSentInfo, setParentInviteSentInfo] = useState(null);
  const [autoClaimStatus, setAutoClaimStatus] = useState('idle');
  const [isStandaloneClaimModalOpen, setIsStandaloneClaimModalOpen] = useState(false);

  // --- ATHLETE STATE ---
  const activeAthlete = useMemo(() => {
    const direct = players.find((p) =>
      (activeUid && p.athleteUid === activeUid) ||
      (user?.athleteId && p.id === user.athleteId)
    );
    if (direct) {
      const pii = playerPiiById?.[direct.id];
      return pii ? { ...direct, ...pii } : direct;
    }
    return myLinkedAthlete;
  }, [players, activeUid, user?.athleteId, playerPiiById, myLinkedAthlete]);
  const headerAthlete = viewMode === 'athlete' ? (activeAthlete || myLinkedAthlete) : myLinkedAthlete;
  const getPublicProfileUrl = (athleteId) => {
    if (!athleteId) return '';
    return getPlayerProfileUrl(athleteId);
  };
  const {
    targetSchools,
    isTargetSchool,
    toggleTargetSchool,
    reportOutdatedSchool,
    savingTarget
  } = useCollegeActions({
    db,
    appId,
    linkedPlayer: activeAthlete,
    userEmail: user?.email || ''
  });
  const [showTargetsOnly, setShowTargetsOnly] = useState(false);
  const [showQuestionnaireOnly, setShowQuestionnaireOnly] = useState(false);

  const questionnaireCount = useMemo(
    () => COLLEGES_DB.filter((c) => Boolean(getQuestionnaireUrl(c))).length,
    [COLLEGES_DB]
  );

  // Normalize primary tab (4 plain-English tabs: home, profile, colleges, inbox)
  const resolveInitialTab = () => {
    const raw = String(searchParams.get('tab') || '').toLowerCase();
    if (raw === 'profile' || raw === 'graphics') return 'profile';
    if (raw === 'colleges' || raw === 'directory') return 'colleges';
    if (raw === 'inbox') return 'inbox';
    return 'home';
  };
  const [athleteTab, setAthleteTab] = useState(resolveInitialTab);
  const [parentTab, setParentTab] = useState(resolveInitialTab);
  const [parentProfileEditSignal, setParentProfileEditSignal] = useState(0);
  const [showWhoViewedMe, setShowWhoViewedMe] = useState(
    () => String(searchParams.get('tab') || '').toLowerCase() === 'analytics'
  );
  const [isGraphicsStudioOpen, setIsGraphicsStudioOpen] = useState(
    () => String(searchParams.get('tab') || '').toLowerCase() === 'graphics'
  );
  const [profileEditSignal, setProfileEditSignal] = useState(0);

  // Onboarding bar dismissal (dismissible at 100%) & Clinic Code linking modal
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [isClinicCodeModalOpen, setIsClinicCodeModalOpen] = useState(false);
  const [clinicCodeInput, setClinicCodeInput] = useState('');
  const [linkingClinicCode, setLinkingClinicCode] = useState(false);
  const [clinicCodeError, setClinicCodeError] = useState('');
  const [clinicCodeSuccess, setClinicCodeSuccess] = useState('');

  const [threads, setThreads] = useState([]);
  const [unreadInboxCount, setUnreadInboxCount] = useState(0);
  const [activeThread, setActiveThread] = useState(null);
  const [threadMessages, setThreadMessages] = useState([]);
  const [replyContent, setReplyContent] = useState('');
  const [quickIntroDraft, setQuickIntroDraft] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  
  // --- OUTBOUND ENGINE & MATCH STATE ---
  const [collegeSearch, setCollegeSearch] = useState('');
  const [collegeDivision, setCollegeDivision] = useState('All');
  const [collegeQuickFilter, setCollegeQuickFilter] = useState('all'); // 'my_state' | 'nearby_region' | 'all'
  const [collegeQuickFilterTouched, setCollegeQuickFilterTouched] = useState(false);
  const [matchRegionPref, setMatchRegionPref] = useState('InState');
  const [emailModalCollege, setEmailModalCollege] = useState(null);
  const [copiedField, setCopiedField] = useState(null);
  const [isRatingCardOpen, setIsRatingCardOpen] = useState(false);

  const athleteStateCode = (activeAthlete?.state || '').trim().toUpperCase();
  const athleteStateName = findStateByCode(athleteStateCode)?.stateName || athleteStateCode;
  const athleteRegionName = getRegion(athleteStateCode);

  // Auto-select "My State" quick filter when the logged-in athlete has a state on file
  useEffect(() => {
    if (athleteStateCode && !collegeQuickFilterTouched) {
      setCollegeQuickFilter('my_state');
      setMatchRegionPref('InState');
    } else if (!athleteStateCode && !collegeQuickFilterTouched) {
      setCollegeQuickFilter('all');
      setMatchRegionPref('Any');
    }
  }, [athleteStateCode, collegeQuickFilterTouched]);

  // Restore onboarding bar dismissal flag (persisted locally — zero Firestore schema changes)
  useEffect(() => {
    if (!activeAthlete?.id) return;
    try {
      setOnboardingDismissed(
        Boolean(localStorage.getItem(`rushline_onboarding_dismissed_${activeAthlete.id}`))
      );
    } catch {
      setOnboardingDismissed(false);
    }
  }, [activeAthlete?.id]);

  // Helper to support TutorialModal / internal tab activation cleanly
  const handleActivateAthleteTab = (nextTab) => {
    if (nextTab === 'directory') {
      setAthleteTab('colleges');
      return;
    }
    if (nextTab === 'analytics') {
      setAthleteTab('home');
      setShowWhoViewedMe(true);
      return;
    }
    if (nextTab === 'checklist') {
      setAthleteTab('home');
      return;
    }
    if (nextTab === 'graphics') {
      setAthleteTab('profile');
      setIsGraphicsStudioOpen(true);
      return;
    }
    setAthleteTab(nextTab);
  };

  const openProfileEditorFromHome = () => {
    setAthleteTab('profile');
    setProfileEditSignal((n) => n + 1);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openCollegesInMyState = () => {
    if (athleteStateCode) {
      setCollegeQuickFilter('my_state');
      setCollegeQuickFilterTouched(true);
      setMatchRegionPref('InState');
    } else {
      setCollegeQuickFilter('all');
      setMatchRegionPref('Any');
    }
    setShowTargetsOnly(false);
    setAthleteTab('colleges');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLinkClinicCodeSubmit = async (e) => {
    e.preventDefault();
    const cleanCode = clinicCodeInput.trim();
    if (!cleanCode || !activeAthlete?.id || !app) return;
    setLinkingClinicCode(true);
    setClinicCodeError('');
    setClinicCodeSuccess('');
    try {
      const linkFn = httpsCallable(getFunctions(app), 'linkClinicAccessCode');
      await linkFn({
        appId,
        playerId: activeAthlete.id,
        accessCode: cleanCode,
      });
      setClinicCodeSuccess('Clinic code linked! Your RushLine Verified badge and laser times are now unlocked.');
      setClinicCodeInput('');
    } catch (err) {
      setClinicCodeError(
        err?.message || 'Could not verify that clinic code. Double-check the code from your DNA camp email and try again.'
      );
    } finally {
      setLinkingClinicCode(false);
    }
  };

  const ratingCardPublicPlayer = useMemo(() => {
    const targetId = headerAthlete?.id;
    if (!targetId) return headerAthlete || null;
    return players.find((p) => p.id === targetId) || headerAthlete;
  }, [players, headerAthlete]);

  const percentileBenchmark = useMemo(
    () => getPlayerPercentileBenchmark(ratingCardPublicPlayer, players),
    [ratingCardPublicPlayer, players]
  );

  // --- INTERACTIVE RECRUITING CHECKLIST STATE ---
  const [completedTasks, setCompletedTasks] = useState({});

  // --- FIRST-LOGIN TUTORIAL STATE ---
  const familyUserId = user?.uid || user?.email || '';
  const tutorialRole = viewMode === 'parent' ? 'parent' : 'athlete';
  const tutorialStorageKey = familyUserId
    ? `dna_tutorial_seen_${tutorialRole}_${familyUserId}`
    : null;
  const [manualTutorialOpen, setManualTutorialOpen] = useState(false);
  const [dismissedTutorialKeys, setDismissedTutorialKeys] = useState({});
  const hasSeenTutorial = useMemo(() => {
    if (!tutorialStorageKey) return true;
    if (dismissedTutorialKeys[tutorialStorageKey]) return true;
    try {
      return Boolean(localStorage.getItem(tutorialStorageKey));
    } catch {
      return true;
    }
  }, [tutorialStorageKey, dismissedTutorialKeys]);
  const isTutorialOpen = manualTutorialOpen || (!isWelcomeArrival && !hasSeenTutorial);

  const handleCloseTutorial = () => {
    if (tutorialStorageKey) {
      try {
        localStorage.setItem(tutorialStorageKey, 'true');
      } catch {
        // Ignore storage restrictions
      }
      setDismissedTutorialKeys((prev) => ({ ...prev, [tutorialStorageKey]: true }));
    }
    setManualTutorialOpen(false);
  };

  useEffect(() => {
    if (!activeAthlete?.id) return;
    const localSaved = localStorage.getItem(`dna_checklist_${activeAthlete.id}`);
    const parsedLocal = localSaved ? JSON.parse(localSaved) : {};
    const firestoreSaved = activeAthlete.recruitingChecklist || {};
    setCompletedTasks({ ...parsedLocal, ...firestoreSaved });
  }, [activeAthlete?.id, activeAthlete?.recruitingChecklist]);

  const toggleChecklistTask = async (taskId) => {
    if (!activeAthlete?.id) return;
    const updated = { ...completedTasks, [taskId]: !completedTasks[taskId] };
    setCompletedTasks(updated);
    localStorage.setItem(`dna_checklist_${activeAthlete.id}`, JSON.stringify(updated));

    if (db) {
      try {
        const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'players', activeAthlete.id);
        await updateDoc(docRef, { recruitingChecklist: updated });
      } catch (err) {
        console.error("Checklist sync fallback to local:", err);
      }
    }
  };

  // DATA FETCHING: PARENT MODERATION QUEUE
  useEffect(() => {
    if (viewMode !== 'parent' || !activeUid || !db) return;
    const msgsCol = collection(db, 'artifacts', appId, 'public', 'data', 'messages');
    const byUid = new Map();
    const byEmail = new Map();

    const syncMerged = () => {
      const merged = new Map([...byEmail, ...byUid]);
      const msgs = Array.from(merged.values()).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      setParentMessages(msgs);
    };

    const unsubs = [
      onSnapshot(query(msgsCol, where("guardianUid", "==", activeUid)), (snap) => {
        byUid.clear();
        snap.forEach((d) => byUid.set(d.id, { id: d.id, ...d.data() }));
        syncMerged();
      }),
    ];

    const verifiedEmail = authUser?.emailVerified ? (authUser.email || user?.email) : null;
    if (verifiedEmail) {
      unsubs.push(
        onSnapshot(query(msgsCol, where("guardianEmail", "==", verifiedEmail)), (snap) => {
          byEmail.clear();
          snap.forEach((d) => byEmail.set(d.id, { id: d.id, ...d.data() }));
          syncMerged();
        })
      );
    }

    return () => unsubs.forEach((u) => u());
  }, [viewMode, activeUid, authUser?.emailVerified, authUser?.email, user?.email, db, appId]);

  // DATA FETCHING: UPCOMING VERIFIED EVENTS (PARENT PORTAL HOME)
  useEffect(() => {
    if (viewMode !== 'parent' || !isFirebaseActive || !db || !appId) {
      setUpcomingEvents([]);
      setLoadingUpcomingEvents(false);
      return;
    }
    setLoadingUpcomingEvents(true);
    const campsQ = query(
      collection(db, 'artifacts', appId, 'public', 'data', 'camps'),
      orderBy('date', 'asc')
    );
    const unsub = onSnapshot(
      campsQ,
      (snap) => {
        const now = new Date();
        const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
          now.getDate()
        ).padStart(2, '0')}`;
        const list = [];
        snap.forEach((docSnap) => {
          const ev = normalizeEventRecord({ id: docSnap.id, ...docSnap.data() });
          if (String(ev.status || 'active').toLowerCase() === 'archived') return;
          const cutoff = String(ev.endDate || ev.date || '').trim();
          if (!/^\d{4}-\d{2}-\d{2}/.test(cutoff) || cutoff.slice(0, 10) < todayStr) return;
          list.push(ev);
        });
        list.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
        setUpcomingEvents(list.slice(0, 4));
        setLoadingUpcomingEvents(false);
      },
      () => {
        setUpcomingEvents([]);
        setLoadingUpcomingEvents(false);
      }
    );
    return () => unsub();
  }, [viewMode, isFirebaseActive, db, appId]);

  // DATA FETCHING: ATHLETE THREADS & UNREAD APPROVED COACH MESSAGES
  useEffect(() => {
    if (viewMode !== 'athlete' || !activeUid || !db) return;
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'threads'), where("athleteUid", "==", activeUid));
    const unsub = onSnapshot(q, (snap) => {
      const th = []; snap.forEach(doc => th.push({ id: doc.id, ...doc.data() }));
      th.sort((a,b) => b.lastUpdate - a.lastUpdate);
      setThreads(th);
    });

    const unreadQ = query(
      collection(db, 'artifacts', appId, 'public', 'data', 'messages'),
      where("athleteUid", "==", activeUid),
      where("status", "==", "approved")
    );
    const unsubUnread = onSnapshot(
      unreadQ,
      (snap) => {
        let count = 0;
        snap.forEach((d) => {
          const data = d.data();
          if (data?.senderRole === 'scout' && !data?.readAt) count += 1;
        });
        setUnreadInboxCount(count);
      },
      () => {
        setUnreadInboxCount(0);
      }
    );

    return () => {
      unsub();
      unsubUnread();
    };
  }, [viewMode, activeUid, db, appId]);

  // DATA FETCHING: ATHLETE ACTIVE THREAD MESSAGES
  useEffect(() => {
    if (viewMode !== 'athlete' || !activeThread || !db) return;
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'messages'), where("threadId", "==", activeThread.threadId));
    const unsub = onSnapshot(q, (snap) => {
      const msgs = []; snap.forEach(doc => msgs.push({ id: doc.id, ...doc.data() }));
      msgs.sort((a,b) => a.timestamp - b.timestamp);
      setThreadMessages(msgs);

      msgs.forEach(m => {
        if (m.senderRole === 'scout' && m.status === 'approved' && !m.readAt) {
          httpsCallable(getFunctions(app), 'markMessageRead')({ messageId: m.id, appId }).catch(console.error);
        }
      });
    });
    return () => unsub();
  }, [viewMode, activeThread, db, appId, app]);

  // PARENT ACTION: APPROVE/REJECT
  const handleModerate = async (msgId, action) => {
    setLoadingAction(msgId);
    try {
      const moderateMessage = httpsCallable(getFunctions(app), 'moderateMessage');
      await moderateMessage({ messageId: msgId, action, appId });
    } catch (e) { alert("Error updating message: " + e.message); }
    setLoadingAction(null);
  };

  // PARENT ACTION: ACCEPT BACKUP INVITE CODE
  const handleParentBackupCodeSubmit = async (e) => {
    e.preventDefault();
    setParentBackupCodeError('');
    setParentBackupCodeSuccess('');
    const cleanCode = parentBackupCode.trim().toUpperCase();
    if (!cleanCode) {
      setParentBackupCodeError('Enter the backup code from your athlete invite email (for example: PR-ABCD-2345).');
      return;
    }
    if (authUser?.emailVerified !== true) {
      setParentBackupCodeError('Please verify your email address first using the banner above before entering a backup code.');
      return;
    }
    if (!app || !appId) {
      setParentBackupCodeError('Unable to link right now. Please refresh and try again.');
      return;
    }
    setSubmittingParentBackupCode(true);
    try {
      const acceptFn = httpsCallable(getFunctions(app), 'acceptParentInvite');
      const res = await acceptFn({ appId, fallbackCode: cleanCode });
      const data = res?.data || {};
      if (typeof syncLinkedFamilyProfile === 'function') {
        syncLinkedFamilyProfile({ playerId: data.playerId || null, role: 'parent' });
      }
      setParentBackupCode('');
      setParentBackupCodeSuccess(
        `Parent account linked to ${data.athleteName || 'your athlete'}. You now have full access to their profile and Compliance Inbox.`
      );
    } catch (err) {
      setParentBackupCodeError(
        err?.message || 'Could not accept that backup code. Double-check the code and make sure you are signed in with the invited parent email.'
      );
    } finally {
      setSubmittingParentBackupCode(false);
    }
  };

  // ATHLETE ACTION: SEND REPLY
  const handleSendReply = async (e) => {
    e.preventDefault();
    if (!replyContent.trim() || !activeThread || !activeAthlete) return;
    setSendingReply(true);
    try {
      const sendMessage = httpsCallable(getFunctions(app), 'sendMessage');
      await sendMessage({ 
        athleteId: activeAthlete.id, scoutId: activeThread.scoutId, content: replyContent, senderRole: 'athlete', appId 
      });
      setReplyContent('');
    } catch (err) { alert("Failed to send message: " + err.message); }
    setSendingReply(false);
  };

  // ATHLETE ACTION: BUILD & LAUNCH OUTBOUND EMAIL
  const buildEmailPayload = (college) => {
    if (!activeAthlete || !college) return { to: '', subject: '', body: '' };
    const best = getBestEverMetrics(activeAthlete);
    const displayScore = best.dnaScore || formatResolvedRushLineScore(activeAthlete, 'N/A');
    const coachLastName = college.coach && college.coach !== 'TBA' ? college.coach.split(' ').pop() : 'Coach';
    const subject = `${activeAthlete.gradYear} Prospect - ${activeAthlete.name} - ${activeAthlete.primaryPos} - RushLine Score: ${displayScore}`;
    const body = `Coach ${coachLastName},\n\n` +
      `My name is ${activeAthlete.name} and I am a ${activeAthlete.gradYear} ${activeAthlete.primaryPos} from ${activeAthlete.state}. I am very interested in ${college.name}'s women's flag football program and would love to learn more about your recruiting process.\n\n` +
      `Here are my RushLine Verified metrics:\n` +
      `- RushLine Score: ${displayScore}/10.0\n` +
      `- 40-Yd Dash: ${best.sprint || 'N/A'}\n` +
      `- Shuttle: ${best.shuttle || 'N/A'}\n` +
      `- GPA: ${activeAthlete.gpa || 'N/A'}\n\n` +
      `Highlight Film: ${activeAthlete.hudlLink || '[Insert Hudl Link Here]'}\n` +
      `Verified Profile: ${getPublicProfileUrl(activeAthlete.id)}\n\n` +
      `I would love to connect to discuss how I could be a fit for your program.\n\n` +
      `Best regards,\n${activeAthlete.name}\n${activeAthlete.athletePhone || ''}\n${activeAthlete.athleteEmail}`;

    return { to: college.email, subject, body };
  };

  const generateOutboundEmail = (college) => {
    if (!activeAthlete) return;

    if (!college.email) {
      const searchQuery = `${college.name} women's flag football coach email staff directory`;
      window.open(`https://www.google.com/search?q=${encodeURIComponent(searchQuery)}`, '_blank', 'noopener,noreferrer');
      return;
    }

    setEmailModalCollege(college);
  };

  const launchEmailClient = (provider) => {
    if (!emailModalCollege) return;
    const { to, subject, body } = buildEmailPayload(emailModalCollege);
    const encTo = encodeURIComponent(to);
    const encSub = encodeURIComponent(subject);
    const encBody = encodeURIComponent(body);

    let url = '';
    if (provider === 'gmail') {
      url = `https://mail.google.com/mail/?view=cm&fs=1&to=${encTo}&su=${encSub}&body=${encBody}`;
    } else if (provider === 'outlook') {
      url = `https://outlook.live.com/mail/0/deeplink/compose?to=${encTo}&subject=${encSub}&body=${encBody}`;
    } else if (provider === 'yahoo') {
      url = `https://compose.mail.yahoo.com/?to=${encTo}&subj=${encSub}&body=${encBody}`;
    } else if (provider === 'default') {
      window.location.href = `mailto:${to}?subject=${encSub}&body=${encBody}`;
      setEmailModalCollege(null);
      return;
    }

    window.open(url, '_blank', 'noopener,noreferrer');
    setEmailModalCollege(null);
  };

  const handleCopyText = async (text, label) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 2000);
  };

  // SMART FILTERING ALGORITHM FOR COLLEGE DIRECTORY (WITH MY STATE / NEARBY REGION / ALL SCHOOLS)
  const filteredColleges = useMemo(() => {
    const q = collegeSearch.trim().toLowerCase();
    return COLLEGES_DB.filter(c => {
      const confValue = String(c.conference || '').trim();
      const confSlug = String(c.conferenceSlug || getConferenceSlug(confValue)).toLowerCase();
      const matchesSearch =
        !q ||
        (c.name || '').toLowerCase().includes(q) ||
        (c.city || '').toLowerCase().includes(q) ||
        (c.state || '').toLowerCase().includes(q) ||
        confValue.toLowerCase().includes(q) ||
        confSlug.includes(q);
      const matchesDiv =
        collegeDivision === 'All' ||
        new RegExp(`\\b${collegeDivision}\\b`, 'i').test(c.division || '');
      const matchesQuickGeo =
        showTargetsOnly ||
        collegeQuickFilter === 'all' ||
        (collegeQuickFilter === 'my_state' &&
          (!athleteStateCode || (c.state || '').trim().toUpperCase() === athleteStateCode)) ||
        (collegeQuickFilter === 'nearby_region' &&
          (!athleteStateCode || athleteRegionName === 'Other' || getRegion(c.state) === athleteRegionName));
      const matchesTarget = !showTargetsOnly || isTargetSchool(c.name);
      const matchesQuestionnaire = !showQuestionnaireOnly || Boolean(getQuestionnaireUrl(c));
      return matchesSearch && matchesDiv && matchesQuickGeo && matchesTarget && matchesQuestionnaire;
    });
  }, [
    collegeSearch,
    collegeDivision,
    collegeQuickFilter,
    athleteStateCode,
    athleteRegionName,
    COLLEGES_DB,
    showTargetsOnly,
    showQuestionnaireOnly,
    targetSchools,
  ]);

  // --- SMART COLLEGE MATCH RECOMMENDATION ENGINE ---
  const collegeMatches = useMemo(() => {
    if (!activeAthlete) return { tierLabel: 'Developing Prospect', topMatches: [] };
    const score = getResolvedRushLineScore(activeAthlete) || 7.0;
    const gpa = parseFloat(activeAthlete.gpa) || 3.2;
    const athleteState = (activeAthlete.state || 'NJ').trim().toUpperCase();
    const athleteRegion = getRegion(athleteState);

    let tierLabel = 'NAIA / NCAA DII-DIII Target';
    let targetDivs = ['NAIA', 'NCAA DII', 'NCAA DIII'];
    if (score >= 8.3 && gpa >= 3.0) {
      tierLabel = 'NCAA Division I / Top NAIA Target';
      targetDivs = ['NCAA DI', 'NAIA', 'NCAA DII'];
    } else if (score >= 7.4 && gpa >= 2.8) {
      tierLabel = 'NCAA DII / DIII & NAIA Varsity Target';
      targetDivs = ['NCAA DII', 'NAIA', 'NCAA DIII'];
    } else {
      tierLabel = 'NCAA DIII / NAIA / NJCAA Target';
      targetDivs = ['NCAA DIII', 'NAIA', 'NJCAA', '3C2A'];
    }
    const hasDiv = (divStr, target) =>
      new RegExp(`\\b${target}\\b`, 'i').test(divStr || '');

    const scored = COLLEGES_DB.filter(c => {
      if (matchRegionPref === 'InState') return c.state?.toUpperCase() === athleteState;
      if (matchRegionPref === 'HomeRegion') return getRegion(c.state) === athleteRegion;
      return true;
    }).map(c => {
      let fitScore = 72;
      if (targetDivs[0] && hasDiv(c.division, targetDivs[0])) fitScore += 16;
      else if (targetDivs.some(d => hasDiv(c.division, d))) fitScore += 11;

      if (gpa >= 3.5 && (hasDiv(c.division, 'NCAA DIII') || hasDiv(c.division, 'NCAA DI'))) fitScore += 5;
      else if (gpa >= 2.8) fitScore += 3;

      if (c.state?.toUpperCase() === athleteState) fitScore += 5;
      else if (getRegion(c.state) === athleteRegion) fitScore += 3;

      if (c.email) fitScore += 3;

      const viewedBySchool = (activeAthlete.recentViews || []).some(
        v => v.school?.toLowerCase()?.includes(c.name?.toLowerCase())
      );
      if (viewedBySchool) fitScore += 6;

      const finalPct = Math.min(99, fitScore);
      return {
        ...c,
        matchPct: finalPct,
        viewedBySchool,
        matchReason: viewedBySchool
          ? 'Coach Viewed Your Profile + Athletic Fit'
          : c.state?.toUpperCase() === athleteState
          ? `In-State ${c.division} Target`
          : `Strong ${c.division} Athletic & GPA Fit`
      };
    });

    scored.sort((a, b) => b.matchPct - a.matchPct);
    return {
      tierLabel,
      topMatches: scored.slice(0, 6)
    };
  }, [activeAthlete, matchRegionPref, COLLEGES_DB]);

  // --- ANALYTICS CALCULATIONS (SCOUT VIEWS & 14-DAY CHART) ---
  const scoutViews = useMemo(() => {
    if (!activeAthlete?.recentViews || !Array.isArray(activeAthlete.recentViews)) return [];
    return [...activeAthlete.recentViews].sort((a, b) => (b.time || 0) - (a.time || 0));
  }, [activeAthlete]);

  const analyticsSummary = useMemo(() => {
    const now = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
    const viewsLast30Days = scoutViews.filter(v => (now - (v.time || 0)) <= thirtyDaysMs);
    const uniqueSchools = new Set(scoutViews.map(v => v.school).filter(Boolean));

    const days = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now - i * 24 * 60 * 60 * 1000);
      const dayStr = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      const endOfDay = startOfDay + 24 * 60 * 60 * 1000;
      const count = scoutViews.filter(v => v.time >= startOfDay && v.time < endOfDay).length;
      days.push({ label: dayStr, count });
    }
    const maxCount = Math.max(...days.map(d => d.count), 1);

    return {
      totalPublicViews: Number(activeAthlete?.views) || 0,
      totalScoutViews: scoutViews.length,
      last30DaysCount: viewsLast30Days.length,
      uniqueSchoolsCount: uniqueSchools.size,
      chartDays: days,
      maxCount
    };
  }, [scoutViews, activeAthlete]);

  // --- RECRUITING ROADMAP CHECKLIST ITEMS ---
  const checklistItems = useMemo(() => {
    if (!activeAthlete) return [];
    const hasDnaScore = Boolean(
      isAthleteVerified(activeAthlete) && (getResolvedRushLineScore(activeAthlete) ?? 0) > 0
    );
    const hasGpa = Boolean(activeAthlete.gpa && String(activeAthlete.gpa).trim() !== '' && activeAthlete.gpa !== 'N/A');
    const hasFilm = Boolean(activeAthlete.hudlLink || activeAthlete.highlightUrl);
    const hasCustomStats = Boolean(activeAthlete.stat1Value || activeAthlete.metrics?.stat1Value);

    return [
      {
        id: 'claim_profile',
        phase: 'Phase 1: Profile Verification',
        title: 'Claim & Link Official DNA Locker Room Profile',
        desc: 'Verified via 6-digit family access code.',
        autoDone: true
      },
      {
        id: 'dna_combine',
        phase: 'Phase 1: Profile Verification',
        title: 'Complete Official RushLine Verification Clinic',
        desc: 'Get laser-timed 40-yard dash, shuttle, and official RushLine Score.',
        autoDone: hasDnaScore
      },
      {
        id: 'academic_gpa',
        phase: 'Phase 1: Profile Verification',
        title: 'Add Cumulative GPA & Academic Info to Profile',
        desc: 'College scouts filter heavily by GPA for academic scholarship money.',
        autoDone: hasGpa,
        actionLabel: 'Update GPA',
        onAction: () => navigate(`/player/${activeAthlete.id}`)
      },
      {
        id: 'upload_film',
        phase: 'Phase 2: Film & Athletic Resume',
        title: 'Link Highlight Reel (Hudl / YouTube)',
        desc: 'Put your best 8-10 plays at the very beginning of your tape.',
        autoDone: hasFilm,
        actionLabel: 'Add Film URL',
        onAction: () => navigate(`/player/${activeAthlete.id}`)
      },
      {
        id: 'inseason_stats',
        phase: 'Phase 2: Film & Athletic Resume',
        title: 'Post Verified In-Season Production Stats',
        desc: 'Add touchdowns, yardage, or defensive flag pulls/INTs to your public bio.',
        autoDone: hasCustomStats,
        actionLabel: 'Add Stats',
        onAction: () => navigate(`/player/${activeAthlete.id}`)
      },
      {
        id: 'ncaa_naia_reg',
        phase: 'Phase 2: Film & Athletic Resume',
        title: 'Register with NCAA Eligibility Center & PlayNAIA',
        desc: 'Required to receive official athletic scholarship offers at the college level.',
        autoDone: false
      },
      {
        id: 'email_5_matches',
        phase: 'Phase 3: Proactive College Outreach',
        title: 'Send Introductory Emails to Your Top 5 College Matches',
        desc: 'Use our 1-click Outbound Engine to send your RushLine Verified metrics to coaches.',
        autoDone: false,
        actionLabel: 'Go to Colleges',
        onAction: () => setAthleteTab('colleges')
      },
      {
        id: 'pitch_viewing_coaches',
        phase: 'Phase 3: Proactive College Outreach',
        title: 'Follow Up With Every Coach Who Views Your Profile',
        desc: 'Check Who Viewed Me weekly and click "Pitch Coach Back".',
        autoDone: false,
        actionLabel: 'Who Viewed Me',
        onAction: () => {
          setAthleteTab('home');
          setShowWhoViewedMe(true);
        }
      },
      {
        id: 'social_bio',
        phase: 'Phase 4: Recruiting Momentum & Visits',
        title: 'Pin Your RushLine Profile Link to Your Twitter/X & Instagram Bio',
        desc: `Share ${getPublicProfileUrl(activeAthlete.id)} so scouts can verify your numbers.`,
        autoDone: false
      },
      {
        id: 'campus_visit',
        phase: 'Phase 4: Recruiting Momentum & Visits',
        title: 'Schedule Unofficial Campus Visits or College Prospect Days',
        desc: 'Coordinate with your parents to visit top-choice programs in person.',
        autoDone: false
      }
    ];
  }, [activeAthlete, navigate]);

  const checklistProgress = useMemo(() => {
    if (checklistItems.length === 0) return { done: 0, total: 0, pct: 0 };
    const done = checklistItems.filter(item => item.autoDone || completedTasks[item.id]).length;
    return {
      done,
      total: checklistItems.length,
      pct: Math.round((done / checklistItems.length) * 100)
    };
  }, [checklistItems, completedTasks]);

  // --- 4-STEP "GET RECRUITED READY" ONBOARDING BAR (UNVERIFIED ATHLETES ON HOME) ---
  const onboardingState = useMemo(() => {
    if (!activeAthlete) {
      return { show: false, pct: 0, coreDone: 0, steps: [] };
    }
    const verified = isAthleteVerified(activeAthlete);
    const hasBasics = Boolean(
      activeAthlete.gradYear &&
        (activeAthlete.primaryPos || activeAthlete.pos) &&
        String(activeAthlete.highSchool || activeAthlete.school || activeAthlete.externalClub || '').trim()
    );
    const hasFilm = Boolean(
      String(
        activeAthlete.hudlLink ||
          activeAthlete.highlightUrl ||
          activeAthlete.videoUrl ||
          activeAthlete.filmLink ||
          ''
      ).trim()
    );
    const savedCollegesCount = targetSchools?.length || 0;
    const hasThreeColleges = savedCollegesCount >= 3;

    const coreDone = [hasBasics, hasFilm, hasThreeColleges].filter(Boolean).length;
    const pct = Math.round((coreDone / 3) * 100);
    const isComplete = pct === 100;

    return {
      show: !verified && !(isComplete && onboardingDismissed),
      pct,
      coreDone,
      isComplete,
      steps: [
        {
          id: 'basics',
          title: 'Add graduation year, position, and school',
          helper: 'Helps college coaches find you by class year and position.',
          done: hasBasics,
          optional: false,
          actionLabel: 'Update Info',
          onAction: openProfileEditorFromHome,
        },
        {
          id: 'film',
          title: 'Paste 1 highlight film link',
          helper: 'Even a 30-second phone clip works to start.',
          done: hasFilm,
          optional: false,
          actionLabel: 'Add Film Link',
          onAction: openProfileEditorFromHome,
        },
        {
          id: 'colleges',
          title: 'Save 3 colleges you’re curious about',
          helper: `${Math.min(savedCollegesCount, 3)} of 3 saved — starts with programs in ${athleteStateName || 'your state'}.`,
          done: hasThreeColleges,
          optional: false,
          actionLabel: athleteStateCode ? `Browse ${athleteStateCode} Colleges` : 'Browse Colleges',
          onAction: openCollegesInMyState,
        },
        {
          id: 'clinic_code',
          title: 'Optional: Link a Clinic Code',
          helper: 'Have a code from a DNA camp? Unlock your Verified badge here.',
          done: verified,
          optional: true,
          actionLabel: 'Enter Code',
          onAction: () => {
            setClinicCodeError('');
            setClinicCodeSuccess('');
            setIsClinicCodeModalOpen(true);
          },
        },
      ],
    };
  }, [activeAthlete, targetSchools, onboardingDismissed, athleteStateCode, athleteStateName]);

  const handleDismissOnboarding = () => {
    setOnboardingDismissed(true);
    if (activeAthlete?.id) {
      try {
        localStorage.setItem(`rushline_onboarding_dismissed_${activeAthlete.id}`, 'true');
      } catch {
        // Ignore storage restrictions
      }
    }
  };

  const scopedParentMessages = useMemo(() => {
    if (viewMode !== 'parent' || linkedAthletes.length <= 1 || !myLinkedAthlete?.id) {
      return parentMessages;
    }
    return parentMessages.filter(
      (m) => !m.athleteId || m.athleteId === myLinkedAthlete.id
    );
  }, [viewMode, linkedAthletes.length, myLinkedAthlete?.id, parentMessages]);

  const pendingInbound = scopedParentMessages.filter(m => m.status === 'pending' && m.senderRole === 'scout');
  const pendingOutbound = scopedParentMessages.filter(m => m.status === 'draft' && m.senderRole === 'athlete');
  const pendingModerationCount = pendingInbound.length + pendingOutbound.length;
  const recentModeratedMessages = scopedParentMessages.filter(
    (m) => m.status === 'approved' || m.status === 'rejected'
  );
  const parentOutreachTemplates = useMemo(
    () => buildParentOutreachTemplates(ratingCardPublicPlayer || myLinkedAthlete || {}),
    [ratingCardPublicPlayer, myLinkedAthlete]
  );

  const formatEventDateMMDDYYYY = (dateStr) => {
    const m = String(dateStr || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return 'Date TBA';
    return `${m[2]}/${m[3]}/${m[1]}`;
  };
  const hasLinkedParent = Boolean(
    activeAthlete?.guardianUid ||
      (Array.isArray(activeAthlete?.guardianUids) && activeAthlete.guardianUids.length > 0)
  );

  // --- PARENT PORTAL DERIVED VISIBILITY STATUS & 4-STEP READINESS CHECKLIST ---
  const parentPublicPlayer = ratingCardPublicPlayer || myLinkedAthlete;
  const parentEffectiveScore = getResolvedRushLineScore(parentPublicPlayer) ?? 0;
  const parentIsPublicScoreOn = parentPublicPlayer
    ? resolvePublicScoreVisibility(parentPublicPlayer, parentEffectiveScore)
    : false;
  const parentHiddenScoreLabel = parentPublicPlayer
    ? getHiddenPublicScoreLabel(parentPublicPlayer)
    : 'Athlete Submitted';
  const parentVisibilityStatusLine = parentIsPublicScoreOn
    ? 'Public visitors see: Numeric RushLine Score | Approved .edu coaches see: Full Metrics'
    : `Public visitors see: ${parentHiddenScoreLabel} (no numeric score) | Approved .edu coaches see: Full Metrics`;

  const parentFilmStatus = useMemo(() => {
    const p = parentPublicPlayer;
    if (!p) return { hasFilm: false, platformName: null, url: '' };
    const rawFilmUrl = String(
      p.hudlLink || p.highlightUrl || p.videoUrl || p.filmLink || ''
    ).trim();
    if (!rawFilmUrl) return { hasFilm: false, platformName: null, url: '' };
    const embed = getHighlightEmbed(rawFilmUrl);
    const safeUrl = embed?.externalUrl || safeHttpUrl(rawFilmUrl);
    return {
      hasFilm: Boolean(embed || safeUrl),
      platformName: embed?.platformName || (safeUrl ? 'External Link' : null),
      url: safeUrl || '',
    };
  }, [parentPublicPlayer]);

  const parentReadinessChecklist = useMemo(() => {
    const p = parentPublicPlayer;
    if (!p) return null;
    const hasGpa = Boolean(
      p.gpa && String(p.gpa).trim() !== '' && String(p.gpa).trim().toUpperCase() !== 'N/A'
    );
    const hasGradYear = Boolean(p.gradYear && /^\d{4}$/.test(String(p.gradYear).trim()));
    const hasExplicitVisibility = typeof p.showPublicScore === 'boolean';
    const savedCollegesCount = targetSchools?.length || 0;
    const hasThreeColleges = savedCollegesCount >= 3;

    const steps = [
      {
        id: 'gpa_grad',
        title: 'Add GPA & Grad Year',
        helper:
          hasGpa && hasGradYear
            ? `GPA ${p.gpa} · Class of ${p.gradYear} saved on her profile.`
            : 'Add cumulative GPA and graduation year so college coaches can filter accurately.',
        done: hasGpa && hasGradYear,
        actionLabel: 'Edit Profile',
        onAction: () => navigate(`/player/${p.id}`),
      },
      {
        id: 'highlight_film',
        title: 'Link Highlight Film',
        helper: parentFilmStatus.hasFilm
          ? `${parentFilmStatus.platformName || 'Highlight'} film link active on her profile.`
          : 'Paste a YouTube, Hudl, Google Drive, Instagram, or FieldLevel film link.',
        done: parentFilmStatus.hasFilm,
        actionLabel: 'Add Film',
        onAction: () => {
          setParentTab('profile');
          setParentProfileEditSignal((n) => n + 1);
          if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
        },
      },
      {
        id: 'public_score_setting',
        title: 'Review Public Score Setting',
        helper: hasExplicitVisibility
          ? parentIsPublicScoreOn
            ? 'Public visitors see her numeric RushLine Score.'
            : 'Numeric score stays private from public visitors; approved .edu coaches see full metrics.'
          : 'Choose whether public visitors see her numeric score or baseline status.',
        done: hasExplicitVisibility,
        actionLabel: 'Review Setting',
        onAction: () => {
          setParentTab('profile');
          if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
        },
      },
      {
        id: 'target_colleges',
        title: 'Browse 3 Target Colleges',
        helper: `${Math.min(savedCollegesCount, 3)} of 3 target schools saved from ${collegeCountLabel} college programs.`,
        done: hasThreeColleges,
        actionLabel: 'Browse Colleges',
        onAction: () => {
          setParentTab('colleges');
          if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
        },
      },
    ];

    const doneCount = steps.filter((s) => s.done).length;
    return {
      steps,
      doneCount,
      total: steps.length,
      pct: Math.round((doneCount / steps.length) * 100),
    };
  }, [
    parentPublicPlayer,
    parentFilmStatus,
    parentIsPublicScoreOn,
    targetSchools,
    collegeCountLabel,
    navigate,
  ]);

  const renderCollegesContent = () => (
    <div className="w-full max-w-full min-w-0 space-y-6 sm:space-y-8 animate-in fade-in">
      {/* Quick Filter Pill Bar: My State / Nearby Region / All Schools (Dynamic Count) */}
      <div className="w-full max-w-full bg-white rounded-2xl border border-slate-200 shadow-xs p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="min-w-0">
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#007A99] block">
            Quick Location Filter
          </span>
          <p className="text-xs text-[#475569] mt-0.5">
            Start close to home or browse all{' '}
            <span className="font-metric font-bold text-[#0A192F] tabular-nums">
              {collegeCountLabel}
            </span>{' '}
            college flag football programs.
          </p>
        </div>

        <div
          data-testid={
            viewMode === 'parent'
              ? 'parent-colleges-quick-filter-bar'
              : 'athlete-colleges-quick-filter-bar'
          }
          className="flex flex-wrap items-center gap-2"
        >
          <button
            type="button"
            disabled={!athleteStateCode}
            onClick={() => {
              setCollegeQuickFilter('my_state');
              setCollegeQuickFilterTouched(true);
              setMatchRegionPref('InState');
              setShowTargetsOnly(false);
            }}
            className={`min-h-[40px] px-4 py-2 rounded-full text-xs font-extrabold uppercase tracking-wider border transition-colors cursor-pointer ${
              collegeQuickFilter === 'my_state' && !showTargetsOnly
                ? 'bg-[#0A192F] text-[#00E5FF] border-[#00E5FF] shadow-xs'
                : 'bg-[#F8FAFC] text-[#0A192F] border-slate-200 hover:border-[#007A99] disabled:opacity-50'
            }`}
          >
            My State{athleteStateCode ? ` (${athleteStateCode})` : ''}
          </button>

          <button
            type="button"
            disabled={!athleteStateCode}
            onClick={() => {
              setCollegeQuickFilter('nearby_region');
              setCollegeQuickFilterTouched(true);
              setMatchRegionPref('HomeRegion');
              setShowTargetsOnly(false);
            }}
            className={`min-h-[40px] px-4 py-2 rounded-full text-xs font-extrabold uppercase tracking-wider border transition-colors cursor-pointer ${
              collegeQuickFilter === 'nearby_region' && !showTargetsOnly
                ? 'bg-[#0A192F] text-[#00E5FF] border-[#00E5FF] shadow-xs'
                : 'bg-[#F8FAFC] text-[#0A192F] border-slate-200 hover:border-[#007A99] disabled:opacity-50'
            }`}
          >
            Nearby Region
            {athleteStateCode && athleteRegionName !== 'Other' ? ` (${athleteRegionName})` : ''}
          </button>

          <button
            type="button"
            onClick={() => {
              setCollegeQuickFilter('all');
              setCollegeQuickFilterTouched(true);
              setMatchRegionPref('Any');
              setShowTargetsOnly(false);
            }}
            className={`min-h-[40px] px-4 py-2 rounded-full text-xs font-extrabold uppercase tracking-wider border transition-colors font-metric tabular-nums cursor-pointer ${
              collegeQuickFilter === 'all' && !showTargetsOnly
                ? 'bg-[#0A192F] text-[#00E5FF] border-[#00E5FF] shadow-xs'
                : 'bg-[#F8FAFC] text-[#0A192F] border-slate-200 hover:border-[#007A99]'
            }`}
          >
            All Schools ({collegeCountLabel})
          </button>
        </div>
      </div>

      {/* RECOMMENDED MATCHES */}
      {activeAthlete && (
        <div className="w-full max-w-full bg-[#0A192F] text-white rounded-2xl p-5 sm:p-6 md:p-8 shadow-xl border border-[#132F4C] relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-1 bg-[#00E5FF]"></div>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 pb-5 mb-5 border-b border-[#132F4C]">
            <div className="min-w-0 flex-1">
              <div className="inline-flex flex-wrap items-center gap-1.5 max-w-full px-3 py-1 rounded-full bg-[#132F4C] border border-[#00E5FF]/40 text-[#00E5FF] text-[10px] font-black uppercase tracking-wider mb-3">
                <Sparkles size={12} className="shrink-0" /> Recommended Fit • {collegeMatches.tierLabel}
              </div>
              <h3 className="text-xl sm:text-2xl font-extrabold uppercase tracking-tight leading-tight break-words font-display">
                Recommended College Matches For {activeAthlete.name}
              </h3>
              <p className="text-xs text-[#B8C4D0] font-medium mt-1 break-words tabular-nums">
                Based on{' '}
                <strong className="text-white">
                  RushLine Score ({formatResolvedRushLineScore(activeAthlete, 'Ready')})
                </strong>
                , <strong className="text-white">GPA ({activeAthlete.gpa || '3.2'})</strong>, and{' '}
                <strong className="text-white">Home State ({athleteStateCode || 'USA'})</strong>.
              </p>
            </div>

            <div className="flex w-full sm:w-auto max-w-full overflow-x-auto bg-[#132F4C] p-1.5 rounded-2xl border border-[#B8C4D0]/20 shrink-0 gap-1">
              {[
                { id: 'InState', label: `My State (${athleteStateCode || 'NJ'})` },
                { id: 'HomeRegion', label: `${athleteRegionName} Region` },
                { id: 'Any', label: 'All Schools' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMatchRegionPref(opt.id)}
                  className={`min-h-[40px] px-3.5 py-2 rounded-xl text-[10px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    matchRegionPref === opt.id
                      ? 'bg-[#0A192F] text-white border border-[#00E5FF]/60 shadow-sm'
                      : 'text-[#B8C4D0] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {collegeMatches.topMatches.length === 0 ? (
            <div className="text-center py-8 text-slate-300 text-xs font-semibold space-y-3">
              <p>No matched programs found in this filter yet.</p>
              <button
                type="button"
                onClick={() => setMatchRegionPref('Any')}
                className="px-4 py-2 rounded-xl bg-[#00E5FF] text-[#0A192F] text-xs font-extrabold uppercase tracking-wider cursor-pointer"
              >
                Show All Schools
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {collegeMatches.topMatches.map((college) => (
                <CollegeTradingCard
                  key={`match-${college.id}`}
                  school={college}
                  starred={isTargetSchool(college.name)}
                  savingTarget={savingTarget === college.name}
                  canStar={Boolean(activeAthlete)}
                  onToggleStar={toggleTargetSchool}
                  onReport={reportOutdatedSchool}
                  onEmailClick={generateOutboundEmail}
                  matchPct={college.matchPct}
                  matchReason={college.matchReason}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* FULL DIRECTORY + SAVED TARGET SCHOOLS */}
      <div className="w-full max-w-full overflow-hidden bg-white rounded-2xl shadow-xs border border-slate-200 p-5 sm:p-6 md:p-8">
        <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center mb-6 gap-4 border-b border-slate-100 pb-5">
          <div className="min-w-0 flex-1">
            <h3
              className="text-lg sm:text-xl font-extrabold uppercase tracking-tight text-[#0A192F]"
              style={displayFont}
            >
              Colleges &amp; Saved Target Schools
            </h3>
            <p className="text-xs font-semibold text-[#475569] mt-1">
              Showing{' '}
              <span className="font-metric font-bold text-[#0A192F] tabular-nums">
                {filteredColleges.length}
              </span>{' '}
              of{' '}
              <span className="font-metric font-bold text-[#0A192F] tabular-nums">
                {collegeCountLabel}
              </span>{' '}
              women&apos;s flag football programs.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 w-full xl:w-auto">
            {activeAthlete && (
              <button
                type="button"
                onClick={() => setShowTargetsOnly(!showTargetsOnly)}
                className={`min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-full text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-1.5 border transition-colors shrink-0 cursor-pointer ${
                  showTargetsOnly
                    ? 'bg-[#00E5FF] text-[#0A192F] border-[#00E5FF] shadow-sm'
                    : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                }`}
              >
                <Star
                  size={13}
                  className={showTargetsOnly ? 'fill-[#0A192F]' : 'fill-amber-400'}
                />
                Saved Targets (
                <span className="font-metric tabular-nums">{targetSchools.length}</span>)
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowQuestionnaireOnly(!showQuestionnaireOnly)}
              className={`min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-full text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-1.5 border transition-colors shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${
                showQuestionnaireOnly
                  ? 'bg-[#0A192F] text-white border-[#00E5FF] shadow-sm'
                  : 'bg-white text-[#0A192F] border-[#B8C4D0] hover:border-[#007A99] hover:text-[#007A99]'
              }`}
            >
              <ClipboardList
                size={13}
                className={showQuestionnaireOnly ? 'text-[#00E5FF]' : 'text-[#007A99]'}
              />
              Questionnaires (
              <span className="font-metric tabular-nums">{questionnaireCount}</span>)
            </button>
            <select
              aria-label="Filter colleges by division"
              className="min-h-[44px] w-full sm:w-auto bg-white border border-[#B8C4D0] rounded-full px-4 py-2.5 text-sm font-bold text-[#0A192F] focus:ring-2 focus:ring-[#00E5FF] focus:border-[#00E5FF] transition-all focus:outline-none cursor-pointer"
              value={collegeDivision}
              onChange={(e) => setCollegeDivision(e.target.value)}
            >
              <option value="All">All Divisions</option>
              <option value="NCAA DI">NCAA Division I</option>
              <option value="NCAA DII">NCAA Division II</option>
              <option value="NCAA DIII">NCAA Division III</option>
              <option value="NAIA">NAIA</option>
              <option value="NJCAA">NJCAA (JuCo)</option>
              <option value="3C2A">3C2A (Cali JuCo)</option>
              <option value="USCAA">USCAA</option>
            </select>

            <div className="relative w-full sm:w-64">
              <Search
                className="absolute left-4 top-1/2 transform -translate-y-1/2 text-slate-400"
                size={16}
              />
              <input
                type="text"
                placeholder="Search by name or state..."
                className="w-full bg-white border border-[#B8C4D0] rounded-full pl-11 pr-4 py-2.5 text-sm font-medium text-[#0A192F] focus:ring-2 focus:ring-[#00E5FF] focus:border-[#00E5FF] transition-all focus:outline-none"
                value={collegeSearch}
                onChange={(e) => setCollegeSearch(e.target.value)}
              />
            </div>
          </div>
        </div>

        {filteredColleges.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-8 text-center space-y-3">
            <p className="text-sm font-bold text-[#0A192F]">
              No programs match your current filter.
            </p>
            <div className="flex flex-wrap justify-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setCollegeQuickFilter('nearby_region');
                  setCollegeQuickFilterTouched(true);
                  setShowTargetsOnly(false);
                }}
                className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-xs font-bold text-[#0A192F] cursor-pointer"
              >
                Try Nearby Region
              </button>
              <button
                type="button"
                onClick={() => {
                  setCollegeQuickFilter('all');
                  setCollegeQuickFilterTouched(true);
                  setCollegeDivision('All');
                  setCollegeSearch('');
                  setShowTargetsOnly(false);
                  setShowQuestionnaireOnly(false);
                }}
                className="px-4 py-2 rounded-xl bg-[#00E5FF] text-[#0A192F] text-xs font-extrabold uppercase tracking-wider cursor-pointer"
              >
                Show All Schools ({collegeCountLabel})
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {filteredColleges.map((college) => (
              <CollegeTradingCard
                key={college.id}
                school={college}
                starred={isTargetSchool(college.name)}
                savingTarget={savingTarget === college.name}
                canStar={Boolean(activeAthlete)}
                onToggleStar={toggleTargetSchool}
                onReport={reportOutdatedSchool}
                onEmailClick={generateOutboundEmail}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="w-full max-w-[1600px] mx-auto px-3.5 sm:px-6 pt-5 sm:pt-8 pb-28 md:pb-12 overflow-x-clip box-border animate-in fade-in">
      
      {/* GLOBAL HEADER */}
      <div className="w-full max-w-full overflow-hidden rounded-2xl p-4 sm:p-8 flex flex-col md:flex-row justify-between items-stretch md:items-center gap-4 sm:gap-6 mb-6 sm:mb-8 border bg-[#0A192F] border-[#132F4C] shadow-xl transition-colors">
        <div className="flex items-center gap-3.5 sm:gap-5 min-w-0 flex-1">
          <div className="p-3 sm:p-4 rounded-2xl shrink-0 bg-[#132F4C] border border-[#00E5FF]/35">
            {viewMode === 'parent' ? <Shield size={24} className="text-[#00E5FF] sm:w-7 sm:h-7" /> : <User size={24} className="text-[#00E5FF] sm:w-7 sm:h-7" />}
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl sm:text-2xl font-extrabold uppercase tracking-tight leading-tight break-words text-white font-display">
              {viewMode === 'parent' ? 'Family Inbox' : 'Athlete Locker Room'}
            </h2>
            <p className="text-[11px] sm:text-xs font-bold uppercase tracking-wider sm:tracking-widest mt-1 break-all sm:break-words text-[#00E5FF]">
              Account: {user?.email}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 w-full md:w-auto min-w-0">
          {headerAthlete?.id && viewMode !== 'parent' && (
            <div
              className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto"
            >
              <button
                type="button"
                onClick={() =>
                  handleCopyText(
                    getPublicProfileUrl(headerAthlete.id),
                    'profile_link'
                  )
                }
                className={`min-h-[44px] w-full sm:w-auto justify-center text-xs font-bold border px-4 py-2.5 rounded-full uppercase tracking-wider transition-all flex items-center gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${
                  copiedField === 'profile_link'
                    ? 'bg-emerald-500 text-white border-emerald-400 shadow-sm'
                    : 'text-white border-[#B8C4D0]/30 bg-[#132F4C] hover:border-[#00E5FF]/60'
                }`}
              >
                {copiedField === 'profile_link' ? (
                  <>
                    <Check size={14} /> Link Copied!
                  </>
                ) : (
                  <>
                    <Copy size={14} className="text-[#00E5FF]" /> Copy Profile Link
                  </>
                )}
              </button>
              <button 
                type="button"
                onClick={() => navigate(`/player/${headerAthlete.id}`)} 
                className="min-h-[44px] w-full sm:w-auto justify-center text-xs font-bold bg-[#007A99] hover:bg-[#005F77] border border-[#00E5FF]/50 text-white px-5 py-2.5 rounded-full uppercase tracking-wider shadow-md transition-all flex items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
              >
                <User size={14} /> View Public Profile
              </button>
            </div>
          )}
          <div
            data-tour={viewMode === 'parent' ? 'family-settings' : 'athlete-settings'}
            className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full sm:w-auto"
          >
            {viewMode === 'parent' && !headerAthlete?.id && (
              <Link
                to="/account"
                data-testid="parent-account-settings-link"
                className="min-h-[44px] w-full sm:w-auto justify-center text-xs font-bold border px-4 py-2.5 rounded-full uppercase tracking-wider transition-colors flex items-center gap-1.5 text-white border-[#B8C4D0]/30 bg-[#132F4C] hover:border-[#00E5FF]/60"
              >
                <Settings size={13} className="text-[#00E5FF]" /> Account Settings
              </Link>
            )}
            <button
              type="button"
              onClick={() => setManualTutorialOpen(true)}
              className="min-h-[44px] w-full sm:w-auto justify-center text-xs font-bold border px-4 py-2.5 rounded-full uppercase tracking-wider transition-colors flex items-center gap-1.5 text-[#00E5FF] border-[#00E5FF]/40 bg-[#132F4C] hover:bg-[#007A99] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
            >
              <HelpCircle size={13} /> Tips
            </button>
          </div>
        </div>
      </div>

      <EmailVerificationBanner />

      <AutoClaimProfileBanner
        isAlreadyVerified={isAthleteVerified(headerAthlete)}
        onCheckStatusChange={setAutoClaimStatus}
      />

      {!isAthleteVerified(headerAthlete) && autoClaimStatus === 'not_found' && (
        <section
          data-testid="family-standalone-claim-banner"
          aria-label="Request to link verified clinic profile"
          className="mb-6 w-full max-w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <p className="text-xs sm:text-sm font-medium text-slate-700 leading-relaxed min-w-0">
            Attended a DNA / RushLine clinic? Request to link your verified profile.
          </p>
          <button
            type="button"
            data-testid="family-open-standalone-claim-btn"
            onClick={() => setIsStandaloneClaimModalOpen(true)}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-white hover:bg-[#0A192F] hover:text-[#00E5FF] border border-slate-300 text-[#0A192F] text-xs font-extrabold uppercase tracking-wider shrink-0 cursor-pointer transition-colors"
          >
            Request Verified Profile
          </button>
        </section>
      )}

      {isClaimedArrival && !claimedToastDismissed && (
        <div
          role="status"
          data-testid="parent-invite-claimed-toast"
          className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-950 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3 min-w-0">
            <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-xs sm:text-sm font-semibold leading-relaxed">
              {viewMode === 'athlete'
                ? 'Profile claimed! Your verified RushLine combine profile is now linked to your Athlete Locker Room.'
                : "Parent account linked! You now have full access to your athlete's profile and Family Compliance Inbox."}
            </p>
          </div>
          <button
            type="button"
            onClick={handleDismissClaimedToast}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white border border-emerald-200 hover:bg-emerald-100 text-xs font-bold uppercase tracking-wider text-emerald-900 shrink-0 self-end sm:self-center cursor-pointer transition-colors"
          >
            Dismiss
          </button>
        </div>
      )}

      {isWelcomeArrival && !welcomeDismissed && (
        <div
          data-testid="portal-welcome-banner"
          className="mb-6 rounded-2xl border-2 border-[#00E5FF]/60 bg-[#0A192F] text-white px-5 py-4 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-1 min-w-0">
            <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#00E5FF]">
              Welcome to RushLine Ratings
            </p>
            <p className="text-sm font-bold text-white leading-snug">
              {viewMode === 'parent'
                ? 'Your Parent Dashboard is live. Review your athlete profile, recruiting roadmap, and compliance inbox below.'
                : 'Your free Athlete Submitted profile is live now. Start with your 10-Second Readiness Checklist below to get recruiting-ready.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleDismissWelcome}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#132F4C] hover:bg-[#007A99] border border-[#00E5FF]/40 text-xs font-bold uppercase tracking-wider text-white shrink-0 self-end sm:self-center transition-colors"
          >
            Got It
          </button>
        </div>
      )}

      {(activeAthlete?.isHidden === true || myLinkedAthlete?.isHidden === true) && (
        <div className="w-full max-w-full overflow-hidden mb-6 bg-amber-50/80 border border-amber-200 rounded-2xl px-4 py-3.5 flex items-start sm:items-center gap-3">
          <div className="p-2 rounded-xl bg-white border border-amber-200 text-amber-600 shrink-0">
            <EyeOff size={16} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-extrabold uppercase tracking-wider text-amber-900" style={displayFont}>
              Profile Currently Hidden from Public &amp; Scout Directories
            </p>
            <p className="text-xs font-medium text-amber-800/90 mt-0.5 leading-relaxed break-words">
              Your locker room, metrics, and event history remain safely stored, but this profile is currently hidden from public leaderboards and college scout searches. Contact RushLine Ratings support (support@rushlineratings.com) if you would like it made visible again.
            </p>
          </div>
        </div>
      )}

      {/* PARENT VIEW — 4-TAB MIRROR (HOME, PLAYER PROFILE, COLLEGES, INBOX) */}
      {viewMode === 'parent' && (
        <div className="w-full max-w-full min-w-0 space-y-6 animate-in fade-in slide-in-from-left-4">
          {/* LINKED ATHLETE HERO CARD (NAME, POS, GRAD YEAR + PRIMARY/SECONDARY CTAS + ACCOUNT SETTINGS) */}
          {myLinkedAthlete && (
            <section
              data-testid="parent-athlete-hero-card"
              data-tour="family-colleges"
              className="w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200 shadow-xs p-6 md:p-8 space-y-5"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                <div className="flex items-center gap-4 min-w-0 flex-1">
                  <AthleteAvatar
                    src={myLinkedAthlete.avatar || myLinkedAthlete.photo || myLinkedAthlete.photoUrl}
                    alt={myLinkedAthlete.name || 'Linked athlete'}
                    sizeClass="w-14 h-14 sm:w-16 sm:h-16"
                    shapeClass="rounded-2xl"
                    className="shrink-0 border border-slate-200"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#007A99] block">
                      Recruiting Radar &bull; Linked Athlete
                    </span>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3
                        data-testid="parent-hero-athlete-name"
                        className="text-xl sm:text-2xl font-extrabold text-[#0A192F] tracking-tight leading-snug break-words"
                        style={displayFont}
                      >
                        {myLinkedAthlete.name}
                      </h3>
                      {linkedAthletes.length > 1 && (
                        <select
                          aria-label="Switch linked athlete"
                          data-testid="parent-athlete-switcher"
                          value={myLinkedAthlete.id}
                          onChange={(e) => setSelectedParentAthleteId(e.target.value)}
                          className="min-h-[44px] sm:min-h-[38px] max-w-full bg-[#F8FAFC] border border-slate-300 rounded-xl px-3 py-1.5 text-base sm:text-xs font-bold text-[#0A192F] focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30 cursor-pointer tabular-nums"
                        >
                          {linkedAthletes.map((ath) => (
                            <option key={ath.id} value={ath.id}>
                              {ath.name}
                              {ath.gradYear ? ` ('${String(ath.gradYear).slice(-2)})` : ''}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm font-semibold text-[#475569] tabular-nums">
                      <span className="text-[#0A192F] font-bold">
                        {myLinkedAthlete.primaryPos || 'ATH'}
                        {myLinkedAthlete.secondaryPos ? ` / ${myLinkedAthlete.secondaryPos}` : ''}
                      </span>
                      {myLinkedAthlete.gradYear && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">|</span>
                          <span>Class of {myLinkedAthlete.gradYear}</span>
                        </>
                      )}
                      {myLinkedAthlete.gpa && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">|</span>
                          <span>GPA {myLinkedAthlete.gpa}</span>
                        </>
                      )}
                      {myLinkedAthlete.state && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">|</span>
                          <span>
                            {myLinkedAthlete.city ? `${myLinkedAthlete.city}, ` : ''}
                            {myLinkedAthlete.state}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 shrink-0">
                  <Link
                    to={`/player/${myLinkedAthlete.id}`}
                    data-testid="parent-edit-profile-link"
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-xs sm:text-sm font-extrabold uppercase tracking-wider shadow-xs inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A192F]"
                  >
                    <Edit3 size={15} className="shrink-0" aria-hidden="true" />
                    <span>Edit Daughter&apos;s Profile</span>
                  </Link>
                  <Link
                    to={`/profile/${myLinkedAthlete.id}`}
                    data-testid="parent-view-public-profile-link"
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-white text-xs sm:text-sm font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
                  >
                    <Eye size={15} className="text-[#00E5FF] shrink-0" aria-hidden="true" />
                    <span>View Public Profile</span>
                  </Link>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs font-semibold text-[#475569]">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                  <span>
                    <strong className="text-[#0A192F]">{analyticsSummary.totalScoutViews}</strong>{' '}
                    Verified College Coach Views ({analyticsSummary.uniqueSchoolsCount}{' '}
                    {analyticsSummary.uniqueSchoolsCount === 1 ? 'School' : 'Schools'})
                  </span>
                  <span className="text-slate-300 hidden sm:inline" aria-hidden="true">&bull;</span>
                  <span>
                    Recruiting Roadmap:{' '}
                    <strong className="text-emerald-700">{checklistProgress.pct}% Complete</strong>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0">
                  <button
                    type="button"
                    data-testid="parent-copy-profile-link-btn"
                    onClick={() =>
                      handleCopyText(
                        getPublicProfileUrl(myLinkedAthlete.id),
                        'parent_profile_link'
                      )
                    }
                    className={`min-h-[44px] sm:min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      copiedField === 'parent_profile_link'
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-[#F8FAFC] hover:bg-slate-100 border-slate-200 text-[#0A192F]'
                    }`}
                  >
                    {copiedField === 'parent_profile_link' ? (
                      <>
                        <Check size={13} className="text-emerald-600" aria-hidden="true" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy size={13} className="text-[#007A99]" aria-hidden="true" />
                        <span>Copy Profile Link</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    data-testid="parent-share-rating-card-btn"
                    onClick={() => setIsRatingCardOpen(true)}
                    className="min-h-[44px] sm:min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#F8FAFC] hover:bg-slate-100 border border-slate-200 text-[#0A192F] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Share2 size={13} className="text-[#007A99]" aria-hidden="true" />
                    <span>Share Rating Card</span>
                  </button>

                  <Link
                    to="/account"
                    data-testid="parent-account-settings-link"
                    className="min-h-[44px] sm:min-h-[38px] px-2.5 py-1.5 inline-flex items-center gap-1.5 text-xs font-bold text-[#007A99] hover:text-[#0A192F] transition-colors shrink-0"
                  >
                    <Settings size={14} aria-hidden="true" />
                    <span>Account Settings</span>
                  </Link>
                </div>
              </div>
            </section>
          )}

          {/* PARENT 4-TAB NAVIGATION — Mirrors Athlete Portal (Single DOM Instance, Zero Duplicate Tabs, Zero Floating-Widget Overlap on Mobile) */}
          <nav
            aria-label="Parent Dashboard Navigation"
            data-testid="parent-primary-tabs"
            className="bg-[#0A192F] border border-[#132F4C] p-1.5 sm:p-2 rounded-2xl shadow-md w-full max-w-full"
          >
            <div className="grid grid-cols-4 gap-1 sm:gap-2 max-w-[1600px] mx-auto">
              {[
                { id: 'home', label: 'Home', icon: Home, badge: null },
                { id: 'profile', label: 'Player Profile', icon: User, badge: null },
                {
                  id: 'colleges',
                  label: 'Colleges',
                  icon: Compass,
                  badge: targetSchools.length > 0 ? targetSchools.length : null,
                },
                {
                  id: 'inbox',
                  label: 'Inbox',
                  icon: Mail,
                  badge: pendingModerationCount > 0 ? pendingModerationCount : null,
                },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = parentTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-testid={`parent-tab-${tab.id}`}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      setParentTab(tab.id);
                      if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`relative min-h-[48px] md:min-h-[44px] px-1.5 py-1.5 md:px-4 md:py-3 rounded-xl text-[10px] sm:text-[11px] md:text-xs font-bold uppercase tracking-wider flex flex-col md:flex-row items-center justify-center gap-1 md:gap-2 min-w-0 transition-all font-display cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${
                      active
                        ? 'bg-[#132F4C] text-white border-b-[3px] border-[#00E5FF] shadow-md'
                        : 'text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50 border-b-[3px] border-transparent'
                    }`}
                  >
                    <Icon size={17} className={`shrink-0 ${active ? 'text-[#00E5FF]' : ''}`} aria-hidden="true" />
                    <span className="truncate max-w-full leading-none">{tab.label}</span>
                    {tab.badge !== null && (
                      <span
                        data-testid={`parent-tab-${tab.id}-badge`}
                        className={`px-1.5 py-0.5 rounded-full text-[9px] font-black font-metric tabular-nums leading-none shrink-0 md:static absolute top-1 right-1.5 ${
                          active
                            ? 'bg-[#00E5FF] text-[#0A192F]'
                            : 'bg-[#132F4C] text-[#00E5FF] border border-[#00E5FF]/40'
                        }`}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </nav>

          {/* PARENT TAB 1: HOME (GROWTH SCORE + 4-STEP READINESS CHECKLIST + QUICK JUMPS + BACKUP CODE) */}
          {parentTab === 'home' && (
            <div data-testid="parent-panel-home" className="w-full max-w-full min-w-0 space-y-6 animate-in fade-in">
              {myLinkedAthlete && (
                <GrowthScoreSummaryCard player={parentPublicPlayer} />
              )}

              {/* 4-STEP PROFILE READINESS CHECKLIST */}
              {parentReadinessChecklist && (
                <section
                  data-testid="parent-readiness-checklist"
                  aria-label="Profile Readiness Checklist"
                  className="w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200 shadow-xs p-6 md:p-8 space-y-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="text-[11px] font-extrabold uppercase tracking-widest text-[#007A99] block">
                        Parent Quick-Start
                      </span>
                      <h3 className="text-lg sm:text-xl font-extrabold text-[#0A192F] tracking-tight mt-0.5">
                        Profile Readiness Checklist
                      </h3>
                    </div>
                    <div className="text-left sm:text-right shrink-0 tabular-nums">
                      <span
                        data-testid="parent-readiness-progress"
                        className="text-2xl font-extrabold text-[#0A192F] leading-none"
                      >
                        {parentReadinessChecklist.doneCount}/{parentReadinessChecklist.total}
                      </span>
                      <span className="block text-[11px] font-bold uppercase tracking-wider text-[#475569] mt-0.5">
                        Steps Complete ({parentReadinessChecklist.pct}%)
                      </span>
                    </div>
                  </div>

                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200/80">
                    <div
                      style={{ width: `${parentReadinessChecklist.pct}%` }}
                      className="h-full rounded-full bg-[#00E5FF] transition-all duration-500"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {parentReadinessChecklist.steps.map((step, idx) => (
                      <div
                        key={step.id}
                        data-testid={`parent-readiness-step-${step.id}`}
                        className={`rounded-xl border p-4 flex items-start justify-between gap-3 transition-colors ${
                          step.done
                            ? 'bg-emerald-50/60 border-emerald-200'
                            : 'bg-[#F8FAFC] border-slate-200/80'
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div
                            className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 text-xs font-extrabold tabular-nums ${
                              step.done
                                ? 'bg-emerald-600 text-white'
                                : 'bg-[#0A192F] text-[#00E5FF]'
                            }`}
                          >
                            {step.done ? <Check size={13} aria-hidden="true" /> : idx + 1}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-sm font-bold leading-snug ${
                                step.done ? 'text-emerald-900' : 'text-[#0A192F]'
                              }`}
                            >
                              {step.title}
                            </p>
                            <p className="text-xs text-[#475569] mt-1 leading-relaxed tabular-nums">
                              {step.helper}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={step.onAction}
                          className={`min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-xl text-[11px] font-extrabold uppercase tracking-wider shrink-0 cursor-pointer transition-colors ${
                            step.done
                              ? 'bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                              : 'bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F]'
                          }`}
                        >
                          {step.actionLabel}
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* QUICK JUMPS: EDIT PROFILE / COLLEGES / INBOX */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <button
                  type="button"
                  data-testid="parent-quick-profile"
                  onClick={() => setParentTab('profile')}
                  className="text-left bg-white hover:border-[#00E5FF] rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs transition-all flex items-start justify-between gap-4 group cursor-pointer"
                >
                  <div className="min-w-0 space-y-1.5">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#007A99]">
                      <User size={14} aria-hidden="true" /> Player Profile
                    </span>
                    <h4 className="text-base sm:text-lg font-extrabold text-[#0A192F] leading-tight">
                      Edit Profile &amp; Visibility
                    </h4>
                    <p className="text-xs text-[#475569] leading-relaxed">
                      Update GPA, highlight film links, and public score visibility settings.
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-[#0A192F] text-[#00E5FF] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <ChevronRight size={18} />
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="parent-quick-colleges"
                  onClick={() => setParentTab('colleges')}
                  className="text-left bg-white hover:border-[#00E5FF] rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs transition-all flex items-start justify-between gap-4 group cursor-pointer"
                >
                  <div className="min-w-0 space-y-1.5">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#007A99]">
                      <Compass size={14} aria-hidden="true" /> College Directory
                    </span>
                    <h4 className="text-base sm:text-lg font-extrabold text-[#0A192F] leading-tight tabular-nums">
                      Browse {collegeCountLabel} Programs
                    </h4>
                    <p className="text-xs text-[#475569] leading-relaxed">
                      Filter women&apos;s flag programs by state, division, and saved target list.
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-[#0A192F] text-[#00E5FF] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <ChevronRight size={18} />
                  </div>
                </button>

                <button
                  type="button"
                  data-testid="parent-quick-inbox"
                  onClick={() => setParentTab('inbox')}
                  className="text-left bg-white hover:border-[#00E5FF] rounded-2xl border border-slate-200/80 p-5 sm:p-6 shadow-xs transition-all flex items-start justify-between gap-4 group cursor-pointer"
                >
                  <div className="min-w-0 space-y-1.5">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#007A99]">
                      <Shield size={14} aria-hidden="true" /> Compliance Inbox
                    </span>
                    <h4 className="text-base sm:text-lg font-extrabold text-[#0A192F] leading-tight tabular-nums">
                      {pendingModerationCount > 0
                        ? `${pendingModerationCount} Pending ${pendingModerationCount === 1 ? 'Review' : 'Reviews'}`
                        : 'All Caught Up'}
                    </h4>
                    <p className="text-xs text-[#475569] leading-relaxed">
                      {pendingModerationCount > 0
                        ? 'Approve or reject inbound college coach messages and athlete draft replies.'
                        : 'No unreviewed coach messages or athlete drafts right now.'}
                    </p>
                  </div>
                  <div className="w-10 h-10 rounded-xl bg-[#0A192F] text-[#00E5FF] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <ChevronRight size={18} />
                  </div>
                </button>
              </div>

              {/* UPCOMING VERIFIED EVENTS (LIVE FIRESTORE FEED — ZERO HARDCODED EXPIRED DATES) */}
              <section
                data-testid="parent-upcoming-events-card"
                aria-label="Upcoming Verified Events"
                className="w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200 shadow-xs p-6 md:p-8 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                  <div className="min-w-0">
                    <span className="text-[11px] font-extrabold uppercase tracking-widest text-[#007A99] block">
                      Combines &amp; Prospect Days
                    </span>
                    <h3 className="text-lg sm:text-xl font-extrabold text-[#0A192F] tracking-tight mt-0.5">
                      Upcoming Verified Events
                    </h3>
                  </div>
                  <Link
                    to="/events"
                    data-testid="parent-upcoming-events-calendar-link"
                    className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#007A99] hover:text-[#0A192F] transition-colors shrink-0"
                  >
                    <span>View Full Calendar</span>
                    <ChevronRight size={14} aria-hidden="true" />
                  </Link>
                </div>

                {loadingUpcomingEvents ? (
                  <div className="py-6 flex items-center justify-center gap-2 text-xs font-semibold text-slate-500">
                    <Loader2 size={16} className="animate-spin text-[#007A99]" />
                    <span>Checking upcoming events...</span>
                  </div>
                ) : upcomingEvents.length === 0 ? (
                  <div
                    data-testid="parent-upcoming-events-empty"
                    className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <p className="text-xs sm:text-sm font-medium text-[#475569] leading-relaxed">
                      No upcoming combines listed yet — check the full events calendar for new dates.
                    </p>
                    <Link
                      to="/events"
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-[#00E5FF] text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center shrink-0 transition-colors"
                    >
                      Open Events Calendar
                    </Link>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 overflow-hidden">
                    {upcomingEvents.map((ev) => {
                      const slug = getEventSlug(ev);
                      const targetHref = slug ? `/events/${slug}` : '/events';
                      const locationLabel = [ev.city, ev.state].filter(Boolean).join(', ') || 'Location TBA';
                      return (
                        <Link
                          key={ev.id}
                          to={targetHref}
                          data-testid={`parent-upcoming-event-${ev.id}`}
                          className="p-4 bg-white hover:bg-[#F8FAFC] flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors group"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-extrabold text-[#0A192F] group-hover:text-[#007A99] transition-colors break-words">
                                {ev.title}
                              </span>
                              {isEventRushLineVerified(ev) && (
                                <span className="px-2 py-0.5 rounded-full bg-[#0A192F] text-[#00E5FF] text-[10px] font-extrabold uppercase tracking-wider shrink-0">
                                  RushLine Verified
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-[#475569] tabular-nums">
                              <span className="inline-flex items-center gap-1">
                                <Calendar size={12} className="text-[#007A99]" aria-hidden="true" />
                                {formatEventDateMMDDYYYY(ev.date)}
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <MapPin size={12} className="text-slate-400" aria-hidden="true" />
                                {locationLabel}
                              </span>
                            </div>
                          </div>
                          <span className="text-xs font-extrabold uppercase tracking-wider text-[#007A99] inline-flex items-center gap-1 shrink-0">
                            Details <ChevronRight size={14} aria-hidden="true" />
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* QUICK JUMP TO PARENT-SAFE COACH OUTREACH TEMPLATES */}
              <div className="w-full max-w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-[#0A192F]">
                    Need help emailing a college coach?
                  </p>
                  <p className="text-xs text-[#475569] mt-0.5">
                    Copy pre-filled, parent-CC compliant outreach templates inside your Compliance Inbox.
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="parent-home-open-templates-btn"
                  onClick={() => {
                    setOutreachTemplatesOpen(true);
                    setParentTab('inbox');
                    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-white hover:bg-[#0A192F] hover:text-[#00E5FF] border border-slate-300 text-[#0A192F] text-xs font-extrabold uppercase tracking-wider shrink-0 cursor-pointer transition-colors"
                >
                  Open Outreach Templates
                </button>
              </div>

              {/* PARENT BACKUP INVITE CODE ENTRY */}
              <section
                data-testid="parent-backup-code-card"
                aria-label="Have a backup code instead?"
                className="w-full max-w-full bg-white rounded-2xl border border-slate-200 shadow-xs p-6 md:p-8 space-y-3"
              >
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-[#0A192F] tracking-tight">
                    Have a backup code instead?
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 mt-0.5 leading-relaxed">
                    If your athlete sent you a parent invite email, enter the backup code below (for example:{' '}
                    <span className="font-mono font-bold tabular-nums text-[#0A192F]">PR-ABCD-2345</span>
                    ) to connect your account.
                  </p>
                </div>
                <form
                  onSubmit={handleParentBackupCodeSubmit}
                  className="flex flex-col sm:flex-row gap-2.5"
                >
                  <input
                    type="text"
                    data-testid="parent-backup-code-input"
                    aria-label="Athlete parent invite backup code"
                    placeholder="PR-XXXX-XXXX"
                    value={parentBackupCode}
                    onChange={(e) => {
                      setParentBackupCode(e.target.value.toUpperCase());
                      if (parentBackupCodeError) setParentBackupCodeError('');
                    }}
                    disabled={submittingParentBackupCode}
                    className="flex-1 min-h-[44px] bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold uppercase tracking-wider tabular-nums text-[#0A192F] focus:outline-none focus:bg-white focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
                  />
                  <button
                    type="submit"
                    data-testid="parent-backup-code-submit"
                    disabled={submittingParentBackupCode}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] disabled:opacity-50 text-[#0A192F] text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors"
                  >
                    {submittingParentBackupCode ? (
                      <>
                        <Loader2 size={14} className="animate-spin" /> Linking...
                      </>
                    ) : (
                      'Accept Backup Code'
                    )}
                  </button>
                </form>
                {parentBackupCodeError && (
                  <p
                    role="alert"
                    data-testid="parent-backup-code-error"
                    className="text-xs font-semibold text-rose-700"
                  >
                    {parentBackupCodeError}
                  </p>
                )}
                {parentBackupCodeSuccess && (
                  <p
                    role="status"
                    data-testid="parent-backup-code-success"
                    className="text-xs font-semibold text-emerald-700"
                  >
                    {parentBackupCodeSuccess}
                  </p>
                )}
              </section>
            </div>
          )}

          {/* PARENT TAB 2: PLAYER PROFILE (EDIT CONTROLS + FILM/GPA SUMMARY + VISIBILITY TOGGLE & STATUS LINE + EMBEDDED PROFILE) */}
          {parentTab === 'profile' && (
            <div data-testid="parent-panel-profile" className="w-full max-w-full min-w-0 space-y-6 animate-in fade-in">
              {!myLinkedAthlete ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-6 md:p-8 text-center space-y-3">
                  <p className="text-base font-extrabold text-[#0A192F]">
                    No athlete profile linked yet
                  </p>
                  <p className="text-xs sm:text-sm text-[#475569] max-w-md mx-auto leading-relaxed">
                    Use the auto-claim banner or enter your athlete&apos;s backup invite code on the Home tab to link her profile.
                  </p>
                  <button
                    type="button"
                    onClick={() => setParentTab('home')}
                    className="min-h-[42px] px-5 py-2 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                  >
                    Go to Home Tab
                  </button>
                </div>
              ) : (
                <>
                  {/* PROFILE SNAPSHOT: ACADEMICS + HIGHLIGHT FILM STATUS + QUICK EDIT */}
                  <section
                    data-testid="parent-profile-summary-card"
                    className="w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200 shadow-xs p-6 md:p-8 space-y-5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
                      <div className="min-w-0">
                        <span className="text-[11px] font-extrabold uppercase tracking-widest text-[#007A99] block">
                          Profile Overview
                        </span>
                        <h3 className="text-lg sm:text-xl font-extrabold text-[#0A192F] tracking-tight mt-0.5">
                          Academics, Film &amp; Recruiting Info
                        </h3>
                      </div>
                      <button
                        type="button"
                        data-testid="parent-inline-edit-profile-btn"
                        onClick={() => setParentProfileEditSignal((n) => n + 1)}
                        className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors"
                      >
                        <Edit3 size={14} aria-hidden="true" /> Edit Profile &amp; Film
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-4">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#475569] block">
                          Academics
                        </span>
                        <p className="text-base font-extrabold text-[#0A192F] mt-1 tabular-nums">
                          {myLinkedAthlete.gpa ? `GPA ${myLinkedAthlete.gpa}` : 'GPA Not Added'}
                        </p>
                        <p className="text-xs text-[#475569] mt-0.5 tabular-nums">
                          {myLinkedAthlete.gradYear
                            ? `Class of ${myLinkedAthlete.gradYear}`
                            : 'Add graduation year'}
                        </p>
                      </div>

                      <div
                        data-testid="parent-film-status-card"
                        className={`rounded-xl border p-4 flex flex-col justify-between gap-2.5 ${
                          parentFilmStatus.hasFilm
                            ? 'border-emerald-200 bg-emerald-50/50'
                            : 'border-amber-200 bg-amber-50/50'
                        }`}
                      >
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                              Highlight Film Status
                            </span>
                            <span
                              data-testid="parent-film-status-badge"
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                                parentFilmStatus.hasFilm
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-amber-200 text-amber-950'
                              }`}
                            >
                              {parentFilmStatus.hasFilm
                                ? `${parentFilmStatus.platformName || 'Video'} Linked`
                                : 'Unlinked'}
                            </span>
                          </div>
                          <p className="text-sm font-extrabold text-[#0A192F] mt-1.5">
                            {parentFilmStatus.hasFilm
                              ? 'Highlight film is live for coaches'
                              : 'No highlight film linked yet'}
                          </p>
                          <p className="text-xs text-[#475569] mt-0.5 leading-relaxed">
                            {parentFilmStatus.hasFilm
                              ? 'Coaches can watch her highlight tape right from her profile.'
                              : 'Add a public YouTube, Hudl, Google Drive, Instagram Reel, or FieldLevel link.'}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {parentFilmStatus.hasFilm && parentFilmStatus.url ? (
                            <a
                              href={parentFilmStatus.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-testid="parent-film-open-link"
                              className="text-xs font-extrabold text-[#007A99] hover:text-[#0A192F] inline-flex items-center gap-1"
                            >
                              <span>Preview Film</span>
                              <ExternalLink size={12} aria-hidden="true" />
                            </a>
                          ) : (
                            <button
                              type="button"
                              data-testid="parent-film-add-btn"
                              onClick={() => setParentProfileEditSignal((n) => n + 1)}
                              className="text-xs font-extrabold text-[#007A99] hover:text-[#0A192F] cursor-pointer"
                            >
                              Add Film Link &rarr;
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-4">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#475569] block">
                          Position &amp; Location
                        </span>
                        <p className="text-base font-extrabold text-[#0A192F] mt-1">
                          {myLinkedAthlete.primaryPos || 'ATH'}
                          {myLinkedAthlete.secondaryPos ? ` / ${myLinkedAthlete.secondaryPos}` : ''}
                        </p>
                        <p className="text-xs text-[#475569] mt-0.5">
                          {myLinkedAthlete.city ? `${myLinkedAthlete.city}, ` : ''}
                          {myLinkedAthlete.state || 'Add home state'}
                        </p>
                      </div>
                    </div>
                  </section>

                  {/* PUBLIC SCORE VISIBILITY TOGGLE + PLAIN-ENGLISH VISIBILITY STATUS LINE */}
                  <div className="space-y-3">
                    <PublicScoreVisibilityToggle
                      player={parentPublicPlayer}
                      db={db}
                      appId={appId}
                    />
                    <div
                      data-testid="parent-visibility-status-line"
                      className="w-full rounded-2xl border border-slate-200 bg-[#F8FAFC] px-5 py-3.5 text-xs sm:text-sm font-semibold text-[#0A192F] leading-relaxed"
                    >
                      {parentVisibilityStatusLine}
                    </div>
                  </div>

                  {/* RATING CARD & TIER PROGRESS */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                    <div className="lg:col-span-5 min-w-0 flex">
                      <RatingCardThumbnail
                        player={parentPublicPlayer}
                        percentileResult={percentileBenchmark}
                        allowDisplaySpeed={true}
                        onOpenModal={() => setIsRatingCardOpen(true)}
                        className="flex-1"
                      />
                    </div>
                    <div className="lg:col-span-7 min-w-0 flex">
                      <TierProgressSection
                        player={parentPublicPlayer}
                        roster={players}
                        isOwnProfile={false}
                        className="flex-1"
                      />
                    </div>
                  </div>

                  {/* EMBEDDED EDITABLE PROFILE VIEW */}
                  <ProfilePage
                    embeddedPlayerId={myLinkedAthlete.id}
                    isEmbedded
                    openEditSignal={parentProfileEditSignal}
                  />
                </>
              )}
            </div>
          )}

          {/* PARENT TAB 3: COLLEGES (DYNAMIC FIRESTORE DIRECTORY & SAVED TARGETS) */}
          {parentTab === 'colleges' && (
            <div data-testid="parent-panel-colleges" className="w-full max-w-full min-w-0">
              {renderCollegesContent()}
            </div>
          )}

          {/* PARENT TAB 4: INBOX (OUTREACH TEMPLATES + COMPLIANCE MODERATION QUEUES + MODERATED HISTORY) */}
          {parentTab === 'inbox' && (
            <div data-testid="parent-panel-inbox" className="w-full max-w-4xl mx-auto min-w-0 space-y-6 animate-in fade-in">
              {/* COLLAPSIBLE PARENT-SAFE COACH OUTREACH TEMPLATES (DEFAULT COLLAPSED, COPY-ONLY) */}
              {myLinkedAthlete && (
                <section
                  data-testid="parent-outreach-templates-card"
                  aria-label="Coach Outreach Templates"
                  className="w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200 shadow-xs"
                >
                  <button
                    type="button"
                    data-testid="parent-outreach-templates-toggle"
                    aria-expanded={outreachTemplatesOpen}
                    onClick={() => setOutreachTemplatesOpen((prev) => !prev)}
                    className="w-full px-5 py-4 sm:px-6 sm:py-5 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <span className="text-[11px] font-extrabold uppercase tracking-widest text-[#007A99] block">
                        Copy-Only Outreach Kit
                      </span>
                      <h3 className="text-base sm:text-lg font-extrabold text-[#0A192F] tracking-tight mt-0.5">
                        Coach Outreach Templates
                      </h3>
                      <p className="text-xs text-[#475569] mt-0.5">
                        2 parent-safe email templates pre-filled for {myLinkedAthlete.name}.
                      </p>
                    </div>
                    <div className="w-9 h-9 rounded-xl bg-slate-100 text-[#0A192F] flex items-center justify-center shrink-0">
                      {outreachTemplatesOpen ? (
                        <ChevronUp size={18} aria-hidden="true" />
                      ) : (
                        <ChevronDown size={18} aria-hidden="true" />
                      )}
                    </div>
                  </button>

                  {outreachTemplatesOpen && (
                    <div
                      data-testid="parent-outreach-templates-body"
                      className="px-5 pb-6 sm:px-6 sm:pb-6 pt-1 border-t border-slate-100 space-y-4"
                    >
                      <div
                        data-testid="parent-outreach-compliance-note"
                        className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs sm:text-sm font-semibold text-emerald-950 flex items-start gap-2.5"
                      >
                        <Shield size={16} className="text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                          Compliance tip: Always CC a parent/guardian when emailing college coaches.
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-4">
                        {parentOutreachTemplates.map((tpl) => {
                          const copyKey = `parent_template_${tpl.id}`;
                          const isCopied = copiedField === copyKey;
                          return (
                            <div
                              key={tpl.id}
                              data-testid={`parent-outreach-template-${tpl.id}`}
                              className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4 sm:p-5 space-y-3"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                                <div className="min-w-0">
                                  <h4 className="text-sm sm:text-base font-extrabold text-[#0A192F]">
                                    {tpl.title}
                                  </h4>
                                  <p className="text-xs text-[#475569] mt-0.5">{tpl.subtitle}</p>
                                </div>
                                <button
                                  type="button"
                                  data-testid={`parent-copy-template-${tpl.id}`}
                                  onClick={() => handleCopyText(tpl.body, copyKey)}
                                  className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                                    isCopied
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F]'
                                  }`}
                                >
                                  {isCopied ? (
                                    <>
                                      <Check size={14} aria-hidden="true" /> Copied!
                                    </>
                                  ) : (
                                    <>
                                      <Copy size={14} aria-hidden="true" /> Copy Template
                                    </>
                                  )}
                                </button>
                              </div>

                              <pre className="w-full max-w-full overflow-x-auto whitespace-pre-wrap break-words font-sans text-xs text-[#0A192F] bg-white border border-slate-200 rounded-xl p-3.5 leading-relaxed">
                                {tpl.body}
                              </pre>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* QUEUE 1: INBOUND FROM SCOUTS */}
              <div
                data-tour="family-messages"
                className="w-full max-w-full bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
              >
                <div className="bg-slate-50/70 border-b border-slate-200 p-4 sm:p-5 flex items-center gap-3">
                  <Clock className="text-amber-500 shrink-0" size={20} />
                  <h3 className="font-extrabold text-slate-900 uppercase tracking-wider sm:tracking-widest text-xs sm:text-sm min-w-0 flex-1 break-words">
                    Action Required: Inbound Scout Messages
                  </h3>
                  <span className="ml-auto bg-amber-100 text-amber-800 font-bold px-3 py-1 rounded-full text-xs shrink-0 tabular-nums">
                    {pendingInbound.length}
                  </span>
                </div>
                <div className="p-5 sm:p-6">
                  {pendingInbound.length === 0 ? (
                    <p className="text-sm text-slate-500 italic">
                      No pending inbound messages from recruiters.
                    </p>
                  ) : (
                    pendingInbound.map((msg) => (
                      <div
                        key={msg.id}
                        className="w-full max-w-full overflow-hidden mb-4 last:mb-0 border border-slate-200 rounded-2xl p-4 sm:p-5 bg-slate-50"
                      >
                        <div className="flex justify-between items-start gap-2 mb-3 sm:mb-4">
                          <div className="min-w-0 flex-1">
                            <p className="font-extrabold text-[#0A192F] text-sm uppercase break-words">
                              {msg.senderName}{' '}
                              <span className="text-slate-400 lowercase font-medium">from</span>{' '}
                              <span className="text-[#007A99]">{msg.senderSchool}</span>
                            </p>
                            <p className="text-[10px] font-bold text-slate-400 uppercase mt-1 tracking-widest break-words">
                              Message to: {msg.athleteName}
                            </p>
                          </div>
                          <span className="text-[10px] text-slate-400 font-semibold shrink-0 tabular-nums">
                            {new Date(msg.timestamp).toLocaleDateString()}
                          </span>
                        </div>
                        <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 mb-4 sm:mb-5 text-sm text-slate-700 leading-relaxed italic whitespace-pre-wrap break-words">
                          &ldquo;{msg.content}&rdquo;
                        </div>
                        <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
                          <button
                            onClick={() => handleModerate(msg.id, 'approve')}
                            disabled={loadingAction === msg.id}
                            className="min-h-[44px] w-full sm:flex-1 bg-emerald-500 hover:bg-emerald-600 text-white font-bold py-3 px-4 rounded-xl uppercase tracking-wider text-[11px] flex justify-center items-center gap-2 transition-colors cursor-pointer"
                          >
                            {loadingAction === msg.id ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <>
                                <CheckCircle2 size={16} /> Approve &amp; Forward to Athlete
                              </>
                            )}
                          </button>
                          <button
                            onClick={() => handleModerate(msg.id, 'reject')}
                            disabled={loadingAction === msg.id}
                            className="min-h-[44px] w-full sm:flex-1 bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold py-3 px-4 rounded-xl uppercase tracking-wider text-[11px] flex justify-center items-center gap-2 transition-colors cursor-pointer"
                          >
                            {loadingAction === msg.id ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <>
                                <XCircle size={16} /> Reject &amp; Block
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* QUEUE 2: OUTBOUND FROM ATHLETE */}
              <div
                data-tour="family-drafts"
                className="w-full max-w-full bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
              >
                <div className="bg-slate-50/70 border-b border-slate-200 p-4 sm:p-5 flex items-center gap-3">
                  <AlertCircle className="text-[#007A99] shrink-0" size={20} />
                  <h3 className="font-extrabold text-[#0A192F] uppercase tracking-wider sm:tracking-widest text-xs sm:text-sm min-w-0 flex-1 break-words">
                    Action Required: Athlete Draft Replies
                  </h3>
                  <span className="ml-auto bg-[#0A192F] text-[#00E5FF] font-bold px-3 py-1 rounded-full text-xs shrink-0 tabular-nums">
                    {pendingOutbound.length}
                  </span>
                </div>
                <div className="p-5 sm:p-6">
                  {pendingOutbound.length === 0 ? (
                    <p className="text-sm text-slate-500 italic">
                      No drafted replies pending approval.
                    </p>
                  ) : (
                    pendingOutbound.map((msg) => (
                      <div
                        key={msg.id}
                        className="w-full max-w-full overflow-hidden mb-4 last:mb-0 border border-[#B8C4D0] rounded-2xl p-4 sm:p-5 bg-slate-50"
                      >
                        <div className="flex justify-between items-start gap-2 mb-3 sm:mb-4">
                          <div className="min-w-0 flex-1">
                            <p className="font-extrabold text-[#0A192F] text-sm uppercase break-words">
                              {msg.senderName}{' '}
                              <span className="text-slate-400 lowercase font-medium">
                                replying to
                              </span>{' '}
                              <span className="text-[#007A99]">{msg.senderSchool}</span>
                            </p>
                          </div>
                          <span className="text-[10px] text-slate-400 font-semibold shrink-0 tabular-nums">
                            {new Date(msg.timestamp).toLocaleDateString()}
                          </span>
                        </div>
                        <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 mb-4 sm:mb-5 text-sm text-slate-700 leading-relaxed italic whitespace-pre-wrap break-words">
                          &ldquo;{msg.content}&rdquo;
                        </div>
                        <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
                          <button
                            onClick={() => handleModerate(msg.id, 'approve')}
                            disabled={loadingAction === msg.id}
                            className="min-h-[44px] w-full sm:flex-1 bg-[#0A192F] hover:bg-[#132F4C] text-white font-bold py-3 px-4 rounded-xl uppercase tracking-wider text-[11px] flex justify-center items-center gap-2 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
                          >
                            {loadingAction === msg.id ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <>
                                <Send size={14} className="text-[#00E5FF]" /> Approve &amp; Send to
                                College
                              </>
                            )}
                          </button>
                          <button
                            onClick={() => handleModerate(msg.id, 'reject')}
                            disabled={loadingAction === msg.id}
                            className="min-h-[44px] w-full sm:flex-1 bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold py-3 px-4 rounded-xl uppercase tracking-wider text-[11px] flex justify-center items-center gap-2 transition-colors cursor-pointer"
                          >
                            {loadingAction === msg.id ? (
                              <Loader2 size={14} className="animate-spin" />
                            ) : (
                              <>
                                <XCircle size={16} /> Delete Draft
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* RECENT MODERATED HISTORY */}
              {recentModeratedMessages.length > 0 && (
                <div className="w-full max-w-full bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                  <div className="bg-slate-50/70 border-b border-slate-200 p-4 sm:p-5 flex items-center justify-between gap-3">
                    <h3 className="font-extrabold text-[#0A192F] uppercase tracking-wider text-xs sm:text-sm">
                      Reviewed Message History
                    </h3>
                    <span className="text-xs font-bold text-slate-500 tabular-nums">
                      {recentModeratedMessages.length}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {recentModeratedMessages.slice(0, 10).map((msg) => (
                      <div key={msg.id} className="p-4 sm:p-5 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-[#0A192F]">
                            {msg.senderName}
                            {msg.senderSchool ? ` · ${msg.senderSchool}` : ''}
                          </span>
                          <div className="flex items-center gap-2 tabular-nums">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                                msg.status === 'approved'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border border-rose-200'
                              }`}
                            >
                              {msg.status}
                            </span>
                            <span className="text-slate-400">
                              {msg.timestamp ? new Date(msg.timestamp).toLocaleDateString() : ''}
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed break-words">
                          {msg.content}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ATHLETE VIEW */}
      {viewMode === 'athlete' && (
        <div className="w-full max-w-full min-w-0 animate-in fade-in slide-in-from-right-4">
          {!activeAthlete ? (
            user?.athleteId && players.length === 0 ? (
              <div className="w-full max-w-lg mx-auto overflow-hidden bg-white rounded-2xl p-8 sm:p-12 text-center border border-slate-200 shadow-xs mt-12">
                <Loader2 size={36} className="mx-auto text-[#007A99] animate-spin mb-4" />
                <h3 className="text-lg font-extrabold uppercase tracking-tight text-[#0A192F]" style={displayFont}>Loading Your Locker Room...</h3>
              </div>
            ) : (
              <div className="w-full max-w-lg mx-auto overflow-hidden bg-white rounded-2xl p-6 sm:p-12 text-center border border-slate-200 shadow-xs mt-12">
                <AlertCircle size={48} className="mx-auto text-amber-400 mb-4" />
                <h3 className="text-xl font-extrabold uppercase tracking-tight text-slate-900" style={displayFont}>Profile Not Found</h3>
                <p className="text-sm font-medium text-slate-500 mt-2 break-all sm:break-words">Your email ({user?.email}) is not linked to an active athlete roster spot.</p>
              </div>
            )
          ) : (
            <>
              {/* ATHLETE 4-TAB PRIMARY NAVIGATION — Desktop Top Bar + Mobile Fixed Bottom Tab Bar (Single DOM Instance, Zero Duplicate Tabs) */}
              <nav
                aria-label="Athlete Dashboard Navigation"
                data-testid="athlete-primary-tabs"
                className="fixed bottom-0 inset-x-0 z-40 bg-[#0A192F] border-t border-[#132F4C] px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] shadow-2xl md:static md:mb-6 md:p-2 md:rounded-2xl md:border md:shadow-md w-full max-w-full"
              >
                <div className="grid grid-cols-4 gap-1 md:gap-2 max-w-[1600px] mx-auto">
                  {[
                    { id: 'home', label: 'Home', icon: Home, tour: 'athlete-home', badge: null },
                    { id: 'profile', label: 'My Profile', icon: User, tour: 'athlete-profile', badge: null },
                    {
                      id: 'colleges',
                      label: 'Colleges',
                      icon: Compass,
                      tour: 'athlete-colleges',
                      badge: targetSchools.length > 0 ? targetSchools.length : null,
                    },
                    {
                      id: 'inbox',
                      label: 'Inbox',
                      icon: Mail,
                      tour: 'athlete-inbox',
                      badge: unreadInboxCount > 0 ? unreadInboxCount : null,
                    },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    const active = athleteTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        data-tour={tab.tour}
                        data-testid={`athlete-tab-${tab.id}`}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => {
                          setAthleteTab(tab.id);
                          if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className={`relative min-h-[48px] md:min-h-[44px] px-1.5 py-1.5 md:px-4 md:py-3 rounded-xl text-[11px] md:text-xs font-bold uppercase tracking-wider flex flex-col md:flex-row items-center justify-center gap-1 md:gap-2 min-w-0 transition-all font-display focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${
                          active
                            ? 'bg-[#132F4C] text-white border-t-2 md:border-t-0 md:border-b-[3px] border-[#00E5FF] shadow-md'
                            : 'text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50 border-t-2 md:border-t-0 md:border-b-[3px] border-transparent'
                        }`}
                      >
                        <Icon size={17} className={`shrink-0 ${active ? 'text-[#00E5FF]' : ''}`} aria-hidden="true" />
                        <span className="truncate max-w-full leading-none">{tab.label}</span>
                        {tab.badge !== null && (
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[9px] font-black font-metric tabular-nums leading-none shrink-0 md:static absolute top-1 right-2 ${
                              active
                                ? 'bg-[#00E5FF] text-[#0A192F]'
                                : 'bg-[#132F4C] text-[#00E5FF] border border-[#00E5FF]/40'
                            }`}
                          >
                            {tab.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </nav>

              {/* TAB 1: HOME (GROWTH SCORE + ONBOARDING BAR + CONNECT A PARENT + QUICK ACTIONS + WHO VIEWED ME + ROADMAP) */}
              {athleteTab === 'home' && (
                <div className="w-full max-w-full min-w-0 space-y-6 animate-in fade-in">
                  <GrowthScoreSummaryCard player={ratingCardPublicPlayer || activeAthlete} />

                  {/* CONNECT A PARENT CARD (SHOWN WHEN NO PARENT/GUARDIAN IS LINKED YET) */}
                  {!hasLinkedParent && (
                    <section
                      data-testid="connect-parent-card"
                      aria-label="Connect a Parent or Guardian"
                      className="w-full max-w-full overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="text-[11px] font-extrabold uppercase tracking-widest text-[#007A99]">
                          {parentInviteSentInfo ? 'Parent Invite Sent' : 'Unlock College Coach Messaging'}
                        </p>
                        <h3 className="text-base sm:text-lg font-extrabold tracking-tight text-[#0A192F]">
                          Connect a Parent or Guardian
                        </h3>
                        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                          {parentInviteSentInfo
                            ? `We emailed an invite link and 72-hour backup code to ${parentInviteSentInfo.parentEmail}. Need to send it again?`
                            : 'Invite a parent or guardian to activate your Family Compliance Inbox so college coaches can message you safely.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        data-testid="open-connect-parent-btn"
                        onClick={() => setIsConnectParentOpen(true)}
                        className="min-h-[44px] w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-xs font-extrabold uppercase tracking-wider shadow-xs shrink-0 cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A192F]"
                      >
                        {parentInviteSentInfo ? 'Resend Parent Invite' : 'Connect a Parent'}
                      </button>
                    </section>
                  )}

                  {/* 4-STEP "GET RECRUITED READY" ONBOARDING BAR (FOR UNVERIFIED ATHLETES) */}
                  {onboardingState.show && (
                    <section
                      data-testid="get-recruited-ready-bar"
                      className="w-full max-w-full overflow-hidden bg-white rounded-2xl border-2 border-[#00E5FF]/60 shadow-sm"
                    >
                      <div className="bg-[#0A192F] text-white px-5 py-4 sm:px-6 sm:py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <span className="text-[11px] font-extrabold uppercase tracking-widest text-[#00E5FF] block">
                            First 5 Minutes Checklist
                          </span>
                          <h3 className="text-lg sm:text-xl font-extrabold uppercase tracking-tight text-white font-display mt-0.5">
                            Get Recruited Ready
                          </h3>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-left sm:text-right">
                            <span
                              data-testid="onboarding-progress-pct"
                              className="text-2xl font-black text-[#00E5FF] font-metric tabular-nums leading-none"
                            >
                              {onboardingState.pct}%
                            </span>
                            <span className="block text-[10px] font-bold uppercase tracking-wider text-[#B8C4D0]">
                              {onboardingState.coreDone}/3 Core Steps
                            </span>
                          </div>
                          {onboardingState.isComplete && (
                            <button
                              type="button"
                              data-testid="onboarding-dismiss-btn"
                              onClick={handleDismissOnboarding}
                              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-xs font-extrabold uppercase tracking-wider transition-colors"
                            >
                              Dismiss
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="px-5 pt-4 sm:px-6">
                        <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden border border-slate-200/80">
                          <div
                            style={{ width: `${onboardingState.pct}%` }}
                            className="h-full rounded-full bg-[#00E5FF] transition-all duration-500"
                          />
                        </div>
                      </div>

                      <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-3">
                        {onboardingState.steps.map((step, index) => (
                          <div
                            key={step.id}
                            data-testid={`onboarding-step-${step.id}`}
                            className={`rounded-xl border p-4 flex items-start justify-between gap-3 transition-colors ${
                              step.done
                                ? 'bg-emerald-50/60 border-emerald-200'
                                : 'bg-[#F8FAFC] border-slate-200/80'
                            }`}
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <div
                                className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 text-xs font-extrabold font-metric tabular-nums ${
                                  step.done
                                    ? 'bg-emerald-600 text-white'
                                    : step.optional
                                    ? 'bg-slate-200 text-[#0A192F]'
                                    : 'bg-[#0A192F] text-[#00E5FF]'
                                }`}
                              >
                                {step.done ? <Check size={13} /> : index + 1}
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className={`text-sm font-bold leading-snug ${step.done ? 'text-emerald-900 line-through' : 'text-[#0A192F]'}`}>
                                  {step.title}
                                </p>
                                <p className="text-xs text-[#475569] mt-1 leading-relaxed">
                                  {step.helper}
                                </p>
                              </div>
                            </div>
                            {!step.done && (
                              <button
                                type="button"
                                onClick={step.onAction}
                                className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-[11px] font-extrabold uppercase tracking-wider shrink-0 transition-colors"
                              >
                                {step.actionLabel}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* HOME QUICK-ACTION CARDS: CAMPS, WHO VIEWED ME, INBOX ALERTS */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Quick Action 1: Unread Inbox Alerts */}
                    <button
                      type="button"
                      data-testid="home-quick-inbox"
                      onClick={() => setAthleteTab('inbox')}
                      className="text-left bg-white hover:border-[#00E5FF] rounded-2xl border border-slate-200/80 p-5 shadow-xs transition-all flex items-start justify-between gap-4 group"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#007A99]">
                          <Mail size={14} /> Coach Messages
                        </span>
                        <h3 className="text-lg font-extrabold text-[#0A192F] font-display uppercase leading-tight">
                          {unreadInboxCount > 0
                            ? `${unreadInboxCount} Unread ${unreadInboxCount === 1 ? 'Message' : 'Messages'}`
                            : threads.length > 0
                            ? `${threads.length} Active ${threads.length === 1 ? 'Thread' : 'Threads'}`
                            : 'Start Coach Outreach'}
                        </h3>
                        <p className="text-xs text-[#475569] leading-relaxed">
                          {unreadInboxCount > 0
                            ? 'Tap to read parent-approved messages from college coaches.'
                            : 'Use our 1-click intro template to message college coaches safely.'}
                        </p>
                      </div>
                      <div className="w-10 h-10 rounded-xl bg-[#0A192F] text-[#00E5FF] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                        <ChevronRight size={18} />
                      </div>
                    </button>

                    {/* Quick Action 2: Who Viewed Me (renamed from Analytics) */}
                    <button
                      type="button"
                      data-testid="home-quick-who-viewed"
                      onClick={() => setShowWhoViewedMe((prev) => !prev)}
                      className={`text-left rounded-2xl border p-5 shadow-xs transition-all flex items-start justify-between gap-4 group ${
                        showWhoViewedMe
                          ? 'bg-[#0A192F] text-white border-[#00E5FF]'
                          : 'bg-white hover:border-[#00E5FF] border-slate-200/80 text-[#0A192F]'
                      }`}
                    >
                      <div className="min-w-0 space-y-1.5">
                        <span className={`inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider ${showWhoViewedMe ? 'text-[#00E5FF]' : 'text-[#007A99]'}`}>
                          <Eye size={14} /> Who Viewed Me
                        </span>
                        <h3 className="text-lg font-extrabold font-display uppercase leading-tight font-metric tabular-nums">
                          {analyticsSummary.totalScoutViews} Coach {analyticsSummary.totalScoutViews === 1 ? 'View' : 'Views'}
                        </h3>
                        <p className={`text-xs leading-relaxed ${showWhoViewedMe ? 'text-[#B8C4D0]' : 'text-[#475569]'}`}>
                          {analyticsSummary.uniqueSchoolsCount > 0
                            ? `${analyticsSummary.uniqueSchoolsCount} college programs checked your profile. Tap to view.`
                            : 'See which .edu college coaches visit your profile.'}
                        </p>
                      </div>
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${showWhoViewedMe ? 'bg-[#00E5FF] text-[#0A192F]' : 'bg-[#0A192F] text-[#00E5FF]'}`}>
                        <TrendingUp size={18} />
                      </div>
                    </button>

                    {/* Quick Action 3: Camps & Events */}
                    <button
                      type="button"
                      data-testid="home-quick-camps"
                      onClick={() => navigate('/events')}
                      className="text-left bg-white hover:border-[#00E5FF] rounded-2xl border border-slate-200/80 p-5 shadow-xs transition-all flex items-start justify-between gap-4 group"
                    >
                      <div className="min-w-0 space-y-1.5">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#007A99]">
                          <Calendar size={14} /> Camps &amp; Combines
                        </span>
                        <h3 className="text-lg font-extrabold text-[#0A192F] font-display uppercase leading-tight">
                          {athleteStateCode ? `Camps Near ${athleteStateName}` : 'Find Upcoming Camps'}
                        </h3>
                        <p className="text-xs text-[#475569] leading-relaxed">
                          Browse college ID camps and RushLine Verification combines to lock in laser times.
                        </p>
                      </div>
                      <div className="w-10 h-10 rounded-xl bg-[#0A192F] text-[#00E5FF] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                        <ChevronRight size={18} />
                      </div>
                    </button>
                  </div>

                  {/* EXPANDABLE "WHO VIEWED ME" PANEL (FULL COACH RADAR & VIEWS) */}
                  {showWhoViewedMe && (
                    <section
                      data-testid="who-viewed-me-panel"
                      className="w-full max-w-full min-w-0 space-y-6 animate-in fade-in"
                    >
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                        <div className="w-full max-w-full overflow-hidden bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs min-w-0">
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider leading-tight min-w-0">Total Profile Views</span>
                            <div className="p-1.5 rounded-xl bg-slate-100 text-slate-700 shrink-0"><Eye size={14} /></div>
                          </div>
                          <div className="text-2xl sm:text-3xl font-black text-[#0A192F] font-metric tabular-nums">{analyticsSummary.totalPublicViews}</div>
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-1">All-Time Traffic</p>
                        </div>

                        <div className="w-full max-w-full overflow-hidden bg-white p-4 sm:p-5 rounded-2xl border border-[#B8C4D0] shadow-xs min-w-0">
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider leading-tight min-w-0">Verified Coach Views</span>
                            <div className="p-1.5 rounded-xl bg-[#0A192F] text-[#00E5FF] shrink-0"><Building size={14} /></div>
                          </div>
                          <div className="text-2xl sm:text-3xl font-black text-[#007A99] font-metric tabular-nums">{analyticsSummary.totalScoutViews}</div>
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-1">.EDU Logged-In Coaches</p>
                        </div>

                        <div className="w-full max-w-full overflow-hidden bg-white p-4 sm:p-5 rounded-2xl border border-[#B8C4D0] shadow-xs min-w-0">
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider leading-tight min-w-0">Last 30 Days</span>
                            <div className="p-1.5 rounded-xl bg-[#0A192F] text-[#00E5FF] shrink-0"><TrendingUp size={14} /></div>
                          </div>
                          <div className="text-2xl sm:text-3xl font-black text-[#0A192F] font-metric tabular-nums">{analyticsSummary.last30DaysCount}</div>
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-1">Recent Coach Activity</p>
                        </div>

                        <div className="w-full max-w-full overflow-hidden bg-white p-4 sm:p-5 rounded-2xl border border-[#B8C4D0] shadow-xs min-w-0">
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider leading-tight min-w-0">Unique Colleges</span>
                            <div className="p-1.5 rounded-xl bg-[#132F4C] text-[#00E5FF] shrink-0"><GraduationCap size={14} /></div>
                          </div>
                          <div className="text-2xl sm:text-3xl font-black text-[#0A192F] font-metric tabular-nums">{analyticsSummary.uniqueSchoolsCount}</div>
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-1">Distinct Programs</p>
                        </div>
                      </div>

                      <div className="w-full max-w-full overflow-hidden bg-[#0A192F] text-white rounded-2xl p-4 sm:p-6 shadow-xl border border-[#132F4C]">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
                          <div className="min-w-0 flex-1">
                            <span className="text-[10px] font-bold uppercase tracking-widest text-[#00E5FF] flex items-center gap-1.5">
                              <BarChart3 size={14} className="shrink-0" /> Who Viewed Me
                            </span>
                            <h3 className="text-lg sm:text-xl font-extrabold uppercase tracking-tight mt-1 font-display">
                              14-Day Verified Coach Activity
                            </h3>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowWhoViewedMe(false)}
                            className="self-start sm:self-auto text-xs font-bold uppercase tracking-wider text-[#B8C4D0] hover:text-white bg-[#132F4C] px-3 py-1.5 rounded-lg"
                          >
                            Hide Details
                          </button>
                        </div>

                        <div className="w-full max-w-full overflow-x-auto">
                          <div className="grid grid-cols-14 gap-1.5 sm:gap-3 items-end h-36 pt-4 px-2 border-b border-[#132F4C] min-w-[420px]">
                            {analyticsSummary.chartDays.map((day, idx) => {
                              const heightPct = day.count === 0 ? 6 : Math.max(18, Math.round((day.count / analyticsSummary.maxCount) * 100));
                              return (
                                <div key={idx} className="flex flex-col items-center justify-end h-full group">
                                  <span className={`text-[10px] font-black mb-1 font-metric tabular-nums transition-opacity ${day.count > 0 ? 'text-[#00E5FF] opacity-100' : 'text-slate-600 opacity-0 group-hover:opacity-100'}`}>
                                    {day.count}
                                  </span>
                                  <div
                                    style={{ height: `${heightPct}%` }}
                                    className={`w-full max-w-[28px] rounded-t-lg transition-all ${
                                      day.count > 0
                                        ? 'bg-gradient-to-t from-[#007A99] to-[#00E5FF] shadow-lg'
                                        : 'bg-[#132F4C] hover:bg-[#132F4C]/80'
                                    }`}
                                  />
                                </div>
                              );
                            })}
                          </div>
                          <div className="grid grid-cols-14 gap-1.5 sm:gap-3 mt-2 text-center min-w-[420px]">
                            {analyticsSummary.chartDays.map((day, idx) => (
                              <div key={idx} className="text-[8px] sm:text-[9px] font-bold text-slate-400 uppercase truncate font-metric tabular-nums">
                                {day.label.split(' ')[1]}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="w-full max-w-full overflow-hidden bg-white rounded-2xl shadow-xs border border-slate-200 p-4 sm:p-6">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4 mb-5">
                          <div className="min-w-0 flex-1">
                            <h3 className="text-lg sm:text-xl font-extrabold uppercase tracking-tight text-[#0A192F]" style={displayFont}>
                              Coaches Who Viewed Your Profile
                            </h3>
                            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-1">
                              Verified .EDU College Coaches &amp; Recruiting Staff
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setAthleteTab('colleges')}
                            className="text-xs font-bold uppercase tracking-wider text-[#007A99] hover:text-[#0A192F] flex items-center gap-1.5"
                          >
                            Browse Colleges <ExternalLink size={14} />
                          </button>
                        </div>

                        {scoutViews.length === 0 ? (
                          <div className="text-center py-10 px-4 bg-slate-50 rounded-xl border border-[#B8C4D0]">
                            <Sparkles size={32} className="mx-auto text-[#007A99] mb-3" />
                            <h4 className="text-base font-extrabold uppercase text-[#0A192F] font-display">No Verified Coach Views Yet</h4>
                            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1.5 leading-relaxed">
                              The fastest way to get college coaches on your profile is to save target schools and send a friendly intro from the <strong>Colleges</strong> tab.
                            </p>
                            <button
                              type="button"
                              onClick={() => setAthleteTab('colleges')}
                              className="mt-4 min-h-[42px] bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] font-extrabold px-5 py-2.5 rounded-xl uppercase tracking-wider text-xs transition-colors shadow-xs"
                            >
                              Explore Colleges
                            </button>
                          </div>
                        ) : (
                          <div className="divide-y divide-slate-100">
                            {scoutViews.map((view, index) => {
                              const matchedCollege = COLLEGES_DB.find(
                                c => c.name?.toLowerCase() === view.school?.toLowerCase() ||
                                     view.school?.toLowerCase()?.includes(c.name?.toLowerCase())
                              );
                              return (
                                <div key={index} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 px-2 sm:px-3 rounded-2xl transition-colors">
                                  <div className="flex items-center gap-3.5 min-w-0 flex-1">
                                    <div className="w-11 h-11 rounded-2xl bg-[#0A192F] border border-[#132F4C] text-[#00E5FF] flex items-center justify-center shrink-0">
                                      <GraduationCap size={20} />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <h4 className="text-base font-extrabold text-[#0A192F] uppercase break-words font-display">
                                          {view.school || 'Verified University'}
                                        </h4>
                                        <span className="text-[9px] font-black uppercase tracking-widest bg-[#0A192F] text-[#00E5FF] border border-[#132F4C] px-2 py-0.5 rounded-full">
                                          Verified .EDU Coach
                                        </span>
                                      </div>
                                      <p className="text-xs font-bold text-slate-500 mt-0.5 break-words">
                                        Viewed by <span className="text-slate-800">Coach {view.coach || 'Recruiting Staff'}</span>
                                      </p>
                                    </div>
                                  </div>

                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between sm:justify-end gap-3 border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100">
                                    <div className="text-left sm:text-right font-metric tabular-nums">
                                      <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                        {view.time ? new Date(view.time).toLocaleDateString() : 'Recently'}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => generateOutboundEmail(matchedCollege || { name: view.school, coach: view.coach, email: '' })}
                                      className="min-h-[42px] w-full sm:w-auto justify-center bg-[#0A192F] hover:bg-[#132F4C] text-white font-bold px-4 py-2 rounded-xl uppercase tracking-wider text-[10px] flex items-center gap-1.5 transition-all shadow-sm shrink-0"
                                    >
                                      <Mail size={13} className="text-[#00E5FF]" /> Pitch Coach Back
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </section>
                  )}

                  {/* RECRUITING ROADMAP & PROFILE COMPLETENESS BAR */}
                  <div className="w-full max-w-full min-w-0 space-y-5">
                    <div className="w-full max-w-full overflow-hidden bg-[#0A192F] text-white rounded-2xl p-4 sm:p-6 shadow-md border border-[#132F4C]">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                        <div className="min-w-0 flex-1">
                          <span className="text-[10px] font-bold uppercase tracking-widest text-[#00E5FF] flex items-center gap-1.5">
                            <ListChecks size={14} className="shrink-0" /> Step-By-Step Recruiting Roadmap
                          </span>
                          <h3 className="text-xl sm:text-2xl font-extrabold uppercase tracking-tight mt-1 font-display">
                            Your Recruiting Gameplan
                          </h3>
                        </div>
                        <div className="text-left sm:text-right shrink-0">
                          <span className="text-3xl font-black text-[#00E5FF] font-metric tabular-nums">
                            {checklistProgress.done}/{checklistProgress.total}
                          </span>
                          <span className="block text-[10px] font-bold text-[#B8C4D0] uppercase tracking-widest font-metric tabular-nums">
                            Milestones Completed ({checklistProgress.pct}%)
                          </span>
                        </div>
                      </div>

                      <div className="w-full h-3 bg-[#132F4C] rounded-full overflow-hidden p-0.5 border border-[#B8C4D0]/20">
                        <div
                          style={{ width: `${checklistProgress.pct}%` }}
                          className="h-full rounded-full bg-gradient-to-r from-[#007A99] to-[#00E5FF] transition-all duration-500"
                        />
                      </div>
                    </div>

                    <div className="w-full max-w-full bg-white rounded-2xl shadow-xs border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                      {checklistItems.map((item) => {
                        const isChecked = item.autoDone || Boolean(completedTasks[item.id]);
                        return (
                          <div
                            key={item.id}
                            onClick={() => !item.autoDone && toggleChecklistTask(item.id)}
                            className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                              item.autoDone ? 'bg-slate-50/70' : 'hover:bg-slate-50 cursor-pointer'
                            }`}
                          >
                            <div className="flex items-start gap-3.5 min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!item.autoDone) toggleChecklistTask(item.id);
                                }}
                                aria-label={`Mark "${item.title}" ${isChecked ? 'incomplete' : 'complete'}`}
                                className={`mt-0.5 shrink-0 transition-transform ${
                                  isChecked ? 'text-[#007A99]' : 'text-slate-300 hover:text-[#007A99]'
                                }`}
                              >
                                {isChecked ? <CheckSquare size={22} /> : <Square size={22} />}
                              </button>

                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2 mb-1">
                                  <span className="text-[9px] font-black uppercase tracking-widest text-[#007A99] bg-slate-100 border border-[#B8C4D0] px-2.5 py-0.5 rounded-full">
                                    {item.phase}
                                  </span>
                                  {item.autoDone && (
                                    <span className="text-[9px] font-black uppercase tracking-widest text-[#00E5FF] bg-[#0A192F] px-2.5 py-0.5 rounded-full">
                                      Auto-Verified by RushLine
                                    </span>
                                  )}
                                </div>
                                <h4 className={`text-sm sm:text-base font-extrabold uppercase tracking-tight break-words font-display ${isChecked ? 'line-through text-slate-400' : 'text-[#0A192F]'}`}>
                                  {item.title}
                                </h4>
                                <p className="text-xs text-slate-500 font-medium mt-0.5 leading-relaxed break-words [overflow-wrap:anywhere]">
                                  {item.desc}
                                </p>
                              </div>
                            </div>

                            {item.actionLabel && !isChecked && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  item.onAction();
                                }}
                                className="min-h-[42px] w-full sm:w-auto self-stretch sm:self-center shrink-0 bg-[#0A192F] hover:bg-[#132F4C] text-white text-[11px] font-bold uppercase tracking-wider px-4 py-2 rounded-xl transition-colors text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
                              >
                                {item.actionLabel}
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: MY PROFILE (EDITING + FILM LINK + PROMINENT SHARE CARD -> GRAPHICS STUDIO) */}
              {athleteTab === 'profile' && (
                <div className="w-full max-w-full min-w-0 space-y-6 animate-in fade-in">
                  {/* Prominent Share Card / Graphics Studio CTA Bar */}
                  <div className="bg-[#0A192F] text-white rounded-2xl border border-[#132F4C] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-md">
                    <div className="min-w-0">
                      <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#00E5FF] block">
                        Graphics Studio
                      </span>
                      <h3 className="text-base sm:text-lg font-extrabold uppercase tracking-tight font-display">
                        Create &amp; Share Your Recruiting Card
                      </h3>
                      <p className="text-xs text-[#B8C4D0] mt-0.5">
                        Build a custom profile card, top-schools graphic, or commitment graphic with QR code for Instagram and X.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        data-testid="profile-share-card-btn"
                        onClick={() => setIsGraphicsStudioOpen(true)}
                        className="min-h-[44px] w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                      >
                        <Share2 size={15} /> Share Card
                      </button>
                      <button
                        type="button"
                        onClick={() => setProfileEditSignal((n) => n + 1)}
                        className="min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#132F4C] hover:bg-[#132F4C]/80 border border-[#00E5FF]/35 text-white text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors"
                      >
                        <Video size={14} className="text-[#00E5FF]" /> Edit Profile &amp; Film
                      </button>
                    </div>
                  </div>

                  <PublicScoreVisibilityToggle
                    player={ratingCardPublicPlayer || activeAthlete}
                    db={db}
                    appId={appId}
                  />

                  <div className={isWelcomeArrival && !welcomeDismissed ? 'rounded-2xl ring-2 ring-[#00E5FF] ring-offset-2' : ''}>
                    <SocialBioToolkit
                      player={activeAthlete}
                      profileUrl={getPublicProfileUrl(activeAthlete.id)}
                    />
                  </div>
                  <ProfilePage
                    embeddedPlayerId={activeAthlete.id}
                    isEmbedded
                    openEditSignal={profileEditSignal}
                  />
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                    <div className="lg:col-span-5 min-w-0 flex">
                      <RatingCardThumbnail
                        player={ratingCardPublicPlayer || activeAthlete}
                        percentileResult={percentileBenchmark}
                        allowDisplaySpeed={true}
                        onOpenModal={() => setIsRatingCardOpen(true)}
                        className="flex-1"
                      />
                    </div>
                    <div className="lg:col-span-7 min-w-0 flex">
                      <TierProgressSection
                        player={ratingCardPublicPlayer || activeAthlete}
                        roster={players}
                        isOwnProfile={true}
                        className="flex-1"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: COLLEGES (RENAMED FROM DIRECTORY + SAVED TARGET SCHOOLS + MY STATE FILTER) */}
              {athleteTab === 'colleges' && renderCollegesContent()}

              {/* TAB 4: INBOX (PARENT-SAFETY STATUS BADGE + 1-CLICK INTRO TEMPLATE + CLEAR APPROVAL TAGS) */}
              {athleteTab === 'inbox' && (
                <div className="w-full max-w-full min-w-0 space-y-4 animate-in fade-in">
                  {/* Non-Intimidating Parent-Safety Status Badge */}
                  <div
                    data-testid="inbox-parent-safety-badge"
                    className="w-full rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3.5 flex items-center gap-3 text-emerald-950"
                  >
                    <div className="w-8 h-8 rounded-xl bg-white border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
                      <Shield size={16} />
                    </div>
                    <p className="text-xs sm:text-sm font-semibold leading-snug">
                      Your parent/guardian reviews messages here to keep your recruiting safe.
                    </p>
                  </div>

                  <div className="w-full max-w-full bg-white rounded-2xl shadow-xs border border-slate-200 flex flex-col md:flex-row overflow-hidden min-h-[560px] md:h-[680px]">
                    <div className="w-full md:w-1/3 min-w-0 border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/50 flex flex-col max-h-[240px] md:max-h-none md:h-full">
                      <div className="flex-1 overflow-y-auto p-3 space-y-2">
                        {threads.length === 0 ? (
                          <div className="text-center p-6 mt-2">
                            <Mail size={32} className="mx-auto text-slate-300 mb-3" />
                            <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">No Coach Threads Yet</p>
                            <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                              When college coaches message you, conversations appear here. You can also send your first intro using the template on the right.
                            </p>
                          </div>
                        ) : (
                          threads.map(t => (
                            <div
                              key={t.threadId}
                              onClick={() => setActiveThread(t)}
                              className={`p-4 rounded-2xl cursor-pointer transition-all border ${activeThread?.threadId === t.threadId ? 'bg-white border-[#007A99] shadow-sm' : 'border-transparent hover:bg-slate-100'}`}
                            >
                              <div className="flex justify-between items-start mb-1">
                                <p className="font-extrabold text-sm text-[#0A192F] truncate pr-2 uppercase" style={displayFont}>{t.scoutSchool}</p>
                                <span className="text-[10px] font-bold text-slate-400 font-metric tabular-nums shrink-0">{new Date(t.lastUpdate).toLocaleDateString()}</span>
                              </div>
                              <p className="text-[10px] font-bold text-[#007A99] uppercase tracking-widest mb-1.5">Coach {t.scoutName}</p>
                              <p className="text-xs text-slate-500 truncate">{t.lastMessagePreview}</p>
                            </div>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="w-full md:w-2/3 min-w-0 flex flex-col bg-white flex-1">
                      {activeThread ? (
                        <>
                          <div className="p-4 sm:p-5 border-b border-slate-100 flex justify-between items-center bg-white shadow-sm z-10 min-w-0">
                            <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                              <div className="w-10 h-10 sm:w-12 sm:h-12 bg-[#0A192F] rounded-full flex items-center justify-center border border-[#132F4C] shrink-0"><Building className="text-[#00E5FF]" size={20}/></div>
                              <div className="min-w-0 flex-1">
                                <h3 className="font-extrabold text-base sm:text-lg text-[#0A192F] uppercase truncate" style={displayFont}>{activeThread.scoutSchool}</h3>
                                <p className="text-[10px] font-bold text-[#007A99] uppercase tracking-widest truncate">Coach {activeThread.scoutName}</p>
                              </div>
                            </div>
                          </div>
                          
                          <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50/50 flex flex-col gap-4">
                            {threadMessages.filter(m => m.status !== 'rejected' && (m.senderRole === 'athlete' || m.status === 'approved')).map(msg => {
                              const isAthlete = msg.senderRole === 'athlete';
                              return (
                                <div key={msg.id} className={`flex flex-col max-w-[85%] md:max-w-[75%] ${isAthlete ? 'self-end items-end' : 'self-start items-start'}`}>
                                  <div className={`p-3.5 sm:p-4 rounded-2xl ${isAthlete ? (msg.status === 'draft' ? 'bg-[#132F4C]' : 'bg-[#0A192F]') + ' text-white rounded-tr-sm shadow-md' : 'bg-white border border-[#B8C4D0] text-slate-700 rounded-tl-sm shadow-sm'}`}>
                                    <p className="text-sm font-medium leading-relaxed whitespace-pre-wrap break-words">{msg.content}</p>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5 px-1">
                                    <span className="text-[10px] font-bold text-slate-400 font-metric tabular-nums">
                                      {new Date(msg.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                                    </span>
                                    {isAthlete ? (
                                      msg.status === 'draft' ? (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                                          <Clock size={10} /> Pending Parent Approval
                                        </span>
                                      ) : msg.readAt ? (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                                          <CheckCheck size={11} /> Parent Approved • Read
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[#007A99] text-[10px] font-bold">
                                          <Check size={11} /> Parent Approved • Sent
                                        </span>
                                      )
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                                        <Shield size={10} /> Parent Approved
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          
                          <div className="p-4 bg-white border-t border-slate-100 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <button
                                type="button"
                                data-testid="inbox-use-intro-template-btn"
                                onClick={() =>
                                  setReplyContent(
                                    buildFriendlyIntroTemplate(activeAthlete, {
                                      coachName: activeThread.scoutName,
                                      schoolName: activeThread.scoutSchool,
                                    })
                                  )
                                }
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-xs font-extrabold uppercase tracking-wider transition-colors"
                              >
                                <Sparkles size={13} /> Use Intro Template
                              </button>
                              <span className="text-[11px] font-semibold text-[#475569]">
                                Sent to your parent/guardian for quick approval first
                              </span>
                            </div>
                            <form onSubmit={handleSendReply} className="flex items-end gap-2.5 min-w-0">
                              <textarea
                                rows={3}
                                placeholder={`Write a reply to Coach ${activeThread.scoutName}...`}
                                className="flex-1 min-w-0 bg-slate-50 border border-[#B8C4D0] rounded-2xl px-4 py-2.5 text-sm font-medium focus:outline-none focus:bg-white focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30 transition-all resize-none"
                                value={replyContent}
                                onChange={e => setReplyContent(e.target.value)}
                              />
                              <button
                                type="submit"
                                disabled={sendingReply || !replyContent.trim()}
                                aria-label="Send reply"
                                className="min-h-[44px] px-4 py-2.5 bg-[#0A192F] hover:bg-[#132F4C] disabled:bg-slate-300 text-[#00E5FF] rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors shadow-sm shrink-0"
                              >
                                {sendingReply ? <Loader2 size={16} className="animate-spin" /> : <><Send size={15} /> Send</>}
                              </button>
                            </form>
                          </div>
                        </>
                      ) : (
                        <div className="flex-1 flex flex-col justify-center p-5 sm:p-8 bg-slate-50/30 space-y-5">
                          <div className="max-w-lg mx-auto w-full space-y-4">
                            <div className="text-center space-y-1.5">
                              <span className="text-[11px] font-extrabold uppercase tracking-widest text-[#007A99]">
                                Low-Friction Coach Outreach
                              </span>
                              <h3 className="font-extrabold text-[#0A192F] uppercase tracking-tight text-xl font-display">
                                Ready to Message a College Coach?
                              </h3>
                              <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
                                Not sure what to say? Click below to pre-fill a friendly intro using your real profile info, then copy it or pick a school in Colleges.
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center justify-center gap-2.5">
                              <button
                                type="button"
                                data-testid="inbox-empty-use-intro-template-btn"
                                onClick={() => setQuickIntroDraft(buildFriendlyIntroTemplate(activeAthlete))}
                                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors shadow-xs"
                              >
                                <Sparkles size={14} /> Use Intro Template
                              </button>
                              <button
                                type="button"
                                onClick={() => setAthleteTab('colleges')}
                                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors"
                              >
                                <Compass size={14} className="text-[#00E5FF]" /> Pick a College to Email
                              </button>
                            </div>

                            {quickIntroDraft && (
                              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3 shadow-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#475569]">
                                    Your Personalized Intro Message
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyText(quickIntroDraft, 'intro_template')}
                                    className="px-3 py-1 rounded-full bg-[#0A192F] text-[#00E5FF] text-[11px] font-bold uppercase tracking-wider inline-flex items-center gap-1"
                                  >
                                    {copiedField === 'intro_template' ? <><Check size={12} /> Copied!</> : <><Copy size={12} /> Copy</>}
                                  </button>
                                </div>
                                <textarea
                                  rows={7}
                                  value={quickIntroDraft}
                                  onChange={(e) => setQuickIntroDraft(e.target.value)}
                                  aria-label="Personalized coach intro message"
                                  className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl p-3 text-xs sm:text-sm text-[#0A192F] leading-relaxed focus:outline-none focus:bg-white focus:border-[#00E5FF]"
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* GRAPHICS STUDIO MODAL (OPENED DIRECTLY VIA "SHARE CARD" ON MY PROFILE) */}
      {isGraphicsStudioOpen && activeAthlete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Share Card Graphics Studio"
          data-testid="graphics-studio-modal"
          className="fixed inset-0 z-50 bg-[#0A192F]/80 backdrop-blur-xs flex items-start justify-center p-3 sm:p-6 overflow-y-auto animate-in fade-in"
        >
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-[1440px] my-4 overflow-hidden">
            <div className="bg-[#0A192F] text-white px-5 py-4 flex items-center justify-between gap-3 border-b border-[#132F4C]">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#00E5FF]">
                  Share Card
                </span>
                <h3 className="text-lg font-extrabold uppercase tracking-tight font-display">
                  Graphics Studio
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close Graphics Studio"
                onClick={() => setIsGraphicsStudioOpen(false)}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#132F4C] hover:bg-[#007A99] text-white text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors"
              >
                <X size={16} /> Close
              </button>
            </div>
            <div className="p-3 sm:p-6">
              <GraphicStudio player={activeAthlete} colleges={COLLEGES_DB} />
            </div>
          </div>
        </div>
      )}

      {/* LINK CLINIC CODE MODAL (ONBOARDING STEP 4) */}
      {isClinicCodeModalOpen && activeAthlete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Link a Clinic Code"
          data-testid="clinic-code-modal"
          className="fixed inset-0 z-50 bg-[#0A192F]/75 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in"
        >
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-[#0A192F] text-white px-6 py-5 flex items-center justify-between gap-3 border-b border-[#132F4C]">
              <div>
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#00E5FF] flex items-center gap-1.5">
                  <Key size={12} /> Official Camp Verification
                </span>
                <h3 className="text-lg font-extrabold uppercase tracking-tight font-display mt-0.5">
                  Link a Clinic Code
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close clinic code modal"
                onClick={() => setIsClinicCodeModalOpen(false)}
                className="p-2 rounded-full bg-[#132F4C] text-[#B8C4D0] hover:text-white"
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleLinkClinicCodeSubmit} className="p-6 space-y-4">
              <p className="text-sm text-[#475569] leading-relaxed">
                Have a code from a DNA camp? Enter it below to link your official laser-timed results and unlock your <strong>RushLine Verified</strong> badge.
              </p>
              {clinicCodeError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
                  {clinicCodeError}
                </div>
              )}
              {clinicCodeSuccess && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
                  {clinicCodeSuccess}
                </div>
              )}
              <div>
                <label
                  htmlFor="clinic-code-input"
                  className="text-xs font-bold uppercase tracking-wider text-[#0A192F] block mb-1.5"
                >
                  Clinic Access Code
                </label>
                <input
                  id="clinic-code-input"
                  type="text"
                  required
                  maxLength={32}
                  placeholder="e.g. DNA-2026-AB12"
                  value={clinicCodeInput}
                  onChange={(e) => setClinicCodeInput(e.target.value.toUpperCase())}
                  className="w-full min-h-[44px] bg-[#F8FAFC] border border-slate-200 rounded-xl px-4 py-2.5 text-sm font-bold tracking-widest uppercase font-metric focus:outline-none focus:bg-white focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30"
                />
              </div>
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsClinicCodeModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold uppercase tracking-wider text-slate-700"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={linkingClinicCode || !clinicCodeInput.trim()}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] disabled:opacity-50 text-[#0A192F] text-xs font-extrabold uppercase tracking-wider inline-flex items-center gap-2"
                >
                  {linkingClinicCode ? <Loader2 size={14} className="animate-spin" /> : 'Unlock Verified Badge'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConnectParentModal
        isOpen={isConnectParentOpen}
        onClose={() => setIsConnectParentOpen(false)}
        playerId={activeAthlete?.id}
        onInviteSent={(info) => setParentInviteSentInfo(info)}
      />

      <RequestProfileClaimModal
        isOpen={isStandaloneClaimModalOpen}
        onClose={() => setIsStandaloneClaimModalOpen(false)}
        initialRole={viewMode === 'parent' ? 'parent' : 'athlete'}
        initialEmail={authUser?.email || user?.email || ''}
        initialRequesterName={
          viewMode === 'parent'
            ? authUser?.displayName || user?.fullName || ''
            : headerAthlete?.name || authUser?.displayName || ''
        }
        initialAthleteName={headerAthlete?.name || ''}
        initialGradYear={headerAthlete?.gradYear ? String(headerAthlete.gradYear) : ''}
      />

      <CoachEmailModal
        college={emailModalCollege}
        athlete={activeAthlete}
        onClose={() => setEmailModalCollege(null)}
      />

      <TutorialModal
        isOpen={isTutorialOpen}
        onClose={handleCloseTutorial}
        role={tutorialRole}
        onActivateTab={viewMode === 'athlete' ? handleActivateAthleteTab : undefined}
      />

      <RatingCardGenerator
        player={ratingCardPublicPlayer}
        percentileResult={percentileBenchmark}
        allowDisplaySpeed={true}
        isOpen={isRatingCardOpen}
        onClose={() => setIsRatingCardOpen(false)}
      />
    </div>
  );
};