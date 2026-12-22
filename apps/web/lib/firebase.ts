'use client';

import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  isSignInWithEmailLink,
  sendSignInLinkToEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithEmailLink,
  type Auth,
  type UserCredential,
} from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, type Firestore } from 'firebase/firestore';
import { getMessaging, getToken, isSupported, type Messaging } from 'firebase/messaging';
import { isPsgCollegeEmail } from '@bus-track/shared';

export interface FirebaseBundle {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  googleProvider: GoogleAuthProvider;
}

export const EMAIL_LINK_STORAGE_KEY = 'psgitech-email-for-signin-v1';
export const EMAIL_LINK_REMEMBER_KEY = 'psgitech-remember-for-signin-v1';

let cachedBundle: FirebaseBundle | null = null;
let cachedMessaging: Messaging | null = null;

export function isFirebaseConfigured(): boolean {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  return Boolean(
    apiKey &&
      projectId &&
      apiKey !== 'your-firebase-api-key' &&
      projectId !== 'your-project-id'
  );
}

/**
 * Automatically uses live Firebase Auth & Cloud Firestore whenever real
 * NEXT_PUBLIC_FIREBASE_* keys are configured. Falls back to local store
 * only in environments without Firebase credentials (e.g., CI E2E tests).
 */
export function isDemoModeEnabled(): boolean {
  return !isFirebaseConfigured();
}

export function getFirebaseClient(): FirebaseBundle | null {
  if (typeof window === 'undefined') return null;
  if (!isFirebaseConfigured()) return null;
  if (cachedBundle) return cachedBundle;

  const config = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  };

  const app = getApps()[0] ?? initializeApp(config);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const googleProvider = new GoogleAuthProvider();
  // Restrict Google Workspace account picker to @psgitech.ac.in
  googleProvider.setCustomParameters({
    hd: 'psgitech.ac.in',
    prompt: 'select_account',
  });

  if (process.env.NEXT_PUBLIC_USE_EMULATORS === 'true') {
    try {
      connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      connectFirestoreEmulator(db, 'http://127.0.0.1:8080'.replace('http://', '').split(':')[0]!, 8080);
    } catch {
      // Emulators already connected during HMR
    }
  }

  cachedBundle = { app, auth, db, googleProvider };
  return cachedBundle;
}

export async function signInCollegeWithPassword(
  rawEmail: string,
  password: string,
  rememberMe: boolean
): Promise<UserCredential> {
  const email = rawEmail.trim().toLowerCase();
  if (!isPsgCollegeEmail(email)) {
    throw new Error('Only @psgitech.ac.in college email addresses are allowed.');
  }
  if (!password) {
    throw new Error('Please enter your password.');
  }
  const bundle = getFirebaseClient();
  if (!bundle) {
    throw new Error('Firebase Auth is not configured.');
  }
  await setPersistence(
    bundle.auth,
    rememberMe ? browserLocalPersistence : browserSessionPersistence
  );
  return signInWithEmailAndPassword(bundle.auth, email, password);
}

export async function sendCollegeSignInLink(
  rawEmail: string,
  rememberMe: boolean
): Promise<void> {
  const email = rawEmail.trim().toLowerCase();
  if (!isPsgCollegeEmail(email)) {
    throw new Error('Only @psgitech.ac.in college email addresses are allowed.');
  }
  const bundle = getFirebaseClient();
  if (!bundle) {
    throw new Error('Firebase Auth is not configured.');
  }

  await setPersistence(
    bundle.auth,
    rememberMe ? browserLocalPersistence : browserSessionPersistence
  );

  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';

  const actionCodeSettings = {
    url: `${origin}/?finishSignIn=1`,
    handleCodeInApp: true,
  };

  await sendSignInLinkToEmail(bundle.auth, email, actionCodeSettings);
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(EMAIL_LINK_STORAGE_KEY, email);
    window.localStorage.setItem(EMAIL_LINK_REMEMBER_KEY, rememberMe ? '1' : '0');
  }
}

export function isReturningEmailLink(): boolean {
  if (typeof window === 'undefined') return false;
  const bundle = getFirebaseClient();
  if (!bundle) return false;
  try {
    return isSignInWithEmailLink(bundle.auth, window.location.href);
  } catch {
    return false;
  }
}

export async function completeCollegeEmailLinkSignIn(
  emailOverride?: string
): Promise<UserCredential> {
  const bundle = getFirebaseClient();
  if (!bundle) {
    throw new Error('Firebase Auth is not configured.');
  }
  const storedEmail =
    typeof window !== 'undefined'
      ? window.localStorage.getItem(EMAIL_LINK_STORAGE_KEY)
      : null;
  const rememberFlag =
    typeof window !== 'undefined'
      ? window.localStorage.getItem(EMAIL_LINK_REMEMBER_KEY) !== '0'
      : true;

  const email = (emailOverride ?? storedEmail ?? '').trim().toLowerCase();
  if (!isPsgCollegeEmail(email)) {
    throw new Error('Please enter your @psgitech.ac.in email to verify this sign-in link.');
  }

  await setPersistence(
    bundle.auth,
    rememberFlag ? browserLocalPersistence : browserSessionPersistence
  );

  const cred = await signInWithEmailLink(bundle.auth, email, window.location.href);

  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(EMAIL_LINK_STORAGE_KEY);
    window.localStorage.removeItem(EMAIL_LINK_REMEMBER_KEY);
    // Strip Firebase oobCode params from the address bar cleanly
    const cleanUrl = new URL(window.location.href);
    cleanUrl.search = '';
    window.history.replaceState({}, document.title, cleanUrl.pathname);
  }

  return cred;
}

export async function getFcmWebToken(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
  if (!vapidKey || vapidKey === 'your-web-push-vapid-key') return null;
  const bundle = getFirebaseClient();
  if (!bundle) return null;

  try {
    const supported = await isSupported();
    if (!supported) return null;
    if (!cachedMessaging) {
      cachedMessaging = getMessaging(bundle.app);
    }
    const swReg =
      'serviceWorker' in navigator
        ? await navigator.serviceWorker.ready.catch(() => undefined)
        : undefined;
    const token = await getToken(cachedMessaging, {
      vapidKey,
      serviceWorkerRegistration: swReg,
    });
    return token || null;
  } catch {
    return null;
  }
}
