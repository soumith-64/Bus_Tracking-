'use client';

import React, { useState } from 'react';
import { Bell, Mail, Megaphone, MessageSquare, Send, Trash2 } from 'lucide-react';
import type { BusRoute, Notice, NoticeSeverity } from '@bus-track/shared';
import { EmptyGateState, StatusBadge } from '@bus-track/ui';
import { formatRelativeTime } from './types';

export type NoticeChannel = 'web' | 'email' | 'sms';

export interface NoticeDispatchResult {
  recipientsCount?: number;
  phoneCount?: number;
  delivery?: {
    web?: { note: string; sent: boolean };
    email?: { note: string; sent: boolean };
    sms?: { note: string; sent: boolean };
  };
  mailtoHref?: string | null;
  smsHref?: string | null;
}

export interface NoticesSectionProps {
  routes: BusRoute[];
  notices: Notice[];
  onBroadcastNotice: (input: {
    routeId: string | null;
    severity: NoticeSeverity;
    title: string;
    message: string;
    channels: NoticeChannel[];
  }) => Promise<NoticeDispatchResult | null> | void;
  onDeleteNotice: (noticeId: string) => void;
}

const SEVERITY_OPTIONS: Array<{ value: NoticeSeverity; label: string }> = [
  { value: 'info', label: 'Info' },
  { value: 'delay', label: 'Delay' },
  { value: 'alert', label: 'Alert' },
];

export function NoticesSection({
  routes,
  notices,
  onBroadcastNotice,
  onDeleteNotice,
}: NoticesSectionProps) {
  const [routeTarget, setRouteTarget] = useState<string>('');
  const [severity, setSeverity] = useState<NoticeSeverity>('info');
  const [title, setTitle] = useState<string>('');
  const [message, setMessage] = useState<string>('');
  const [sendWeb, setSendWeb] = useState<boolean>(true);
  const [sendEmail, setSendEmail] = useState<boolean>(true);
  const [sendSms, setSendSms] = useState<boolean>(true);
  const [sending, setSending] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [lastSentLabel, setLastSentLabel] = useState<string | null>(null);
  const [lastDispatch, setLastDispatch] = useState<NoticeDispatchResult | null>(
    null
  );

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedMessage = message.trim();

    if (trimmedTitle.length < 3) {
      setFormError('Notice title must be at least 3 characters.');
      return;
    }
    if (trimmedMessage.length < 5) {
      setFormError('Notice message must be at least 5 characters.');
      return;
    }

    const channels: NoticeChannel[] = [];
    if (sendWeb) channels.push('web');
    if (sendEmail) channels.push('email');
    if (sendSms) channels.push('sms');
    if (channels.length === 0) channels.push('web');

    setFormError(null);
    setSending(true);
    try {
      const dispatch = await onBroadcastNotice({
        routeId: routeTarget === '' ? null : routeTarget,
        severity,
        title: trimmedTitle,
        message: trimmedMessage,
        channels,
      });

      const targetName =
        routeTarget === ''
          ? 'All Routes'
          : routes.find((r) => r.id === routeTarget)?.name ?? 'Selected route';
      setLastSentLabel(`Sent to ${targetName}: "${trimmedTitle}"`);
      setLastDispatch(dispatch ?? null);
      setTitle('');
      setMessage('');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Broadcast Form */}
      <section aria-label="Broadcast route notice" className="lg:col-span-5">
        <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                Broadcast Notice
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Send simultaneously via Web Push, Email, and SMS
              </p>
            </div>
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#6c1d45]/10 text-[#6c1d45]">
              <Megaphone className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="notice-route-target"
                className="block text-xs font-bold text-slate-700"
              >
                Target route
              </label>
              <select
                id="notice-route-target"
                value={routeTarget}
                onChange={(e) => setRouteTarget(e.target.value)}
                className="mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-[#f5f8f7] px-3.5 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
              >
                <option value="">All Routes</option>
                {routes.map((route) => (
                  <option key={route.id} value={route.id}>
                    {route.code} — {route.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="notice-severity"
                className="block text-xs font-bold text-slate-700"
              >
                Severity
              </label>
              <select
                id="notice-severity"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as NoticeSeverity)}
                className="mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-[#f5f8f7] px-3.5 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
              >
                {SEVERITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="block text-xs font-bold text-slate-700">
                Delivery Channels
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-[#f5f8f7] px-2.5 py-2.5 text-xs font-bold text-slate-800 has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50 has-[:checked]:text-emerald-800">
                  <input
                    type="checkbox"
                    checked={sendWeb}
                    onChange={(e) => setSendWeb(e.target.checked)}
                    className="sr-only"
                  />
                  <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Web</span>
                </label>
                <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-[#f5f8f7] px-2.5 py-2.5 text-xs font-bold text-slate-800 has-[:checked]:border-[#6c1d45] has-[:checked]:bg-[#6c1d45]/10 has-[:checked]:text-[#6c1d45]">
                  <input
                    type="checkbox"
                    checked={sendEmail}
                    onChange={(e) => setSendEmail(e.target.checked)}
                    className="sr-only"
                  />
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Email</span>
                </label>
                <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-[#f5f8f7] px-2.5 py-2.5 text-xs font-bold text-slate-800 has-[:checked]:border-slate-900 has-[:checked]:bg-slate-900 has-[:checked]:text-[#f2c966]">
                  <input
                    type="checkbox"
                    checked={sendSms}
                    onChange={(e) => setSendSms(e.target.checked)}
                    className="sr-only"
                  />
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>SMS</span>
                </label>
              </div>
            </div>

            <div>
              <label
                htmlFor="notice-title-input"
                className="block text-xs font-bold text-slate-700"
              >
                Title
              </label>
              <input
                id="notice-title-input"
                data-testid="notice-title-input"
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Departure update or route change"
                className="mt-1.5 h-11 w-full rounded-2xl border border-slate-200 bg-[#f5f8f7] px-3.5 text-sm font-medium text-slate-950 placeholder:text-slate-400 outline-none focus:border-emerald-600 focus:bg-white"
                required
              />
            </div>

            <div>
              <label
                htmlFor="notice-message-input"
                className="block text-xs font-bold text-slate-700"
              >
                Message
              </label>
              <textarea
                id="notice-message-input"
                data-testid="notice-message-input"
                rows={4}
                maxLength={500}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Timing, stop, or detour details."
                className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-[#f5f8f7] px-3.5 py-3 text-sm font-medium text-slate-950 placeholder:text-slate-400 outline-none focus:border-emerald-600 focus:bg-white"
                required
              />
            </div>

            {formError && (
              <p
                role="alert"
                className="rounded-2xl bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200"
              >
                {formError}
              </p>
            )}

            {lastSentLabel && !formError && (
              <div
                role="status"
                className="space-y-2 rounded-2xl bg-emerald-50 px-3.5 py-3 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200"
              >
                <p>{lastSentLabel}</p>
                {lastDispatch?.delivery && (
                  <ul className="space-y-1 text-[11px] font-medium text-emerald-900">
                    {lastDispatch.delivery.web && (
                      <li>• Web: {lastDispatch.delivery.web.note}</li>
                    )}
                    {lastDispatch.delivery.email && (
                      <li>• Email: {lastDispatch.delivery.email.note}</li>
                    )}
                    {lastDispatch.delivery.sms && (
                      <li>• SMS: {lastDispatch.delivery.sms.note}</li>
                    )}
                  </ul>
                )}
                {(lastDispatch?.mailtoHref || lastDispatch?.smsHref) && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {lastDispatch.mailtoHref && (
                      <a
                        href={lastDispatch.mailtoHref}
                        className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-[11px] font-bold text-[#6c1d45] ring-1 ring-emerald-200 hover:bg-emerald-100"
                      >
                        <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                        Open in Mail App
                      </a>
                    )}
                    {lastDispatch.smsHref && (
                      <a
                        href={lastDispatch.smsHref}
                        className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-[11px] font-bold text-slate-900 ring-1 ring-emerald-200 hover:bg-emerald-100"
                      >
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        Open in SMS App
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={sending}
              data-testid="notice-broadcast-submit"
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#6c1d45] px-5 text-sm font-bold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637] disabled:opacity-60"
            >
              <Send className="h-4 w-4 text-[#f2c966]" aria-hidden="true" />
              {sending ? 'Broadcasting...' : 'Broadcast Notice'}
            </button>
          </form>
        </div>
      </section>

      {/* Active Notices List */}
      <section aria-label="Active transport notices" className="lg:col-span-7">
        <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-5">
            <h2 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
              Active Notices ({notices.length})
            </h2>
          </div>

          <div className="space-y-3.5">
            {notices.length === 0 ? (
              <EmptyGateState
                title="No active notices"
                description="Broadcast a schedule update or detour advisory using the form."
              />
            ) : (
              notices.map((notice) => {
                const targetRoute = notice.routeId
                  ? routes.find((r) => r.id === notice.routeId)
                  : null;
                return (
                  <article
                    key={notice.id}
                    className="rounded-[22px] border border-slate-200/80 bg-[#f5f8f7] p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {notice.severity === 'alert' ? (
                          <StatusBadge status="alert" label="Alert" size="sm" />
                        ) : notice.severity === 'delay' ? (
                          <StatusBadge status="delayed" label="Delay" size="sm" />
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
                            Info
                          </span>
                        )}
                        <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-bold text-slate-800">
                          {targetRoute
                            ? `${targetRoute.code} · ${targetRoute.name}`
                            : 'All Routes'}
                        </span>
                        <span className="text-xs font-medium text-slate-500">
                          {formatRelativeTime(notice.createdAt)}
                        </span>
                      </div>

                      <button
                        type="button"
                        aria-label={`Delete notice ${notice.title}`}
                        onClick={() => onDeleteNotice(notice.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-rose-600 ring-1 ring-slate-200 transition-colors hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Delete
                      </button>
                    </div>

                    <h3 className="mt-2.5 text-base font-extrabold text-slate-950">
                      {notice.title}
                    </h3>
                    <p className="mt-1 text-sm leading-6 text-slate-600">
                      {notice.message}
                    </p>
                    <p className="mt-2 text-[11px] font-semibold text-slate-400">
                      By {notice.createdByName}
                    </p>
                  </article>
                );
              })
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
