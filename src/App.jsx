// src/App.jsx
import React, { useState, useEffect, useMemo } from 'react';
import { Lock, Loader2, X, User, Building, Trophy, Shield, Key } from 'lucide-react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { getFunctions, httpsCallable } from 'firebase/functions';

// --- PAGES ---
import { AdminPanel } from './pages/AdminPanel';
import { RecruiterPortal } from './pages/RecruiterPortal';
import { FamilyDashboard } from './pages/FamilyDashboard';
import { ProfilePage } from './pages/ProfilePage';
import { PublicHub } from './pages/PublicHub';
import { AboutPage } from './pages/AboutPage';
import { CollegeDirectory } from './pages/CollegeDirectory';
import { CollegeHubPage } from './pages/CollegeHubPage';
import { CampCalendar } from './pages/CampCalendar';
import { EventHubPage } from './pages/EventHubPage';
import { SanctioningTrackerPage } from './pages/SanctioningTrackerPage';
import { AccountManagement } from './pages/AccountManagement';
import { SignupPage } from './pages/SignupPage';
import { ClaimInvitePage } from './pages/ClaimInvitePage';
import { ForAthletesPage } from './pages/ForAthletesPage';
import { ForParentsPage } from './pages/ForParentsPage';
import { ForRecruitersPage } from './pages/ForRecruitersPage';
import { RecruitingTimelineGuide } from './pages/guides/RecruitingTimelineGuide';
import { FilmGuide } from './pages/guides/FilmGuide';
import { EligibilityGuide } from './pages/guides/EligibilityGuide';
import { VerificationStandardsGuide } from './pages/guides/VerificationStandardsGuide';

// --- LAYOUT COMPONENTS ---
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { ReportIssueButton } from './components/ReportIssueButton';
import { SiteAssistant } from './components/SiteAssistant';
import { RushLineWordmark } from './components/BrandMark';

// --- GLOBAL STATE ---
import { useApp } from './context/AppContext';
import { useColleges } from './hooks/useColleges';

// --- FIREBASE ACTIONS ---
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, sendPasswordResetEmail } from 'firebase/auth';
import { collection, doc, updateDoc, increment, setDoc, getDoc, getDocs } from 'firebase/firestore';

// --- ANALYTICS ---
import { Analytics } from '@vercel/analytics/react';

// --- TYPOGRAPHY HELPERS ---
const displayFont = { fontFamily: "'Inter', sans-serif" };
const bodyFont = { fontFamily: "'Inter', sans-serif" };

// --- UPGRADED REGISTRATION MODAL ---
const LoginModal = ({ isOpen, onClose, onLoginSuccess, onNavigateToSignup, initialMode }) => {
  const { app, auth, db, appId, players, isFirebaseActive } = useApp();
  const { colleges } = useColleges(db, appId, isFirebaseActive);

  const [mode, setMode] = useState(initialMode || 'admin');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);
  const [showReset, setShowReset] = useState(false);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [zip, setZip] = useState('');
  const [selectedAthleteId, setSelectedAthleteId] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [coachName, setCoachName] = useState('');
  const [selectedCollegeId, setSelectedCollegeId] = useState('');
  const [collegeSearch, setCollegeSearch] = useState('');
  const [signupPlayers, setSignupPlayers] = useState([]);

  // Lazily load athlete names ONLY when a logged-out visitor opens parent/athlete signup
  useEffect(() => {
    if (!isOpen || !isFirebaseActive || !db || !appId) return undefined;
    if (mode !== 'parent_signup' && mode !== 'athlete_signup') return undefined;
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
        // Ignore if players collection is restricted
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, mode, isFirebaseActive, db, appId, players.length, signupPlayers.length]);

  const sortedPlayers = useMemo(() => {
    const source = players.length > 0 ? players : signupPlayers;
    return source
      .filter((p) => p.isHidden !== true && p.name)
      .sort((a, b) => a.name.split(' ').slice(-1)[0].localeCompare(b.name.split(' ').slice(-1)[0]));
  }, [players, signupPlayers]);

  const filteredColleges = useMemo(() => {
    const q = collegeSearch.trim().toLowerCase();
    return [...(colleges || [])]
      .filter((c) => !q || (c.name || '').toLowerCase().includes(q) || (c.state || '').toLowerCase().includes(q))
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [colleges, collegeSearch]);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode || 'admin');
      setError(''); setSuccessMsg(''); setUsername(''); setPassword('');
      setShowReset(false); setSelectedCollegeId(''); setCollegeSearch('');
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const formatPasswordResetError = (err) => {
    switch (err?.code) {
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/missing-email':
        return 'Please enter your email address to receive a reset link.';
      case 'auth/user-not-found':
        return 'No account was found with that email address. Double-check for typos or register first.';
      case 'auth/too-many-requests':
        return 'Too many password reset requests. Please wait a few minutes and try again.';
      case 'auth/network-request-failed':
        return 'Network error while sending reset email. Please check your connection and try again.';
      default:
        return err?.message || 'Could not send password reset email. Please try again.';
    }
  };

  const handlePasswordReset = async (e) => {
    e.preventDefault();
    const cleanEmail = username.trim();
    if (!cleanEmail) {
      setSuccessMsg('');
      setError('Please enter your email address to receive a reset link.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setSuccessMsg('');
      setError('Please enter a valid email address.');
      return;
    }
    if (!auth) {
      setSuccessMsg('');
      setError('Authentication service is not ready yet. Please refresh and try again.');
      return;
    }

    setLoading(true);
    setError('');
    setSuccessMsg('');
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setSuccessMsg('If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder.');
    } catch (err) {
      console.error('Password reset failed:', err?.code, err?.message);
      setError(formatPasswordResetError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault(); setLoading(true); setError(''); setSuccessMsg('');
    
    const trimmedEmail = username.trim();
    const cleanEmail = trimmedEmail.toLowerCase();

    if (mode === 'recruiter_signup' && !cleanEmail.endsWith('.edu')) {
      setError("Access denied. Scout accounts require a valid .edu university email address.");
      setLoading(false); return;
    }

    try {
      if (mode === 'recruiter_signup') {
        const selectedCollege = (colleges || []).find((c) => c.id === selectedCollegeId);
        if (!selectedCollege) {
          setError("Please select your exact university from the directory list.");
          setLoading(false);
          return;
        }
        const userCred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'recruiters', userCred.user.uid), {
          name: coachName.trim(),
          school: selectedCollege.name,
          collegeId: selectedCollege.id,
          email: cleanEmail,
          role: 'recruiter',
          approved: false,
          board: { priority: [], interested: [], pass: [] },
          createdAt: Date.now()
        });
        await signOut(auth);
        setSuccessMsg("Account created successfully. It is currently pending Admin approval.");
        setMode('recruiter_login');
      
      } else if (mode === 'parent_signup' || mode === 'athlete_signup') {
        const userRole = mode === 'parent_signup' ? 'parent' : 'athlete';
        const userCred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        
        try {
          const linkAccount = httpsCallable(getFunctions(app), 'linkFamilyAccount');
          await linkAccount({
            athleteId: selectedAthleteId,
            accessCode,
            role: userRole,
            phone, address, city, state: stateCode, zip, fullName, appId
          });
          onLoginSuccess(userRole, { email: trimmedEmail, uid: userCred.user.uid, athleteId: selectedAthleteId });
        } catch (linkErr) {
          await userCred.user.delete();
          throw new Error(linkErr.message || "Failed to verify Access Code.");
        }

      } else if (mode === 'parent_login' || mode === 'athlete_login') {
        const userRole = mode === 'parent_login' ? 'parent' : 'athlete';
        const userCred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
        onLoginSuccess(userRole, { email: trimmedEmail, uid: userCred.user.uid });
      
      } else {
        const userCred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
        if (mode === 'recruiter_login') {
          const docSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'recruiters', userCred.user.uid));
          if (docSnap.exists() && docSnap.data().role === 'recruiter') {
            onLoginSuccess('recruiter', { ...docSnap.data(), uid: userCred.user.uid });
          } else { await signOut(auth); throw new Error("Not authorized as a recruiter."); }
        } else {
          // Strict Admin verification: require admin === true custom claim or admins/{uid} allowlist doc
          const tokenResult = await userCred.user.getIdTokenResult();
          let isAuthorizedAdmin = tokenResult?.claims?.admin === true;
          if (!isAuthorizedAdmin) {
            try {
              const adminSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'admins', userCred.user.uid));
              isAuthorizedAdmin = adminSnap.exists();
            } catch {
              isAuthorizedAdmin = false;
            }
          }
          if (!isAuthorizedAdmin) {
            await signOut(auth);
            throw new Error("Not authorized as an administrator.");
          }
          onLoginSuccess('admin', null);
        }
      }
    } catch (err) { setError(err.message || 'Authentication failed. Please verify your credentials.'); }
    setLoading(false);
  };

  const getActiveColor = () => {
    if (mode.includes('admin')) return '#007A99';
    if (mode.includes('recruiter')) return '#007A99';
    if (mode.includes('parent')) return '#059669';
    if (mode.includes('athlete')) return '#007A99';
    return '#334155';
  };

  const InputLabel = ({ children }) => <label className="text-xs font-bold text-[#475569] block mb-1.5 uppercase tracking-wider">{children}</label>;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A192F]/70 backdrop-blur-sm p-3 sm:p-4 animate-in fade-in overflow-y-auto">
      <div className="bg-white border border-slate-200/80 rounded-2xl w-full max-w-md max-h-[calc(100dvh-1.5rem)] flex flex-col shadow-2xl relative overflow-hidden my-auto">
        <div className="shrink-0 relative pt-4 px-5 sm:px-8 pb-3 bg-white border-b border-slate-100">
          <div className="absolute top-0 left-0 w-full h-1.5" style={{ background: getActiveColor() }}></div>
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Account Access
            </span>
            <button
              type="button"
              aria-label="Close login modal"
              onClick={onClose}
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-400 hover:text-[#0A192F] transition-colors bg-[#F8FAFC] hover:bg-slate-100 rounded-xl shrink-0"
            >
              <X size={18} />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5 bg-[#F8FAFC] p-1.5 rounded-xl border border-slate-200/80">
            <button type="button" onClick={() => { setMode('admin'); setShowReset(false); setError(''); setSuccessMsg(''); }} className={`flex-1 min-h-[40px] py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-all ${mode === 'admin' ? 'bg-white shadow-sm text-[#007A99]' : 'text-[#475569] hover:text-[#0A192F]'}`}>Admin</button>
            <button type="button" onClick={() => { setMode('recruiter_login'); setShowReset(false); setError(''); setSuccessMsg(''); }} className={`flex-1 min-h-[40px] py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-all ${mode.includes('recruiter') ? 'bg-white shadow-sm text-[#007A99]' : 'text-[#475569] hover:text-[#0A192F]'}`}>Scout</button>
            <button type="button" onClick={() => { setMode('parent_login'); setShowReset(false); setError(''); setSuccessMsg(''); }} className={`flex-1 min-h-[40px] py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-all ${mode.includes('parent') ? 'bg-white shadow-sm text-[#059669]' : 'text-[#475569] hover:text-[#0A192F]'}`}>Parent</button>
            <button type="button" onClick={() => { setMode('athlete_login'); setShowReset(false); setError(''); setSuccessMsg(''); }} className={`flex-1 min-h-[40px] py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-all ${mode.includes('athlete') ? 'bg-white shadow-sm text-[#007A99]' : 'text-[#475569] hover:text-[#0A192F]'}`}>Athlete</button>
          </div>
        </div>
        
        <div className="flex-1 overflow-y-auto p-6 sm:p-8">

          <div className="text-center mb-8">
            <div className="flex justify-center mb-4">
              <RushLineWordmark theme="light" size="sm" showAttribution={true} />
            </div>
            <div className="w-12 h-12 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-center mx-auto mb-3" style={{ color: getActiveColor() }}>
              {mode === 'admin' && <Lock size={22} />}
              {mode.includes('recruiter') && <Building size={22} />}
              {mode.includes('parent') && <Shield size={22} />}
              {mode.includes('athlete') && <Trophy size={22} />}
            </div>
            <h2 className="text-3xl font-extrabold text-slate-900 uppercase tracking-tight" style={displayFont}>
              {mode === 'admin' && 'Coach Portal'}
              {mode.includes('recruiter') && 'Scout Portal'}
              {mode.includes('parent') && 'Parent Account'}
              {mode.includes('athlete') && 'Athlete Account'}
            </h2>
            <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest mt-1.5">
              {showReset ? 'Reset Password' : mode.includes('signup') ? 'Secure Registration' : 'Account Login'}
            </p>
          </div>
          
          {successMsg && (
            <div className="border bg-emerald-50 border-emerald-200 text-emerald-700 text-xs font-semibold p-3.5 rounded-xl text-center mb-6 leading-relaxed">
              {successMsg}
            </div>
          )}
          {error && (
            <div className="border bg-rose-50 border-rose-200 text-rose-700 text-xs font-semibold p-3.5 rounded-xl text-center mb-6 leading-relaxed">
              {error}
            </div>
          )}
          
          {showReset ? (
            <form onSubmit={handlePasswordReset} noValidate className="space-y-4">
              <div>
                <InputLabel>Account Email Address</InputLabel>
                <div className="relative">
                  <User className="absolute left-3.5 top-1/2 transform -translate-y-1/2 text-slate-400" size={18} />
                  <input required type="email" placeholder="Enter your account email" className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-xl pl-11 pr-4 py-3 text-base sm:text-sm font-medium focus:outline-none focus:ring-2 transition-all" style={{ borderColor: getActiveColor() }} value={username} onChange={e => setUsername(e.target.value)} />
                </div>
              </div>
              <button type="submit" disabled={loading} className="w-full hover:-translate-y-0.5 transition-all text-white font-bold py-4 rounded-xl uppercase tracking-wider text-sm shadow-lg mt-4 flex justify-center items-center gap-2" style={{ background: getActiveColor() }}>
                {loading ? <Loader2 size={18} className="animate-spin" /> : 'Send Reset Link'}
              </button>
              <div className="text-center pt-2">
                <button type="button" onClick={() => { setShowReset(false); setError(''); setSuccessMsg(''); }} className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 transition-colors">
                  Back to Sign In
                </button>
              </div>
            </form>
          ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <InputLabel>{mode === 'recruiter_signup' ? 'University Email (.edu)' : 'Email Address'}</InputLabel>
              <div className="relative">
                <User className="absolute left-3.5 top-1/2 transform -translate-y-1/2 text-slate-400" size={18} />
                <input required type="email" placeholder="Enter email" className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-xl pl-11 pr-4 py-3 text-base sm:text-sm font-medium focus:outline-none focus:ring-2 transition-all" style={{ borderColor: getActiveColor() }} value={username} onChange={e => setUsername(e.target.value)} />
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Password</label>
                {!mode.includes('signup') && (
                  <button
                    type="button"
                    onClick={() => { setShowReset(true); setError(''); setSuccessMsg(''); }}
                    className="text-[10px] font-bold text-[#007A99] hover:underline uppercase tracking-wider"
                  >
                    Forgot Password?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 transform -translate-y-1/2 text-slate-400" size={18} />
                <input required type="password" placeholder="Enter password" className="w-full bg-slate-50 border border-slate-200 text-slate-900 rounded-xl pl-11 pr-4 py-3 text-base sm:text-sm font-medium focus:outline-none focus:ring-2 transition-all" style={{ borderColor: getActiveColor() }} value={password} onChange={e => setPassword(e.target.value)} />
              </div>
            </div>

            {mode === 'recruiter_signup' && (
              <div className="space-y-3 pt-2">
                <div>
                  <InputLabel>Coach Full Name</InputLabel>
                  <input required type="text" placeholder="Coach Jane Doe" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-base sm:text-sm focus:outline-none focus:border-[#00E5FF] focus:ring-2 transition-all" value={coachName} onChange={e => setCoachName(e.target.value)} />
                </div>
                <div>
                  <InputLabel>Claim Your Exact Program</InputLabel>
                  <input
                    type="text"
                    placeholder="Type to filter colleges (e.g. Keiser, NJ, Florida)..."
                    value={collegeSearch}
                    onChange={(e) => setCollegeSearch(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-base sm:text-xs font-semibold mb-2 focus:outline-none focus:border-[#00E5FF]"
                  />
                  <select
                    required
                    value={selectedCollegeId}
                    onChange={(e) => setSelectedCollegeId(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-base sm:text-sm font-semibold focus:outline-none focus:border-[#00E5FF] focus:ring-2 transition-all"
                  >
                    <option value="" disabled>-- Select Your University ({filteredColleges.length}) --</option>
                    {filteredColleges.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.division || 'College'} • {c.state || 'USA'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {(mode === 'parent_signup' || mode === 'athlete_signup') && (
              <div className="space-y-4 pt-4 border-t border-slate-100">
                <div className="grid grid-cols-2 gap-3">
                  <div><InputLabel>Full Name</InputLabel><input required type="text" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 transition-all" style={{ '--tw-ring-color': getActiveColor() }} value={fullName} onChange={e => setFullName(e.target.value)} /></div>
                  <div><InputLabel>Phone Number</InputLabel><input required type="tel" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 transition-all" style={{ '--tw-ring-color': getActiveColor() }} value={phone} onChange={e => setPhone(e.target.value)} /></div>
                </div>

                {mode === 'parent_signup' && (
                  <>
                    <div><InputLabel>Street Address</InputLabel><input required type="text" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 transition-all" style={{ '--tw-ring-color': getActiveColor() }} value={address} onChange={e => setAddress(e.target.value)} /></div>
                    <div className="grid grid-cols-3 gap-3">
                      <div className="col-span-1"><InputLabel>City</InputLabel><input required type="text" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 transition-all" style={{ '--tw-ring-color': getActiveColor() }} value={city} onChange={e => setCity(e.target.value)} /></div>
                      <div className="col-span-1"><InputLabel>State</InputLabel><input required type="text" maxLength="2" placeholder="NJ" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 transition-all uppercase" style={{ '--tw-ring-color': getActiveColor() }} value={stateCode} onChange={e => setStateCode(e.target.value.toUpperCase())} /></div>
                      <div className="col-span-1"><InputLabel>Zip</InputLabel><input required type="text" maxLength="5" className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 transition-all" style={{ '--tw-ring-color': getActiveColor() }} value={zip} onChange={e => setZip(e.target.value)} /></div>
                    </div>
                  </>
                )}

                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 mt-6">
                  <h4 className="text-[10px] font-black text-slate-800 uppercase tracking-widest mb-4 flex items-center gap-2"><Key size={14}/> Identity Verification</h4>
                  <div className="space-y-4">
                    <div>
                      <InputLabel>Select Athlete Profile</InputLabel>
                      <select required className="w-full bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-base sm:text-sm font-semibold focus:outline-none focus:ring-2 transition-all" style={{ '--tw-ring-color': getActiveColor() }} value={selectedAthleteId} onChange={e => setSelectedAthleteId(e.target.value)}>
                        <option value="" disabled>-- Choose Profile --</option>
                        {sortedPlayers.map(p => <option key={p.id} value={p.id}>{p.name} ({p.gradYear})</option>)}
                      </select>
                    </div>
                    <div>
                      <InputLabel>Family Access Code</InputLabel>
                      <input required type="text" maxLength="32" placeholder="e.g. K7M9P2Q4W8" className="w-full bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-base sm:text-sm font-bold tracking-widest uppercase focus:outline-none focus:ring-2 transition-all" style={{ '--tw-ring-color': getActiveColor() }} value={accessCode} onChange={e => setAccessCode(e.target.value.toUpperCase())} />
                      <p className="text-[9px] font-bold text-slate-400 mt-1.5 uppercase tracking-wider">Provided by your coach to secure this profile.</p>
                    </div>
                  </div>
                </div>
              </div>
            )}
            
            <button type="submit" disabled={loading} className="w-full hover:-translate-y-0.5 transition-all text-white font-bold py-4 rounded-xl uppercase tracking-wider text-sm shadow-lg mt-6 flex justify-center items-center gap-2" style={{ background: mode === 'admin' ? 'linear-gradient(135deg, #0A192F 0%, #132F4C 100%)' : getActiveColor() }}>
              {loading ? <Loader2 size={18} className="animate-spin" /> : (mode.includes('signup') ? 'Create Account' : 'Authenticate & Enter')}
            </button>
          </form>
          )}

          {!showReset && (mode.includes('recruiter') || mode.includes('parent') || mode.includes('athlete')) && (
             <div className="mt-6 pt-5 border-t border-slate-100 space-y-2.5 text-center">
               {mode.includes('login') ? (
                 <>
                   <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                     New to RushLine Ratings?
                   </p>
                   <button
                     type="button"
                     data-testid="login-modal-create-account"
                     onClick={() => {
                       const targetRole = mode.includes('recruiter')
                         ? 'recruiter'
                         : mode.includes('parent')
                         ? 'parent'
                         : 'athlete';
                       if (onNavigateToSignup) {
                         onNavigateToSignup(targetRole);
                       } else {
                         setMode(mode.replace('login', 'signup'));
                         setError('');
                         setSuccessMsg('');
                       }
                     }}
                     className="w-full min-h-[46px] px-4 py-3 rounded-xl border-2 border-[#0A192F] bg-white hover:bg-[#0A192F] text-[#0A192F] hover:text-white font-extrabold text-xs uppercase tracking-wider transition-colors shadow-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00E5FF]"
                   >
                     Create Free Account
                     <span className="ml-1.5 font-semibold opacity-75">
                       ({mode.includes('recruiter') ? 'Coach .edu' : mode.includes('parent') ? 'Parent' : 'Athlete'})
                     </span>
                   </button>
                 </>
               ) : (
                 <button
                   type="button"
                   onClick={() => { setMode(mode.replace('signup', 'login')); setError(''); setSuccessMsg(''); }}
                   className="text-xs font-bold text-[#007A99] hover:underline transition-colors"
                 >
                   Already registered? Sign In.
                 </button>
               )}
             </div>
          )}
        </div>
      </div>
    </div>
  );
};

// --- MASTER APP CONTROLLER ---
export default function App() {
  const navigate = useNavigate();
  const location = useLocation();

  const { 
    auth, db, appId, isFirebaseActive,
    dbStatus,
    authUser, authLoading,
    authRole, setAuthRole,
    recruiterData, setRecruiterData,
    setFamilyData
  } = useApp();

  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [loginModalMode, setLoginModalMode] = useState('admin');
  const [pendingReturnTo, setPendingReturnTo] = useState(null);

  // Inter (400-800) is loaded globally via index.html

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const targetPlayerId = params.get('p') || params.get('athlete');
    if (targetPlayerId) {
      navigate(`/player/${targetPlayerId}`, { replace: true });
    }
  }, [navigate]);

  useEffect(() => {
    if (!location.hash) {
      window.scrollTo(0, 0);
    }
  }, [location.pathname, location.hash]);

  const handleLoginSuccess = (role, data) => {
    setAuthRole(role);
    if (role === 'recruiter') { setRecruiterData(data); setFamilyData(null); }
    if (role === 'parent' || role === 'athlete') { setFamilyData(data); setRecruiterData(null); }
    if (role === 'admin') { setRecruiterData(null); setFamilyData(null); }

    setIsLoginModalOpen(false);
    const returnTarget = pendingReturnTo;
    setPendingReturnTo(null);

    if (returnTarget && typeof returnTarget === 'string' && returnTarget.startsWith('/')) {
      navigate(returnTarget);
    } else if (role === 'admin') {
      navigate('/admin');
    } else if (role === 'recruiter') {
      navigate('/scout');
    } else if (role === 'parent') {
      navigate('/parent');
    } else if (role === 'athlete') {
      navigate('/athlete');
    }

    window.scrollTo(0, 0);
  };
  
  const handleLogout = async () => {
    if (auth) await signOut(auth);
    setAuthRole(null); setRecruiterData(null); setFamilyData(null);
    sessionStorage.clear();
    if (typeof window === 'undefined' || window.location.pathname !== '/') {
      navigate('/', { replace: true });
    }
    window.scrollTo(0, 0);
  };

  const handlePlayerSelect = async (p) => {
    const targetId = p?.playerId || p?.id;
    if (!targetId) return;

    // Logged-out visitor clicking a Rank #1-5 teaser entry: navigate with sanitized preview state only (zero raw players reads/writes)
    if (!authUser) {
      navigate(`/player/${targetId}`, { state: { previewPlayer: p } });
      window.scrollTo(0, 0);
      return;
    }

    navigate(`/player/${targetId}`);
    window.scrollTo(0, 0);
    if (isFirebaseActive && db && dbStatus === "LIVE SYNC") { 
      try { 
        let updates = {};
        if (authRole === 'recruiter' && recruiterData && recruiterData.approved === true) {
          const now = Date.now(); const twentyFourHours = 24 * 60 * 60 * 1000; const existingViews = p.recentViews || [];
          const recentlyViewed = existingViews.some(view => view.coach === recruiterData.name && (now - view.time) < twentyFourHours);
          if (!recentlyViewed) { const updatedViews = [...existingViews, { coach: recruiterData.name, school: recruiterData.school, time: now }].slice(-50); updates.views = increment(1); updates.recentViews = updatedViews; }
        } else { updates.views = increment(1); }
        if (Object.keys(updates).length > 0) await updateDoc(doc(db, 'artifacts', appId, 'public', 'data', 'players', targetId), updates); 
      } catch (err) { console.error("Error logging view", err); } 
    }
  };

  const navigateToSignup = (role, returnToOverride = null) => {
    const cleanRole = ['athlete', 'parent', 'recruiter'].includes(role) ? role : 'athlete';
    const targetReturn = returnToOverride ?? pendingReturnTo;
    setIsLoginModalOpen(false);
    setPendingReturnTo(null);
    const params = new URLSearchParams({ role: cleanRole });
    if (typeof targetReturn === 'string' && targetReturn.startsWith('/') && !targetReturn.startsWith('//') && !targetReturn.startsWith('/signup')) {
      params.set('returnTo', targetReturn);
    }
    navigate(`/signup?${params.toString()}`);
    window.scrollTo(0, 0);
  };

  const openModal = (mode, options = {}) => {
    if (mode === 'athlete_signup' || mode === 'parent_signup' || mode === 'recruiter_signup') {
      const role = mode.replace('_signup', '');
      navigateToSignup(role, typeof options?.returnTo === 'string' ? options.returnTo : null);
      return;
    }
    setLoginModalMode(mode);
    setPendingReturnTo(typeof options?.returnTo === 'string' ? options.returnTo : null);
    setIsLoginModalOpen(true);
  };

  const getDashboardRoute = () => {
    if (authRole === 'admin') return '/admin';
    if (authRole === 'recruiter') return '/scout';
    if (authRole === 'parent') return '/parent';
    if (authRole === 'athlete') return '/athlete';
    return '/';
  };

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#f8fafc] text-slate-900 flex flex-col justify-between" style={bodyFont}>
      <Navbar
        authRole={authRole}
        dbStatus={dbStatus}
        dashboardRoute={getDashboardRoute()}
        onOpenLogin={openModal}
        onLogout={handleLogout}
      />

      <LoginModal 
        isOpen={isLoginModalOpen} 
        onClose={() => { setIsLoginModalOpen(false); setPendingReturnTo(null); }} 
        onLoginSuccess={handleLoginSuccess}
        onNavigateToSignup={navigateToSignup}
        initialMode={loginModalMode} 
      />

      <main className="flex-grow w-full max-w-full min-w-0 overflow-x-clip">
        <Routes>
          <Route path="/" element={<PublicHub onSelect={handlePlayerSelect} onOpenLogin={openModal} />} />
          <Route path="/leaderboard" element={<PublicHub onSelect={handlePlayerSelect} onOpenLogin={openModal} />} />
          <Route path="/roster" element={<Navigate to="/leaderboard" replace />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/signup" element={<SignupPage onOpenLogin={openModal} />} />
          <Route path="/claim" element={<ClaimInvitePage onOpenLogin={openModal} />} />
          <Route path="/for-athletes" element={<ForAthletesPage onOpenLogin={openModal} />} />
          <Route path="/for-parents" element={<ForParentsPage onOpenLogin={openModal} />} />
          <Route path="/for-recruiters" element={<ForRecruitersPage onOpenLogin={openModal} />} />
          <Route path="/guides/recruiting-timeline" element={<RecruitingTimelineGuide />} />
          <Route path="/guides/film-guide" element={<FilmGuide />} />
          <Route path="/guides/eligibility" element={<EligibilityGuide />} />
          <Route path="/guides/verification-standards" element={<VerificationStandardsGuide />} />
          <Route path="/player/:id" element={<ProfilePage onBack={() => navigate(-1)} onOpenLogin={openModal} />} />
          <Route path="/profile/:id" element={<ProfilePage onBack={() => navigate(-1)} onOpenLogin={openModal} />} />
          <Route path="/admin" element={authLoading ? <div className="py-24 flex justify-center"><Loader2 className="animate-spin text-slate-400" size={28} /></div> : (authUser && authRole === 'admin' ? <AdminPanel onLogout={handleLogout} onBack={() => navigate('/')} /> : <Navigate to="/" replace />)} />
          <Route path="/scout" element={authLoading ? <div className="py-24 flex justify-center"><Loader2 className="animate-spin text-slate-400" size={28} /></div> : (authUser && (authRole === 'recruiter' || authRole === 'scout') ? <RecruiterPortal onSelect={handlePlayerSelect} onLogout={handleLogout} onBack={() => navigate('/')} /> : <Navigate to="/" replace />)} />
          <Route path="/parent" element={authLoading ? <div className="py-24 flex justify-center"><Loader2 className="animate-spin text-slate-400" size={28} /></div> : (authUser && authRole === 'parent' ? <FamilyDashboard viewMode="parent" onLogout={handleLogout} /> : <Navigate to="/" replace />)} />
          <Route path="/athlete" element={authLoading ? <div className="py-24 flex justify-center"><Loader2 className="animate-spin text-slate-400" size={28} /></div> : (authUser && authRole === 'athlete' ? <FamilyDashboard viewMode="athlete" onLogout={handleLogout} /> : <Navigate to="/" replace />)} />
          <Route path="/account" element={authLoading ? <div className="py-24 flex justify-center"><Loader2 className="animate-spin text-slate-400" size={28} /></div> : (authUser && authRole ? <AccountManagement onLogout={handleLogout} /> : <Navigate to="/" replace />)} />
          <Route path="/colleges" element={<CollegeDirectory />} />
          <Route path="/colleges/division/:divisionSlug" element={<CollegeHubPage mode="division" />} />
          <Route path="/colleges/state/:stateSlug" element={<CollegeHubPage mode="state" />} />
          <Route path="/colleges/conference/:conferenceSlug" element={<CollegeHubPage mode="conference" />} />
          <Route path="/colleges/program/:slug" element={<CollegeHubPage mode="program" />} />
          <Route path="/events" element={<CampCalendar />} />
          <Route path="/events/college-id-camps" element={<EventHubPage mode="category" categorySlugProp="college-id-camps" />} />
          <Route path="/events/combines-showcases" element={<EventHubPage mode="category" categorySlugProp="combines-showcases" />} />
          <Route path="/events/tournaments" element={<EventHubPage mode="category" categorySlugProp="tournaments" />} />
          <Route path="/events/state/:stateSlug" element={<EventHubPage mode="state" />} />
          <Route path="/events/:slug" element={<EventHubPage mode="detail" />} />
          <Route path="/high-school-flag-football-sanctioning-tracker" element={<SanctioningTrackerPage />} />
          <Route path="/camps" element={<Navigate to="/events" replace />} />
          <Route path="/camps/*" element={<Navigate to="/events" replace />} />
        </Routes>
      </main>

      <Footer />
      <ReportIssueButton />
      <SiteAssistant
        userRole={authRole || 'public'}
        hasMobileBottomNav={authRole === 'athlete' && location.pathname === '/athlete'}
      />
      <Analytics />
    </div>
  );
}