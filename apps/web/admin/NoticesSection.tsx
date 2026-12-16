'use client';

import React, { useState } from 'react';
import { Megaphone, Send, Trash2 } from 'lucide-react';
import type { BusRoute, Notice, NoticeSeverity } from '@bus-track/shared';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyGateState,
  StatusBadge,
} from '@bus-track/ui';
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
        <Card padding="md">
          <CardHeader>
            <div>
              <CardTitle>Broadcast Notice to Route</CardTitle>
              <p className="mt-1 text-xs text-ink-muted dark:text-[#A6ADB6]">
                Instantly appears in Student &amp; Parent feeds for the selected corridor
              </p>
            </div>
            <Megaphone className="h-5 w-5 shrink-0 text-amber-bus" aria-hidden="true" />
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor="notice-route-target"
                  className="block text-xs font-semibold text-charcoal dark:text-road-white"
                >
                  Target route
                </label>
                <select
                  id="notice-route-target"
                  value={routeTarget}
                  onChange={(e) => setRouteTarget(e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-control border border-border-warm bg-warm-grey px-3 text-sm text-charcoal focus:border-charcoal focus:outline-none dark:border-[#3A3F47] dark:bg-asphalt-deep dark:text-road-white dark:focus:border-amber-bus"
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
                  className="block text-xs font-semibold text-charcoal dark:text-road-white"
                >
                  Severity
                </label>
                <select
                  id="notice-severity"
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value as NoticeSeverity)}
                  className="mt-1.5 h-11 w-full rounded-control border border-border-warm bg-warm-grey px-3 text-sm text-charcoal focus:border-charcoal focus:outline-none dark:border-[#3A3F47] dark:bg-asphalt-deep dark:text-road-white dark:focus:border-amber-bus"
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
                  className="block text-xs font-semibold text-charcoal dark:text-road-white"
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
                  className="mt-1.5 h-11 w-full rounded-control border border-border-warm bg-warm-grey px-3 text-sm text-charcoal placeholder:text-ink-muted focus:border-charcoal focus:outline-none dark:border-[#3A3F47] dark:bg-asphalt-deep dark:text-road-white dark:focus:border-amber-bus"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="notice-message-input"
                  className="block text-xs font-semibold text-charcoal dark:text-road-white"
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
                  className="mt-1.5 w-full rounded-control border border-border-warm bg-warm-grey px-3 py-2.5 text-sm text-charcoal placeholder:text-ink-muted focus:border-charcoal focus:outline-none dark:border-[#3A3F47] dark:bg-asphalt-deep dark:text-road-white dark:focus:border-amber-bus"
                  required
                />
              </div>

              {formError && (
                <p
                  role="alert"
                  className="rounded-control border border-status-alert/30 bg-[#FCECEB] px-3 py-2 text-xs font-medium text-status-alert dark:bg-[#351918] dark:text-[#FCA5A5]"
                >
                  {formError}
                </p>
              )}

              {lastSentLabel && !formError && (
                <p
                  role="status"
                  className="rounded-control border border-status-ontime/30 bg-[#E9F4EE] px-3 py-2 text-xs font-medium text-status-ontime dark:bg-[#1B3025] dark:text-[#6EE7B7]"
                >
                  {lastSentLabel}
                </p>
              )}

              <Button
                type="submit"
                variant="primary"
                size="md"
                fullWidth
                data-testid="notice-broadcast-submit"
                leftIcon={<Send className="h-4 w-4" aria-hidden="true" />}
              >
                Broadcast Notice
              </Button>
            </form>
          </CardContent>
        </Card>
      </section>

      {/* Active Notices List */}
      <section aria-label="Active transport notices" className="lg:col-span-7">
        <Card padding="md">
          <CardHeader>
            <div>
              <CardTitle>Active Notices ({notices.length})</CardTitle>
              <p className="mt-1 text-xs text-ink-muted dark:text-[#A6ADB6]">
                Currently visible to students and parents on matching routes
              </p>
            </div>
          </CardHeader>

          <CardContent className="space-y-3">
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
                    className="rounded-control border border-border-warm bg-warm-grey p-4 dark:border-[#3A3F47] dark:bg-asphalt-deep"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {notice.severity === 'alert' ? (
                          <StatusBadge status="alert" label="Alert" size="sm" />
                        ) : notice.severity === 'delay' ? (
                          <StatusBadge status="delayed" label="Delay" size="sm" />
                        ) : (
                          <span className="inline-flex items-center rounded-full border border-charcoal/20 bg-amber-bus-soft px-2.5 py-0.5 text-xs font-semibold text-charcoal dark:border-amber-bus/40 dark:bg-[#332A14] dark:text-amber-bus">
                            Info
                          </span>
                        )}
                        <span className="rounded-full border border-border-warm bg-surface px-2.5 py-0.5 text-xs font-medium text-charcoal dark:border-[#3A3F47] dark:bg-asphalt dark:text-road-white">
                          {targetRoute
                            ? `${targetRoute.code} · ${targetRoute.name}`
                            : 'All Routes'}
                        </span>
                        <span className="text-xs text-ink-muted dark:text-[#A6ADB6]">
                          {formatRelativeTime(notice.createdAt)}
                        </span>
                      </div>

                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Delete notice ${notice.title}`}
                        leftIcon={<Trash2 className="h-3.5 w-3.5 text-status-alert" aria-hidden="true" />}
                        onClick={() => onDeleteNotice(notice.id)}
                      >
                        Delete
                      </Button>
                    </div>

                    <h3 className="mt-2 font-display text-base font-bold text-charcoal dark:text-road-white">
                      {notice.title}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-ink-muted dark:text-[#C9C5BC]">
                      {notice.message}
                    </p>
                    <p className="mt-2 text-[11px] text-ink-muted dark:text-[#A6ADB6]">
                      Published by {notice.createdByName}
                    </p>
                  </article>
                );
              })
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
