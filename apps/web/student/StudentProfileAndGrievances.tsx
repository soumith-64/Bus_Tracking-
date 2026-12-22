'use client';

import React, { useMemo, useState } from 'react';
import {
  Edit3,
  MessageSquare,
  Phone,
  Save,
  Send,
  User,
} from 'lucide-react';
import type {
  Bus,
  BusRoute,
  DriverProfile,
  Grievance,
  GrievanceCategory,
  GrievancePriority,
  RouteStop,
  UserProfile,
} from '@bus-track/shared';
import { StatusBadge } from '@bus-track/ui';
import { GRIEVANCE_CATEGORY_LABELS } from '@/admin/GrievancesSection';
import { formatRelativeTime } from '@/admin/types';

export interface StudentProfileAndGrievancesProps {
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

export function StudentProfileAndGrievances({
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
  const [guardianPhone, setGuardianPhone] = useState(profile?.guardianPhone ?? '');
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

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* STUDENT PROFILE & TRANSPORT PASS */}
      <section
        id="student-profile"
        className="scroll-mt-6 rounded-[26px] border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6 lg:col-span-6"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#6c1d45] text-[#f2c966]">
              <User size={19} aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-lg font-extrabold tracking-[-0.03em] text-slate-950">
                My Student Profile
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
                  placeholder="23CS042"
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
                  placeholder="Peelamedu, Coimbatore"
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
          <div className="grid gap-2.5 sm:grid-cols-2">
            {[
              { label: 'Name', value: profile?.name ?? studentName },
              { label: 'Roll Number', value: profile?.rollNumber || 'Not set' },
              { label: 'Department', value: profile?.department || 'Not set' },
              { label: 'Phone', value: profile?.phone || 'Not set' },
              { label: 'Guardian', value: profile?.guardianName || 'Not set' },
              { label: 'Guardian Phone', value: profile?.guardianPhone || 'Not set' },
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
              <div className="rounded-2xl border border-emerald-200/70 bg-emerald-50/60 px-3.5 py-2.5 sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-700">
                      Bus Crew ({assignedDriver.staffRole === 'conductor' ? 'Conductor' : 'Driver'})
                    </p>
                    <p className="mt-0.5 text-xs font-bold text-slate-950">
                      {assignedDriver.name}
                    </p>
                  </div>
                  {assignedDriver.phone && (
                    <a
                      href={`tel:${assignedDriver.phone}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-emerald-700 shadow-sm"
                    >
                      <Phone size={13} aria-hidden="true" />
                      {assignedDriver.phone}
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* COMPLAINTS & GRIEVANCES */}
      <section
        id="student-grievances"
        className="scroll-mt-6 rounded-[26px] border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6 lg:col-span-6"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700">
              <MessageSquare size={19} aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-lg font-extrabold tracking-[-0.03em] text-slate-950">
                Complaints &amp; Grievances
              </h2>
              <p className="text-xs text-slate-500">
                Report delays, safety, or bus condition directly to Admin &amp; Management
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleGrievanceSubmit} className="space-y-3">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <select
              aria-label="Complaint category"
              value={category}
              onChange={(e) => setCategory(e.target.value as GrievanceCategory)}
              className="h-10 rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-bold text-slate-900 outline-none focus:border-[#6c1d45] focus:bg-white"
            >
              {(Object.entries(GRIEVANCE_CATEGORY_LABELS) as Array<[GrievanceCategory, string]>).map(
                ([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                )
              )}
            </select>

            <select
              aria-label="Complaint priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as GrievancePriority)}
              className="h-10 rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-bold text-slate-900 outline-none focus:border-[#6c1d45] focus:bg-white"
            >
              <option value="low">Low Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
              <option value="urgent">Urgent (Escalates to Management)</option>
            </select>
          </div>

          <input
            type="text"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Brief subject (e.g. Morning bus delayed by 15 mins)"
            className="h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-[#6c1d45] focus:bg-white"
          />

          <textarea
            rows={2}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe the issue clearly..."
            className="w-full rounded-xl border border-slate-200 bg-[#f5f8f7] p-3 text-xs font-medium text-slate-950 outline-none focus:border-[#6c1d45] focus:bg-white"
          />

          <button
            type="submit"
            className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-2xl bg-[#6c1d45] px-4 text-xs font-extrabold text-white shadow-lg shadow-[#6c1d45]/20 hover:bg-[#581637]"
          >
            <Send size={14} aria-hidden="true" />
            <span>Submit Grievance</span>
          </button>
        </form>

        {myGrievances.length > 0 && (
          <div className="mt-5 space-y-2.5 border-t border-slate-100 pt-4">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
              My Submitted Grievances ({myGrievances.length})
            </h3>
            {myGrievances.map((g) => (
              <div
                key={g.id}
                className="rounded-2xl border border-slate-200/80 bg-[#f5f8f7] p-3.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-[#6c1d45] tabular-eta">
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
                </div>
                <p className="mt-1 font-bold text-slate-950">{g.subject}</p>
                <p className="mt-0.5 text-[11px] text-slate-600">{g.description}</p>
                {g.resolutionNote && (
                  <p className="mt-2 rounded-xl bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800">
                    Resolution: {g.resolutionNote}
                  </p>
                )}
                {g.comments.map((c) => (
                  <div
                    key={c.id}
                    className="mt-1.5 rounded-xl bg-white px-2.5 py-1.5 text-[11px]"
                  >
                    <strong>{c.authorName}</strong> ({c.authorRole}): {c.text}{' '}
                    <span className="text-slate-400">· {formatRelativeTime(c.createdAt)}</span>
                  </div>
                ))}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const txt = (replyDrafts[g.id] ?? '').trim();
                    if (!txt) return;
                    onReplyGrievance(g.id, txt);
                    setReplyDrafts((prev) => ({ ...prev, [g.id]: '' }));
                  }}
                  className="mt-2 flex gap-1.5"
                >
                  <input
                    type="text"
                    value={replyDrafts[g.id] ?? ''}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({ ...prev, [g.id]: e.target.value }))
                    }
                    placeholder="Add follow-up..."
                    className="h-8 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-slate-950 px-2.5 text-[11px] font-bold text-white"
                  >
                    Send
                  </button>
                </form>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
