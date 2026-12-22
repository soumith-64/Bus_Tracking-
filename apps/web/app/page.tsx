'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { Brand, InstallAppButton } from '@bus-track/ui';
import { normalizeInviteCode } from '@bus-track/shared';
import { useBusData } from '@/lib/busDataContext';

const STAFF_ACCOUNTS = [
  { label: 'Admin', email: 'admin@psgitech.ac.in' },
  { label: 'Management', email: 'management@psgitech.ac.in' },
  { label: 'Driver', email: 'driver1@psgitech.ac.in' },
  { label: 'Conductor', email: 'conductor1@psgitech.ac.in' },
] as const;

function GoogleMark() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fill="#EA4335"
        d="M12 5.04c1.64 0 3.11.56 4.27 1.67l3.2-3.2C17.53 1.72 15.01.72 12 .72 7.36.72 3.35 3.38 1.4 7.26l3.73 2.9C6.02 7.22 8.76 5.04 12 5.04z"
      />
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.7 2.87c2.16-1.99 3.72-4.93 3.72-8.69z"
      />
      <path
        fill="#FBBC05"
        d="M5.13 14.84A7.18 7.18 0 0 1 4.75 12c0-.99.18-1.94.38-2.84l-3.73-2.9A11.27 11.27 0 0 0 .72 12c0 1.82.44 3.54 1.21 5.07l3.2-2.23z"
      />
      <path
        fill="#34A853"
        d="M12 23.28c3.24 0 5.95-1.07 7.93-2.91l-3.7-2.87c-1.07.72-2.44 1.15-4.23 1.15-3.24 0-5.98-2.18-6.87-5.12l-3.73 2.9c1.95 3.88 5.96 6.85 10.6 6.85z"
      />
    </svg>
  );
}

export default function HomePage() {
  const router = useRouter();
  const {
    ready,
    authLoading,
    firebaseConnected,
    session,
    store,
    signInWithPassword,
    signInWithCollegeEmail,
    signInWithGoogle,
    signInAsRole,
  } = useBusData();

  const [mode, setMode] = useState<'college' | 'parent'>('college');
  const [email, setEmail] = useState('');
  const [staffEmail, setStaffEmail] = useState<string>('admin@psgitech.ac.in');
  const [showStaffLogin, setShowStaffLogin] = useState(false);
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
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

  const handleLocalSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = signInWithCollegeEmail(email, rememberMe);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    routeForRole(res.role);
  };

  const handleStaffPasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await signInWithPassword(staffEmail, password, rememberMe);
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
            One-tap @psgitech.ac.in Google sign-in right inside the web app. Strictly restricted to verified college accounts.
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
              {firebaseConnected ? 'One-Tap College Sign-In' : 'Sign in'}
            </p>
            {firebaseConnected && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Live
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
              College Sign-In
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
            firebaseConnected ? (
              /* LIVE MODE: Zero typing email, instant in-web Google popup + in-web Staff password */
              <div className="mt-6 space-y-5">
                <div className="rounded-2xl border border-slate-200/80 bg-[#f5f8f7] p-4">
                  <p className="text-xs font-semibold leading-5 text-slate-600">
                    Students &amp; Faculty: sign in instantly inside this page with your{' '}
                    <strong className="text-slate-950">@psgitech.ac.in</strong> Google account — no typing required.
                  </p>

                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={() => void handleGoogleSignIn()}
                    data-testid="google-signin-btn"
                    className="mt-3.5 flex min-h-[54px] w-full items-center justify-center gap-3 rounded-2xl bg-slate-950 px-5 text-sm font-extrabold text-white shadow-lg shadow-slate-900/20 transition-colors hover:bg-slate-800 disabled:opacity-60"
                  >
                    <GoogleMark />
                    <span>
                      {authLoading
                        ? 'Opening Google Sign-In...'
                        : 'Sign in with @psgitech.ac.in'}
                    </span>
                  </button>
                </div>

                {error && !showStaffLogin && (
                  <p
                    role="alert"
                    className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700"
                  >
                    {error}
                  </p>
                )}

                {/* In-Web Staff / Admin Quick Sign-In */}
                <div className="border-t border-slate-100 pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
                      <UserCheck size={14} className="text-[#6c1d45]" aria-hidden="true" />
                      Admin / Staff Portal
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowStaffLogin((prev) => !prev);
                        setError(null);
                      }}
                      className="text-xs font-bold text-[#6c1d45] hover:underline"
                    >
                      {showStaffLogin ? 'Hide' : 'Sign in here'}
                    </button>
                  </div>

                  <div className="mt-2.5 grid grid-cols-4 gap-1.5">
                    {STAFF_ACCOUNTS.map((acct) => {
                      const active = showStaffLogin && staffEmail === acct.email;
                      return (
                        <button
                          key={acct.email}
                          type="button"
                          onClick={() => {
                            setStaffEmail(acct.email);
                            setShowStaffLogin(true);
                            setError(null);
                          }}
                          className={`rounded-xl py-2 text-xs font-bold transition-colors ${
                            active
                              ? 'bg-[#6c1d45] text-white shadow-sm'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {acct.label}
                        </button>
                      );
                    })}
                  </div>

                  {showStaffLogin && (
                    <form
                      onSubmit={(e) => void handleStaffPasswordSignIn(e)}
                      noValidate
                      className="mt-4 space-y-3 rounded-2xl border border-slate-200 bg-[#f5f8f7] p-4"
                    >
                      <div className="flex items-center justify-between rounded-xl bg-white px-3.5 py-2.5 text-xs ring-1 ring-slate-200/80">
                        <span className="font-semibold text-slate-500">Account</span>
                        <span className="font-extrabold text-slate-950">{staffEmail}</span>
                      </div>

                      <label className="block text-xs font-bold text-slate-700">
                        Password
                        <span className="mt-1.5 flex h-[48px] items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 focus-within:border-[#6c1d45]">
                          <Lock size={16} className="text-slate-400" aria-hidden="true" />
                          <input
                            type="password"
                            required
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => {
                              setPassword(e.target.value);
                              if (error) setError(null);
                            }}
                            placeholder="Enter staff password"
                            data-testid="college-password-input"
                            className="h-full flex-1 bg-transparent text-sm outline-none"
                          />
                        </span>
                      </label>

                      <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={rememberMe}
                          onChange={(e) => setRememberMe(e.target.checked)}
                          data-testid="remember-me-checkbox"
                          className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
                        />
                        Keep me signed in
                      </label>

                      {error && (
                        <p
                          role="alert"
                          className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"
                        >
                          {error}
                        </p>
                      )}

                      <button
                        type="submit"
                        disabled={authLoading}
                        data-testid="college-signin-submit"
                        className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#6c1d45] px-4 text-sm font-bold text-white shadow-md shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637] disabled:opacity-60"
                      >
                        {authLoading ? 'Signing in...' : 'Sign In'}
                        <ArrowRight size={16} aria-hidden="true" />
                      </button>
                    </form>
                  )}

                  <div className="mt-3 flex justify-center">
                    <Link
                      href="/privacy"
                      className="text-xs font-semibold text-slate-500 hover:text-emerald-700"
                    >
                      Privacy Policy
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              /* LOCAL / CI E2E FALLBACK MODE */
              <form
                onSubmit={handleLocalSignIn}
                noValidate
                className="mt-6 space-y-4"
              >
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
                        setEmail(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="rollno@psgitech.ac.in"
                      data-testid="college-email-input"
                      className="h-full flex-1 bg-transparent text-sm outline-none"
                    />
                  </span>
                </label>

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
                  Continue
                  <ArrowRight size={17} aria-hidden="true" />
                </button>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs font-semibold text-slate-500">
                  {STAFF_ACCOUNTS.map((acct) => (
                    <button
                      key={acct.email}
                      type="button"
                      onClick={() => {
                        setEmail(acct.email);
                        setError(null);
                      }}
                      className="hover:text-[#6c1d45]"
                    >
                      {acct.label}
                    </button>
                  ))}
                  <Link href="/privacy" className="hover:text-emerald-700">
                    Privacy
                  </Link>
                </div>
              </form>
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
