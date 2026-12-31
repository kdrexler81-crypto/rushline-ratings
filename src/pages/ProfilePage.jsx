// src/pages/ProfilePage.jsx
import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import { doc, getDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import {
  ArrowLeft, MapPin, GraduationCap, Trophy, Activity, Lock,
  ExternalLink, PlayCircle, BookOpen, Shield, Zap, Users,
  Calendar, Mail, MessageSquare, Sparkles, FileText, Eye, EyeOff, Target,
  Edit3, Save, Check, Upload, X, Loader2, Trash2, Camera, Video, Share2,
  BarChart3, Award
} from 'lucide-react';
import { AwardsSection } from '../components/AwardsSection';
import { SeasonStatsSection } from '../components/SeasonStatsSection';
import { AthleteSubmittedMetricsSection, hasVisibleSelfReportedMetrics } from '../components/AthleteSubmittedMetricsSection';
import { VerificationBadge } from '../components/VerificationBadge';
import {
  InfoTooltip,
  RUSHLINE_SCORE_TOOLTIP,
  MAX_SPEED_TOOLTIP,
  UNTESTED_METRICS_PROMPT,
} from '../components/InfoTooltip';
import { AthleteAvatar } from '../components/AthleteAvatar';
import { RushLineWordmark } from '../components/BrandMark';
import { DeleteAccountModal } from '../components/DeleteAccountModal';
import { RequestProfileClaimModal } from '../components/RequestProfileClaimModal';
import { getPlayerProfileUrl } from '../config/site';
import { useApp } from '../context/AppContext';
import { calculateDNAScore, getGradeFromGradYear, isMiddleSchool } from '../utils/dnaScore';
import { calculateSelfReportedDNAScore } from '../utils/selfReportedMetrics';
import {
  getResolvedRushLineScore,
  resolveAthleteRatingForDisplay,
  getPositiveTierLabel,
} from '../utils/ratingBenchmarks';
import {
  resolvePublicScoreVisibility,
  getHiddenPublicScoreLabel,
} from '../utils/scoreVisibility';
import { getBestEverMetrics } from '../utils/bestMetrics';
import { SpotlightBadge } from '../components/SpotlightBadge';
import {
  isAthleteVerified,
  isPreviewEntryVerified,
  getVerifiedEventAttribution,
} from '../config/verification';
import { safeHttpUrl } from '../utils/safeUrl';
import { getHighlightEmbed, normalizeHighlightUrlForSave } from '../utils/highlightEmbed';
import { HighlightLinkHelp } from '../components/HighlightLinkHelp';

const EXCLUDED_LDRILL_DATES = new Set(['2026-10-17', '10/17/2026', '10/17/26']);
const isExcludedLDrillDate = (dateVal) =>
  Boolean(dateVal && EXCLUDED_LDRILL_DATES.has(String(dateVal).trim()));

const ensureHttps = (url = '') => {
  const clean = String(url || '').trim();
  if (!clean) return null;
  if (/^\s*(javascript|data|vbscript):/i.test(clean)) return null;
  return safeHttpUrl(/^https?:\/\//i.test(clean) ? clean : `https://${clean}`);
};

const formatSocialUrl = (platform, value) => {
  if (!value) return null;
  const clean = String(value).trim();
  if (!clean || /^\s*(javascript|data|vbscript):/i.test(clean)) return null;
  if (/^https?:\/\//i.test(clean)) return safeHttpUrl(clean);
  const handle = clean.replace(/^@/, '');
  if (platform === 'twitter') return safeHttpUrl(`https://x.com/${handle}`);
  if (platform === 'instagram') return safeHttpUrl(`https://instagram.com/${handle}`);
  if (platform === 'tiktok') return safeHttpUrl(`https://tiktok.com/@${handle}`);
  if (platform === 'youtube') return safeHttpUrl(`https://youtube.com/@${handle}`);
  return safeHttpUrl(`https://${clean}`);
};

const getInstagramReelEmbeds = (reelsInput = '', fallbackInstagram = '') => {
  const candidates = [];

  if (typeof reelsInput === 'string' && reelsInput.trim()) {
    const trimmed = reelsInput.trim();
    const iframeMatches = Array.from(trimmed.matchAll(/<iframe\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi));
    for (const match of iframeMatches) {
      if (match[1]) candidates.push(match[1].replace(/&amp;/gi, '&').trim());
    }
    const stripped = trimmed.replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>|<iframe\b[^>]*>/gi, ' ');
    for (const token of stripped.split(/[\s,]+/)) {
      const clean = token.trim();
      if (clean) candidates.push(clean);
    }
  } else if (typeof fallbackInstagram === 'string' && /instagram\.com\/(?:reel|reels|p)\//i.test(fallbackInstagram)) {
    for (const token of fallbackInstagram.split(/[\s,]+/)) {
      const clean = token.trim();
      if (clean) candidates.push(clean);
    }
  }

  const seen = new Set();
  const embeds = [];
  for (const raw of candidates) {
    const embed = getHighlightEmbed(raw);
    if (!embed || embed.platform !== 'instagram') continue;
    const dedupeKey = embed.embedUrl || embed.externalUrl;
    if (!dedupeKey || seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    embeds.push({
      ...embed,
      key: dedupeKey,
    });
    if (embeds.length >= 3) break;
  }
  return embeds;
};

const US_STATES = new Set([
  'AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD',
  'MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC',
  'SD','TN','TX','UT','VT','VA','WA','WV','WI','WY','DC'
]);

const parsePastedProfileText = (rawText) => {
  if (!rawText || !rawText.trim()) return { fields: {}, foundLabels: [] };

  const text = rawText.replace(/\r/g, '');
  const fields = {};
  const foundLabels = [];

  const gradExplicit = text.match(/(?:class\s+of|grad(?:uation)?(?:\s+year)?|c\/o)\s*[:\-]?\s*['’]?(20[2-3]\d|[2-3]\d)['’]?/i);
  if (gradExplicit) {
    const yr = gradExplicit[1].length === 2 ? `20${gradExplicit[1]}` : gradExplicit[1];
    fields.gradYear = yr;
    foundLabels.push(`Grad Year (${yr})`);
  } else {
    const gradFallback = text.match(/\b(202[6-9]|203[0-5])\b/);
    if (gradFallback) {
      fields.gradYear = gradFallback[1];
      foundLabels.push(`Grad Year (${gradFallback[1]})`);
    }
  }

  const stateMatches = [...text.matchAll(/(?:,\s*|\()([A-Z]{2})(?:\)|\s|\.|,|$)/g)];
  for (const m of stateMatches) {
    if (US_STATES.has(m[1])) {
      fields.state = m[1];
      foundLabels.push(`State (${m[1]})`);
      break;
    }
  }

  const heightMatch =
    text.match(/\b([4-6])\s*['’]\s*(1[0-1]|[0-9])\s*["”]?/) ||
    text.match(/\b(?:height|ht)\s*[:\-]?\s*([4-6])[-']\s*(1[0-1]|[0-9])\b/i);
  if (heightMatch) {
    fields.height = `${heightMatch[1]}'${heightMatch[2]}"`;
    foundLabels.push(`Height (${fields.height})`);
  }

  const weightMatch =
    text.match(/\b([7-9]\d|1\d{2}|2[0-4]\d)\s*(?:lbs?\.?|pounds)\b/i) ||
    text.match(/\b(?:weight|wt)\s*[:\-]?\s*([7-9]\d|1\d{2}|2[0-4]\d)\b/i);
  if (weightMatch) {
    fields.weight = weightMatch[1];
    foundLabels.push(`Weight (${weightMatch[1]} lbs)`);
  }

  const gpaMatch =
    text.match(/\bgpa\s*(?:of|:|-)?\s*([2-5]\.\d{1,2})\b/i) ||
    text.match(/\b([2-5]\.\d{1,2})\s*gpa\b/i);
  if (gpaMatch) {
    fields.gpa = gpaMatch[1];
    foundLabels.push(`GPA (${gpaMatch[1]})`);
  }

  const satMatch = text.match(/\bsat\s*[:\-]?\s*(1[0-6]\d{2}|[89]\d{2})\b/i) || text.match(/\b(1[0-6]\d{2})\s*sat\b/i);
  const actMatch = text.match(/\bact\s*[:\-]?\s*([1-3]\d)\b/i) || text.match(/\b([1-3]\d)\s*act\b/i);
  if (satMatch) {
    fields.satAct = satMatch[1];
    foundLabels.push(`SAT (${satMatch[1]})`);
  } else if (actMatch) {
    fields.satAct = actMatch[1];
    foundLabels.push(`ACT (${actMatch[1]})`);
  }

  const posMap = {
    QB: 'QB', QUARTERBACK: 'QB',
    WR: 'WR', 'WIDE RECEIVER': 'WR', RECEIVER: 'WR',
    RB: 'RB', 'RUNNING BACK': 'RB',
    C: 'C', CENTER: 'C',
    DB: 'DB', FS: 'DB', SS: 'DB', CB: 'DB', S: 'DB', SAFETY: 'DB', CORNERBACK: 'DB',
    LB: 'LB', OLB: 'LB', MLB: 'LB', ILB: 'LB', LINEBACKER: 'LB',
    RUSH: 'RUSH', RUSHER: 'RUSHER', BLITZER: 'RUSHER',
    ATH: 'ATH', ATHLETE: 'ATH'
  };
  const posRegex = /\b(QB|WR|RB|DB|FS|SS|CB|LB|OLB|MLB|ILB|RUSH|RUSHER|ATH|Quarterback|Wide Receiver|Running Back|Linebacker|Cornerback|Safety)\b/gi;
  const detectedPositions = [];
  for (const m of text.matchAll(posRegex)) {
    const normalized = posMap[m[1].toUpperCase()];
    if (normalized && !detectedPositions.includes(normalized)) {
      detectedPositions.push(normalized);
    }
    if (detectedPositions.length >= 2) break;
  }
  if (detectedPositions[0]) {
    fields.primaryPos = detectedPositions[0];
    foundLabels.push(`Pos (${detectedPositions.join('/')})`);
  }
  if (detectedPositions[1]) fields.secondaryPos = detectedPositions[1];

  const hudlUrl = text.match(/https?:\/\/(?:www\.)?hudl\.com\/(?:video|profile)\/[^\s"'<>]+/i);
  const ytUrl = text.match(/https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)[^\s"'<>]+/i);
  if (hudlUrl) { fields.hudlLink = hudlUrl[0]; foundLabels.push('Hudl Link'); }
  else if (ytUrl) { fields.hudlLink = ytUrl[0]; foundLabels.push('YouTube Video'); }

  const igUrl = text.match(/https?:\/\/(?:www\.)?instagram\.com\/[^\s"'<>]+/i);
  if (igUrl) { fields.instagram = igUrl[0]; foundLabels.push('Instagram'); }

  const xUrl = text.match(/https?:\/\/(?:www\.)?(?:twitter\.com|x\.com)\/[^\s"'<>]+/i);
  if (xUrl) { fields.twitter = xUrl[0]; foundLabels.push('X/Twitter'); }

  const ttUrl = text.match(/https?:\/\/(?:www\.)?tiktok\.com\/[^\s"'<>]+/i);
  if (ttUrl) { fields.tiktok = ttUrl[0]; foundLabels.push('TikTok'); }

  return { fields, foundLabels };
};

const PROFILE_TABS = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'metrics', label: 'Metrics & Clinics', icon: Zap },
  { id: 'film', label: 'Film & Reels', icon: PlayCircle },
  { id: 'stats', label: 'In-Season Stats', icon: BarChart3 },
  { id: 'recruiting', label: 'Recruiting & Contact', icon: BookOpen },
];

const normalizePreviewPlayer = (entry, preview = null) => {
  if (!entry || typeof entry !== 'object') return null;
  const playerId = entry.playerId || entry.id;
  if (!playerId) return null;
  return {
    id: String(playerId),
    name: entry.displayName || entry.name || 'Athlete',
    primaryPos: entry.position || entry.primaryPos || 'ATH',
    gradYear: entry.gradYear ?? null,
    state: entry.state || '',
    avatar: entry.photoUrl || entry.avatar || '',
    dnaScore: entry.overallRating ?? entry.dnaScore ?? 0,
    isVerified: isPreviewEntryVerified(entry, preview),
    verifiedEvent: entry.verifiedEvent || null,
    spotlightHonor: entry.spotlightHonor || null,
    showPublicScore: true,
    _isSanitizedPreview: true,
    _previewRank: Number(entry.rank) || null,
  };
};

/**
 * Strips raw combine splits, drill sub-scores, scout notes, coach references,
 * and hidden numeric scores for logged-out visitors while keeping public profile
 * vitals (name, position, grad year, state, GPA, film, verified badge) intact.
 */
const sanitizePublicProfileDoc = (rawDoc, previewEntry = null) => {
  if (!rawDoc || typeof rawDoc !== 'object') return null;
  const rating = resolveAthleteRatingForDisplay(rawDoc);
  const effectiveScore =
    rating.score ?? (Number(rawDoc.dnaScore) > 0 ? Number(rawDoc.dnaScore) : 0);
  const publicScoreVisible = resolvePublicScoreVisibility(rawDoc, effectiveScore);

  const safeCombineEvent =
    rawDoc.combineEvent && typeof rawDoc.combineEvent === 'object'
      ? {
          name: rawDoc.combineEvent.name || '',
          location: rawDoc.combineEvent.location || '',
          date: rawDoc.combineEvent.date || '',
        }
      : null;

  return {
    id: String(rawDoc.id),
    name: rawDoc.name || 'Athlete',
    primaryPos: rawDoc.primaryPos || 'ATH',
    secondaryPos: rawDoc.secondaryPos || '',
    gradYear: rawDoc.gradYear ?? null,
    grade: rawDoc.grade ?? null,
    city: rawDoc.city || '',
    state: rawDoc.state || '',
    height: rawDoc.height || '',
    weight: rawDoc.weight || '',
    gpa: rawDoc.gpa || '',
    avatar: rawDoc.avatar || rawDoc.photo || rawDoc.photoUrl || '',
    dnaTeam: rawDoc.dnaTeam || '',
    externalClub: rawDoc.externalClub || rawDoc.thirdPartyClub || '',
    hudlLink: rawDoc.hudlLink || rawDoc.highlightUrl || rawDoc.videoUrl || rawDoc.filmLink || '',
    instagramReelsUrl: rawDoc.instagramReelsUrl || '',
    offers: Array.isArray(rawDoc.offers) ? rawDoc.offers : [],
    awards: Array.isArray(rawDoc.awards) ? rawDoc.awards : [],
    isVerified: isAthleteVerified(rawDoc),
    verifiedEvent: rawDoc.verifiedEvent || null,
    combineEvent: safeCombineEvent,
    combineLocation: rawDoc.combineLocation || '',
    combineDate: rawDoc.combineDate || '',
    spotlightHonor: rawDoc.spotlightHonor || null,
    isHidden: rawDoc.isHidden === true,
    profileHidden: rawDoc.profileHidden === true,
    showPublicScore: rawDoc.showPublicScore,
    dnaScore: publicScoreVisible ? effectiveScore : null,
    athleteUid: rawDoc.athleteUid ? true : null,
    guardianUid: rawDoc.guardianUid ? true : null,
    _isSanitizedPreview: true,
    _previewRank: publicScoreVisible && previewEntry?.rank ? Number(previewEntry.rank) : null,
  };
};

export const ProfilePage = ({
  onBack,
  embeddedPlayerId,
  isEmbedded = false,
  onOpenLogin,
  openEditSignal = 0,
}) => {
  const { id: paramId } = useParams();
  const id = embeddedPlayerId || paramId;
  const navigate = useNavigate();
  const location = useLocation();
  const {
    app,
    db,
    appId,
    isFirebaseActive,
    firebaseInitDone,
    authUser,
    authLoading,
    authRole,
    recruiterData,
    familyData,
    players,
    leaderboardPreview,
    leaderboardPreviewLoading,
    playerPiiById,
  } = useApp();

  const [player, setPlayer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('overview');
  const [isClaimModalOpen, setIsClaimModalOpen] = useState(false);
  const [forceBlurPreview, setForceBlurPreview] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Modal & Editor State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [deletingProfile, setDeletingProfile] = useState(false);
  const [editForm, setEditForm] = useState({});
  const [newOffer, setNewOffer] = useState({ school: '', division: 'NAIA', type: 'Offer', date: '' });

  // Quick Auto-Fill State
  const [showImportBar, setShowImportBar] = useState(false);
  const [importMode, setImportMode] = useState('url');
  const [importUrl, setImportUrl] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [importingProfile, setImportingProfile] = useState(false);
  const [importStatus, setImportStatus] = useState(null);

  useEffect(() => {
    let cancelled = false;

    const fetchPlayer = async () => {
      if (!id) {
        if (!cancelled) {
          setPlayer(null);
          setError('Athlete profile not found.');
          setLoading(false);
        }
        return;
      }

      // Logged-out visitor flow: read public non-PII profile doc and sanitize all combine splits & hidden scores
      if (!authUser && !isEmbedded) {
        if (authLoading) {
          return;
        }
        const routePreview = location.state?.previewPlayer;
        const routeMatches =
          routePreview && String(routePreview.playerId || routePreview.id) === String(id);
        const previewPool = Array.isArray(leaderboardPreview?.topPerformers)
          ? leaderboardPreview.topPerformers
          : Array.isArray(leaderboardPreview?.topFive)
          ? leaderboardPreview.topFive
          : [];
        const previewEntry =
          previewPool.find((e) => String(e.playerId) === String(id)) || null;

        if (isFirebaseActive && db && appId) {
          try {
            const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'players', String(id));
            const docSnap = await getDoc(docRef);
            if (cancelled) return;
            if (docSnap.exists()) {
              setPlayer(
                sanitizePublicProfileDoc({ id: docSnap.id, ...docSnap.data() }, previewEntry)
              );
              setError('');
              setLoading(false);
              return;
            }
          } catch (err) {
            console.error('Public profile load error:', err?.code, err?.message, err);
          }
        }

        const resolved = normalizePreviewPlayer(
          routeMatches ? routePreview : previewEntry,
          leaderboardPreview
        );

        if (resolved) {
          if (!cancelled) {
            setPlayer(resolved);
            setError('');
            setLoading(false);
          }
          return;
        }

        if (!firebaseInitDone || leaderboardPreviewLoading) {
          return;
        }

        if (!cancelled) {
          setPlayer(null);
          setError('SIGN_IN_REQUIRED');
          setLoading(false);
        }
        return;
      }

      const cached = players?.find((p) => String(p.id) === String(id));
      if (cached) {
        if (!cancelled) {
          setPlayer(cached);
          setError('');
          setLoading(false);
        }
      }

      if (!isFirebaseActive || !db || !appId) {
        // Wait for Firebase initialization to finish before reporting offline
        if (!firebaseInitDone) return;
        if (!cached && !cancelled) {
          setError('Database offline and player not found in local cache.');
          setLoading(false);
        }
        return;
      }

      if (!cached && !cancelled) {
        setError('');
        setLoading(true);
      }

      try {
        const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'players', String(id));
        const docSnap = await getDoc(docRef);
        if (cancelled) return;
        if (docSnap.exists()) {
          setPlayer({ id: docSnap.id, ...docSnap.data() });
          setError('');
        } else if (!cached) {
          setPlayer(null);
          setError('Athlete profile not found.');
        }
      } catch (err) {
        console.error('Failed to load athlete profile from Firestore:', err?.code, err?.message, err);
        if (!cached && !cancelled) {
          setError('Error loading profile: ' + (err?.message || 'Unable to fetch athlete profile.'));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    fetchPlayer();
    return () => {
      cancelled = true;
    };
  }, [
    id,
    db,
    appId,
    isFirebaseActive,
    firebaseInitDone,
    authUser,
    authLoading,
    isEmbedded,
    players,
    leaderboardPreview,
    leaderboardPreviewLoading,
    location.state,
  ]);

  // Auto-calculated National & State Ranks (within HS or MS division; uses sanitized preview rank when logged out)
  const { nationalRank, stateRank, divisionCount, stateCount } = useMemo(() => {
    if (player?._isSanitizedPreview) {
      return {
        nationalRank: player._previewRank || null,
        stateRank: null,
        divisionCount: Number(leaderboardPreview?.totalActive) || 0,
        stateCount: 0,
      };
    }
    if (!player || !Array.isArray(players) || players.length === 0) {
      return { nationalRank: null, stateRank: null, divisionCount: 0, stateCount: 0 };
    }
    const targetIsMS = isMiddleSchool(player);
    const divRoster = players
      .filter((p) => p.isHidden !== true && isMiddleSchool(p) === targetIsMS && (getResolvedRushLineScore(p) ?? 0) > 0)
      .sort((a, b) => {
        const diff = (getResolvedRushLineScore(b) ?? 0) - (getResolvedRushLineScore(a) ?? 0);
        if (diff !== 0) return diff;
        const verifiedDiff = (isAthleteVerified(b) ? 1 : 0) - (isAthleteVerified(a) ? 1 : 0);
        if (verifiedDiff !== 0) return verifiedDiff;
        return (a.name || '').localeCompare(b.name || '');
      });

    const natIdx = divRoster.findIndex((p) => String(p.id) === String(player.id));
    const stRoster = player.state
      ? divRoster.filter((p) => (p.state || '').toUpperCase() === player.state.toUpperCase())
      : [];
    const stIdx = stRoster.findIndex((p) => String(p.id) === String(player.id));

    return {
      nationalRank: natIdx >= 0 ? natIdx + 1 : null,
      stateRank: stIdx >= 0 ? stIdx + 1 : null,
      divisionCount: divRoster.length,
      stateCount: stRoster.length,
    };
  }, [player, players, leaderboardPreview]);

  const handleCopyProfileLink = async () => {
    const targetId = player?.id || id;
    if (!targetId) return;
    const url = getPlayerProfileUrl(targetId);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = url;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const hasValidRole = ['admin', 'recruiter', 'scout', 'parent', 'athlete'].includes(authRole);
  const isLocked = !hasValidRole || forceBlurPreview;

  const currentUid = authUser?.uid || familyData?.uid || null;
  const playerPii = player?.id ? (playerPiiById?.[player.id] || null) : null;
  const isOwner = Boolean(
    player && (
      (currentUid && (
        player.ownerUid === currentUid ||
        player.athleteUid === currentUid ||
        player.guardianUid === currentUid ||
        (Array.isArray(player.guardianUids) && player.guardianUids.includes(currentUid))
      )) ||
      (familyData?.athleteId && String(familyData.athleteId) === String(player.id)) ||
      ((authRole === 'parent' || authRole === 'athlete') && Boolean(playerPii))
    )
  );
  const isApprovedRecruiter = Boolean(
    (authRole === 'recruiter' || authRole === 'scout') &&
      recruiterData?.approved === true
  );
  const isPrivilegedCoachOrAdmin = authRole === 'admin' || isApprovedRecruiter;
  const canAlwaysViewScore =
    !forceBlurPreview && (isEmbedded || isOwner || isPrivilegedCoachOrAdmin);
  const canCustomize = authRole === 'admin' || ((authRole === 'parent' || authRole === 'athlete') && isOwner);
  const canEditSelfMetrics = Boolean(!isLocked && (authRole === 'parent' || authRole === 'athlete') && isOwner);
  const canViewHidden = isEmbedded || authRole === 'admin' || ((authRole === 'parent' || authRole === 'athlete') && isOwner);

  const buildEditFormState = (overrides = {}) => ({
    name: player?.name || '',
    avatar: player?.avatar || player?.photo || '',
    primaryPos: player?.primaryPos || 'WR',
    secondaryPos: player?.secondaryPos || '',
    gradYear: player?.gradYear || '',
    state: player?.state || '',
    height: player?.height || player?.metrics?.height || '',
    weight: player?.weight || player?.metrics?.weight || '',
    externalClub: player?.externalClub || player?.thirdPartyClub || '',
    gpa: player?.gpa || '',
    satAct: player?.satAct || player?.sat || '',
    twitter: player?.twitter || player?.social || '',
    instagram: player?.instagram || '',
    youtube: player?.youtube || '',
    tiktok: player?.tiktok || '',
    hudlLink: player?.hudlLink || player?.highlightUrl || '',
    hudlProfileUrl: player?.hudlProfileUrl || '',
    maxPrepsUrl: player?.maxPrepsUrl || '',
    ncsaUrl: player?.ncsaUrl || '',
    instagramReelsUrl: player?.instagramReelsUrl || '',
    offers: Array.isArray(player?.offers) ? player.offers : [],
    coachReferences: {
      hsName: player?.coachReferences?.hsName || '',
      hsEmail: player?.coachReferences?.hsEmail || '',
      hsPhone: player?.coachReferences?.hsPhone || '',
      clubName: player?.coachReferences?.clubName || '',
      clubEmail: player?.coachReferences?.clubEmail || '',
      clubPhone: player?.coachReferences?.clubPhone || '',
    },
    ...overrides,
  });

  useEffect(() => {
    if (openEditSignal > 0 && player && canCustomize) {
      setEditForm(buildEditFormState());
      setImportStatus(null);
      setIsEditModalOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openEditSignal]);

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center">
        <div className="animate-spin w-10 h-10 border-2 border-[#007A99] border-t-transparent rounded-full" />
      </div>
    );
  }

  if (error || !player) {
    const isAuthGate = error === 'SIGN_IN_REQUIRED';
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center p-4">
        <div className="bg-slate-50 p-8 rounded-2xl border border-slate-200 text-center max-w-md w-full space-y-4">
          <div className="w-12 h-12 rounded-xl bg-slate-100 border border-[#B8C4D0] text-[#007A99] flex items-center justify-center mx-auto">
            {isAuthGate ? <Lock size={22} /> : <Activity size={24} className="text-slate-400" />}
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            {isAuthGate ? 'Sign In to View Full Athlete Profile' : 'Profile Unavailable'}
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            {isAuthGate
              ? 'Create a free family, athlete, or .edu college coach account to view full athlete profiles and verified combine splits.'
              : error || 'This profile may have been removed.'}
          </p>
          {isAuthGate && onOpenLogin ? (
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onOpenLogin('athlete_signup', { returnTo: location.pathname })}
                className="flex-1 bg-[#0A192F] hover:bg-[#132F4C] text-white font-bold py-3 px-4 rounded-xl uppercase tracking-wider text-xs transition-colors"
              >
                Create Free Account
              </button>
              <button
                type="button"
                onClick={() => onOpenLogin('athlete_login', { returnTo: location.pathname })}
                className="flex-1 bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold py-3 px-4 rounded-xl uppercase tracking-wider text-xs transition-colors"
              >
                Sign In
              </button>
            </div>
          ) : null}
          <button
            type="button"
            onClick={() => (onBack ? onBack() : navigate('/'))}
            className="bg-slate-900 hover:bg-[#132F4C] text-white font-bold py-3 px-6 rounded-xl uppercase tracking-wider text-xs w-full transition-colors"
          >
            Back to Leaderboard
          </button>
          {isAuthGate && id && (
            <button
              type="button"
              data-testid="open-request-claim-btn"
              onClick={() => setIsClaimModalOpen(true)}
              className="w-full py-2.5 text-xs font-bold text-[#007A99] hover:text-[#0A192F] hover:underline transition-colors cursor-pointer"
            >
              Is this your profile? Claim it
            </button>
          )}
        </div>
        <RequestProfileClaimModal
          isOpen={isClaimModalOpen}
          onClose={() => setIsClaimModalOpen(false)}
          playerId={id || ''}
        />
      </div>
    );
  }

  if (player.isHidden === true && !canViewHidden) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center p-4">
        <div className="bg-slate-50 p-8 rounded-2xl border border-slate-200 text-center max-w-md w-full shadow-xs">
          <EyeOff size={40} className="mx-auto text-slate-400 mb-4" />
          <h2 className="text-xl font-bold text-slate-900 mb-2">This profile is currently unavailable</h2>
          <p className="text-sm text-slate-500 mb-6">
            This athlete profile is not currently listed in public or recruiter directories.
          </p>
          <button
            onClick={() => (onBack ? onBack() : navigate('/'))}
            className="bg-slate-900 hover:bg-[#132F4C] text-white font-bold py-3 px-6 rounded-xl uppercase tracking-wider text-xs w-full transition-colors"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  const athleteGrade = player.grade ? Number(player.grade) : getGradeFromGradYear(player.gradYear);
  const isMS = athleteGrade <= 8;
  const resolvedHeaderRating = resolveAthleteRatingForDisplay(player);
  const tierLabel =
    resolvedHeaderRating.tier ||
    getPositiveTierLabel(resolvedHeaderRating.score ?? player.dnaScore) ||
    'Developing';
  const committedOffer = Array.isArray(player.offers)
    ? player.offers.find((o) => String(o?.type || '').toLowerCase() === 'committed')
    : null;

  const openEditModal = () => {
    setEditForm(buildEditFormState());
    setImportStatus(null);
    setIsEditModalOpen(true);
  };

  const handleImportFromLink = async (openModalAfter = false) => {
    if (!importUrl.trim()) return;
    setImportingProfile(true);
    setImportStatus(null);
    try {
      const importFn = httpsCallable(getFunctions(app), 'importExternalProfile');
      const { data } = await importFn({ url: importUrl.trim() });
      const found = { ...(data?.imported || {}) };
      if ((player?.name || editForm?.name || '').trim()) delete found.name;
      const keys = Object.keys(found);

      if (keys.length === 0) {
        setImportStatus({
          type: 'error',
          text: 'Could not read public profile data from that link. Switch to "Paste Profile Text (Ctrl+A)".',
        });
      } else {
        if (openModalAfter && !isEditModalOpen) {
          setEditForm(buildEditFormState(found));
          setIsEditModalOpen(true);
        } else {
          setEditForm((prev) => ({ ...prev, ...found }));
        }
        setImportStatus({
          type: 'success',
          text: `Auto-filled: ${keys.join(', ')}. Review and click Save Updates.`,
        });
        setImportUrl('');
      }
    } catch (err) {
      setImportStatus({ type: 'error', text: err.message || 'Failed to import link.' });
    } finally {
      setImportingProfile(false);
    }
  };

  const handleParsePastedText = (openModalAfter = false) => {
    if (!pastedText.trim()) return;
    const { fields, foundLabels } = parsePastedProfileText(pastedText);
    if (foundLabels.length === 0) {
      setImportStatus({
        type: 'error',
        text: 'Could not detect profile info. Copy the Hudl or MaxPreps Bio page (Ctrl+A, Ctrl+C) and paste again.',
      });
      return;
    }
    const baseForm = openModalAfter && !isEditModalOpen ? buildEditFormState() : editForm;
    setEditForm({ ...baseForm, ...fields });
    if (openModalAfter && !isEditModalOpen) setIsEditModalOpen(true);
    setImportStatus({
      type: 'success',
      text: `Parsed: ${foundLabels.join(', ')}. Review and click Save Updates.`,
    });
    setPastedText('');
  };

  const handleAvatarUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_SIZE = 320;
        let width = img.width;
        let height = img.height;
        if (width > height && width > MAX_SIZE) {
          height *= MAX_SIZE / width;
          width = MAX_SIZE;
        } else if (height > MAX_SIZE) {
          width *= MAX_SIZE / height;
          height = MAX_SIZE;
        }
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        setEditForm((prev) => ({ ...prev, avatar: canvas.toDataURL('image/jpeg', 0.82) }));
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  };

  const handleSaveCustomProfile = async (e) => {
    e.preventDefault();
    if (!db || !player?.id) return;
    setSavingProfile(true);
    try {
      const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'players', player.id);
      const candidateFields = {
        name: editForm.name.trim(),
        avatar: editForm.avatar,
        primaryPos: editForm.primaryPos,
        secondaryPos: editForm.secondaryPos,
        gradYear: Number(editForm.gradYear) || editForm.gradYear,
        state: editForm.state.toUpperCase(),
        height: (editForm.height || '').trim(),
        weight:
          editForm.weight !== '' && editForm.weight !== undefined
            ? Number(editForm.weight) || String(editForm.weight).trim()
            : '',
        externalClub: editForm.externalClub,
        gpa: editForm.gpa,
        satAct: editForm.satAct,
        sat: editForm.satAct,
        twitter: (editForm.twitter || '').trim(),
        instagram: (editForm.instagram || '').trim(),
        youtube: (editForm.youtube || '').trim(),
        tiktok: (editForm.tiktok || '').trim(),
        hudlLink: normalizeHighlightUrlForSave(editForm.hudlLink),
        hudlProfileUrl: (editForm.hudlProfileUrl || '').trim(),
        maxPrepsUrl: (editForm.maxPrepsUrl || '').trim(),
        ncsaUrl: (editForm.ncsaUrl || '').trim(),
        instagramReelsUrl: (editForm.instagramReelsUrl || '').trim(),
        offers: Array.isArray(editForm.offers) ? editForm.offers : [],
        coachReferences: {
          hsName: (editForm.coachReferences?.hsName || '').trim(),
          hsEmail: (editForm.coachReferences?.hsEmail || '').trim(),
          hsPhone: (editForm.coachReferences?.hsPhone || '').trim(),
          clubName: (editForm.coachReferences?.clubName || '').trim(),
          clubEmail: (editForm.coachReferences?.clubEmail || '').trim(),
          clubPhone: (editForm.coachReferences?.clubPhone || '').trim(),
        },
      };

      // Patch only modified editable fields so self-service saves never bloat docs with
      // untouched empty fields or include server-protected rating fields.
      const baseline = buildEditFormState();
      const updatedFields = {};
      for (const [key, nextVal] of Object.entries(candidateFields)) {
        const prevVal = key === 'sat' ? (player.sat ?? baseline.satAct) : (player[key] ?? baseline[key]);
        const isUnchanged =
          typeof nextVal === 'object' && nextVal !== null
            ? JSON.stringify(nextVal) === JSON.stringify(prevVal)
            : nextVal === prevVal;
        if (!isUnchanged) {
          updatedFields[key] = nextVal;
        }
      }
      updatedFields.updatedAt = Date.now();

      // Only admins may update server-protected rating fields; athlete/parent self-edits
      // must never include dnaScore, dnaTier, or divisionScale (protected by firestore.rules).
      if (authRole === 'admin') {
        const recalc = calculateDNAScore({
          player: {
            ...player,
            ...updatedFields,
          },
        });
        if (recalc.score > 0) {
          updatedFields.dnaScore = recalc.score;
          updatedFields.dnaTier = getPositiveTierLabel(recalc.score) || 'Developing';
          updatedFields.divisionScale = recalc.isMS ? `MS Grade ${recalc.grade}` : 'HS';
        }
      }

      await updateDoc(docRef, updatedFields);
      setPlayer((prev) => ({ ...prev, ...updatedFields }));
      setIsEditModalOpen(false);
    } catch (err) {
      alert('Failed to update profile: ' + err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDeleteAthleteProfile = () => {
    if (!db || !player?.id || deletingProfile) return;
    setIsDeleteModalOpen(true);
  };

  const executeDeleteAthleteProfile = async () => {
    if (!db || !player?.id) {
      throw new Error('Profile could not be located for deletion.');
    }
    setDeletingProfile(true);
    try {
      await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'players', player.id));
      try {
        localStorage.removeItem(`dna_checklist_${player.id}`);
      } catch {
        // Ignore storage restrictions
      }
      setIsDeleteModalOpen(false);
      setIsEditModalOpen(false);
      navigate('/', { replace: true });
    } finally {
      setDeletingProfile(false);
    }
  };

  const m = player.metrics || {};
  const sv = player.speedVerifications || {};
  const val = (key, altKey, suffix = '') => {
    const raw =
      m[key] !== undefined && m[key] !== ''
        ? m[key]
        : player[key] !== undefined && player[key] !== ''
        ? player[key]
        : m[altKey] !== undefined && m[altKey] !== ''
        ? m[altKey]
        : player[altKey] !== undefined && player[altKey] !== ''
        ? player[altKey]
        : null;
    if (raw === null || raw === undefined || raw === '') return 'N/A';
    const strVal = String(raw).trim();
    if (!suffix) return strVal;
    const cleanSuffix = suffix.trim().toLowerCase();
    if (strVal.toLowerCase().endsWith(cleanSuffix)) return strVal;
    return `${strVal}${suffix}`;
  };

  const verifyBadge = (key) => {
    if (sv[key] === 'laser') return 'Laser';
    if (sv[key] === 'stopwatch') return 'Hand';
    if (sv[key] === 'standard') return 'Verified';
    return null;
  };

  const highlightUrl = player.hudlLink || player.highlightUrl || player.videoUrl || player.filmLink || '';
  const highlightEmbed = getHighlightEmbed(highlightUrl);
  const safeHighlightHref = highlightEmbed?.externalUrl || safeHttpUrl(highlightUrl);
  const reelEmbeds = getInstagramReelEmbeds(player.instagramReelsUrl || '', player.instagram || '');
  const twitterHandle = player.twitter || player.social || '';
  const clinicHistory = Array.isArray(player.combineHistory)
    ? [...player.combineHistory].reverse()
    : [];

  // All-time best (PR) verified metrics across all recorded events + top-level fallback
  const bestMetrics = getBestEverMetrics(player);
  const displayLDrill = bestMetrics.lDrill || 'N/A';

  // For unverified athletes (or legacy docs saved with isVerified:true & zero verified metrics)
  // with self-reported metrics, compute hand-timed preview score without ever overriding an
  // official RushLine Verified athlete's verified dnaScore.
  const isVerifiedProfile = isAthleteVerified(player);
  const hasEffectiveVerifiedRating = resolvedHeaderRating.source === 'verified';
  const selfReportedScore =
    !isLocked && !hasEffectiveVerifiedRating ? calculateSelfReportedDNAScore(player) : null;
  const showUnverifiedHeaderScore = Boolean(
    !isLocked &&
      (resolvedHeaderRating.source === 'self_reported' ||
        (!hasEffectiveVerifiedRating && selfReportedScore?.isUnverifiedPreview))
  );
  const officialHeaderScore =
    resolvedHeaderRating.source === 'verified' ||
    resolvedHeaderRating.source === 'unverified_legacy'
      ? resolvedHeaderRating.score.toFixed(1)
      : bestMetrics.dnaScore ||
        (Number(player.dnaScore) > 0 ? Number(player.dnaScore).toFixed(1) : null);
  const hasAnyScore = Boolean(showUnverifiedHeaderScore || officialHeaderScore);
  const headerScoreDisplay = showUnverifiedHeaderScore
    ? selfReportedScore.score.toFixed(1)
    : officialHeaderScore || 'Ready';
  const positiveHeaderTier = showUnverifiedHeaderScore
    ? getPositiveTierLabel(selfReportedScore.score) || 'Developing'
    : tierLabel;
  const headerTierDisplay = hasAnyScore
    ? positiveHeaderTier
    : 'Attend a camp to verify';

  const effectiveScoreForVisibility =
    resolvedHeaderRating.score ??
    (showUnverifiedHeaderScore ? selfReportedScore?.score : null) ??
    (Number(player.dnaScore) > 0 ? Number(player.dnaScore) : 0);
  const isPublicScoreVisible = resolvePublicScoreVisibility(
    player,
    effectiveScoreForVisibility
  );
  const hidePublicScore = !canAlwaysViewScore && !isPublicScoreVisible;
  const showCoachHiddenNote =
    !forceBlurPreview && isPrivilegedCoachOrAdmin && !isPublicScoreVisible;
  const hiddenPublicScoreLabel = getHiddenPublicScoreLabel(player);

  const hasVerifiedClinicMetrics = Boolean(
    bestMetrics.sprint ||
      bestMetrics.shuttle ||
      (displayLDrill && displayLDrill !== 'N/A') ||
      bestMetrics.catching ||
      bestMetrics.throwing ||
      bestMetrics.flag ||
      bestMetrics.mph ||
      bestMetrics.broad ||
      bestMetrics.vertical ||
      bestMetrics.tenYd ||
      bestMetrics.twentyYd
  );
  const hasSelfReportedDisplayMetrics = hasVisibleSelfReportedMetrics(player);
  const hideEmptyVerifiedOverviewCard =
    !isLocked && !hasVerifiedClinicMetrics && hasSelfReportedDisplayMetrics;

  const latestClinicEntry = clinicHistory.length > 0 ? clinicHistory[0] : null;
  const verifiedClinicName = isVerifiedProfile
    ? String(
        player.combineEvent?.location ||
          player.combineEvent?.name ||
          player.combineLocation ||
          latestClinicEntry?.location ||
          latestClinicEntry?.event ||
          m.location ||
          ''
      ).trim()
    : '';
  const rawVerifiedClinicDate = isVerifiedProfile
    ? String(
        player.combineEvent?.date ||
          player.combineDate ||
          latestClinicEntry?.date ||
          m.date ||
          ''
      ).trim()
    : '';
  const formattedVerifiedClinicDate = (() => {
    if (!rawVerifiedClinicDate) return '';
    const parsed = new Date(rawVerifiedClinicDate);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      });
    }
    return rawVerifiedClinicDate;
  })();
  const hasRealVerificationRecord = Boolean(verifiedClinicName && formattedVerifiedClinicDate);
  const satActValue = String(player.satAct || player.sat || '').trim();
  const hasSatActScore = Boolean(satActValue && satActValue.toUpperCase() !== 'N/A');
  const showLatestVerificationCard = isLocked || hasRealVerificationRecord || hasSatActScore;

  const isScoutUser = (authRole === 'recruiter' || authRole === 'scout') && !isEmbedded;

  const hasSocialLinks = Boolean(
    twitterHandle || player.instagram || player.youtube || player.tiktok ||
    player.hudlProfileUrl || player.maxPrepsUrl || player.ncsaUrl || player.instagramReelsUrl
  );

  return (
    <div className={isEmbedded ? 'w-full max-w-full bg-white text-slate-900 pb-12 rounded-3xl border border-slate-200 overflow-hidden shadow-xs animate-in fade-in' : 'min-h-screen w-full max-w-full overflow-x-clip bg-slate-50/50 text-slate-900 pb-24 animate-in fade-in'}>
      {/* 1. COMPACT LIGHT-THEME PRO-SCOUT HEADER (PG-STYLE) */}
      <div className="bg-white border-b border-slate-200">
        {player.isHidden === true && !isEmbedded && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5">
            <div className="max-w-[1440px] mx-auto flex items-center gap-2 text-xs font-bold text-amber-900">
              <EyeOff size={14} className="text-amber-600 shrink-0" />
              <span>
                This profile is currently hidden from public leaderboards and college scout directories.
              </span>
            </div>
          </div>
        )}
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-5 pb-6">
          {/* Top Utility Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            {!isEmbedded ? (
              <button
                onClick={() => (onBack ? onBack() : navigate(-1))}
                className="flex items-center gap-1.5 text-slate-500 hover:text-slate-900 transition-colors text-xs font-bold uppercase tracking-wider"
              >
                <ArrowLeft size={14} /> Back to Directory
              </button>
            ) : (
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#007A99]">
                My Live Scouting Profile
              </span>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {isScoutUser && player?.id && (
                <button
                  type="button"
                  onClick={() => navigate(`/scout?tab=inbox&messageAthlete=${player.id}`)}
                  className="text-xs font-bold px-3.5 py-1.5 rounded-lg bg-[#0A192F] hover:bg-[#132F4C] text-white flex items-center gap-1.5 shadow-xs transition-colors"
                >
                  <MessageSquare size={13} /> Message Athlete
                </button>
              )}

              {hasValidRole && (
                <button
                  onClick={() => setForceBlurPreview(!forceBlurPreview)}
                  className={`text-xs font-bold px-3 py-1.5 rounded-lg border flex items-center gap-1.5 transition-colors ${
                    forceBlurPreview
                      ? 'bg-amber-400 text-slate-950 border-amber-400'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {forceBlurPreview ? <><Eye size={13} /> Exit Guest Preview</> : <><EyeOff size={13} /> Guest Preview</>}
                </button>
              )}
            </div>
          </div>

          {/* PRINT-ONLY RUSHLINE RATINGS HEADER */}
          <div className="hidden print:flex items-center justify-between pb-4 mb-4 border-b border-slate-300">
            <RushLineWordmark theme="light" size="md" showAttribution={true} />
            <span className="font-metric text-[11px] font-bold text-slate-600">
              {getPlayerProfileUrl(player?.id || id)}
            </span>
          </div>

          {/* MAIN PRO-SCOUT IDENTITY HEADER + FULL-WIDTH STAT GRID */}
          <div className="flex flex-col gap-6 min-w-0">
            {/* Row 1: Uncrushable Athlete Identity Block (Photo + Verified Shield + Bio + Vitals) */}
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 text-center sm:text-left min-w-0 w-full">
              <div className="flex items-center gap-3.5 shrink-0">
                <div className="relative shrink-0">
                  <AthleteAvatar
                    src={player.avatar || player.photo || player.photoUrl}
                    alt={player.name}
                    keepAltOnFallback={true}
                    sizeClass="w-24 h-24 sm:w-28 sm:h-28"
                    shapeClass="rounded-2xl"
                    paddingClass="p-2"
                    className="border-2 border-slate-200 shadow-xs"
                  />
                </div>
                {isAthleteVerified(player) && (
                  <VerificationBadge
                    player={player}
                    eventLabel={getVerifiedEventAttribution(player)}
                    size="md"
                    variant="shield"
                  />
                )}
              </div>

              <div className="min-w-0 flex-1 w-full">
                {(!isAthleteVerified(player) || isMS || committedOffer?.school || getVerifiedEventAttribution(player) || player.spotlightHonor) && (
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1.5">
                    {!isAthleteVerified(player) && (
                      <VerificationBadge
                        player={player}
                        size="md"
                      />
                    )}
                    {isAthleteVerified(player) && getVerifiedEventAttribution(player) && (
                      <span className="text-[11px] font-bold text-[#007A99] tracking-tight">
                        {getVerifiedEventAttribution(player)}
                      </span>
                    )}
                    {isMS && (
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#007A99] bg-slate-100 border border-[#B8C4D0] px-2 py-0.5 rounded-md">
                        Middle School • Grade {athleteGrade}
                      </span>
                    )}
                    {committedOffer?.school && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-white bg-emerald-600 border border-emerald-700 px-2.5 py-0.5 rounded-md shadow-2xs">
                        <GraduationCap size={11} /> Committed to {committedOffer.school}
                      </span>
                    )}
                    {player.spotlightHonor && (
                      <SpotlightBadge spotlightHonor={player.spotlightHonor} compact />
                    )}
                  </div>
                )}

                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[#0A192F] font-display uppercase [overflow-wrap:break-word] leading-[1.08]">
                  {player.name}
                </h1>

                {/* Compact Vitals Strip (PG Style) */}
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3.5 gap-y-2 mt-3 text-sm font-semibold text-[#475569]">
                  <span className="inline-flex items-center gap-1.5 text-[#0A192F] font-bold whitespace-nowrap">
                    <Trophy size={14} className="text-[#007A99] shrink-0" />
                    {player.primaryPos || 'ATH'}{player.secondaryPos ? ` / ${player.secondaryPos}` : ''}
                  </span>
                  <span className="text-slate-300" aria-hidden="true">|</span>
                  <span className="inline-flex items-center gap-1.5 font-metric tabular-nums whitespace-nowrap">
                    <GraduationCap size={14} className="text-slate-400 shrink-0" />
                    Class of {player.gradYear || 'N/A'}
                  </span>
                  <span className="text-slate-300" aria-hidden="true">|</span>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin size={14} className="text-emerald-600 shrink-0" />
                    {player.city ? `${player.city}, ` : ''}{player.state || 'N/A'}
                  </span>
                  {(player.height || player.weight) && (
                    <>
                      <span className="text-slate-300" aria-hidden="true">|</span>
                      <span className="font-metric tabular-nums whitespace-nowrap">
                        {player.height || '—'}{player.weight ? ` • ${player.weight} lbs` : ''}
                      </span>
                    </>
                  )}
                  {player.gpa && (
                    <>
                      <span className="text-slate-300" aria-hidden="true">|</span>
                      <span className="font-metric tabular-nums text-[#0A192F] font-bold whitespace-nowrap">GPA {player.gpa}</span>
                    </>
                  )}
                </div>

                {(player.dnaTeam && player.dnaTeam !== 'None') || player.externalClub ? (
                  <p className="text-xs font-semibold text-[#475569] mt-2">
                    Club: <span className="text-[#0A192F]">{[player.dnaTeam !== 'None' ? player.dnaTeam : null, player.externalClub].filter(Boolean).join(' • ')}</span>
                  </p>
                ) : null}
              </div>
            </div>

            {/* Row 2: Full-Width 3-Column Stat Grid (or Private Baseline Status Card) */}
            {hidePublicScore ? (
              <div
                data-testid="profile-public-score-hidden-badge"
                className="w-full bg-[#F8FAFC] border border-slate-200/80 rounded-2xl px-5 py-4 text-center sm:text-left shadow-xs"
              >
                <span className="block text-[11px] font-bold uppercase tracking-wider text-[#007A99]">
                  {isVerifiedProfile ? 'Verification Status' : 'Profile Status'}
                </span>
                <p className="text-base font-extrabold text-[#0A192F] leading-snug mt-1">
                  {hiddenPublicScoreLabel}
                </p>
                {isVerifiedProfile && getVerifiedEventAttribution(player) && (
                  <p className="text-xs font-semibold text-[#007A99] mt-1">
                    {getVerifiedEventAttribution(player)}
                  </p>
                )}
                <p className="text-xs font-medium text-[#475569] mt-1.5 leading-relaxed">
                  Verified college coaches can view full combine results in the Scout Portal.
                </p>
              </div>
            ) : (
            <div
              data-testid="profile-score-summary-grid"
              className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 w-full min-w-0"
            >
              {/* RushLine Score Box */}
              <div
                data-testid="profile-header-score-box"
                className="bg-[#0A192F] border border-slate-700/60 rounded-2xl px-4 sm:px-5 py-4 text-center min-w-0 flex flex-col items-center justify-center shadow-xs"
              >
                <span
                  data-testid="profile-header-score-label"
                  className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-[#B8C4D0] uppercase tracking-wide"
                >
                  <span>{isMS ? `MS Grade ${athleteGrade}` : 'RushLine Score'}</span>
                  <InfoTooltip
                    text={RUSHLINE_SCORE_TOOLTIP}
                    label="What is RushLine Score?"
                    tone="dark"
                    align="center"
                    testId="tooltip-rushline-score"
                  />
                </span>
                <span
                  data-testid="profile-header-score-value"
                  className={`block font-bold text-[#00E5FF] font-metric tabular-nums leading-tight mt-1 ${
                    hasAnyScore ? 'text-3xl sm:text-4xl' : 'text-xl sm:text-2xl'
                  }`}
                >
                  {headerScoreDisplay}
                </span>
                {(showUnverifiedHeaderScore || showCoachHiddenNote) && (
                  <div
                    data-testid="profile-header-score-badges"
                    className="flex flex-wrap items-center justify-center gap-1.5 mt-2 max-w-full"
                  >
                    {showUnverifiedHeaderScore && (
                      <span
                        data-testid="profile-header-unverified-score-badge"
                        className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#132F4C] border border-[#B8C4D0]/40 text-[10px] font-extrabold uppercase tracking-wider text-[#B8C4D0] leading-tight"
                        title="Unverified / Athlete Submitted score with hand-timed adjustments applied"
                      >
                        Unverified &bull; Hand-Timed
                      </span>
                    )}
                    {showCoachHiddenNote && (
                      <span
                        data-testid="coach-only-hidden-score-note"
                        className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#132F4C] border border-[#00E5FF]/40 text-[10px] font-bold uppercase tracking-wider text-[#00E5FF] leading-tight"
                        title="This athlete has public score display toggled off. Approved college coaches always see the full score."
                      >
                        Coach View &bull; Public Score Off
                      </span>
                    )}
                  </div>
                )}
                <span
                  data-testid="profile-header-tier-label"
                  className="block text-xs font-semibold text-[#B8C4D0] mx-auto mt-1.5 leading-snug"
                  title={headerTierDisplay}
                >
                  {headerTierDisplay}
                </span>
              </div>

              {/* National / Division Rank Box */}
              <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl px-4 sm:px-5 py-4 text-center min-w-0 flex flex-col items-center justify-center">
                <span
                  data-testid="profile-national-rank-label"
                  className="block text-[11px] font-bold text-[#475569] uppercase tracking-wide"
                >
                  {isMS ? 'MS National' : 'National Rank'}
                </span>
                <span className="block text-3xl sm:text-4xl font-bold text-[#0A192F] font-metric tabular-nums leading-tight mt-1">
                  {nationalRank ? `#${nationalRank}` : '—'}
                </span>
                <span className="block text-xs font-semibold text-[#475569] font-metric tabular-nums mt-1">
                  {divisionCount > 0 ? `of ${divisionCount}` : 'Unranked'}
                </span>
              </div>

              {/* State Rank Box */}
              <div className="bg-[#F8FAFC] border border-slate-200/80 rounded-2xl px-4 sm:px-5 py-4 text-center min-w-0 flex flex-col items-center justify-center">
                <span
                  data-testid="profile-state-rank-label"
                  className="block text-[11px] font-bold text-[#475569] uppercase tracking-wide"
                >
                  {player.state ? `${player.state} Rank` : 'State Rank'}
                </span>
                <span className="block text-3xl sm:text-4xl font-bold text-[#007A99] font-metric tabular-nums leading-tight mt-1">
                  {stateRank ? `#${stateRank}` : '—'}
                </span>
                <span className="block text-xs font-semibold text-[#475569] font-metric tabular-nums mt-1">
                  {stateCount > 0 ? `of ${stateCount}` : '—'}
                </span>
              </div>
            </div>
            )}
          </div>

          {/* PRIMARY PROFILE ACTION BAR (PROMINENT ABOVE-THE-FOLD CTAS) */}
          <div
            data-testid="profile-primary-action-bar"
            className="mt-5 pt-5 border-t border-slate-200/80 print:hidden"
          >
            {canCustomize ? (
              <div className="grid grid-cols-2 md:flex md:flex-wrap md:items-center gap-3">
                <button
                  type="button"
                  data-testid="profile-action-customize"
                  onClick={openEditModal}
                  className="col-span-2 w-full md:w-auto min-h-[48px] px-5 py-3 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-sm md:text-base font-bold inline-flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0A192F] focus-visible:ring-offset-2 whitespace-nowrap"
                >
                  <Edit3 size={18} className="shrink-0" aria-hidden="true" />
                  <span>Customize Profile</span>
                </button>

                <button
                  type="button"
                  data-testid="profile-action-autofill"
                  aria-expanded={showImportBar}
                  onClick={() => setShowImportBar((prev) => !prev)}
                  className={`w-full md:w-auto min-h-[48px] px-5 py-3 rounded-xl text-sm md:text-base font-bold inline-flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] focus-visible:ring-offset-2 whitespace-nowrap ${
                    showImportBar
                      ? 'bg-[#132F4C] text-[#00E5FF] ring-2 ring-[#00E5FF]'
                      : 'bg-[#0A192F] hover:bg-[#132F4C] text-white'
                  }`}
                >
                  <Sparkles size={18} className="shrink-0 text-[#00E5FF]" aria-hidden="true" />
                  <span>Auto-Fill</span>
                </button>

                <button
                  type="button"
                  data-testid="profile-action-share"
                  onClick={handleCopyProfileLink}
                  className={`w-full md:w-auto min-h-[48px] px-5 py-3 rounded-xl border-2 text-sm md:text-base font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] focus-visible:ring-offset-2 whitespace-nowrap ${
                    copiedLink
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white hover:bg-slate-50 text-[#0A192F] border-[#0A192F]'
                  }`}
                >
                  {copiedLink ? (
                    <>
                      <Check size={18} className="shrink-0" aria-hidden="true" />
                      <span>Link Copied!</span>
                    </>
                  ) : (
                    <>
                      <Share2 size={18} className="shrink-0" aria-hidden="true" />
                      <span>Share</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  data-testid="profile-action-share"
                  onClick={handleCopyProfileLink}
                  className={`w-full sm:w-auto min-h-[48px] px-5 py-3 rounded-xl border-2 text-sm md:text-base font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] focus-visible:ring-offset-2 whitespace-nowrap ${
                    copiedLink
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white hover:bg-slate-50 text-[#0A192F] border-[#0A192F]'
                  }`}
                >
                  {copiedLink ? (
                    <>
                      <Check size={18} className="shrink-0" aria-hidden="true" />
                      <span>Link Copied!</span>
                    </>
                  ) : (
                    <>
                      <Share2 size={18} className="shrink-0" aria-hidden="true" />
                      <span>Share</span>
                    </>
                  )}
                </button>

                {!isEmbedded &&
                  player?.id &&
                  !isOwner &&
                  authRole !== 'admin' &&
                  authRole !== 'recruiter' &&
                  authRole !== 'scout' &&
                  (!player.athleteUid || !player.guardianUid) && (
                    <button
                      type="button"
                      data-testid="open-request-claim-btn"
                      onClick={() => setIsClaimModalOpen(true)}
                      className="w-full sm:w-auto min-h-[48px] px-4 py-3 rounded-xl bg-slate-50 hover:bg-[#0A192F] hover:text-[#00E5FF] border border-slate-200 text-[#0A192F] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] whitespace-nowrap"
                    >
                      Is this your profile? Claim it
                    </button>
                  )}
              </div>
            )}
          </div>

          {/* Optional Quick Auto-Fill Drawer (opens directly below Action Bar) */}
          {canCustomize && showImportBar && (
            <div
              data-testid="profile-autofill-drawer"
              className="mt-4 bg-slate-50 border border-slate-200 rounded-xl p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#007A99] flex items-center gap-1.5">
                    <Sparkles size={13} /> Quick Auto-Fill
                  </span>
                  <div className="inline-flex bg-white p-0.5 rounded-lg border border-slate-200">
                    <button
                      type="button"
                      onClick={() => { setImportMode('url'); setImportStatus(null); }}
                      className={`min-h-[44px] sm:min-h-[36px] px-3 py-1 rounded-md text-[11px] sm:text-[10px] font-bold ${
                        importMode === 'url' ? 'bg-slate-900 text-white' : 'text-slate-500'
                      }`}
                    >
                      Paste Link
                    </button>
                    <button
                      type="button"
                      onClick={() => { setImportMode('text'); setImportStatus(null); }}
                      className={`min-h-[44px] sm:min-h-[36px] px-3 py-1 rounded-md text-[11px] sm:text-[10px] font-bold ${
                        importMode === 'text' ? 'bg-slate-900 text-white' : 'text-slate-500'
                      }`}
                    >
                      Paste Text (Ctrl+A)
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Close Quick Auto-Fill"
                  onClick={() => setShowImportBar(false)}
                  className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-800 hover:bg-slate-100"
                >
                  <X size={15} />
                </button>
              </div>

              {importMode === 'url' ? (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    placeholder="Paste public Hudl, MaxPreps, or social URL..."
                    value={importUrl}
                    onChange={(e) => setImportUrl(e.target.value)}
                    className="flex-1 min-h-[44px] sm:min-h-0 bg-white border border-slate-200 rounded-lg px-3.5 py-2 text-base sm:text-xs font-medium focus:outline-none focus:border-[#00E5FF]"
                  />
                  <button
                    type="button"
                    onClick={() => handleImportFromLink(true)}
                    disabled={importingProfile || !importUrl.trim()}
                    className="min-h-[44px] sm:min-h-[36px] bg-slate-900 hover:bg-[#132F4C] disabled:bg-slate-300 text-white text-xs font-bold uppercase tracking-wider px-4 py-2 rounded-lg flex items-center justify-center gap-1.5 shrink-0"
                  >
                    {importingProfile ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} Auto-Fill
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <textarea
                    rows={2}
                    placeholder="Paste copied Hudl or MaxPreps bio text here..."
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-lg px-3.5 py-2 text-base sm:text-xs font-medium focus:outline-none focus:border-[#00E5FF]"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleParsePastedText(true)}
                      disabled={!pastedText.trim()}
                      className="min-h-[44px] sm:min-h-[36px] bg-slate-900 hover:bg-[#132F4C] disabled:bg-slate-300 text-white text-xs font-bold uppercase tracking-wider px-4 py-2 rounded-lg flex items-center justify-center gap-1.5"
                    >
                      <Sparkles size={13} /> Parse &amp; Auto-Fill
                    </button>
                  </div>
                </div>
              )}
              {importStatus && !isEditModalOpen && (
                <p className={`mt-2 text-xs font-semibold ${importStatus.type === 'success' ? 'text-emerald-600' : 'text-amber-600'}`}>
                  {importStatus.text}
                </p>
              )}
            </div>
          )}
        </div>

        {/* STICKY HORIZONTAL PROFILE TAB BAR */}
        <div className="border-t border-[#132F4C] bg-[#0A192F] w-full max-w-full overflow-hidden">
          <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-6 flex items-center gap-1 overflow-x-auto no-scrollbar">
            {PROFILE_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-4 py-3.5 text-xs font-extrabold uppercase tracking-wider border-b-[3px] whitespace-nowrap shrink-0 transition-colors font-display ${
                    active
                      ? 'border-[#00E5FF] text-white bg-[#132F4C]'
                      : 'border-transparent text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50'
                  }`}
                >
                  <Icon size={14} className={active ? 'text-[#00E5FF]' : ''} /> {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 2. TABBED BODY CONTENT */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-8 space-y-8">
        {/* UNLOCKED COACH PREVIEW BANNER (For Guests on Overview or Film) */}
        {isLocked && (activeTab === 'overview' || activeTab === 'film') && (
          <div className="bg-white rounded-2xl p-6 md:p-8 border border-slate-200/80 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-4 border-b border-slate-200/80">
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.16em] text-[#007A99]">
                  <PlayCircle size={14} /> College Coach Preview
                </span>
                <h2 className="text-2xl font-bold text-[#0A192F] font-display uppercase mt-0.5">
                  Highlight Film &amp; Academic Snapshot
                </h2>
              </div>
              <span className="text-xs font-bold uppercase tracking-wider px-3.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                No Login Required to Watch Film
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7">
                <HighlightVideoBlock
                  embed={highlightEmbed}
                  fallbackUrl={safeHighlightHref}
                  playerName={player.name}
                />
              </div>

              <div className="lg:col-span-5 space-y-4">
                <div className="bg-slate-950 text-white rounded-2xl p-5 border border-slate-800 space-y-3">
                  <div className="flex items-center gap-2 text-emerald-400 text-[10px] font-extrabold uppercase tracking-wider">
                    <Shield size={13} /> Verified .EDU Coach Access
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Sign in with your <strong className="text-white">.edu college email</strong> to unlock laser-timed speed metrics, clinic history, full season stats, and guardian contact info.
                  </p>
                  <button
                    type="button"
                    onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                    className="w-full text-white font-extrabold py-3 rounded-xl uppercase tracking-wider text-xs hover:opacity-95 transition-opacity"
                    style={{ background: 'linear-gradient(135deg, #0A192F 0%, #132F4C 100%)' }}
                  >
                    Sign In to Unlock Full Report
                  </button>
                  {forceBlurPreview && (
                    <button
                      type="button"
                      onClick={() => setForceBlurPreview(false)}
                      className="text-xs font-bold text-amber-300 hover:underline block w-full text-center"
                    >
                      Exit Guest Preview Mode
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* PROTECTED TAB CONTENT WRAPPER */}
        <div className="relative">
          {isLocked && (
            <div className="absolute inset-0 z-30 flex flex-col items-center justify-start pt-16 bg-white/60 backdrop-blur-[5px] rounded-2xl">
              <div className="bg-white p-7 rounded-2xl text-center max-w-md border border-slate-200 shadow-xl mx-4 sticky top-28">
                <div className="w-12 h-12 bg-slate-100 border border-[#B8C4D0] text-[#007A99] rounded-xl flex items-center justify-center mx-auto mb-4">
                  <Lock size={22} />
                </div>
                <h3 className="text-xl font-extrabold text-slate-900 mb-2">
                  Verified Metrics &amp; Contact Locked
                </h3>
                <p className="text-xs text-slate-500 mb-5 leading-relaxed">
                  Laser-timed speed verifications, clinic history, and guardian contact emails are restricted to verified <strong className="text-slate-800">.EDU College Coaches, Parents, and Athletes</strong>.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onOpenLogin
                      ? onOpenLogin('athlete_signup', { returnTo: location.pathname })
                      : window.scrollTo({ top: 0, behavior: 'smooth' })
                  }
                  className="w-full text-white font-extrabold py-3 rounded-xl uppercase tracking-wider text-xs"
                  style={{ background: 'linear-gradient(135deg, #0A192F 0%, #132F4C 100%)' }}
                >
                  {onOpenLogin ? 'Create Free Account' : 'Sign In in Top Right Menu'}
                </button>
                {onOpenLogin && (
                  <button
                    type="button"
                    onClick={() => onOpenLogin('athlete_login', { returnTo: location.pathname })}
                    className="mt-2 w-full bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-extrabold py-2.5 rounded-xl uppercase tracking-wider text-xs transition-colors"
                  >
                    Sign In
                  </button>
                )}
              </div>
            </div>
          )}

          <div
            style={isLocked ? { filter: 'blur(10px)', WebkitFilter: 'blur(10px)' } : {}}
            className={`space-y-6 transition-all ${isLocked ? 'select-none pointer-events-none opacity-50' : ''}`}
          >
            {/* ================= TAB 1: OVERVIEW ================= */}
            {activeTab === 'overview' && (
              <>
                {/* 6-Tile PG-Style Top Verified Metrics Strip (hidden when unverified athlete leads with athlete-submitted metrics) */}
                {!hideEmptyVerifiedOverviewCard && (
                  <div
                    data-testid="top-verified-metrics-card"
                    className="w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-900 flex items-center gap-1.5 min-w-0">
                        <Zap size={14} className="text-[#007A99] shrink-0" /> Top Verified Clinic Metrics
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('metrics')}
                        className="text-[11px] font-bold text-[#007A99] hover:underline shrink-0"
                      >
                        View All &amp; Clinic History →
                      </button>
                    </div>
                    {!isLocked && !hasVerifiedClinicMetrics ? (
                      <div
                        data-testid="untested-combine-prompt"
                        className="rounded-xl bg-[#00E5FF]/10 border border-[#00E5FF] px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <p className="text-sm font-bold text-[#0A192F]">
                          {UNTESTED_METRICS_PROMPT}
                        </p>
                        <Link
                          to="/events"
                          className="min-h-[38px] px-4 py-2 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center shrink-0 transition-colors"
                        >
                          Find a Camp →
                        </Link>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                        <MetricTile label="40-Yd Dash" value={isLocked ? '5.42s' : (bestMetrics.sprint || '')} badge={bestMetrics.sprint ? verifyBadge('sprint') : null} highlight />
                        <MetricTile label="5-10-5 Shuttle" value={isLocked ? '4.81s' : (bestMetrics.shuttle || '')} badge={bestMetrics.shuttle ? verifyBadge('shuttle') : null} highlight />
                        <MetricTile label="L-Drill" value={isLocked ? '7.72s' : (displayLDrill === 'N/A' ? '' : displayLDrill)} badge={displayLDrill === 'N/A' ? null : verifyBadge('lDrill')} />
                        <MetricTile label="Catching %" value={isLocked ? '91%' : (bestMetrics.catching || '')} />
                        <MetricTile label="Flag Pull %" value={isLocked ? '85%' : (bestMetrics.flag || '')} />
                        <MetricTile
                          label="Max Speed (10m fly)"
                          value={isLocked ? '16.8 mph' : (bestMetrics.mph || '')}
                          badge={bestMetrics.mph ? verifyBadge('mph') : null}
                          tooltip={MAX_SPEED_TOOLTIP}
                          tooltipTestId="tooltip-max-speed"
                        />
                      </div>
                    )}
                  </div>
                )}

                {!isLocked && (
                  <AthleteSubmittedMetricsSection
                    player={player}
                    db={db}
                    appId={appId}
                    canEdit={canEditSelfMetrics}
                    hideNumericScore={hidePublicScore}
                    showVerifiedCtaFooter={!hasVerifiedClinicMetrics}
                    onSaved={(nextMetrics) =>
                      setPlayer((prev) => (prev ? { ...prev, selfReportedMetrics: nextMetrics } : prev))
                    }
                  />
                )}

                {/* 2-Column PG Overview Body */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  {/* Left 8 Cols: Scouting Report + Featured Film */}
                  <div className="lg:col-span-8 min-w-0 space-y-6">
                    <div className="w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-6">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3 mb-4">
                        <FileText size={15} className="text-[#007A99] shrink-0" /> Official RushLine Scouting Report
                      </h3>
                      <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap break-words">
                        {isLocked
                          ? 'Elite lateral quickness in space with verified shuttle mechanics. High-academic prospect with natural hands catching away from her frame.'
                          : (player.scoutNotes || player.notes || player.bio || 'No official evaluation notes recorded yet.')}
                      </p>
                    </div>

                    <div className="w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-6">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 flex items-center gap-2">
                          <PlayCircle size={15} className="text-[#007A99]" /> Featured Highlight Tape
                        </h3>
                        {reelEmbeds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setActiveTab('film')}
                            className="text-[11px] font-bold text-[#007A99] hover:underline"
                          >
                            +{reelEmbeds.length} IG Reel{reelEmbeds.length > 1 ? 's' : ''} →
                          </button>
                        )}
                      </div>
                      <HighlightVideoBlock
                        embed={highlightEmbed}
                        fallbackUrl={safeHighlightHref}
                        playerName={player.name}
                      />
                    </div>
                  </div>

                  {/* Right 4 Cols: Offers, Awards, Clinic Info & Recruiting Links */}
                  <div className="lg:col-span-4 min-w-0 space-y-6">
                    <OffersSection offers={player.offers} />
                    <AwardsSection player={player} db={db} appId={appId} canEdit={false} />

                    {showLatestVerificationCard && (
                      <div
                        data-testid="latest-verification-card"
                        className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4"
                      >
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                          <Calendar size={14} className="text-[#007A99]" /> Latest Verification
                        </h3>
                        <div className="space-y-2.5 text-xs">
                          {(isLocked || hasRealVerificationRecord) && (
                            <>
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-500 font-medium">Clinic</span>
                                <span className="font-bold text-slate-900 text-right">
                                  {isLocked ? 'Northern NJ Verification Combine' : verifiedClinicName}
                                </span>
                              </div>
                              <div className="flex justify-between gap-2">
                                <span className="text-slate-500 font-medium">Date</span>
                                <span className="font-bold text-slate-900 font-metric tabular-nums">
                                  {isLocked ? 'Oct 18, 2026' : formattedVerifiedClinicDate}
                                </span>
                              </div>
                            </>
                          )}
                          {(isLocked || hasSatActScore) && (
                            <div className="flex justify-between gap-2">
                              <span className="text-slate-500 font-medium">SAT / ACT</span>
                              <span className="font-bold text-slate-900 font-metric tabular-nums">
                                {isLocked ? '1320' : satActValue}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {hasSocialLinks && (
                      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 border-b border-slate-100 pb-3 mb-3">
                          Recruiting &amp; Social Links
                        </h3>
                        <SocialLinksRow player={player} twitterHandle={twitterHandle} />
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}

            {/* ================= TAB 2: METRICS & CLINICS ================= */}
            {activeTab === 'metrics' && (
              <div className="space-y-6">
                <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3 mb-5">
                    <Zap size={15} className="text-[#007A99]" /> Speed &amp; Agility Verifications
                  </h3>
                  {!hasVerifiedClinicMetrics ? (
                    <div className="rounded-xl bg-[#00E5FF]/10 border border-[#00E5FF] px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-sm font-bold text-[#0A192F]">{UNTESTED_METRICS_PROMPT}</p>
                      <Link
                        to="/events"
                        className="min-h-[38px] px-4 py-2 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center shrink-0 transition-colors"
                      >
                        Find a Camp →
                      </Link>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      <MetricTile label="40-Yd Dash" value={bestMetrics.sprint || ''} badge={bestMetrics.sprint ? verifyBadge('sprint') : null} highlight />
                      <MetricTile label="5-10-5 Shuttle" value={bestMetrics.shuttle || ''} badge={bestMetrics.shuttle ? verifyBadge('shuttle') : null} highlight />
                      <MetricTile label="L-Drill" value={displayLDrill === 'N/A' ? '' : displayLDrill} badge={displayLDrill === 'N/A' ? null : verifyBadge('lDrill')} />
                      <MetricTile
                        label="Max Speed (10m fly)"
                        value={bestMetrics.mph || ''}
                        badge={bestMetrics.mph ? verifyBadge('mph') : null}
                        tooltip={MAX_SPEED_TOOLTIP}
                        tooltipTestId="tooltip-metrics-max-speed"
                      />
                      {bestMetrics.tenYd && <MetricTile label="10-Yd Split" value={bestMetrics.tenYd} />}
                      {bestMetrics.twentyYd && <MetricTile label="20-Yd Split" value={bestMetrics.twentyYd} />}
                    </div>
                  )}
                </div>

                <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3 mb-5">
                    <Target size={15} className="text-[#007A99]" /> Skills, Measurables &amp; Explosiveness
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                    <MetricTile label="Catching %" value={bestMetrics.catching || ''} />
                    <MetricTile label="Throwing %" value={bestMetrics.throwing || ''} />
                    <MetricTile label="Flag Pull %" value={bestMetrics.flag || ''} />
                    <MetricTile label="Height" value={player.height || (val('height', 'ht', '') === 'N/A' ? '' : val('height', 'ht', ''))} />
                    <MetricTile label="Weight" value={player.weight && Number(player.weight) > 0 ? `${player.weight} lbs` : ''} />
                    <MetricTile label="Broad Jump" value={bestMetrics.broad || ''} />
                    <MetricTile label="Vertical" value={bestMetrics.vertical || ''} />
                  </div>
                </div>

                {!isLocked && (
                  <AthleteSubmittedMetricsSection
                    player={player}
                    db={db}
                    appId={appId}
                    canEdit={canEditSelfMetrics}
                    hideNumericScore={hidePublicScore}
                    showVerifiedCtaFooter={!hasVerifiedClinicMetrics}
                    onSaved={(nextMetrics) =>
                      setPlayer((prev) => (prev ? { ...prev, selfReportedMetrics: nextMetrics } : prev))
                    }
                  />
                )}

                {/* PG-Style Event / Clinic History Table */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
                  <div className="p-5 border-b border-slate-100 flex items-center justify-between">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 flex items-center gap-2">
                      <Calendar size={15} className="text-[#007A99]" /> Verified Clinic History
                    </h3>
                    <span className="text-[11px] font-bold text-slate-400">
                      {clinicHistory.length} {clinicHistory.length === 1 ? 'Event' : 'Events'}
                    </span>
                  </div>
                  {clinicHistory.length === 0 ? (
                    <div className="p-6">
                      <div className="rounded-xl bg-[#00E5FF]/10 border border-[#00E5FF] px-4 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <p className="text-xs sm:text-sm font-bold text-[#0A192F]">
                          {UNTESTED_METRICS_PROMPT}
                        </p>
                        <Link
                          to="/events"
                          className="min-h-[36px] px-4 py-1.5 rounded-xl bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] text-xs font-extrabold uppercase tracking-wider inline-flex items-center justify-center shrink-0"
                        >
                          Browse Camps →
                        </Link>
                      </div>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                          <tr>
                            <th className="px-5 py-3">Date</th>
                            <th className="px-5 py-3">Clinic Location</th>
                            <th className="px-4 py-3 text-center">RushLine Score</th>
                            <th className="px-4 py-3 text-center">40-Yd</th>
                            <th className="px-4 py-3 text-center">5-10-5</th>
                            <th className="px-4 py-3 text-center">L-Drill</th>
                            <th className="px-4 py-3 text-center">Catch / Flag</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {clinicHistory.map((ev, i) => {
                            const evScore = calculateDNAScore({
                              player: {
                                primaryPos: player.primaryPos || player.pos,
                                gradYear: player.gradYear,
                                speedVerifications: ev.speedVerifications || player.speedVerifications,
                                combineDate: ev.date,
                                metrics: ev.metrics || {},
                              },
                            }).score;

                            return (
                            <tr key={i} className="hover:bg-slate-50/70">
                              <td className="px-5 py-3.5 font-metric font-semibold text-slate-700 whitespace-nowrap">{ev.date || '—'}</td>
                              <td className="px-5 py-3.5 font-bold text-slate-900">{ev.location || 'RushLine Verified Clinic'}</td>
                              <td className="px-4 py-3.5 text-center font-metric font-extrabold text-[#007A99]">
                                {hidePublicScore ? '—' : evScore > 0 ? evScore : '—'}
                              </td>
                              <td className="px-4 py-3.5 text-center font-metric font-semibold text-slate-800">{ev.metrics?.sprint || '—'}</td>
                              <td className="px-4 py-3.5 text-center font-metric font-semibold text-slate-800">{ev.metrics?.shuttle || '—'}</td>
                              <td className="px-4 py-3.5 text-center font-metric font-semibold text-slate-800">
                                {isExcludedLDrillDate(ev.date) ? 'N/A' : (ev.metrics?.lDrill || '—')}
                              </td>
                              <td className="px-4 py-3.5 text-center font-metric font-semibold text-slate-600">
                                {ev.metrics?.catching || '—'} / {ev.metrics?.flag || '—'}
                              </td>
                            </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ================= TAB 3: FILM & REELS ================= */}
            {activeTab === 'film' && (
              <div className="space-y-6">
                <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 flex items-center gap-2">
                      <PlayCircle size={15} className="text-[#007A99]" /> Primary Highlight Tape (YouTube / Hudl / FieldLevel)
                    </h3>
                    {safeHighlightHref && (
                      <a
                        href={safeHighlightHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-bold text-[#007A99] hover:underline flex items-center gap-1"
                      >
                        Open Original <ExternalLink size={12} />
                      </a>
                    )}
                  </div>
                  <div className="w-full max-w-4xl">
                    <HighlightVideoBlock
                      embed={highlightEmbed}
                      fallbackUrl={safeHighlightHref}
                      playerName={player.name}
                    />
                  </div>
                </div>

                {reelEmbeds.length > 0 && (
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3 mb-4">
                      <Video size={15} className="text-[#007A99]" /> Instagram Highlight Reels ({reelEmbeds.length})
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {reelEmbeds.map((reel) => (
                        <InstagramReelCard key={reel.key} embed={reel} playerName={player.name} />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ================= TAB 4: IN-SEASON STATS ================= */}
            {activeTab === 'stats' && (
              <div className="space-y-6">
                <SeasonStatsSection player={player} db={db} app={app} appId={appId} canEdit={false} />
                {(!player.seasonStats || Object.keys(player.seasonStats).length === 0) && (
                  <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
                    <BarChart3 size={28} className="mx-auto text-slate-300 mb-2" />
                    <p className="text-xs font-semibold text-slate-500">
                      No verified in-season stats recorded yet.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* ================= TAB 5: RECRUITING & CONTACT ================= */}
            {activeTab === 'recruiting' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6 min-w-0 w-full max-w-full overflow-hidden bg-white rounded-2xl border border-slate-200 shadow-xs p-4 sm:p-6 space-y-5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                    <BookOpen size={15} className="text-[#007A99] shrink-0" /> Academics &amp; Compliance Contact
                  </h3>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 min-w-0">
                      <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Cumulative GPA</span>
                      <span className="text-2xl font-bold text-slate-900 font-metric">{player.gpa || 'N/A'}</span>
                    </div>
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/80 min-w-0">
                      <span className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">SAT / ACT</span>
                      <span className="text-2xl font-bold text-slate-900 font-metric">{player.satAct || player.sat || 'N/A'}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-3 min-w-0 overflow-hidden">
                      <Shield size={17} className="text-emerald-600 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <span className="block text-[10px] font-bold text-emerald-600 uppercase tracking-wider">Guardian Compliance</span>
                        <span className="text-xs font-semibold text-slate-800 truncate block mt-0.5">
                          {(authRole === 'admin' || isOwner) && (playerPii?.guardianEmail || playerPii?.parentEmail)
                            ? (playerPii.guardianEmail || playerPii.parentEmail)
                            : 'Protected via CRM Inbox'}
                        </span>
                      </div>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-3 min-w-0 overflow-hidden">
                      <Mail size={17} className="text-[#007A99] shrink-0" />
                      <div className="min-w-0 flex-1">
                        <span className="block text-[10px] font-bold text-[#007A99] uppercase tracking-wider">Athlete Locker Room</span>
                        <span className="text-xs font-semibold text-slate-800 truncate block mt-0.5">
                          {(authRole === 'admin' || isOwner) && (playerPii?.athleteEmail || playerPii?.email)
                            ? (playerPii.athleteEmail || playerPii.email)
                            : 'Protected via CRM Inbox'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {(['admin', 'recruiter', 'scout'].includes(authRole) || isOwner) &&
                    (player.coachReferences?.hsName || player.coachReferences?.clubName) && (
                      <div className="pt-4 border-t border-slate-100">
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700">
                            Coach References
                          </span>
                          <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Verified Scouts Only
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          {player.coachReferences?.hsName && (
                            <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/80">
                              <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-500">High School Coach</span>
                              <p className="font-extrabold text-slate-900 mt-0.5">{player.coachReferences.hsName}</p>
                              {player.coachReferences.hsEmail && (
                                <a href={`mailto:${player.coachReferences.hsEmail}`} className="text-[#007A99] font-bold hover:underline block truncate mt-0.5">
                                  {player.coachReferences.hsEmail}
                                </a>
                              )}
                              {player.coachReferences.hsPhone && (
                                <a href={`tel:${player.coachReferences.hsPhone}`} className="text-slate-600 font-semibold block mt-0.5">
                                  {player.coachReferences.hsPhone}
                                </a>
                              )}
                            </div>
                          )}
                          {player.coachReferences?.clubName && (
                            <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/80">
                              <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-500">Club / Travel Coach</span>
                              <p className="font-extrabold text-slate-900 mt-0.5">{player.coachReferences.clubName}</p>
                              {player.coachReferences.clubEmail && (
                                <a href={`mailto:${player.coachReferences.clubEmail}`} className="text-[#007A99] font-bold hover:underline block truncate mt-0.5">
                                  {player.coachReferences.clubEmail}
                                </a>
                              )}
                              {player.coachReferences.clubPhone && (
                                <a href={`tel:${player.coachReferences.clubPhone}`} className="text-slate-600 font-semibold block mt-0.5">
                                  {player.coachReferences.clubPhone}
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                </div>

                <div className="lg:col-span-6 min-w-0 space-y-6">
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-6">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3 mb-4">
                      <Users size={15} className="text-[#007A99]" /> Recruiting &amp; Social Channels
                    </h3>
                    {hasSocialLinks ? (
                      <SocialLinksRow player={player} twitterHandle={twitterHandle} />
                    ) : (
                      <p className="text-xs text-slate-500">No social or recruiting links added yet.</p>
                    )}
                  </div>
                  <OffersSection offers={player.offers} />
                  <AwardsSection player={player} db={db} appId={appId} canEdit={false} />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3. SELF-SERVICE CUSTOMIZATION MODAL (SECTIONS 1–4) */}
      {isEditModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[calc(100dvh-1.5rem)] flex flex-col overflow-hidden my-auto">
            <div className="bg-slate-950 text-white p-5 sm:p-6 flex justify-between items-center gap-3 border-b border-slate-800 shrink-0">
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-400 flex items-center gap-1.5">
                  <Shield size={12} /> Verified Clinic Metrics Remain Protected
                </span>
                <h3 className="text-xl font-extrabold tracking-tight mt-1">Customize Athlete Profile</h3>
              </div>
              <button
                type="button"
                aria-label="Close Customize Athlete Profile modal"
                onClick={() => setIsEditModalOpen(false)}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-400 hover:text-white bg-white/10 hover:bg-white/20 rounded-xl transition-colors shrink-0"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveCustomProfile} className="flex-1 overflow-y-auto p-5 sm:p-8 space-y-6">
              {/* Photo Upload */}
              <div className="flex flex-col sm:flex-row items-center gap-5 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <AthleteAvatar
                  src={editForm.avatar}
                  alt="Preview"
                  keepAltOnFallback={true}
                  sizeClass="w-20 h-20"
                  shapeClass="rounded-2xl"
                  paddingClass="p-2"
                  className="border-2 border-white shadow-xs"
                />
                <div className="flex-1 w-full space-y-2">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">Profile Picture</label>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="cursor-pointer bg-slate-900 hover:bg-[#132F4C] text-white text-[11px] font-bold uppercase tracking-wider px-3.5 py-2 rounded-lg flex items-center gap-1.5 transition-colors">
                      <Upload size={13} /> Upload Photo
                      <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                    </label>
                    <span className="text-[11px] text-slate-500">or paste image link below</span>
                  </div>
                  <input
                    type="text"
                    placeholder="https://..."
                    value={editForm.avatar}
                    onChange={(e) => setEditForm({ ...editForm, avatar: e.target.value })}
                    className="w-full bg-white border border-slate-200 text-slate-900 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:border-[#00E5FF]"
                  />
                </div>
              </div>

              {/* 1. Identity & Position */}
              <div>
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 mb-3 border-b border-slate-200 pb-2">
                  1. Athlete Identity &amp; Position
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Full Name</label>
                    <input required type="text" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3.5 py-2.5 text-base sm:text-sm font-medium focus:outline-none focus:bg-white focus:border-[#00E5FF]" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">High School / Club Team</label>
                    <input type="text" placeholder="e.g. Roxbury HS / NJ Flag" value={editForm.externalClub} onChange={(e) => setEditForm({ ...editForm, externalClub: e.target.value })} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3.5 py-2.5 text-base sm:text-sm font-medium focus:outline-none focus:bg-white focus:border-[#00E5FF]" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Primary Pos</label>
                      <select value={editForm.primaryPos} onChange={(e) => setEditForm({ ...editForm, primaryPos: e.target.value })} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3 py-2.5 text-base sm:text-sm font-medium focus:outline-none focus:bg-white focus:border-[#00E5FF]">
                        {['QB', 'WR', 'RB', 'C', 'DB', 'LB', 'RUSH', 'RUSHER', 'ATH'].map((pos) => <option key={pos} value={pos}>{pos}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Secondary Pos</label>
                      <select value={editForm.secondaryPos} onChange={(e) => setEditForm({ ...editForm, secondaryPos: e.target.value })} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3 py-2.5 text-base sm:text-sm font-medium focus:outline-none focus:bg-white focus:border-[#00E5FF]">
                        <option value="">None</option>
                        {['QB', 'WR', 'RB', 'C', 'DB', 'LB', 'RUSH', 'RUSHER', 'ATH'].map((pos) => <option key={pos} value={pos}>{pos}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Grad Year</label>
                      <input type="number" placeholder="2027" value={editForm.gradYear} onChange={(e) => setEditForm({ ...editForm, gradYear: e.target.value })} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3.5 py-2.5 text-base sm:text-sm font-medium font-metric focus:outline-none focus:bg-white focus:border-[#00E5FF]" />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">State</label>
                      <input type="text" maxLength="2" placeholder="NJ" value={editForm.state} onChange={(e) => setEditForm({ ...editForm, state: e.target.value.toUpperCase() })} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3.5 py-2.5 text-base sm:text-sm font-medium uppercase focus:outline-none focus:bg-white focus:border-[#00E5FF]" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Height</label>
                      <input type="text" placeholder={`e.g. 5'6"`} value={editForm.height || ''} onChange={(e) => setEditForm({ ...editForm, height: e.target.value })} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3.5 py-2.5 text-base sm:text-sm font-medium font-metric focus:outline-none focus:bg-white focus:border-[#00E5FF]" />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Weight (lbs)</label>
                      <input type="number" placeholder="e.g. 125" value={editForm.weight || ''} onChange={(e) => setEditForm({ ...editForm, weight: e.target.value })} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3.5 py-2.5 text-base sm:text-sm font-medium font-metric focus:outline-none focus:bg-white focus:border-[#00E5FF]" />
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Academics, Recruiting Links & Highlight Film */}
              <div>
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 mb-3 border-b border-slate-200 pb-2">
                  2. Academics, Recruiting Links &amp; Highlight Film
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Cumulative GPA</label>
                    <input type="text" placeholder="e.g. 3.85" value={editForm.gpa} onChange={(e) => setEditForm({ ...editForm, gpa: e.target.value })} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3.5 py-2.5 text-base sm:text-sm font-medium font-metric focus:outline-none focus:bg-white focus:border-[#00E5FF]" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">SAT / ACT</label>
                    <input type="text" placeholder="e.g. 1280" value={editForm.satAct} onChange={(e) => setEditForm({ ...editForm, satAct: e.target.value })} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3.5 py-2.5 text-base sm:text-sm font-medium font-metric focus:outline-none focus:bg-white focus:border-[#00E5FF]" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Twitter / X</label>
                    <input type="text" placeholder="@handle" value={editForm.twitter} onChange={(e) => setEditForm({ ...editForm, twitter: e.target.value })} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3.5 py-2.5 text-base sm:text-sm font-medium focus:outline-none focus:bg-white focus:border-[#00E5FF]" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Instagram</label>
                    <input type="text" placeholder="@handle" value={editForm.instagram} onChange={(e) => setEditForm({ ...editForm, instagram: e.target.value })} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3.5 py-2.5 text-base sm:text-sm font-medium focus:outline-none focus:bg-white focus:border-[#00E5FF]" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">YouTube</label>
                    <input type="text" placeholder="https://youtube.com/@..." value={editForm.youtube} onChange={(e) => setEditForm({ ...editForm, youtube: e.target.value })} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3.5 py-2.5 text-base sm:text-sm font-medium focus:outline-none focus:bg-white focus:border-[#00E5FF]" />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">TikTok</label>
                    <input type="text" placeholder="@handle" value={editForm.tiktok} onChange={(e) => setEditForm({ ...editForm, tiktok: e.target.value })} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3.5 py-2.5 text-base sm:text-sm font-medium focus:outline-none focus:bg-white focus:border-[#00E5FF]" />
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Highlight Tape URL or Embed Code (YouTube / Hudl / Google Drive / FieldLevel)</label>
                    <HighlightLinkHelp />
                    <input type="text" placeholder="Paste YouTube, Hudl, Google Drive, or FieldLevel URL — or <iframe src=&quot;...&quot;> embed code" value={editForm.hudlLink} onChange={(e) => setEditForm({ ...editForm, hudlLink: e.target.value })} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3.5 py-2.5 text-base sm:text-sm font-medium focus:outline-none focus:bg-white focus:border-[#00E5FF]" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Full Hudl Profile URL</label>
                      <input type="url" placeholder="https://www.hudl.com/profile/..." value={editForm.hudlProfileUrl || ''} onChange={(e) => setEditForm({ ...editForm, hudlProfileUrl: e.target.value })} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3.5 py-2.5 text-base sm:text-sm font-medium focus:outline-none focus:bg-white focus:border-[#00E5FF]" />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">MaxPreps Profile URL</label>
                      <input type="url" placeholder="https://www.maxpreps.com/..." value={editForm.maxPrepsUrl || ''} onChange={(e) => setEditForm({ ...editForm, maxPrepsUrl: e.target.value })} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3.5 py-2.5 text-base sm:text-sm font-medium focus:outline-none focus:bg-white focus:border-[#00E5FF]" />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">NCSA Recruiting URL</label>
                      <input type="url" placeholder="https://www.ncsasports.org/..." value={editForm.ncsaUrl || ''} onChange={(e) => setEditForm({ ...editForm, ncsaUrl: e.target.value })} className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3.5 py-2.5 text-base sm:text-sm font-medium focus:outline-none focus:bg-white focus:border-[#00E5FF]" />
                    </div>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">Instagram Reels URLs (1–3 Public Links)</label>
                    <textarea
                      rows={2}
                      placeholder="Paste 1 to 3 public Instagram Reel links..."
                      value={editForm.instagramReelsUrl || ''}
                      onChange={(e) => setEditForm({ ...editForm, instagramReelsUrl: e.target.value })}
                      className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3.5 py-2.5 text-base sm:text-sm font-medium focus:outline-none focus:bg-white focus:border-[#00E5FF]"
                    />
                  </div>
                </div>
              </div>

              {/* 3. Awards & Accolades */}
              <AwardsSection player={player} db={db} appId={appId} canEdit={true} embeddedInModal={true} />

              {/* 4. In-Season & Career Stats */}
              <SeasonStatsSection player={player} db={db} app={app} appId={appId} canEdit={true} embeddedInModal={true} />

              {/* 5. College Offers */}
              <div>
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 mb-3 border-b border-slate-200 pb-2">
                  5. College Offers (Hidden on Profile if Empty)
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 mb-3">
                  <input
                    type="text"
                    placeholder="School Name (e.g. Keiser University)"
                    value={newOffer.school}
                    onChange={(e) => setNewOffer({ ...newOffer, school: e.target.value })}
                    className="sm:col-span-5 bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:bg-white focus:border-[#00E5FF]"
                  />
                  <select
                    value={newOffer.division}
                    onChange={(e) => setNewOffer({ ...newOffer, division: e.target.value })}
                    className="sm:col-span-2 bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-2.5 py-2 text-xs font-semibold focus:outline-none focus:bg-white focus:border-[#00E5FF]"
                  >
                    {['NCAA DI', 'NCAA DII', 'NCAA DIII', 'NAIA', 'NJCAA', '3C2A', 'USCAA', 'Club'].map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                  <select
                    value={newOffer.type}
                    onChange={(e) => setNewOffer({ ...newOffer, type: e.target.value })}
                    className="sm:col-span-3 bg-slate-50 border border-slate-200 text-slate-900 rounded-lg px-2.5 py-2 text-xs font-semibold focus:outline-none focus:bg-white focus:border-[#00E5FF]"
                  >
                    <option value="Offer">Offer</option>
                    <option value="Scholarship Offer">Scholarship Offer</option>
                    <option value="Preferred Walk-On">Preferred Walk-On</option>
                    <option value="Committed">Committed</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      if (!newOffer.school.trim()) return;
                      const entry = {
                        id: Date.now().toString(),
                        school: newOffer.school.trim(),
                        division: newOffer.division,
                        type: newOffer.type,
                        date: newOffer.date.trim() || new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
                      };
                      setEditForm((prev) => ({ ...prev, offers: [...(prev.offers || []), entry] }));
                      setNewOffer({ school: '', division: 'NAIA', type: 'Offer', date: '' });
                    }}
                    className="sm:col-span-2 bg-slate-900 hover:bg-[#132F4C] text-white text-xs font-bold uppercase tracking-wider rounded-lg py-2 transition-colors"
                  >
                    + Add
                  </button>
                </div>

                {Array.isArray(editForm.offers) && editForm.offers.length > 0 && (
                  <div className="space-y-2">
                    {editForm.offers.map((offer, idx) => (
                      <div
                        key={offer.id || idx}
                        className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-slate-900">{offer.school}</span>
                          <span className="text-slate-400 mx-1.5">•</span>
                          <span className="font-semibold text-[#007A99]">{offer.division}</span>
                          <span className="text-slate-400 mx-1.5">•</span>
                          <span className="font-semibold text-emerald-700">{offer.type || 'Offer'}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setEditForm((prev) => ({
                              ...prev,
                              offers: (prev.offers || []).filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-slate-400 hover:text-rose-600 p-1"
                          title="Remove Offer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 6. Coach References (Verified Scouts Only) */}
              <div>
                <div className="flex items-center justify-between mb-2 border-b border-slate-200 pb-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                    6. Coach References
                  </h4>
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                    Verified Scouts Only
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mb-3">
                  Hidden from the public and other families. Only verified college scouts can view these contacts.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2.5">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block">
                      High School Coach
                    </span>
                    <input
                      type="text"
                      placeholder="Coach Full Name"
                      value={editForm.coachReferences?.hsName || ''}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          coachReferences: { ...prev.coachReferences, hsName: e.target.value },
                        }))
                      }
                      className="w-full bg-white border border-slate-200 text-slate-900 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:border-[#00E5FF]"
                    />
                    <input
                      type="email"
                      placeholder="Coach Email"
                      value={editForm.coachReferences?.hsEmail || ''}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          coachReferences: { ...prev.coachReferences, hsEmail: e.target.value },
                        }))
                      }
                      className="w-full bg-white border border-slate-200 text-slate-900 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:border-[#00E5FF]"
                    />
                    <input
                      type="tel"
                      placeholder="Coach Phone (Optional)"
                      value={editForm.coachReferences?.hsPhone || ''}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          coachReferences: { ...prev.coachReferences, hsPhone: e.target.value },
                        }))
                      }
                      className="w-full bg-white border border-slate-200 text-slate-900 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:border-[#00E5FF]"
                    />
                  </div>

                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2.5">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block">
                      Club / Travel Coach
                    </span>
                    <input
                      type="text"
                      placeholder="Coach Full Name"
                      value={editForm.coachReferences?.clubName || ''}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          coachReferences: { ...prev.coachReferences, clubName: e.target.value },
                        }))
                      }
                      className="w-full bg-white border border-slate-200 text-slate-900 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:border-[#00E5FF]"
                    />
                    <input
                      type="email"
                      placeholder="Coach Email"
                      value={editForm.coachReferences?.clubEmail || ''}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          coachReferences: { ...prev.coachReferences, clubEmail: e.target.value },
                        }))
                      }
                      className="w-full bg-white border border-slate-200 text-slate-900 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:border-[#00E5FF]"
                    />
                    <input
                      type="tel"
                      placeholder="Coach Phone (Optional)"
                      value={editForm.coachReferences?.clubPhone || ''}
                      onChange={(e) =>
                        setEditForm((prev) => ({
                          ...prev,
                          coachReferences: { ...prev.coachReferences, clubPhone: e.target.value },
                        }))
                      }
                      className="w-full bg-white border border-slate-200 text-slate-900 rounded-lg px-3 py-2 text-xs font-medium focus:outline-none focus:border-[#00E5FF]"
                    />
                  </div>
                </div>
              </div>

              {/* Save & Delete Footer */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={handleDeleteAthleteProfile}
                  disabled={deletingProfile || savingProfile}
                  className="w-full sm:w-auto px-4 py-3 rounded-xl font-bold text-xs text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 transition-colors flex items-center justify-center gap-1.5"
                >
                  {deletingProfile ? <Loader2 size={15} className="animate-spin" /> : <><Trash2 size={14} /> Permanently Delete</>}
                </button>
                <div className="flex items-center gap-3 w-full sm:w-auto justify-end">
                  <button
                    type="button"
                    onClick={() => setIsEditModalOpen(false)}
                    className="px-5 py-3 rounded-xl font-bold text-xs text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingProfile || deletingProfile}
                    className="px-6 py-3 rounded-xl font-extrabold uppercase tracking-wider text-xs text-white hover:opacity-95 transition-opacity flex items-center gap-2"
                    style={{ background: 'linear-gradient(135deg, #0A192F 0%, #132F4C 100%)' }}
                  >
                    {savingProfile ? <Loader2 size={15} className="animate-spin" /> : <><Save size={15} /> Save Updates</>}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <RequestProfileClaimModal
        isOpen={isClaimModalOpen}
        onClose={() => setIsClaimModalOpen(false)}
        playerId={player?.id || id || ''}
        athleteName={player?.name || ''}
      />

      <DeleteAccountModal
        isOpen={isDeleteModalOpen}
        onClose={() => {
          if (!deletingProfile) setIsDeleteModalOpen(false);
        }}
        onConfirm={executeDeleteAthleteProfile}
        zIndexClass="z-[60]"
        title="Delete Athlete Profile"
        subtitle="Permanent profile removal — your login stays active"
        description={`Are you sure you want to permanently delete ${player?.name || 'this athlete'}'s public scouting profile from RushLine Ratings? This cannot be undone.`}
        affectedItems={[
          `${player?.name || 'This athlete'}'s public scouting profile and metrics listing`,
          'Saved recruiting checklist stored on this device',
        ]}
        confirmButtonLabel="Permanently Delete Profile"
      />
    </div>
  );
};

function HighlightVideoBlock({ embed, fallbackUrl, playerName }) {
  const [useFallbackCard, setUseFallbackCard] = useState(false);

  useEffect(() => {
    setUseFallbackCard(false);
  }, [embed?.embedUrl, fallbackUrl]);

  if (embed?.type === 'iframe' && embed.embedUrl && !useFallbackCard) {
    const isVertical = embed.aspectRatio === '9:16';
    return (
      <div data-testid={`highlight-embed-${embed.platform}`} className="w-full min-w-0">
        <div
          className={
            isVertical
              ? 'relative w-full max-w-[360px] mx-auto aspect-[9/16] rounded-xl overflow-hidden bg-slate-950 border border-slate-200'
              : 'relative w-full aspect-video rounded-xl overflow-hidden bg-slate-950 border border-slate-200'
          }
        >
          <iframe
            src={embed.embedUrl}
            title={`${playerName || 'Athlete'} Highlight Reel`}
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
            onError={() => setUseFallbackCard(true)}
            className="absolute inset-0 w-full h-full"
            frameBorder="0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </div>
        {embed.externalUrl && (
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <button
              type="button"
              data-testid={`highlight-toggle-card-${embed.platform}`}
              onClick={() => setUseFallbackCard(true)}
              className="text-slate-500 hover:text-[#0A192F] font-medium transition-colors cursor-pointer"
            >
              Switch to link view
            </button>
            <a
              href={embed.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid={`highlight-watch-link-${embed.platform}`}
              className="inline-flex items-center gap-1 font-bold text-[#007A99] hover:text-[#0A192F] transition-colors whitespace-nowrap"
            >
              <span>{embed.ctaLabel || `Watch on ${embed.platformName || 'Platform'}`} ↗</span>
            </a>
          </div>
        )}
      </div>
    );
  }

  if (embed?.externalUrl) {
    return (
      <div
        data-testid={`highlight-card-${embed.platform}`}
        className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-[#0A192F] text-[#00E5FF] flex items-center justify-center shrink-0 shadow-xs">
            <PlayCircle size={24} aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#0A192F] text-[#00E5FF] text-[10px] font-extrabold uppercase tracking-wider">
              {embed.label}
            </span>
            <p className="text-xs sm:text-sm font-medium text-[#475569] leading-relaxed">
              {embed.helperText}
            </p>
            {embed.type === 'iframe' && embed.embedUrl && (
              <button
                type="button"
                onClick={() => setUseFallbackCard(false)}
                className="text-xs font-bold text-[#007A99] hover:text-[#0A192F] transition-colors cursor-pointer"
              >
                Try inline player
              </button>
            )}
          </div>
        </div>
        <a
          href={embed.externalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[44px] w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0 transition-colors whitespace-nowrap"
        >
          <span>{embed.ctaLabel} ↗</span>
        </a>
      </div>
    );
  }

  if (fallbackUrl) {
    return (
      <div
        data-testid="highlight-card-external"
        className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
      >
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-xl bg-[#0A192F] text-[#00E5FF] flex items-center justify-center shrink-0 shadow-xs">
            <PlayCircle size={24} aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-200 text-[#0A192F] text-[10px] font-extrabold uppercase tracking-wider">
              Highlight Video
            </span>
            <p className="text-xs sm:text-sm font-medium text-[#475569] leading-relaxed">
              Opens athlete highlight film in a new tab.
            </p>
          </div>
        </div>
        <a
          href={fallbackUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[44px] w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shrink-0 transition-colors whitespace-nowrap"
        >
          <span>Watch Highlight Film ↗</span>
        </a>
      </div>
    );
  }

  return (
    <div className="w-full rounded-xl bg-slate-50 border border-slate-200 flex flex-col items-center justify-center p-6 text-center">
      <PlayCircle size={28} className="text-slate-300 mb-2" aria-hidden="true" />
      <p className="text-xs font-semibold text-slate-500">No highlight video uploaded yet.</p>
    </div>
  );
}

function MetricTile({ label, value, badge = null, highlight = false, tooltip = '', tooltipTestId }) {
  const cleanVal = value === null || value === undefined ? '' : String(value).trim();
  const isBlank = !cleanVal || cleanVal === 'N/A' || cleanVal === '—' || cleanVal === '0' || cleanVal === '0.0';

  return (
    <div className="rounded-xl p-3.5 border text-center bg-slate-50/70 border-slate-200/80">
      <div className="flex items-center justify-center gap-1 mb-1">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</span>
        {tooltip && (
          <InfoTooltip
            text={tooltip}
            label={`About ${label}`}
            align="right"
            testId={tooltipTestId}
          />
        )}
        {badge && (
          <span className="text-[8px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-500">
            {badge}
          </span>
        )}
      </div>
      {isBlank ? (
        <span className="inline-block mt-0.5 px-2.5 py-1 rounded-full bg-[#00E5FF]/15 border border-[#00E5FF]/60 text-[10px] font-bold text-[#0A192F]">
          Camp Verified Ready
        </span>
      ) : (
        <span className={`text-lg sm:text-xl font-extrabold font-metric tabular-nums ${highlight ? 'text-[#007A99]' : 'text-slate-900'}`}>
          {cleanVal}
        </span>
      )}
    </div>
  );
}
function OffersSection({ offers }) {
  if (!Array.isArray(offers) || offers.length === 0) return null;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-3.5">
        <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 flex items-center gap-2">
          <GraduationCap size={15} className="text-emerald-600" /> College Offers
        </h3>
        <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-metric tabular-nums">
          {offers.length} {offers.length === 1 ? 'Offer' : 'Offers'}
        </span>
      </div>

      <div className="space-y-2.5">
        {offers.map((offer, idx) => {
          const isCommitted = String(offer.type || '').toLowerCase() === 'committed';
          return (
            <div
              key={offer.id || idx}
              className="p-3 rounded-xl border bg-slate-50/70 border-slate-200/80 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-slate-900 truncate">{offer.school}</p>
                <div className="flex items-center gap-1.5 mt-0.5 text-[10px] font-bold text-slate-500">
                  {offer.division && <span className="text-[#007A99]">{offer.division}</span>}
                  {offer.division && offer.date && <span>•</span>}
                  {offer.date && <span className="font-metric tabular-nums">{offer.date}</span>}
                </div>
              </div>
              <span
                className={`text-[9px] font-extrabold uppercase tracking-wider px-2 py-1 rounded-md shrink-0 ${
                  isCommitted
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white border border-slate-200 text-slate-700'
                }`}
              >
                {offer.type || 'Offer'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
function SocialLinksRow({ player, twitterHandle }) {
  const hudlHref = ensureHttps(player.hudlProfileUrl);
  const maxPrepsHref = ensureHttps(player.maxPrepsUrl);
  const ncsaHref = ensureHttps(player.ncsaUrl);
  const twitterHref = formatSocialUrl('twitter', twitterHandle);
  const instagramHref = formatSocialUrl('instagram', player.instagram);
  const youtubeHref = formatSocialUrl('youtube', player.youtube);
  const tiktokHref = formatSocialUrl('tiktok', player.tiktok);

  return (
    <div className="flex flex-wrap gap-2">
      {hudlHref && (
        <a href={hudlHref} target="_blank" rel="noopener noreferrer" className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold">
          <PlayCircle size={13} className="text-orange-500" /> Hudl <ExternalLink size={10} className="text-slate-400" />
        </a>
      )}
      {maxPrepsHref && (
        <a href={maxPrepsHref} target="_blank" rel="noopener noreferrer" className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold">
          <Trophy size={13} className="text-[#007A99]" /> MaxPreps <ExternalLink size={10} className="text-slate-400" />
        </a>
      )}
      {ncsaHref && (
        <a href={ncsaHref} target="_blank" rel="noopener noreferrer" className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold">
          <GraduationCap size={13} className="text-emerald-600" /> NCSA <ExternalLink size={10} className="text-slate-400" />
        </a>
      )}
      {twitterHref && (
        <a href={twitterHref} target="_blank" rel="noopener noreferrer" className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold">
          <Share2 size={13} className="text-slate-700" /> X / Twitter <ExternalLink size={10} className="text-slate-400" />
        </a>
      )}
      {instagramHref && (
        <a href={instagramHref} target="_blank" rel="noopener noreferrer" className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold">
          <Camera size={13} className="text-[#007A99]" /> Instagram <ExternalLink size={10} className="text-slate-400" />
        </a>
      )}
      {youtubeHref && (
        <a href={youtubeHref} target="_blank" rel="noopener noreferrer" className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold">
          <Video size={13} className="text-rose-600" /> YouTube <ExternalLink size={10} className="text-slate-400" />
        </a>
      )}
      {tiktokHref && (
        <a href={tiktokHref} target="_blank" rel="noopener noreferrer" className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-bold">
          <PlayCircle size={13} className="text-slate-700" /> TikTok <ExternalLink size={10} className="text-slate-400" />
        </a>
      )}
    </div>
  );
}

function InstagramReelCard({ embed, playerName }) {
  const [useFallbackCard, setUseFallbackCard] = useState(false);

  useEffect(() => {
    setUseFallbackCard(false);
  }, [embed?.embedUrl, embed?.externalUrl]);

  const externalHref = embed?.externalUrl || '';

  if (embed?.type === 'iframe' && embed.embedUrl && !useFallbackCard) {
    return (
      <div
        data-testid="instagram-reel-embed"
        className="rounded-xl overflow-hidden border border-slate-200 bg-white shadow-2xs flex flex-col justify-between min-w-0"
      >
        <div className="p-2.5 flex justify-center">
          <div className="relative w-full max-w-[340px] aspect-[9/16] rounded-lg overflow-hidden bg-slate-950 border border-slate-200">
            <iframe
              src={embed.embedUrl}
              title={`${playerName || 'Athlete'} Instagram Highlight Reel`}
              loading="lazy"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
              onError={() => setUseFallbackCard(true)}
              className="absolute inset-0 w-full h-full"
              frameBorder="0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            />
          </div>
        </div>
        <div className="px-3 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <button
            type="button"
            data-testid="instagram-reel-toggle-card"
            onClick={() => setUseFallbackCard(true)}
            className="text-slate-500 hover:text-[#0A192F] font-medium transition-colors cursor-pointer"
          >
            Switch to link view
          </button>
          {externalHref && (
            <a
              href={externalHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-bold text-[#007A99] hover:text-[#0A192F] transition-colors whitespace-nowrap"
            >
              <span>{embed.ctaLabel || 'Watch on Instagram'} ↗</span>
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="instagram-reel-link-card"
      className="rounded-xl overflow-hidden border border-slate-200 bg-white shadow-2xs flex flex-col justify-between min-w-0"
    >
      <div className="p-4 flex flex-col items-center justify-center text-center flex-1">
        <a
          href={externalHref}
          target="_blank"
          rel="noopener noreferrer"
          className="flex flex-col items-center justify-center py-8 px-4 text-center text-xs font-bold text-slate-600 hover:text-[#0A192F]"
        >
          <Video size={28} className="text-[#007A99] mb-2" aria-hidden="true" />
          <span>View Highlight Reel on Instagram</span>
        </a>
        {embed?.type === 'iframe' && embed.embedUrl && (
          <button
            type="button"
            onClick={() => setUseFallbackCard(false)}
            className="mt-1 text-xs font-bold text-[#007A99] hover:text-[#0A192F] transition-colors cursor-pointer"
          >
            Try inline player
          </button>
        )}
      </div>
      <a
        href={externalHref}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-center gap-1.5 py-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-600 hover:text-[#0A192F] bg-slate-50 border-t border-slate-200 transition-colors"
      >
        Watch on Instagram <ExternalLink size={10} />
      </a>
    </div>
  );
}