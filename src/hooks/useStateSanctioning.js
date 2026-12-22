// src/hooks/useStateSanctioning.js
// Subscribes to public Firestore `state_sanctioning` docs with canonical 50-state fallback
// and SSR build-time injection support.

import { useState, useEffect } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { STATE_SANCTIONING_DATA } from '../data/stateSanctioning';

let ssrSanctioningCache = null;

export function setSsrStateSanctioning(records) {
  ssrSanctioningCache = Array.isArray(records) && records.length > 0 ? records : null;
}

const mergeWithCanonicalStates = (liveDocs = []) => {
  const bySlug = new Map(STATE_SANCTIONING_DATA.map((s) => [s.stateSlug, { ...s }]));
  for (const docData of liveDocs) {
    const slug = String(docData.stateSlug || docData.id || '').trim().toLowerCase();
    if (!slug) continue;
    const base = bySlug.get(slug) || {};
    bySlug.set(slug, {
      ...base,
      ...docData,
      stateSlug: slug,
    });
  }
  return Array.from(bySlug.values()).sort((a, b) =>
    String(a.stateName || '').localeCompare(String(b.stateName || ''))
  );
};

export function useStateSanctioning(db, appId, isFirebaseActive = true) {
  const [states, setStates] = useState(() =>
    ssrSanctioningCache ? mergeWithCanonicalStates(ssrSanctioningCache) : STATE_SANCTIONING_DATA
  );
  const [loading, setLoading] = useState(Boolean(isFirebaseActive && db && appId));

  useEffect(() => {
    if (!isFirebaseActive || !db || !appId) {
      setLoading(false);
      return undefined;
    }

    const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'state_sanctioning');
    const unsub = onSnapshot(
      colRef,
      (snap) => {
        if (!snap.empty) {
          const live = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          setStates(mergeWithCanonicalStates(live));
        } else {
          setStates(STATE_SANCTIONING_DATA);
        }
        setLoading(false);
      },
      (err) => {
        console.warn('state_sanctioning listener fallback:', err?.message || err);
        setStates(STATE_SANCTIONING_DATA);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [db, appId, isFirebaseActive]);

  return { states, loading };
}
