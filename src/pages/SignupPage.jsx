// src/pages/SignupPage.jsx
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
} from 'firebase/auth';
import { collection, doc, getDocs, setDoc } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import {
  Trophy,
  Shield,
  Building,
  Key,
  Loader2,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Lock,
  ArrowRight,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useColleges } from '../hooks/useColleges';
import { usePageMeta } from '../hooks/usePageMeta';
import { RushLineWordmark } from '../components/BrandMark';
import { SUPPORT_EMAIL } from '../config/site';

const VALID_ROLES = ['athlete', 'parent', 'recruiter'];
const POSITIONS = ['QB', 'WR', 'RB', 'DB', 'LB', 'RUSH', 'ATH', 'C'];
const GRAD_YEARS = [2025, 2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033, 2034, 2035, 2036];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const ROLE_META = {
  athlete: {
    label: 'Athlete',
    title: 'Create Your Free Athlete Profile',
    subtitle: 'Go live immediately as Athlete Submitted, add film, and track your recruiting roadmap.',
    icon: Trophy,
    loginMode: 'athlete_login',
    defaultRoute: '/athlete?welcome=1',
  },
  parent: {
    label: 'Parent',
    title: 'Create Your Free Parent Account',
    subtitle: 'Manage your athlete profile, approve college coach messages, and stay compliance-ready.',
    icon: Shield,
    loginMode: 'parent_login',
    defaultRoute: '/parent?welcome=1',
  },
  recruiter: {
    label: 'College Coach',
    title: 'Register for the Scout Portal',
    subtitle: 'Free verified access for college flag football staffs with an official .edu email address.',
    icon: Building,
    loginMode: 'recruiter_login',
    defaultRoute: '/scout?welcome=1',
  },
};

const normalizeRole = (raw) => {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'scout') return 'recruiter';
  return VALID_ROLES.includes(val) ? val : 'athlete';
};

const getSafeReturnTo = (raw) => {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/signup')) {
    return null;
  }
  return trimmed;
};

export const SignupPage = ({ onOpenLogin }) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    app,
    auth,
    db,
    appId,
    players,
    isFirebaseActive,
    beginSignup,
    completeSignup,
    cancelSignup,
  } = useApp();
  const { colleges } = useColleges(db, appId, isFirebaseActive);

  usePageMeta({
    title: 'Create Free Account | RushLine Ratings',
    description:
      'Create a free Athlete, Parent, or College Coach (.edu) account on RushLine Ratings to manage flag football profiles, recruiting roadmaps, and verified leaderboards.',
    canonicalPath: '/signup',
  });

  const role = normalizeRole(searchParams.get('role'));
  const returnTo = getSafeReturnTo(searchParams.get('returnTo'));
  const roleMeta = ROLE_META[role];

  // Mode toggle for Athlete & Parent: 'new' (default free self-signup) | 'link' (existing clinic Access Code)
  const [familyMode, setFamilyMode] = useState('new');

  // Common auth fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Athlete / Parent fields
  const [fullName, setFullName] = useState('');
  const [athleteName, setAthleteName] = useState('');
  const [gradYear, setGradYear] = useState('2028');
  const [primaryPos, setPrimaryPos] = useState('ATH');
  const [stateCode, setStateCode] = useState('');
  const [city, setCity] = useState('');
  const [highSchoolOrClub, setHighSchoolOrClub] = useState('');
  const [phone, setPhone] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [address, setAddress] = useState('');
  const [zip, setZip] = useState('');

  // Clinic access code linking fields
  const [selectedAthleteId, setSelectedAthleteId] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [signupPlayers, setSignupPlayers] = useState([]);

  // Recruiter fields
  const [coachName, setCoachName] = useState('');
  const [coachTitle, setCoachTitle] = useState('');
  const [collegeSearch, setCollegeSearch] = useState('');
  const [selectedCollegeId, setSelectedCollegeId] = useState('');

  // Status / recovery state
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [emailInUse, setEmailInUse] = useState(false);
  const [resetSending, setResetSending] = useState(false);
  const [resetSentMsg, setResetSentMsg] = useState('');

  // Reset inline error states when switching role tabs
  useEffect(() => {
    setError('');
    setEmailInUse(false);
    setResetSentMsg('');
    if (role === 'recruiter') {
      setFamilyMode('new');
    }
  }, [role]);

  // Lazily load athlete names ONLY when a visitor opts into clinic Access Code linking
  useEffect(() => {
    if (!isFirebaseActive || !db || !appId) return undefined;
    if (role === 'recruiter' || familyMode !== 'link') return undefined;
    if (players.length > 0 || signupPlayers.length > 0) return undefined;

    let cancelled = false;
    getDocs(collection(db, 'artifacts', appId, 'public', 'data', 'players'))
      .then((snap) => {
        if (cancelled) return;
        setSignupPlayers(
          snap.docs.map((d) => ({
            id: d.id,
            name: d.data()?.name || '',
            gradYear: d.data()?.gradYear || '',
            isHidden: d.data()?.isHidden === true,
          }))
        );
      })
      .catch(() => {
        // Ignore if players collection is unavailable
      });

    return () => {
      cancelled = true;
    };
  }, [isFirebaseActive, db, appId, role, familyMode, players.length, signupPlayers.length]);

  const sortedPlayers = useMemo(() => {
    const source = players.length > 0 ? players : signupPlayers;
    return source
      .filter((p) => p.isHidden !== true && p.name)
      .sort((a, b) =>
        a.name.split(' ').slice(-1)[0].localeCompare(b.name.split(' ').slice(-1)[0])
      );
  }, [players, signupPlayers]);

  const filteredColleges = useMemo(() => {
    const q = collegeSearch.trim().toLowerCase();
    return [...(colleges || [])]
      .filter(
        (c) =>
          !q ||
          (c.name || '').toLowerCase().includes(q) ||
          (c.state || '').toLowerCase().includes(q)
      )
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [colleges, collegeSearch]);

  const handleRoleChange = (nextRole) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('role', nextRole);
    setSearchParams(nextParams, { replace: true });
  };

  const handleOpenSignIn = () => {
    if (onOpenLogin) {
      onOpenLogin(roleMeta.loginMode, returnTo ? { returnTo } : {});
    } else {
      navigate('/');
    }
  };

  const handleRecoveryReset = async () => {
    if (!auth || resetSending) return;
    const cleanEmail = email.trim();
    if (!cleanEmail || !EMAIL_REGEX.test(cleanEmail)) {
      setError('Please enter a valid email address first.');
      return;
    }
    setResetSending(true);
    setResetSentMsg('');
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setResetSentMsg(
        `Password reset link sent to ${cleanEmail}. Check your inbox and spam folder.`
      );
    } catch {
      setResetSentMsg(
        `If an account exists for ${cleanEmail}, a password reset link has been sent.`
      );
    } finally {
      setResetSending(false);
    }
  };

  const triggerNonBlockingEmails = (firebaseUser, targetRole, displayName) => {
    if (firebaseUser) {
      sendEmailVerification(firebaseUser).catch(() => {
        // Non-blocking: portal banner offers a Resend button
      });
    }
    if (app) {
      try {
        const sendWelcome = httpsCallable(getFunctions(app), 'sendWelcomeEmail');
        sendWelcome({ role: targetRole, name: displayName }).catch(() => {
          // Non-blocking: server logs transient Resend issues
        });
      } catch {
        // Non-blocking
      }
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    setError('');
    setEmailInUse(false);
    setResetSentMsg('');

    const trimmedEmail = email.trim();
    const cleanEmail = trimmedEmail.toLowerCase();

    if (!cleanEmail || cleanEmail.length > 254 || !EMAIL_REGEX.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    if (role === 'recruiter') {
      if (!cleanEmail.endsWith('.edu')) {
        setError('Access denied. Scout accounts require a valid .edu university email address.');
        return;
      }
      if (!coachName.trim()) {
        setError('Please enter your full name.');
        return;
      }
      if (!coachTitle.trim()) {
        setError('Please enter your coaching title.');
        return;
      }
      const selectedCollege = (colleges || []).find((c) => c.id === selectedCollegeId);
      if (!selectedCollege) {
        setError('Please select your exact university from the directory list.');
        return;
      }
    } else if (familyMode === 'link') {
      if (!fullName.trim()) {
        setError('Please enter your full name.');
        return;
      }
      if (!selectedAthleteId) {
        setError('Please select your athlete profile.');
        return;
      }
      if (!accessCode.trim()) {
        setError('Please enter your Family Access Code.');
        return;
      }
    } else {
      if (!fullName.trim()) {
        setError(role === 'parent' ? 'Please enter your full name.' : 'Please enter your full name.');
        return;
      }
      if (role === 'parent' && !athleteName.trim()) {
        setError("Please enter your athlete's full name.");
        return;
      }
      const cleanState = stateCode.trim().toUpperCase();
      if (!/^[A-Z]{2}$/.test(cleanState)) {
        setError('Please enter a valid 2-letter state code (e.g., NJ).');
        return;
      }
      if (role === 'athlete' && guardianEmail.trim() && !EMAIL_REGEX.test(guardianEmail.trim())) {
        setError('Please enter a valid parent/guardian email address or leave it blank for now.');
        return;
      }
    }

    if (!auth || !db || !app) {
      setError('Authentication service is not ready yet. Please refresh and try again.');
      return;
    }

    setSubmitting(true);
    beginSignup();

    let createdUser = null;
    try {
      const userCred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      createdUser = userCred.user;

      const displayName =
        role === 'recruiter' ? coachName.trim() : fullName.trim();
      if (displayName) {
        updateProfile(createdUser, { displayName }).catch(() => {});
      }

      if (role === 'recruiter') {
        const selectedCollege = (colleges || []).find((c) => c.id === selectedCollegeId);
        const recruiterDoc = {
          name: coachName.trim(),
          title: coachTitle.trim(),
          school: selectedCollege.name,
          collegeId: selectedCollege.id,
          email: cleanEmail,
          role: 'recruiter',
          approved: false,
          board: { priority: [], interested: [], pass: [] },
          createdAt: Date.now(),
        };
        await setDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'recruiters', createdUser.uid),
          recruiterDoc
        );

        triggerNonBlockingEmails(createdUser, 'recruiter', coachName.trim());
        completeSignup({
          user: createdUser,
          role: 'recruiter',
          recruiter: { ...recruiterDoc, uid: createdUser.uid },
        });
        navigate(returnTo || roleMeta.defaultRoute, { replace: true });
        return;
      }

      if (familyMode === 'link') {
        const linkAccount = httpsCallable(getFunctions(app), 'linkFamilyAccount');
        await linkAccount({
          athleteId: selectedAthleteId,
          accessCode: accessCode.trim(),
          role,
          phone: phone.trim(),
          address: address.trim(),
          city: city.trim(),
          state: stateCode.trim().toUpperCase(),
          zip: zip.trim(),
          fullName: fullName.trim(),
          appId,
        });

        triggerNonBlockingEmails(createdUser, role, fullName.trim());
        completeSignup({
          user: createdUser,
          role,
          family: {
            email: cleanEmail,
            uid: createdUser.uid,
            athleteId: selectedAthleteId,
            fullName: fullName.trim(),
            role,
          },
        });
        navigate(returnTo || roleMeta.defaultRoute, { replace: true });
        return;
      }

      // Default free self-signup: creates Athlete Submitted profile (isVerified: false) + private playerPii
      const registerSelf = httpsCallable(getFunctions(app), 'registerSelfSignupProfile');
      const res = await registerSelf({
        appId,
        role,
        fullName: fullName.trim(),
        athleteName: role === 'parent' ? athleteName.trim() : fullName.trim(),
        gradYear: Number(gradYear),
        primaryPos,
        state: stateCode.trim().toUpperCase(),
        city: city.trim(),
        highSchoolOrClub: highSchoolOrClub.trim(),
        phone: phone.trim(),
        guardianEmail: role === 'athlete' ? guardianEmail.trim() : '',
      });

      const createdAthleteId = res?.data?.athleteId || null;

      triggerNonBlockingEmails(createdUser, role, fullName.trim());
      completeSignup({
        user: createdUser,
        role,
        family: {
          email: cleanEmail,
          uid: createdUser.uid,
          athleteId: createdAthleteId,
          fullName: fullName.trim(),
          role,
          selfRegistered: true,
        },
      });
      navigate(returnTo || roleMeta.defaultRoute, { replace: true });
    } catch (err) {
      if (createdUser) {
        await createdUser.delete().catch(() => {});
      }
      cancelSignup();

      if (err?.code === 'auth/email-already-in-use') {
        setEmailInUse(true);
        setError('An account with this email address already exists.');
      } else if (err?.code === 'auth/weak-password') {
        setError('Please choose a stronger password (at least 6 characters).');
      } else if (err?.code === 'auth/invalid-email') {
        setError('Please enter a valid email address.');
      } else if (err?.code === 'auth/too-many-requests') {
        setError('Too many signup attempts. Please wait a few minutes and try again.');
      } else {
        setError(err?.message || 'Unable to complete registration. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const RoleIcon = roleMeta.icon;

  return (
    <div className="w-full max-w-full overflow-x-clip py-12 md:py-16 px-4 sm:px-6 bg-[#F8FAFC]">
      <div className="max-w-2xl mx-auto">
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xl overflow-hidden">
          {/* Midnight Navy Brand Header */}
          <div className="bg-[#0A192F] p-6 md:p-8 border-b-2 border-[#00E5FF]">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <div className="mb-3">
                  <RushLineWordmark theme="dark" size="sm" showAttribution={true} />
                </div>
                <h1 className="text-3xl sm:text-4xl font-bold text-white uppercase tracking-tight font-display">
                  {roleMeta.title}
                </h1>
                <p className="text-sm sm:text-[15px] text-[#B8C4D0] mt-1.5 leading-relaxed max-w-xl">
                  {roleMeta.subtitle}
                </p>
              </div>
              <div className="hidden sm:flex w-12 h-12 rounded-2xl bg-[#132F4C] border border-[#00E5FF]/40 items-center justify-center text-[#00E5FF] shrink-0">
                <RoleIcon size={24} aria-hidden="true" />
              </div>
            </div>
          </div>

          <div className="p-6 md:p-8 space-y-6">
            {/* Role Selector Tabs */}
            <div
              role="tablist"
              aria-label="Account type"
              className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1.5 rounded-2xl border border-slate-200"
            >
              {VALID_ROLES.map((tabRole) => {
                const isSelected = role === tabRole;
                const TabIcon = ROLE_META[tabRole].icon;
                return (
                  <button
                    key={tabRole}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    data-testid={`signup-role-${tabRole}`}
                    onClick={() => handleRoleChange(tabRole)}
                    className={`min-h-[44px] px-2 sm:px-3 py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF] ${
                      isSelected
                        ? 'bg-[#0A192F] text-white shadow-sm'
                        : 'text-slate-600 hover:text-[#0A192F] hover:bg-white/70'
                    }`}
                  >
                    <TabIcon
                      size={14}
                      className={isSelected ? 'text-[#00E5FF]' : 'text-slate-400'}
                      aria-hidden="true"
                    />
                    <span className="truncate">{ROLE_META[tabRole].label}</span>
                  </button>
                );
              })}
            </div>

            {/* Optional Clinic Access Code toggle for Athlete & Parent */}
            {role !== 'recruiter' && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl bg-slate-50 border border-slate-200 p-3">
                <p className="text-xs font-semibold text-slate-700">
                  {familyMode === 'new'
                    ? 'Attended a RushLine / DNA combine and have a Family Access Code?'
                    : 'Creating a brand-new free profile without a combine code?'}
                </p>
                <button
                  type="button"
                  data-testid="signup-toggle-access-code"
                  onClick={() => {
                    setFamilyMode((prev) => (prev === 'new' ? 'link' : 'new'));
                    setError('');
                    setEmailInUse(false);
                  }}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#007A99]/40 bg-white hover:bg-[#0A192F] hover:text-white text-[#007A99] text-xs font-bold uppercase tracking-wider transition-colors shrink-0 inline-flex items-center justify-center gap-1.5"
                >
                  <Key size={13} aria-hidden="true" />
                  {familyMode === 'new'
                    ? 'I have a clinic Access Code'
                    : 'Create a free profile instead'}
                </button>
              </div>
            )}

            {/* Email-already-in-use recovery prompt */}
            {emailInUse && (
              <div
                data-testid="signup-email-in-use"
                role="alert"
                className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-3"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle size={18} className="text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-amber-950">
                      This email is already registered on RushLine Ratings.
                    </p>
                    <p className="text-xs text-amber-900 mt-0.5 leading-relaxed">
                      Sign in with your existing password, or send a password reset link to{' '}
                      <span className="font-bold break-all">{email.trim()}</span>.
                    </p>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    data-testid="signup-recovery-signin"
                    onClick={handleOpenSignIn}
                    className="min-h-[44px] flex-1 px-4 py-2.5 rounded-xl bg-[#0A192F] hover:bg-[#132F4C] text-white text-xs font-bold uppercase tracking-wider transition-colors"
                  >
                    Sign In Instead
                  </button>
                  <button
                    type="button"
                    data-testid="signup-recovery-reset"
                    onClick={handleRecoveryReset}
                    disabled={resetSending}
                    className="min-h-[44px] flex-1 px-4 py-2.5 rounded-xl border border-amber-400 bg-white hover:bg-amber-100 text-amber-950 text-xs font-bold uppercase tracking-wider transition-colors disabled:opacity-60"
                  >
                    {resetSending ? 'Sending Reset Link...' : 'Reset Password'}
                  </button>
                </div>
                {resetSentMsg && (
                  <p className="text-xs font-semibold text-emerald-800 inline-flex items-center gap-1.5">
                    <CheckCircle2 size={14} aria-hidden="true" /> {resetSentMsg}
                  </p>
                )}
              </div>
            )}

            {/* General inline error */}
            {error && !emailInUse && (
              <div
                data-testid="signup-error"
                role="alert"
                className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-800 flex items-start gap-2.5"
              >
                <AlertCircle size={17} className="shrink-0 mt-0.5 text-rose-600" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              {/* Role-specific top identity fields */}
              {role === 'recruiter' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="signup-coach-name"
                      className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                    >
                      Coach Full Name
                    </label>
                    <input
                      id="signup-coach-name"
                      name="coachName"
                      type="text"
                      required
                      maxLength={120}
                      autoComplete="name"
                      placeholder="Coach Jane Doe"
                      value={coachName}
                      onChange={(e) => setCoachName(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="signup-coach-title"
                      className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                    >
                      Coach Title
                    </label>
                    <input
                      id="signup-coach-title"
                      name="coachTitle"
                      type="text"
                      required
                      maxLength={120}
                      autoComplete="organization-title"
                      placeholder="Head Coach, Recruiting Coordinator"
                      value={coachTitle}
                      onChange={(e) => setCoachTitle(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="signup-full-name"
                      className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                    >
                      {role === 'parent' ? 'Parent / Guardian Full Name' : 'Athlete Full Name'}
                    </label>
                    <input
                      id="signup-full-name"
                      name="fullName"
                      type="text"
                      required
                      autoComplete="name"
                      placeholder={role === 'parent' ? 'Jordan Smith' : 'Maya Rodriguez'}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40"
                    />
                  </div>

                  {role === 'parent' && familyMode === 'new' ? (
                    <div>
                      <label
                        htmlFor="signup-athlete-name"
                        className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                      >
                        Athlete Full Name
                      </label>
                      <input
                        id="signup-athlete-name"
                        name="athleteName"
                        type="text"
                        required
                        placeholder="Maya Smith"
                        value={athleteName}
                        onChange={(e) => setAthleteName(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40"
                      />
                    </div>
                  ) : (
                    <div>
                      <label
                        htmlFor="signup-phone"
                        className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                      >
                        Phone Number <span className="text-slate-400 font-semibold">(Optional • Private)</span>
                      </label>
                      <input
                        id="signup-phone"
                        name="phone"
                        type="tel"
                        autoComplete="tel"
                        placeholder="(555) 234-5678"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Email */}
              <div>
                <label
                  htmlFor="signup-email"
                  className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                >
                  {role === 'recruiter' ? 'University Email (.edu)' : 'Email Address'}
                </label>
                <input
                  id="signup-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder={
                    role === 'recruiter' ? 'coach@university.edu' : 'you@example.com'
                  }
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailInUse) setEmailInUse(false);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40"
                />
              </div>

              {/* Password & Confirm Password */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="signup-password"
                    className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="signup-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      placeholder="At least 6 characters"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white pl-3.5 pr-11 py-2.5 text-sm text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700"
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="signup-confirm-password"
                    className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="signup-confirm-password"
                    name="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    placeholder="Re-enter password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40"
                  />
                </div>
              </div>

              {/* Recruiter College Picker */}
              {role === 'recruiter' && (
                <div className="space-y-3 pt-1">
                  <div>
                    <label
                      htmlFor="signup-college-search"
                      className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                    >
                      Claim Your Exact Program
                    </label>
                    <input
                      id="signup-college-search"
                      type="text"
                      placeholder="Filter colleges by name or state (e.g. Keiser, NJ, Florida)..."
                      value={collegeSearch}
                      onChange={(e) => setCollegeSearch(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-xs font-semibold mb-2 text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#007A99] focus:bg-white"
                    />
                    <select
                      id="signup-college-select"
                      required
                      aria-label="Select your university"
                      value={selectedCollegeId}
                      onChange={(e) => setSelectedCollegeId(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-[#0A192F] focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40"
                    >
                      <option value="" disabled>
                        -- Select Your University ({filteredColleges.length}) --
                      </option>
                      {filteredColleges.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.division || 'College'} • {c.state || 'USA'})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* New Athlete / Parent Profile Details */}
              {role !== 'recruiter' && familyMode === 'new' && (
                <div className="space-y-4 pt-2 border-t border-slate-100">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label
                        htmlFor="signup-grad-year"
                        className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                      >
                        Grad Year
                      </label>
                      <select
                        id="signup-grad-year"
                        name="gradYear"
                        required
                        value={gradYear}
                        onChange={(e) => setGradYear(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-[#0A192F] focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40"
                      >
                        {GRAD_YEARS.map((yr) => (
                          <option key={yr} value={String(yr)}>
                            Class of {yr}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="signup-position"
                        className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                      >
                        Primary Position
                      </label>
                      <select
                        id="signup-position"
                        name="primaryPos"
                        required
                        value={primaryPos}
                        onChange={(e) => setPrimaryPos(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-[#0A192F] focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40"
                      >
                        {POSITIONS.map((pos) => (
                          <option key={pos} value={pos}>
                            {pos}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="signup-state"
                        className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                      >
                        State
                      </label>
                      <input
                        id="signup-state"
                        name="state"
                        type="text"
                        required
                        maxLength={2}
                        placeholder="NJ"
                        value={stateCode}
                        onChange={(e) => setStateCode(e.target.value.toUpperCase())}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold uppercase text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="signup-city"
                        className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                      >
                        City <span className="text-slate-400 font-semibold">(Optional)</span>
                      </label>
                      <input
                        id="signup-city"
                        name="city"
                        type="text"
                        placeholder="Morristown"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="signup-club"
                        className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                      >
                        High School or Club <span className="text-slate-400 font-semibold">(Optional)</span>
                      </label>
                      <input
                        id="signup-club"
                        name="highSchoolOrClub"
                        type="text"
                        placeholder="e.g. DNA Flag / Ridge HS"
                        value={highSchoolOrClub}
                        onChange={(e) => setHighSchoolOrClub(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40"
                      />
                    </div>
                  </div>

                  {role === 'athlete' && (
                    <div>
                      <label
                        htmlFor="signup-guardian-email"
                        className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                      >
                        Parent / Guardian Email{' '}
                        <span className="text-slate-400 font-semibold">(Optional • Kept Private)</span>
                      </label>
                      <input
                        id="signup-guardian-email"
                        name="guardianEmail"
                        type="email"
                        placeholder="parent@example.com"
                        value={guardianEmail}
                        onChange={(e) => setGuardianEmail(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40"
                      />
                    </div>
                  )}

                  {role === 'parent' && (
                    <div>
                      <label
                        htmlFor="signup-parent-phone"
                        className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                      >
                        Phone Number <span className="text-slate-400 font-semibold">(Optional • Kept Private)</span>
                      </label>
                      <input
                        id="signup-parent-phone"
                        name="phone"
                        type="tel"
                        autoComplete="tel"
                        placeholder="(555) 234-5678"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#007A99] focus:ring-2 focus:ring-[#00E5FF]/40"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Existing Clinic Access Code Linking Fields */}
              {role !== 'recruiter' && familyMode === 'link' && (
                <div className="space-y-4 pt-2 border-t border-slate-100">
                  {role === 'parent' && (
                    <>
                      <div>
                        <label
                          htmlFor="signup-link-address"
                          className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                        >
                          Street Address <span className="text-slate-400 font-semibold">(Optional)</span>
                        </label>
                        <input
                          id="signup-link-address"
                          type="text"
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0A192F] focus:outline-none focus:border-[#007A99]"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label
                            htmlFor="signup-link-city"
                            className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                          >
                            City
                          </label>
                          <input
                            id="signup-link-city"
                            type="text"
                            value={city}
                            onChange={(e) => setCity(e.target.value)}
                            className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0A192F] focus:outline-none focus:border-[#007A99]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="signup-link-state"
                            className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                          >
                            State
                          </label>
                          <input
                            id="signup-link-state"
                            type="text"
                            maxLength={2}
                            placeholder="NJ"
                            value={stateCode}
                            onChange={(e) => setStateCode(e.target.value.toUpperCase())}
                            className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm uppercase text-[#0A192F] focus:outline-none focus:border-[#007A99]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="signup-link-zip"
                            className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                          >
                            Zip
                          </label>
                          <input
                            id="signup-link-zip"
                            type="text"
                            maxLength={10}
                            value={zip}
                            onChange={(e) => setZip(e.target.value)}
                            className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-[#0A192F] focus:outline-none focus:border-[#007A99]"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-4">
                    <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#0A192F] flex items-center gap-2">
                      <Key size={14} className="text-[#007A99]" aria-hidden="true" /> Clinic Profile Linking
                    </h2>
                    <div>
                      <label
                        htmlFor="signup-link-athlete"
                        className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                      >
                        Select Athlete Profile
                      </label>
                      <select
                        id="signup-link-athlete"
                        required
                        value={selectedAthleteId}
                        onChange={(e) => setSelectedAthleteId(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-[#0A192F] focus:outline-none focus:border-[#007A99]"
                      >
                        <option value="" disabled>
                          -- Choose Profile --
                        </option>
                        {sortedPlayers.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.gradYear})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label
                        htmlFor="signup-access-code"
                        className="block text-[11px] font-bold uppercase tracking-wider text-[#0A192F] mb-1.5"
                      >
                        Family Access Code
                      </label>
                      <input
                        id="signup-access-code"
                        type="text"
                        required
                        maxLength={32}
                        placeholder="e.g. K7M9P2Q4W8"
                        value={accessCode}
                        onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-bold tracking-widest uppercase text-[#0A192F] focus:outline-none focus:border-[#007A99]"
                      />
                    </div>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                data-testid="signup-submit"
                className="w-full min-h-[48px] mt-2 rounded-xl bg-[#007A99] hover:bg-[#005F77] text-white text-sm font-extrabold uppercase tracking-wider shadow-md transition-colors flex items-center justify-center gap-2 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
              >
                {submitting ? (
                  <>
                    <Loader2 size={18} className="animate-spin" /> Creating Your Account...
                  </>
                ) : (
                  <>
                    Create Free Account <ArrowRight size={16} aria-hidden="true" />
                  </>
                )}
              </button>
            </form>

            {/* Trust & Clarity Microcopy */}
            <div
              data-testid="signup-trust-microcopy"
              className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3.5 flex items-start gap-3 text-xs text-slate-600 leading-relaxed"
            >
              <Lock size={16} className="text-[#007A99] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1">
                <p>
                  <strong className="text-[#0A192F]">Free Athlete Submitted profiles go live immediately.</strong>{' '}
                  Official <strong className="text-[#0A192F]">RushLine Verified</strong> shields and laser-timed
                  combine scores are earned in person at verified clinics and combines.
                </p>
                <p>
                  Minor contact details (email, phone, and family address) are stored privately and never exposed on
                  public profiles. Questions? Email{' '}
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="font-semibold text-[#007A99] hover:underline"
                  >
                    {SUPPORT_EMAIL}
                  </a>
                  .
                </p>
              </div>
            </div>

            {/* Existing Account Sign In */}
            <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-center gap-2 text-xs text-slate-600">
              <span>Already have a RushLine Ratings account?</span>
              <button
                type="button"
                data-testid="signup-existing-signin"
                onClick={handleOpenSignIn}
                className="min-h-[40px] px-4 py-2 rounded-xl font-extrabold uppercase tracking-wider text-[#007A99] hover:bg-slate-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
              >
                Sign In
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
