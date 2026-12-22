'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Bell,
  BusFront,
  Edit3,
  Languages,
  LogOut,
  MapPin,
  MessageSquare,
  Navigation,
  Save,
  Share2,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import type {
  Bus,
  BusRoute,
  DriverProfile,
  RouteStop,
  UserProfile,
} from '@bus-track/shared';
import { InstallAppButton } from '@bus-track/ui';

export interface StudentProfileDrawerProps {
  open: boolean;
  onClose: () => void;
  studentEmail: string;
  studentName: string;
  studentInitials: string;
  profile: UserProfile | null;
  allocatedBus: Bus | null;
  allocatedRoute: BusRoute | null;
  selectedStop: RouteStop | null;
  assignedDriver: DriverProfile | null;
  locale: 'en' | 'ta';
  followBus: boolean;
  onToggleLocale: () => void;
  onToggleFollowBus: () => void;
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
  onJumpToSection?: (section: 'stops' | 'alerts' | 'share' | 'grievances') => void;
  onSignOut: () => void;
}

export function StudentProfileDrawer({
  open,
  onClose,
  studentEmail,
  studentName,
  studentInitials,
  profile,
  allocatedBus,
  allocatedRoute,
  selectedStop,
  assignedDriver,
  locale,
  followBus,
  onToggleLocale,
  onToggleFollowBus,
  onSaveProfile,
  onJumpToSection,
  onSignOut,
}: StudentProfileDrawerProps) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(profile?.name ?? studentName);
  const [rollNumber, setRollNumber] = useState(profile?.rollNumber ?? '');
  const [department, setDepartment] = useState(profile?.department ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [guardianName, setGuardianName] = useState(profile?.guardianName ?? '');
  const [guardianPhone, setGuardianPhone] = useState(profile?.guardianPhone ?? '');
  const [bloodGroup, setBloodGroup] = useState(profile?.bloodGroup ?? '');
  const [address, setAddress] = useState(profile?.address ?? '');

  useEffect(() => {
    setName(profile?.name ?? studentName);
    setRollNumber(profile?.rollNumber ?? '');
    setDepartment(profile?.department ?? '');
    setPhone(profile?.phone ?? '');
    setGuardianName(profile?.guardianName ?? '');
    setGuardianPhone(profile?.guardianPhone ?? '');
    setBloodGroup(profile?.bloodGroup ?? '');
    setAddress(profile?.address ?? '');
  }, [profile, studentName, open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveProfile({
      name: name.trim() || studentName,
      rollNumber: rollNumber.trim(),
      department: department.trim(),
      phone: phone.trim(),
      guardianName: guardianName.trim(),
      guardianPhone: guardianPhone.trim(),
      bloodGroup: bloodGroup.trim(),
      address: address.trim(),
    });
    setEditing(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Student Profile & Account Menu"
      data-testid="student-profile-drawer"
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col overflow-y-auto bg-white text-slate-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Banner */}
        <div className="bg-slate-950 p-6 text-white">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[#6c1d45] text-lg font-extrabold text-[#f2c966] shadow-lg">
                {studentInitials}
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#f2c966]">
                  PSG iTech Student Pass
                </p>
                <h2 className="mt-0.5 truncate text-xl font-extrabold tracking-[-0.02em] text-white">
                  {profile?.name ?? studentName}
                </h2>
                <p className="truncate text-xs text-slate-300">{studentEmail}</p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Close profile panel"
              onClick={onClose}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white transition-colors hover:bg-white/20"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          {/* Transport Pass Summary */}
          <div className="mt-5 grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-white/10 px-3.5 py-2.5">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-300">
                Assigned Bus
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 truncate text-sm font-extrabold text-white">
                <BusFront size={14} className="shrink-0 text-[#f2c966]" aria-hidden="true" />
                {allocatedBus ? allocatedBus.code : 'Pending'}
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 px-3.5 py-2.5">
              <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-300">
                Boarding Stop
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 truncate text-sm font-extrabold text-white">
                <MapPin size={14} className="shrink-0 text-emerald-400" aria-hidden="true" />
                {selectedStop?.name ?? (allocatedRoute ? allocatedRoute.name : 'Pending')}
              </p>
            </div>
          </div>

          {assignedDriver && (
            <div className="mt-2.5 flex items-center justify-between rounded-2xl bg-white/5 px-3.5 py-2 text-xs">
              <span className="text-slate-300">
                {assignedDriver.staffRole === 'conductor' ? 'Conductor' : 'Driver'}
              </span>
              <span className="font-bold text-white">{assignedDriver.name}</span>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 p-5 sm:p-6">
          {/* Editable Profile Details */}
          <section>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-950">
                <User size={15} className="text-[#6c1d45]" aria-hidden="true" />
                Student Details
              </h3>
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-bold text-slate-800 hover:bg-slate-100"
              >
                <Edit3 size={13} aria-hidden="true" />
                {editing ? 'Cancel' : 'Edit'}
              </button>
            </div>

            {editing ? (
              <form onSubmit={handleSave} className="space-y-3">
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
                      placeholder="CSE / ECE"
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-semibold text-slate-950 outline-none focus:border-emerald-600 focus:bg-white"
                    />
                  </label>
                  <label className="block text-xs font-bold text-slate-700">
                    Mobile Phone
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
                    Area / Address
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
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-xs font-extrabold text-white hover:bg-emerald-700"
                >
                  <Save size={14} aria-hidden="true" />
                  Save Profile Changes
                </button>
              </form>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { label: 'Roll No', value: profile?.rollNumber || 'Not set' },
                  { label: 'Department', value: profile?.department || 'Not set' },
                  { label: 'Phone', value: profile?.phone || 'Not set' },
                  { label: 'Blood Group', value: profile?.bloodGroup || 'Not set' },
                  { label: 'Guardian', value: profile?.guardianName || 'Not set' },
                  { label: 'Area', value: profile?.address || 'Not set' },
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
              </div>
            )}
          </section>

          {/* Quick Controls */}
          <section className="space-y-2.5 border-t border-slate-100 pt-5">
            <h3 className="text-xs font-bold uppercase tracking-[0.14em] text-slate-400">
              Quick Actions &amp; Preferences
            </h3>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onToggleLocale}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-[#f5f8f7] px-3 text-xs font-bold text-slate-900 hover:bg-slate-100"
              >
                <Languages size={15} className="text-[#6c1d45]" aria-hidden="true" />
                <span>{locale === 'ta' ? 'Switch to English' : 'தமிழ் (Tamil)'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleFollowBus}
                className={`flex min-h-[44px] items-center justify-center gap-2 rounded-2xl px-3 text-xs font-bold transition-colors ${
                  followBus
                    ? 'bg-[#6c1d45] text-white'
                    : 'border border-slate-200 bg-[#f5f8f7] text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Navigation size={15} aria-hidden="true" />
                <span>{followBus ? 'Following Bus' : 'Follow Bus'}</span>
              </button>
            </div>

            {onJumpToSection && allocatedRoute && (
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onJumpToSection('alerts');
                  }}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  <Bell size={14} className="text-[#6c1d45]" aria-hidden="true" />
                  Alerts
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onJumpToSection('share');
                  }}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  <Share2 size={14} className="text-emerald-700" aria-hidden="true" />
                  Parent
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onJumpToSection('grievances');
                  }}
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800 hover:bg-slate-50"
                >
                  <MessageSquare size={14} className="text-amber-700" aria-hidden="true" />
                  Issues
                </button>
              </div>
            )}

            <div className="pt-1">
              <InstallAppButton className="min-h-[44px] w-full justify-center rounded-2xl" />
            </div>

            <Link
              href="/privacy"
              onClick={onClose}
              className="flex min-h-[42px] items-center justify-center gap-2 rounded-2xl bg-emerald-50 px-4 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
            >
              <ShieldCheck size={15} aria-hidden="true" />
              Privacy &amp; 7-Day GPS Retention Policy
            </Link>
          </section>
        </div>

        {/* Footer Sign Out */}
        <div className="border-t border-slate-100 p-5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onSignOut();
            }}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-rose-50 px-4 text-xs font-extrabold text-rose-700 ring-1 ring-rose-200 transition-colors hover:bg-rose-600 hover:text-white"
          >
            <LogOut size={15} aria-hidden="true" />
            Sign Out ({studentEmail})
          </button>
        </div>
      </div>
    </div>
  );
}
