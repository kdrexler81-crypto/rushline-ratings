// src/hooks/useEvents.js
// Shared hook for unified `camps` (events) collection with SSR build-time injection support.

import { useState, useEffect } from 'react';
import { collection, query, orderBy, onSnapshot } from 'firebase/firestore';
import { normalizeEventRecord } from '../utils/eventsHub';
import { FALLBACK_EVENTS } from '../data/fallbackEvents';

let ssrEventsCache = null;

export function setSsrEvents(records) {
  ssrEventsCache = Array.isArray(records)
    ? records.map((ev) => normalizeEventRecord(ev))
    : null;
}

export function useEvents(db, appId, isFirebaseActive = true) {
  const [events, setEvents] = useState(() =>
    ssrEventsCache
      ? ssrEventsCache
      : FALLBACK_EVENTS.map((ev) => normalizeEventRecord(ev))
  );
  const [loading, setLoading] = useState(Boolean(isFirebaseActive && db && appId));

  useEffect(() => {
    if (!isFirebaseActive || !db || !appId) {
      setLoading(false);
      return undefined;
    }

    const q = query(
      collection(db, 'artifacts', appId, 'public', 'data', 'camps'),
      orderBy('date', 'asc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = [];
        snap.forEach((docSnap) =>
          list.push(normalizeEventRecord({ id: docSnap.id, ...docSnap.data() }))
        );
        setEvents(list.length > 0 ? list : FALLBACK_EVENTS.map((ev) => normalizeEventRecord(ev)));
        setLoading(false);
      },
      (err) => {
        console.warn('Events listener fallback:', err?.message || err);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [db, appId, isFirebaseActive]);

  return { events, loading };
}
