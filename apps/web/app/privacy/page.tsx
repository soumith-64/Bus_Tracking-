import Link from 'next/link';
import { ArrowLeft, ShieldCheck, Clock, MapPinOff, Lock } from 'lucide-react';
import { AppFooter, Card, CardContent, CardHeader, CardTitle } from '@bus-track/ui';

const COLLEGE_NAME =
  process.env.NEXT_PUBLIC_COLLEGE_NAME || 'Anna Engineering College, Chennai';
const TRANSPORT_EMAIL =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_EMAIL || 'transport@annaeng.edu.in';
const TRANSPORT_PHONE =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_PHONE || '+91 44 2235 8400';

export default function PrivacyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-warm-grey dark:bg-asphalt-deep">
      <header className="border-b border-border-warm bg-surface dark:border-[#3A3F47] dark:bg-asphalt">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-medium text-charcoal hover:text-amber-bus-hover dark:text-road-white"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Smart College Bus Tracking
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 py-8">
        <div>
          <h1 className="font-display text-3xl font-bold text-charcoal dark:text-road-white">
            Privacy &amp; Location Tracking Policy
          </h1>
          <p className="mt-2 text-sm text-ink-muted dark:text-[#C9C5BC]">
            Plain-language disclosure for students, parents, drivers, and transport staff at{' '}
            {COLLEGE_NAME}.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-amber-bus" aria-hidden="true" />
              What is tracked
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-charcoal dark:text-road-white">
            <p>
              We collect GPS coordinates (latitude, longitude, speed, heading, and timestamp) from
              the assigned bus driver&apos;s device <strong>only while a scheduled bus trip is active</strong>.
            </p>
            <p className="text-ink-muted dark:text-[#C9C5BC]">
              Student and parent personal locations are never tracked or stored. Students choose a
              route and boarding stop; parents access only their child&apos;s linked route via a
              6-character invite code.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MapPinOff className="h-5 w-5 text-amber-bus" aria-hidden="true" />
              When tracking starts and stops
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-charcoal dark:text-road-white">
            <p>
              Location sharing begins only when the driver taps <strong>Start Trip</strong>. A clear
              on-screen banner stays visible to the driver for the entire trip.
            </p>
            <p className="text-ink-muted dark:text-[#C9C5BC]">
              The moment the driver taps <strong>End Trip</strong> (or pauses), GPS sharing halts
              immediately. There is zero background tracking outside active trips.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-5 w-5 text-amber-bus" aria-hidden="true" />
              7-day automatic deletion
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-charcoal dark:text-road-white">
            <p>
              Raw bus GPS location records carry a 7-day expiration timestamp and are{' '}
              <strong>automatically deleted after 7 days</strong> by our nightly cleanup job and
              database TTL policy.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Lock className="h-5 w-5 text-amber-bus" aria-hidden="true" />
              No ads, no resale, strict role isolation
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-charcoal dark:text-road-white">
            <p>
              Data is never sold, shared with advertisers, or used outside college transport
              operations. Role-based Firestore security rules ensure drivers write only to their own
              active trip and parents read only their linked route.
            </p>
          </CardContent>
        </Card>
      </main>

      <AppFooter
        collegeName={COLLEGE_NAME}
        privacyHref="/privacy"
        transportContact={`${TRANSPORT_EMAIL} · ${TRANSPORT_PHONE}`}
      />
    </div>
  );
}
