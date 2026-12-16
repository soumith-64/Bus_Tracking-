'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  KeyRound,
  Navigation,
  ShieldCheck,
  Users,
  Settings2,
} from 'lucide-react';
import { AppFooter, Brand } from '@bus-track/ui';
import { normalizeInviteCode } from '@bus-track/shared';
import { useBusData } from '@/lib/busDataContext';

const DEMO_PARENT_CODE = 'WW4829';
const COLLEGE_NAME =
  process.env.NEXT_PUBLIC_COLLEGE_NAME || 'PSG College of Technology · Anna Engineering College';
const TRANSPORT_EMAIL =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_EMAIL || 'transport@annaeng.edu.in';
const TRANSPORT_PHONE =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_PHONE || '+91 44 2235 8400';

export default function HomePage() {
  const router = useRouter();
  const { state, store, signInAsRole, signInWithGoogle } = useBusData();
  const [authTab, setAuthTab] = useState<'student' | 'parent'>('student');
  const [parentCode, setParentCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);

  const activeTripsCount = state.trips.filter(
    (t) => t.status === 'active' || t.status === 'delayed',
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
    <div className="flex min-h-[100svh] flex-col bg-[#f1f6f4] text-slate-950">
      <main className="grid flex-1 lg:grid-cols-2">
        {/* Left Dark Hero Panel — Exact WOwBus Figma Make Login Layout */}
        <section className="hidden overflow-hidden bg-slate-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
          <div className="flex items-center justify-between">
            <Brand dark />
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-bold text-emerald-300">
              <span className="live-dot h-2 w-2 rounded-full bg-emerald-400" />
              {activeTripsCount} bus{activeTripsCount === 1 ? '' : 'es'} live
            </span>
          </div>

          <div className="my-12">
            <p className="text-sm font-bold uppercase tracking-[0.2em] text-emerald-400">
              Your commute, understood
            </p>
            <h1 className="mt-5 max-w-xl text-5xl font-extrabold leading-[1.06] tracking-[-0.05em]">
              Never wait for your college bus again.
            </h1>
            <p className="mt-5 max-w-lg text-lg leading-8 text-slate-400">
              Smart College Bus Tracking — see your allocated bus glide live on the map, know exact
              arrival minutes, and receive instant transport updates.
            </p>

            {/* Quick Operations Portals */}
            <div className="mt-10 grid max-w-lg grid-cols-2 gap-3">
              <Link
                href="/driver"
                onClick={() => signInAsRole('driver')}
                className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-3.5 text-sm font-bold text-white transition-colors hover:bg-white/10"
              >
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#6c1d45] text-[#f2c966]">
                  <Navigation size={17} aria-hidden="true" />
                </span>
                <div>
                  <span className="block">Driver Console</span>
                  <span className="block text-[11px] font-medium text-slate-400">
                    Trip &amp; GPS controls
                  </span>
                </div>
              </Link>
              <Link
                href="/admin"
                onClick={() => signInAsRole('admin')}
                className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-3.5 text-sm font-bold text-white transition-colors hover:bg-white/10"
              >
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-600 text-white">
                  <Settings2 size={17} aria-hidden="true" />
                </span>
                <div>
                  <span className="block">Admin Office</span>
                  <span className="block text-[11px] font-medium text-slate-400">
                    Fleet, stops &amp; reports
                  </span>
                </div>
              </Link>
            </div>
          </div>

          <p className="text-sm text-slate-500">
            Smart College Bus Tracking · Team Winter Warriors · Transport Services
          </p>
        </section>

        {/* Right Floating White Sign-In Card — Exact WOwBus Figma Make Login Layout */}
        <section className="flex items-center justify-center p-5 md:p-10">
          <div className="w-full max-w-md rounded-[30px] border border-white bg-white p-6 shadow-2xl shadow-slate-900/10 md:p-9">
            <div className="mb-7 flex items-center justify-between lg:hidden">
              <Brand />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                <span className="live-dot h-2 w-2 rounded-full bg-emerald-500" />
                {activeTripsCount} live
              </span>
            </div>

            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">
              Welcome back
            </p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-slate-950">
              Sign in to Smart College Bus Tracking
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              Sign in with your college Google account, or join as a parent using a 6-character
              invite code.
            </p>

            {/* Role Toggle Tabs */}
            <div
              role="tablist"
              aria-label="Sign-in mode"
              className="mt-6 grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={authTab === 'student'}
                onClick={() => setAuthTab('student')}
                className={`rounded-xl py-2.5 text-sm font-bold transition-colors ${
                  authTab === 'student'
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Student
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authTab === 'parent'}
                onClick={() => setAuthTab('parent')}
                className={`rounded-xl py-2.5 text-sm font-bold transition-colors ${
                  authTab === 'parent'
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Parent Code
              </button>
            </div>

            {authTab === 'student' ? (
              <div className="mt-6 space-y-4">
                <div className="rounded-2xl border border-[#6c1d45]/15 bg-[#6c1d45]/5 p-4">
                  <p className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-[0.14em] text-[#6c1d45]">
                    <KeyRound size={15} aria-hidden="true" /> Demo student access
                  </p>
                  <dl className="mt-2.5 grid gap-1 text-sm">
                    <div className="flex justify-between gap-4">
                      <dt className="text-slate-500">Student</dt>
                      <dd className="break-all text-right font-bold text-slate-800">
                        student@annaeng.edu.in
                      </dd>
                    </div>
                    <div className="flex justify-between gap-4">
                      <dt className="text-slate-500">Parent code</dt>
                      <dd className="font-bold text-slate-800">{DEMO_PARENT_CODE}</dd>
                    </div>
                  </dl>
                </div>

                <button
                  type="button"
                  onClick={async () => {
                    await signInWithGoogle();
                    router.push('/student');
                  }}
                  className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 text-sm font-bold text-white shadow-lg shadow-emerald-700/20 transition-colors hover:bg-emerald-700"
                >
                  Sign in securely with Google
                  <ArrowRight size={17} aria-hidden="true" />
                </button>

                <button
                  type="button"
                  data-testid="student-demo-signin"
                  onClick={() => {
                    signInAsRole('student');
                    router.push('/student');
                  }}
                  className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[#6c1d45] px-5 text-sm font-bold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637]"
                >
                  Open Student Live Map (Demo)
                  <Navigation size={16} aria-hidden="true" />
                </button>
              </div>
            ) : (
              <form onSubmit={handleParentJoin} className="mt-6 space-y-4">
                <div className="rounded-2xl border border-[#6c1d45]/15 bg-[#6c1d45]/5 p-4 text-xs text-slate-600">
                  No college email needed. Enter the 6-character code shared by your child (demo:{' '}
                  <strong className="text-[#6c1d45]">{DEMO_PARENT_CODE}</strong>).
                </div>
                <label className="block text-sm font-bold text-slate-900">
                  Parent invite code
                  <span className="mt-2 flex h-[52px] items-center gap-3 rounded-2xl border border-slate-200 px-4 focus-within:border-emerald-500">
                    <KeyRound size={18} className="text-slate-400" aria-hidden="true" />
                    <input
                      type="text"
                      maxLength={8}
                      value={parentCode}
                      onChange={(e) => setParentCode(e.target.value.toUpperCase())}
                      placeholder={`Enter code (e.g. ${DEMO_PARENT_CODE})`}
                      className="h-full flex-1 bg-transparent text-sm font-bold tracking-widest uppercase outline-none placeholder:font-normal placeholder:tracking-normal placeholder:normal-case"
                    />
                  </span>
                </label>
                {codeError && (
                  <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                    {codeError}
                  </p>
                )}
                <button
                  type="submit"
                  className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 text-sm font-bold text-white shadow-lg shadow-emerald-700/20 hover:bg-emerald-700"
                >
                  Track child&apos;s bus
                  <ArrowRight size={17} aria-hidden="true" />
                </button>
              </form>
            )}

            {/* Direct Role Portal Links (always accessible on mobile & desktop) */}
            <div className="mt-6 grid grid-cols-2 gap-2 border-t border-slate-100 pt-5">
              <Link
                href="/student"
                onClick={() => signInAsRole('student')}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
              >
                <Users size={14} aria-hidden="true" />
                Student Map
              </Link>
              <Link
                href="/parent"
                onClick={() => signInAsRole('parent')}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
              >
                <KeyRound size={14} aria-hidden="true" />
                Parent Portal
              </Link>
              <Link
                href="/driver"
                onClick={() => signInAsRole('driver')}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
              >
                <Navigation size={14} aria-hidden="true" />
                Driver Console
              </Link>
              <Link
                href="/admin"
                onClick={() => signInAsRole('admin')}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
              >
                <Settings2 size={14} aria-hidden="true" />
                Admin Office
              </Link>
            </div>

            <p className="mt-5 flex items-center justify-center gap-2 text-xs text-slate-400">
              <ShieldCheck size={15} className="text-emerald-600" aria-hidden="true" />
              Trip-only bus GPS · Auto-deleted after 7 days.{' '}
              <Link href="/privacy" className="font-semibold text-emerald-700 underline">
                Privacy
              </Link>
            </p>
          </div>
        </section>
      </main>

      <AppFooter
        collegeName={COLLEGE_NAME}
        privacyHref="/privacy"
        transportContact={`${TRANSPORT_EMAIL} · ${TRANSPORT_PHONE}`}
      />
    </div>
  );
}
