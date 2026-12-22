'use client';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  MessageSquare,
  Send,
  ShieldAlert,
} from 'lucide-react';
import type {
  BusRoute,
  Grievance,
  GrievanceCategory,
  GrievancePriority,
  GrievanceStatus,
  UserRole,
} from '@bus-track/shared';
import { EmptyGateState, StatusBadge } from '@bus-track/ui';
import { formatRelativeTime } from './types';

export interface GrievancesSectionProps {
  grievances: Grievance[];
  routes: BusRoute[];
  reviewerName: string;
  reviewerRole: UserRole;
  onUpdateGrievance: (
    grievanceId: string,
    patch: {
      status?: GrievanceStatus;
      priority?: GrievancePriority;
      escalated?: boolean;
      resolutionNote?: string;
      reviewedBy?: string;
    }
  ) => void;
  onAddComment: (
    grievanceId: string,
    comment: { authorName: string; authorRole: UserRole; text: string }
  ) => void;
}

export const GRIEVANCE_CATEGORY_LABELS: Record<GrievanceCategory, string> = {
  delay: 'Delay / Timing',
  safety: 'Rash Driving / Safety',
  bus_condition: 'Bus Condition',
  route_stop: 'Route / Stop Issue',
  staff_behavior: 'Staff Behavior',
  allocation: 'Bus Allocation',
  other: 'Other',
};

type FilterType = 'all' | 'open' | 'in_progress' | 'resolved' | 'escalated';

export function GrievancesSection({
  grievances,
  routes,
  reviewerName,
  reviewerRole,
  onUpdateGrievance,
  onAddComment,
}: GrievancesSectionProps) {
  const [filter, setFilter] = useState<FilterType>('all');
  const [resolutionDrafts, setResolutionDrafts] = useState<Record<string, string>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  const routeNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const r of routes) {
      map[r.id] = `${r.code} · ${r.name}`;
    }
    return map;
  }, [routes]);

  const counts = useMemo(() => {
    return {
      all: grievances.length,
      open: grievances.filter((g) => g.status === 'open').length,
      in_progress: grievances.filter((g) => g.status === 'in_progress').length,
      resolved: grievances.filter((g) => g.status === 'resolved' || g.status === 'closed').length,
      escalated: grievances.filter(
        (g) => g.escalated && g.status !== 'resolved' && g.status !== 'closed'
      ).length,
    };
  }, [grievances]);

  const filtered = useMemo(() => {
    return grievances.filter((g) => {
      if (filter === 'all') return true;
      if (filter === 'escalated') {
        return g.escalated && g.status !== 'resolved' && g.status !== 'closed';
      }
      if (filter === 'resolved') {
        return g.status === 'resolved' || g.status === 'closed';
      }
      return g.status === filter;
    });
  }, [filter, grievances]);

  const filterButtons: Array<{ id: FilterType; label: string; count: number }> = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'open', label: 'Open', count: counts.open },
    { id: 'in_progress', label: 'In Progress', count: counts.in_progress },
    { id: 'resolved', label: 'Resolved', count: counts.resolved },
    { id: 'escalated', label: 'Escalated', count: counts.escalated },
  ];

  return (
    <section aria-label="Complaints and grievances management" className="space-y-5">
      <div className="rounded-[28px] border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-[#6c1d45]/10 text-[#6c1d45]">
              <MessageSquare className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-lg font-extrabold tracking-[-0.02em] text-slate-950">
                Complaints &amp; Grievances
              </h2>
              <p className="text-xs text-slate-500">
                Track, escalate, and resolve student &amp; crew transport issues
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {filterButtons.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => setFilter(btn.id)}
                className={
                  filter === btn.id
                    ? 'inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-3 py-1.5 text-xs font-bold text-white'
                    : 'inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100'
                }
              >
                <span>{btn.label}</span>
                <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] tabular-eta">
                  {btn.count}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 space-y-4">
          {filtered.length === 0 ? (
            <EmptyGateState
              title="No grievances in this filter"
              description="Student and driver complaints will appear here for review and resolution."
            />
          ) : (
            filtered.map((g) => {
              const draftNote =
                resolutionDrafts[g.id] !== undefined
                  ? resolutionDrafts[g.id]!
                  : g.resolutionNote;
              const commentText = commentDrafts[g.id] ?? '';

              return (
                <article
                  key={g.id}
                  data-testid="grievance-card"
                  className={`rounded-[24px] border p-5 ${
                    g.escalated && g.status !== 'resolved' && g.status !== 'closed'
                      ? 'border-rose-300 bg-rose-50/40'
                      : 'border-slate-200/80 bg-[#f5f8f7]'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-extrabold tracking-wide text-[#6c1d45] tabular-eta">
                          {g.ticketNo}
                        </span>
                        <StatusBadge
                          status={
                            g.status === 'resolved' || g.status === 'closed'
                              ? 'on_time'
                              : g.status === 'in_progress'
                              ? 'delayed'
                              : 'alert'
                          }
                          label={
                            g.status === 'in_progress'
                              ? 'In Progress'
                              : g.status.charAt(0).toUpperCase() + g.status.slice(1)
                          }
                          size="sm"
                        />
                        <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-700 ring-1 ring-slate-200">
                          {GRIEVANCE_CATEGORY_LABELS[g.category] ?? g.category}
                        </span>
                        <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-bold uppercase text-[#f2c966]">
                          {g.priority}
                        </span>
                        {g.escalated && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                            Escalated
                          </span>
                        )}
                      </div>

                      <h3 className="text-base font-extrabold text-slate-950">
                        {g.subject}
                      </h3>
                      <p className="text-xs leading-5 text-slate-700">
                        {g.description}
                      </p>
                      <p className="text-[11px] font-medium text-slate-500">
                        By <strong>{g.submittedByName}</strong> ({g.submittedByEmail}) ·{' '}
                        {g.routeId ? routeNameById[g.routeId] ?? g.routeId : 'General'}
                        {g.busCode ? ` · ${g.busCode}` : ''} · {formatRelativeTime(g.createdAt)}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Status for ${g.ticketNo}`}
                        value={g.status}
                        onChange={(e) =>
                          onUpdateGrievance(g.id, {
                            status: e.target.value as GrievanceStatus,
                            reviewedBy: reviewerName,
                          })
                        }
                        className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-900 outline-none focus:border-emerald-600"
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In Progress</option>
                        <option value="resolved">Resolved</option>
                        <option value="closed">Closed</option>
                      </select>

                      <button
                        type="button"
                        onClick={() =>
                          onUpdateGrievance(g.id, {
                            escalated: !g.escalated,
                            reviewedBy: reviewerName,
                          })
                        }
                        className={
                          g.escalated
                            ? 'inline-flex h-9 items-center gap-1 rounded-xl bg-rose-600 px-3 text-xs font-bold text-white'
                            : 'inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-rose-50 hover:text-rose-700'
                        }
                      >
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                        {g.escalated ? 'Escalated' : 'Escalate'}
                      </button>
                    </div>
                  </div>

                  {/* Official Resolution Note */}
                  <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={draftNote}
                      onChange={(e) =>
                        setResolutionDrafts((prev) => ({
                          ...prev,
                          [g.id]: e.target.value,
                        }))
                      }
                      placeholder="Write official resolution note or action taken..."
                      aria-label={`Resolution note for ${g.ticketNo}`}
                      className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-950 outline-none focus:border-emerald-600"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateGrievance(g.id, {
                          resolutionNote: draftNote.trim(),
                          status: g.status === 'open' ? 'resolved' : g.status,
                          reviewedBy: reviewerName,
                        })
                      }
                      className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Save Resolution
                    </button>
                  </div>

                  {/* Comments Thread */}
                  {g.comments.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {g.comments.map((c) => (
                        <div
                          key={c.id}
                          className="rounded-xl border border-slate-200/70 bg-white px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900">
                              {c.authorName}{' '}
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase text-slate-600">
                                {c.authorRole}
                              </span>
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {formatRelativeTime(c.createdAt)}
                            </span>
                          </div>
                          <p className="mt-1 text-slate-700">{c.text}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Add Reply */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!commentText.trim()) return;
                      onAddComment(g.id, {
                        authorName: reviewerName,
                        authorRole: reviewerRole,
                        text: commentText.trim(),
                      });
                      setCommentDrafts((prev) => ({ ...prev, [g.id]: '' }));
                    }}
                    className="mt-3 flex gap-2"
                  >
                    <input
                      type="text"
                      value={commentText}
                      onChange={(e) =>
                        setCommentDrafts((prev) => ({
                          ...prev,
                          [g.id]: e.target.value,
                        }))
                      }
                      placeholder="Reply to this grievance..."
                      className="h-9 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs outline-none focus:border-emerald-600"
                    />
                    <button
                      type="submit"
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-950 px-3.5 text-xs font-bold text-white hover:bg-slate-800"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      Reply
                    </button>
                  </form>
                </article>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
