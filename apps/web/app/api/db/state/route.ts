import { NextResponse } from 'next/server';
import { getServerDbState, getServerDbUpdatedAt } from '@/lib/serverDb';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const sinceParam = url.searchParams.get('since');
    const since = sinceParam ? Number(sinceParam) : 0;

    if (Number.isFinite(since) && since > 0) {
      const latestUpdatedAt = await getServerDbUpdatedAt();
      if (latestUpdatedAt !== null && latestUpdatedAt <= since) {
        return NextResponse.json(
          { unchanged: true, updatedAt: latestUpdatedAt },
          {
            headers: {
              'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
            },
          }
        );
      }
    }

    const { state, storage } = await getServerDbState();

    return NextResponse.json(
      {
        unchanged: false,
        state,
        storage,
      },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load server state' },
      { status: 500 }
    );
  }
}
