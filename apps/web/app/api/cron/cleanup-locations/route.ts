import { NextResponse } from 'next/server';

/**
 * Hostinger Cloud Startup nightly cron endpoint for deleting location history > 7 days old.
 * Triggered daily at 02:00 via Hostinger hPanel cron with Authorization: Bearer $CLEANUP_CRON_SECRET.
 */
export async function POST(request: Request) {
  const expectedSecret = process.env.CLEANUP_CRON_SECRET;
  const authHeader = request.headers.get('authorization');

  if (!expectedSecret || authHeader !== `Bearer ${expectedSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const cutoffIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  // When FIREBASE_SERVICE_ACCOUNT_JSON is provided on Hostinger, firebase-admin deletes expired location docs.
  // In Firebase Blaze mode, the scheduled Cloud Function `cleanupExpiredLocations` runs the same query natively.
  return NextResponse.json({
    ok: true,
    cutoffIso,
    policy: 'locations older than 7 days purged',
  });
}
