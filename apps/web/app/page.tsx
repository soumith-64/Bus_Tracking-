'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bus, ShieldCheck, Navigation, Users, ArrowRight, KeyRound } from 'lucide-react';
import {
  AppFooter,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  PageTransition,
  PrivacyNoteBanner,
  StatusBadge,
  ThemeToggle,
} from '@bus-track/ui';
import { normalizeInviteCode } from '@bus-track/shared';
import { useBusData } from '@/lib/busDataContext';

const DEMO_PARENT_CODE = 'WW4829';

const COLLEGE_NAME =
  process.env.NEXT_PUBLIC_COLLEGE_NAME || 'Anna Engineering College, Chennai';
const TRANSPORT_EMAIL =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_EMAIL || 'transport@annaeng.edu.in';
const TRANSPORT_PHONE =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_PHONE || '+91 44 2235 8400';

export default function HomePage() {
  const router = useRouter();
  const { state, store, signInAsRole, signInWithGoogle } = useBusData();
  const [parentCode, setParentCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);

  const activeTripsCount = state.trips.filter(
    (t) => t.status === 'active' || t.status === 'delayed'
  ).length;

  const handleParentJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeInviteCode(parentCode);
    const link = store.verifyParentCode(cleaned);
    if (!link) {
      setCodeError(`Code not recognized. Try the demo code ${DEMO_PARENT_CODE}.`);
      return;
    }
    setCodeError(null);
    signInAsRole('parent');
    router.push(`/parent?code=${encodeURIComponent(cleaned)}`);
  };

  return (
    <div className="flex min-h-screen flex-col bg-warm-grey dark:bg-asphalt-deep">
      <header className="border-b border-border-warm bg-surface dark:border-[#3A3F47] dark:bg-asphalt">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-control bg-charcoal text-amber-bus">
              <Bus className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="font-display text-base font-bold leading-tight text-charcoal dark:text-road-white">
                Smart College Bus Tracking
              </p>
              <p className="text-xs text-ink-muted dark:text-[#C9C5BC]">{COLLEGE_NAME}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <StatusBadge
              status={activeTripsCount > 0 ? 'on_time' : 'idle'}
              label={`${activeTripsCount} bus${activeTripsCount === 1 ? '' : 'es'} live`}
            />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <PageTransition>
          <section className="mb-8">
            <h1 className="font-display text-3xl font-bold tracking-tight text-charcoal sm:text-4xl dark:text-road-white">
              Smart College Bus Tracking
            </h1>
            <p className="mt-2 font-display text-xl font-semibold text-charcoal dark:text-amber-bus">
              Know where your college bus is before stepping outside.
            </p>
            <p className="mt-2 max-w-2xl text-base text-ink-muted dark:text-[#C9C5BC]">
              One clear bus status, one live arrival ETA, and alerts only when something changes.
              Built for {COLLEGE_NAME} by Team Winter Warriors.
            </p>
          </section>

          <section
            aria-label="Sign in and role access"
            className="grid gap-6 md:grid-cols-2"
          >
            <Card>
              <CardHeader>
                <CardTitle>Student Sign-In</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-ink-muted dark:text-[#C9C5BC]">
                  Sign in with your college Google email, pick your route and boarding stop once,
                  and share a 6-character code with your parent.
                </p>
                <div className="flex flex-wrap gap-3">
                  <Button
                    variant="primary"
                    size="md"
                    rightIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
                    onClick={async () => {
                      await signInWithGoogle();
                      router.push('/student');
                    }}
                    className="whitespace-nowrap"
                  >
                    Sign in with Google
                  </Button>
                  <Button
                    variant="secondary"
                    size="md"
                    data-testid="student-demo-signin"
                    onClick={() => {
                      signInAsRole('student');
                      router.push('/student');
                    }}
                    className="whitespace-nowrap"
                  >
                    Open Student Demo
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Parent Tracking (Invite Code)</CardTitle>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleParentJoin} className="space-y-3">
                  <p className="text-sm text-ink-muted dark:text-[#C9C5BC]">
                    No college email needed. Enter the 6-character code shared by your child to see
                    their bus status and receive a &ldquo;Reached college&rdquo; alert.
                  </p>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <label htmlFor="home-parent-code" className="sr-only">
                      Parent invite code
                    </label>
                    <input
                      id="home-parent-code"
                      type="text"
                      maxLength={8}
                      value={parentCode}
                      onChange={(e) => setParentCode(e.target.value.toUpperCase())}
                      placeholder={`Enter code (Demo: ${DEMO_PARENT_CODE})`}
                      className="h-12 flex-1 rounded-control border border-border-warm bg-warm-grey px-3 font-display text-base font-semibold tracking-wider text-charcoal placeholder:font-sans placeholder:font-normal placeholder:tracking-normal dark:border-[#3A3F47] dark:bg-asphalt-deep dark:text-road-white"
                    />
                    <Button
                      type="submit"
                      variant="charcoal"
                      size="md"
                      leftIcon={<KeyRound className="h-4 w-4" aria-hidden="true" />}
                      className="h-12 shrink-0 whitespace-nowrap"
                    >
                      Track Bus
                    </Button>
                  </div>
                  {codeError && (
                    <p role="alert" className="text-sm font-medium text-status-alert">
                      {codeError}
                    </p>
                  )}
                </form>
              </CardContent>
            </Card>
          </section>

          <section aria-label="Operations portals" className="mt-8">
            <h2 className="font-display text-lg font-semibold text-charcoal dark:text-road-white">
              Operations &amp; Demo Portals
            </h2>
            <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Link
                href="/student"
                onClick={() => signInAsRole('student')}
                className="group rounded-card border border-border-warm bg-surface p-4 transition-colors hover:border-amber-bus dark:border-[#3A3F47] dark:bg-asphalt"
              >
                <Users className="h-5 w-5 text-amber-bus" aria-hidden="true" />
                <p className="mt-2 font-display text-base font-semibold text-charcoal dark:text-road-white">
                  Student View
                </p>
                <p className="mt-1 text-xs text-ink-muted dark:text-[#C9C5BC]">
                  Live status card, ETA, stop timeline, and parent code.
                </p>
              </Link>

              <Link
                href="/parent"
                onClick={() => signInAsRole('parent')}
                className="group rounded-card border border-border-warm bg-surface p-4 transition-colors hover:border-amber-bus dark:border-[#3A3F47] dark:bg-asphalt"
              >
                <KeyRound className="h-5 w-5 text-amber-bus" aria-hidden="true" />
                <p className="mt-2 font-display text-base font-semibold text-charcoal dark:text-road-white">
                  Parent View
                </p>
                <p className="mt-1 text-xs text-ink-muted dark:text-[#C9C5BC]">
                  Join with code {DEMO_PARENT_CODE} and track campus arrival.
                </p>
              </Link>

              <Link
                href="/driver"
                onClick={() => signInAsRole('driver')}
                className="group rounded-card border border-border-warm bg-surface p-4 transition-colors hover:border-amber-bus dark:border-[#3A3F47] dark:bg-asphalt"
              >
                <Navigation className="h-5 w-5 text-amber-bus" aria-hidden="true" />
                <p className="mt-2 font-display text-base font-semibold text-charcoal dark:text-road-white">
                  Driver Console
                </p>
                <p className="mt-1 text-xs text-ink-muted dark:text-[#C9C5BC]">
                  Large stationary controls, live GPS indicator, delay presets.
                </p>
              </Link>

              <Link
                href="/admin"
                onClick={() => signInAsRole('admin')}
                className="group rounded-card border border-border-warm bg-surface p-4 transition-colors hover:border-amber-bus dark:border-[#3A3F47] dark:bg-asphalt"
              >
                <ShieldCheck className="h-5 w-5 text-amber-bus" aria-hidden="true" />
                <p className="mt-2 font-display text-base font-semibold text-charcoal dark:text-road-white">
                  Transport Office Admin
                </p>
                <p className="mt-1 text-xs text-ink-muted dark:text-[#C9C5BC]">
                  Fleet map, route/stop editor, route notices, and delay reports.
                </p>
              </Link>
            </div>
          </section>

          <section className="mt-8">
            <PrivacyNoteBanner privacyHref="/privacy" />
          </section>
        </PageTransition>
      </main>

      <AppFooter
        collegeName={COLLEGE_NAME}
        privacyHref="/privacy"
        transportContact={`${TRANSPORT_EMAIL} · ${TRANSPORT_PHONE}`}
      />
    </div>
  );
}
