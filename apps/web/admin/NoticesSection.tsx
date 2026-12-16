'use client';

import React, { useState } from 'react';
import { Megaphone, Send, Trash2 } from 'lucide-react';
import type { BusRoute, Notice, NoticeSeverity } from '@bus-track/shared';
import { EmptyGateState, StatusBadge } from '@bus-track/ui';
import { formatRelativeTime } from './types';

export interface NoticesSectionProps {
  routes: BusRoute[];
  notices: Notice[];
  onBroadcastNotice: (input: {
    routeId: string | null;
    severity: NoticeSeverity;
    title: string;
    message: string;
  }) => void;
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
  const [formError, setFormError] = useState<string | null>(null);
  const [lastSentLabel, setLastSentLabel] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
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

    setFormError(null);
    onBroadcastNotice({
      routeId: routeTarget === '' ? null : routeTarget,
      severity,
      title: trimmedTitle,
      message: trimmedMessage,
    });

    const targetName =
      routeTarget === ''
        ? 'All Routes'
        : routes.find((r) => r.id === routeTarget)?.name ?? 'Selected route';
    setLastSentLabel(`Broadcast sent to ${targetName}: "${trimmedTitle}"`);
    setTitle('');
    setMessage('');
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Broadcast Form */}
      <section aria-label="Broadcast route notice" className="lg:col-span-5">
        <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-5 flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">
                Dispatch Advisory
              </p>
              <h2 className="mt-1 text-xl font-extrabold tracking-[-0.03em] text-slate-950">
                Broadcast Notice to Route
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Instantly appears in Student &amp; Parent feeds for the selected corridor
              </p>
            </div>
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#6c1d45]/10 text-[#6c1d45]">
              <Megaphone className="h-5 w-5" aria-hidden="true" />
            </span>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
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
                className="mt-1.5 h-12 w-full rounded-2xl border border-slate-200 bg-[#f5f8f7] px-3.5 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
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
                className="mt-1.5 h-12 w-full rounded-2xl border border-slate-200 bg-[#f5f8f7] px-3.5 text-sm font-semibold text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
              >
                {SEVERITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="notice-title-input"
                className="block text-xs font-bold text-slate-700"
              >
                Notice title
              </label>
              <input
                id="notice-title-input"
                data-testid="notice-title-input"
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Example: Gate 2 boarding change for R1 OMR"
                className="mt-1.5 h-12 w-full rounded-2xl border border-slate-200 bg-[#f5f8f7] px-3.5 text-sm font-medium text-slate-950 placeholder:text-slate-400 outline-none focus:border-emerald-600 focus:bg-white"
                required
              />
            </div>

            <div>
              <label
                htmlFor="notice-message-input"
                className="block text-xs font-bold text-slate-700"
              >
                Notice message
              </label>
              <textarea
                id="notice-message-input"
                data-testid="notice-message-input"
                rows={4}
                maxLength={500}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Share clear timing, stop, or detour details for riders and parents."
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
              <p
                role="status"
                className="rounded-2xl bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200"
              >
                {lastSentLabel}
              </p>
            )}

            <button
              type="submit"
              data-testid="notice-broadcast-submit"
              className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[#6c1d45] px-5 text-sm font-bold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637]"
            >
              <Send className="h-4 w-4 text-[#f2c966]" aria-hidden="true" />
              Broadcast Notice
            </button>
          </form>
        </div>
      </section>

      {/* Active Notices List */}
      <section aria-label="Active transport notices" className="lg:col-span-7">
        <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-5">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-700">
              Live Rider Feed
            </p>
            <h2 className="mt-1 text-xl font-extrabold tracking-[-0.03em] text-slate-950">
              Active Notices ({notices.length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Currently visible to students and parents on matching routes
            </p>
          </div>

          <div className="space-y-3.5">
            {notices.length === 0 ? (
              <EmptyGateState
                title="No active notices"
                description="Use the form to publish a schedule update, detour, or delay advisory."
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
                      Published by {notice.createdByName}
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
