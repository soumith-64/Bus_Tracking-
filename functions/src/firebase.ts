import { getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import {
  getFirestore,
  Timestamp,
  type Firestore,
} from 'firebase-admin/firestore';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';

let cachedApp: App | null = null;

export function getAdminApp(): App {
  if (cachedApp) {
    return cachedApp;
  }
  const existing = getApps()[0];
  cachedApp = existing ?? initializeApp();
  return cachedApp;
}

export function getDb(): Firestore {
  return getFirestore(getAdminApp());
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp());
}

export function getAdminMessaging(): Messaging {
  return getMessaging(getAdminApp());
}

/**
 * Normalizes Firestore Timestamp, Date, or epoch-ms number into epoch milliseconds.
 */
export function timestampToMillis(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (value instanceof Timestamp) {
    return value.toMillis();
  }
  if (value instanceof Date) {
    return value.getTime();
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    'toMillis' in value &&
    typeof (value as { toMillis: unknown }).toMillis === 'function'
  ) {
    const ms = (value as { toMillis: () => unknown }).toMillis();
    return typeof ms === 'number' && Number.isFinite(ms) ? ms : null;
  }
  return null;
}

/**
 * Checks whether a Firestore error indicates ALREADY_EXISTS (gRPC code 6).
 */
export function isAlreadyExistsError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const record = error as { code?: unknown; message?: unknown };
  if (record.code === 6 || record.code === 'already-exists' || record.code === 'ALREADY_EXISTS') {
    return true;
  }
  if (typeof record.message === 'string' && record.message.includes('ALREADY_EXISTS')) {
    return true;
  }
  return false;
}
