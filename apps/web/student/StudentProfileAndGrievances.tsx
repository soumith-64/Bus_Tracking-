'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Edit3,
  FileText,
  MessageSquare,
  Save,
  Send,
  ShieldAlert,
  User,
} from 'lucide-react';
import type {
  Bus,
  BusRoute,
  DriverProfile,
  Grievance,
  GrievanceCategory,
  GrievancePriority,
  GrievanceStatus,
  RouteStop,
  UserProfile,
} from '@bus-track/shared';
import { StatusBadge } from '@bus-track/ui';
import { GRIEVANCE_CATEGORY_LABELS } from '@/admin/GrievancesSection';
import { formatRelativeTime } from '@/admin/types';

export interface StudentProfileAndGrievancesProps {
  mode?: 'grievances' | 'profile' | 'both';
  studentEmail: string;
  studentName: string;
  profile: UserProfile | null;
  allocatedBus: Bus | null;
  allocatedRoute: BusRoute | null;
  selectedStop: RouteStop | null;
  assignedDriver: DriverProfile | null;
  grievances: Grievance[];
  onSaveProfile: (patch: {
    name: string;
    phone: string;
    rollNumber: string;
    department: string;
    guardianName: string;
    guardianPhone: string;
    bloodGroup: string;
    address: string;
  }) => void;
  onSubmitGrievance: (input: {
    category: GrievanceCategory;
    priority: GrievancePriority;
    subject: string;
    description: string;
  }) => void;
  onReplyGrievance: (grievanceId: string, text: string) => void;
}

const PROCESS_STEPS = [
  {
    step: '01',
    title: 'Submit & Auto-Tag Bus',
    sla: 'Instant Ticket ID',
    detail:
      'Submit your issue with category and priority. A tracked ticket (GRV-XXXX) is created with your allotted bus and boarding stop attached.',
    icon: FileText,
  },
  {
    step: '02',
    title: 'Transport Office Verification',
    sla: 'Within 2 Working Hours',
    detail:
      'Transport Admin reviews live GPS trip history, stop arrival logs, and verifies with the assigned bus crew (Status moves to In Progress).',
    icon: Clock,
  },
  {
    step: '03',
    title: 'Management Escalation',
    sla: '< 30 Mins for Urgent / Safety',
    detail:
      'High and Urgent priority tickets are surfaced directly on the Management Oversight portal for immediate administrative intervention.',
    icon: ShieldAlert,
  },
  {
    step: '04',
    title: 'Official Resolution & Closure',
    sla: 'Verified Action Note',
    detail:
      'Transport Office posts the corrective action taken on your ticket below. You can reply with follow-up comments until fully resolved.',
    icon: ClipboardCheck,
  },
] as const;

function getGrievanceStageIndex(
  status: GrievanceStatus,
  priority: GrievancePriority,
  hasCommentsOrNote: boolean,
): number {
  if (status === 'resolved' || status === 'closed') return 3;
  if (status === 'in_progress') {
    return priority === 'urgent' || priority === 'high' || hasCommentsOrNote
      ? 2
      : 1;
  }
  return 0;
}

const TICKET_STAGE_LABELS = [
  '1. Ticket Logged',
  '2. Admin Review',
  '3. Action Underway',
  '4. Resolved',
] as const;

export function StudentProfileAndGrievances({
  mode = 'both',
  studentEmail,
  studentName,
  profile,
  allocatedBus,
  allocatedRoute,
  selectedStop,
  assignedDriver,
  grievances,
  onSaveProfile,
  onSubmitGrievance,
  onReplyGrievance,
}: StudentProfileAndGrievancesProps) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(profile?.name ?? studentName);
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [rollNumber, setRollNumber] = useState(profile?.rollNumber ?? '');
  const [department, setDepartment] = useState(profile?.department ?? '');
  const [guardianName, setGuardianName] = useState(profile?.guardianName ?? '');
  const [guardianPhone, setGuardianPhone] = useState(
    profile?.guardianPhone ?? '',
  );
  const [bloodGroup, setBloodGroup] = useState(profile?.bloodGroup ?? '');
  const [address, setAddress] = useState(profile?.address ?? '');

  // Grievance form
  const [category, setCategory] = useState<GrievanceCategory>('delay');
  const [priority, setPriority] = useState<GrievancePriority>('medium');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const myGrievances = useMemo(() => {
    const lower = studentEmail.toLowerCase();
    return grievances.filter((g) => g.submittedByEmail.toLowerCase() === lower);
  }, [grievances, studentEmail]);

  const handleProfileSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile({
      name: name.trim() || studentName,
      phone: phone.trim(),
      rollNumber: rollNumber.trim(),
      department: department.trim(),
      guardianName: guardianName.trim(),
      guardianPhone: guardianPhone.trim(),
      bloodGroup: bloodGroup.trim(),
      address: address.trim(),
    });
    setEditing(false);
  };

  const handleGrievanceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !description.trim()) return;
    onSubmitGrievance({
      category,
      priority,
      subject: subject.trim(),
      description: description.trim(),
    });
    setSubject('');
    setDescription('');
  };

  const showProfile = mode === 'profile' || mode === 'both';
  const showGrievances = mode === 'grievances' || mode === 'both';

  return (
    <div className="space-y-6">
      {showGrievances && (
        <div
          id="student-grievances"
          data-testid="student-grievances-tab-panel"
          className="scroll-mt-6 space-y-6"
        >
          {/* TOP ROW: SUBMIT GRIEVANCE FORM + GRIEVANCE PROCESS SIDE-BY-SIDE */}
          <div className="grid gap-6 lg:grid-cols-12">
            {/* LEFT: RAISE GRIEVANCE FORM */}
            <section
              aria-label="Submit a transport grievance"
              className="rounded-[26px] border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6 lg:col-span-7"
            >
              <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#6c1d45] text-[#f2c966]">
                    <MessageSquare size={19} aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-lg font-extrabold tracking-[-0.03em] text-slate-950">
                      Raise a Bus Grievance
                    </h2>
                    <p className="text-xs text-slate-500">
                      Direct ticket to PSG iTech Transport Admin &amp; Management
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                  {allocatedBus && (
                    <span className="rounded-full bg-[#6c1d45]/10 px-2.5 py-1 text-[#6c1d45]">
                      Bus {allocatedBus.code}
                    </span>
                  )}
                  {selectedStop && (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">
                      Stop: {selectedStop.name}
                    </span>
                  )}
                </div>
              </div>

              <form onSubmit={handleGrievanceSubmit} className="space-y-3.5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
                    Issue Category
                    <select
                      aria-label="Complaint category"
                      value={category}
                      onChange={(e) =>
                        setCategory(e.target.value as GrievanceCategory)
                      }
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-bold normal-case tracking-normal text-slate-900 outline-none focus:border-[#6c1d45] focus:bg-white"
                    >
                      {(
                        Object.entries(GRIEVANCE_CATEGORY_LABELS) as Array<
                          [GrievanceCategory, string]
                        >
                      ).map(([key, label]) => (
                        <option key={key} value={key}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
                    Priority &amp; Routing
                    <select
                      aria-label="Complaint priority"
                      value={priority}
                      onChange={(e) =>
                        setPriority(e.target.value as GrievancePriority)
                      }
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-bold normal-case tracking-normal text-slate-900 outline-none focus:border-[#6c1d45] focus:bg-white"
                    >
                      <option value="low">Low Priority (Routine Feedback)</option>
                      <option value="medium">
                        Medium Priority (Transport Office)
                      </option>
                      <option value="high">
                        High Priority (Coordinator Review)
                      </option>
                      <option value="urgent">
                        Urgent (Direct Management Escalation)
                      </option>
                    </select>
                  </label>
                </div>

                <label className="block text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
                  Subject
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Brief subject (e.g. Morning R1 bus delayed by 15 mins at Ganapathy)"
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-semibold normal-case tracking-normal text-slate-950 outline-none focus:border-[#6c1d45] focus:bg-white"
                  />
                </label>

                <label className="block text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
                  Incident Details
                  <textarea
                    rows={3}
                    required
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Explain what happened, exact time, stop name, and how it affected your commute..."
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] p-3 text-xs font-medium normal-case tracking-normal text-slate-950 outline-none focus:border-[#6c1d45] focus:bg-white"
                  />
                </label>

                <button
                  type="submit"
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-[#6c1d45] px-4 text-xs font-extrabold text-white shadow-lg shadow-[#6c1d45]/20 transition-colors hover:bg-[#581637]"
                >
                  <Send size={14} aria-hidden="true" />
                  <span>Submit Grievance Ticket</span>
                </button>
              </form>
            </section>

            {/* RIGHT (NEAR IT): OFFICIAL 4-STEP GRIEVANCE RESOLUTION PROCESS */}
            <aside
              aria-label="Grievance resolution process"
              data-testid="grievance-process-card"
              className="rounded-[26px] border border-[#6c1d45]/15 bg-white p-5 shadow-sm sm:p-6 lg:col-span-5"
            >
              <div className="mb-4 flex items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                <div>
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#6c1d45]">
                    Official Redressal Workflow
                  </p>
                  <h3 className="mt-0.5 text-base font-extrabold tracking-[-0.03em] text-slate-950">
                    Grievance Process
                  </h3>
                </div>
                <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-extrabold text-amber-800 ring-1 ring-amber-200">
                  4-Step SLA
                </span>
              </div>

              <ol className="relative space-y-3.5">
                {PROCESS_STEPS.map((item, index) => {
                  const StepIcon = item.icon;
                  const isLast = index === PROCESS_STEPS.length - 1;
                  return (
                    <li key={item.step} className="relative flex gap-3">
                      {!isLast && (
                        <span
                          aria-hidden="true"
                          className="absolute left-4 top-9 h-[calc(100%-16px)] w-[2px] bg-slate-200"
                        />
                      )}
                      <span className="relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-[#f5f8f7] text-[#6c1d45] ring-1 ring-slate-200">
                        <StepIcon size={15} aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1 pb-0.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <p className="text-xs font-extrabold text-slate-950">
                            {item.step}. {item.title}
                          </p>
                          <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                            {item.sla}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                          {item.detail}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>

              <div className="mt-4 rounded-2xl bg-[#f5f8f7] px-3.5 py-2.5 text-[11px] font-semibold text-slate-600">
                <span className="font-extrabold text-slate-900">
                  Transport Helpdesk:
                </span>{' '}
                transport@psgitech.ac.in · Mon–Sat (07:00 – 18:00)
              </div>
            </aside>
          </div>

          {/* BOTTOM: MY SUBMITTED GRIEVANCE TICKETS & LIVE PROCESS TRACKER */}
          <section
            aria-label="Submitted grievance tickets and live process status"
            className="rounded-[26px] border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold tracking-[-0.03em] text-slate-950">
                  My Grievance Tickets &amp; Live Status ({myGrievances.length})
                </h3>
                <p className="text-xs text-slate-500">
                  Track each ticket across the 4-stage resolution process and reply to Admin updates.
                </p>
              </div>
            </div>

            {myGrievances.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-[#f5f8f7] px-4 py-7 text-center">
                <p className="text-xs font-extrabold text-slate-800">
                  No grievances submitted yet
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Submit a ticket above to receive an instant tracking ID and follow its 4-step resolution progress here.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {myGrievances.map((g) => {
                  const stageIdx = getGrievanceStageIndex(
                    g.status,
                    g.priority,
                    Boolean(g.resolutionNote || g.comments.length > 0),
                  );
                  return (
                    <div
                      key={g.id}
                      className="rounded-2xl border border-slate-200/80 bg-[#f5f8f7] p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-[#6c1d45] tabular-eta">
                            {g.ticketNo}
                          </span>
                          <span className="rounded-md bg-white px-2 py-0.5 text-[10px] font-bold text-slate-700 ring-1 ring-slate-200">
                            {GRIEVANCE_CATEGORY_LABELS[g.category] ?? g.category}
                          </span>
                          {g.busCode && (
                            <span className="rounded-md bg-[#6c1d45]/10 px-2 py-0.5 text-[10px] font-bold text-[#6c1d45]">
                              Bus {g.busCode}
                            </span>
                          )}
                          <span className="text-[11px] text-slate-400">
                            · {formatRelativeTime(g.createdAt)}
                          </span>
                        </div>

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
                              : g.status.charAt(0).toUpperCase() +
                                g.status.slice(1)
                          }
                          size="sm"
                        />
                      </div>

                      <p className="mt-2 text-sm font-extrabold text-slate-950">
                        {g.subject}
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                        {g.description}
                      </p>

                      {/* Live 4-Step Process Progress Bar per Ticket */}
                      <div
                        aria-label="Ticket process stage"
                        className="mt-3 grid grid-cols-2 gap-1.5 sm:grid-cols-4"
                      >
                        {TICKET_STAGE_LABELS.map((stepLabel, idx) => {
                          const isCompleted = idx < stageIdx || stageIdx === 3;
                          const isCurrent = idx === stageIdx && stageIdx < 3;
                          return (
                            <div
                              key={stepLabel}
                              className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[10px] font-extrabold ${
                                isCompleted
                                  ? 'bg-emerald-600 text-white'
                                  : isCurrent
                                    ? 'bg-[#6c1d45] text-[#f2c966]'
                                    : 'bg-white text-slate-400 ring-1 ring-slate-200/80'
                              }`}
                            >
                              <CheckCircle2
                                size={12}
                                className="shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">{stepLabel}</span>
                            </div>
                          );
                        })}
                      </div>

                      {g.resolutionNote && (
                        <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-900 ring-1 ring-emerald-200">
                          <strong>Official Resolution:</strong>{' '}
                          {g.resolutionNote}
                        </p>
                      )}

                      {g.comments.length > 0 && (
                        <div className="mt-2.5 space-y-1.5">
                          {g.comments.map((c) => (
                            <div
                              key={c.id}
                              className="rounded-xl bg-white px-3 py-2 text-[11px]"
                            >
                              <strong>{c.authorName}</strong> ({c.authorRole}):{' '}
                              {c.text}{' '}
                              <span className="text-slate-400">
                                · {formatRelativeTime(c.createdAt)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          const txt = (replyDrafts[g.id] ?? '').trim();
                          if (!txt) return;
                          onReplyGrievance(g.id, txt);
                          setReplyDrafts((prev) => ({ ...prev, [g.id]: '' }));
                        }}
                        className="mt-3 flex gap-2"
                      >
                        <input
                          type="text"
                          value={replyDrafts[g.id] ?? ''}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({
                              ...prev,
                              [g.id]: e.target.value,
                            }))
                          }
                          placeholder="Add follow-up comment for Transport Office..."
                          className="h-9 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs outline-none focus:border-[#6c1d45]"
                        />
                        <button
                          type="submit"
                          className="rounded-xl bg-slate-950 px-3.5 text-xs font-extrabold text-white hover:bg-slate-800"
                        >
                          Reply
                        </button>
                      </form>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {showProfile && (
        <section
          id="student-profile"
          data-testid="student-profile-tab-panel"
          className="scroll-mt-6 rounded-[26px] border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6"
        >
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#6c1d45] text-[#f2c966]">
                <User size={19} aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-lg font-extrabold tracking-[-0.03em] text-slate-950">
                  My Student Profile &amp; Transport Pass
                </h2>
                <p className="text-xs text-slate-500">{studentEmail}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
            >
              <Edit3 size={13} aria-hidden="true" />
              <span>{editing ? 'Cancel' : 'Edit Profile'}</span>
            </button>
          </div>

          {editing ? (
            <form onSubmit={handleProfileSave} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-bold text-slate-700">
                  Full Name
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Roll Number
                  <input
                    type="text"
                    value={rollNumber}
                    onChange={(e) => setRollNumber(e.target.value)}
                    placeholder="26Z336"
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Department
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="CSE / ECE / Mech"
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Student Phone
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98421 00000"
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Guardian Name
                  <input
                    type="text"
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Guardian Phone
                  <input
                    type="tel"
                    value={guardianPhone}
                    onChange={(e) => setGuardianPhone(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Blood Group
                  <input
                    type="text"
                    value={bloodGroup}
                    onChange={(e) => setBloodGroup(e.target.value)}
                    placeholder="O+"
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
                  />
                </label>
                <label className="block text-xs font-bold text-slate-700">
                  Home Area / Address
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Ganapathy, Coimbatore"
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
                  />
                </label>
              </div>
              <button
                type="submit"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white hover:bg-emerald-700"
              >
                <Save size={14} aria-hidden="true" />
                Save Profile
              </button>
            </form>
          ) : (
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { label: 'Name', value: profile?.name ?? studentName },
                {
                  label: 'Roll Number',
                  value: profile?.rollNumber || 'Not set',
                },
                {
                  label: 'Department',
                  value: profile?.department || 'Not set',
                },
                { label: 'Phone', value: profile?.phone || 'Not set' },
                {
                  label: 'Guardian',
                  value: profile?.guardianName || 'Not set',
                },
                {
                  label: 'Guardian Phone',
                  value: profile?.guardianPhone || 'Not set',
                },
                {
                  label: 'Assigned Bus',
                  value: allocatedBus
                    ? `${allocatedBus.code} (${allocatedBus.registrationNumber})`
                    : 'Pending allocation',
                },
                {
                  label: 'Boarding Stop',
                  value: selectedStop
                    ? `${selectedStop.name} (${selectedStop.scheduledTime})`
                    : allocatedRoute
                      ? allocatedRoute.name
                      : 'Pending',
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="rounded-2xl border border-slate-100 bg-[#f5f8f7] px-3.5 py-2.5"
                >
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
                    {item.label}
                  </p>
                  <p className="mt-0.5 truncate text-xs font-bold text-slate-950">
                    {item.value}
                  </p>
                </div>
              ))}
              {assignedDriver && (
                <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50/60 px-3.5 py-2.5 sm:col-span-2 lg:col-span-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-700">
                        Assigned{' '}
                        {assignedDriver.staffRole === 'conductor'
                          ? 'Conductor'
                          : 'Driver'}
                      </p>
                      <p className="mt-0.5 text-xs font-extrabold text-slate-950">
                        {assignedDriver.name}
                      </p>
                    </div>
                    <span className="rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                      Verified Crew
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
