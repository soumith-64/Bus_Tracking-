'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  BarChart3,
  Bus as BusIcon,
  Download,
  GraduationCap,
  MapPin,
  Megaphone,
  MessageSquare,
  Radio,
  Trash2,
  Users,
} from 'lucide-react';
import type {
  Bus,
  BusRoute,
  DriverProfile,
  GrievancePriority,
  GrievanceStatus,
  NoticeSeverity,
  StudentBusAllocation,
  UserRole,
} from '@bus-track/shared';
import {
  AppFooter,
  BusRoadLoader,
  PageTransition,
} from '@bus-track/ui';
import { useBusData } from '@/lib/busDataContext';
import { getFirebaseClient } from '@/lib/firebase';
import { PortalHeader } from '@/components/PortalHeader';
import { openPrintableExecutiveReport } from '@/lib/reportExports';
import { FleetAssignmentsSection } from './FleetAssignmentsSection';
import { FleetLiveSection } from './FleetLiveSection';
import { GrievancesSection } from './GrievancesSection';
import {
  NoticesSection,
  type NoticeChannel,
  type NoticeDispatchResult,
} from './NoticesSection';
import { ReportsSection } from './ReportsSection';
import { RoutesStopsSection } from './RoutesStopsSection';
import { StudentAllocationsSection } from './StudentAllocationsSection';
import type { AdminTabId } from './types';

const COLLEGE_NAME =
  process.env.NEXT_PUBLIC_COLLEGE_NAME || 'PSG College of Technology (PSGiTech)';
const TRANSPORT_EMAIL =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_EMAIL || 'transport@psgitech.ac.in';
const TRANSPORT_PHONE =
  process.env.NEXT_PUBLIC_TRANSPORT_OFFICE_PHONE || '+91 44 2235 8400';

interface AdminTabDef {
  id: AdminTabId;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ADMIN_TABS: AdminTabDef[] = [
  { id: 'fleet', label: 'Fleet Live', shortLabel: 'Fleet', icon: Radio },
  { id: 'routes', label: 'Routes & Stops', shortLabel: 'Routes', icon: MapPin },
  { id: 'assignments', label: 'Buses & Crew', shortLabel: 'Buses', icon: Users },
  { id: 'students', label: 'Students & Requests', shortLabel: 'Students', icon: GraduationCap },
  { id: 'grievances', label: 'Grievances', shortLabel: 'Issues', icon: MessageSquare },
  { id: 'notices', label: 'Notices', shortLabel: 'Notices', icon: Megaphone },
  { id: 'reports', label: 'Reports', shortLabel: 'Reports', icon: BarChart3 },
];

export function AdminPortal() {
  const router = useRouter();
  const {
    state,
    store,
    ready,
    firebaseConnected,
    currentUser,
    session,
    userLocation,
    signOut,
    pushToast,
  } = useBusData();
  const [activeTab, setActiveTab] = useState<AdminTabId>('fleet');

  const activeTripsCount = useMemo(
    () =>
      state.trips.filter(
        (t) => t.status === 'active' || t.status === 'delayed'
      ).length,
    [state.trips]
  );

  const pendingRequestsCount = useMemo(
    () => state.busChangeRequests.filter((r) => r.status === 'pending').length,
    [state.busChangeRequests]
  );

  const openGrievancesCount = useMemo(
    () =>
      state.grievances.filter(
        (g) => g.status === 'open' || g.status === 'in_progress'
      ).length,
    [state.grievances]
  );

  const busCodeById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const b of state.buses) {
      map[b.id] = b.code;
    }
    return map;
  }, [state.buses]);

  const adminIdentity = session?.email ?? currentUser?.email ?? 'admin@psgitech.ac.in';

  const handleLogout = () => {
    signOut();
    router.replace('/');
  };

  const handleClearAllData = () => {
    store.clearAllData();
    pushToast({
      title: 'All data cleared',
      body: 'Ready to add real routes, buses, drivers, and student allocations.',
      severity: 'info',
    });
  };

  const handleLoadPsgitechFleet = () => {
    store.seedPsgitechFleet();
    pushToast({
      title: 'PSG iTech R1–R4 Fleet Loaded',
      body: 'Loaded Gandhipuram (R1), Annur (R2), Tirupur (R3), Pollachi (R4) + student allocations.',
      severity: 'info',
    });
  };

  const handleBroadcastNotice = async (input: {
    routeId: string | null;
    severity: NoticeSeverity;
    title: string;
    message: string;
    channels: NoticeChannel[];
  }): Promise<NoticeDispatchResult | null> => {
    store.createNotice(
      {
        title: input.title,
        message: input.message,
        severity: input.severity,
        routeId: input.routeId,
      },
      {
        uid: currentUser?.uid ?? 'uid-admin',
        name: currentUser?.name ?? 'Transport Office',
      }
    );

    const routeName = input.routeId
      ? state.routes.find((r) => r.id === input.routeId)?.name ?? 'Selected route'
      : 'All Routes';

    pushToast({
      title: 'Notice sent',
      body: `Published "${input.title}" to ${routeName} (${input.channels.join(', ').toUpperCase()}).`,
      severity: input.severity,
    });

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      const fb = getFirebaseClient();
      const token = await fb?.auth.currentUser?.getIdToken().catch(() => null);
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const resp = await fetch('/api/notify', {
        method: 'POST',
        headers,
        body: JSON.stringify(input),
      });
      if (!resp.ok) return null;
      return (await resp.json()) as NoticeDispatchResult;
    } catch {
      return null;
    }
  };

  const handleDeleteNotice = (noticeId: string) => {
    store.deleteNotice(noticeId);
    pushToast({
      title: 'Notice removed',
      body: 'Notice deleted.',
      severity: 'info',
    });
  };

  const handleUpsertRoute = (route: BusRoute, summaryMessage: string) => {
    store.upsertRoute(route);
    pushToast({
      title: 'Route saved',
      body: summaryMessage,
      severity: 'info',
    });
  };

  const handleDeleteRoute = (routeId: string, routeName: string) => {
    store.deleteRoute(routeId);
    pushToast({
      title: 'Route deleted',
      body: `${routeName} removed.`,
      severity: 'info',
    });
  };

  const handleUpsertBus = (bus: Bus) => {
    store.upsertBus(bus);
    pushToast({
      title: 'Bus saved',
      body: `${bus.code} (${bus.registrationNumber}) added.`,
      severity: 'info',
    });
  };

  const handleDeleteBus = (busId: string, busCode: string) => {
    store.deleteBus(busId);
    pushToast({
      title: 'Bus removed',
      body: `${busCode} deleted.`,
      severity: 'info',
    });
  };

  const handleUpsertDriver = (driver: DriverProfile) => {
    store.upsertDriver(driver);
    pushToast({
      title: 'Driver saved',
      body: `${driver.name} saved.`,
      severity: 'info',
    });
  };

  const handleDeleteDriver = (driverId: string, driverName: string) => {
    store.deleteDriver(driverId);
    pushToast({
      title: 'Driver removed',
      body: `${driverName} deleted.`,
      severity: 'info',
    });
  };

  const handleAssignBusAndDriver = (
    routeId: string,
    busId: string | null,
    driverId: string | null
  ) => {
    store.assignBusAndDriver(routeId, busId, driverId);
    const routeName =
      state.routes.find((r) => r.id === routeId)?.name ?? 'Route';
    pushToast({
      title: 'Assignment saved',
      body: `Updated ${routeName}.`,
      severity: 'info',
    });
  };

  const handleUpdateRouteDeparture = (route: BusRoute, newStartTime: string) => {
    store.upsertRoute(route);
    pushToast({
      title: 'Timetable updated',
      body: `${route.name} departure set to ${newStartTime}.`,
      severity: 'info',
    });
  };

  const handleAllocateStudent = (
    input: Omit<StudentBusAllocation, 'allocatedAt'>
  ) => {
    store.allocateBusToStudent(input);
    pushToast({
      title: 'Bus allotted',
      body: `${input.email} allotted to route.`,
      severity: 'info',
    });
  };

  const handleBulkAllocateStudents = (
    entries: Array<Omit<StudentBusAllocation, 'allocatedAt'>>
  ) => {
    store.bulkAllocateStudents(entries);
    pushToast({
      title: 'Bulk allocation complete',
      body: `Allotted ${entries.length} student${entries.length === 1 ? '' : 's'} to route.`,
      severity: 'info',
    });
  };

  const handleUpdateGrievance = (
    grievanceId: string,
    patch: {
      status?: GrievanceStatus;
      priority?: GrievancePriority;
      escalated?: boolean;
      resolutionNote?: string;
      reviewedBy?: string;
    }
  ) => {
    store.updateGrievance(grievanceId, patch);
    pushToast({
      title: 'Grievance updated',
      body: 'Status and resolution saved.',
      severity: 'info',
    });
  };

  const handleAddGrievanceComment = (
    grievanceId: string,
    comment: { authorName: string; authorRole: UserRole; text: string }
  ) => {
    store.addGrievanceComment(grievanceId, comment);
    pushToast({
      title: 'Reply posted',
      body: 'Your response is now visible to the submitter.',
      severity: 'info',
    });
  };

  const handleRemoveAllocation = (email: string) => {
    store.removeStudentAllocation(email);
    pushToast({
      title: 'Allocation removed',
      body: `${email} unallocated.`,
      severity: 'info',
    });
  };

  const handleReviewRequest = (
    requestId: string,
    decision: 'approved' | 'rejected',
    adminNote?: string
  ) => {
    store.reviewBusChangeRequest(requestId, decision, adminIdentity, adminNote);
    pushToast({
      title: decision === 'approved' ? 'Request approved' : 'Request rejected',
      body:
        decision === 'approved'
          ? 'Student bus allocation updated.'
          : 'Request marked rejected.',
      severity: decision === 'approved' ? 'info' : 'alert',
    });
  };

  const handleTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % ADMIN_TABS.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + ADMIN_TABS.length) % ADMIN_TABS.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = ADMIN_TABS.length - 1;
    }
    if (nextIndex !== null) {
      event.preventDefault();
      const targetTab = ADMIN_TABS[nextIndex];
      if (targetTab) {
        setActiveTab(targetTab.id);
      }
    }
  };

  if (!ready) {
    return (
      <div className="flex min-h-[100svh] flex-col items-center justify-center bg-[#f5f8f7]">
        <BusRoadLoader size="lg" label="Loading Admin..." />
      </div>
    );
  }

  const hasAnyData =
    state.routes.length > 0 ||
    state.buses.length > 0 ||
    state.drivers.length > 0 ||
    state.allocations.length > 0;

  return (
    <div className="flex min-h-[100svh] flex-col bg-[#f5f8f7] pb-20 text-slate-950 md:pb-0">
      <PortalHeader
        activePortal="admin"
        statusPill={{
          label: `${activeTripsCount} live`,
          live: activeTripsCount > 0,
          title: firebaseConnected
            ? 'Connected to Hostinger MySQL (Live Sync)'
            : 'Local test mode',
        }}
        onSignOut={handleLogout}
      />

      {/* Main Operations Content Area */}
      <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">
                  Transport Office
                </p>
                {firebaseConnected && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#6c1d45]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#6c1d45]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#6c1d45]" aria-hidden="true" />
                    Hostinger MySQL Live
                  </span>
                )}
              </div>
              <h1 className="mt-2 text-3xl font-extrabold tracking-[-0.04em] text-slate-950 md:text-4xl">
                Fleet &amp; Student Allocation
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {hasAnyData && (
                <button
                  type="button"
                  data-testid="admin-download-report-btn"
                  onClick={() => {
                    openPrintableExecutiveReport({
                      routes: state.routes,
                      buses: state.buses,
                      drivers: state.drivers,
                      trips: state.trips,
                      allocations: state.allocations,
                      users: state.users,
                      grievances: state.grievances,
                      notices: state.notices,
                      attendance: state.attendance ?? [],
                    });
                    pushToast({
                      title: 'Executive Report Ready',
                      body: 'Use Print → Save as PDF, or open Reports tab for CSV/JSON exports.',
                      severity: 'info',
                    });
                  }}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-2xl bg-slate-950 px-4 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5 text-[#f2c966]" aria-hidden="true" />
                  Download Report
                </button>
              )}

              {firebaseConnected && (
                <button
                  type="button"
                  onClick={handleLoadPsgitechFleet}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl border border-[#6c1d45]/25 bg-[#6c1d45]/5 px-4 py-2 text-xs font-bold text-[#6c1d45] transition-colors hover:bg-[#6c1d45] hover:text-white"
                >
                  <BusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  Load R1–R4 Fleet
                </button>
              )}

              {hasAnyData && (
                <button
                  type="button"
                  onClick={handleClearAllData}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-700 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Clear all data
                </button>
              )}
            </div>
          </div>

          {/* Accessible Section Tabs */}
          <div
            role="tablist"
            aria-label="Transport admin sections"
            className="flex items-center gap-1.5 overflow-x-auto rounded-[22px] border border-slate-200 bg-white p-1.5 shadow-sm"
          >
            {ADMIN_TABS.map((tab, index) => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.id;
              const badgeCount =
                tab.id === 'students'
                  ? pendingRequestsCount
                  : tab.id === 'grievances'
                    ? openGrievancesCount
                    : tab.id === 'notices'
                      ? state.notices.length
                      : 0;

              return (
                <button
                  key={tab.id}
                  id={`admin-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`admin-panel-${tab.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, index)}
                  className={
                    isSelected
                      ? 'inline-flex shrink-0 items-center gap-2 rounded-2xl bg-slate-950 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors sm:text-sm'
                      : 'inline-flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 sm:text-sm'
                  }
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${isSelected ? 'text-[#f2c966]' : 'text-slate-400'}`}
                  />
                  <span>{tab.label}</span>
                  {badgeCount > 0 && (
                    <span
                      className={
                        isSelected
                          ? 'rounded-full bg-[#6c1d45] px-2 py-0.5 text-[11px] font-extrabold text-[#f2c966] tabular-eta'
                          : 'rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-extrabold text-slate-700 tabular-eta'
                      }
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <PageTransition key={activeTab} transitionKey={activeTab}>
          <div
            id={`admin-panel-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`admin-tab-${activeTab}`}
          >
            {activeTab === 'fleet' && (
              <FleetLiveSection
                buses={state.buses}
                routes={state.routes}
                drivers={state.drivers}
                trips={state.trips}
                noticesCount={state.notices.length}
                userLocation={userLocation}
                onGoToBusesTab={() => setActiveTab('assignments')}
              />
            )}

            {activeTab === 'routes' && (
              <RoutesStopsSection
                routes={state.routes}
                trips={state.trips}
                busCodeById={busCodeById}
                userLocation={userLocation}
                samples={state.studentLocationSamples ?? []}
                proposals={state.routeProposals ?? []}
                users={state.users}
                onUpsertRoute={handleUpsertRoute}
                onDeleteRoute={handleDeleteRoute}
                onProposalSaved={(proposal) => {
                  store.saveRouteProposal(proposal);
                  pushToast({
                    title: `Route ${proposal.routeCode} analyzed`,
                    body: proposal.summary,
                    severity: 'info',
                  });
                }}
                onApplyProposal={(proposalId) => {
                  const applied = store.applyRouteProposal(proposalId);
                  if (applied) {
                    pushToast({
                      title: `${applied.code} Route Map Finalized`,
                      body: `Applied optimal road-snapped route (${applied.totalDistanceKm.toFixed(1)} km) live across all portals.`,
                      severity: 'info',
                    });
                  }
                }}
              />
            )}

            {activeTab === 'assignments' && (
              <FleetAssignmentsSection
                routes={state.routes}
                buses={state.buses}
                drivers={state.drivers}
                onUpsertBus={handleUpsertBus}
                onDeleteBus={handleDeleteBus}
                onUpsertDriver={handleUpsertDriver}
                onDeleteDriver={handleDeleteDriver}
                onAssignBusAndDriver={handleAssignBusAndDriver}
                onUpdateRouteDeparture={handleUpdateRouteDeparture}
              />
            )}

            {activeTab === 'students' && (
              <StudentAllocationsSection
                routes={state.routes}
                buses={state.buses}
                allocations={state.allocations}
                busChangeRequests={state.busChangeRequests}
                registeredUsers={state.users}
                attendance={state.attendance ?? []}
                adminIdentity={adminIdentity}
                onAllocateStudent={handleAllocateStudent}
                onBulkAllocateStudents={handleBulkAllocateStudents}
                onRemoveAllocation={handleRemoveAllocation}
                onReviewRequest={handleReviewRequest}
              />
            )}

            {activeTab === 'grievances' && (
              <GrievancesSection
                grievances={state.grievances}
                routes={state.routes}
                reviewerName={currentUser?.name ?? 'Transport Admin'}
                reviewerRole="admin"
                onUpdateGrievance={handleUpdateGrievance}
                onAddComment={handleAddGrievanceComment}
              />
            )}

            {activeTab === 'notices' && (
              <NoticesSection
                routes={state.routes}
                notices={state.notices}
                onBroadcastNotice={handleBroadcastNotice}
                onDeleteNotice={handleDeleteNotice}
              />
            )}

            {activeTab === 'reports' && (
              <ReportsSection
                analytics={state.analytics}
                routes={state.routes}
                buses={state.buses}
                drivers={state.drivers}
                trips={state.trips}
                allocations={state.allocations}
                users={state.users}
                grievances={state.grievances}
                notices={state.notices}
                attendance={state.attendance ?? []}
                onExportToast={(label) =>
                  pushToast({
                    title: 'Report exported',
                    body: label,
                    severity: 'info',
                  })
                }
              />
            )}
          </div>
        </PageTransition>
      </main>

      <AppFooter
        collegeName={COLLEGE_NAME}
        privacyHref="/privacy"
        transportContact={`${TRANSPORT_EMAIL} · ${TRANSPORT_PHONE}`}
      />

      {/* Mobile Sticky Bottom Tab Bar (Horizontally Comfortable Touch Targets) */}
      <nav
        aria-label="Mobile admin navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-2.5 py-2 pb-[calc(8px+env(safe-area-inset-bottom))] backdrop-blur-xl md:hidden"
      >
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {ADMIN_TABS.map((tab) => {
            const Icon = tab.icon;
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={isSelected ? 'page' : undefined}
                onClick={() => setActiveTab(tab.id)}
                className={
                  isSelected
                    ? 'flex min-h-[48px] min-w-[68px] shrink-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl bg-slate-950 px-2.5 py-1.5 text-[11px] font-bold text-white'
                    : 'flex min-h-[48px] min-w-[68px] shrink-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-bold text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                }
              >
                <Icon
                  className={`h-4 w-4 ${isSelected ? 'text-[#f2c966]' : 'text-slate-400'}`}
                />
                <span>{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default AdminPortal;
