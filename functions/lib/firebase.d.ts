import { type App } from 'firebase-admin/app';
import { type Auth } from 'firebase-admin/auth';
import { type Firestore } from 'firebase-admin/firestore';
import { type Messaging } from 'firebase-admin/messaging';
export declare function getAdminApp(): App;
export declare function getDb(): Firestore;
export declare function getAdminAuth(): Auth;
export declare function getAdminMessaging(): Messaging;
/**
 * Normalizes Firestore Timestamp, Date, or epoch-ms number into epoch milliseconds.
 */
export declare function timestampToMillis(value: unknown): number | null;
/**
 * Checks whether a Firestore error indicates ALREADY_EXISTS (gRPC code 6).
 */
export declare function isAlreadyExistsError(error: unknown): boolean;
