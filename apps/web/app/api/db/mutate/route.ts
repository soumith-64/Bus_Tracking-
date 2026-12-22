import { NextResponse } from 'next/server';
import { isPsgCollegeEmail } from '@bus-track/shared';
import {
  extractBearerToken,
  isServerFirebaseAuthActive,
  verifyFirebaseIdToken,
} from '@/lib/serverAuth';
import {
  ADMIN_ONLY_ACTIONS,
  ADMIN_OR_MGMT_ACTIONS,
  applyServerMutation,
  filterStateForViewer,
  getServerDbState,
  resolveServerUserRole,
  type ServerMutationAction,
} from '@/lib/serverDb';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
};

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      action?: ServerMutationAction;
      payload?: Record<string, unknown>;
    };

    const action = body?.action;
    const payload = body?.payload ?? {};
    if (!action || typeof action !== 'string') {
      return NextResponse.json(
        { error: 'Missing mutation action' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const firebaseAuthActive = isServerFirebaseAuthActive();
    let viewer:
      | { type: 'user'; uid: string; email: string; role: ReturnType<typeof resolveServerUserRole> }
      | null = null;

    if (firebaseAuthActive) {
      const bearer = extractBearerToken(request);
      const identity = bearer ? await verifyFirebaseIdToken(bearer) : null;

      if (!identity || !isPsgCollegeEmail(identity.email)) {
        return NextResponse.json(
          { error: 'Verified @psgitech.ac.in Firebase login required' },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }

      const { state: currentState } = await getServerDbState();
      const role = resolveServerUserRole(identity.email, currentState);
      viewer = { type: 'user', uid: identity.uid, email: identity.email, role };

      if (ADMIN_ONLY_ACTIONS.has(action) && role !== 'admin') {
        return NextResponse.json(
          { error: 'Admin permission required for this action' },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }

      if (
        ADMIN_OR_MGMT_ACTIONS.has(action) &&
        role !== 'admin' &&
        role !== 'management'
      ) {
        return NextResponse.json(
          { error: 'Admin or Management permission required' },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }
    }

    const { state: nextState, storage } = await applyServerMutation(action, payload);
    const responseState = viewer
      ? filterStateForViewer(nextState, viewer)
      : nextState;

    return NextResponse.json(
      { ok: true, state: responseState, storage },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Mutation failed' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
