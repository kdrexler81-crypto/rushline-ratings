// src/hooks/useCollegeCount.js
// Single client/SSR source of truth for the live Firestore colleges count.
// Uses Firestore getCountFromServer() (1 index read per 1,000 entries — zero unbounded getDocs()),
// shares one module-level cache + sessionStorage across all routes, and stays hydration-safe with SSR.
import { useState, useEffect } from 'react';
import { collection, getCountFromServer } from 'firebase/firestore';
import { useApp } from '../context/AppContext';
import {
  DEFAULT_COLLEGE_COUNT,
  COLLEGE_COUNT_STORAGE_KEY,
  normalizeCollegeCount,
  formatCollegeCount,
} from '../config/constants';

let ssrCollegeCount = DEFAULT_COLLEGE_COUNT;
let cachedCollegeCount = null;
let inFlightCountPromise = null;
const subscribers = new Set();

export function setSsrCollegeCount(count) {
  ssrCollegeCount = normalizeCollegeCount(count);
}

export function setCachedCollegeCount(count) {
  const normalized = Number(count);
  if (!Number.isFinite(normalized) || normalized <= 0) return;
  const next = Math.floor(normalized);
  cachedCollegeCount = next;
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(COLLEGE_COUNT_STORAGE_KEY, String(next));
    } catch {
      // Ignore private-mode / storage quota errors
    }
  }
  subscribers.forEach((fn) => fn(next));
}

function readHydrationSafeInitialCount() {
  if (typeof window === 'undefined') {
    return ssrCollegeCount;
  }
  if (cachedCollegeCount !== null) {
    return cachedCollegeCount;
  }
  // Match the exact count embedded by scripts/prerender.mjs on first paint to avoid hydration mismatch
  try {
    const rootAttr = document.getElementById('root')?.getAttribute('data-college-count');
    if (rootAttr) {
      const parsed = Number(rootAttr);
      if (Number.isFinite(parsed) && parsed > 0) {
        return Math.floor(parsed);
      }
    }
  } catch {
    // Ignore DOM access errors
  }
  return DEFAULT_COLLEGE_COUNT;
}

export function useCollegeCount(overrideCount) {
  const appCtx = useApp() || {};
  const { db, appId, isFirebaseActive } = appCtx;

  const hasValidOverride = Number.isFinite(Number(overrideCount)) && Number(overrideCount) > 0;
  const [count, setCount] = useState(() =>
    hasValidOverride ? Math.floor(Number(overrideCount)) : readHydrationSafeInitialCount()
  );

  useEffect(() => {
    if (hasValidOverride) {
      const next = Math.floor(Number(overrideCount));
      setCount(next);
      setCachedCollegeCount(next);
    }
  }, [hasValidOverride, overrideCount]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const handleUpdate = (nextCount) => setCount(nextCount);
    subscribers.add(handleUpdate);

    // Sync from sessionStorage after hydration if already resolved earlier in this session
    if (cachedCollegeCount === null) {
      try {
        const stored = Number(window.sessionStorage.getItem(COLLEGE_COUNT_STORAGE_KEY));
        if (Number.isFinite(stored) && stored > 0) {
          cachedCollegeCount = Math.floor(stored);
          setCount(cachedCollegeCount);
        }
      } catch {
        // Ignore storage read errors
      }
    } else {
      setCount(cachedCollegeCount);
    }

    // Fetch exact live count once via Firestore aggregation query (getCountFromServer)
    if (isFirebaseActive && db && appId && !inFlightCountPromise) {
      const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'colleges');
      inFlightCountPromise = getCountFromServer(colRef)
        .then((snap) => {
          const liveCount = Number(snap?.data?.()?.count);
          if (Number.isFinite(liveCount) && liveCount > 0) {
            setCachedCollegeCount(liveCount);
          }
        })
        .catch(() => {
          // Keep SSR/sessionStorage/DEFAULT_COLLEGE_COUNT gracefully on network/offline failure
          inFlightCountPromise = null;
        });
    }

    return () => {
      subscribers.delete(handleUpdate);
    };
  }, [db, appId, isFirebaseActive]);

  const resolvedCount = hasValidOverride ? Math.floor(Number(overrideCount)) : count;
  return {
    collegeCount: resolvedCount,
    collegeCountLabel: formatCollegeCount(resolvedCount, { plus: true }),
    collegeCountExact: formatCollegeCount(resolvedCount, { plus: false }),
  };
}
