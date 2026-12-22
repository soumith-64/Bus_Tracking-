import { NextResponse } from 'next/server';
import { isPsgCollegeEmail } from '@bus-track/shared';
import {
  extractBearerToken,
  isServerFirebaseAuthActive,
  verifyFirebaseIdToken,
} from '@/lib/serverAuth';
import {
  filterStateForViewer,
  getServerDbState,
  getServerDbUpdatedAt,
  resolveServerUserRole,
} from '@/lib/serverDb';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
};

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const sinceParam = url.searchParams.get('since');
    const since = sinceParam ? Number(sinceParam) : 0;
    const parentCode = (url.searchParams.get('parentCode') ?? '').trim();

    const firebaseAuthActive = isServerFirebaseAuthActive();
    let viewer:
      | { type: 'user'; uid: string; email: string; role: ReturnType<typeof resolveServerUserRole> }
      | { type: 'parent'; code: string }
      | null = null;

    if (firebaseAuthActive) {
      const token = extractBearerToken(request);
      if (token) {
        const identity = await verifyFirebaseIdToken(token);
        if (!identity || !isPsgCollegeEmail(identity.email)) {
          return NextResponse.json(
            { error: 'Verified @psgitech.ac.in sign-in required' },
            { status: 401, headers: NO_STORE_HEADERS }
          );
        }
        // Fast path: unchanged check before reading full state JSON
        if (Number.isFinite(since) && since > 0) {
          const latestUpdatedAt = await getServerDbUpdatedAt();
          if (latestUpdatedAt !== null && latestUpdatedAt <= since) {
            return NextResponse.json(
              { unchanged: true, updatedAt: latestUpdatedAt },
              { headers: NO_STORE_HEADERS }
            );
          }
        }
        const { state, storage } = await getServerDbState();
        const role = resolveServerUserRole(identity.email, state);
        viewer = { type: 'user', uid: identity.uid, email: identity.email, role };
        return NextResponse.json(
          {
            unchanged: false,
            state: filterStateForViewer(state, viewer),
            storage,
          },
          { headers: NO_STORE_HEADERS }
        );
      }

      if (parentCode.length >= 4) {
        if (Number.isFinite(since) && since > 0) {
          const latestUpdatedAt = await getServerDbUpdatedAt();
          if (latestUpdatedAt !== null && latestUpdatedAt <= since) {
            return NextResponse.json(
              { unchanged: true, updatedAt: latestUpdatedAt },
              { headers: NO_STORE_HEADERS }
            );
          }
        }
        const { state, storage } = await getServerDbState();
        viewer = { type: 'parent', code: parentCode };
        return NextResponse.json(
          {
            unchanged: false,
            state: filterStateForViewer(state, viewer),
            storage,
          },
          { headers: NO_STORE_HEADERS }
        );
      }

      // Unauthenticated request: never leak PII or internal fleet data
      return NextResponse.json(
        { error: 'Authentication required', storage: 'hostinger-mysql' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    // Local / E2E mode without Firebase keys
    if (Number.isFinite(since) && since > 0) {
      const latestUpdatedAt = await getServerDbUpdatedAt();
      if (latestUpdatedAt !== null && latestUpdatedAt <= since) {
        return NextResponse.json(
          { unchanged: true, updatedAt: latestUpdatedAt },
          { headers: NO_STORE_HEADERS }
        );
      }
    }

    const { state, storage } = await getServerDbState();
    return NextResponse.json(
      { unchanged: false, state, storage },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load server state' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
