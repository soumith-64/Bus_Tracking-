import Link from 'next/link';
import { ArrowLeft, ShieldCheck, Clock, MapPinOff, Lock } from 'lucide-react';
import { AppFooter, Brand } from '@bus-track/ui';

const COLLEGE_NAME =
  process.env.NEXT_PUBLIC_COLLEGE_NAME || 'PSG College of Technology · Anna Engineering College';
const TRANSPORT_EMAIL =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_EMAIL || 'transport@annaeng.edu.in';
const TRANSPORT_PHONE =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_PHONE || '+91 44 2235 8400';

export default function PrivacyPage() {
  return (
    <div className="flex min-h-[100svh] flex-col bg-[#f5f8f7] text-slate-950">
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/85 backdrop-blur-xl">
        <div className="mx-auto flex h-20 max-w-5xl items-center justify-between px-4 lg:px-8">
          <div className="flex items-center gap-4">
            <Link href="/" className="icon-button bg-slate-100" aria-label="Back to home">
              <ArrowLeft size={19} aria-hidden="true" />
            </Link>
            <Brand />
          </div>
          <Link
            href="/student"
            className="rounded-xl bg-[#6c1d45] px-4 py-2.5 text-sm font-bold text-white"
          >
            Open Live Map
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 space-y-5 px-5 py-8 lg:py-12">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">
            Privacy &amp; Ethics
          </p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] md:text-4xl">
            Privacy &amp; Location Tracking Policy
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            Plain-language disclosure for students, parents, drivers, and transport staff.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2">
          <article className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-emerald-50 text-emerald-700">
              <ShieldCheck size={22} aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-lg font-bold">What is tracked</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              GPS coordinates (latitude, longitude, speed, heading, and timestamp) are collected
              from the assigned bus driver&apos;s device <strong>only while a trip is active</strong>.
              Student and parent personal locations are never tracked or stored.
            </p>
          </article>

          <article className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[#6c1d45]/10 text-[#6c1d45]">
              <MapPinOff size={22} aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-lg font-bold">When tracking starts and stops</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Location sharing begins only when the driver taps <strong>Start Trip</strong>, with a
              clear live indicator visible at all times. Tapping <strong>End Trip</strong> halts GPS
              sharing immediately — zero background tracking outside active trips.
            </p>
          </article>

          <article className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-amber-50 text-amber-700">
              <Clock size={22} aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-lg font-bold">7-day automatic deletion</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Raw bus GPS records carry a 7-day expiry and are{' '}
              <strong>automatically deleted after 7 days</strong> by our nightly cleanup job.
            </p>
          </article>

          <article className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-slate-100 text-slate-800">
              <Lock size={22} aria-hidden="true" />
            </span>
            <h2 className="mt-4 text-lg font-bold">Role isolation &amp; zero ads</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Firestore security rules ensure drivers write only to their active trip and parents
              read only their child&apos;s linked route. Data is never sold or shared with advertisers.
            </p>
          </article>
        </div>
      </main>

      <AppFooter
        collegeName={COLLEGE_NAME}
        privacyHref="/privacy"
        transportContact={`${TRANSPORT_EMAIL} · ${TRANSPORT_PHONE}`}
      />
    </div>
  );
}
