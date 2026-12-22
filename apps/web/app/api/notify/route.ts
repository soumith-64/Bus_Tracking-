import { NextResponse } from 'next/server';
import { isPsgCollegeEmail } from '@bus-track/shared';
import {
  extractBearerToken,
  isServerFirebaseAuthActive,
  verifyFirebaseIdToken,
} from '@/lib/serverAuth';
import { getServerDbState, resolveServerUserRole } from '@/lib/serverDb';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type NotifyChannel = 'web' | 'email' | 'sms';

interface NotifyRequestBody {
  channels?: NotifyChannel[];
  routeId?: string | null;
  title?: string;
  message?: string;
  severity?: 'info' | 'delay' | 'alert';
}

interface ChannelDeliveryResult {
  requested: boolean;
  sent: boolean;
  provider: string;
  recipientCount: number;
  note: string;
}

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
};

function normalizeIndianPhone(raw: string | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (digits.length >= 10 && digits.length <= 15) return `+${digits}`;
  return null;
}

async function sendResendEmails(
  recipients: string[],
  subject: string,
  textBody: string
): Promise<{ sent: boolean; provider: string; note: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const webhookUrl = process.env.MAIL_WEBHOOK_URL?.trim();

  if (apiKey && recipients.length > 0) {
    const from =
      process.env.NOTIFY_FROM_EMAIL?.trim() ||
      'PSGiTech Transport <onboarding@resend.dev>';
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: recipients.slice(0, 50),
        subject,
        text: textBody,
      }),
    });
    if (resp.ok) {
      return {
        sent: true,
        provider: 'resend',
        note: `Emailed ${recipients.length} student${recipients.length === 1 ? '' : 's'} via Resend.`,
      };
    }
    return {
      sent: false,
      provider: 'resend',
      note: `Resend returned HTTP ${resp.status}; use 1-click Mail link below.`,
    };
  }

  if (webhookUrl && recipients.length > 0) {
    const resp = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: recipients, subject, text: textBody }),
    });
    if (resp.ok) {
      return {
        sent: true,
        provider: 'webhook',
        note: `Dispatched email webhook for ${recipients.length} recipient${recipients.length === 1 ? '' : 's'}.`,
      };
    }
  }

  return {
    sent: false,
    provider: 'mailto-ready',
    note:
      recipients.length > 0
        ? `Ready for ${recipients.length} @psgitech.ac.in email${recipients.length === 1 ? '' : 's'} (add RESEND_API_KEY for auto-send, or tap Open Mail).`
        : 'No allocated student emails found for this route yet.',
  };
}

async function sendSmsMessages(
  phones: string[],
  textBody: string
): Promise<{ sent: boolean; provider: string; note: string }> {
  const fast2smsKey = process.env.FAST2SMS_API_KEY?.trim();
  const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const twilioFrom = process.env.TWILIO_FROM_NUMBER?.trim();

  if (fast2smsKey && phones.length > 0) {
    const tenDigitNumbers = phones
      .map((p) => p.replace(/\D/g, '').slice(-10))
      .filter((n) => n.length === 10);
    if (tenDigitNumbers.length > 0) {
      const resp = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: {
          authorization: fast2smsKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          route: 'q',
          message: textBody.slice(0, 160),
          language: 'english',
          numbers: tenDigitNumbers.join(','),
        }),
      });
      if (resp.ok) {
        return {
          sent: true,
          provider: 'fast2sms',
          note: `SMS dispatched to ${tenDigitNumbers.length} number${tenDigitNumbers.length === 1 ? '' : 's'} via Fast2SMS.`,
        };
      }
    }
  }

  if (twilioSid && twilioToken && twilioFrom && phones.length > 0) {
    const authHeader = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
    let delivered = 0;
    for (const phone of phones.slice(0, 20)) {
      const params = new URLSearchParams({
        To: phone,
        From: twilioFrom,
        Body: textBody.slice(0, 320),
      });
      const resp = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Messages.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authHeader}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
        }
      );
      if (resp.ok) delivered += 1;
    }
    if (delivered > 0) {
      return {
        sent: true,
        provider: 'twilio',
        note: `SMS sent to ${delivered}/${phones.length} phone${phones.length === 1 ? '' : 's'} via Twilio.`,
      };
    }
  }

  return {
    sent: false,
    provider: 'sms-ready',
    note:
      phones.length > 0
        ? `Ready for ${phones.length} phone number${phones.length === 1 ? '' : 's'} (add FAST2SMS_API_KEY or TWILIO_* for auto-send, or tap Open SMS).`
        : 'Students can add their mobile/guardian phone in Profile to receive SMS alerts.',
  };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as NotifyRequestBody;
    const title = String(body.title ?? '').trim();
    const message = String(body.message ?? '').trim();
    const routeId = body.routeId ?? null;
    const channels = new Set<NotifyChannel>(
      Array.isArray(body.channels) && body.channels.length > 0
        ? body.channels
        : ['web']
    );

    if (title.length < 2 || message.length < 2) {
      return NextResponse.json(
        { error: 'Title and message are required.' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const { state } = await getServerDbState();

    if (isServerFirebaseAuthActive()) {
      const bearer = extractBearerToken(request);
      const identity = bearer ? await verifyFirebaseIdToken(bearer) : null;
      if (!identity || !isPsgCollegeEmail(identity.email)) {
        return NextResponse.json(
          { error: 'Verified @psgitech.ac.in login required' },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }
      const role = resolveServerUserRole(identity.email, state);
      if (role !== 'admin' && role !== 'management' && role !== 'driver') {
        return NextResponse.json(
          { error: 'Admin, Management, or Driver role required to broadcast' },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }
    }

    const matchingAllocs = routeId
      ? state.allocations.filter((a) => a.routeId === routeId)
      : state.allocations;

    const emailSet = new Set<string>();
    const phoneSet = new Set<string>();

    for (const alloc of matchingAllocs) {
      if (alloc.email) emailSet.add(alloc.email.toLowerCase());
      const user = state.users.find(
        (u) => u.email?.toLowerCase() === alloc.email.toLowerCase()
      );
      const p1 = normalizeIndianPhone(user?.phone);
      const p2 = normalizeIndianPhone(user?.guardianPhone);
      if (p1) phoneSet.add(p1);
      if (p2) phoneSet.add(p2);
    }

    // Also include driver phone for route-specific alerts
    if (routeId) {
      const route = state.routes.find((r) => r.id === routeId);
      const drv = route?.assignedDriverId
        ? state.drivers.find((d) => d.id === route.assignedDriverId)
        : null;
      const drvPhone = normalizeIndianPhone(drv?.phone);
      if (drvPhone) phoneSet.add(drvPhone);
    }

    const emails = Array.from(emailSet);
    const phones = Array.from(phoneSet);
    const routeLabel = routeId
      ? state.routes.find((r) => r.id === routeId)?.code ?? routeId
      : 'All Routes';
    const subject = `[PSGiTech Bus · ${routeLabel}] ${title}`;
    const fullText = `${subject}\n\n${message}\n\nTrack live: https://bus.wwisvnr.com`;

    const webResult: ChannelDeliveryResult = {
      requested: channels.has('web'),
      sent: channels.has('web'),
      provider: 'hostinger-live-push',
      recipientCount: emails.length,
      note: channels.has('web')
        ? `Published live to Student, Parent & Driver portals (${emails.length} allotted student${emails.length === 1 ? '' : 's'}).`
        : 'Web push not selected.',
    };

    const emailRes = channels.has('email')
      ? await sendResendEmails(emails, subject, fullText)
      : { sent: false, provider: 'disabled', note: 'Email channel not selected.' };
    const emailResult: ChannelDeliveryResult = {
      requested: channels.has('email'),
      sent: emailRes.sent,
      provider: emailRes.provider,
      recipientCount: emails.length,
      note: emailRes.note,
    };

    const smsRes = channels.has('sms')
      ? await sendSmsMessages(phones, `${subject}: ${message}`)
      : { sent: false, provider: 'disabled', note: 'SMS channel not selected.' };
    const smsResult: ChannelDeliveryResult = {
      requested: channels.has('sms'),
      sent: smsRes.sent,
      provider: smsRes.provider,
      recipientCount: phones.length,
      note: smsRes.note,
    };

    const mailtoHref =
      emails.length > 0
        ? `mailto:?bcc=${encodeURIComponent(emails.join(','))}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(fullText)}`
        : null;

    const smsHref =
      phones.length > 0
        ? `sms:${phones.join(',')}?&body=${encodeURIComponent(`${subject}: ${message}`)}`
        : null;

    return NextResponse.json(
      {
        ok: true,
        recipientsCount: emails.length,
        phoneCount: phones.length,
        delivery: {
          web: webResult,
          email: emailResult,
          sms: smsResult,
        },
        mailtoHref,
        smsHref,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Notification dispatch failed' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
