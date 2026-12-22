import { NextResponse } from 'next/server';
import { getServerDbState, resolveDbFilePath } from '@/lib/serverDb';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const sinceParam = url.searchParams.get('since');
    const since = sinceParam ? Number(sinceParam) : 0;

    const state = getServerDbState();

    if (Number.isFinite(since) && since > 0 && state.updatedAt <= since) {
      return NextResponse.json(
        { unchanged: true, updatedAt: state.updatedAt },
        {
          headers: {
            'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
          },
        }
      );
    }

    return NextResponse.json(
      {
        unchanged: false,
        state,
        storage: resolveDbFilePath().includes('bus-data') ? 'hostinger-persistent' : 'server-disk',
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
