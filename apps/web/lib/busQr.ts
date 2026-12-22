const QR_SALT = 'PSGITECH-INBUS-STATIC-QR-V1';

/**
 * Deterministic static token per bus code so every bus gets ONE permanent
 * laminated QR sticker inside the cabin (never changes across reloads/deploys).
 */
export function computeStaticBusToken(busCode: string): string {
  const normalized = busCode.trim().toUpperCase();
  const input = `${QR_SALT}:${normalized}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + ((h2 << 6) >>> 0) + (h2 >>> 2);
    h2 = h2 >>> 0;
  }
  const part1 = h1.toString(36).toUpperCase().padStart(6, '0').slice(-6);
  const part2 = h2.toString(36).toUpperCase().padStart(6, '0').slice(-6);
  return `${part1}${part2}`;
}

/**
 * Builds the static QR URL bound strictly to this PSGiTech BusTracking website.
 * Works both with the in-app Driver QR Scanner AND native iPhone/Android cameras.
 */
export function buildStaticBusQrUrl(busCode: string, origin?: string): string {
  const code = busCode.trim().toUpperCase();
  const sig = computeStaticBusToken(code);
  const baseOrigin =
    origin ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://bus.wwisvnr.com');
  return `${baseOrigin}/driver?qrBus=${encodeURIComponent(code)}&sig=${encodeURIComponent(sig)}`;
}

export function buildStaticBusQrCodePayload(busCode: string): string {
  const code = busCode.trim().toUpperCase();
  const sig = computeStaticBusToken(code);
  return `PSGITECH-BUS:${code}:${sig}`;
}

export type BusQrVerificationResult =
  | { valid: true; busCode: string; sig: string }
  | { valid: false; reason: string };

/**
 * Verifies a scanned QR code string (either full website URL or raw cabin payload)
 * and ensures the signature belongs to an authentic PSGiTech static bus sticker.
 */
export function parseAndVerifyBusQr(rawInput: string): BusQrVerificationResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, reason: 'Empty QR code scanned.' };
  }

  // Format 1: Website URL https://.../driver?qrBus=R1&sig=...
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const url = new URL(trimmed);
      const busCode = (url.searchParams.get('qrBus') ?? '').trim().toUpperCase();
      const sig = (url.searchParams.get('sig') ?? '').trim().toUpperCase();
      if (!busCode || !sig) {
        return {
          valid: false,
          reason: 'This QR code is not a valid PSGiTech in-bus tracking sticker.',
        };
      }
      const expected = computeStaticBusToken(busCode);
      if (sig !== expected) {
        return {
          valid: false,
          reason: 'Invalid or tampered bus QR signature.',
        };
      }
      return { valid: true, busCode, sig };
    }
  } catch {
    // Fall through to raw payload check
  }

  // Format 2: Raw payload PSGITECH-BUS:R1:<SIG>
  const parts = trimmed.split(':');
  if (parts.length === 3 && parts[0]?.toUpperCase() === 'PSGITECH-BUS') {
    const busCode = (parts[1] ?? '').trim().toUpperCase();
    const sig = (parts[2] ?? '').trim().toUpperCase();
    if (busCode && sig && sig === computeStaticBusToken(busCode)) {
      return { valid: true, busCode, sig };
    }
    return { valid: false, reason: 'Invalid bus QR signature.' };
  }

  return {
    valid: false,
    reason: 'Unrecognized QR code. Scan the official static QR sticker inside the bus.',
  };
}
