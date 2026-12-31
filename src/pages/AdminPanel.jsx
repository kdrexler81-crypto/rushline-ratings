// src/pages/AdminPanel.jsx
import React, { useState, useMemo, useEffect } from 'react';
import { getAuth } from 'firebase/auth';
import { doc, updateDoc, setDoc, writeBatch, addDoc, collection, deleteDoc, deleteField, onSnapshot, query, orderBy, limit } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { ref, uploadString, getDownloadURL } from 'firebase/storage';
import {
  Activity, Megaphone, Building, Search, Camera, Users, GraduationCap,
  Trophy, MapPin, Zap, Ruler, ChevronLeft, Key, Check, Copy, Download,
  Loader2, Sparkles, Trash2, Calendar, RefreshCw, Eye, EyeOff, Edit3, Star,
  ShieldCheck, AlertTriangle
} from 'lucide-react';
import { calculateDNAScore, DNA_SCORE_VERSION } from '../utils/dnaScore';
import { recalculateAllPlayerScores } from '../utils/recalculateScores';
import { getPlayerProfileUrl } from '../config/site';
import { AdminScoutApproval } from '../components/admin/AdminScoutApproval';
import { AdminCollegeManager } from '../components/admin/AdminCollegeManager';
import { AdminCampManager } from '../components/admin/AdminCampManager';
import { AdminNewsManager } from '../components/admin/AdminNewsManager';
import { AdminClinicCsvUploadCard } from '../components/admin/AdminClinicCsvUploadCard';
import { AdminMergeProfilesCard } from '../components/admin/AdminMergeProfilesCard';
import { AdminPendingClaimsQueue } from '../components/admin/AdminPendingClaimsQueue';
import { AdminSelfReportedMetricsModal } from '../components/admin/AdminSelfReportedMetricsModal';
import { hasVisibleSelfReportedMetrics } from '../components/AthleteSubmittedMetricsSection';
import { AthleteAvatar } from '../components/AthleteAvatar';
import { useApp } from '../context/AppContext';
import { safeHttpUrl } from '../utils/safeUrl';
import { getHighlightEmbed, normalizeHighlightUrlForSave } from '../utils/highlightEmbed';
import { HighlightLinkHelp } from '../components/HighlightLinkHelp';
import { generateRandomAccessCode } from '../utils/accessCode';

export { generateRandomAccessCode };

const LEGACY_PUBLIC_PII_KEYS = [
  'accessCode',
  'athleteEmail',
  'guardianEmail',
  'parentEmail',
  'email',
  'athletePhone',
  'guardianPhone',
  'parentPhone',
  'guardianName',
  'familyAddress',
];

const buildLegacyPiiCleanupPatch = (rawPublicPlayer) => {
  const patch = {};
  if (!rawPublicPlayer || typeof rawPublicPlayer !== 'object') return patch;
  for (const key of LEGACY_PUBLIC_PII_KEYS) {
    if (Object.prototype.hasOwnProperty.call(rawPublicPlayer, key)) {
      patch[key] = deleteField();
    }
  }
  return patch;
};

const InputLabel = ({ children }) => <label className="text-[10px] font-bold text-slate-500 block mb-2 uppercase tracking-widest">{children}</label>;
const FormInput = (props) => <input {...props} className={`w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-900 text-sm font-medium focus:outline-none focus:border-[#00E5FF] focus:ring-2 focus:ring-[#00E5FF]/30 transition-all ${props.className || ''}`} />;

// --- COPY & PASTE PROFILE TEXT PARSER (HUDL / MAXPREPS / NCSA) ---
const US_STATES = new Set([
  'AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA','KS','KY','LA','ME','MD',
  'MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC',
  'SD','TN','TX','UT','VT','VA','WA','WV','WI','WY','DC'
]);

const normalizeAdminPos = (pos) => {
  if (!pos) return '';
  const upper = pos.toUpperCase();
  if (upper === 'RUSHER') return 'RUSH';
  return upper;
};

const parsePastedProfileText = (rawText) => {
  if (!rawText || !rawText.trim()) return { fields: {}, parsedStats: {}, foundLabels: [] };

  const text = rawText.replace(/\r/g, '');
  const fields = {};
  const parsedStats = {};
  const foundLabels = [];

  // 1. Grad Year (Class of 2027, Class of '27, c/o 2028)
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

  // 2. State (City, NJ or (NJ))
  const stateMatches = [...text.matchAll(/(?:,\s*|\()([A-Z]{2})(?:\)|\s|\.|,|$)/g)];
  for (const m of stateMatches) {
    if (US_STATES.has(m[1])) {
      fields.state = m[1];
      foundLabels.push(`State (${m[1]})`);
      break;
    }
  }

  // 3. Height (split into heightFeet & heightInches for AdminPanel)
  const heightMatch =
    text.match(/\b([4-6])\s*['’]\s*(1[0-1]|[0-9])\s*["”]?/) ||
    text.match(/\b(?:height|ht)\s*[:\-]?\s*([4-6])[-']\s*(1[0-1]|[0-9])\b/i);
  if (heightMatch) {
    fields.heightFeet = heightMatch[1];
    fields.heightInches = heightMatch[2];
    foundLabels.push(`Height (${heightMatch[1]}'${heightMatch[2]}")`);
  }

  // 4. Weight (e.g., 125 lbs, Weight: 125)
  const weightMatch =
    text.match(/\b([7-9]\d|1\d{2}|2[0-4]\d)\s*(?:lbs?\.?|pounds)\b/i) ||
    text.match(/\b(?:weight|wt)\s*[:\-]?\s*([7-9]\d|1\d{2}|2[0-4]\d)\b/i);
  if (weightMatch) {
    fields.weight = weightMatch[1];
    foundLabels.push(`Weight (${weightMatch[1]} lbs)`);
  }

  // 5. GPA (4.1 GPA, GPA: 3.85)
  const gpaMatch =
    text.match(/\bgpa\s*(?:of|:|-)?\s*([2-5]\.\d{1,2})\b/i) ||
    text.match(/\b([2-5]\.\d{1,2})\s*gpa\b/i);
  if (gpaMatch) {
    fields.gpa = gpaMatch[1];
    foundLabels.push(`GPA (${gpaMatch[1]})`);
  }

  // 6. SAT / ACT (maps to metrics.sat)
  const satMatch = text.match(/\bsat\s*[:\-]?\s*(1[0-6]\d{2}|[89]\d{2})\b/i) || text.match(/\b(1[0-6]\d{2})\s*sat\b/i);
  const actMatch = text.match(/\bact\s*[:\-]?\s*([1-3]\d)\b/i) || text.match(/\b([1-3]\d)\s*act\b/i);
  if (satMatch) {
    fields.sat = satMatch[1];
    foundLabels.push(`SAT (${satMatch[1]})`);
  } else if (actMatch) {
    fields.sat = actMatch[1];
    foundLabels.push(`ACT (${actMatch[1]})`);
  }

  // 7. Positions (matched to AdminPanel select options)
  const posMap = {
    QB: 'QB', QUARTERBACK: 'QB',
    WR: 'WR', 'WIDE RECEIVER': 'WR', RECEIVER: 'WR',
    RB: 'RB', 'RUNNING BACK': 'RB',
    TE: 'TE', 'TIGHT END': 'TE',
    C: 'C', CENTER: 'C',
    DB: 'DB', FS: 'DB', SS: 'DB', CB: 'DB', S: 'DB', SAFETY: 'DB', CORNERBACK: 'DB',
    LB: 'LB', OLB: 'LB', MLB: 'LB', ILB: 'LB', LINEBACKER: 'LB',
    RUSH: 'RUSH', RUSHER: 'RUSH', BLITZER: 'RUSH',
    ATH: 'ATH', ATHLETE: 'ATH'
  };
  const posRegex = /\b(QB|WR|RB|TE|DB|FS|SS|CB|LB|OLB|MLB|ILB|RUSH|RUSHER|ATH|Quarterback|Wide Receiver|Running Back|Tight End|Linebacker|Cornerback|Safety)\b/gi;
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
  if (detectedPositions[1]) {
    fields.secondaryPos = detectedPositions[1];
  }

  // 8. Embedded Links (Hudl, YouTube, Instagram, X/Twitter, TikTok)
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

  // 9. In-Season Stats
  const statMatchers = [
    { key: 'passYds', regex: /(?:pass(?:ing)?\s*(?:yds|yards)\s*[:\-]?\s*([\d,]+)|([\d,]+)\s*pass(?:ing)?\s*(?:yds|yards))/i },
    { key: 'passTds', regex: /(?:pass(?:ing)?\s*(?:tds|touchdowns)\s*[:\-]?\s*(\d+)|(\d+)\s*pass(?:ing)?\s*(?:tds|touchdowns))/i },
    { key: 'comp', regex: /(?:completions\s*[:\-]?\s*(\d+)|(\d+)\s*completions)/i },
    { key: 'rushYds', regex: /(?:rush(?:ing)?\s*(?:yds|yards)\s*[:\-]?\s*([\d,]+)|([\d,]+)\s*rush(?:ing)?\s*(?:yds|yards))/i },
    { key: 'rushTds', regex: /(?:rush(?:ing)?\s*(?:tds|touchdowns)\s*[:\-]?\s*(\d+)|(\d+)\s*rush(?:ing)?\s*(?:tds|touchdowns))/i },
    { key: 'rec', regex: /(?:receptions\s*[:\-]?\s*(\d+)|(\d+)\s*(?:receptions|catches))/i },
    { key: 'recYds', regex: /(?:rec(?:eiving)?\s*(?:yds|yards)\s*[:\-]?\s*([\d,]+)|([\d,]+)\s*rec(?:eiving)?\s*(?:yds|yards))/i },
    { key: 'recTds', regex: /(?:rec(?:eiving)?\s*(?:tds|touchdowns)\s*[:\-]?\s*(\d+)|(\d+)\s*rec(?:eiving)?\s*(?:tds|touchdowns))/i },
    { key: 'defInts', regex: /(?:interceptions\s*[:\-]?\s*(\d+)|(\d+)\s*(?:interceptions|ints))/i },
    { key: 'flagPullsPg', regex: /(?:flag\s*pulls\s*(?:\/g|per game)\s*[:\-]?\s*([\d.]+)|([\d.]+)\s*flag\s*pulls\s*(?:\/g|per game))/i },
    { key: 'pbu', regex: /(?:(?:passes\s*defended|pbu)\s*[:\-]?\s*(\d+)|(\d+)\s*(?:passes\s*defended|pbu))/i },
    { key: 'tfl', regex: /(?:(?:tfl|flag\s*pulls\s*for\s*loss)\s*[:\-]?\s*(\d+)|(\d+)\s*tfl)/i },
  ];

  let statsFoundCount = 0;
  statMatchers.forEach(({ key, regex }) => {
    const match = text.match(regex);
    if (match) {
      const rawNum = (match[1] || match[2] || '').replace(/,/g, '');
      if (rawNum) {
        parsedStats[key] = rawNum;
        statsFoundCount++;
      }
    }
  });
  if (statsFoundCount > 0) {
    foundLabels.push(`${statsFoundCount} Stat${statsFoundCount > 1 ? 's' : ''}`);
  }

  // 10. Athlete Name (clean 2-3 word name line, skipping site navigation)
  const skipLine = /hudl|maxpreps|skip to|log in|sign in|sign up|search|follow|highlights|schedule|stats|about|bio|menu|home|varsity|football|class of|gpa|http/i;
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  for (const line of lines.slice(0, 12)) {
    if (!skipLine.test(line) && /^[A-Z][a-z'-]+\s+[A-Z][a-z'-]+(?:\s+[A-Z][a-z'-]+)?$/.test(line)) {
      fields.name = line;
      foundLabels.unshift(`Name (${line})`);
      break;
    }
  }

  return { fields, parsedStats, foundLabels };
};

// Multi-Year In-Season Stat Schema (Matches ProfilePage.jsx)
const STAT_GROUPS = [
  {
    id: 'passing',
    title: 'Passing (QB)',
    fields: [
      { key: 'comp', label: 'Completions' },
      { key: 'att', label: 'Attempts' },
      { key: 'passYds', label: 'Passing Yds' },
      { key: 'passTds', label: 'Passing TDs' },
      { key: 'passInts', label: 'INTs Thrown' },
      { key: 'compPg', label: 'Comp / Game' },
      { key: 'attPg', label: 'Att / Game' },
      { key: 'passYdsPg', label: 'Pass Yds / Game' },
      { key: 'passTdsPg', label: 'Pass TDs / Game' },
      { key: 'passIntsPg', label: 'INTs / Game' },
    ],
  },
  {
    id: 'rushing',
    title: 'Rushing',
    fields: [
      { key: 'rushAtt', label: 'Rushes' },
      { key: 'rushYds', label: 'Total Rush Yds' },
      { key: 'rushYdsPg', label: 'Rush Yds / Game' },
      { key: 'rushTds', label: 'Rushing TDs' },
    ],
  },
  {
    id: 'receiving',
    title: 'Receiving',
    fields: [
      { key: 'rec', label: 'Receptions' },
      { key: 'recYds', label: 'Total Rec Yds' },
      { key: 'recYdsPg', label: 'Rec Yds / Game' },
      { key: 'recTds', label: 'Receiving TDs' },
    ],
  },
  {
    id: 'defense',
    title: 'Defense',
    fields: [
      { key: 'defInts', label: 'Interceptions' },
      { key: 'flagPullsPg', label: 'Flag Pulls / Game' },
      { key: 'pbu', label: 'Passes Defended' },
      { key: 'tfl', label: 'Flag Pulls for Loss' },
    ],
  },
];

const createEmptySeason = (year = String(new Date().getFullYear())) => ({
  year,
  comp: '', att: '', passYds: '', passTds: '', passInts: '',
  compPg: '', attPg: '', passYdsPg: '', passTdsPg: '', passIntsPg: '',
  rushAtt: '', rushYds: '', rushYdsPg: '', rushTds: '',
  rec: '', recYds: '', recYdsPg: '', recTds: '',
  defInts: '', flagPullsPg: '', pbu: '', tfl: '',
});

export const AdminPanel = ({ onBack }) => {
  const { app, appId, db, functions, storage, isFirebaseActive: dbConfigured, authRole, players, playerPiiById, scouts } = useApp();
  const isAdmin = authRole === 'admin';

  // Merge private playerPii fields in memory by playerId (Admin-only view)
  const adminPlayers = useMemo(
    () => players.map((p) => ({ ...p, ...(playerPiiById?.[p.id] || {}) })),
    [players, playerPiiById]
  );

  const [activeTab, setActiveTab] = useState('athlete');
  const [savingProfileInfo, setSavingProfileInfo] = useState(false);
  const [savingVerifiedMetrics, setSavingVerifiedMetrics] = useState(false);
  const [profileSaveStatus, setProfileSaveStatus] = useState(null);
  const [metricsSaveStatus, setMetricsSaveStatus] = useState(null);
  const [deletingAthlete, setDeletingAthlete] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [exportingCsv, setExportingCsv] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [recalcSummary, setRecalcSummary] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [selectedExistingId, setSelectedExistingId] = useState("");
  const [athleteSearchTerm, setAthleteSearchTerm] = useState("");
  const [visibilityFilter, setVisibilityFilter] = useState("all"); // 'all' | 'visible' | 'hidden'
  const [togglingHideId, setTogglingHideId] = useState(null);
  const [togglingFeaturedId, setTogglingFeaturedId] = useState(null);
  const [selfReportedModalPlayer, setSelfReportedModalPlayer] = useState(null);
  const [selfReportedNotice, setSelfReportedNotice] = useState('');
  const [pendingClaimsCount, setPendingClaimsCount] = useState(0);

  useEffect(() => {
    if (!isAdmin || !dbConfigured || !app || !appId) return undefined;
    let active = true;
    const fetchPendingCount = async () => {
      try {
        const fn = httpsCallable(functions || getFunctions(app), 'adminListPendingClaims');
        const res = await fn({ appId });
        if (active && typeof res?.data?.pendingCount === 'number') {
          setPendingClaimsCount(res.data.pendingCount);
        }
      } catch {
        // Non-blocking badge fetch
      }
    };
    fetchPendingCount();
    return () => {
      active = false;
    };
  }, [isAdmin, dbConfigured, app, appId, functions]);
  const [codeCopied, setCodeCopied] = useState(false);
  const [activeSeasonIdx, setActiveSeasonIdx] = useState(0);

  // --- QUICK AUTO-FILL (LINK + PASTE TEXT) STATE ---
  const [importMode, setImportMode] = useState('url'); // 'url' | 'text'
  const [importUrl, setImportUrl] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [importingProfile, setImportingProfile] = useState(false);
  const [importStatus, setImportStatus] = useState(null);
  
  const today = new Date().toISOString().split('T')[0];

  const createDefaultMetrics = () => ({
    name: '', primaryPos: 'QB', secondaryPos: '', gradYear: '', city: '', state: '', dnaTeam: 'None', externalClub: '',
    gpa: '', sat: '', twitter: '', instagram: '', youtube: '', tiktok: '', guardianEmail: '', athleteEmail: '', scoutNotes: '', heightFeet: '', heightInches: '', weight: '',
    sprint: '', sprintVerify: 'laser', shuttle: '', shuttleVerify: 'stopwatch', lDrill: '', lDrillVerify: 'stopwatch', mph: '', mphVerify: 'laser',
    broadFeet: '', broadInches: '', verticalInches: '', catchingPct: '', throwingPct: '', flagPullingPct: '', 
    hudlLink: '', yearlyStats: [createEmptySeason()],
    featured: false,
    featuredBlurb: '',
  
    combineLocation: '', combineDate: today, accessCode: generateRandomAccessCode()
  });

  const [metrics, setMetrics] = useState(() => createDefaultMetrics());

  const hiddenAthleteCount = useMemo(
    () => players.filter((p) => p.isHidden === true).length,
    [players]
  );
  const visibleAthleteCount = players.length - hiddenAthleteCount;

  const filteredAdminPlayers = useMemo(() => {
    let list = [...players];
    if (visibilityFilter === 'visible') {
      list = list.filter((p) => p.isHidden !== true);
    } else if (visibilityFilter === 'hidden') {
      list = list.filter((p) => p.isHidden === true);
    }
    if (athleteSearchTerm.trim()) {
      const q = athleteSearchTerm.trim().toLowerCase();
      list = list.filter((p) => (p.name || '').toLowerCase().includes(q));
    }
    return list.sort((a, b) => (a.name || '').split(' ').slice(-1)[0].localeCompare((b.name || '').split(' ').slice(-1)[0]));
  }, [players, athleteSearchTerm, visibilityFilter]);

  const selectedPlayerDoc = useMemo(
    () => (selectedExistingId ? players.find((p) => p.id === selectedExistingId) || null : null),
    [players, selectedExistingId]
  );

  const selectedHasUnverifiedSelfReported = useMemo(() => {
    if (!selectedPlayerDoc || selectedPlayerDoc.isVerified === true) return false;
    const hasSelfReported =
      hasVisibleSelfReportedMetrics(selectedPlayerDoc) ||
      Boolean(
        selectedPlayerDoc.selfReportedMetrics &&
        Object.values(selectedPlayerDoc.selfReportedMetrics).some(
          (v) => v !== null && v !== undefined && v !== ''
        )
      );
    const hasUnverifiedScore = Number(selectedPlayerDoc.dnaScore || 0) > 0;
    return hasSelfReported || hasUnverifiedScore;
  }, [selectedPlayerDoc]);

  const handleToggleHideAthlete = async (athlete) => {
    if (!athlete?.id || !dbConfigured || !db) return;
    setTogglingHideId(athlete.id);
    try {
      const rawPublicPlayer = players.find((p) => p.id === athlete.id) || null;
      const nextHidden = !(athlete.isHidden === true);
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'players', athlete.id), {
        ...buildLegacyPiiCleanupPatch(rawPublicPlayer),
        isHidden: nextHidden,
        updatedAt: Date.now(),
      });
    } catch (err) {
      alert('Failed to update athlete visibility: ' + err.message);
    } finally {
      setTogglingHideId(null);
    }
  };

  const handleToggleFeaturedAthlete = async (athlete) => {
    if (!athlete?.id || !dbConfigured || !db) return;
    setTogglingFeaturedId(athlete.id);
    try {
      const rawPublicPlayer = players.find((p) => p.id === athlete.id) || null;
      const nextFeatured = !Boolean(athlete.featured || athlete.isFeatured);
      await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'players', athlete.id), {
        ...buildLegacyPiiCleanupPatch(rawPublicPlayer),
        featured: nextFeatured,
        updatedAt: Date.now(),
      });
      if (selectedExistingId === athlete.id) {
        setMetrics((prev) => ({ ...prev, featured: nextFeatured }));
      }
    } catch (err) {
      alert('Failed to update Featured Athlete status: ' + err.message);
    } finally {
      setTogglingFeaturedId(null);
    }
  };

  // --- AUTO-FILL HANDLER 1: IMPORT FROM LINK ---
  const handleImportFromLink = async () => {
    if (!importUrl.trim()) return;
    setImportingProfile(true);
    setImportStatus(null);
    try {
      const importFn = httpsCallable(getFunctions(app), 'importExternalProfile');
      const { data } = await importFn({ url: importUrl.trim() });
      const found = data?.imported || {};
      const keys = Object.keys(found);

      if (keys.length === 0) {
        setImportStatus({
          type: 'error',
          text: 'Could not read public profile data from that link. Switch to "Paste Profile Text (Ctrl+A)" to pull all details directly.'
        });
      } else {
        setMetrics((prev) => ({
          ...prev,
          ...(found.name ? { name: found.name } : {}),
          ...(found.gradYear ? { gradYear: found.gradYear } : {}),
          ...(found.state ? { state: found.state.toUpperCase() } : {}),
          ...(found.primaryPos ? { primaryPos: normalizeAdminPos(found.primaryPos) } : {}),
          ...(found.hudlLink ? { hudlLink: found.hudlLink } : {}),
          ...(found.twitter ? { twitter: found.twitter } : {}),
          ...(found.instagram ? { instagram: found.instagram } : {}),
          ...(found.youtube ? { youtube: found.youtube } : {}),
          ...(found.tiktok ? { tiktok: found.tiktok } : {}),
        }));

        if (found.avatar) {
          setPhotoPreview(found.avatar);
        }

        setImportStatus({
          type: 'success',
          text: data?.fetchBlocked
            ? `Saved link (${keys.join(', ')}). That site blocked automatic scraping—switch to "Paste Profile Text (Ctrl+A)" to pull Height, Weight, GPA, Position, and Stats.`
            : `Auto-filled: ${keys.join(', ')}. Review the fields below and click Save Profile.`
        });
        setImportUrl('');
      }
    } catch (err) {
      setImportStatus({
        type: 'error',
        text: err.message || 'Failed to import link. Make sure importExternalProfile is deployed.'
      });
    } finally {
      setImportingProfile(false);
    }
  };

  // --- AUTO-FILL HANDLER 2: PARSE COPIED PROFILE TEXT ---
  const handleParsePastedText = () => {
    if (!pastedText.trim()) return;
    const { fields, parsedStats, foundLabels } = parsePastedProfileText(pastedText);

    if (foundLabels.length === 0) {
      setImportStatus({
        type: 'error',
        text: 'Could not detect profile info in that text. Open the Hudl or MaxPreps About/Bio page, press Ctrl+A then Ctrl+C, and paste again.'
      });
      return;
    }

    setMetrics((prev) => {
      const updatedSeasons = Array.isArray(prev.yearlyStats) && prev.yearlyStats.length > 0
        ? [...prev.yearlyStats]
        : [createEmptySeason()];

      if (Object.keys(parsedStats).length > 0) {
        const targetIdx = updatedSeasons[activeSeasonIdx] ? activeSeasonIdx : 0;
        updatedSeasons[targetIdx] = {
          ...updatedSeasons[targetIdx],
          ...parsedStats
        };
      }

      return {
        ...prev,
        ...fields,
        yearlyStats: updatedSeasons
      };
    });

    setImportStatus({
      type: 'success',
      text: `Parsed from text: ${foundLabels.join(', ')}. Review the fields below and click Save Profile.`
    });
    setPastedText('');
  };

  // --- ONE-CLICK RECALCULATE ALL RUSHLINE SCORES (v2.2 POSITION + GRADE ADJUSTED) ---
  const handleRecalculateAllScores = async () => {
    if (!dbConfigured || !db) return;
    if (!window.confirm(`Recalculate RushLine Scores (v${DNA_SCORE_VERSION}) across the full players collection (currently ${players.length} loaded)?`)) {
      return;
    }
    setRecalculating(true);
    setRecalcSummary(null);
    try {
      const summary = await recalculateAllPlayerScores({
        db,
        appId,
        buildCleanupPatch: buildLegacyPiiCleanupPatch,
      });
      setRecalcSummary({ type: 'success', ...summary });
    } catch (err) {
      console.error(`[RecalculateScores v${DNA_SCORE_VERSION}] Fatal error:`, err);
      setRecalcSummary({
        type: 'error',
        errorMessage: err?.message || 'Recalculation failed.',
      });
    } finally {
      setRecalculating(false);
    }
  };

  // --- ONE-CLICK BATCH LOCK & CSV EXPORT FOR MAIL MERGE ---
  const handleExportAccessCodesCSV = async () => {
    if (!adminPlayers || adminPlayers.length === 0) {
      alert("No athletes found in the database to export.");
      return;
    }

    setExportingCsv(true);
    try {
      const sorted = [...adminPlayers].sort((a, b) =>
        (a.name || '').split(' ').slice(-1)[0].localeCompare((b.name || '').split(' ').slice(-1)[0])
      );

      const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;

      const headers = [
        'Athlete Name',
        'Athlete First Name',
        'Grad Year',
        'Primary Position',
        'RushLine Score',
        'Access Code',
        'Guardian Email',
        'Athlete Email',
        'Direct Profile URL'
      ];

      const rows = [];

      for (const p of sorted) {
        const finalCode = p.accessCode || generateRandomAccessCode();

        if (!p.accessCode && dbConfigured && db && p.id) {
          try {
            await setDoc(
              doc(db, 'artifacts', appId, 'private', 'data', 'playerPii', p.id),
              {
                accessCode: finalCode,
                ...(p.athleteUid ? { athleteUid: p.athleteUid } : {}),
                ...(p.guardianUid ? { guardianUid: p.guardianUid } : {}),
                updatedAt: Date.now(),
              },
              { merge: true }
            );
          } catch (err) {
            console.error(`Failed to lock code for ${p.name}:`, err);
          }
        }

        const firstName = (p.name || '').trim().split(' ')[0] || '';
        const profileUrl = getPlayerProfileUrl(p.id);

        rows.push([
          escapeCsv(p.name || ''),
          escapeCsv(firstName),
          escapeCsv(p.gradYear || ''),
          escapeCsv(p.primaryPos || p.pos || ''),
          escapeCsv(p.dnaScore || '0.0'),
          escapeCsv(finalCode),
          escapeCsv(p.guardianEmail || p.parentEmail || ''),
          escapeCsv(p.athleteEmail || p.email || ''),
          escapeCsv(profileUrl)
        ].join(','));
      }

      const csvContent = [headers.join(','), ...rows].join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `DNA_Athlete_Access_Codes_${today}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      alert("Error exporting CSV: " + err.message);
    } finally {
      setExportingCsv(false);
    }
  };

  const handleSelectExisting = async (playerId) => {
    setSelectedExistingId(playerId);
    setCodeCopied(false);
    setActiveSeasonIdx(0);
    setImportStatus(null);
    setImportUrl('');
    setPastedText('');
    setProfileSaveStatus(null);
    setMetricsSaveStatus(null);

    if (!playerId) {
      setMetrics(createDefaultMetrics());
      setPhotoPreview(null);
      return;
    }

    const p = adminPlayers.find(player => player.id === playerId);
    if (p) {
      const lockedAccessCode = p.accessCode || generateRandomAccessCode();

      if (!p.accessCode && dbConfigured && db) {
        try {
          await setDoc(
            doc(db, 'artifacts', appId, 'private', 'data', 'playerPii', p.id),
            {
              accessCode: lockedAccessCode,
              ...(p.athleteUid ? { athleteUid: p.athleteUid } : {}),
              ...(p.guardianUid ? { guardianUid: p.guardianUid } : {}),
              updatedAt: Date.now(),
            },
            { merge: true }
          );
        } catch (err) {
          console.error("Auto-locking accessCode failed:", err);
        }
      }

      const existingSeasons = Array.isArray(p.yearlyStats) && p.yearlyStats.length > 0
        ? p.yearlyStats.map(s => ({ ...createEmptySeason(s.year), ...s }))
        : [createEmptySeason()];

      setMetrics({
        name: p.name || '', primaryPos: p.primaryPos || p.pos || 'QB', secondaryPos: p.secondaryPos || '', dnaTeam: p.dnaTeam || 'None', externalClub: p.externalClub || '',
        gradYear: p.gradYear || '', city: p.city || '', state: p.state || '', gpa: p.gpa || '', sat: p.sat || p.satAct || '',
        twitter: p.twitter || '', instagram: p.instagram || '', youtube: p.youtube || '', tiktok: p.tiktok || '',
        guardianEmail: p.guardianEmail || '', athleteEmail: p.athleteEmail || '',
        scoutNotes: p.scoutNotes || '', weight: p.weight || '', hudlLink: p.hudlLink || '',
        yearlyStats: existingSeasons,
        combineLocation: p.combineEvent?.location || p.combineLocation || '', combineDate: p.combineEvent?.date || p.combineDate || today,
        sprint: p.metrics?.sprint ? String(p.metrics.sprint).replace('s', '') : '', sprintVerify: p.speedVerifications?.sprint || 'laser',
        shuttle: p.metrics?.shuttle ? String(p.metrics.shuttle).replace('s', '') : '', shuttleVerify: p.speedVerifications?.shuttle || 'stopwatch',
        lDrill: p.metrics?.lDrill ? String(p.metrics.lDrill).replace('s', '') : '', lDrillVerify: p.speedVerifications?.lDrill || 'stopwatch',
        mph: p.metrics?.mph ? String(p.metrics.mph).replace(' mph', '') : '', mphVerify: p.speedVerifications?.mph || 'laser',
        verticalInches: p.metrics?.vertical ? String(p.metrics.vertical).replace('"', '') : '',
        heightFeet: p.height?.includes("'") ? p.height.split("'")[0] : '', heightInches: p.height?.includes("'") ? p.height.split("'")[1].replace('"', '') : '',
        broadFeet: p.metrics?.broad?.includes("'") ? p.metrics.broad.split("'")[0] : '', broadInches: p.metrics?.broad?.includes("'") ? p.metrics.broad.split("'")[1].replace('"', '') : '',
        catchingPct: p.metrics?.catching ? String(p.metrics.catching).replace('%', '') : '', throwingPct: p.metrics?.throwing ? String(p.metrics.throwing).replace('%', '') : '', flagPullingPct: p.metrics?.flag ? String(p.metrics.flag).replace('%', '') : '',
        featured: Boolean(p.featured),
        featuredBlurb: p.featuredBlurb || '',
        accessCode: lockedAccessCode
      });
      setPhotoPreview(p.avatar || null);
    }
  };

  const handleCopyAccessCode = () => {
    if (!metrics.accessCode) return;
    navigator.clipboard.writeText(metrics.accessCode);
    setCodeCopied(true);
    setTimeout(() => setCodeCopied(false), 2000);
  };

  const handlePhotoCapture = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width, height = img.height;
          if (width > height) { if (width > 400) { height *= 400 / width; width = 400; } } else { if (height > 400) { width *= 400 / height; height = 400; } }
          canvas.width = width; canvas.height = height; canvas.getContext('2d').drawImage(img, 0, 0, width, height);
          setPhotoPreview(canvas.toDataURL('image/jpeg', 0.7));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    }
  };

  const parsePositiveNum = (val) => {
    const n = Number(String(val ?? '').replace(/[^0-9.]/g, ''));
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

  // ACTION 1: Save ONLY non-metric profile metadata (never alters dnaScore, combine metrics, selfReportedMetrics, or isVerified)
  const handleSaveProfileInfo = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (savingProfileInfo) return;
    setSavingProfileInfo(true);
    setProfileSaveStatus(null);
    try {
      const auth = getAuth(app);
      if (!auth.currentUser) {
        setProfileSaveStatus({ type: 'error', text: 'Firebase Error: No secure session.' });
        alert('Firebase Error: No secure session.');
        setSavingProfileInfo(false);
        return;
      }

      const trimmedName = (metrics.name || '').trim();
      if (!trimmedName) {
        setProfileSaveStatus({ type: 'error', text: 'Athlete name is required.' });
        setSavingProfileInfo(false);
        return;
      }

      const existingPlayer = selectedExistingId
        ? adminPlayers.find((p) => p.id === selectedExistingId)
        : null;

      const finalAccessCode = String(
        existingPlayer?.accessCode || metrics.accessCode || generateRandomAccessCode()
      ).trim();
      const cleanGuardianEmail = (metrics.guardianEmail || '').trim();
      const cleanAthleteEmail = (metrics.athleteEmail || '').trim();
      const formattedHeight =
        metrics.heightFeet || metrics.heightInches
          ? `${metrics.heightFeet || 0}'${metrics.heightInches || 0}"`
          : '';

      // Strictly non-metric public profile payload (never includes dnaScore, metrics,
      // speedVerifications, combineEvent, combineLocation, combineDate, combineHistory,
      // selfReportedMetrics, isVerified, or any PII keys)
      const profilePayload = {
        name: trimmedName,
        primaryPos: metrics.primaryPos,
        secondaryPos: metrics.secondaryPos,
        gradYear: Number(metrics.gradYear) || 2028,
        city: (metrics.city || '').trim(),
        state: (metrics.state || '').trim().toUpperCase(),
        dnaTeam: metrics.dnaTeam,
        externalClub: metrics.externalClub,
        gpa: metrics.gpa,
        sat: metrics.sat,
        satAct: metrics.sat,
        twitter: (metrics.twitter || '').trim(),
        instagram: (metrics.instagram || '').trim(),
        youtube: (metrics.youtube || '').trim(),
        tiktok: (metrics.tiktok || '').trim(),
        hasGuardianEmail: Boolean(cleanGuardianEmail),
        scoutNotes: metrics.scoutNotes,
        hudlLink: normalizeHighlightUrlForSave(metrics.hudlLink),
        yearlyStats: metrics.yearlyStats || [],
        height: formattedHeight,
        weight: parsePositiveNum(metrics.weight),
        featured: Boolean(metrics.featured),
        featuredBlurb: (metrics.featuredBlurb || '').trim(),
        updatedAt: Date.now(),
      };

      // Private PII payload stored strictly in artifacts/{appId}/private/data/playerPii/{playerId}
      const piiPayload = {
        guardianEmail: cleanGuardianEmail,
        athleteEmail: cleanAthleteEmail,
        accessCode: finalAccessCode,
        ...(existingPlayer?.athleteUid ? { athleteUid: existingPlayer.athleteUid } : {}),
        ...(existingPlayer?.guardianUid ? { guardianUid: existingPlayer.guardianUid } : {}),
        updatedAt: Date.now(),
      };

      if (dbConfigured && db) {
        let finalAvatarUrl = existingPlayer?.avatar || '';
        let avatarChanged = false;
        if (photoPreview && photoPreview.startsWith('data:image')) {
          const storageRef = ref(storage, `avatars/${Date.now()}_${trimmedName.replace(/\s+/g, '_')}.jpg`);
          await uploadString(storageRef, photoPreview, 'data_url');
          finalAvatarUrl = await getDownloadURL(storageRef);
          avatarChanged = true;
        } else {
          const safePreview = safeHttpUrl(photoPreview) || '';
          if (safePreview && safePreview !== (existingPlayer?.avatar || '')) {
            finalAvatarUrl = safePreview;
            avatarChanged = true;
          }
        }
        if (avatarChanged) {
          profilePayload.avatar = finalAvatarUrl;
        }

        const batch = writeBatch(db);
        if (selectedExistingId) {
          const rawPublicPlayer = players.find((p) => p.id === selectedExistingId) || null;
          const legacyPiiCleanup = buildLegacyPiiCleanupPatch(rawPublicPlayer);
          const existingPiiDoc = playerPiiById?.[selectedExistingId] || null;
          const piiFieldsChanged =
            !existingPiiDoc ||
            String(existingPiiDoc.guardianEmail || '') !== cleanGuardianEmail ||
            String(existingPiiDoc.athleteEmail || '') !== cleanAthleteEmail ||
            String(existingPiiDoc.accessCode || '') !== finalAccessCode ||
            (existingPlayer?.athleteUid
              ? String(existingPiiDoc.athleteUid || '') !== String(existingPlayer.athleteUid)
              : false) ||
            (existingPlayer?.guardianUid
              ? String(existingPiiDoc.guardianUid || '') !== String(existingPlayer.guardianUid)
              : false);

          const playerDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'players', selectedExistingId);
          batch.update(playerDocRef, {
            ...profilePayload,
            ...legacyPiiCleanup,
          });
          if (piiFieldsChanged) {
            const piiDocRef = doc(db, 'artifacts', appId, 'private', 'data', 'playerPii', selectedExistingId);
            batch.set(piiDocRef, piiPayload, { merge: true });
          }
          await batch.commit();
          setProfileSaveStatus({
            type: 'success',
            text: `Saved profile info for ${trimmedName}. RushLine Score and verification status were untouched.`,
          });
        } else {
          const newPlayerRef = doc(collection(db, 'artifacts', appId, 'public', 'data', 'players'));
          const newPiiRef = doc(db, 'artifacts', appId, 'private', 'data', 'playerPii', newPlayerRef.id);
          batch.set(newPlayerRef, {
            ...profilePayload,
            avatar: finalAvatarUrl,
            isHidden: false,
            views: 0,
            createdAt: Date.now(),
          });
          batch.set(newPiiRef, piiPayload, { merge: true });
          await batch.commit();
          setSelectedExistingId(newPlayerRef.id);
          setProfileSaveStatus({
            type: 'success',
            text: `Created profile for ${trimmedName} (Family Access Code: ${finalAccessCode}). You can now optionally log official combine metrics below.`,
          });
        }
      }
    } catch (err) {
      setProfileSaveStatus({ type: 'error', text: `Error saving profile info: ${err.message}` });
      alert('Error saving profile info: ' + err.message);
    }
    setSavingProfileInfo(false);
  };

  // ACTION 2: Save ONLY official verified combine metrics, history, recalculated dnaScore (v2.1), and isVerified: true
  const handleSaveVerifiedMetrics = async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (savingVerifiedMetrics) return;
    setMetricsSaveStatus(null);

    if (!selectedExistingId) {
      setMetricsSaveStatus({
        type: 'error',
        text: 'Select an existing athlete or click "Save Profile Info" above first before saving verified combine metrics.',
      });
      return;
    }

    setSavingVerifiedMetrics(true);
    try {
      const auth = getAuth(app);
      if (!auth.currentUser) {
        setMetricsSaveStatus({ type: 'error', text: 'Firebase Error: No secure session.' });
        alert('Firebase Error: No secure session.');
        setSavingVerifiedMetrics(false);
        return;
      }

      const existingPlayer = adminPlayers.find((p) => p.id === selectedExistingId);
      let historyPool = existingPlayer?.combineHistory ? [...existingPlayer.combineHistory] : [];
      if (historyPool.length > 0 && historyPool[historyPool.length - 1].date === metrics.combineDate) {
        historyPool.pop();
      }

      const safeMin = (arr) => {
        const valid = arr.filter((v) => Number.isFinite(v) && v > 0);
        return valid.length > 0 ? Math.min(...valid) : 0;
      };
      const safeMax = (arr) => {
        const valid = arr.filter((v) => Number.isFinite(v) && v > 0);
        return valid.length > 0 ? Math.max(...valid) : 0;
      };

      const bestSprint = safeMin([...historyPool.map((item) => parsePositiveNum(item.metrics?.sprint)), parsePositiveNum(metrics.sprint)]);
      const bestShuttle = safeMin([...historyPool.map((item) => parsePositiveNum(item.metrics?.shuttle)), parsePositiveNum(metrics.shuttle)]);
      const bestLDrill = safeMin([...historyPool.map((item) => parsePositiveNum(item.metrics?.lDrill)), parsePositiveNum(metrics.lDrill)]);
      const bestMph = safeMax([...historyPool.map((item) => parsePositiveNum(item.metrics?.mph)), parsePositiveNum(metrics.mph)]);
      const currentBroadInches = (parsePositiveNum(metrics.broadFeet) * 12) + parsePositiveNum(metrics.broadInches);
      const catchingVal = parsePositiveNum(metrics.catchingPct);
      const throwingVal = parsePositiveNum(metrics.throwingPct);
      const flagVal = parsePositiveNum(metrics.flagPullingPct);
      const verticalVal = parsePositiveNum(metrics.verticalInches);

      const hasAnyCombineMetric = (
        bestSprint > 0 || bestShuttle > 0 || bestLDrill > 0 || bestMph > 0 ||
        catchingVal > 0 || throwingVal > 0 || flagVal > 0 || currentBroadInches > 0 || verticalVal > 0
      );

      if (!hasAnyCombineMetric) {
        setMetricsSaveStatus({
          type: 'error',
          text: 'Enter at least one official combine measurement before saving verified metrics & score.',
        });
        setSavingVerifiedMetrics(false);
        return;
      }

      const currentEntry = {
        date: metrics.combineDate || today,
        metrics: {
          sprint: metrics.sprint,
          shuttle: metrics.shuttle,
          lDrill: metrics.lDrill,
          broad: (metrics.broadFeet || metrics.broadInches) ? `${metrics.broadFeet || 0}'${metrics.broadInches || 0}"` : '',
          vertical: metrics.verticalInches ? `${metrics.verticalInches}"` : '',
          catching: metrics.catchingPct,
          throwing: metrics.throwingPct,
          flag: metrics.flagPullingPct,
        },
      };

      const result = calculateDNAScore({
        player: {
          primaryPos: existingPlayer?.primaryPos || metrics.primaryPos,
          gradYear: Number(existingPlayer?.gradYear || metrics.gradYear) || 0,
          speedVerifications: {
            sprint: metrics.sprintVerify,
            shuttle: metrics.shuttleVerify,
            lDrill: metrics.lDrillVerify,
          },
          combineHistory: [...historyPool, currentEntry],
          combineDate: currentEntry.date,
          metrics: currentEntry.metrics,
        },
      });
      const computedScore = result.score;
      const divisionScale = result.isMS ? `MS Grade ${result.grade}` : 'HS';

      const newCombineRecord = {
        location: metrics.combineLocation || 'RushLine Verified Clinic',
        date: metrics.combineDate || today,
        timestamp: new Date().toLocaleTimeString(),
        dnaScore: computedScore,
        speedVerifications: {
          sprint: metrics.sprintVerify,
          shuttle: metrics.shuttleVerify,
          lDrill: metrics.lDrillVerify,
          mph: metrics.mphVerify,
        },
        metrics: {
          sprint: metrics.sprint ? `${Number(metrics.sprint).toFixed(2)}s` : '',
          shuttle: metrics.shuttle ? `${Number(metrics.shuttle).toFixed(2)}s` : '',
          lDrill: metrics.lDrill ? `${Number(metrics.lDrill).toFixed(2)}s` : '',
          mph: metrics.mph ? `${metrics.mph} mph` : '',
          broad: (metrics.broadFeet || metrics.broadInches) ? `${metrics.broadFeet || 0}'${metrics.broadInches || 0}"` : '',
          vertical: metrics.verticalInches ? `${metrics.verticalInches}"` : '',
          catching: metrics.catchingPct ? `${metrics.catchingPct}%` : '',
          throwing: metrics.throwingPct ? `${metrics.throwingPct}%` : '',
          flag: metrics.flagPullingPct ? `${metrics.flagPullingPct}%` : '',
        },
      };

      const updatedHistory = existingPlayer?.combineHistory ? [...existingPlayer.combineHistory] : [];
      if (updatedHistory.length > 0 && updatedHistory[updatedHistory.length - 1].date === newCombineRecord.date) {
        updatedHistory[updatedHistory.length - 1] = newCombineRecord;
      } else {
        updatedHistory.push(newCombineRecord);
      }

      // Strictly verified combine payload (never touches profile bio/metadata, selfReportedMetrics, or playerPii)
      const verifiedMetricsPayload = {
        dnaScore: computedScore,
        dnaScoreVersion: DNA_SCORE_VERSION,
        dnaTier: result.tier,
        divisionScale: result.isMS ? 'MS' : 'HS',
        isVerified: true,
        combineEvent: { location: newCombineRecord.location, date: newCombineRecord.date },
        combineLocation: newCombineRecord.location,
        combineDate: newCombineRecord.date,
        speedVerifications: newCombineRecord.speedVerifications,
        metrics: newCombineRecord.metrics,
        combineHistory: updatedHistory,
        updatedAt: Date.now(),
      };

      if (dbConfigured && db) {
        const rawPublicPlayer = players.find((p) => p.id === selectedExistingId) || null;
        const legacyPiiCleanup = buildLegacyPiiCleanupPatch(rawPublicPlayer);
        const playerDocRef = doc(db, 'artifacts', appId, 'public', 'data', 'players', selectedExistingId);
        await updateDoc(playerDocRef, {
          ...verifiedMetricsPayload,
          ...legacyPiiCleanup,
        });
      }

      setMetricsSaveStatus({
        type: 'success',
        text: `Saved verified metrics for ${existingPlayer?.name || metrics.name}! Official RushLine Score: ${computedScore}${divisionScale ? ` (${divisionScale} Scale)` : ''} — marked RushLine Verified.`,
      });
    } catch (err) {
      setMetricsSaveStatus({ type: 'error', text: `Error saving verified metrics: ${err.message}` });
      alert('Error saving verified metrics: ' + err.message);
    }
    setSavingVerifiedMetrics(false);
  };

  const deleteAthlete = async () => {
    if (!selectedExistingId || deletingAthlete) return;
    if (!window.confirm(`Delete ${metrics.name}? This will permanently remove their profile and linked login account.`)) return;
    setDeletingAthlete(true);
    setDeleteError('');
    try {
      if (dbConfigured && app) {
        const targetPlayer = players.find((p) => p.id === selectedExistingId);
        const fnInstance = functions || getFunctions(app);
        const callAdminDeleteUser = httpsCallable(fnInstance, 'adminDeleteUser');
        await callAdminDeleteUser({
          targetUid: targetPlayer?.athleteUid || '',
          playerId: selectedExistingId,
          appId,
        });
      }
      setMetrics(createDefaultMetrics());
      setSelectedExistingId("");
      setPhotoPreview(null);
      setActiveSeasonIdx(0);
      setImportStatus(null);
    } catch (err) {
      const message = err?.message || 'Failed to delete athlete profile and account.';
      setDeleteError(message);
      alert('Error deleting athlete: ' + message);
    } finally {
      setDeletingAthlete(false);
    }
  };

  const previewEmbed = getHighlightEmbed(metrics.hudlLink);
  const previewEmbedUrl = previewEmbed?.type === 'iframe' ? previewEmbed.embedUrl : null;
  const previewSafeUrl = previewEmbed?.externalUrl || safeHttpUrl(metrics.hudlLink);

  return (
    <div className="max-w-4xl mx-auto p-4 py-8 animate-in fade-in">
      <div className="flex justify-between items-center mb-8">
        <button onClick={onBack} className="font-semibold flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 transition-colors"><ChevronLeft size={18} /> Return to Hub</button>
      </div>

      <div className="flex flex-wrap gap-2 sm:gap-2.5 mb-8 bg-[#0A192F] p-2 rounded-2xl shadow-md border border-[#132F4C]">
         <button onClick={() => setActiveTab('athlete')} className={`flex-1 py-3 px-3 rounded-xl text-xs font-bold uppercase tracking-widest flex justify-center items-center gap-2 transition-all font-display ${activeTab === 'athlete' ? 'bg-[#132F4C] text-white border-b-[3px] border-[#00E5FF] shadow-md' : 'text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50 border-b-[3px] border-transparent'}`}><Activity size={16} className={`hidden sm:block ${activeTab === 'athlete' ? 'text-[#00E5FF]' : ''}`}/> Athlete Entry</button>
         <button onClick={() => setActiveTab('news')} className={`flex-1 py-3 px-3 rounded-xl text-xs font-bold uppercase tracking-widest flex justify-center items-center gap-2 transition-all font-display ${activeTab === 'news' ? 'bg-[#132F4C] text-white border-b-[3px] border-[#00E5FF] shadow-md' : 'text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50 border-b-[3px] border-transparent'}`}><Megaphone size={16} className={`hidden sm:block ${activeTab === 'news' ? 'text-[#00E5FF]' : ''}`}/> Post News</button>
         <button onClick={() => setActiveTab('scouts')} className={`flex-1 py-3 px-3 rounded-xl text-xs font-bold uppercase tracking-widest flex justify-center items-center gap-2 transition-all font-display ${activeTab === 'scouts' ? 'bg-[#132F4C] text-white border-b-[3px] border-[#00E5FF] shadow-md' : 'text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50 border-b-[3px] border-transparent'}`}>
           <Building size={16} className={`hidden sm:block ${activeTab === 'scouts' ? 'text-[#00E5FF]' : ''}`}/> Manage Scouts {scouts.filter(s => !s.approved).length > 0 && <span className="bg-[#00E5FF] text-[#0A192F] font-black rounded-full px-2 py-0.5 text-[10px]">{scouts.filter(s => !s.approved).length}</span>}
         </button>
         <button onClick={() => setActiveTab('colleges')} className={`flex-1 py-3 px-3 rounded-xl text-xs font-bold uppercase tracking-widest flex justify-center items-center gap-2 transition-all font-display ${activeTab === 'colleges' ? 'bg-[#132F4C] text-white border-b-[3px] border-[#00E5FF] shadow-md' : 'text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50 border-b-[3px] border-transparent'}`}>
          <GraduationCap size={16} className={`hidden sm:block ${activeTab === 'colleges' ? 'text-[#00E5FF]' : ''}`}/> Manage Colleges
         </button>
         <button onClick={() => setActiveTab('camps')} className={`flex-1 py-3 px-3 rounded-xl text-xs font-bold uppercase tracking-widest flex justify-center items-center gap-2 transition-all font-display ${activeTab === 'camps' ? 'bg-[#132F4C] text-white border-b-[3px] border-[#00E5FF] shadow-md' : 'text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50 border-b-[3px] border-transparent'}`}>
          <Calendar size={16} className={`hidden sm:block ${activeTab === 'camps' ? 'text-[#00E5FF]' : ''}`}/> Camps &amp; Clinics
         </button>
         <button
           type="button"
           data-testid="admin-tab-claims"
           onClick={() => setActiveTab('claims')}
           className={`flex-1 py-3 px-3 rounded-xl text-xs font-bold uppercase tracking-widest flex justify-center items-center gap-2 transition-all font-display ${activeTab === 'claims' ? 'bg-[#132F4C] text-white border-b-[3px] border-[#00E5FF] shadow-md' : 'text-[#B8C4D0] hover:text-white hover:bg-[#132F4C]/50 border-b-[3px] border-transparent'}`}
         >
          <ShieldCheck size={16} className={`hidden sm:block ${activeTab === 'claims' ? 'text-[#00E5FF]' : ''}`}/> Pending Claims
          {pendingClaimsCount > 0 && (
            <span
              data-testid="admin-tab-claims-badge"
              className="bg-[#00E5FF] text-[#0A192F] font-black rounded-full px-2 py-0.5 text-[10px] tabular-nums"
            >
              {pendingClaimsCount}
            </span>
          )}
         </button>
      </div>

      <div className="bg-white border border-slate-200/80 rounded-2xl shadow-xs p-6 md:p-10">
        {activeTab === 'athlete' && (
           <div className="animate-in fade-in slide-in-from-left-4">
              
              {/* ATHLETE SELECTOR + BATCH EXPORT CSV BUTTON */}
              <div className="bg-slate-50/70 p-6 rounded-2xl mb-6 border border-[#B8C4D0]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                  <label className="text-xs font-extrabold uppercase tracking-widest text-[#0A192F]">
                    Select Existing Athlete (Or Create New)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRecalculateAllScores}
                      disabled={recalculating}
                      className="bg-[#0A192F] hover:bg-[#132F4C] border border-[#00E5FF]/50 disabled:bg-slate-400 text-white text-[10px] font-bold uppercase tracking-wider px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 transition-all shadow-sm shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
                    >
                      {recalculating ? (
                        <><Loader2 size={14} className="animate-spin text-[#00E5FF]" /> Recalculating...</>
                      ) : (
                        <><RefreshCw size={14} className="text-[#00E5FF]" /> Recalculate All Scores</>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleExportAccessCodesCSV}
                      disabled={exportingCsv}
                      className="bg-[#132F4C] hover:bg-[#0A192F] disabled:bg-slate-400 text-white text-[10px] font-bold uppercase tracking-wider px-4 py-2.5 rounded-xl flex items-center justify-center gap-2 transition-all shadow-sm shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
                    >
                      {exportingCsv ? (
                        <><Loader2 size={14} className="animate-spin" /> Locking & Exporting...</>
                      ) : (
                        <><Download size={14} className="text-[#00E5FF]" /> Lock & Export All Codes (CSV)</>
                      )}
                    </button>
                  </div>
                </div>

                {recalcSummary && (
                  <div
                    data-testid="recalc-scores-summary"
                    className={`mb-4 rounded-xl border p-4 text-xs ${
                      recalcSummary.type === 'error'
                        ? 'bg-red-50 border-red-200 text-red-800'
                        : 'bg-white border-[#00E5FF]/50 text-[#0A192F] shadow-2xs'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-2 flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#0A192F] text-[#00E5FF] font-extrabold uppercase tracking-wider text-[10px]">
                            RushLine Score v{recalcSummary.scoreVersion || DNA_SCORE_VERSION}
                          </span>
                          <span className="font-extrabold text-[#0A192F]">
                            {recalcSummary.type === 'error'
                              ? 'Recalculation Failed'
                              : `Processed ${recalcSummary.totalFetched} Athlete Profiles (${recalcSummary.updatedCount} updated + ${recalcSummary.unchangedCount} unchanged + ${recalcSummary.skippedCount} skipped = ${recalcSummary.totalFetched})`}
                          </span>
                        </div>

                        {recalcSummary.type === 'error' ? (
                          <p className="font-medium text-red-700">{recalcSummary.errorMessage}</p>
                        ) : (
                          <>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 tabular-nums">
                              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Total Fetched</div>
                                <div className="text-base font-black text-[#0A192F]">{recalcSummary.totalFetched}</div>
                              </div>
                              <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg px-3 py-2">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Updated</div>
                                <div className="text-base font-black text-emerald-900">{recalcSummary.updatedCount}</div>
                                <div className="text-[10px] font-semibold text-emerald-800">
                                  {recalcSummary.verifiedUpdated} verified · {recalcSummary.selfReportedUpdated} self-reported
                                </div>
                              </div>
                              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Unchanged</div>
                                <div className="text-base font-black text-[#0A192F]">{recalcSummary.unchangedCount}</div>
                                <div className="text-[10px] font-semibold text-slate-600">
                                  {recalcSummary.verifiedUnchanged} verified · {recalcSummary.selfReportedUnchanged} self-reported
                                </div>
                              </div>
                              <div className="bg-amber-50/70 border border-amber-200 rounded-lg px-3 py-2">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Skipped</div>
                                <div className="text-base font-black text-amber-950">{recalcSummary.skippedCount}</div>
                                <div className="text-[10px] font-semibold text-amber-900">
                                  {recalcSummary.skippedReasons.no_metrics} no metrics · {recalcSummary.skippedReasons.missing_verified_metrics} missing verified
                                  {recalcSummary.skippedReasons.missing_position > 0 ? ` · ${recalcSummary.skippedReasons.missing_position} missing pos` : ''}
                                  {recalcSummary.skippedReasons.error > 0 ? ` · ${recalcSummary.skippedReasons.error} errors` : ''}
                                </div>
                              </div>
                            </div>
                            <div className="text-[11px] font-medium text-slate-600 tabular-nums">
                              Score value changed: <strong className="text-[#0A192F]">{recalcSummary.scoreValueChangedCount}</strong> · v{recalcSummary.scoreVersion} metadata sync only: <strong className="text-[#0A192F]">{recalcSummary.metadataOnlyUpdatedCount}</strong>
                              {recalcSummary.defaultedPositionCount > 0 ? (
                                <> · Defaulted missing position to ATH: <strong className="text-[#0A192F]">{recalcSummary.defaultedPositionCount}</strong></>
                              ) : null}
                            </div>
                            {Array.isArray(recalcSummary.errors) && recalcSummary.errors.length > 0 && (
                              <div className="mt-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-800 text-[11px] space-y-1">
                                <div className="font-bold">Per-document errors ({recalcSummary.errors.length}):</div>
                                {recalcSummary.errors.slice(0, 5).map((e, idx) => (
                                  <div key={`${e.id}-${idx}`} className="font-mono text-[10px]">
                                    {e.name} ({e.id}): {e.code} — {e.message}
                                  </div>
                                ))}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setRecalcSummary(null)}
                        className="text-[10px] font-bold uppercase tracking-wider text-slate-500 hover:text-[#0A192F] px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 shrink-0"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-3 mb-3">
                  <div className="relative flex-1 min-w-0">
                    <Search className="absolute left-4 top-1/2 transform -translate-y-1/2 text-slate-400" size={18} />
                    <input
                      type="text"
                      placeholder="Search athlete by name..."
                      className="w-full bg-white border border-[#B8C4D0] rounded-xl pl-12 pr-4 py-3 text-sm font-medium text-[#0A192F] focus:ring-2 focus:ring-[#00E5FF]/30 focus:border-[#00E5FF] transition-all focus:outline-none"
                      value={athleteSearchTerm}
                      onChange={(e) => setAthleteSearchTerm(e.target.value)}
                    />
                  </div>
                  <div className="inline-flex bg-white p-1 rounded-xl border border-[#B8C4D0] shrink-0 self-start sm:self-auto">
                    {[
                      { id: 'all', label: `All (${players.length})` },
                      { id: 'visible', label: `Visible (${visibleAthleteCount})` },
                      { id: 'hidden', label: `Hidden (${hiddenAthleteCount})` },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setVisibilityFilter(opt.id)}
                        className={`px-3 py-2 rounded-lg text-[10px] font-extrabold uppercase tracking-wider transition-colors whitespace-nowrap ${
                          visibilityFilter === opt.id
                            ? opt.id === 'hidden'
                              ? 'bg-amber-500 text-white shadow-2xs'
                              : 'bg-[#0A192F] text-[#00E5FF] shadow-2xs'
                            : 'text-slate-600 hover:text-[#0A192F]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <select className="w-full bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-900 font-semibold focus:ring-2 focus:ring-[#00E5FF]/30 transition-all focus:outline-none mb-4" value={selectedExistingId} onChange={(e) => handleSelectExisting(e.target.value)}>
                  <option value="">+ Create Brand New Athlete</option>
                  {filteredAdminPlayers.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.isHidden === true ? '[HIDDEN] ' : ''}{p.name} ({p.gradYear})
                    </option>
                  ))}
                </select>

                {/* ATHLETE MANAGEMENT & VISIBILITY LIST */}
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50/80 border-b border-slate-200 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-500">
                      Athlete Directory ({filteredAdminPlayers.length})
                    </span>
                    <span className="text-[10px] font-semibold text-slate-400">
                      Click row to edit • Toggle Hide to remove from public &amp; scout views
                    </span>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {filteredAdminPlayers.length === 0 ? (
                      <p className="p-6 text-center text-xs font-medium text-slate-400">
                        No athletes match this search or visibility filter.
                      </p>
                    ) : (
                      filteredAdminPlayers.map((p) => {
                        const isHidden = p.isHidden === true;
                        const isFeatured = Boolean(p.featured || p.isFeatured);
                        const isSelected = selectedExistingId === p.id;
                        const isToggling = togglingHideId === p.id;
                        const isTogglingFeatured = togglingFeaturedId === p.id;
                        return (
                          <div
                            key={p.id}
                            onClick={() => handleSelectExisting(p.id)}
                            className={`px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-slate-100'
                                : isHidden
                                ? 'bg-slate-50/90 hover:bg-slate-100/80'
                                : 'bg-white hover:bg-slate-50'
                            }`}
                          >
                            <div className={`flex items-center gap-3 min-w-0 flex-1 ${isHidden ? 'opacity-65' : ''}`}>
                              <AthleteAvatar
                                src={p.avatar || p.photo || p.photoUrl}
                                alt={p.name}
                                sizeClass="w-9 h-9"
                                className={isHidden ? 'grayscale' : ''}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className="text-sm font-bold text-[#0A192F] font-display uppercase truncate"
                                  >
                                    {p.name}
                                  </span>
                                  {isHidden && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 text-[9px] font-extrabold uppercase tracking-wider shrink-0">
                                      <EyeOff size={10} /> HIDDEN
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] font-semibold text-slate-400 truncate">
                                  {p.primaryPos || p.pos || 'ATH'} • Class of {p.gradYear || 'N/A'} {p.state ? `• ${p.state}` : ''}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {isAdmin && (
                                <button
                                  type="button"
                                  data-testid={`admin-toggle-featured-${p.id}`}
                                  disabled={isTogglingFeatured}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleFeaturedAthlete(p);
                                  }}
                                  title={isFeatured ? 'Unpin from Featured Athletes banner' : 'Pin as Featured Athlete'}
                                  className={`px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider border inline-flex items-center gap-1 transition-colors shrink-0 cursor-pointer ${
                                    isFeatured
                                      ? 'bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] border-[#00E5FF]'
                                      : 'bg-white hover:bg-slate-100 text-slate-600 hover:text-[#0A192F] border-slate-300'
                                  }`}
                                >
                                  {isTogglingFeatured ? (
                                    <Loader2 size={11} className="animate-spin" />
                                  ) : (
                                    <Star size={11} className={isFeatured ? 'fill-[#0A192F]' : ''} aria-hidden="true" />
                                  )}
                                  <span className="hidden md:inline">{isFeatured ? 'Featured' : 'Feature'}</span>
                                </button>
                              )}

                              {isAdmin && (
                                <button
                                  type="button"
                                  data-testid={`admin-edit-self-reported-${p.id}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelfReportedModalPlayer(p);
                                  }}
                                  title="Inspect, edit, or clear athlete-submitted self-reported metrics"
                                  className={`px-2.5 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider border inline-flex items-center gap-1 transition-colors shrink-0 cursor-pointer ${
                                    hasVisibleSelfReportedMetrics(p)
                                      ? 'bg-[#0A192F] hover:bg-[#132F4C] text-[#00E5FF] border-[#0A192F]'
                                      : 'bg-white hover:bg-[#0A192F] text-[#0A192F] hover:text-[#00E5FF] border-slate-300 hover:border-[#0A192F]'
                                  }`}
                                >
                                  <Edit3 size={11} aria-hidden="true" />
                                  <span className="hidden sm:inline">Edit Self-Reported</span>
                                  <span className="sm:hidden">Self-Rep</span>
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={isToggling}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleHideAthlete(p);
                                }}
                                title={isHidden ? 'Unhide profile in public & scout views' : 'Hide profile from public & scout views'}
                                className={`px-3 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wider border inline-flex items-center gap-1.5 transition-colors shrink-0 ${
                                  isHidden
                                    ? 'bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border-emerald-200 hover:border-emerald-600'
                                    : 'bg-slate-50 hover:bg-amber-50 text-slate-600 hover:text-amber-700 border-slate-200 hover:border-amber-200'
                                }`}
                              >
                                {isToggling ? (
                                  <Loader2 size={12} className="animate-spin" />
                                ) : isHidden ? (
                                  <><Eye size={12} /> Unhide</>
                                ) : (
                                  <><EyeOff size={12} /> Hide</>
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {selfReportedNotice && (
                  <div
                    role="status"
                    data-testid="admin-self-reported-notice"
                    className="mt-4 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs font-bold text-emerald-800 flex items-center justify-between gap-2"
                  >
                    <span>{selfReportedNotice}</span>
                    <button
                      type="button"
                      onClick={() => setSelfReportedNotice('')}
                      className="text-emerald-700 hover:text-emerald-900 text-[10px] uppercase tracking-wider font-extrabold"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {selectedPlayerDoc && isAdmin && (
                  <div className="mt-4 bg-[#F8FAFC] border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs font-semibold text-[#0A192F]">
                      <strong>{selectedPlayerDoc.name}</strong> —{' '}
                      {hasVisibleSelfReportedMetrics(selectedPlayerDoc)
                        ? 'has athlete-submitted metrics on file.'
                        : 'no athlete-submitted metrics currently saved.'}
                    </div>
                    <button
                      type="button"
                      data-testid="admin-selected-edit-self-reported"
                      onClick={() => setSelfReportedModalPlayer(selectedPlayerDoc)}
                      className="px-3.5 py-2 rounded-lg bg-[#0A192F] hover:bg-[#132F4C] text-[#00E5FF] text-[10px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer"
                    >
                      <Edit3 size={12} aria-hidden="true" /> Edit Self-Reported
                    </button>
                  </div>
                )}

                {selectedPlayerDoc?.isHidden === true && (
                  <div className="mt-4 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                      <EyeOff size={15} className="text-amber-600 shrink-0" />
                      <span>
                        <strong>{selectedPlayerDoc.name}</strong> is currently <strong>HIDDEN</strong> from public leaderboards and scout portals.
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={togglingHideId === selectedPlayerDoc.id}
                      onClick={() => handleToggleHideAthlete(selectedPlayerDoc)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors shrink-0"
                    >
                      {togglingHideId === selectedPlayerDoc.id ? <Loader2 size={12} className="animate-spin" /> : <Eye size={12} />} Unhide Profile
                    </button>
                  </div>
                )}
              </div>

              {/* BULK CLINIC CSV CODE GENERATOR */}
              <AdminClinicCsvUploadCard
                appId={appId}
                app={app}
                db={db}
                functions={functions}
                dbConfigured={dbConfigured}
                players={players}
                playerPiiById={playerPiiById}
              />

              {/* MERGE DUPLICATE ATHLETE RECORDS */}
              <AdminMergeProfilesCard
                appId={appId}
                app={app}
                functions={functions}
                dbConfigured={dbConfigured}
                players={players}
                playerPiiById={playerPiiById}
                onMerged={({ sourcePlayerId, targetPlayerId }) => {
                  if (selectedExistingId === sourcePlayerId) {
                    setSelectedExistingId(targetPlayerId);
                  }
                }}
              />

              {/* QUICK AUTO-FILL FROM HUDL / MAXPREPS / PASTE TEXT */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-2xl p-5 mb-8 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-widest text-[#007A99] flex items-center gap-1.5">
                    <Sparkles size={14} /> Quick Auto-Fill Prospect
                  </span>
                  <div className="inline-flex bg-white p-0.5 rounded-lg border border-slate-200">
                    <button
                      type="button"
                      onClick={() => { setImportMode('url'); setImportStatus(null); }}
                      className={`px-3 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider transition-colors ${
                        importMode === 'url' ? 'bg-[#0A192F] text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Paste Link
                    </button>
                    <button
                      type="button"
                      onClick={() => { setImportMode('text'); setImportStatus(null); }}
                      className={`px-3 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider transition-colors ${
                        importMode === 'text' ? 'bg-[#0A192F] text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Paste Profile Text (Ctrl+A)
                    </button>
                  </div>
                </div>

                {importMode === 'url' ? (
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="url"
                      placeholder="Paste public Hudl profile, highlight video, MaxPreps, or social URL..."
                      value={importUrl}
                      onChange={(e) => setImportUrl(e.target.value)}
                      className="flex-1 bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#00E5FF]"
                    />
                    <button
                      type="button"
                      onClick={handleImportFromLink}
                      disabled={importingProfile || !importUrl.trim()}
                      className="bg-slate-900 hover:bg-[#132F4C] disabled:bg-slate-400 text-white text-[11px] font-bold uppercase tracking-wider px-5 py-2.5 rounded-xl flex items-center justify-center gap-1.5 transition-colors shrink-0 shadow-sm"
                    >
                      {importingProfile ? <><Loader2 size={14} className="animate-spin" /> Importing...</> : <><Sparkles size={14} /> Auto-Fill Link</>}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <textarea
                      rows={3}
                      placeholder="Open a Hudl or MaxPreps profile page, press Ctrl+A then Ctrl+C, and paste here (Ctrl+V) to auto-fill Name, Grad Year, State, Position, Height, Weight, GPA, SAT/ACT, and Stats..."
                      value={pastedText}
                      onChange={(e) => setPastedText(e.target.value)}
                      className="w-full bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#00E5FF]"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleParsePastedText}
                        disabled={!pastedText.trim()}
                        className="bg-slate-900 hover:bg-[#132F4C] disabled:bg-slate-400 text-white text-[11px] font-bold uppercase tracking-wider px-5 py-2.5 rounded-xl flex items-center justify-center gap-1.5 transition-colors shadow-sm"
                      >
                        <Sparkles size={14} /> Parse & Auto-Fill Form
                      </button>
                    </div>
                  </div>
                )}

                {importStatus && (
                  <p className={`text-xs font-bold ${importStatus.type === 'success' ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {importStatus.text}
                  </p>
                )}
              </div>

              <div className="space-y-10">
                {/* SECTION 1: PROFILE INFO, BIO, SOCIALS & FILM (NEVER MODIFIES SCORE OR VERIFICATION) */}
                <form onSubmit={handleSaveProfileInfo} className="space-y-8">
                {/* FEATURED ATHLETE SPOTLIGHT TOGGLE */}
              <div className="bg-slate-50/70 border border-slate-200 rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(metrics.featured)}
                      onChange={(e) =>
                        setMetrics({ ...metrics, featured: e.target.checked })
                      }
                      className="w-5 h-5 rounded border-slate-300 text-amber-500 focus:ring-amber-400"
                    />
                    <div>
                      <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-900">
                        Pin as Featured Athlete on Landing Page
                      </span>
                      <span className="block text-[10px] font-semibold text-slate-500">
                        Spotlights this athlete in the banner above the National Leaderboard.
                      </span>
                    </div>
                  </label>

                  {selectedPlayerDoc && isAdmin && (
                    <button
                      type="button"
                      data-testid="admin-selected-toggle-featured"
                      disabled={togglingFeaturedId === selectedPlayerDoc.id}
                      onClick={() => handleToggleFeaturedAthlete(selectedPlayerDoc)}
                      className={`px-3.5 py-2 rounded-xl text-[10px] font-extrabold uppercase tracking-wider border inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer ${
                        Boolean(selectedPlayerDoc.featured || selectedPlayerDoc.isFeatured)
                          ? 'bg-[#0A192F] hover:bg-[#132F4C] text-[#00E5FF] border-[#0A192F]'
                          : 'bg-[#00E5FF] hover:bg-[#33ECFF] text-[#0A192F] border-[#00E5FF]'
                      }`}
                    >
                      {togglingFeaturedId === selectedPlayerDoc.id ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Star size={12} className={Boolean(selectedPlayerDoc.featured || selectedPlayerDoc.isFeatured) ? 'fill-[#00E5FF]' : ''} aria-hidden="true" />
                      )}
                      {Boolean(selectedPlayerDoc.featured || selectedPlayerDoc.isFeatured) ? 'Unfeature Now' : 'Feature Now'}
                    </button>
                  )}
                </div>

                {metrics.featured && (
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-widest text-slate-600 mb-1">
                      Optional Spotlight Blurb (1–2 sentences)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Blazing 4.72 laser 40 and 18 TDs this spring—top 2027 WR prospect."
                      value={metrics.featuredBlurb || ''}
                      onChange={(e) =>
                        setMetrics({ ...metrics, featuredBlurb: e.target.value })
                      }
                      className="w-full bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#00E5FF]"
                    />
                  </div>
                )}
              </div>
                {/* SECURE ACCESS CODE */}
                <div className="bg-slate-50/70 border border-slate-200 p-6 rounded-2xl flex flex-col md:flex-row justify-between items-center gap-4">
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2 uppercase tracking-tight">
                      <Key size={16} className="text-emerald-600" /> Permanent Family Access Code
                    </h3>
                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-1">
                      This code is permanently locked to this athlete. Share it with the family to claim their account.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="bg-white border border-slate-200 rounded-xl px-6 py-3 text-2xl font-black text-emerald-600 tracking-widest select-all font-metric">
                      {metrics.accessCode}
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyAccessCode}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-3.5 rounded-xl text-xs uppercase tracking-wider flex items-center gap-1.5 transition-colors shadow-sm"
                    >
                      {codeCopied ? <><Check size={15} /> Copied</> : <><Copy size={15} /> Copy</>}
                    </button>
                  </div>
                </div>

                {/* BASIC IDENTITY */}
                <div className="flex flex-col sm:flex-row items-center gap-8 bg-slate-50/70 p-6 rounded-2xl border border-slate-200">
                  <div className="relative w-36 h-36 bg-white rounded-2xl border-2 border-dashed border-slate-200 flex flex-col items-center justify-center overflow-hidden shrink-0 group hover:border-[#007A99] transition-colors cursor-pointer">
                     {photoPreview ? <img src={photoPreview} alt="Athlete photo preview" className="w-full h-full object-cover" /> : <div className="text-center p-2"><Camera className="w-8 h-8 mx-auto text-slate-300 mb-2 group-hover:text-[#007A99] transition-colors" /></div>}
                     <input type="file" accept="image/*" onChange={handlePhotoCapture} className="absolute inset-0 opacity-0 cursor-pointer" />
                  </div>
                  <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-5">
                     <div className="sm:col-span-2"><InputLabel>Name</InputLabel><FormInput required value={metrics.name} onChange={e => setMetrics({...metrics, name: e.target.value})} /></div>
                     <div><InputLabel>Primary Position</InputLabel><select className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold focus:ring-2 focus:ring-[#00E5FF]/30 transition-all focus:outline-none" value={metrics.primaryPos} onChange={e => setMetrics({...metrics, primaryPos: e.target.value})}>{["QB", "RB", "WR", "TE", "C", "DB", "LB", "RUSH", "ATH"].map(pos => <option key={pos} value={pos}>{pos}</option>)}</select></div>
                     <div><InputLabel>Secondary Position</InputLabel><select className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold focus:ring-2 focus:ring-[#00E5FF]/30 transition-all focus:outline-none" value={metrics.secondaryPos} onChange={e => setMetrics({...metrics, secondaryPos: e.target.value})}><option value="">None</option>{["QB", "RB", "WR", "TE", "C", "DB", "LB", "RUSH", "ATH"].map(pos => <option key={pos} value={pos}>{pos}</option>)}</select></div>
                     <div><InputLabel>Grad Year</InputLabel><FormInput required type="number" value={metrics.gradYear} onChange={e => setMetrics({...metrics, gradYear: e.target.value})} /></div>
                     <div><InputLabel>City</InputLabel><FormInput type="text" placeholder="e.g. Hoboken" value={metrics.city} onChange={e => setMetrics({...metrics, city: e.target.value})} /></div>
                     <div><InputLabel>State</InputLabel><FormInput required maxLength="2" placeholder="NJ" value={metrics.state} onChange={e => setMetrics({...metrics, state: e.target.value.toUpperCase()})} /></div>
                     <div><InputLabel>Height</InputLabel><div className="flex gap-2"><FormInput type="number" placeholder="Ft" className="w-1/2" value={metrics.heightFeet} onChange={e => setMetrics({...metrics, heightFeet: e.target.value})} /><FormInput type="number" placeholder="In" className="w-1/2" value={metrics.heightInches} onChange={e => setMetrics({...metrics, heightInches: e.target.value})} /></div></div>
                     <div><InputLabel>Weight (lbs)</InputLabel><FormInput type="number" placeholder="e.g. 125" value={metrics.weight} onChange={e => setMetrics({...metrics, weight: e.target.value})} /></div>
                  </div>
                </div>

                {/* CLUB TEAM ASSIGNMENT */}
                <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
                  <h3 className="text-xs font-extrabold uppercase tracking-widest mb-6 flex items-center gap-2 text-[#007A99]"><Users size={16} /> Club Team Assignment</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div>
                      <InputLabel>DNA Roster (Tournament Teams)</InputLabel>
                      <select className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#00E5FF]/20 transition-all" value={metrics.dnaTeam} onChange={e => setMetrics({...metrics, dnaTeam: e.target.value})}>
                        <option value="None">Not Assigned</option><option value="DNA 18U Elite">DNA 18U Elite</option><option value="DNA 18U Select">DNA 18U Select</option><option value="DNA 15U Elite">DNA 15U Elite</option><option value="DNA 15U Select">DNA 15U Select</option><option value="DNA 12U">DNA 12U</option>
                      </select>
                    </div>
                    <div><InputLabel>3rd Party / External Club</InputLabel><FormInput type="text" placeholder="e.g. Next Level Athletics" value={metrics.externalClub} onChange={e => setMetrics({...metrics, externalClub: e.target.value})} /></div>
                  </div>
                </div>

                {/* ACADEMIC, SOCIAL MEDIA & RECRUITING */}
                <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
                  <h3 className="text-xs font-extrabold uppercase tracking-widest mb-6 flex items-center gap-2 text-[#007A99]"><GraduationCap size={16} /> Academic, Social & Recruiting</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-5">
                    <div><InputLabel>GPA</InputLabel><FormInput type="number" step="0.01" value={metrics.gpa} onChange={e => setMetrics({...metrics, gpa: e.target.value})} /></div>
                    <div><InputLabel>SAT/ACT</InputLabel><FormInput type="text" value={metrics.sat} onChange={e => setMetrics({...metrics, sat: e.target.value})} /></div>
                    <div><InputLabel>Twitter / X</InputLabel><FormInput type="text" placeholder="@handle" value={metrics.twitter} onChange={e => setMetrics({...metrics, twitter: e.target.value})} /></div>
                    <div><InputLabel>Instagram</InputLabel><FormInput type="text" placeholder="@handle" value={metrics.instagram} onChange={e => setMetrics({...metrics, instagram: e.target.value})} /></div>
                    <div><InputLabel>YouTube Channel / Handle</InputLabel><FormInput type="text" placeholder="https://youtube.com/@..." value={metrics.youtube} onChange={e => setMetrics({...metrics, youtube: e.target.value})} /></div>
                    <div><InputLabel>TikTok</InputLabel><FormInput type="text" placeholder="@handle" value={metrics.tiktok} onChange={e => setMetrics({...metrics, tiktok: e.target.value})} /></div>
                    <div><InputLabel>Guardian Email (Parent)</InputLabel><FormInput type="email" value={metrics.guardianEmail} onChange={e => setMetrics({...metrics, guardianEmail: e.target.value})} /></div>
                    <div><InputLabel>Athlete Email (Player)</InputLabel><FormInput type="email" value={metrics.athleteEmail} onChange={e => setMetrics({...metrics, athleteEmail: e.target.value})} /></div>
                  </div>
                  <div><InputLabel>Scout Notes</InputLabel><textarea className="w-full bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm font-medium focus:ring-2 focus:ring-[#00E5FF]/30 transition-all focus:outline-none min-h-[100px]" value={metrics.scoutNotes} onChange={e => setMetrics({...metrics, scoutNotes: e.target.value})} /></div>
                </div>

                {/* MEDIA (LIVE EMBED PREVIEW) & MULTI-YEAR IN-SEASON STATS */}
                <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
                  <h3 className="text-xs font-extrabold uppercase tracking-widest mb-6 flex items-center gap-2 text-amber-500"><Trophy size={16} /> Game Film & Multi-Year In-Season Stats</h3>
                  
                  {/* Highlight Video Input + Live Embedded Preview */}
                  <div className="mb-6 space-y-3">
                    <div className="space-y-1.5">
                      <InputLabel>Highlight Tape (YouTube / Hudl / Google Drive / FieldLevel URL or Embed Code)</InputLabel>
                      <HighlightLinkHelp />
                      <FormInput
                        type="text"
                        placeholder="Paste YouTube, Hudl, Google Drive, or FieldLevel URL — or <iframe src=&quot;...&quot;> embed code"
                        value={metrics.hudlLink}
                        onChange={e => setMetrics({...metrics, hudlLink: e.target.value})}
                      />
                    </div>
                    {metrics.hudlLink && (
                      previewEmbedUrl ? (
                        <div className="w-full max-w-md space-y-2">
                          <div className="relative w-full aspect-video rounded-2xl overflow-hidden bg-slate-950 border border-slate-200 shadow-sm">
                            <iframe
                              src={previewEmbedUrl}
                              title="Highlight Video Preview"
                              loading="lazy"
                              referrerPolicy="strict-origin-when-cross-origin"
                              sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox"
                              className="absolute inset-0 w-full h-full"
                              frameBorder="0"
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                              allowFullScreen
                            />
                          </div>
                          {previewEmbed?.externalUrl && (
                            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500">
                              <span>{previewEmbed.label} (inline embed)</span>
                              <a
                                href={previewEmbed.externalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-bold text-[#007A99] hover:text-[#0A192F]"
                              >
                                {previewEmbed.ctaLabel} ↗
                              </a>
                            </div>
                          )}
                        </div>
                      ) : previewEmbed?.type === 'link' && previewEmbed.externalUrl ? (
                        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-[#F8FAFC] p-4 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#0A192F] text-[#00E5FF] text-[10px] font-extrabold uppercase tracking-wider">
                              {previewEmbed.label}
                            </span>
                            <p className="text-[11px] font-medium text-slate-600 mt-1">
                              Saves as a branded external link card (cannot be framed inline).
                            </p>
                          </div>
                          <a
                            href={previewEmbed.externalUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-2 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-white text-[11px] font-bold shrink-0 whitespace-nowrap transition-colors"
                          >
                            {previewEmbed.ctaLabel} ↗
                          </a>
                        </div>
                      ) : previewSafeUrl ? (
                        <p className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2">
                          Unrecognized embed format — this will save as a clickable{' '}
                          <a
                            href={previewSafeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline text-[#007A99]"
                          >
                            external link
                          </a>
                          , but won't play inline.
                        </p>
                      ) : (
                        <p className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2">
                          Invalid link format — only valid http:// or https:// URLs are allowed.
                        </p>
                      )
                    )}
                  </div>

                  {/* Multi-Year In-Season Stats Editor */}
                  <div className="pt-4 border-t border-slate-100">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
                        In-Season Stats (By Year • Leave Blank to Hide on Profile)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const nextYear = String((Number(metrics.yearlyStats?.[0]?.year) || new Date().getFullYear()) - 1);
                          const updated = [...(metrics.yearlyStats || []), createEmptySeason(nextYear)];
                          setMetrics({ ...metrics, yearlyStats: updated });
                          setActiveSeasonIdx(updated.length - 1);
                        }}
                        className="text-[10px] font-bold uppercase tracking-wider bg-slate-900 hover:bg-[#132F4C] text-white px-3 py-1.5 rounded-lg transition-colors"
                      >
                        + Add Season
                      </button>
                    </div>

                    {/* Season Tabs */}
                    <div className="flex flex-wrap items-center gap-2 mb-4">
                      {(metrics.yearlyStats || []).map((season, idx) => (
                        <div key={idx} className="flex items-center">
                          <button
                            type="button"
                            onClick={() => setActiveSeasonIdx(idx)}
                            className={`px-3 py-1.5 rounded-l-lg text-xs font-extrabold uppercase transition-colors ${
                              activeSeasonIdx === idx ? 'bg-[#0A192F] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {season.year || `Season ${idx + 1}`}
                          </button>
                          {(metrics.yearlyStats || []).length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const updated = metrics.yearlyStats.filter((_, i) => i !== idx);
                                setMetrics({ ...metrics, yearlyStats: updated });
                                setActiveSeasonIdx(0);
                              }}
                              className="px-2 py-1.5 rounded-r-lg bg-rose-50 hover:bg-rose-500 text-rose-500 hover:text-white text-xs font-bold transition-colors"
                              title="Remove Season"
                            >
                              ×
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Active Season Fields */}
                    {metrics.yearlyStats?.[activeSeasonIdx] && (
                      <div className="space-y-4 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                        <div className="w-40">
                          <InputLabel>Season Year</InputLabel>
                          <FormInput
                            type="text"
                            placeholder="e.g. 2026"
                            className="bg-white py-2 font-black"
                            value={metrics.yearlyStats[activeSeasonIdx].year}
                            onChange={e => {
                              const updated = [...metrics.yearlyStats];
                              updated[activeSeasonIdx] = { ...updated[activeSeasonIdx], year: e.target.value };
                              setMetrics({ ...metrics, yearlyStats: updated });
                            }}
                          />
                        </div>

                        {STAT_GROUPS.map(group => (
                          <div key={group.id} className="pt-3 border-t border-slate-200/70">
                            <span className="block text-[10px] font-black text-[#007A99] uppercase tracking-widest mb-2.5">
                              {group.title}
                            </span>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                              {group.fields.map(field => (
                                <div key={field.key}>
                                  <label className="text-[9px] font-bold text-slate-500 uppercase tracking-wider block mb-1 truncate">
                                    {field.label}
                                  </label>
                                  <input
                                    type="number"
                                    step="any"
                                    placeholder="-"
                                    value={metrics.yearlyStats[activeSeasonIdx][field.key] ?? ''}
                                    onChange={e => {
                                      const updated = [...metrics.yearlyStats];
                                      updated[activeSeasonIdx] = {
                                        ...updated[activeSeasonIdx],
                                        [field.key]: e.target.value,
                                      };
                                      setMetrics({ ...metrics, yearlyStats: updated });
                                    }}
                                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-bold focus:outline-none focus:border-[#00E5FF]"
                                  />
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {profileSaveStatus && (
                  <div
                    data-testid="admin-profile-save-status"
                    className={`rounded-xl px-4 py-3 text-xs font-semibold border ${
                      profileSaveStatus.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-700'
                    }`}
                  >
                    {profileSaveStatus.text}
                  </div>
                )}

                {deleteError && (
                  <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold px-4 py-3 rounded-xl">
                    {deleteError}
                  </div>
                )}

                {/* ACTION 1: SAVE PROFILE INFO ONLY */}
                <div className="bg-slate-50/80 border border-slate-200 rounded-2xl p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-extrabold uppercase tracking-wider text-[#0A192F]">
                        Save Profile Info Only
                      </p>
                      <p className="text-[11px] font-medium text-slate-600 mt-0.5">
                        Updates bio, school, highlight film, socials, height/weight, and stats without touching RushLine Score or verification status.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3 sm:gap-4">
                    <button
                      type="submit"
                      data-testid="admin-save-profile-info"
                      disabled={savingProfileInfo || savingVerifiedMetrics || deletingAthlete}
                      className="flex-1 min-w-[200px] bg-[#0A192F] hover:bg-[#132F4C] disabled:opacity-60 hover:-translate-y-0.5 transition-all text-white font-bold py-4 px-6 rounded-xl shadow-md inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {savingProfileInfo ? (
                        <><Loader2 size={16} className="animate-spin text-[#00E5FF]" /> Saving Profile Info...</>
                      ) : (
                        <>Save Profile Info</>
                      )}
                    </button>
                    {selectedPlayerDoc && (
                      <button
                        type="button"
                        disabled={togglingHideId === selectedPlayerDoc.id || deletingAthlete}
                        onClick={() => handleToggleHideAthlete(selectedPlayerDoc)}
                        className={`px-6 py-4 hover:-translate-y-0.5 transition-all font-bold rounded-xl border inline-flex items-center justify-center gap-2 cursor-pointer ${
                          selectedPlayerDoc.isHidden === true
                            ? 'bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border-emerald-200 hover:border-emerald-600'
                            : 'bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-white border-amber-200 hover:border-amber-500'
                        }`}
                      >
                        {togglingHideId === selectedPlayerDoc.id ? (
                          <Loader2 size={16} className="animate-spin" />
                        ) : selectedPlayerDoc.isHidden === true ? (
                          <><Eye size={16} /> Unhide</>
                        ) : (
                          <><EyeOff size={16} /> Hide</>
                        )}
                      </button>
                    )}
                    {selectedExistingId && (
                      <button
                        type="button"
                        disabled={deletingAthlete}
                        onClick={deleteAthlete}
                        className="px-8 py-4 hover:-translate-y-0.5 disabled:opacity-60 transition-all text-white font-bold rounded-xl shadow-md bg-rose-500 hover:bg-rose-600 cursor-pointer"
                      >
                        {deletingAthlete ? 'Deleting...' : 'Delete'}
                      </button>
                    )}
                  </div>
                </div>
                </form>

                {/* SECTION 2: OFFICIAL VERIFIED COMBINE METRICS & SCORE (SEPARATE SAVE ACTION) */}
                <form
                  onSubmit={handleSaveVerifiedMetrics}
                  data-testid="admin-verified-metrics-section"
                  className="bg-white border-2 border-[#0A192F] rounded-2xl p-6 space-y-6 shadow-xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
                    <div>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0A192F] text-[#00E5FF] text-[10px] font-extrabold uppercase tracking-wider">
                        <ShieldCheck size={13} aria-hidden="true" /> Official Verified Combine Metrics
                      </span>
                      <h3 className="text-base font-extrabold text-[#0A192F] tracking-tight mt-2">
                        Combine Measurements &amp; Official RushLine Score
                      </h3>
                      <p className="text-xs font-medium text-slate-600 mt-0.5">
                        Saving this section recalculates RushLine Score (v2.2) and marks the athlete RushLine Verified. Profile bio and self-reported metrics stay untouched.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-center">
                      {selectedPlayerDoc ? (
                        <>
                          <span
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-extrabold uppercase tracking-wider border tabular-nums ${
                              selectedPlayerDoc.isVerified
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {selectedPlayerDoc.isVerified
                              ? `Verified • Score ${Number(selectedPlayerDoc.dnaScore || 0).toFixed(1)}`
                              : 'Currently Unverified'}
                          </span>
                          {isAdmin && (
                            <button
                              type="button"
                              data-testid="admin-verified-section-edit-self-reported"
                              onClick={() => setSelfReportedModalPlayer(selectedPlayerDoc)}
                              className="px-3 py-1.5 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-[#00E5FF] text-[10px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <Edit3 size={12} aria-hidden="true" /> Edit Self-Reported Metrics
                            </button>
                          )}
                        </>
                      ) : (
                        <span className="inline-flex items-center px-3 py-1.5 rounded-xl text-[11px] font-bold uppercase tracking-wider bg-slate-100 text-slate-600 border border-slate-200">
                          Select or Save Profile First
                        </span>
                      )}
                    </div>
                  </div>

                  {/* COMBINE DETAILS */}
                  <div className="bg-slate-50/70 p-5 rounded-2xl border border-slate-200">
                    <h4 className="text-xs font-extrabold uppercase tracking-widest mb-5 flex items-center gap-2 text-[#0A192F]"><MapPin size={16} /> Combine Details</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      <div><InputLabel>Location</InputLabel><FormInput type="text" placeholder="e.g. Horseshoe Lake Turf, NJ" value={metrics.combineLocation} onChange={e => setMetrics({...metrics, combineLocation: e.target.value})} /></div>
                      <div><InputLabel>Date</InputLabel><FormInput type="date" value={metrics.combineDate} onChange={e => setMetrics({...metrics, combineDate: e.target.value})} /></div>
                    </div>
                  </div>

                  {/* SPEED VERIFICATIONS */}
                  <div className="bg-slate-50/70 p-5 rounded-2xl border border-slate-200">
                    <h4 className="text-xs font-extrabold uppercase tracking-widest mb-5 flex items-center gap-2 text-[#007A99]"><Zap size={16} /> Speed Verifications</h4>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
                      <div>
                        <InputLabel>40-Yd (Sec)</InputLabel><FormInput type="number" step="0.01" value={metrics.sprint} onChange={e => setMetrics({...metrics, sprint: e.target.value})} />
                        <select className="w-full mt-2 bg-white border border-slate-200 text-[10px] font-bold p-2 rounded-lg" value={metrics.sprintVerify} onChange={e => setMetrics({...metrics, sprintVerify: e.target.value})}><option value="laser">Laser</option><option value="stopwatch">Hand-Timed</option><option value="standard">RushLine Verified</option></select>
                      </div>
                      <div>
                        <InputLabel>5-10-5 (Sec)</InputLabel><FormInput type="number" step="0.01" value={metrics.shuttle} onChange={e => setMetrics({...metrics, shuttle: e.target.value})} />
                        <select className="w-full mt-2 bg-white border border-slate-200 text-[10px] font-bold p-2 rounded-lg" value={metrics.shuttleVerify} onChange={e => setMetrics({...metrics, shuttleVerify: e.target.value})}><option value="stopwatch">Hand-Timed</option><option value="laser">Laser</option><option value="standard">RushLine Verified</option></select>
                      </div>
                      <div>
                        <InputLabel>L Drill (Sec)</InputLabel><FormInput type="number" step="0.01" value={metrics.lDrill} onChange={e => setMetrics({...metrics, lDrill: e.target.value})} />
                        <select className="w-full mt-2 bg-white border border-slate-200 text-[10px] font-bold p-2 rounded-lg" value={metrics.lDrillVerify} onChange={e => setMetrics({...metrics, lDrillVerify: e.target.value})}><option value="stopwatch">Hand-Timed</option><option value="laser">Laser</option><option value="standard">RushLine Verified</option></select>
                      </div>
                      <div>
                        <InputLabel>Max Speed (MPH)</InputLabel><FormInput type="number" step="0.1" value={metrics.mph} onChange={e => setMetrics({...metrics, mph: e.target.value})} />
                        <select className="w-full mt-2 bg-white border border-slate-200 text-[10px] font-bold p-2 rounded-lg" value={metrics.mphVerify} onChange={e => setMetrics({...metrics, mphVerify: e.target.value})}><option value="laser">Laser</option><option value="stopwatch">Hand-Timed</option><option value="standard">RushLine Verified</option></select>
                      </div>
                    </div>
                  </div>

                  {/* OFFICIAL SKILLS & EXPLOSIVENESS */}
                  <div className="bg-slate-50/70 p-5 rounded-2xl border border-slate-200">
                    <h4 className="text-xs font-extrabold uppercase tracking-widest mb-5 flex items-center gap-2 text-[#007A99]"><Ruler size={16} /> Official Skills &amp; Explosiveness</h4>
                    <div className="grid grid-cols-2 md:grid-cols-5 gap-5">
                      <div><InputLabel>Catching %</InputLabel><FormInput type="number" value={metrics.catchingPct} onChange={e => setMetrics({...metrics, catchingPct: e.target.value})} /></div>
                      <div><InputLabel>Throwing %</InputLabel><FormInput type="number" value={metrics.throwingPct} onChange={e => setMetrics({...metrics, throwingPct: e.target.value})} /></div>
                      <div><InputLabel>Flag Pull %</InputLabel><FormInput type="number" value={metrics.flagPullingPct} onChange={e => setMetrics({...metrics, flagPullingPct: e.target.value})} /></div>
                      <div><InputLabel>Broad Jump</InputLabel><div className="flex gap-2"><FormInput type="number" placeholder="Ft" className="w-1/2" value={metrics.broadFeet} onChange={e => setMetrics({...metrics, broadFeet: e.target.value})} /><FormInput type="number" placeholder="In" className="w-1/2" value={metrics.broadInches} onChange={e => setMetrics({...metrics, broadInches: e.target.value})} /></div></div>
                      <div><InputLabel>Vertical (Inches)</InputLabel><FormInput type="number" step="0.1" value={metrics.verticalInches} onChange={e => setMetrics({...metrics, verticalInches: e.target.value})} /></div>
                    </div>
                  </div>

                  {selectedHasUnverifiedSelfReported && (
                    <div
                      data-testid="admin-unverified-supersede-banner"
                      className="rounded-xl bg-amber-50 border border-amber-300 px-4 py-3.5 flex items-start gap-3"
                    >
                      <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                      <div className="text-xs text-amber-900 space-y-1">
                        <p className="font-extrabold uppercase tracking-wider text-amber-950">
                          Confirm Verified Override of Athlete-Submitted / Unverified Score
                        </p>
                        <p className="font-medium leading-relaxed">
                          This athlete currently has athlete-submitted metrics or an unverified score on file. Clicking <strong>Save Verified Metrics &amp; Score</strong> will mark her profile <strong>RushLine Verified</strong> and supersede her displayed score with the official verified RushLine Score while leaving her self-reported metrics record untouched.
                        </p>
                      </div>
                    </div>
                  )}

                  {!selectedExistingId && (
                    <p className="text-xs font-semibold text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3">
                      Select an existing athlete above—or click <strong>Save Profile Info</strong> first for a new athlete—before saving official verified combine metrics.
                    </p>
                  )}

                  {metricsSaveStatus && (
                    <div
                      data-testid="admin-metrics-save-status"
                      className={`rounded-xl px-4 py-3 text-xs font-semibold border ${
                        metricsSaveStatus.type === 'success'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : 'bg-rose-50 border-rose-200 text-rose-700'
                      }`}
                    >
                      {metricsSaveStatus.text}
                    </div>
                  )}

                  {/* ACTION 2: SAVE VERIFIED METRICS & SCORE */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Only writes official combine measurements, combine history, recalculated RushLine Score, and <code className="font-mono text-[#0A192F]">isVerified: true</code>.
                    </p>
                    <button
                      type="submit"
                      data-testid="admin-save-verified-metrics"
                      disabled={!selectedExistingId || savingVerifiedMetrics || savingProfileInfo || deletingAthlete}
                      className="w-full sm:w-auto min-w-[260px] bg-[#00E5FF] hover:bg-[#33ECFF] disabled:bg-slate-200 disabled:text-slate-500 hover:-translate-y-0.5 transition-all text-[#0A192F] font-extrabold py-4 px-6 rounded-xl shadow-md inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                    >
                      {savingVerifiedMetrics ? (
                        <><Loader2 size={16} className="animate-spin" /> Calculating &amp; Saving...</>
                      ) : (
                        <><ShieldCheck size={17} aria-hidden="true" /> Save Verified Metrics &amp; Score</>
                      )}
                    </button>
                  </div>
                </form>
              </div>
           </div>
        )}
        
        {activeTab === 'news' && (
          <AdminNewsManager db={db} appId={appId} />
        )}

        {activeTab === 'scouts' && (
          <AdminScoutApproval db={db} appId={appId} />
        )}  
        {activeTab === 'colleges' && (
          <AdminCollegeManager db={db} appId={appId} />
        )}
        {activeTab === 'camps' && (
          <AdminCampManager />
        )}
        {activeTab === 'claims' && (
          <AdminPendingClaimsQueue
            app={app}
            appId={appId}
            functionsInstance={functions}
            players={players}
            onPendingCountChange={setPendingClaimsCount}
          />
        )}

        <AdminSelfReportedMetricsModal
          player={selfReportedModalPlayer}
          db={db}
          appId={appId}
          isAdmin={isAdmin}
          legacyPiiCleanupPatch={buildLegacyPiiCleanupPatch(
            selfReportedModalPlayer
              ? players.find((p) => p.id === selfReportedModalPlayer.id) || selfReportedModalPlayer
              : null
          )}
          onClose={() => setSelfReportedModalPlayer(null)}
          onSaved={(_playerId) => {
            const name = selfReportedModalPlayer?.name || 'Athlete';
            setSelfReportedNotice(
              `Updated athlete-submitted metrics for ${name}. Verified clinic data and RushLine Score were left unchanged.`
            );
          }}
        />
      
      </div>
    </div>
  );
};