'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { Brand, InstallAppButton } from '@bus-track/ui';
import { normalizeInviteCode } from '@bus-track/shared';
import { useBusData } from '@/lib/busDataContext';

export default function HomePage() {
  const router = useRouter();
  const {
    ready,
    authLoading,
    firebaseConnected,
    needsEmailLinkConfirmation,
    session,
    store,
    sendEmailLink,
    completeEmailLink,
    signInWithPassword,
    signInWithCollegeEmail,
    signInWithGoogle,
    signInAsRole,
  } = useBusData();

  const [mode, setMode] = useState<'college' | 'parent'>('college');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [usePasswordLogin, setUsePasswordLogin] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [linkSentTo, setLinkSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [parentCode, setParentCode] = useState('');

  // Auto-redirect authenticated sessions straight to their role portal
  useEffect(() => {
    if (!ready || !session) return;
    if (session.role === 'admin') router.replace('/admin');
    else if (session.role === 'management') router.replace('/management');
    else if (session.role === 'driver') router.replace('/driver');
    else if (session.role === 'parent') router.replace('/parent');
    else router.replace('/student');
  }, [ready, router, session]);

  const routeForRole = (role: string) => {
    if (role === 'admin') router.push('/admin');
    else if (role === 'management') router.push('/management');
    else if (role === 'driver') router.push('/driver');
    else if (role === 'parent') router.push('/parent');
    else router.push('/student');
  };

  const handleCollegeSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Completing a Firebase email sign-in link opened on another device
    if (firebaseConnected && needsEmailLinkConfirmation) {
      const res = await completeEmailLink(email);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      routeForRole(res.role);
      return;
    }

    // Live Firebase Email + Password Auth (Admin / Management / Driver staff accounts)
    if (firebaseConnected && usePasswordLogin) {
      const res = await signInWithPassword(email, password, rememberMe);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      routeForRole(res.role);
      return;
    }

    // Live Firebase Passwordless Email Link Auth (@psgitech.ac.in only)
    if (firebaseConnected) {
      const res = await sendEmailLink(email, rememberMe);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setLinkSentTo(email.trim().toLowerCase());
      return;
    }

    // Local / E2E fallback when Firebase env keys are not configured
    const res = signInWithCollegeEmail(email, rememberMe);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    routeForRole(res.role);
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    const res = await signInWithGoogle();
    if (!res.ok) {
      setError(res.error);
      return;
    }
    routeForRole(res.role);
  };

  const handleParentJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeInviteCode(parentCode);
    const link = store.verifyParentCode(cleaned);
    if (!link) {
      setError('Invalid invite code.');
      return;
    }
    setError(null);
    signInAsRole('parent');
    router.push(`/parent?code=${encodeURIComponent(cleaned)}`);
  };

  return (
    <main className="grid min-h-[100svh] bg-[#f1f6f4] text-slate-950 lg:grid-cols-2">
      {/* Left Dark Hero */}
      <section className="hidden overflow-hidden bg-slate-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <Brand dark />
        <div>
          <p className="text-sm font-bold uppercase tracking-[0.2em] text-emerald-400">
            PSG iTech Transport
          </p>
          <h1 className="mt-5 max-w-xl text-5xl font-extrabold leading-[1.06] tracking-[-0.05em]">
            Never wait for your college bus again.
          </h1>
          <p className="mt-5 max-w-md text-sm leading-6 text-slate-400">
            Passwordless college email verification powered by Firebase Auth. Strictly restricted to verified @psgitech.ac.in accounts.
          </p>
        </div>
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-slate-500">PSGiTech BusTracking</p>
          <InstallAppButton />
        </div>
      </section>

      {/* Right Sign-In Card */}
      <section className="flex items-center justify-center p-5 md:p-10">
        <div className="w-full max-w-md rounded-[30px] border border-white bg-white p-6 shadow-2xl shadow-slate-900/10 md:p-9">
          <div className="mb-7 lg:hidden">
            <Brand />
          </div>

          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">
              {firebaseConnected ? 'Firebase Verified Sign-In' : 'Sign in'}
            </p>
            {firebaseConnected && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Firebase Live
              </span>
            )}
          </div>

          <h2 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-slate-950">
            PSGiTech BusTracking
          </h2>

          <div
            role="tablist"
            aria-label="Sign-in type"
            className="mt-6 grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'college'}
              onClick={() => {
                setMode('college');
                setError(null);
              }}
              className={`rounded-xl py-2.5 text-sm font-bold transition-colors ${
                mode === 'college'
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              College Email
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'parent'}
              onClick={() => {
                setMode('parent');
                setError(null);
              }}
              className={`rounded-xl py-2.5 text-sm font-bold transition-colors ${
                mode === 'parent'
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              Parent Code
            </button>
          </div>

          {mode === 'college' ? (
            linkSentTo ? (
              <div
                data-testid="email-link-sent-card"
                className="mt-6 space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5"
              >
                <div className="flex items-start gap-3">
                  <CheckCircle2
                    size={22}
                    className="mt-0.5 shrink-0 text-emerald-600"
                    aria-hidden="true"
                  />
                  <div>
                    <h3 className="text-sm font-extrabold text-slate-950">
                      Check your college inbox
                    </h3>
                    <p className="mt-1 text-xs leading-5 text-slate-700">
                      We sent a one-tap sign-in link to{' '}
                      <strong className="text-slate-950">{linkSentTo}</strong>.
                      Open the email and click the link to sign in without a password.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={() => void sendEmailLink(linkSentTo, rememberMe)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-slate-950 px-3.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    <RefreshCw size={13} aria-hidden="true" />
                    Resend link
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLinkSentTo(null);
                      setError(null);
                    }}
                    className="inline-flex h-10 items-center rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    Use another email
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-6 space-y-4">
                {firebaseConnected && !needsEmailLinkConfirmation && (
                  <div className="space-y-3">
                    <button
                      type="button"
                      disabled={authLoading}
                      onClick={() => void handleGoogleSignIn()}
                      data-testid="google-signin-btn"
                      className="flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-2xl bg-slate-950 px-5 text-sm font-bold text-white shadow-lg shadow-slate-900/20 transition-colors hover:bg-slate-800 disabled:opacity-60"
                    >
                      <ShieldCheck size={18} className="text-[#f2c966]" aria-hidden="true" />
                      {authLoading
                        ? 'Connecting to Google...'
                        : 'Continue with PSGiTech Google (@psgitech.ac.in)'}
                    </button>
                    <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-widest text-slate-400">
                      <span className="h-px flex-1 bg-slate-200" />
                      <span>or sign in via email link</span>
                      <span className="h-px flex-1 bg-slate-200" />
                    </div>
                  </div>
                )}

                <form
                  onSubmit={(e) => void handleCollegeSignIn(e)}
                  noValidate
                  className="space-y-4"
                >
                  {firebaseConnected && needsEmailLinkConfirmation && (
                    <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
                      Confirm your @psgitech.ac.in email address to complete your sign-in link.
                    </p>
                  )}

                  <label className="block text-sm font-bold text-slate-900">
                    College email
                    <span className="mt-2 flex h-[52px] items-center gap-3 rounded-2xl border border-slate-200 px-4 focus-within:border-emerald-500">
                      <Mail size={18} className="text-slate-400" aria-hidden="true" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => {
                          const nextVal = e.target.value;
                          setEmail(nextVal);
                          if (
                            firebaseConnected &&
                            /^(admin|transport|management|principal|driver|conductor)/i.test(
                              nextVal.trim()
                            )
                          ) {
                            setUsePasswordLogin(true);
                          }
                          if (error) setError(null);
                        }}
                        placeholder="rollno@psgitech.ac.in"
                        data-testid="college-email-input"
                        className="h-full flex-1 bg-transparent text-sm outline-none"
                      />
                    </span>
                  </label>

                  {firebaseConnected && usePasswordLogin && (
                    <label className="block text-sm font-bold text-slate-900">
                      Password
                      <span className="mt-2 flex h-[52px] items-center gap-3 rounded-2xl border border-slate-200 px-4 focus-within:border-emerald-500">
                        <Lock size={18} className="text-slate-400" aria-hidden="true" />
                        <input
                          type="password"
                          required
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (error) setError(null);
                          }}
                          placeholder="Enter staff / admin password"
                          data-testid="college-password-input"
                          className="h-full flex-1 bg-transparent text-sm outline-none"
                        />
                      </span>
                    </label>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <label className="flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        data-testid="remember-me-checkbox"
                        className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
                      />
                      Remember me
                    </label>
                    {firebaseConnected && !needsEmailLinkConfirmation && (
                      <button
                        type="button"
                        onClick={() => {
                          setUsePasswordLogin((v) => !v);
                          setError(null);
                        }}
                        className="text-xs font-bold text-[#6c1d45] hover:underline"
                      >
                        {usePasswordLogin ? 'Use email link instead' : 'Staff password login'}
                      </button>
                    )}
                  </div>

                  {error && (
                    <p
                      role="alert"
                      className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700"
                    >
                      {error}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={authLoading}
                    data-testid="college-signin-submit"
                    className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 text-sm font-bold text-white shadow-lg shadow-emerald-700/20 transition-colors hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {authLoading
                      ? usePasswordLogin
                        ? 'Signing in...'
                        : 'Sending sign-in link...'
                      : firebaseConnected
                      ? needsEmailLinkConfirmation
                        ? 'Confirm & Sign In'
                        : usePasswordLogin
                          ? 'Sign In'
                          : 'Send Email Sign-In Link'
                      : 'Continue'}
                    <ArrowRight size={17} aria-hidden="true" />
                  </button>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs font-semibold text-slate-500">
                    <button
                      type="button"
                      onClick={() => {
                        setEmail('admin@psgitech.ac.in');
                        if (firebaseConnected) setUsePasswordLogin(true);
                        setError(null);
                      }}
                      className="hover:text-[#6c1d45]"
                    >
                      Admin
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEmail('management@psgitech.ac.in');
                        if (firebaseConnected) setUsePasswordLogin(true);
                        setError(null);
                      }}
                      className="hover:text-[#6c1d45]"
                    >
                      Management
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEmail('driver1@psgitech.ac.in');
                        if (firebaseConnected) setUsePasswordLogin(true);
                        setError(null);
                      }}
                      className="hover:text-[#6c1d45]"
                    >
                      Driver
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEmail('conductor1@psgitech.ac.in');
                        if (firebaseConnected) setUsePasswordLogin(true);
                        setError(null);
                      }}
                      className="hover:text-[#6c1d45]"
                    >
                      Conductor
                    </button>
                    <Link href="/privacy" className="hover:text-emerald-700">
                      Privacy
                    </Link>
                  </div>
                </form>
              </div>
            )
          ) : (
            <form onSubmit={handleParentJoin} className="mt-6 space-y-4">
              <label className="block text-sm font-bold text-slate-900">
                Parent invite code
                <span className="mt-2 flex h-[52px] items-center gap-3 rounded-2xl border border-slate-200 px-4 focus-within:border-emerald-500">
                  <KeyRound size={18} className="text-slate-400" aria-hidden="true" />
                  <input
                    type="text"
                    required
                    maxLength={8}
                    value={parentCode}
                    onChange={(e) => {
                      setParentCode(e.target.value.toUpperCase());
                      if (error) setError(null);
                    }}
                    placeholder="6-character code"
                    className="h-full flex-1 bg-transparent text-sm font-bold uppercase tracking-widest outline-none placeholder:font-normal placeholder:normal-case placeholder:tracking-normal"
                  />
                </span>
              </label>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-5 text-sm font-bold text-white shadow-lg shadow-emerald-700/20 hover:bg-emerald-700"
              >
                Track bus
                <ArrowRight size={17} aria-hidden="true" />
              </button>
            </form>
          )}

          <div className="mt-6 flex flex-col items-center gap-3">
            <InstallAppButton className="w-full justify-center py-2.5 lg:hidden" />
            <p className="flex items-center justify-center gap-1.5 text-xs text-slate-400">
              <ShieldCheck size={14} className="text-emerald-600" aria-hidden="true" />
              Verified @psgitech.ac.in college emails only
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
