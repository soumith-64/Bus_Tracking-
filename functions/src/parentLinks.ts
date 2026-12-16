import { randomInt } from 'node:crypto';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  normalizeInviteCode,
  parentInviteCodeSchema,
  SEVEN_DAYS_MS,
  type ParentLink,
  type UserProfile,
  type UserRole,
} from '@bus-track/shared';
import {
  getAdminAuth,
  getDb,
  isAlreadyExistsError,
  timestampToMillis,
} from './firebase.js';

export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const INVITE_CODE_LENGTH = 6;
export const DEFAULT_INVITE_TTL_MS = SEVEN_DAYS_MS;

const generateInviteInputSchema = z
  .object({
    routeId: z.string().min(1).max(64).optional(),
    stopId: z.string().min(1).max(64).optional(),
    ttlHours: z.number().int().min(1).max(24 * 30).optional(),
  })
  .optional();

const redeemInviteInputSchema = z.object({
  code: z.string().min(1).max(64),
  parentName: z.string().trim().min(1).max(100).optional(),
});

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
  updateStudentInviteCode(
    studentUid: string,
    code: string,
    updatedAt: number
  ): Promise<void>;
  getParentLink(code: string): Promise<ParentLink | null>;
  markParentLinkRedeemed(
    code: string,
    parentUid: string,
    redeemedAt: number
  ): Promise<void>;
  upsertParentUser(
    parentUid: string,
    profile: {
      uid: string;
      role: 'parent';
      name: string;
      routeId: string;
      stopId: string;
      linkedStudentId: string;
      linkedStudentUid: string;
      updatedAt: number;
    }
  ): Promise<void>;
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
export function generateRandomInviteCode(): string {
  let code = '';
  for (let i = 0; i < INVITE_CODE_LENGTH; i += 1) {
    const idx = randomInt(0, INVITE_CODE_ALPHABET.length);
    code += INVITE_CODE_ALPHABET.charAt(idx);
  }
  return code;
}

function resolveCallerRole(
  auth: CallableAuthContext,
  userDoc: Partial<UserProfile> | null
): UserRole | '' {
  const claimRole = auth.token?.role;
  if (
    claimRole === 'student' ||
    claimRole === 'parent' ||
    claimRole === 'driver' ||
    claimRole === 'admin'
  ) {
    return claimRole;
  }
  const docRole = userDoc?.role;
  if (
    docRole === 'student' ||
    docRole === 'parent' ||
    docRole === 'driver' ||
    docRole === 'admin'
  ) {
    return docRole;
  }
  return '';
}

/**
 * Pure, testable handler for `generateParentInviteCode`.
 * Generates a unique 6-char invite code linked to the student's route and stop.
 */
export async function generateParentInviteCodeHandler(
  auth: CallableAuthContext | null | undefined,
  rawData: unknown,
  deps: ParentLinkDeps,
  nowMs = Date.now()
): Promise<GenerateParentInviteCodeResult> {
  if (!auth || !auth.uid) {
    throw new HttpsError(
      'unauthenticated',
      'You must be signed in to generate a parent invite code.'
    );
  }

  const parsedInput = generateInviteInputSchema.safeParse(rawData);
  if (!parsedInput.success) {
    throw new HttpsError(
      'invalid-argument',
      'Invalid parameters for parent invite code generation.'
    );
  }

  const studentProfile = await deps.store.getUser(auth.uid);
  const callerRole = resolveCallerRole(auth, studentProfile);
  if (callerRole !== 'student' && callerRole !== 'admin') {
    throw new HttpsError(
      'permission-denied',
      'Only students or transport admins can generate parent invite codes.'
    );
  }

  const routeId = parsedInput.data?.routeId ?? studentProfile?.routeId ?? null;
  const stopId = parsedInput.data?.stopId ?? studentProfile?.stopId ?? null;
  if (!routeId || !stopId) {
    throw new HttpsError(
      'failed-precondition',
      'Please select your bus route and boarding stop before generating a parent invite code.'
    );
  }

  const studentName = studentProfile?.name?.trim() || 'Student';
  const ttlMs = parsedInput.data?.ttlHours
    ? parsedInput.data.ttlHours * 60 * 60 * 1000
    : DEFAULT_INVITE_TTL_MS;
  const expiresAt = nowMs + ttlMs;
  const nextCode = deps.codeGenerator ?? generateRandomInviteCode;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = normalizeInviteCode(nextCode());
    const valid = parentInviteCodeSchema.safeParse(code);
    if (!valid.success) {
      continue;
    }

    const link: ParentLink = {
      code,
      studentUid: auth.uid,
      studentName,
      routeId,
      stopId,
      parentUid: null,
      createdAt: nowMs,
      expiresAt,
      active: true,
    };

    const created = await deps.store.createParentLink(link);
    if (created) {
      await deps.store.updateStudentInviteCode(auth.uid, code, nowMs);
      return {
        code,
        routeId,
        stopId,
        expiresAt,
      };
    }
  }

  throw new HttpsError(
    'aborted',
    'Could not allocate a unique invite code. Please try again.'
  );
}

/**
 * Pure, testable handler for `redeemParentInviteCode`.
 * Validates the 6-char invite code, links `parentUid`, and sets Firebase Auth
 * custom claims `{ role: 'parent', linkedRouteId: link.routeId }` so parents
 * can read ONLY their linked route without needing a college email.
 */
export async function redeemParentInviteCodeHandler(
  auth: CallableAuthContext | null | undefined,
  rawData: unknown,
  deps: ParentLinkDeps,
  nowMs = Date.now()
): Promise<RedeemParentInviteCodeResult> {
  if (!auth || !auth.uid) {
    throw new HttpsError(
      'unauthenticated',
      'Sign in (anonymous, phone, or email) before redeeming a parent invite code.'
    );
  }

  const parsedInput = redeemInviteInputSchema.safeParse(rawData);
  if (!parsedInput.success) {
    throw new HttpsError(
      'invalid-argument',
      'A 6-character invite code is required.'
    );
  }

  const normalizedCode = normalizeInviteCode(parsedInput.data.code);
  const codeCheck = parentInviteCodeSchema.safeParse(normalizedCode);
  if (!codeCheck.success) {
    throw new HttpsError(
      'invalid-argument',
      'Invite code must be exactly 6 uppercase letters or digits (A-Z, 0-9).'
    );
  }

  const link = await deps.store.getParentLink(normalizedCode);
  if (!link) {
    throw new HttpsError('not-found', 'Invite code not found.');
  }

  if (!link.active) {
    throw new HttpsError(
      'failed-precondition',
      'This invite code has been revoked or deactivated.'
    );
  }

  if (link.expiresAt <= nowMs) {
    throw new HttpsError(
      'failed-precondition',
      'This invite code has expired. Ask your student to generate a new code.'
    );
  }

  if (link.parentUid && link.parentUid !== auth.uid) {
    throw new HttpsError(
      'already-exists',
      'This invite code has already been redeemed by another parent account.'
    );
  }

  await deps.store.markParentLinkRedeemed(normalizedCode, auth.uid, nowMs);

  await deps.auth.setParentClaims(auth.uid, {
    role: 'parent',
    linkedRouteId: link.routeId,
  });

  const parentName =
    parsedInput.data.parentName?.trim() || `Parent of ${link.studentName}`;

  await deps.store.upsertParentUser(auth.uid, {
    uid: auth.uid,
    role: 'parent',
    name: parentName,
    routeId: link.routeId,
    stopId: link.stopId,
    linkedStudentId: link.studentUid,
    linkedStudentUid: link.studentUid,
    updatedAt: nowMs,
  });

  return {
    linked: true,
    code: normalizedCode,
    routeId: link.routeId,
    stopId: link.stopId,
    studentUid: link.studentUid,
    studentName: link.studentName,
  };
}

/**
 * Production Firestore-backed ParentLinkStore adapter.
 */
export function createFirestoreParentLinkStore(db: Firestore): ParentLinkStore {
  return {
    async getUser(uid: string): Promise<Partial<UserProfile> | null> {
      const snap = await db.collection('users').doc(uid).get();
      if (!snap.exists) {
        return null;
      }
      return snap.data() as Partial<UserProfile>;
    },

    async createParentLink(link: ParentLink): Promise<boolean> {
      const ref = db.collection('parentLinks').doc(link.code);
      try {
        await ref.create(link);
        return true;
      } catch (error: unknown) {
        if (isAlreadyExistsError(error)) {
          return false;
        }
        throw error;
      }
    },

    async updateStudentInviteCode(
      studentUid: string,
      code: string,
      updatedAt: number
    ): Promise<void> {
      await db.collection('users').doc(studentUid).set(
        {
          parentInviteCode: code,
          updatedAt,
        },
        { merge: true }
      );
    },

    async getParentLink(code: string): Promise<ParentLink | null> {
      const snap = await db.collection('parentLinks').doc(code).get();
      if (!snap.exists) {
        return null;
      }
      const raw = snap.data() as Record<string, unknown>;
      const createdAt = timestampToMillis(raw.createdAt) ?? 0;
      const expiresAt = timestampToMillis(raw.expiresAt) ?? 0;

      return {
        code: typeof raw.code === 'string' ? raw.code : snap.id,
        studentUid: typeof raw.studentUid === 'string' ? raw.studentUid : '',
        studentName:
          typeof raw.studentName === 'string' ? raw.studentName : 'Student',
        routeId: typeof raw.routeId === 'string' ? raw.routeId : '',
        stopId: typeof raw.stopId === 'string' ? raw.stopId : '',
        parentUid: typeof raw.parentUid === 'string' ? raw.parentUid : null,
        createdAt,
        expiresAt,
        active: raw.active === true,
        isDemo: raw.isDemo === true,
      };
    },

    async markParentLinkRedeemed(
      code: string,
      parentUid: string,
      redeemedAt: number
    ): Promise<void> {
      await db.collection('parentLinks').doc(code).update({
        parentUid,
        redeemedAt,
        updatedAt: redeemedAt,
      });
    },

    async upsertParentUser(parentUid, profile): Promise<void> {
      const ref = db.collection('users').doc(parentUid);
      const existing = await ref.get();
      if (existing.exists) {
        await ref.set(
          {
            uid: profile.uid,
            role: profile.role,
            name: profile.name,
            routeId: profile.routeId,
            stopId: profile.stopId,
            linkedStudentId: profile.linkedStudentId,
            linkedStudentUid: profile.linkedStudentUid,
            updatedAt: profile.updatedAt,
          },
          { merge: true }
        );
      } else {
        await ref.set({
          uid: profile.uid,
          role: profile.role,
          name: profile.name,
          routeId: profile.routeId,
          stopId: profile.stopId,
          linkedStudentId: profile.linkedStudentId,
          linkedStudentUid: profile.linkedStudentUid,
          notifications: DEFAULT_NOTIFICATION_PREFERENCES,
          locale: 'en',
          createdAt: profile.updatedAt,
          updatedAt: profile.updatedAt,
        });
      }
    },
  };
}

/**
 * Production Firebase Auth adapter that sets parent custom claims.
 */
export function createFirebaseParentAuthAdapter(auth: Auth): ParentAuthAdapter {
  return {
    async setParentClaims(
      uid: string,
      claims: ParentCustomClaims
    ): Promise<void> {
      const userRecord = await auth.getUser(uid);
      const existingClaims = userRecord.customClaims ?? {};
      await auth.setCustomUserClaims(uid, {
        ...existingClaims,
        role: claims.role,
        linkedRouteId: claims.linkedRouteId,
      });
    },
  };
}

function createDefaultParentLinkDeps(): ParentLinkDeps {
  return {
    store: createFirestoreParentLinkStore(getDb()),
    auth: createFirebaseParentAuthAdapter(getAdminAuth()),
  };
}

/**
 * Callable Cloud Function: students generate a 6-char invite code for parents.
 */
export const generateParentInviteCode = onCall(async (request) => {
  const authContext: CallableAuthContext | null = request.auth
    ? {
        uid: request.auth.uid,
        token: request.auth.token,
      }
    : null;
  return generateParentInviteCodeHandler(
    authContext,
    request.data,
    createDefaultParentLinkDeps()
  );
});

/**
 * Callable Cloud Function: parents redeem a 6-char invite code to link their
 * account to a single route (sets `{ role: 'parent', linkedRouteId }`).
 */
export const redeemParentInviteCode = onCall(async (request) => {
  const authContext: CallableAuthContext | null = request.auth
    ? {
        uid: request.auth.uid,
        token: request.auth.token,
      }
    : null;
  return redeemParentInviteCodeHandler(
    authContext,
    request.data,
    createDefaultParentLinkDeps()
  );
});
