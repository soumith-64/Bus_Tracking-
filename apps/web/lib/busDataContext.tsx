'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  createDemoStore,
  DEFAULT_NOTIFICATION_PREFERENCES,
  getDemoStore,
  isPsgCollegeEmail,
  type DemoStore,
  type DemoStoreState,
  type DriverProfile,
  type GeoPoint,
  type UserProfile,
  type UserRole,
} from '@bus-track/shared';
import {
  completeCollegeEmailLinkSignIn,
  EMAIL_LINK_STORAGE_KEY,
  getFirebaseClient,
  isDemoModeEnabled,
  isReturningEmailLink,
  sendCollegeSignInLink,
  signInCollegeWithPassword,
} from './firebase';
import {
  createHostingerSyncedStore,
  fetchHostingerDbState,
  sendHostingerMutation,
} from './hostingerDbSync';

export interface ToastItem {
  id: string;
  title: string;
  body: string;
  severity: 'info' | 'delay' | 'alert';
  createdAt: number;
}

export interface SessionInfo {
  uid?: string;
  email: string;
  name: string;
  role: UserRole;
  rememberMe: boolean;
  verifiedViaFirebase?: boolean;
}

export interface BusDataContextValue {
  state: DemoStoreState;
  store: DemoStore;
  ready: boolean;
  authLoading: boolean;
  isDemoMode: boolean;
  firebaseConnected: boolean;
  needsEmailLinkConfirmation: boolean;
  session: SessionInfo | null;
  currentUser: UserProfile | null;
  userLocation: GeoPoint | null;
  refreshUserLocation: () => void;
  sendEmailLink: (
    email: string,
    rememberMe: boolean
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  completeEmailLink: (
    emailOverride?: string
  ) => Promise<{ ok: true; role: UserRole } | { ok: false; error: string }>;
  signInWithPassword: (
    email: string,
    password: string,
    rememberMe: boolean
  ) => Promise<{ ok: true; role: UserRole } | { ok: false; error: string }>;
  signInWithCollegeEmail: (
    email: string,
    rememberMe: boolean,
    roleOverride?: UserRole
  ) => { ok: true; role: UserRole } | { ok: false; error: string };
  signInAsRole: (role: UserRole) => void;
  signInWithGoogle: () => Promise<{ ok: true; role: UserRole } | { ok: false; error: string }>;
  signOut: () => void;
  pushToast: (msg: { title: string; body: string; severity?: 'info' | 'delay' | 'alert' }) => void;
  toasts: ToastItem[];
  dismissToast: (id: string) => void;
  requestNotificationPermission: () => Promise<NotificationPermission | 'unsupported'>;
}

const SESSION_KEY = 'psgitech-session-v2';
const HOSTINGER_POLL_MS = 2500;

function deriveNameFromEmail(email: string): string {
  const local = email.split('@')[0] ?? 'User';
  return local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function resolveRoleForEmail(
  email: string,
  drivers: DriverProfile[],
  storedRole?: UserRole
): UserRole {
  const lower = email.trim().toLowerCase();
  if (lower === 'admin@psgitech.ac.in' || lower.startsWith('transport@')) {
    return 'admin';
  }
  if (
    lower === 'management@psgitech.ac.in' ||
    lower.startsWith('principal@') ||
    lower.startsWith('hod@') ||
    lower.startsWith('mgmt')
  ) {
    return 'management';
  }
  if (
    storedRole &&
    ['student', 'parent', 'driver', 'admin', 'management'].includes(storedRole)
  ) {
    return storedRole;
  }
  const matchedDriver = drivers.find((d) => d.email.toLowerCase() === lower);
  if (
    matchedDriver ||
    lower.startsWith('driver') ||
    lower.startsWith('conductor')
  ) {
    return 'driver';
  }
  return 'student';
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
        uid: parsed.uid,
        email: parsed.email,
        name: parsed.name || deriveNameFromEmail(parsed.email),
        role: parsed.role as UserRole,
        rememberMe: Boolean(parsed.rememberMe),
        verifiedViaFirebase: Boolean(parsed.verifiedViaFirebase),
      };
    }
  } catch {
    return null;
  }
  return null;
}

const BusDataContext = createContext<BusDataContextValue | null>(null);

export function BusDataProvider({ children }: { children: React.ReactNode }) {
  const isDemoMode = isDemoModeEnabled();
  // In live mode (Hostinger DB + Firebase Auth), server disk is the single source of truth
  const baseStore = useMemo(
    () =>
      isDemoMode
        ? getDemoStore()
        : createDemoStore({ persist: false, startEmpty: true }),
    [isDemoMode]
  );
  const [state, setState] = useState<DemoStoreState>(() => baseStore.getState());
  const [ready, setReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [needsEmailLinkConfirmation, setNeedsEmailLinkConfirmation] = useState(false);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [userLocation, setUserLocation] = useState<GeoPoint | null>(null);
  const [firebaseConnected, setFirebaseConnected] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const lastServerUpdatedAtRef = useRef<number>(0);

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

  const getFirebaseIdToken = useCallback(async (): Promise<string | null> => {
    const fb = getFirebaseClient();
    const user = fb?.auth.currentUser;
    if (!user) return null;
    try {
      return await user.getIdToken();
    } catch {
      return null;
    }
  }, []);

  // Wrap baseStore with Hostinger persistent Server DB (/api/db/mutate) when live
  const store = useMemo<DemoStore>(() => {
    if (!isDemoMode) {
      return createHostingerSyncedStore(baseStore, {
        getIdToken: getFirebaseIdToken,
        onError: (action, message) => {
          pushToast({
            title: `Save failed (${action})`,
            body: message,
            severity: 'alert',
          });
        },
      });
    }
    return baseStore;
  }, [baseStore, getFirebaseIdToken, isDemoMode, pushToast]);

  const pullLatestHostingerDb = useCallback(
    async (forceFull = false, tokenOverride?: () => Promise<string | null>) => {
      if (isDemoMode) return;
      const since = forceFull ? 0 : lastServerUpdatedAtRef.current;
      const parentCode =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('code')
          : null;
      const res = await fetchHostingerDbState({
        since,
        getIdToken: tokenOverride ?? getFirebaseIdToken,
        parentCode,
      });
      if (!res) return;
      if (!res.unchanged && res.state) {
        lastServerUpdatedAtRef.current = res.state.updatedAt;
        baseStore.hydrateFromRemote(res.state);
      } else if (res.unchanged) {
        lastServerUpdatedAtRef.current = res.updatedAt;
      }
    },
    [baseStore, getFirebaseIdToken, isDemoMode]
  );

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

  // Hydrate Firebase Auth user and register them inside Hostinger's persistent DB
  const hydrateFirebaseUser = useCallback(
    async (fbUser: FirebaseUser): Promise<SessionInfo | null> => {
      const fb = getFirebaseClient();
      const email = (fbUser.email ?? '').trim().toLowerCase();

      if (!isPsgCollegeEmail(email)) {
        if (fb) {
          await fbSignOut(fb.auth).catch(() => undefined);
        }
        setSession(null);
        pushToast({
          title: 'College email required',
          body: 'Only verified @psgitech.ac.in accounts are permitted.',
          severity: 'alert',
        });
        return null;
      }

      // Ensure latest Hostinger DB is loaded before resolving driver/user roles
      const getThisToken = () => fbUser.getIdToken().catch(() => null);
      await pullLatestHostingerDb(true, getThisToken);

      const displayName =
        fbUser.displayName?.trim() || deriveNameFromEmail(email);

      // Persist signed-in user in Hostinger DB so Admin sees registered students immediately
      const regRes = await sendHostingerMutation(
        'registerUser',
        { uid: fbUser.uid, email, name: displayName },
        getThisToken
      );
      if (regRes.ok) {
        lastServerUpdatedAtRef.current = regRes.state.updatedAt;
        baseStore.hydrateFromRemote(regRes.state);
      }

      const freshState = baseStore.getState();
      const existingProfile = freshState.users.find(
        (u) => u.uid === fbUser.uid || u.email?.toLowerCase() === email
      );

      const role = resolveRoleForEmail(
        email,
        freshState.drivers,
        existingProfile?.role
      );

      const info: SessionInfo = {
        uid: fbUser.uid,
        email,
        name: existingProfile?.name || displayName,
        role,
        rememberMe: true,
        verifiedViaFirebase: true,
      };
      persistSession(info);
      return info;
    },
    [baseStore, persistSession, pullLatestHostingerDb, pushToast]
  );

  // Initial mount: hydrate Hostinger DB, subscribe to Firebase Auth, and start live polling
  useEffect(() => {
    setState(baseStore.getState());
    const unsubDemo = baseStore.subscribe((next) => {
      setState(next);
    });

    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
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

      // Load full Hostinger persistent DB right away (even for Parent invite-code visitors)
      void pullLatestHostingerDb(true);

      // Complete Google Sign-In redirect on mobile browsers (iOS Safari / Private mode)
      void getRedirectResult(fb.auth)
        .then((cred) => {
          if (cred?.user) {
            return hydrateFirebaseUser(cred.user);
          }
          return null;
        })
        .catch(() => undefined);

      // Automatically complete Firebase Email Link sign-in if returning from college inbox
      if (isReturningEmailLink()) {
        const savedEmail =
          typeof window !== 'undefined'
            ? window.localStorage.getItem(EMAIL_LINK_STORAGE_KEY)
            : null;
        if (savedEmail && isPsgCollegeEmail(savedEmail)) {
          setAuthLoading(true);
          completeCollegeEmailLinkSignIn(savedEmail)
            .then((cred) => hydrateFirebaseUser(cred.user))
            .catch((err: unknown) => {
              pushToast({
                title: 'Sign-in link expired or invalid',
                body:
                  err instanceof Error
                    ? err.message
                    : 'Please request a fresh sign-in link.',
                severity: 'alert',
              });
            })
            .finally(() => setAuthLoading(false));
        } else {
          setNeedsEmailLinkConfirmation(true);
        }
      }

      const unsubAuth = onAuthStateChanged(fb.auth, (fbUser) => {
        if (fbUser) {
          void hydrateFirebaseUser(fbUser).finally(() => setReady(true));
        } else {
          const restored = readStoredSession();
          if (restored && restored.role === 'parent') {
            setSession(restored);
          } else {
            setSession(null);
          }
          void pullLatestHostingerDb(true).finally(() => setReady(true));
        }
      });
      unsubs.push(unsubAuth);

      // Live cross-device polling from Hostinger DB (laptop <-> iPhone <-> driver phone)
      const pollTimer = window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          void pullLatestHostingerDb(false);
        }
      }, HOSTINGER_POLL_MS);

      const handleFocusOrVisible = () => {
        if (document.visibilityState === 'visible') {
          void pullLatestHostingerDb(false);
        }
      };
      window.addEventListener('focus', handleFocusOrVisible);
      document.addEventListener('visibilitychange', handleFocusOrVisible);

      unsubs.push(() => {
        window.clearInterval(pollTimer);
        window.removeEventListener('focus', handleFocusOrVisible);
        document.removeEventListener('visibilitychange', handleFocusOrVisible);
      });
    } else {
      const restored = readStoredSession();
      if (restored) {
        setSession(restored);
      }
      setReady(true);
    }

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
  }, [
    baseStore,
    hydrateFirebaseUser,
    isDemoMode,
    pullLatestHostingerDb,
    pushToast,
    refreshUserLocation,
  ]);

  const currentUser = useMemo<UserProfile | null>(() => {
    if (!session) return null;
    const alloc = store.getStudentAllocation(session.email);
    const existing = state.users.find(
      (u) =>
        (session.uid && u.uid === session.uid) ||
        u.email?.toLowerCase() === session.email.toLowerCase()
    );
    if (existing) {
      return {
        ...existing,
        uid: session.uid ?? existing.uid,
        role: session.role,
        routeId: alloc?.routeId ?? existing.routeId,
        stopId: alloc?.stopId ?? existing.stopId,
      };
    }
    return {
      uid:
        session.uid ??
        `uid-${session.email.toLowerCase().replace(/[^a-z0-9]/g, '-')}`,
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

  const sendEmailLink = useCallback(
    async (
      rawEmail: string,
      rememberMe: boolean
    ): Promise<{ ok: true } | { ok: false; error: string }> => {
      const email = rawEmail.trim().toLowerCase();
      if (!isPsgCollegeEmail(email)) {
        return {
          ok: false,
          error: 'Only @psgitech.ac.in college email addresses are allowed.',
        };
      }
      setAuthLoading(true);
      try {
        await sendCollegeSignInLink(email, rememberMe);
        return { ok: true };
      } catch (err: unknown) {
        const message =
          err instanceof Error
            ? err.message
            : 'Unable to send sign-in link. Ensure Email Link auth is enabled in Firebase.';
        return { ok: false, error: message };
      } finally {
        setAuthLoading(false);
      }
    },
    []
  );

  const completeEmailLink = useCallback(
    async (
      emailOverride?: string
    ): Promise<{ ok: true; role: UserRole } | { ok: false; error: string }> => {
      setAuthLoading(true);
      try {
        const cred = await completeCollegeEmailLinkSignIn(emailOverride);
        const info = await hydrateFirebaseUser(cred.user);
        setNeedsEmailLinkConfirmation(false);
        if (!info) {
          return {
            ok: false,
            error: 'Only @psgitech.ac.in college email addresses are allowed.',
          };
        }
        return { ok: true, role: info.role };
      } catch (err: unknown) {
        return {
          ok: false,
          error:
            err instanceof Error
              ? err.message
              : 'Could not verify the sign-in link.',
        };
      } finally {
        setAuthLoading(false);
      }
    },
    [hydrateFirebaseUser]
  );

  const signInWithPassword = useCallback(
    async (
      rawEmail: string,
      password: string,
      rememberMe: boolean
    ): Promise<{ ok: true; role: UserRole } | { ok: false; error: string }> => {
      const email = rawEmail.trim().toLowerCase();
      if (!isPsgCollegeEmail(email)) {
        return {
          ok: false,
          error: 'Only @psgitech.ac.in college email addresses are allowed.',
        };
      }
      setAuthLoading(true);
      try {
        const cred = await signInCollegeWithPassword(email, password, rememberMe);
        const info = await hydrateFirebaseUser(cred.user);
        if (!info) {
          return {
            ok: false,
            error: 'Only @psgitech.ac.in college email addresses are allowed.',
          };
        }
        return { ok: true, role: info.role };
      } catch (err: unknown) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: string }).code)
            : '';
        if (
          code === 'auth/invalid-credential' ||
          code === 'auth/wrong-password' ||
          code === 'auth/user-not-found'
        ) {
          return { ok: false, error: 'Incorrect email or password.' };
        }
        return {
          ok: false,
          error:
            err instanceof Error ? err.message : 'Unable to sign in with password.',
        };
      } finally {
        setAuthLoading(false);
      }
    },
    [hydrateFirebaseUser]
  );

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

      const role = roleOverride ?? resolveRoleForEmail(email, state.drivers);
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

  const signInWithGoogle = useCallback(async (): Promise<
    { ok: true; role: UserRole } | { ok: false; error: string }
  > => {
    const fb = getFirebaseClient();
    if (!fb || isDemoMode) {
      return {
        ok: false,
        error: 'Firebase is not configured in this environment.',
      };
    }
    setAuthLoading(true);
    try {
      const cred = await signInWithPopup(fb.auth, fb.googleProvider);
      const email = (cred.user.email ?? '').trim().toLowerCase();
      if (!isPsgCollegeEmail(email)) {
        await fbSignOut(fb.auth);
        return {
          ok: false,
          error: 'Only @psgitech.ac.in Google accounts are allowed.',
        };
      }
      const info = await hydrateFirebaseUser(cred.user);
      if (!info) {
        return {
          ok: false,
          error: 'Only @psgitech.ac.in accounts are allowed.',
        };
      }
      return { ok: true, role: info.role };
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        await signInWithRedirect(fb.auth, fb.googleProvider);
        return { ok: false, error: 'Redirecting to Google Sign-In...' };
      }
      return {
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'Google Sign-In was cancelled or blocked.',
      };
    } finally {
      setAuthLoading(false);
    }
  }, [hydrateFirebaseUser, isDemoMode]);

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
    return perm;
  }, []);

  const value = useMemo<BusDataContextValue>(
    () => ({
      state,
      store,
      ready,
      authLoading,
      isDemoMode,
      firebaseConnected,
      needsEmailLinkConfirmation,
      session,
      currentUser,
      userLocation,
      refreshUserLocation,
      sendEmailLink,
      completeEmailLink,
      signInWithPassword,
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
      authLoading,
      isDemoMode,
      firebaseConnected,
      needsEmailLinkConfirmation,
      session,
      currentUser,
      userLocation,
      refreshUserLocation,
      sendEmailLink,
      completeEmailLink,
      signInWithPassword,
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
