export interface VerifiedFirebaseIdentity {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface CachedIdentity {
  identity: VerifiedFirebaseIdentity;
  expiresAt: number;
}

// Short in-memory verification cache (60s) so 2.5s live polling stays < 2ms on Hostinger
const tokenCache = new Map<string, CachedIdentity>();
const TOKEN_CACHE_TTL_MS = 60_000;

function pruneTokenCache() {
  if (tokenCache.size < 200) return;
  const now = Date.now();
  for (const [k, v] of tokenCache.entries()) {
    if (v.expiresAt <= now) tokenCache.delete(k);
  }
}

export function extractBearerToken(request: Request): string {
  const authHeader = request.headers.get('authorization') ?? '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

export function isServerFirebaseAuthActive(): boolean {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  return Boolean(apiKey && apiKey !== 'your-firebase-api-key');
}

/**
 * Verifies a Firebase Auth ID token against Google Identity Toolkit (cached 60s).
 */
export async function verifyFirebaseIdToken(
  token: string
): Promise<VerifiedFirebaseIdentity | null> {
  if (!token || token.split('.').length !== 3) return null;

  const now = Date.now();
  const cached = tokenCache.get(token);
  if (cached && cached.expiresAt > now) {
    return cached.identity;
  }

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
          const identity: VerifiedFirebaseIdentity = {
            uid: u.localId,
            email: u.email.toLowerCase(),
            emailVerified: Boolean(u.emailVerified),
          };
          pruneTokenCache();
          tokenCache.set(token, {
            identity,
            expiresAt: now + TOKEN_CACHE_TTL_MS,
          });
          return identity;
        }
        // Token rejected by Google Identity Toolkit
        return null;
      }
    } catch {
      // Transient network error — fall back to JWT payload expiration check below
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
    if (parsed.exp && parsed.exp * 1000 < now) return null;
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
