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
  getDemoStore,
  type Bus,
  type BusRoute,
  type DemoStore,
  type DemoStoreState,
  type DriverProfile,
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

export interface BusDataContextValue {
  state: DemoStoreState;
  store: DemoStore;
  ready: boolean;
  isDemoMode: boolean;
  firebaseConnected: boolean;
  currentUser: UserProfile | null;
  signInAsRole: (role: UserRole) => void;
  signInWithGoogle: () => Promise<void>;
  signOut: () => void;
  pushToast: (msg: { title: string; body: string; severity?: 'info' | 'delay' | 'alert' }) => void;
  toasts: ToastItem[];
  dismissToast: (id: string) => void;
  requestNotificationPermission: () => Promise<NotificationPermission | 'unsupported'>;
}

const SESSION_ROLE_KEY = 'bus-track-active-role-v1';

const BusDataContext = createContext<BusDataContextValue | null>(null);

export function BusDataProvider({ children }: { children: React.ReactNode }) {
  const store = useMemo(() => getDemoStore(), []);
  const [state, setState] = useState<DemoStoreState>(() => store.getState());
  const [ready, setReady] = useState(false);
  const [activeRole, setActiveRole] = useState<UserRole | null>(null);
  const [firebaseConnected, setFirebaseConnected] = useState(false);
  const [firebaseUid, setFirebaseUid] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const isDemoMode = isDemoModeEnabled();

  useEffect(() => {
    setState(store.getState());
    const unsubDemo = store.subscribe((next) => {
      setState(next);
    });

    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem(SESSION_ROLE_KEY) as UserRole | null;
      if (saved && ['student', 'parent', 'driver', 'admin'].includes(saved)) {
        setActiveRole(saved);
      }
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js').catch(() => undefined);
      }
    }

    const unsubs: Array<() => void> = [unsubDemo];

    // Auto-connect Firebase Auth + live Cloud Firestore listeners when configured & live mode enabled
    const fb = getFirebaseClient();
    if (fb && !isDemoMode) {
      setFirebaseConnected(true);

      const unsubAuth = onAuthStateChanged(fb.auth, (fbUser) => {
        setFirebaseUid(fbUser ? fbUser.uid : null);
      });
      unsubs.push(unsubAuth);

      const attachCollection = <T,>(
        colName: 'routes' | 'buses' | 'drivers' | 'trips' | 'notices'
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
          () => {
            // Silently keep DemoStore snapshot if unauthenticated or offline
          }
        );
        unsubs.push(unsubCol);
      };

      attachCollection<BusRoute>('routes');
      attachCollection<Bus>('buses');
      attachCollection<DriverProfile>('drivers');
      attachCollection<Trip>('trips');
      attachCollection<Notice>('notices');
    }

    setReady(true);
    return () => {
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }, [isDemoMode, store]);

  const currentUser = useMemo<UserProfile | null>(() => {
    if (!activeRole) return null;
    return state.users.find((u) => u.role === activeRole) ?? null;
  }, [activeRole, state.users]);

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

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted'
      ) {
        try {
          new window.Notification(msg.title, {
            body: msg.body,
            icon: '/icons/bus-192.svg',
          });
        } catch {
          // Fallback to in-app toast only
        }
      }

      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 6000);
    },
    []
  );

  const signInAsRole = useCallback((role: UserRole) => {
    setActiveRole(role);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(SESSION_ROLE_KEY, role);
    }
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const fb = getFirebaseClient();
    if (fb && !isDemoMode) {
      await signInWithPopup(fb.auth, fb.googleProvider);
      setActiveRole('student');
      return;
    }
    signInAsRole('student');
    pushToast({
      title: 'Signed in as demo student',
      body: 'Connected with Anna Engineering College demo account.',
      severity: 'info',
    });
  }, [isDemoMode, pushToast, signInAsRole]);

  const signOut = useCallback(() => {
    const fb = getFirebaseClient();
    if (fb && !isDemoMode) {
      void fbSignOut(fb.auth);
    }
    setActiveRole(null);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(SESSION_ROLE_KEY);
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
      currentUser,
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
      currentUser,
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
          className="fixed top-4 right-4 z-50 flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2"
        >
          {toasts.map((toast) => {
            const borderTone =
              toast.severity === 'alert'
                ? 'border-status-alert'
                : toast.severity === 'delay'
                ? 'border-status-delayed'
                : 'border-amber-bus';
            return (
              <div
                key={toast.id}
                role="status"
                className={`rounded-card border bg-surface p-3 text-charcoal dark:bg-asphalt dark:text-road-white ${borderTone}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-display text-sm font-semibold">{toast.title}</p>
                    <p className="mt-0.5 text-xs text-ink-muted dark:text-[#C9C5BC]">
                      {toast.body}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissToast(toast.id)}
                    aria-label="Dismiss notification"
                    className="rounded px-1.5 py-0.5 text-xs font-medium text-ink-muted hover:text-charcoal dark:hover:text-road-white"
                  >
                    Close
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
