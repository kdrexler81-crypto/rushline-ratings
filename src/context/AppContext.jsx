// src/context/AppContext.jsx
import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import { getAuth, connectAuthEmulator, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, doc, getDoc, getDocs, query, where, onSnapshot, connectFirestoreEmulator } from 'firebase/firestore';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import { sortApprovedNews } from '../utils/newsWire';

// 1. Create the Context (The "Data Center")
const AppContext = createContext();

// 2. Create a custom hook so any file can easily access the data
export const useApp = () => useContext(AppContext);

const EMULATOR_STATE_KEY = '__DNA_FIREBASE_EMULATORS_CONNECTED__';
const APP_CHECK_STATE_KEY = '__DNA_FIREBASE_APP_CHECK_INITIALIZED__';

export let functions = null;

const initFirebaseSync = () => {
  if (typeof window === 'undefined') {
    return {
      app: null,
      auth: null,
      db: null,
      functions: null,
      storage: null,
      appId: null,
      isFirebaseActive: false,
      firebaseInitDone: true,
    };
  }
  try {
    const useEmulator = import.meta.env.VITE_USE_EMULATOR === 'true';
    const config = useEmulator
      ? {
          apiKey: 'demo-api-key',
          authDomain: '127.0.0.1',
          projectId: 'demo-dna-test',
          storageBucket: 'demo-dna-test.appspot.com',
          messagingSenderId: '000000000000',
          appId: import.meta.env.VITE_EMULATOR_APP_ID || 'demo-dna-app',
        }
      : {
          apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
          authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
          projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
          storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
          messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
          appId: import.meta.env.VITE_FIREBASE_APP_ID
        };
    if (config.apiKey) {
      const app = getApps().length > 0 ? getApp() : initializeApp(config);

      // Only run in the browser (keeps SSR / Vite pre-rendering from crashing)
      if (typeof window !== 'undefined' && !useEmulator && !globalThis[APP_CHECK_STATE_KEY]) {
        const siteKey = import.meta.env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY;
        if (siteKey) {
          initializeAppCheck(app, {
            provider: new ReCaptchaEnterpriseProvider(siteKey),
            isTokenAutoRefreshEnabled: true,
          });
          globalThis[APP_CHECK_STATE_KEY] = true;
        }
      }

      const auth = getAuth(app);
      const db = getFirestore(app);
      const functionsInstance = getFunctions(app);
      const storageInstance = getStorage(app);

      if (useEmulator && !globalThis[EMULATOR_STATE_KEY]) {
        connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
        connectFirestoreEmulator(db, '127.0.0.1', 8080);
        connectFunctionsEmulator(functionsInstance, '127.0.0.1', 5001);
        connectStorageEmulator(storageInstance, '127.0.0.1', 9199);
        globalThis[EMULATOR_STATE_KEY] = true;
      }

      functions = functionsInstance;

      return {
        app,
        auth,
        db,
        functions: functionsInstance,
        storage: storageInstance,
        appId: config.appId,
        isFirebaseActive: true,
        firebaseInitDone: true,
      };
    }
  } catch (e) {
    console.error("Firebase init error", e);
  }
  return {
    app: null,
    auth: null,
    db: null,
    functions: null,
    storage: null,
    appId: null,
    isFirebaseActive: false,
    firebaseInitDone: true,
  };
};

// 3. Create the Provider (The wrapper that holds the state)
export const AppProvider = ({ children }) => {
  const [firebase] = useState(initFirebaseSync);
  const [players, setPlayers] = useState([]);
  const [leaderboardPreview, setLeaderboardPreview] = useState(null);
  const [leaderboardPreviewLoading, setLeaderboardPreviewLoading] = useState(false);
  const [playerPiiById, setPlayerPiiById] = useState({});
  const [news, setNews] = useState([]);
  const [scouts, setScouts] = useState([]);
  const [dbStatus, setDbStatus] = useState("OFFLINE");
  const [authUser, setAuthUser] = useState(() => firebase.auth?.currentUser || null);
  const [authLoading, setAuthLoading] = useState(() => Boolean(firebase.isFirebaseActive && firebase.auth));

  // Never trust sessionStorage for authorization roles — derive exclusively from live Firebase Auth + Firestore
  const [authRole, setAuthRole] = useState(null);
  const [recruiterData, setRecruiterData] = useState(null);
  const [familyData, setFamilyData] = useState(null);
  const signupInProgressRef = useRef(false);
  const authSeqRef = useRef(0);

  const beginSignup = useCallback(() => {
    signupInProgressRef.current = true;
  }, []);

  const completeSignup = useCallback(({ user, role, recruiter = null, family = null }) => {
    signupInProgressRef.current = false;
    if (user) setAuthUser(user);
    setAuthRole(role || null);
    setRecruiterData(role === 'recruiter' ? recruiter : null);
    setFamilyData(role === 'parent' || role === 'athlete' ? family : null);
    setAuthLoading(false);
  }, []);

  const cancelSignup = useCallback(() => {
    signupInProgressRef.current = false;
    setAuthLoading(false);
  }, []);

  const syncLinkedFamilyProfile = useCallback(({ playerId, role = null }) => {
    authSeqRef.current += 1;
    if (role === 'parent' || role === 'athlete') {
      setAuthRole(role);
    }
    setFamilyData((prev) => ({
      ...(prev || {}),
      uid: firebase.auth?.currentUser?.uid || prev?.uid || null,
      email: firebase.auth?.currentUser?.email || prev?.email || '',
      athleteId: playerId || prev?.athleteId || null,
      linkedAthleteId: playerId || prev?.linkedAthleteId || null,
      ...(role ? { role } : {}),
    }));
    setAuthLoading(false);
  }, [firebase]);

  // Track live Firebase Auth state & derive verified role from claims + Firestore
  useEffect(() => {
    const { auth, db, appId, isFirebaseActive } = firebase;
    if (!isFirebaseActive || !auth) {
      setAuthLoading(false);
      return undefined;
    }

    let cancelled = false;

    const clearSessionAuth = () => {
      setAuthRole(null);
      setRecruiterData(null);
      setFamilyData(null);
      try {
        sessionStorage.removeItem('dna_auth_role');
        sessionStorage.removeItem('dna_recruiter_data');
        sessionStorage.removeItem('dna_family_data');
      } catch {
        // Ignore storage errors
      }
    };

    const unsub = onAuthStateChanged(auth, async (u) => {
      const currentSeq = ++authSeqRef.current;
      setAuthUser(u || null);

      if (!u) {
        clearSessionAuth();
        if (!cancelled && currentSeq === authSeqRef.current) setAuthLoading(false);
        return;
      }

      // While SignupPage is atomically writing the role/profile documents right after
      // createUserWithEmailAndPassword, avoid racing and clearing authRole to null.
      if (signupInProgressRef.current) {
        return;
      }

      try {
        const tokenResult = await u.getIdTokenResult();
        if (cancelled || currentSeq !== authSeqRef.current) return;

        // 1. Custom admin claim
        if (tokenResult?.claims?.admin === true) {
          setAuthRole('admin');
          setRecruiterData(null);
          setFamilyData(null);
          setAuthLoading(false);
          return;
        }

        if (db && appId) {
          // 2. Explicit Firestore admin allowlist doc (checked before recruiter/family docs
          //    so an allowlisted admin who also has a parent/recruiter doc is never downgraded)
          try {
            const adminSnap = await getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'admins', u.uid));
            if (cancelled || currentSeq !== authSeqRef.current) return;
            if (adminSnap.exists()) {
              setAuthRole('admin');
              setRecruiterData(null);
              setFamilyData(null);
              setAuthLoading(false);
              return;
            }
          } catch {
            // Non-admin user: ignore permission-denied on admins/{uid}
          }

          // 3. Owner-readable role docs
          const [recSnap, parentSnap, athleteSnap] = await Promise.all([
            getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'recruiters', u.uid)).catch(() => null),
            getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'parents', u.uid)).catch(() => null),
            getDoc(doc(db, 'artifacts', appId, 'public', 'data', 'athletes', u.uid)).catch(() => null),
          ]);
          if (cancelled || currentSeq !== authSeqRef.current) return;

          if (recSnap?.exists() && recSnap.data()?.role === 'recruiter') {
            setAuthRole('recruiter');
            setRecruiterData({ ...recSnap.data(), uid: u.uid });
            setFamilyData(null);
            setAuthLoading(false);
            return;
          }

          if (parentSnap?.exists()) {
            const pData = parentSnap.data() || {};
            setAuthRole('parent');
            setRecruiterData(null);
            setFamilyData({
              email: u.email || pData.email || '',
              uid: u.uid,
              athleteId: pData.linkedAthleteId || null,
              ...pData,
            });
            setAuthLoading(false);
            return;
          }

          if (athleteSnap?.exists()) {
            const aData = athleteSnap.data() || {};
            setAuthRole('athlete');
            setRecruiterData(null);
            setFamilyData({
              email: u.email || aData.email || '',
              uid: u.uid,
              athleteId: aData.linkedAthleteId || null,
              ...aData,
            });
            setAuthLoading(false);
            return;
          }

          // 4. Verified players UID linkage fallback (public collection)
          const playersCol = collection(db, 'artifacts', appId, 'public', 'data', 'players');
          const [guardianPlayersSnap, athletePlayersSnap] = await Promise.all([
            getDocs(query(playersCol, where('guardianUid', '==', u.uid))).catch(() => null),
            getDocs(query(playersCol, where('athleteUid', '==', u.uid))).catch(() => null),
          ]);
          if (cancelled || currentSeq !== authSeqRef.current) return;

          if (guardianPlayersSnap && !guardianPlayersSnap.empty) {
            setAuthRole('parent');
            setRecruiterData(null);
            setFamilyData({
              email: u.email || '',
              uid: u.uid,
              athleteId: guardianPlayersSnap.docs[0].id,
            });
            setAuthLoading(false);
            return;
          }

          if (athletePlayersSnap && !athletePlayersSnap.empty) {
            setAuthRole('athlete');
            setRecruiterData(null);
            setFamilyData({
              email: u.email || '',
              uid: u.uid,
              athleteId: athletePlayersSnap.docs[0].id,
            });
            setAuthLoading(false);
            return;
          }
        }

        // Signed in but no verified role (e.g., unlinked user)
        if (!cancelled && currentSeq === authSeqRef.current && !signupInProgressRef.current) {
          setAuthRole(null);
          setRecruiterData(null);
          setFamilyData(null);
          setAuthLoading(false);
        }
      } catch {
        if (!cancelled && currentSeq === authSeqRef.current && !signupInProgressRef.current) {
          setAuthRole(null);
          setRecruiterData(null);
          setFamilyData(null);
          setAuthLoading(false);
        }
      }
    });

    return () => {
      cancelled = true;
      unsub();
    };
  }, [firebase]);

  // Live Sync Public Collections (sanitized leaderboard preview + news; zero raw players reads while logged out)
  useEffect(() => {
    const { db, appId, isFirebaseActive } = firebase;
    if (!isFirebaseActive || !db) {
      setLeaderboardPreviewLoading(false);
      return;
    }

    setDbStatus("CONNECTING...");
    setLeaderboardPreviewLoading(true);

    const previewRef = doc(
      db,
      'artifacts',
      appId,
      'public',
      'data',
      'public_leaderboard',
      'preview'
    );

    const unsubPreview = onSnapshot(
      previewRef,
      (snap) => {
        setLeaderboardPreview(snap.exists() ? snap.data() : null);
        setLeaderboardPreviewLoading(false);
      },
      () => {
        setLeaderboardPreview(null);
        setLeaderboardPreviewLoading(false);
      }
    );

    const unsubNews = onSnapshot(
      query(
        collection(db, 'artifacts', appId, 'public', 'data', 'news'),
        where('status', '==', 'approved')
      ),
      snap => {
        setNews(sortApprovedNews(snap.docs.map(d => ({ id: d.id, ...d.data() })), 50));
        setDbStatus("LIVE SYNC");
      },
      err => {
        console.error("News listener error:", err?.code, err?.message, err);
      }
    );

    return () => { unsubPreview(); unsubNews(); };
  }, [firebase]);

  // Live Sync Full Players Collection ONLY for authenticated users (zero logged-out reads against raw players)
  useEffect(() => {
    const { db, appId, isFirebaseActive } = firebase;
    if (!isFirebaseActive || !db || !authUser) {
      setPlayers([]);
      return undefined;
    }

    const unsubPlayers = onSnapshot(
      collection(db, 'artifacts', appId, 'public', 'data', 'players'),
      snap => {
        setPlayers(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      },
      err => {
        console.error("Players listener error:", err?.code, err?.message, err);
      }
    );

    return () => unsubPlayers();
  }, [firebase, authUser]);

  // Live Sync Admin-Only Recruiters List (never subscribe for guests, scouts, or families)
  useEffect(() => {
    const { db, appId, isFirebaseActive } = firebase;
    if (!isFirebaseActive || !db || authRole !== 'admin' || !authUser) {
      setScouts([]);
      return undefined;
    }

    const unsubScouts = onSnapshot(
      collection(db, 'artifacts', appId, 'public', 'data', 'recruiters'),
      snap => {
        setScouts(snap.docs.map(d => ({ id: d.id, ...d.data() })));
      },
      err => {
        console.error("Scouts listener error:", err?.code, err?.message, err);
      }
    );

    return () => unsubScouts();
  }, [firebase, authRole, authUser]);

  // Live Sync Private Player PII (Admin: all docs; Owning Athlete/Parent: own doc only; Guests/Scouts: never)
  useEffect(() => {
    const { db, appId, isFirebaseActive } = firebase;
    if (!isFirebaseActive || !db || !authUser || !authRole) {
      setPlayerPiiById({});
      return undefined;
    }

    if (authRole === 'admin') {
      const unsubPii = onSnapshot(
        collection(db, 'artifacts', appId, 'private', 'data', 'playerPii'),
        snap => {
          const map = {};
          snap.docs.forEach(d => { map[d.id] = d.data(); });
          setPlayerPiiById(map);
        },
        err => {
          console.error("Admin playerPii listener error:", err?.code, err?.message, err);
        }
      );
      return () => unsubPii();
    }

    if (authRole === 'parent' || authRole === 'athlete') {
      const uid = authUser.uid;
      const matchedByUid = players.filter(
        p =>
          p.athleteUid === uid ||
          p.guardianUid === uid ||
          (familyData?.athleteId && p.id === familyData.athleteId)
      );

      if (matchedByUid.length > 0) {
        const unsubs = matchedByUid.map(p =>
          onSnapshot(
            doc(db, 'artifacts', appId, 'private', 'data', 'playerPii', p.id),
            snap => {
              setPlayerPiiById(prev => {
                if (!snap.exists()) {
                  if (!(p.id in prev)) return prev;
                  const next = { ...prev };
                  delete next[p.id];
                  return next;
                }
                return { ...prev, [p.id]: snap.data() };
              });
            },
            err => {
              console.error("Family playerPii doc error:", err?.code, err?.message, err);
            }
          )
        );
        return () => unsubs.forEach(u => u());
      }

      // Legacy fallback: only query playerPii when email is verified
      if (authUser.emailVerified && authUser.email) {
        const emailField = authRole === 'parent' ? 'guardianEmail' : 'athleteEmail';
        const q = query(
          collection(db, 'artifacts', appId, 'private', 'data', 'playerPii'),
          where(emailField, '==', authUser.email.toLowerCase())
        );
        const unsubQuery = onSnapshot(
          q,
          snap => {
            const map = {};
            snap.docs.forEach(d => { map[d.id] = d.data(); });
            setPlayerPiiById(map);
          },
          err => {
            console.error("Family playerPii query error:", err?.code, err?.message, err);
          }
        );
        return () => unsubQuery();
      }
    }

    setPlayerPiiById({});
    return undefined;
  }, [firebase, authRole, authUser, players, familyData?.athleteId]);

  // Bundle all the data and functions we want to share globally
  const value = {
    ...firebase,
    players, leaderboardPreview, leaderboardPreviewLoading,
    playerPiiById, news, scouts, dbStatus,
    authUser, authLoading,
    authRole, setAuthRole,
    recruiterData, setRecruiterData,
    familyData, setFamilyData,
    beginSignup, completeSignup, cancelSignup, syncLinkedFamilyProfile
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};