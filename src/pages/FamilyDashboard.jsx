// src/pages/FamilyDashboard.jsx
import React, { useState, useEffect, useMemo } from 'react';
import { collection, query, where, onSnapshot, doc, updateDoc } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { 
  Shield, Clock, CheckCircle2, XCircle, Loader2, User, Mail, 
  Building, Trophy, Send, Check, CheckCheck, AlertCircle, Search, 
  ExternalLink, Copy, GraduationCap, MapPin, FileText, Eye, EyeOff, TrendingUp, 
  BarChart3, Sparkles, Compass, ListChecks, Star, Square, CheckSquare, Flag, HelpCircle
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useColleges } from '../hooks/useColleges';
import { useCollegeActions } from '../hooks/useCollegeActions';
import { GraphicStudio } from '../components/GraphicStudio';
import { SocialBioToolkit } from '../components/SocialBioToolkit';
import { ProfilePage } from './ProfilePage';
import { ClipboardList } from 'lucide-react';
import { CollegeTradingCard, getQuestionnaireUrl } from '../components/CollegeTradingCard';
import { CoachEmailModal } from '../components/CoachEmailModal';
import { getPlayerProfileUrl } from '../config/site';
import { TutorialModal } from '../components/TutorialModal';
import { EmailVerificationBanner } from '../components/EmailVerificationBanner';
import { getBestEverMetrics } from '../utils/bestMetrics';
import { TierProgressSection } from '../components/TierProgressSection';
import { RatingCardGenerator, RatingCardThumbnail } from '../components/RatingCardGenerator';
import { getPlayerPercentileBenchmark } from '../utils/ratingBenchmarks';
import { getConferenceSlug } from '../utils/pseo';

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

export const FamilyDashboard = ({ viewMode }) => {
  const { app, appId, db, isFirebaseActive, authUser, familyData: user, players, playerPiiById } = useApp();
  const { colleges: COLLEGES_DB } = useColleges(db, appId, isFirebaseActive);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isWelcomeArrival = searchParams.get('welcome') === '1';
  const [welcomeDismissed, setWelcomeDismissed] = useState(false);

  const handleDismissWelcome = () => {
    setWelcomeDismissed(true);
    if (searchParams.has('welcome')) {
      const next = new URLSearchParams(searchParams);
      next.delete('welcome');
      setSearchParams(next, { replace: true });
    }
  };

  const activeUid = authUser?.uid || user?.uid || null;
  const myLinkedAthlete = useMemo(() => {
    const matched = players.find((p) =>
      (activeUid && (
        p.ownerUid === activeUid ||
        p.athleteUid === activeUid ||
        p.guardianUid === activeUid ||
        (Array.isArray(p.guardianUids) && p.guardianUids.includes(activeUid))
      )) ||
      (user?.athleteId && p.id === user.athleteId) ||
      Boolean(playerPiiById?.[p.id])
    );
    if (!matched) return undefined;
    const pii = playerPiiById?.[matched.id];
    return pii ? { ...matched, ...pii } : matched;
  }, [players, activeUid, user?.athleteId, playerPiiById]);
  
  // --- PARENT STATE ---
  const [parentMessages, setParentMessages] = useState([]);
  const [loadingAction, setLoadingAction] = useState(null);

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
  const [athleteTab, setAthleteTab] = useState('profile'); 
  const [threads, setThreads] = useState([]);
  const [activeThread, setActiveThread] = useState(null);
  const [threadMessages, setThreadMessages] = useState([]);
  const [replyContent, setReplyContent] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  
  // --- OUTBOUND ENGINE & MATCH STATE ---
  const [collegeSearch, setCollegeSearch] = useState('');
  const [collegeDivision, setCollegeDivision] = useState('All'); 
  const [matchRegionPref, setMatchRegionPref] = useState('Any');
  const [emailModalCollege, setEmailModalCollege] = useState(null);
  const [copiedField, setCopiedField] = useState(null);
  const [isRatingCardOpen, setIsRatingCardOpen] = useState(false);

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

  // DATA FETCHING: ATHLETE THREADS
  useEffect(() => {
    if (viewMode !== 'athlete' || !activeUid || !db) return;
    const q = query(collection(db, 'artifacts', appId, 'public', 'data', 'threads'), where("athleteUid", "==", activeUid));
    const unsub = onSnapshot(q, (snap) => {
      const th = []; snap.forEach(doc => th.push({ id: doc.id, ...doc.data() }));
      th.sort((a,b) => b.lastUpdate - a.lastUpdate);
      setThreads(th);
    });
    return () => unsub();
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
    const displayScore = best.dnaScore || activeAthlete.dnaScore || 'N/A';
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

  // SMART FILTERING ALGORITHM FOR COLLEGE DIRECTORY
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
      const matchesTarget = !showTargetsOnly || isTargetSchool(c.name);
      const matchesQuestionnaire = !showQuestionnaireOnly || Boolean(getQuestionnaireUrl(c));
      return matchesSearch && matchesDiv && matchesTarget && matchesQuestionnaire;
    });
  }, [collegeSearch, collegeDivision, COLLEGES_DB, showTargetsOnly, showQuestionnaireOnly, targetSchools]);

  // --- SMART COLLEGE MATCH RECOMMENDATION ENGINE ---
  const collegeMatches = useMemo(() => {
    if (!activeAthlete) return { tierLabel: 'Developing Prospect', topMatches: [] };
    const score = Number(activeAthlete.dnaScore) || 7.0;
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
    const hasDnaScore = Number(activeAthlete.dnaScore) > 0;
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
        actionLabel: 'Go to Matches',
        onAction: () => setAthleteTab('directory')
      },
      {
        id: 'pitch_viewing_coaches',
        phase: 'Phase 3: Proactive College Outreach',
        title: 'Follow Up With Every Coach Who Views Your Profile',
        desc: 'Check your Profile Analytics tab weekly and click "Pitch Coach Back".',
        autoDone: false,
        actionLabel: 'Check Views',
        onAction: () => setAthleteTab('analytics')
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

  const pendingInbound = parentMessages.filter(m => m.status === 'pending' && m.senderRole === 'scout');
  const pendingOutbound = parentMessages.filter(m => m.status === 'draft' && m.senderRole === 'athlete');

  return (
    <div className="w-full max-w-[1600px] mx-auto px-3.5 sm:px-6 pt-5 sm:pt-8 pb-24 sm:pb-12 overflow-x-clip box-border animate-in fade-in">
      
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
          {headerAthlete?.id && (
            <div
              data-tour={viewMode === 'parent' ? 'family-profile' : undefined}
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
            className="flex items-center gap-2.5 sm:gap-3 w-full sm:w-auto"
          >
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

      {/* PARENT VIEW */}
      {viewMode === 'parent' && (
        <div className="w-full max-w-4xl mx-auto min-w-0 space-y-6 sm:space-y-8 animate-in fade-in slide-in-from-left-4">
          
          {myLinkedAthlete && (
            <div
              data-tour="family-colleges"
              className="w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 flex-1">
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <Eye size={22} />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-black uppercase tracking-widest text-emerald-600 block break-words">Recruiting Radar • {myLinkedAthlete.name}</span>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 uppercase leading-snug break-words" style={displayFont}>
                    {analyticsSummary.totalScoutViews} Verified College Coach Views ({analyticsSummary.uniqueSchoolsCount} Schools)
                  </h3>
                </div>
              </div>
              <div className="text-left sm:text-right shrink-0">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Recruiting Roadmap</span>
                <span className="text-xl sm:text-2xl font-black text-emerald-600" style={displayFont}>{checklistProgress.pct}% Complete</span>
              </div>
            </div>
          )}

          {myLinkedAthlete && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-5 min-w-0 flex">
                <RatingCardThumbnail
                  player={ratingCardPublicPlayer || myLinkedAthlete}
                  percentileResult={percentileBenchmark}
                  allowDisplaySpeed={true}
                  onOpenModal={() => setIsRatingCardOpen(true)}
                  className="flex-1"
                />
              </div>
              <div className="lg:col-span-7 min-w-0 flex">
                <TierProgressSection
                  player={ratingCardPublicPlayer || myLinkedAthlete}
                  roster={players}
                  isOwnProfile={false}
                  className="flex-1"
                />
              </div>
            </div>
          )}

          {/* QUEUE 1: INBOUND FROM SCOUTS */}
          <div
            data-tour="family-messages"
            className="w-full max-w-full bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
          >
            <div className="bg-slate-50/70 border-b border-slate-200 p-4 sm:p-5 flex items-center gap-3">
              <Clock className="text-amber-500 shrink-0" size={20} />
              <h3 className="font-extrabold text-slate-900 uppercase tracking-wider sm:tracking-widest text-xs sm:text-sm min-w-0 flex-1 break-words">Action Required: Inbound Scout Messages</h3>
              <span className="ml-auto bg-amber-100 text-amber-800 font-bold px-3 py-1 rounded-full text-xs shrink-0">{pendingInbound.length}</span>
            </div>
            <div className="p-4 sm:p-6">
              {pendingInbound.length === 0 ? <p className="text-sm text-slate-500 italic">No pending inbound messages from recruiters.</p> : 
                pendingInbound.map(msg => (
                  <div key={msg.id} className="w-full max-w-full overflow-hidden mb-4 last:mb-0 border border-slate-200 rounded-2xl p-4 sm:p-5 bg-slate-50">
                    <div className="flex justify-between items-start gap-2 mb-3 sm:mb-4">
                      <div className="min-w-0 flex-1">
                        <p className="font-extrabold text-[#0A192F] text-sm uppercase break-words">{msg.senderName} <span className="text-slate-400 lowercase font-medium">from</span> <span className="text-[#007A99]">{msg.senderSchool}</span></p>
                        <p className="text-[10px] font-bold text-slate-400 uppercase mt-1 tracking-widest break-words">Message to: {msg.athleteName}</p>
                      </div>
                      <span className="text-[10px] text-slate-400 font-semibold shrink-0">{new Date(msg.timestamp).toLocaleDateString()}</span>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 mb-4 sm:mb-5 text-sm text-slate-700 leading-relaxed italic whitespace-pre-wrap break-words">"{msg.content}"</div>
                    <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
                      <button onClick={() => handleModerate(msg.id, 'approve')} disabled={loadingAction === msg.id} className="min-h-[44px] w-full sm:flex-1 bg-emerald-500 hover:bg-emerald-600 text-white font-bold py-3 px-4 rounded-xl uppercase tracking-wider text-[11px] flex justify-center items-center gap-2 transition-colors">
                        {loadingAction === msg.id ? <Loader2 size={14} className="animate-spin"/> : <><CheckCircle2 size={16}/> Approve & Forward to Athlete</>}
                      </button>
                      <button onClick={() => handleModerate(msg.id, 'reject')} disabled={loadingAction === msg.id} className="min-h-[44px] w-full sm:flex-1 bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold py-3 px-4 rounded-xl uppercase tracking-wider text-[11px] flex justify-center items-center gap-2 transition-colors">
                        {loadingAction === msg.id ? <Loader2 size={14} className="animate-spin"/> : <><XCircle size={16}/> Reject & Block</>}
                      </button>
                    </div>
                  </div>
                ))
              }
            </div>
          </div>

          {/* QUEUE 2: OUTBOUND FROM ATHLETE */}
          <div
            data-tour="family-drafts"
            className="w-full max-w-full bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden"
          >
            <div className="bg-slate-50/70 border-b border-slate-200 p-4 sm:p-5 flex items-center gap-3">
              <AlertCircle className="text-[#007A99] shrink-0" size={20} />
              <h3 className="font-extrabold text-[#0A192F] uppercase tracking-wider sm:tracking-widest text-xs sm:text-sm min-w-0 flex-1 break-words">Action Required: Athlete Draft Replies</h3>
              <span className="ml-auto bg-[#0A192F] text-[#00E5FF] font-bold px-3 py-1 rounded-full text-xs shrink-0">{pendingOutbound.length}</span>
            </div>
            <div className="p-4 sm:p-6">
              {pendingOutbound.length === 0 ? <p className="text-sm text-slate-500 italic">No drafted replies pending approval.</p> : 
                pendingOutbound.map(msg => (
                  <div key={msg.id} className="w-full max-w-full overflow-hidden mb-4 last:mb-0 border border-[#B8C4D0] rounded-2xl p-4 sm:p-5 bg-slate-50">
                    <div className="flex justify-between items-start gap-2 mb-3 sm:mb-4">
                      <div className="min-w-0 flex-1">
                        <p className="font-extrabold text-[#0A192F] text-sm uppercase break-words">{msg.senderName} <span className="text-slate-400 lowercase font-medium">replying to</span> <span className="text-[#007A99]">{msg.senderSchool}</span></p>
                      </div>
                      <span className="text-[10px] text-slate-400 font-semibold shrink-0">{new Date(msg.timestamp).toLocaleDateString()}</span>
                    </div>
                    <div className="bg-white border border-slate-200 rounded-xl p-3.5 sm:p-4 mb-4 sm:mb-5 text-sm text-slate-700 leading-relaxed italic whitespace-pre-wrap break-words">"{msg.content}"</div>
                    <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3">
                      <button onClick={() => handleModerate(msg.id, 'approve')} disabled={loadingAction === msg.id} className="min-h-[44px] w-full sm:flex-1 bg-[#0A192F] hover:bg-[#132F4C] text-white font-bold py-3 px-4 rounded-xl uppercase tracking-wider text-[11px] flex justify-center items-center gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]">
                        {loadingAction === msg.id ? <Loader2 size={14} className="animate-spin"/> : <><Send size={14} className="text-[#00E5FF]"/> Approve & Send to College</>}
                      </button>
                      <button onClick={() => handleModerate(msg.id, 'reject')} disabled={loadingAction === msg.id} className="min-h-[44px] w-full sm:flex-1 bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold py-3 px-4 rounded-xl uppercase tracking-wider text-[11px] flex justify-center items-center gap-2 transition-colors">
                        {loadingAction === msg.id ? <Loader2 size={14} className="animate-spin"/> : <><XCircle size={16}/> Delete Draft</>}
                      </button>
                    </div>
                  </div>
                ))
              }
            </div>
          </div>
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
              {/* ATHLETE 6-TAB SUB-NAVIGATION — Midnight Navy + Electric Cyan Portal Bar */}
              <div className="mb-6 bg-[#0A192F] p-2 rounded-2xl shadow-md border border-[#132F4C] w-full max-w-full overflow-hidden">
                <div className="flex w-full max-w-full overflow-x-auto gap-1.5 pb-1 sm:pb-0 sm:grid sm:grid-cols-3 xl:grid-cols-6 sm:gap-2">
                  <button
                    data-tour="athlete-profile"
                    onClick={() => setAthleteTab('profile')}
                    className={`min-h-[42px] px-3.5 py-2.5 sm:py-3 sm:px-3 rounded-xl text-sm sm:text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 sm:shrink sm:min-w-0 transition-all font-display ${athleteTab === 'profile' ? 'bg-[#132F4C] text-white border-b-[3px] border-[#00E5FF] shadow-md' : 'text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50 border-b-[3px] border-transparent'}`}
                  >
                    <User size={15} className={`shrink-0 ${athleteTab === 'profile' ? 'text-[#00E5FF]' : ''}`} /> <span className="sm:truncate">My Profile</span>
                  </button>
                  <button 
                    data-tour="athlete-inbox"
                    onClick={() => setAthleteTab('inbox')}
                    className={`min-h-[42px] px-3.5 py-2.5 sm:py-3 sm:px-3 rounded-xl text-sm sm:text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 sm:shrink sm:min-w-0 transition-all font-display ${athleteTab === 'inbox' ? 'bg-[#132F4C] text-white border-b-[3px] border-[#00E5FF] shadow-md' : 'text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50 border-b-[3px] border-transparent'}`}
                  >
                    <Mail size={15} className={`shrink-0 ${athleteTab === 'inbox' ? 'text-[#00E5FF]' : ''}`} /> <span className="sm:truncate">My Inbox</span>
                  </button>
                  <button 
                    data-tour="athlete-radar"
                    onClick={() => setAthleteTab('analytics')} 
                    className={`min-h-[42px] px-3.5 py-2.5 sm:py-3 sm:px-3 rounded-xl text-sm sm:text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 sm:shrink sm:min-w-0 transition-all font-display ${athleteTab === 'analytics' ? 'bg-[#132F4C] text-white border-b-[3px] border-[#00E5FF] shadow-md' : 'text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50 border-b-[3px] border-transparent'}`}
                  >
                    <TrendingUp size={15} className={`shrink-0 ${athleteTab === 'analytics' ? 'text-[#00E5FF]' : ''}`} /> <span className="sm:truncate">Profile Analytics</span>
                    {analyticsSummary.totalScoutViews > 0 && (
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${athleteTab === 'analytics' ? 'bg-[#00E5FF] text-[#0A192F]' : 'bg-[#132F4C] text-[#00E5FF] border border-[#00E5FF]/30'}`}>
                        {analyticsSummary.totalScoutViews}
                      </span>
                    )}
                  </button>
                  <button 
                    data-tour="athlete-colleges"
                    onClick={() => setAthleteTab('directory')} 
                    className={`min-h-[42px] px-3.5 py-2.5 sm:py-3 sm:px-3 rounded-xl text-sm sm:text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 sm:shrink sm:min-w-0 transition-all font-display ${athleteTab === 'directory' ? 'bg-[#132F4C] text-white border-b-[3px] border-[#00E5FF] shadow-md' : 'text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50 border-b-[3px] border-transparent'}`}
                  >
                    <Compass size={15} className={`shrink-0 ${athleteTab === 'directory' ? 'text-[#00E5FF]' : ''}`} /> <span className="sm:truncate">Matches &amp; Directory</span>
                  </button>
                  <button 
                    data-tour="athlete-roadmap"
                    onClick={() => setAthleteTab('checklist')} 
                    className={`min-h-[42px] px-3.5 py-2.5 sm:py-3 sm:px-3 rounded-xl text-sm sm:text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 sm:shrink sm:min-w-0 transition-all font-display ${athleteTab === 'checklist' ? 'bg-[#132F4C] text-white border-b-[3px] border-[#00E5FF] shadow-md' : 'text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50 border-b-[3px] border-transparent'}`}
                  >
                    <ListChecks size={15} className={`shrink-0 ${athleteTab === 'checklist' ? 'text-[#00E5FF]' : ''}`} /> <span className="sm:truncate">Recruiting Roadmap</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${athleteTab === 'checklist' ? 'bg-[#00E5FF] text-[#0A192F]' : 'bg-[#132F4C] text-[#00E5FF] border border-[#00E5FF]/30'}`}>
                      {checklistProgress.pct}%
                    </span>
                  </button>
                  <button
                    type="button"
                    data-tour="athlete-graphics"
                    onClick={() => setAthleteTab('graphics')}
                    className={`min-h-[42px] px-3.5 py-2.5 sm:py-3 sm:px-3 rounded-xl text-sm sm:text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 sm:shrink sm:min-w-0 transition-all font-display ${athleteTab === 'graphics' ? 'bg-[#132F4C] text-white border-b-[3px] border-[#00E5FF] shadow-md' : 'text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50 border-b-[3px] border-transparent'}`}
                  >
                    <Sparkles size={15} className={`shrink-0 ${athleteTab === 'graphics' ? 'text-[#00E5FF]' : ''}`} /> <span className="sm:truncate">Graphic Studio</span>
                  </button>
                </div>
              </div>
              {/* TAB 0: MY PROFILE */}
              {athleteTab === 'profile' && (
                <div className="w-full max-w-full min-w-0 space-y-6 animate-in fade-in">
                  <div className={isWelcomeArrival && !welcomeDismissed ? 'rounded-2xl ring-2 ring-[#00E5FF] ring-offset-2' : ''}>
                    <SocialBioToolkit
                      player={activeAthlete}
                      profileUrl={getPublicProfileUrl(activeAthlete.id)}
                    />
                  </div>
                  <ProfilePage embeddedPlayerId={activeAthlete.id} isEmbedded />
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
              {/* TAB 1: INBOX */}
              {athleteTab === 'inbox' && (
                <div className="w-full max-w-full bg-white rounded-2xl shadow-xs border border-slate-200 flex flex-col md:flex-row overflow-hidden min-h-[560px] h-[72vh] sm:h-[700px] animate-in fade-in">
                  <div className="w-full md:w-1/3 min-w-0 border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/50 flex flex-col h-1/3 md:h-full">
                    <div className="flex-1 overflow-y-auto p-3 space-y-2">
                      {threads.length === 0 ? (
                         <div className="text-center p-6 mt-4">
                           <Mail size={32} className="mx-auto text-slate-300 mb-3" />
                           <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Inbox Empty</p>
                           <p className="text-[10px] text-slate-500 mt-2">When colleges message you, they will appear here.</p>
                         </div>
                      ) : (
                         threads.map(t => (
                           <div key={t.threadId} onClick={() => setActiveThread(t)} className={`p-4 rounded-2xl cursor-pointer transition-all border ${activeThread?.threadId === t.threadId ? 'bg-white border-[#007A99] shadow-sm' : 'border-transparent hover:bg-slate-100'}`}>
                             <div className="flex justify-between items-start mb-1">
                               <p className="font-extrabold text-sm text-[#0A192F] truncate pr-2 uppercase" style={displayFont}>{t.scoutSchool}</p>
                               <span className="text-[9px] font-bold text-slate-400 uppercase shrink-0">{new Date(t.lastUpdate).toLocaleDateString()}</span>
                             </div>
                             <p className="text-[10px] font-bold text-[#007A99] uppercase tracking-widest mb-1.5">Coach {t.scoutName}</p>
                             <p className="text-xs text-slate-500 truncate">{t.lastMessagePreview}</p>
                           </div>
                         ))
                      )}
                    </div>
                  </div>

                  <div className="w-full md:w-2/3 min-w-0 flex flex-col bg-white h-2/3 md:h-full">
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
                                  <div className="flex items-center gap-1.5 mt-1.5 px-1">
                                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">
                                      {new Date(msg.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                                    </span>
                                    {isAthlete && (
                                      <span className="text-slate-400">
                                        {msg.readAt ? <CheckCheck size={12} className="text-[#007A99]" /> : (msg.status === 'draft' ? <Clock size={10} /> : <Check size={12} />)}
                                      </span>
                                    )}
                                  </div>
                                  {isAthlete && msg.status === 'draft' && <span className="text-[8px] font-bold text-amber-500 uppercase tracking-widest pr-1 mt-0.5">Pending Parent Approval</span>}
                                </div>
                              )
                           })}
                         </div>
                         
                         <div className="p-4 bg-white border-t border-slate-100">
                           <form onSubmit={handleSendReply} className="flex gap-3 relative min-w-0">
                             <input type="text" placeholder={`Draft reply to Coach ${activeThread.scoutName}...`} className="flex-1 min-w-0 bg-slate-50 border border-[#B8C4D0] rounded-full pl-5 pr-14 py-3 text-sm font-medium focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30 transition-all" value={replyContent} onChange={e => setReplyContent(e.target.value)} />
                             <button type="submit" disabled={sendingReply || !replyContent.trim()} className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 bg-[#0A192F] hover:bg-[#132F4C] disabled:bg-slate-300 text-[#00E5FF] rounded-full flex items-center justify-center transition-colors shadow-sm">
                               {sendingReply ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} className="ml-0.5" />}
                             </button>
                           </form>
                         </div>
                       </>
                     ) : (
                       <div className="flex-1 flex flex-col items-center justify-center text-center p-8 bg-slate-50/30">
                         <Mail size={48} className="text-slate-200 mb-4" />
                         <h3 className="font-extrabold text-slate-400 uppercase tracking-tight text-xl" style={displayFont}>Select a Conversation</h3>
                         <p className="text-sm font-medium text-slate-400 mt-2 max-w-sm">Select an active recruiting thread from the sidebar to view messages and draft replies.</p>
                       </div>
                     )}
                  </div>
                </div>
              )}

              {/* TAB 2: PROFILE ANALYTICS */}
              {athleteTab === 'analytics' && (
                <div className="w-full max-w-full min-w-0 space-y-6 animate-in fade-in">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    <div className="w-full max-w-full overflow-hidden bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-xs min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-2.5 sm:mb-3">
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider sm:tracking-widest leading-tight min-w-0 break-words">Total Profile Hits</span>
                        <div className="p-1.5 sm:p-2 rounded-xl bg-slate-100 text-slate-700 shrink-0"><Eye size={15} /></div>
                      </div>
                      <div className="text-2xl sm:text-3xl font-black text-slate-900" style={displayFont}>{analyticsSummary.totalPublicViews}</div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-1">All-Time Traffic</p>
                    </div>

                    <div className="w-full max-w-full overflow-hidden bg-white p-4 sm:p-6 rounded-2xl border border-[#B8C4D0] shadow-xs min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-2.5 sm:mb-3">
                        <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider sm:tracking-widest leading-tight min-w-0 break-words">Verified Scout Views</span>
                        <div className="p-1.5 sm:p-2 rounded-xl bg-[#0A192F] text-[#00E5FF] shrink-0"><Building size={15} /></div>
                      </div>
                      <div className="text-2xl sm:text-3xl font-black text-[#007A99] font-metric">{analyticsSummary.totalScoutViews}</div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-1">.EDU Logged-In Coaches</p>
                    </div>

                    <div className="w-full max-w-full overflow-hidden bg-white p-4 sm:p-6 rounded-2xl border border-[#B8C4D0] shadow-xs min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-2.5 sm:mb-3">
                        <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider sm:tracking-widest leading-tight min-w-0 break-words">Last 30 Days</span>
                        <div className="p-1.5 sm:p-2 rounded-xl bg-[#0A192F] text-[#00E5FF] shrink-0"><TrendingUp size={15} /></div>
                      </div>
                      <div className="text-2xl sm:text-3xl font-black text-[#0A192F] font-metric">{analyticsSummary.last30DaysCount}</div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-1">Recent Scout Momentum</p>
                    </div>

                    <div className="w-full max-w-full overflow-hidden bg-white p-4 sm:p-6 rounded-2xl border border-[#B8C4D0] shadow-xs min-w-0">
                      <div className="flex items-center justify-between gap-2 mb-2.5 sm:mb-3">
                        <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider sm:tracking-widest leading-tight min-w-0 break-words">Unique Colleges</span>
                        <div className="p-1.5 sm:p-2 rounded-xl bg-[#132F4C] text-[#00E5FF] shrink-0"><GraduationCap size={15} /></div>
                      </div>
                      <div className="text-2xl sm:text-3xl font-black text-[#0A192F] font-metric">{analyticsSummary.uniqueSchoolsCount}</div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-1">Distinct Programs</p>
                    </div>
                  </div>

                  <div className="w-full max-w-full overflow-hidden bg-[#0A192F] text-white rounded-2xl p-4 sm:p-6 md:p-8 shadow-xl border border-[#132F4C]">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-8">
                      <div className="min-w-0 flex-1">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-[#00E5FF] flex items-center gap-1.5">
                          <BarChart3 size={14} className="shrink-0" /> Real-Time Recruiting Radar
                        </span>
                        <h3 className="text-lg sm:text-xl font-extrabold uppercase tracking-tight mt-1 break-words font-display">
                          14-Day Verified Coach Activity
                        </h3>
                      </div>
                      <span className="self-start sm:self-auto max-w-full break-words text-[10px] font-bold uppercase tracking-widest bg-[#132F4C] border border-[#00E5FF]/30 px-3 py-1.5 rounded-full text-[#B8C4D0]">
                        Updated Live via .EDU Portal Tracking
                      </span>
                    </div>

                    <div className="w-full max-w-full overflow-x-auto">
                    <div className="grid grid-cols-14 gap-1.5 sm:gap-3 items-end h-40 pt-6 px-2 border-b border-[#132F4C] min-w-[420px]">
                      {analyticsSummary.chartDays.map((day, idx) => {
                        const heightPct = day.count === 0 ? 6 : Math.max(18, Math.round((day.count / analyticsSummary.maxCount) * 100));
                        return (
                          <div key={idx} className="flex flex-col items-center justify-end h-full group">
                            <span className={`text-[10px] font-black mb-1.5 transition-opacity ${day.count > 0 ? 'text-[#00E5FF] opacity-100' : 'text-slate-600 opacity-0 group-hover:opacity-100'}`}>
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
                    <div className="grid grid-cols-14 gap-1.5 sm:gap-3 mt-2.5 text-center min-w-[420px]">
                      {analyticsSummary.chartDays.map((day, idx) => (
                        <div key={idx} className="text-[8px] sm:text-[9px] font-bold text-slate-400 uppercase truncate">
                          {day.label.split(' ')[1]}
                        </div>
                      ))}
                    </div>
                    </div>
                  </div>

                  <div className="w-full max-w-full overflow-hidden bg-white rounded-2xl shadow-xs border border-slate-200 p-4 sm:p-6 md:p-8">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-5 mb-6">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-xl font-extrabold uppercase tracking-tight text-slate-900" style={displayFont}>
                          Who Viewed Your Profile
                        </h3>
                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-1">
                          Verified College Coaches & Recruiting Coordinators
                        </p>
                      </div>
                      <button 
                        onClick={() => setAthleteTab('directory')}
                        className="text-xs font-bold uppercase tracking-wider text-[#007A99] hover:text-[#0A192F] flex items-center gap-1.5"
                      >
                        Proactively Pitch More Schools <ExternalLink size={14} />
                      </button>
                    </div>

                    {scoutViews.length === 0 ? (
                      <div className="text-center py-12 px-4 bg-slate-50 rounded-xl border border-[#B8C4D0]">
                        <Sparkles size={36} className="mx-auto text-[#007A99] mb-3" />
                        <h4 className="text-base font-extrabold uppercase text-[#0A192F] font-display">No Verified Coach Views Logged Yet</h4>
                        <p className="text-xs text-slate-500 max-w-md mx-auto mt-1.5 leading-relaxed">
                          The fastest way to get college scouts on your profile is to send your RushLine Score and highlight tape using the <strong>Matches & Directory</strong> tab!
                        </p>
                        <button 
                          onClick={() => setAthleteTab('directory')}
                          className="mt-5 min-h-[44px] w-full sm:w-auto bg-[#0A192F] hover:bg-[#132F4C] text-white font-bold px-6 py-3 rounded-xl uppercase tracking-wider text-xs transition-colors shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
                        >
                          View My College Matches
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
                              <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 flex-1">
                                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-[#0A192F] border border-[#132F4C] text-[#00E5FF] flex items-center justify-center shrink-0">
                                  <GraduationCap size={22} />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <h4 className="text-base font-extrabold text-[#0A192F] uppercase break-words font-display">
                                      {view.school || 'Verified University'}
                                    </h4>
                                    <span className="text-[9px] font-black uppercase tracking-widest bg-[#0A192F] text-[#00E5FF] border border-[#132F4C] px-2 py-0.5 rounded-full">
                                      Verified .EDU Scout
                                    </span>
                                  </div>
                                  <p className="text-xs font-bold text-slate-500 mt-0.5 break-words">
                                    Viewed by <span className="text-slate-800">Coach {view.coach || 'Recruiting Staff'}</span>
                                  </p>
                                </div>
                              </div>

                              <div className="flex flex-col sm:flex-row sm:items-center justify-between sm:justify-end gap-3 sm:gap-4 border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100">
                                <div className="text-left sm:text-right">
                                  <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                    {view.time ? new Date(view.time).toLocaleDateString() : 'Recently'}
                                  </span>
                                  <span className="block text-[10px] font-semibold text-slate-400">
                                    {view.time ? new Date(view.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                                  </span>
                                </div>

                                <button
                                  onClick={() => generateOutboundEmail(matchedCollege || { name: view.school, coach: view.coach, email: '' })}
                                  className="min-h-[44px] w-full sm:w-auto justify-center bg-[#0A192F] hover:bg-[#132F4C] text-white font-bold px-4 py-2.5 rounded-xl uppercase tracking-wider text-[10px] flex items-center gap-1.5 transition-all shadow-sm shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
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
                </div>
              )}

              {/* TAB 3: SMART COLLEGE MATCH + FULL DIRECTORY */}
              {athleteTab === 'directory' && (
                <div className="w-full max-w-full min-w-0 space-y-6 sm:space-y-8 animate-in fade-in">
                  <div className="w-full max-w-full bg-[#0A192F] text-white rounded-2xl p-4 sm:p-6 md:p-8 shadow-xl border border-[#132F4C] relative overflow-hidden">
                    <div className="absolute top-0 left-0 w-full h-1 bg-[#00E5FF]"></div>
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 sm:gap-6 pb-5 sm:pb-6 mb-5 sm:mb-6 border-b border-[#132F4C]">
                      <div className="min-w-0 flex-1">
                        <div className="inline-flex flex-wrap items-center gap-1.5 max-w-full break-words px-3 py-1 rounded-full bg-[#132F4C] border border-[#00E5FF]/40 text-[#00E5FF] text-[10px] font-black uppercase tracking-wider sm:tracking-widest mb-3">
                          <Sparkles size={12} className="shrink-0" /> Algorithmic Recruiting Fit • {collegeMatches.tierLabel}
                        </div>
                        <h3 className="text-xl sm:text-2xl font-extrabold uppercase tracking-tight leading-tight break-words font-display">
                          Recommended College Matches For {activeAthlete.name}
                        </h3>
                        <p className="text-xs text-[#B8C4D0] font-medium mt-1 break-words">
                          Calculated from your verified <strong className="text-white">RushLine Score ({activeAthlete.dnaScore || 'N/A'})</strong>, <strong className="text-white">GPA ({activeAthlete.gpa || '3.2'})</strong>, and <strong className="text-white">Home State ({activeAthlete.state || 'NJ'})</strong>.
                        </p>
                      </div>

                      <div className="flex w-full sm:w-auto max-w-full overflow-x-auto bg-[#132F4C] p-1.5 rounded-2xl border border-[#B8C4D0]/20 shrink-0 self-stretch sm:self-start lg:self-auto gap-1">
                        {[
                          { id: 'Any', label: 'National Fit' },
                          { id: 'HomeRegion', label: `${getRegion(activeAthlete.state)} Region` },
                          { id: 'InState', label: `In-State (${activeAthlete.state || 'NJ'})` }
                        ].map(opt => (
                          <button
                            key={opt.id}
                            onClick={() => setMatchRegionPref(opt.id)}
                            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-[10px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-all ${
                              matchRegionPref === opt.id ? 'bg-[#0A192F] text-white border border-[#00E5FF]/60 shadow-sm' : 'text-[#B8C4D0] hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {collegeMatches.topMatches.length === 0 ? (
                      <div className="text-center py-8 text-slate-400 text-xs font-bold uppercase tracking-widest">
                        No programs found in this specific geographic filter. Switch to "National Fit" to see top matches.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                        {collegeMatches.topMatches.map((college) => (
                          <CollegeTradingCard
                            key={`match-${college.id}`}
                            school={college}
                            starred={isTargetSchool(college.name)}
                            savingTarget={savingTarget === college.name}
                            canStar={true}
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

                  <div className="w-full max-w-full overflow-hidden bg-white rounded-2xl shadow-xs border border-slate-200 p-4 sm:p-6 md:p-8">
                    <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center mb-6 sm:mb-8 gap-4 border-b border-slate-100 pb-5 sm:pb-6">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-lg sm:text-xl font-extrabold uppercase tracking-tight text-slate-900" style={displayFont}>Full NCAA, NAIA & JuCo Directory</h3>
                        <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-1">Search all {COLLEGES_DB.length} women's flag football programs nationwide.</p>
                      </div>
                      
                      <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 w-full xl:w-auto">
                        <button
                          type="button"
                          onClick={() => setShowTargetsOnly(!showTargetsOnly)}
                          className={`min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-full text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-1.5 border transition-colors shrink-0 ${
                            showTargetsOnly
                              ? 'bg-amber-400 text-slate-950 border-amber-500 shadow-sm'
                              : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                          }`}
                        >
                          <Star size={13} className={showTargetsOnly ? 'fill-slate-950' : 'fill-amber-400'} />
                          Targets ({targetSchools.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowQuestionnaireOnly(!showQuestionnaireOnly)}
                          className={`min-h-[44px] w-full sm:w-auto px-4 py-2.5 rounded-full text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-1.5 border transition-colors shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${
                            showQuestionnaireOnly
                              ? 'bg-[#0A192F] text-white border-[#00E5FF] shadow-sm'
                              : 'bg-white text-[#0A192F] border-[#B8C4D0] hover:border-[#007A99] hover:text-[#007A99]'
                          }`}
                        >
                          <ClipboardList size={13} className={showQuestionnaireOnly ? 'text-[#00E5FF]' : 'text-[#007A99]'} />
                          Questionnaires ({questionnaireCount})
                        </button>
                        <select 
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
                          <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-slate-400" size={16} />
                          <input type="text" placeholder="Search by name or state..." className="w-full bg-white border border-[#B8C4D0] rounded-full pl-11 pr-4 py-2.5 text-sm font-medium text-[#0A192F] focus:ring-2 focus:ring-[#00E5FF] focus:border-[#00E5FF] transition-all focus:outline-none" value={collegeSearch} onChange={(e) => setCollegeSearch(e.target.value)} />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                      {filteredColleges.map((college) => (
                        <CollegeTradingCard
                          key={college.id}
                          school={college}
                          starred={isTargetSchool(college.name)}
                          savingTarget={savingTarget === college.name}
                          canStar={true}
                          onToggleStar={toggleTargetSchool}
                          onReport={reportOutdatedSchool}
                          onEmailClick={generateOutboundEmail}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: RECRUITING ROADMAP CHECKLIST */}
              {athleteTab === 'checklist' && (
                <div className="w-full max-w-4xl mx-auto min-w-0 space-y-6 animate-in fade-in">
                  <div className="w-full max-w-full overflow-hidden bg-[#0A192F] text-white rounded-2xl p-4 sm:p-6 md:p-8 shadow-xl border border-[#132F4C]">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
                      <div className="min-w-0 flex-1">
                        <span className="text-[10px] font-bold uppercase tracking-widest text-[#00E5FF] flex items-center gap-1.5">
                          <ListChecks size={14} className="shrink-0" /> Step-By-Step College Recruiting Gameplan
                        </span>
                        <h3 className="text-xl sm:text-2xl font-extrabold uppercase tracking-tight mt-1 break-words font-display">
                          Recruiting Timeline & Checklist
                        </h3>
                      </div>
                      <div className="text-left sm:text-right shrink-0">
                        <span className="text-3xl font-black text-[#00E5FF] font-metric">
                          {checklistProgress.done}/{checklistProgress.total}
                        </span>
                        <span className="block text-[10px] font-bold text-[#B8C4D0] uppercase tracking-widest">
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

                  <div className="w-full max-w-full bg-white rounded-2xl shadow-xs border border-[#B8C4D0] divide-y divide-slate-100 overflow-hidden">
                    {checklistItems.map((item) => {
                      const isChecked = item.autoDone || Boolean(completedTasks[item.id]);
                      return (
                        <div 
                          key={item.id} 
                          onClick={() => !item.autoDone && toggleChecklistTask(item.id)}
                          className={`p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
                            item.autoDone ? 'bg-slate-50/70' : 'hover:bg-slate-50 cursor-pointer'
                          }`}
                        >
                          <div className="flex items-start gap-3.5 sm:gap-4 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (!item.autoDone) toggleChecklistTask(item.id);
                              }}
                              className={`mt-0.5 shrink-0 transition-transform ${
                                isChecked ? 'text-[#007A99]' : 'text-slate-300 hover:text-[#007A99]'
                              }`}
                            >
                              {isChecked ? <CheckSquare size={24} /> : <Square size={24} />}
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
                              className="min-h-[44px] w-full sm:w-auto self-stretch sm:self-center shrink-0 bg-[#0A192F] hover:bg-[#132F4C] text-white text-[11px] sm:text-[10px] font-bold uppercase tracking-wider px-4 py-2.5 rounded-xl transition-colors text-center focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
                            >
                              {item.actionLabel}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              {/* TAB 5: GRAPHIC STUDIO */}
              {athleteTab === 'graphics' && (
                <div className="w-full max-w-full min-w-0 animate-in fade-in">
                  <GraphicStudio player={activeAthlete} colleges={COLLEGES_DB} />
                </div>
              )}
            </>
          )}
        </div>
      )}

      <CoachEmailModal
        college={emailModalCollege}
        athlete={activeAthlete}
        onClose={() => setEmailModalCollege(null)}
      />

      <TutorialModal
        isOpen={isTutorialOpen}
        onClose={handleCloseTutorial}
        role={tutorialRole}
        onActivateTab={viewMode === 'athlete' ? setAthleteTab : undefined}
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