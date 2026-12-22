'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { onAuthStateChanged, signInWithPopup, signOut as fbSignOut } from 'firebase/auth';
import { collection, doc, onSnapshot, setDoc, arrayUnion } from 'firebase/firestore';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  getDemoStore,
  isPsgCollegeEmail,
  type Bus,
  type BusRoute,
  type DemoStore,
  type DemoStoreState,
  type DriverProfile,
  type GeoPoint,
  type Grievance,
  type Notice,
  type Trip,
  type UserProfile,
  type UserRole,
} from '@bus-track/shared';
import { getFcmWebToken, getFirebaseClient, isDemoModeEnabled } from './firebase';

export interface ToastItem {
  id: string;
  title: string;
  body: string;
  severity: 'info' | 'delay' | 'alert';
  createdAt: number;
}

export interface SessionInfo {
  email: string;
  name: string;
  role: UserRole;
  rememberMe: boolean;
}

export interface BusDataContextValue {
  state: DemoStoreState;
  store: DemoStore;
  ready: boolean;
  isDemoMode: boolean;
  firebaseConnected: boolean;
  session: SessionInfo | null;
  currentUser: UserProfile | null;
  userLocation: GeoPoint | null;
  refreshUserLocation: () => void;
  signInWithCollegeEmail: (
    email: string,
    rememberMe: boolean,
    roleOverride?: UserRole
  ) => { ok: true; role: UserRole } | { ok: false; error: string };
  signInAsRole: (role: UserRole) => void;
  signInWithGoogle: () => Promise<void>;
  signOut: () => void;
  pushToast: (msg: { title: string; body: string; severity?: 'info' | 'delay' | 'alert' }) => void;
  toasts: ToastItem[];
  dismissToast: (id: string) => void;
  requestNotificationPermission: () => Promise<NotificationPermission | 'unsupported'>;
}

const SESSION_KEY = 'psgitech-session-v2';

function deriveNameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? 'User';
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function readStoredSession(): SessionInfo | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      window.localStorage.getItem(SESSION_KEY) ??
      window.sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SessionInfo>;
    if (
      parsed &&
      typeof parsed.email === 'string' &&
      typeof parsed.role === 'string' &&
      ['student', 'parent', 'driver', 'admin', 'management'].includes(parsed.role)
    ) {
      return {
        email: parsed.email,
        name: parsed.name || deriveNameFromEmail(parsed.email),
        role: parsed.role as UserRole,
        rememberMe: Boolean(parsed.rememberMe),
      };
    }
  } catch {
    return null;
  }
  return null;
}

const BusDataContext = createContext<BusDataContextValue | null>(null);

export function BusDataProvider({ children }: { children: React.ReactNode }) {
  const store = useMemo(() => getDemoStore(), []);
  const [state, setState] = useState<DemoStoreState>(() => store.getState());
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [userLocation, setUserLocation] = useState<GeoPoint | null>(null);
  const [firebaseConnected, setFirebaseConnected] = useState(false);
  const [firebaseUid, setFirebaseUid] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const isDemoMode = isDemoModeEnabled();

  const refreshUserLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      () => undefined,
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 15_000 }
    );
  }, []);

  useEffect(() => {
    setState(store.getState());
    const unsubDemo = store.subscribe((next) => {
      setState(next);
    });

    if (typeof window !== 'undefined') {
      const restored = readStoredSession();
      if (restored) {
        setSession(restored);
      }
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js').catch(() => undefined);
      }
    }

    // Track user's live current location for the map
    let geoWatchId: number | null = null;
    if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      refreshUserLocation();
      geoWatchId = navigator.geolocation.watchPosition(
        (pos) => {
          setUserLocation({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          });
        },
        () => undefined,
        { enableHighAccuracy: true, maximumAge: 15_000, timeout: 15_000 }
      );
    }

    const unsubs: Array<() => void> = [unsubDemo];

    const fb = getFirebaseClient();
    if (fb && !isDemoMode) {
      setFirebaseConnected(true);

      const unsubAuth = onAuthStateChanged(fb.auth, (fbUser) => {
        setFirebaseUid(fbUser ? fbUser.uid : null);
      });
      unsubs.push(unsubAuth);

      const attachCollection = <T,>(
        colName: 'routes' | 'buses' | 'drivers' | 'trips' | 'notices' | 'grievances'
      ) => {
        const unsubCol = onSnapshot(
          collection(fb.db, colName),
          (snap) => {
            if (snap.empty) return;
            const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as object) }) as T);
            setState((prev) => ({
              ...prev,
              [colName]: docs,
              updatedAt: Date.now(),
            }));
          },
          () => undefined
        );
        unsubs.push(unsubCol);
      };

      attachCollection<BusRoute>('routes');
      attachCollection<Bus>('buses');
      attachCollection<DriverProfile>('drivers');
      attachCollection<Trip>('trips');
      attachCollection<Notice>('notices');
      attachCollection<Grievance>('grievances');
    }

    setReady(true);
    return () => {
      if (
        geoWatchId !== null &&
        typeof navigator !== 'undefined' &&
        'geolocation' in navigator
      ) {
        navigator.geolocation.clearWatch(geoWatchId);
      }
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }, [isDemoMode, refreshUserLocation, store]);

  const currentUser = useMemo<UserProfile | null>(() => {
    if (!session) return null;
    const alloc = store.getStudentAllocation(session.email);
    const existing = state.users.find(
      (u) => u.email?.toLowerCase() === session.email.toLowerCase()
    );
    if (existing) {
      return {
        ...existing,
        routeId: alloc?.routeId ?? existing.routeId,
        stopId: alloc?.stopId ?? existing.stopId,
      };
    }
    return {
      uid: `uid-${session.email.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
      role: session.role,
      name: alloc?.studentName || session.name,
      email: session.email,
      routeId: alloc?.routeId ?? null,
      stopId: alloc?.stopId ?? null,
      notifications: { ...DEFAULT_NOTIFICATION_PREFERENCES },
      locale: 'en',
      createdAt: Date.now(),
    };
  }, [session, state.users, store]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback(
    (msg: { title: string; body: string; severity?: 'info' | 'delay' | 'alert' }) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const item: ToastItem = {
        id,
        title: msg.title,
        body: msg.body,
        severity: msg.severity ?? 'info',
        createdAt: Date.now(),
      };
      setToasts((prev) => [item, ...prev].slice(0, 4));
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5000);
    },
    []
  );

  const persistSession = useCallback((info: SessionInfo) => {
    setSession(info);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(SESSION_KEY);
      window.sessionStorage.removeItem(SESSION_KEY);
      if (info.rememberMe) {
        window.localStorage.setItem(SESSION_KEY, JSON.stringify(info));
      } else {
        window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(info));
      }
    }
  }, []);

  const signInWithCollegeEmail = useCallback(
    (
      rawEmail: string,
      rememberMe: boolean,
      roleOverride?: UserRole
    ): { ok: true; role: UserRole } | { ok: false; error: string } => {
      const email = rawEmail.trim().toLowerCase();
      if (!isPsgCollegeEmail(email)) {
        return {
          ok: false,
          error: 'Only @psgitech.ac.in college email addresses are allowed.',
        };
      }

      let role: UserRole = roleOverride ?? 'student';
      if (!roleOverride) {
        const matchedDriver = state.drivers.find(
          (d) => d.email.toLowerCase() === email
        );
        if (email === 'admin@psgitech.ac.in' || email.startsWith('transport@')) {
          role = 'admin';
        } else if (
          email === 'management@psgitech.ac.in' ||
          email.startsWith('principal@') ||
          email.startsWith('hod@') ||
          email.startsWith('mgmt')
        ) {
          role = 'management';
        } else if (
          matchedDriver ||
          email.startsWith('driver') ||
          email.startsWith('conductor')
        ) {
          role = 'driver';
        } else {
          role = 'student';
        }
      }

      const info: SessionInfo = {
        email,
        name: deriveNameFromEmail(email),
        role,
        rememberMe,
      };
      persistSession(info);
      return { ok: true, role };
    },
    [persistSession, state.drivers]
  );

  const signInAsRole = useCallback(
    (role: UserRole) => {
      const email =
        role === 'admin'
          ? 'admin@psgitech.ac.in'
          : role === 'management'
          ? 'management@psgitech.ac.in'
          : role === 'driver'
          ? 'driver@psgitech.ac.in'
          : role === 'parent'
          ? 'parent@psgitech.ac.in'
          : 'student@psgitech.ac.in';
      persistSession({
        email,
        name: deriveNameFromEmail(email),
        role,
        rememberMe: true,
      });
    },
    [persistSession]
  );

  const signInWithGoogle = useCallback(async () => {
    const fb = getFirebaseClient();
    if (fb && !isDemoMode) {
      const cred = await signInWithPopup(fb.auth, fb.googleProvider);
      const email = cred.user.email ?? '';
      if (!isPsgCollegeEmail(email)) {
        await fbSignOut(fb.auth);
        pushToast({
          title: 'College email required',
          body: 'Please sign in with your @psgitech.ac.in account.',
          severity: 'alert',
        });
        return;
      }
      signInWithCollegeEmail(email, true);
    }
  }, [isDemoMode, pushToast, signInWithCollegeEmail]);

  const signOut = useCallback(() => {
    const fb = getFirebaseClient();
    if (fb && !isDemoMode) {
      void fbSignOut(fb.auth);
    }
    setSession(null);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(SESSION_KEY);
      window.sessionStorage.removeItem(SESSION_KEY);
    }
  }, [isDemoMode]);

  const requestNotificationPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported' as const;
    }
    let perm: NotificationPermission = window.Notification.permission;
    if (perm !== 'granted') {
      try {
        perm = await window.Notification.requestPermission();
      } catch {
        return 'denied' as const;
      }
    }
    if (perm === 'granted') {
      const fcmToken = await getFcmWebToken();
      const fb = getFirebaseClient();
      if (fcmToken && fb && firebaseUid) {
        await setDoc(
          doc(fb.db, 'users', firebaseUid),
          { fcmTokens: arrayUnion(fcmToken), updatedAt: Date.now() },
          { merge: true }
        ).catch(() => undefined);
      }
    }
    return perm;
  }, [firebaseUid]);

  const value = useMemo<BusDataContextValue>(
    () => ({
      state,
      store,
      ready,
      isDemoMode,
      firebaseConnected,
      session,
      currentUser,
      userLocation,
      refreshUserLocation,
      signInWithCollegeEmail,
      signInAsRole,
      signInWithGoogle,
      signOut,
      pushToast,
      toasts,
      dismissToast,
      requestNotificationPermission,
    }),
    [
      state,
      store,
      ready,
      isDemoMode,
      firebaseConnected,
      session,
      currentUser,
      userLocation,
      refreshUserLocation,
      signInWithCollegeEmail,
      signInAsRole,
      signInWithGoogle,
      signOut,
      pushToast,
      toasts,
      dismissToast,
      requestNotificationPermission,
    ]
  );

  return (
    <BusDataContext.Provider value={value}>
      {children}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex w-[min(340px,calc(100vw-2rem))] flex-col gap-2"
        >
          {toasts.map((toast) => {
            const borderTone =
              toast.severity === 'alert'
                ? 'border-rose-300'
                : toast.severity === 'delay'
                ? 'border-amber-300'
                : 'border-emerald-300';
            return (
              <div
                key={toast.id}
                role="status"
                className={`rounded-2xl border bg-white p-3.5 text-slate-950 shadow-xl shadow-slate-900/15 ${borderTone}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold">{toast.title}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{toast.body}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissToast(toast.id)}
                    aria-label="Close"
                    className="rounded-lg px-2 py-0.5 text-xs font-bold text-slate-400 hover:bg-slate-100 hover:text-slate-800"
                  >
                    ✕
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </BusDataContext.Provider>
  );
}

export function useBusData(): BusDataContextValue {
  const ctx = useContext(BusDataContext);
  if (!ctx) {
    throw new Error('useBusData must be used inside BusDataProvider');
  }
  return ctx;
}
