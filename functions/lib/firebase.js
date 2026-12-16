import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp, } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
let cachedApp = null;
export function getAdminApp() {
    if (cachedApp) {
        return cachedApp;
    }
    const existing = getApps()[0];
    cachedApp = existing ?? initializeApp();
    return cachedApp;
}
export function getDb() {
    return getFirestore(getAdminApp());
}
export function getAdminAuth() {
    return getAuth(getAdminApp());
}
export function getAdminMessaging() {
    return getMessaging(getAdminApp());
}
/**
 * Normalizes Firestore Timestamp, Date, or epoch-ms number into epoch milliseconds.
 */
export function timestampToMillis(value) {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
    }
    if (value instanceof Timestamp) {
        return value.toMillis();
    }
    if (value instanceof Date) {
        return value.getTime();
    }
    if (typeof value === 'object' &&
        value !== null &&
        'toMillis' in value &&
        typeof value.toMillis === 'function') {
        const ms = value.toMillis();
        return typeof ms === 'number' && Number.isFinite(ms) ? ms : null;
    }
    return null;
}
/**
 * Checks whether a Firestore error indicates ALREADY_EXISTS (gRPC code 6).
 */
export function isAlreadyExistsError(error) {
    if (typeof error !== 'object' || error === null) {
        return false;
    }
    const record = error;
    if (record.code === 6 || record.code === 'already-exists' || record.code === 'ALREADY_EXISTS') {
        return true;
    }
    if (typeof record.message === 'string' && record.message.includes('ALREADY_EXISTS')) {
        return true;
    }
    return false;
}
//# sourceMappingURL=firebase.js.map