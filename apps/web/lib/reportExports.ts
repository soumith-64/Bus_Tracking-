import type {
  Bus,
  BusAttendanceRecord,
  BusRoute,
  DriverProfile,
  Grievance,
  Notice,
  StudentBusAllocation,
  Trip,
  UserProfile,
} from '@bus-track/shared';

function getDateStamp(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  return /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface TransportReportBundle {
  routes: BusRoute[];
  buses: Bus[];
  drivers: DriverProfile[];
  trips: Trip[];
  allocations: StudentBusAllocation[];
  users: UserProfile[];
  grievances: Grievance[];
  notices: Notice[];
  attendance?: BusAttendanceRecord[];
}

export function downloadFleetRoutesCsv(data: TransportReportBundle): void {
  const rows: Array<Array<string | number>> = [
    [
      'Route Code',
      'Route Name',
      'Shift',
      'Departure',
      'Stops',
      'Distance (km)',
      'Bus Code',
      'Registration',
      'Capacity',
      'Driver / Crew Name',
      'Allocated Students',
      'Occupancy %',
      'Live Trip Status',
      'Live Speed (km/h)',
      'Delay (min)',
    ],
  ];

  for (const route of data.routes) {
    const bus = data.buses.find(
      (b) => b.id === route.assignedBusId || b.assignedRouteId === route.id
    );
    const driver = data.drivers.find(
      (d) => d.id === (route.assignedDriverId ?? bus?.assignedDriverId)
    );
    const trip = data.trips.find((t) => t.routeId === route.id);
    const studentCount = data.allocations.filter(
      (a) => a.routeId === route.id
    ).length;
    const capacity = bus?.capacity ?? 0;
    const occupancy =
      capacity > 0 ? Math.min(100, Math.round((studentCount / capacity) * 100)) : 0;

    rows.push([
      route.code,
      route.name,
      route.direction === 'from_college' ? 'Evening Return' : 'Morning Campus',
      route.startTime,
      route.stops.length,
      route.totalDistanceKm.toFixed(1),
      bus?.code ?? 'Unassigned',
      bus?.registrationNumber ?? '-',
      capacity,
      // Strict privacy rule: Name ONLY, never driver phone or email
      driver?.name ?? 'Unassigned',
      studentCount,
      `${occupancy}%`,
      trip?.status ?? 'idle',
      trip?.currentLocation ? Math.round(trip.currentLocation.speedKmh) : 0,
      trip?.activeDelayMinutes ?? 0,
    ]);
  }

  const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
  triggerFileDownload(
    `psgitech-fleet-routes-${getDateStamp()}.csv`,
    csv,
    'text/csv;charset=utf-8;'
  );
}

export function downloadStudentAllocationsCsv(data: TransportReportBundle): void {
  const rows: Array<Array<string | number>> = [
    [
      'Student Name',
      'College Email',
      'Roll Number',
      'Department',
      'Bus Code',
      'Route',
      'Boarding Stop',
      'Scheduled Time',
      'Allocated By',
    ],
  ];

  for (const alloc of data.allocations) {
    const user = data.users.find(
      (u) => u.email?.toLowerCase() === alloc.email.toLowerCase()
    );
    const route = data.routes.find((r) => r.id === alloc.routeId);
    const bus = data.buses.find(
      (b) => b.id === alloc.busId || b.id === route?.assignedBusId
    );
    const stop = route?.stops.find((s) => s.stopId === alloc.stopId);

    rows.push([
      user?.name || alloc.studentName,
      alloc.email,
      user?.rollNumber || '-',
      user?.department || '-',
      bus?.code ?? '-',
      route ? `${route.code} - ${route.name}` : alloc.routeId,
      stop?.name ?? '-',
      stop?.scheduledTime ?? route?.startTime ?? '-',
      alloc.allocatedBy,
    ]);
  }

  const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
  triggerFileDownload(
    `psgitech-student-allocations-${getDateStamp()}.csv`,
    csv,
    'text/csv;charset=utf-8;'
  );
}

export function downloadBusAttendanceCsv(data: TransportReportBundle): void {
  const rows: Array<Array<string | number>> = [
    [
      'Date',
      'Shift',
      'Student Name',
      'College Email',
      'Bus Code',
      'Boarding Stop',
      'Current Status',
      'Boarded At',
      'Left Bus At',
    ],
  ];

  for (const att of data.attendance ?? []) {
    rows.push([
      att.dateIso,
      att.shift === 'evening' ? 'Evening Return' : 'Morning Campus',
      att.studentName,
      att.studentEmail,
      att.busCode,
      att.stopName ?? '-',
      att.status === 'in_bus' ? 'In Bus' : 'Left Bus',
      new Date(att.boardedAt).toLocaleTimeString(),
      att.leftAt ? new Date(att.leftAt).toLocaleTimeString() : '-',
    ]);
  }

  const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
  triggerFileDownload(
    `psgitech-bus-attendance-${getDateStamp()}.csv`,
    csv,
    'text/csv;charset=utf-8;'
  );
}

export function downloadGrievancesCsv(data: TransportReportBundle): void {
  const rows: Array<Array<string | number>> = [
    [
      'Ticket No',
      'Submitted Date',
      'Submitted By',
      'Role',
      'Category',
      'Priority',
      'Status',
      'Escalated',
      'Bus',
      'Subject',
      'Resolution Note',
    ],
  ];

  for (const g of data.grievances) {
    rows.push([
      g.ticketNo,
      new Date(g.createdAt).toLocaleString(),
      g.submittedByName,
      g.submittedByRole,
      g.category,
      g.priority,
      g.status,
      g.escalated ? 'Yes' : 'No',
      g.busCode ?? '-',
      g.subject,
      g.resolutionNote || '-',
    ]);
  }

  const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
  triggerFileDownload(
    `psgitech-grievances-${getDateStamp()}.csv`,
    csv,
    'text/csv;charset=utf-8;'
  );
}

export function downloadNoticesAndDelaysCsv(data: TransportReportBundle): void {
  const rows: Array<Array<string | number>> = [
    ['Timestamp', 'Type', 'Route', 'Severity / Reason', 'Delay (min)', 'Title / Note'],
  ];

  for (const notice of data.notices) {
    const route = notice.routeId
      ? data.routes.find((r) => r.id === notice.routeId)?.code ?? notice.routeId
      : 'All Routes';
    rows.push([
      new Date(notice.createdAt).toLocaleString(),
      'Notice',
      route,
      notice.severity,
      0,
      `${notice.title}: ${notice.message}`,
    ]);
  }

  for (const trip of data.trips) {
    const route =
      data.routes.find((r) => r.id === trip.routeId)?.code ?? trip.routeId;
    for (const report of trip.delayReports) {
      rows.push([
        new Date(report.createdAt).toLocaleString(),
        'Delay Report',
        route,
        report.reason,
        report.delayMinutes,
        report.note || `Reported ${report.delayMinutes} min delay`,
      ]);
    }
  }

  const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
  triggerFileDownload(
    `psgitech-notices-delays-${getDateStamp()}.csv`,
    csv,
    'text/csv;charset=utf-8;'
  );
}

export function downloadTransportBackupJson(data: TransportReportBundle): void {
  // Privacy-safe snapshot: strips driver phone & email
  const sanitized = {
    exportedAt: new Date().toISOString(),
    institution: 'PSG Institute of Technology and Applied Research (PSG iTech)',
    summary: {
      routes: data.routes.length,
      buses: data.buses.length,
      activeTrips: data.trips.filter(
        (t) => t.status === 'active' || t.status === 'delayed'
      ).length,
      allocatedStudents: data.allocations.length,
      grievances: data.grievances.length,
      notices: data.notices.length,
    },
    routes: data.routes,
    buses: data.buses,
    drivers: data.drivers.map((d) => ({
      id: d.id,
      name: d.name,
      staffRole: d.staffRole ?? 'driver',
      assignedBusId: d.assignedBusId,
      assignedRouteId: d.assignedRouteId,
      active: d.active,
    })),
    allocations: data.allocations,
    grievances: data.grievances,
    notices: data.notices,
  };

  triggerFileDownload(
    `psgitech-transport-backup-${getDateStamp()}.json`,
    JSON.stringify(sanitized, null, 2),
    'application/json;charset=utf-8;'
  );
}

/**
 * Opens an official printable PDF report formatted for PSG iTech Transport Office
 * & Management review (browser Print -> Save as PDF).
 */
export function openPrintableExecutiveReport(data: TransportReportBundle): void {
  const win = window.open('', '_blank', 'width=960,height=780');
  if (!win) return;

  const totalCapacity = data.buses.reduce((s, b) => s + b.capacity, 0);
  const activeTrips = data.trips.filter(
    (t) => t.status === 'active' || t.status === 'delayed'
  ).length;
  const delayedTrips = data.trips.filter(
    (t) => t.status === 'delayed' || t.activeDelayMinutes > 0
  ).length;
  const utilization =
    totalCapacity > 0
      ? Math.min(100, Math.round((data.allocations.length / totalCapacity) * 100))
      : 0;
  const resolvedGrievances = data.grievances.filter(
    (g) => g.status === 'resolved' || g.status === 'closed'
  ).length;

  const routeRows = data.routes
    .map((route) => {
      const bus = data.buses.find(
        (b) => b.id === route.assignedBusId || b.assignedRouteId === route.id
      );
      const driver = data.drivers.find(
        (d) => d.id === (route.assignedDriverId ?? bus?.assignedDriverId)
      );
      const trip = data.trips.find((t) => t.routeId === route.id);
      const count = data.allocations.filter((a) => a.routeId === route.id).length;
      return `
        <tr>
          <td><strong>${escapeHtml(route.code)}</strong></td>
          <td>${escapeHtml(route.name)}</td>
          <td>${escapeHtml(bus?.code ?? 'Unassigned')} (${escapeHtml(bus?.registrationNumber ?? '-')})</td>
          <td>${escapeHtml(driver?.name ?? 'Unassigned')}</td>
          <td>${route.stops.length} stops · ${route.totalDistanceKm.toFixed(1)} km</td>
          <td>${count} / ${bus?.capacity ?? 0}</td>
          <td><span class="pill ${trip?.status === 'delayed' ? 'amber' : trip?.status === 'active' ? 'green' : ''}">${escapeHtml(trip?.status ?? 'idle')}</span></td>
        </tr>`;
    })
    .join('');

  const studentRows = data.allocations
    .map((a) => {
      const route = data.routes.find((r) => r.id === a.routeId);
      const bus = data.buses.find(
        (b) => b.id === a.busId || b.id === route?.assignedBusId
      );
      const stop = route?.stops.find((s) => s.stopId === a.stopId);
      return `
        <tr>
          <td><strong>${escapeHtml(a.studentName)}</strong></td>
          <td>${escapeHtml(a.email)}</td>
          <td>${escapeHtml(bus?.code ?? '-')}</td>
          <td>${escapeHtml(route ? `${route.code} · ${route.name}` : a.routeId)}</td>
          <td>${escapeHtml(stop?.name ?? '-')}</td>
        </tr>`;
    })
    .join('');

  win.document.write(`
    <!doctype html>
    <html>
      <head>
        <title>PSG iTech Transport Operations Report — ${getDateStamp()}</title>
        <style>
          * { box-sizing: border-box; }
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 0; padding: 32px; background: #fff; }
          .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #6c1d45; padding-bottom: 16px; margin-bottom: 24px; }
          .brand { font-size: 11px; font-weight: 800; letter-spacing: 0.16em; text-transform: uppercase; color: #6c1d45; }
          h1 { margin: 6px 0 2px; font-size: 24px; letter-spacing: -0.03em; }
          .meta { font-size: 12px; color: #64748b; text-align: right; }
          .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 24px; }
          .kpi { border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px; background: #f8fafc; }
          .kpi-label { font-size: 11px; font-weight: 700; text-transform: uppercase; color: #64748b; }
          .kpi-val { font-size: 24px; font-weight: 800; margin-top: 4px; color: #0f172a; }
          h2 { font-size: 15px; margin: 24px 0 10px; color: #6c1d45; text-transform: uppercase; letter-spacing: 0.08em; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 16px; }
          th, td { text-align: left; padding: 9px 10px; border-bottom: 1px solid #e2e8f0; }
          th { background: #f1f5f9; font-weight: 700; color: #334155; font-size: 11px; text-transform: uppercase; }
          .pill { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; background: #f1f5f9; color: #334155; text-transform: capitalize; }
          .pill.green { background: #dcfce7; color: #166534; }
          .pill.amber { background: #fef3c7; color: #92400e; }
          .footer { margin-top: 32px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
          @media print { body { padding: 16px; } }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="brand">PSG Institute of Technology and Applied Research</div>
            <h1>Smart College Bus Tracking — Operations Report</h1>
          </div>
          <div class="meta">
            Generated: ${escapeHtml(new Date().toLocaleString())}<br/>
            Storage: Hostinger MySQL (Live)
          </div>
        </div>

        <div class="kpis">
          <div class="kpi"><div class="kpi-label">Active / Total Buses</div><div class="kpi-val">${activeTrips} / ${data.buses.length}</div></div>
          <div class="kpi"><div class="kpi-label">Allocated Students</div><div class="kpi-val">${data.allocations.length} (${utilization}%)</div></div>
          <div class="kpi"><div class="kpi-label">Delayed Trips</div><div class="kpi-val">${delayedTrips}</div></div>
          <div class="kpi"><div class="kpi-label">Grievances Resolved</div><div class="kpi-val">${resolvedGrievances} / ${data.grievances.length}</div></div>
        </div>

        <h2>Fleet &amp; Route Summary</h2>
        <table>
          <thead>
            <tr><th>Code</th><th>Route</th><th>Bus</th><th>Driver</th><th>Corridor</th><th>Occupancy</th><th>Status</th></tr>
          </thead>
          <tbody>${routeRows || '<tr><td colspan="7">No routes recorded.</td></tr>'}</tbody>
        </table>

        <h2>Student Bus Allocations (${data.allocations.length})</h2>
        <table>
          <thead>
            <tr><th>Student</th><th>College Email</th><th>Bus</th><th>Route</th><th>Boarding Stop</th></tr>
          </thead>
          <tbody>${studentRows || '<tr><td colspan="5">No student allocations recorded.</td></tr>'}</tbody>
        </table>

        <div class="footer">
          <span>PSGiTech BusTracking · Transport Office Official Export</span>
          <span>Driver personal contacts redacted per campus privacy policy</span>
        </div>
        <script>window.onload = function(){ window.print(); };</script>
      </body>
    </html>
  `);
  win.document.close();
}
