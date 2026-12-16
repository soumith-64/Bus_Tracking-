import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { type ParentLink, type UserProfile } from '@bus-track/shared';
export declare const INVITE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export declare const INVITE_CODE_LENGTH = 6;
export declare const DEFAULT_INVITE_TTL_MS: number;
export interface CallableAuthContext {
    uid: string;
    token?: {
        role?: unknown;
        linkedRouteId?: unknown;
        email?: unknown;
    };
}
export interface ParentCustomClaims {
    role: 'parent';
    linkedRouteId: string;
}
export interface ParentLinkStore {
    getUser(uid: string): Promise<Partial<UserProfile> | null>;
    createParentLink(link: ParentLink): Promise<boolean>;
    updateStudentInviteCode(studentUid: string, code: string, updatedAt: number): Promise<void>;
    getParentLink(code: string): Promise<ParentLink | null>;
    markParentLinkRedeemed(code: string, parentUid: string, redeemedAt: number): Promise<void>;
    upsertParentUser(parentUid: string, profile: {
        uid: string;
        role: 'parent';
        name: string;
        routeId: string;
        stopId: string;
        linkedStudentId: string;
        linkedStudentUid: string;
        updatedAt: number;
    }): Promise<void>;
}
export interface ParentAuthAdapter {
    setParentClaims(uid: string, claims: ParentCustomClaims): Promise<void>;
}
export interface ParentLinkDeps {
    store: ParentLinkStore;
    auth: ParentAuthAdapter;
    codeGenerator?: () => string;
}
export interface GenerateParentInviteCodeResult {
    code: string;
    routeId: string;
    stopId: string;
    expiresAt: number;
}
export interface RedeemParentInviteCodeResult {
    linked: true;
    code: string;
    routeId: string;
    stopId: string;
    studentUid: string;
    studentName: string;
}
/**
 * Generates a cryptographically random 6-character uppercase invite code.
 */
export declare function generateRandomInviteCode(): string;
/**
 * Pure, testable handler for `generateParentInviteCode`.
 * Generates a unique 6-char invite code linked to the student's route and stop.
 */
export declare function generateParentInviteCodeHandler(auth: CallableAuthContext | null | undefined, rawData: unknown, deps: ParentLinkDeps, nowMs?: number): Promise<GenerateParentInviteCodeResult>;
/**
 * Pure, testable handler for `redeemParentInviteCode`.
 * Validates the 6-char invite code, links `parentUid`, and sets Firebase Auth
 * custom claims `{ role: 'parent', linkedRouteId: link.routeId }` so parents
 * can read ONLY their linked route without needing a college email.
 */
export declare function redeemParentInviteCodeHandler(auth: CallableAuthContext | null | undefined, rawData: unknown, deps: ParentLinkDeps, nowMs?: number): Promise<RedeemParentInviteCodeResult>;
/**
 * Production Firestore-backed ParentLinkStore adapter.
 */
export declare function createFirestoreParentLinkStore(db: Firestore): ParentLinkStore;
/**
 * Production Firebase Auth adapter that sets parent custom claims.
 */
export declare function createFirebaseParentAuthAdapter(auth: Auth): ParentAuthAdapter;
/**
 * Callable Cloud Function: students generate a 6-char invite code for parents.
 */
export declare const generateParentInviteCode: import("firebase-functions/v2/https").CallableFunction<any, Promise<GenerateParentInviteCodeResult>, unknown>;
/**
 * Callable Cloud Function: parents redeem a 6-char invite code to link their
 * account to a single route (sets `{ role: 'parent', linkedRouteId }`).
 */
export declare const redeemParentInviteCode: import("firebase-functions/v2/https").CallableFunction<any, Promise<RedeemParentInviteCodeResult>, unknown>;
