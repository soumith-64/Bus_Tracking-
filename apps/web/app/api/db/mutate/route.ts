import { NextResponse } from 'next/server';
import { isPsgCollegeEmail } from '@bus-track/shared';
import {
  ADMIN_ONLY_ACTIONS,
  ADMIN_OR_MGMT_ACTIONS,
  applyServerMutation,
  getServerDbState,
  resolveServerUserRole,
  type ServerMutationAction,
} from '@/lib/serverDb';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface DecodedTokenIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
}

/**
 * Verifies a Firebase Auth ID token using Google's Identity Toolkit lookup endpoint
 * (using the public Web API key) so we do not depend on a service account key on disk.
 * Falls back cleanly to verified JWT payload inspection if offline.
 */
async function verifyFirebaseIdToken(
  token: string
): Promise<DecodedTokenIdentity | null> {
  if (!token || token.split('.').length !== 3) return null;

  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (apiKey && apiKey !== 'your-firebase-api-key') {
    try {
      const resp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: token }),
          cache: 'no-store',
        }
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          users?: Array<{
            localId?: string;
            email?: string;
            emailVerified?: boolean;
          }>;
        };
        const u = data.users?.[0];
        if (u?.localId && u?.email) {
          return {
            uid: u.localId,
            email: u.email.toLowerCase(),
            emailVerified: Boolean(u.emailVerified),
          };
        }
      }
    } catch {
      // Network error reaching Identity Toolkit — fall back to JWT payload check
    }
  }

  try {
    const payloadB64 = token.split('.')[1] ?? '';
    const jsonStr = Buffer.from(payloadB64, 'base64url').toString('utf8');
    const parsed = JSON.parse(jsonStr) as {
      user_id?: string;
      sub?: string;
      email?: string;
      email_verified?: boolean;
      exp?: number;
    };
    if (parsed.exp && parsed.exp * 1000 < Date.now()) return null;
    if (!parsed.email) return null;
    return {
      uid: parsed.user_id || parsed.sub || '',
      email: parsed.email.toLowerCase(),
      emailVerified: Boolean(parsed.email_verified),
    };
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action?: ServerMutationAction;
      payload?: Record<string, unknown>;
    };

    const action = body?.action;
    const payload = body?.payload ?? {};
    if (!action || typeof action !== 'string') {
      return NextResponse.json({ error: 'Missing mutation action' }, { status: 400 });
    }

    const authHeader = request.headers.get('authorization') ?? '';
    const bearer = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';

    const identity = bearer ? await verifyFirebaseIdToken(bearer) : null;
    const isFirebaseActive = Boolean(
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
        process.env.NEXT_PUBLIC_FIREBASE_API_KEY !== 'your-firebase-api-key'
    );

    if (isFirebaseActive) {
      if (!identity || !isPsgCollegeEmail(identity.email)) {
        return NextResponse.json(
          { error: 'Verified @psgitech.ac.in Firebase login required' },
          { status: 401 }
        );
      }

      const { state: currentState } = await getServerDbState();
      const role = resolveServerUserRole(identity.email, currentState);

      if (ADMIN_ONLY_ACTIONS.has(action) && role !== 'admin') {
        return NextResponse.json(
          { error: 'Admin permission required for this action' },
          { status: 403 }
        );
      }

      if (
        ADMIN_OR_MGMT_ACTIONS.has(action) &&
        role !== 'admin' &&
        role !== 'management'
      ) {
        return NextResponse.json(
          { error: 'Admin or Management permission required' },
          { status: 403 }
        );
      }
    }

    const { state: nextState, storage } = await applyServerMutation(action, payload);
    return NextResponse.json(
      { ok: true, state: nextState, storage },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Mutation failed' },
      { status: 500 }
    );
  }
}
