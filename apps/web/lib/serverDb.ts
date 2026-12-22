import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mysql, { type Pool, type PoolConnection, type RowDataPacket } from 'mysql2/promise';
import {
  createDemoStore,
  createEmptyAppState,
  createPsgitechInitialState,
  DEFAULT_NOTIFICATION_PREFERENCES,
  isPsgCollegeEmail,
  normalizeInviteCode,
  type Bus,
  type BusRoute,
  type DelayReportInput,
  type DemoStoreState,
  type DriverProfile,
  type GrievanceCategory,
  type GrievancePriority,
  type GrievanceStatus,
  type NoticeCreateInput,
  type OptimizedRouteProposal,
  type PushLocationInput,
  type StudentBusAllocation,
  type StudentPreferencesInput,
  type UserProfile,
  type UserRole,
} from '@bus-track/shared';

const DB_FILENAME = 'psgitech-bus-db.json';
const MYSQL_STATE_ROW_ID = 'psgitech-main';

let cachedDbPath: string | null = null;
let cachedFileState: DemoStoreState | null = null;
let cachedFileMtimeMs = -1;

let mysqlPool: Pool | null = null;
let mysqlSchemaReady = false;

export function isMysqlConfigured(): boolean {
  return Boolean(
    process.env.DATABASE_URL ||
      (process.env.MYSQL_DATABASE && process.env.MYSQL_USER)
  );
}

function getMysqlPool(): Pool | null {
  if (!isMysqlConfigured()) return null;
  if (mysqlPool) return mysqlPool;

  if (process.env.DATABASE_URL) {
    mysqlPool = mysql.createPool(process.env.DATABASE_URL);
  } else if (process.env.MYSQL_DATABASE && process.env.MYSQL_USER) {
    mysqlPool = mysql.createPool({
      host: process.env.MYSQL_HOST || '127.0.0.1',
      port: Number(process.env.MYSQL_PORT || '3306'),
      user: process.env.MYSQL_USER,
      password: process.env.MYSQL_PASSWORD || '',
      database: process.env.MYSQL_DATABASE,
      waitForConnections: true,
      connectionLimit: 5,
      queueLimit: 0,
    });
  }

  return mysqlPool;
}

async function ensureMysqlSchema(pool: Pool): Promise<void> {
  if (mysqlSchemaReady) return;

  const statements = [
    `CREATE TABLE IF NOT EXISTS bus_app_state (
      id VARCHAR(64) PRIMARY KEY,
      state_json LONGTEXT NOT NULL,
      updated_at BIGINT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS bus_users (
      uid VARCHAR(128) PRIMARY KEY,
      email VARCHAR(254) NOT NULL,
      name VARCHAR(120) NOT NULL,
      role VARCHAR(32) NOT NULL,
      phone VARCHAR(32) NULL,
      roll_number VARCHAR(64) NULL,
      department VARCHAR(80) NULL,
      guardian_name VARCHAR(120) NULL,
      guardian_phone VARCHAR(32) NULL,
      blood_group VARCHAR(16) NULL,
      address VARCHAR(255) NULL,
      route_id VARCHAR(64) NULL,
      stop_id VARCHAR(64) NULL,
      updated_at BIGINT NOT NULL,
      INDEX idx_bus_users_email (email)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS bus_buses (
      id VARCHAR(64) PRIMARY KEY,
      code VARCHAR(32) NOT NULL,
      registration_number VARCHAR(32) NOT NULL,
      capacity INT NOT NULL,
      model VARCHAR(80) NOT NULL,
      assigned_route_id VARCHAR(64) NULL,
      assigned_driver_id VARCHAR(128) NULL,
      active TINYINT(1) NOT NULL DEFAULT 1
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS bus_routes (
      id VARCHAR(64) PRIMARY KEY,
      code VARCHAR(32) NOT NULL,
      name VARCHAR(120) NOT NULL,
      direction VARCHAR(32) NOT NULL,
      start_time VARCHAR(16) NOT NULL,
      total_distance_km DOUBLE NOT NULL DEFAULT 0,
      stops_count INT NOT NULL DEFAULT 0,
      assigned_bus_id VARCHAR(64) NULL,
      assigned_driver_id VARCHAR(128) NULL,
      active TINYINT(1) NOT NULL DEFAULT 1
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS bus_drivers (
      id VARCHAR(64) PRIMARY KEY,
      uid VARCHAR(128) NOT NULL,
      name VARCHAR(120) NOT NULL,
      email VARCHAR(254) NOT NULL,
      phone VARCHAR(32) NOT NULL,
      staff_role VARCHAR(32) NOT NULL DEFAULT 'driver',
      assigned_bus_id VARCHAR(64) NULL,
      assigned_route_id VARCHAR(64) NULL,
      active TINYINT(1) NOT NULL DEFAULT 1,
      INDEX idx_bus_drivers_email (email)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS bus_allocations (
      email VARCHAR(254) PRIMARY KEY,
      student_name VARCHAR(120) NOT NULL,
      bus_id VARCHAR(64) NOT NULL,
      route_id VARCHAR(64) NOT NULL,
      stop_id VARCHAR(64) NULL,
      allocated_by VARCHAR(128) NOT NULL,
      allocated_at BIGINT NOT NULL,
      INDEX idx_bus_alloc_route (route_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS bus_trips (
      id VARCHAR(64) PRIMARY KEY,
      route_id VARCHAR(64) NOT NULL,
      bus_id VARCHAR(64) NOT NULL,
      driver_id VARCHAR(128) NOT NULL,
      status VARCHAR(32) NOT NULL,
      lat DOUBLE NULL,
      lng DOUBLE NULL,
      speed_kmh DOUBLE NULL,
      sharing_location TINYINT(1) NOT NULL DEFAULT 0,
      updated_at BIGINT NOT NULL,
      INDEX idx_bus_trips_route (route_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS bus_grievances (
      id VARCHAR(64) PRIMARY KEY,
      ticket_no VARCHAR(32) NOT NULL,
      submitted_by_email VARCHAR(254) NOT NULL,
      submitted_by_name VARCHAR(120) NOT NULL,
      submitted_by_role VARCHAR(32) NOT NULL,
      route_id VARCHAR(64) NULL,
      bus_code VARCHAR(32) NULL,
      category VARCHAR(32) NOT NULL,
      priority VARCHAR(16) NOT NULL,
      status VARCHAR(24) NOT NULL,
      escalated TINYINT(1) NOT NULL DEFAULT 0,
      subject VARCHAR(160) NOT NULL,
      resolution_note TEXT NULL,
      updated_at BIGINT NOT NULL,
      INDEX idx_bus_grv_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS bus_change_requests (
      id VARCHAR(64) PRIMARY KEY,
      student_email VARCHAR(254) NOT NULL,
      student_name VARCHAR(120) NOT NULL,
      from_route_id VARCHAR(64) NULL,
      requested_route_id VARCHAR(64) NOT NULL,
      travel_date VARCHAR(32) NOT NULL,
      reason VARCHAR(300) NOT NULL,
      status VARCHAR(24) NOT NULL,
      created_at BIGINT NOT NULL,
      INDEX idx_bus_req_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS bus_notices (
      id VARCHAR(64) PRIMARY KEY,
      title VARCHAR(160) NOT NULL,
      message TEXT NOT NULL,
      severity VARCHAR(24) NOT NULL,
      route_id VARCHAR(64) NULL,
      created_by_name VARCHAR(120) NOT NULL,
      created_at BIGINT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS bus_parent_links (
      code VARCHAR(32) PRIMARY KEY,
      student_uid VARCHAR(128) NOT NULL,
      student_name VARCHAR(120) NOT NULL,
      route_id VARCHAR(64) NOT NULL,
      stop_id VARCHAR(64) NOT NULL,
      active TINYINT(1) NOT NULL DEFAULT 1,
      expires_at BIGINT NOT NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS bus_location_samples (
      id VARCHAR(64) PRIMARY KEY,
      student_email VARCHAR(254) NOT NULL,
      route_id VARCHAR(64) NOT NULL,
      stop_id VARCHAR(64) NULL,
      lat DOUBLE NOT NULL,
      lng DOUBLE NOT NULL,
      accuracy_m INT NOT NULL,
      ts BIGINT NOT NULL,
      expire_at BIGINT NOT NULL,
      INDEX idx_bus_samples_route (route_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE IF NOT EXISTS bus_attendance (
      id VARCHAR(64) PRIMARY KEY,
      student_email VARCHAR(254) NOT NULL,
      student_name VARCHAR(120) NOT NULL,
      bus_code VARCHAR(32) NOT NULL,
      route_id VARCHAR(64) NOT NULL,
      stop_name VARCHAR(120) NULL,
      shift VARCHAR(16) NOT NULL,
      date_iso VARCHAR(16) NOT NULL,
      status VARCHAR(16) NOT NULL,
      boarded_at BIGINT NOT NULL,
      left_at BIGINT NULL,
      updated_at BIGINT NOT NULL,
      INDEX idx_bus_att_date (date_iso),
      INDEX idx_bus_att_route (route_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  ];

  for (const sql of statements) {
    await pool.query(sql);
  }

  mysqlSchemaReady = true;
  console.log('[serverDb] Connected to Hostinger MySQL (all relational tables ready)');
}

/**
 * Mirrors the committed state into normalized relational MySQL tables so
 * all data is cleanly inspectable, queryable, and exportable in Hostinger phpMyAdmin.
 */
async function syncNormalizedMysqlTables(
  conn: PoolConnection,
  state: DemoStoreState
): Promise<void> {
  await conn.query('DELETE FROM bus_users');
  for (const u of state.users) {
    await conn.query(
      `INSERT INTO bus_users
        (uid, email, name, role, phone, roll_number, department, guardian_name, guardian_phone, blood_group, address, route_id, stop_id, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        u.uid,
        u.email ?? '',
        u.name,
        u.role,
        u.phone ?? null,
        u.rollNumber ?? null,
        u.department ?? null,
        u.guardianName ?? null,
        u.guardianPhone ?? null,
        u.bloodGroup ?? null,
        u.address ?? null,
        u.routeId ?? null,
        u.stopId ?? null,
        state.updatedAt,
      ]
    );
  }

  await conn.query('DELETE FROM bus_buses');
  for (const b of state.buses) {
    await conn.query(
      `INSERT INTO bus_buses
        (id, code, registration_number, capacity, model, assigned_route_id, assigned_driver_id, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        b.id,
        b.code,
        b.registrationNumber,
        b.capacity,
        b.model,
        b.assignedRouteId ?? null,
        b.assignedDriverId ?? null,
        b.active ? 1 : 0,
      ]
    );
  }

  await conn.query('DELETE FROM bus_routes');
  for (const r of state.routes) {
    await conn.query(
      `INSERT INTO bus_routes
        (id, code, name, direction, start_time, total_distance_km, stops_count, assigned_bus_id, assigned_driver_id, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        r.id,
        r.code,
        r.name,
        r.direction,
        r.startTime,
        r.totalDistanceKm,
        r.stops.length,
        r.assignedBusId ?? null,
        r.assignedDriverId ?? null,
        r.active ? 1 : 0,
      ]
    );
  }

  await conn.query('DELETE FROM bus_drivers');
  for (const d of state.drivers) {
    await conn.query(
      `INSERT INTO bus_drivers
        (id, uid, name, email, phone, staff_role, assigned_bus_id, assigned_route_id, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        d.id,
        d.uid,
        d.name,
        d.email,
        d.phone,
        d.staffRole ?? 'driver',
        d.assignedBusId ?? null,
        d.assignedRouteId ?? null,
        d.active ? 1 : 0,
      ]
    );
  }

  await conn.query('DELETE FROM bus_allocations');
  for (const a of state.allocations) {
    await conn.query(
      `INSERT INTO bus_allocations
        (email, student_name, bus_id, route_id, stop_id, allocated_by, allocated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        a.email.toLowerCase(),
        a.studentName,
        a.busId,
        a.routeId,
        a.stopId ?? null,
        a.allocatedBy,
        a.allocatedAt,
      ]
    );
  }

  await conn.query('DELETE FROM bus_trips');
  for (const t of state.trips) {
    await conn.query(
      `INSERT INTO bus_trips
        (id, route_id, bus_id, driver_id, status, lat, lng, speed_kmh, sharing_location, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        t.id,
        t.routeId,
        t.busId,
        t.driverId,
        t.status,
        t.currentLocation?.lat ?? null,
        t.currentLocation?.lng ?? null,
        t.currentLocation?.speedKmh ?? null,
        t.sharingLocation ? 1 : 0,
        t.updatedAt,
      ]
    );
  }

  await conn.query('DELETE FROM bus_grievances');
  for (const g of state.grievances) {
    await conn.query(
      `INSERT INTO bus_grievances
        (id, ticket_no, submitted_by_email, submitted_by_name, submitted_by_role, route_id, bus_code, category, priority, status, escalated, subject, resolution_note, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        g.id,
        g.ticketNo,
        g.submittedByEmail,
        g.submittedByName,
        g.submittedByRole,
        g.routeId ?? null,
        g.busCode ?? null,
        g.category,
        g.priority,
        g.status,
        g.escalated ? 1 : 0,
        g.subject,
        g.resolutionNote ?? '',
        g.updatedAt,
      ]
    );
  }

  await conn.query('DELETE FROM bus_change_requests');
  for (const req of state.busChangeRequests) {
    await conn.query(
      `INSERT INTO bus_change_requests
        (id, student_email, student_name, from_route_id, requested_route_id, travel_date, reason, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.id,
        req.studentEmail,
        req.studentName,
        req.fromRouteId ?? null,
        req.requestedRouteId,
        req.travelDate,
        req.reason,
        req.status,
        req.createdAt,
      ]
    );
  }

  await conn.query('DELETE FROM bus_notices');
  for (const n of state.notices) {
    await conn.query(
      `INSERT INTO bus_notices
        (id, title, message, severity, route_id, created_by_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        n.id,
        n.title,
        n.message,
        n.severity,
        n.routeId ?? null,
        n.createdByName,
        n.createdAt,
      ]
    );
  }

  await conn.query('DELETE FROM bus_parent_links');
  for (const l of state.parentLinks) {
    await conn.query(
      `INSERT INTO bus_parent_links
        (code, student_uid, student_name, route_id, stop_id, active, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        l.code,
        l.studentUid,
        l.studentName,
        l.routeId,
        l.stopId,
        l.active ? 1 : 0,
        l.expiresAt,
      ]
    );
  }

  await conn.query('DELETE FROM bus_location_samples');
  for (const s of state.studentLocationSamples ?? []) {
    await conn.query(
      `INSERT INTO bus_location_samples
        (id, student_email, route_id, stop_id, lat, lng, accuracy_m, ts, expire_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        s.id,
        s.studentEmail,
        s.routeId,
        s.stopId ?? null,
        s.lat,
        s.lng,
        s.accuracyM,
        s.ts,
        s.expireAt,
      ]
    );
  }

  await conn.query('DELETE FROM bus_attendance');
  for (const a of state.attendance ?? []) {
    await conn.query(
      `INSERT INTO bus_attendance
        (id, student_email, student_name, bus_code, route_id, stop_name, shift, date_iso, status, boarded_at, left_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        a.id,
        a.studentEmail,
        a.studentName,
        a.busCode,
        a.routeId,
        a.stopName ?? null,
        a.shift,
        a.dateIso,
        a.status,
        a.boardedAt,
        a.leftAt ?? null,
        a.updatedAt,
      ]
    );
  }
}

/**
 * Role-scoped state filtering so each portal receives ONLY the data it is
 * authorized to see — protecting PII and keeping API payloads fast and lean.
 */
export function filterStateForViewer(
  state: DemoStoreState,
  viewer:
    | { type: 'user'; uid: string; email: string; role: UserRole }
    | { type: 'parent'; code: string }
): DemoStoreState {
  if (viewer.type === 'parent') {
    const cleaned = normalizeInviteCode(viewer.code);
    const link = state.parentLinks.find(
      (l) => l.active && l.code.toUpperCase() === cleaned
    );
    if (!link) {
      return createEmptyAppState(state.updatedAt);
    }
    const route = state.routes.find((r) => r.id === link.routeId);
    const busIds = new Set(route?.assignedBusId ? [route.assignedBusId] : []);
    return {
      ...createEmptyAppState(state.updatedAt),
      routes: route ? [route] : [],
      buses: state.buses.filter(
        (b) => b.assignedRouteId === link.routeId || busIds.has(b.id)
      ),
      trips: state.trips.filter((t) => t.routeId === link.routeId),
      notices: state.notices.filter(
        (n) => n.routeId === null || n.routeId === link.routeId
      ),
      parentLinks: [link],
      attendance: (state.attendance ?? []).filter(
        (att) =>
          att.studentUid === link.studentUid ||
          att.studentName.toLowerCase() === link.studentName.toLowerCase()
      ),
    };
  }

  if (viewer.role === 'admin' || viewer.role === 'management') {
    return state;
  }

  const emailLower = viewer.email.trim().toLowerCase();

  if (viewer.role === 'driver') {
    const myDriver = state.drivers.find(
      (d) => d.email.toLowerCase() === emailLower || d.uid === viewer.uid
    );
    const myRouteId = myDriver?.assignedRouteId ?? null;
    return {
      ...state,
      drivers: myDriver ? [myDriver] : state.drivers,
      users: state.users.filter(
        (u) => u.uid === viewer.uid || u.email?.toLowerCase() === emailLower
      ),
      allocations: myRouteId
        ? state.allocations.filter((a) => a.routeId === myRouteId)
        : [],
      busChangeRequests: [],
      parentLinks: [],
      studentLocationSamples: [],
      attendance: myRouteId
        ? (state.attendance ?? []).filter((a) => a.routeId === myRouteId)
        : [],
      grievances: state.grievances.filter(
        (g) =>
          g.submittedByEmail.toLowerCase() === emailLower ||
          (myRouteId && g.routeId === myRouteId)
      ),
    };
  }

  // Student: strictly scoped to own allocation, own profile, own requests, own grievances, own parentLinks
  const myAlloc = state.allocations.find(
    (a) => a.email.toLowerCase() === emailLower
  );
  const myRoute = myAlloc
    ? state.routes.find((r) => r.id === myAlloc.routeId)
    : undefined;
  const myDriverId = myRoute?.assignedDriverId ?? null;

  return {
    ...state,
    // Keep routes & buses so student can view allotted bus and submit bus change requests
    // Privacy rule: NEVER expose driver email or phone number to students — only their name
    drivers: myDriverId
      ? state.drivers
          .filter((d) => d.id === myDriverId)
          .map((d) => ({ ...d, email: '', phone: '' }))
      : [],
    trips: myAlloc
      ? state.trips.filter((t) => t.routeId === myAlloc.routeId)
      : [],
    notices: state.notices.filter(
      (n) => n.routeId === null || (myAlloc && n.routeId === myAlloc.routeId)
    ),
    users: state.users.filter(
      (u) => u.uid === viewer.uid || u.email?.toLowerCase() === emailLower
    ),
    allocations: myAlloc ? [myAlloc] : [],
    busChangeRequests: state.busChangeRequests.filter(
      (r) => r.studentEmail.toLowerCase() === emailLower
    ),
    grievances: state.grievances.filter(
      (g) => g.submittedByEmail.toLowerCase() === emailLower
    ),
    parentLinks: state.parentLinks.filter(
      (l) => l.studentUid === viewer.uid || l.studentUid === `uid-${emailLower.replace(/[^a-z0-9]/g, '-')}`
    ),
    studentLocationSamples: (state.studentLocationSamples ?? []).filter(
      (s) => s.studentEmail.toLowerCase() === emailLower
    ),
    routeProposals: myAlloc
      ? (state.routeProposals ?? []).filter((p) => p.routeId === myAlloc.routeId)
      : [],
    attendance: (state.attendance ?? []).filter(
      (a) => a.studentEmail.toLowerCase() === emailLower
    ),
    analytics: [],
  };
}

/**
 * Fallback persistent writable file path when MySQL env vars are not configured
 * (e.g. local dev / GitHub CI).
 */
export function resolveDbFilePath(): string {
  if (cachedDbPath) return cachedDbPath;

  const candidates: string[] = [];

  if (process.env.HOSTINGER_DATA_DIR) {
    candidates.push(path.join(process.env.HOSTINGER_DATA_DIR, DB_FILENAME));
  }

  const cwd = process.cwd();
  const hbuildsIdx = cwd.indexOf(`${path.sep}hbuilds${path.sep}`);
  if (hbuildsIdx > 0) {
    const domainRoot = cwd.slice(0, hbuildsIdx);
    candidates.push(path.join(domainRoot, 'bus-data', DB_FILENAME));
  }

  candidates.push(path.join(cwd, 'data', DB_FILENAME));
  candidates.push(path.join(os.tmpdir(), DB_FILENAME));

  for (const filePath of candidates) {
    try {
      const dir = path.dirname(filePath);
      fs.mkdirSync(dir, { recursive: true });
      fs.accessSync(dir, fs.constants.W_OK);
      cachedDbPath = filePath;
      return filePath;
    } catch {
      // Try next candidate
    }
  }

  cachedDbPath = path.join(os.tmpdir(), DB_FILENAME);
  return cachedDbPath;
}

function normalizeLoadedState(raw: Partial<DemoStoreState> | null): DemoStoreState {
  const empty = createEmptyAppState();
  if (!raw || typeof raw !== 'object') return empty;
  return {
    ...empty,
    ...raw,
    version: 2,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
    routes: Array.isArray(raw.routes) ? raw.routes : [],
    buses: Array.isArray(raw.buses) ? raw.buses : [],
    drivers: Array.isArray(raw.drivers) ? raw.drivers : [],
    trips: Array.isArray(raw.trips) ? raw.trips : [],
    notices: Array.isArray(raw.notices) ? raw.notices : [],
    parentLinks: Array.isArray(raw.parentLinks) ? raw.parentLinks : [],
    notifications: Array.isArray(raw.notifications) ? raw.notifications : [],
    users: Array.isArray(raw.users) ? raw.users : [],
    analytics: Array.isArray(raw.analytics) ? raw.analytics : [],
    allocations: Array.isArray(raw.allocations) ? raw.allocations : [],
    busChangeRequests: Array.isArray(raw.busChangeRequests)
      ? raw.busChangeRequests
      : [],
    grievances: Array.isArray(raw.grievances) ? raw.grievances : [],
    studentLocationSamples: Array.isArray(raw.studentLocationSamples)
      ? raw.studentLocationSamples
      : [],
    routeProposals: Array.isArray(raw.routeProposals)
      ? raw.routeProposals
      : [],
    attendance: Array.isArray(raw.attendance) ? raw.attendance : [],
  };
}

function getFileDbState(): DemoStoreState {
  const filePath = resolveDbFilePath();

  try {
    if (fs.existsSync(filePath)) {
      const stat = fs.statSync(filePath);
      if (cachedFileState && stat.mtimeMs === cachedFileMtimeMs) {
        return cachedFileState;
      }
      const text = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(text) as Partial<DemoStoreState>;
      cachedFileState = normalizeLoadedState(parsed);
      cachedFileMtimeMs = stat.mtimeMs;
      return cachedFileState;
    }
  } catch {
    // Fall through to initialize empty DB
  }

  const initial = createEmptyAppState();
  saveFileDbState(initial);
  return initial;
}

function saveFileDbState(nextState: DemoStoreState): DemoStoreState {
  const filePath = resolveDbFilePath();
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  const toWrite: DemoStoreState = {
    ...nextState,
    version: 2,
    updatedAt: Date.now(),
  };

  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(toWrite, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);

  try {
    cachedFileMtimeMs = fs.statSync(filePath).mtimeMs;
  } catch {
    cachedFileMtimeMs = Date.now();
  }
  cachedFileState = toWrite;
  return toWrite;
}

interface StateRow extends RowDataPacket {
  state_json: string;
  updated_at: number | string;
}

interface UpdatedAtRow extends RowDataPacket {
  updated_at: number | string;
}

export async function getServerDbUpdatedAt(): Promise<number | null> {
  const pool = getMysqlPool();
  if (pool) {
    try {
      await ensureMysqlSchema(pool);
      const [rows] = await pool.query<UpdatedAtRow[]>(
        'SELECT updated_at FROM bus_app_state WHERE id = ? LIMIT 1',
        [MYSQL_STATE_ROW_ID]
      );
      if (rows[0]) {
        return Number(rows[0].updated_at);
      }
      return null;
    } catch {
      // Fall back to file store
    }
  }
  return getFileDbState().updatedAt;
}

export async function getServerDbState(): Promise<{
  state: DemoStoreState;
  storage: 'hostinger-mysql' | 'hostinger-disk';
}> {
  const pool = getMysqlPool();
  if (pool) {
    try {
      await ensureMysqlSchema(pool);
      const [rows] = await pool.query<StateRow[]>(
        'SELECT state_json, updated_at FROM bus_app_state WHERE id = ? LIMIT 1',
        [MYSQL_STATE_ROW_ID]
      );
      if (rows[0]?.state_json) {
        const parsed = JSON.parse(rows[0].state_json) as Partial<DemoStoreState>;
        const normalized = normalizeLoadedState({
          ...parsed,
          updatedAt: Number(rows[0].updated_at) || parsed.updatedAt,
        });
        // Auto-seed real PSG iTech R1–R4 fleet if the Hostinger MySQL DB is freshly initialized & empty
        const isFreshEmptyDb =
          normalized.routes.length === 0 &&
          normalized.buses.length === 0 &&
          normalized.allocations.length === 0 &&
          normalized.notices.length === 0 &&
          normalized.grievances.length === 0;
        if (!isFreshEmptyDb) {
          return {
            state: normalized,
            storage: 'hostinger-mysql',
          };
        }
        const seeded = createPsgitechInitialState();
        // Preserve any already-registered real users from previous logins
        if (normalized.users.length > 0) {
          const existingEmails = new Set(
            seeded.users.map((u) => (u.email ?? '').toLowerCase())
          );
          for (const u of normalized.users) {
            if (!existingEmails.has((u.email ?? '').toLowerCase())) {
              seeded.users.push(u);
            }
          }
        }
        const conn = await pool.getConnection();
        try {
          await conn.beginTransaction();
          await conn.query(
            'INSERT INTO bus_app_state (id, state_json, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE state_json = VALUES(state_json), updated_at = VALUES(updated_at)',
            [MYSQL_STATE_ROW_ID, JSON.stringify(seeded), seeded.updatedAt]
          );
          await syncNormalizedMysqlTables(conn, seeded);
          await conn.commit();
        } catch (seedErr) {
          await conn.rollback().catch(() => undefined);
          throw seedErr;
        } finally {
          conn.release();
        }
        return { state: seeded, storage: 'hostinger-mysql' };
      }
      const initial = createPsgitechInitialState();
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        await conn.query(
          'INSERT INTO bus_app_state (id, state_json, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE state_json = VALUES(state_json), updated_at = VALUES(updated_at)',
          [MYSQL_STATE_ROW_ID, JSON.stringify(initial), initial.updatedAt]
        );
        await syncNormalizedMysqlTables(conn, initial);
        await conn.commit();
      } catch (seedErr) {
        await conn.rollback().catch(() => undefined);
        throw seedErr;
      } finally {
        conn.release();
      }
      return { state: initial, storage: 'hostinger-mysql' };
    } catch (err) {
      console.error('[serverDb] MySQL read fallback:', err instanceof Error ? err.message : err);
    }
  }

  return { state: getFileDbState(), storage: 'hostinger-disk' };
}

export type ServerMutationAction =
  | 'registerUser'
  | 'startTrip'
  | 'pauseTrip'
  | 'resumeTrip'
  | 'endTrip'
  | 'pushLocationFix'
  | 'advanceDemoBus'
  | 'reportDelay'
  | 'clearDelay'
  | 'createNotice'
  | 'deleteNotice'
  | 'upsertRoute'
  | 'reverseRouteDirection'
  | 'deleteRoute'
  | 'upsertBus'
  | 'deleteBus'
  | 'upsertDriver'
  | 'deleteDriver'
  | 'assignBusAndDriver'
  | 'allocateBusToStudent'
  | 'bulkAllocateStudents'
  | 'removeStudentAllocation'
  | 'upsertStudentProfile'
  | 'submitBusChangeRequest'
  | 'reviewBusChangeRequest'
  | 'submitGrievance'
  | 'updateGrievance'
  | 'addGrievanceComment'
  | 'generateParentCode'
  | 'updateStudentPreferences'
  | 'recordStudentLocationSample'
  | 'saveRouteProposal'
  | 'applyRouteProposal'
  | 'toggleStudentBusAttendance'
  | 'markNotificationRead'
  | 'seedPsgitechFleet'
  | 'clearAllData';

export const ADMIN_ONLY_ACTIONS = new Set<ServerMutationAction>([
  'createNotice',
  'deleteNotice',
  'upsertRoute',
  'deleteRoute',
  'upsertBus',
  'deleteBus',
  'upsertDriver',
  'deleteDriver',
  'assignBusAndDriver',
  'allocateBusToStudent',
  'bulkAllocateStudents',
  'removeStudentAllocation',
  'reviewBusChangeRequest',
  'seedPsgitechFleet',
  'clearAllData',
]);

export const ADMIN_OR_MGMT_ACTIONS = new Set<ServerMutationAction>([
  'updateGrievance',
  'saveRouteProposal',
  'applyRouteProposal',
]);

export function resolveServerUserRole(email: string, state: DemoStoreState): UserRole {
  const lower = email.trim().toLowerCase();
  if (lower === 'admin@psgitech.ac.in' || lower.startsWith('transport@')) {
    return 'admin';
  }
  if (
    lower === 'management@psgitech.ac.in' ||
    lower.startsWith('principal@') ||
    lower.startsWith('hod@') ||
    lower.startsWith('mgmt')
  ) {
    return 'management';
  }
  const existingUser = state.users.find((u) => u.email?.toLowerCase() === lower);
  if (existingUser?.role) {
    return existingUser.role;
  }
  const matchedDriver = state.drivers.find((d) => d.email.toLowerCase() === lower);
  if (
    matchedDriver ||
    lower.startsWith('driver') ||
    lower.startsWith('conductor')
  ) {
    return 'driver';
  }
  return 'student';
}

function runMutationOnState(
  current: DemoStoreState,
  action: ServerMutationAction,
  payload: Record<string, unknown>
): DemoStoreState {
  const store = createDemoStore({ persist: false, startEmpty: true });
  store.hydrateFromRemote(current);

  switch (action) {
    case 'registerUser': {
      const email = String(payload.email ?? '').trim().toLowerCase();
      if (!isPsgCollegeEmail(email)) break;
      const uid = String(payload.uid ?? `uid-${email.replace(/[^a-z0-9]/g, '-')}`);
      const name = String(payload.name ?? email.split('@')[0] ?? 'User').trim();
      const existing = current.users.find(
        (u) => u.uid === uid || u.email?.toLowerCase() === email
      );
      const resolvedRole = resolveServerUserRole(email, current);
      if (existing) {
        const updated: UserProfile = {
          ...existing,
          uid,
          name: existing.name || name,
          role: existing.role || resolvedRole,
        };
        store.hydrateFromRemote({
          users: current.users.map((u) =>
            u.uid === existing.uid || u.email?.toLowerCase() === email ? updated : u
          ),
        });
      } else {
        const alloc = current.allocations.find(
          (a) => a.email.toLowerCase() === email
        );
        const created: UserProfile = {
          uid,
          role: resolvedRole,
          name,
          email,
          routeId: alloc?.routeId ?? null,
          stopId: alloc?.stopId ?? null,
          notifications: { ...DEFAULT_NOTIFICATION_PREFERENCES },
          locale: 'en',
          createdAt: Date.now(),
          isDemo: false,
        };
        store.hydrateFromRemote({
          users: [...current.users, created],
        });
      }
      break;
    }

    case 'startTrip':
      store.startTrip(String(payload.routeId ?? ''), String(payload.driverId ?? ''));
      break;
    case 'pauseTrip':
      store.pauseTrip(String(payload.tripId ?? ''));
      break;
    case 'resumeTrip':
      store.resumeTrip(String(payload.tripId ?? ''));
      break;
    case 'endTrip':
      store.endTrip(String(payload.tripId ?? ''));
      break;
    case 'pushLocationFix':
      store.pushLocationFix(
        String(payload.tripId ?? ''),
        payload.fix as PushLocationInput
      );
      break;
    case 'advanceDemoBus':
      store.advanceDemoBus(
        String(payload.tripId ?? ''),
        typeof payload.stepMeters === 'number' ? payload.stepMeters : undefined
      );
      break;
    case 'reportDelay':
      store.reportDelay(
        payload.input as DelayReportInput,
        String(payload.reportedBy ?? 'driver')
      );
      break;
    case 'clearDelay':
      store.clearDelay(String(payload.tripId ?? ''));
      break;
    case 'createNotice':
      store.createNotice(
        payload.input as NoticeCreateInput,
        payload.author as { uid: string; name: string }
      );
      break;
    case 'deleteNotice':
      store.deleteNotice(String(payload.noticeId ?? ''));
      break;
    case 'upsertRoute':
      store.upsertRoute(payload.route as BusRoute);
      break;
    case 'reverseRouteDirection':
      store.reverseRouteDirection(String(payload.routeId ?? ''));
      break;
    case 'deleteRoute':
      store.deleteRoute(String(payload.routeId ?? ''));
      break;
    case 'upsertBus':
      store.upsertBus(payload.bus as Bus);
      break;
    case 'deleteBus':
      store.deleteBus(String(payload.busId ?? ''));
      break;
    case 'upsertDriver':
      store.upsertDriver(payload.driver as DriverProfile);
      break;
    case 'deleteDriver':
      store.deleteDriver(String(payload.driverId ?? ''));
      break;
    case 'assignBusAndDriver':
      store.assignBusAndDriver(
        String(payload.routeId ?? ''),
        (payload.busId as string | null) ?? null,
        (payload.driverId as string | null) ?? null
      );
      break;
    case 'allocateBusToStudent':
      store.allocateBusToStudent(
        payload.input as Omit<StudentBusAllocation, 'allocatedAt'>
      );
      break;
    case 'bulkAllocateStudents':
      store.bulkAllocateStudents(
        (payload.entries as Array<Omit<StudentBusAllocation, 'allocatedAt'>>) ?? []
      );
      break;
    case 'removeStudentAllocation':
      store.removeStudentAllocation(String(payload.email ?? ''));
      break;
    case 'upsertStudentProfile':
      store.upsertStudentProfile(
        String(payload.email ?? ''),
        (payload.patch as Partial<UserProfile>) ?? {}
      );
      break;
    case 'submitBusChangeRequest':
      store.submitBusChangeRequest(
        payload.input as {
          studentEmail: string;
          studentName: string;
          fromRouteId: string | null;
          requestedRouteId: string;
          requestedBusId: string | null;
          travelDate: string;
          reason: string;
        }
      );
      break;
    case 'reviewBusChangeRequest':
      store.reviewBusChangeRequest(
        String(payload.requestId ?? ''),
        payload.decision as 'approved' | 'rejected',
        String(payload.reviewedBy ?? 'admin@psgitech.ac.in'),
        typeof payload.adminNote === 'string' ? payload.adminNote : undefined
      );
      break;
    case 'submitGrievance':
      store.submitGrievance(
        payload.input as {
          submittedByEmail: string;
          submittedByName: string;
          submittedByRole: UserRole;
          routeId: string | null;
          busCode: string | null;
          category: GrievanceCategory;
          priority: GrievancePriority;
          subject: string;
          description: string;
        }
      );
      break;
    case 'updateGrievance':
      store.updateGrievance(
        String(payload.grievanceId ?? ''),
        (payload.patch as {
          status?: GrievanceStatus;
          priority?: GrievancePriority;
          escalated?: boolean;
          resolutionNote?: string;
          reviewedBy?: string;
        }) ?? {}
      );
      break;
    case 'addGrievanceComment':
      store.addGrievanceComment(
        String(payload.grievanceId ?? ''),
        payload.comment as { authorName: string; authorRole: UserRole; text: string }
      );
      break;
    case 'generateParentCode':
      store.generateParentCode(
        String(payload.studentUid ?? ''),
        String(payload.routeId ?? ''),
        String(payload.stopId ?? '')
      );
      break;
    case 'updateStudentPreferences':
      store.updateStudentPreferences(
        String(payload.uid ?? ''),
        payload.prefs as StudentPreferencesInput
      );
      break;
    case 'recordStudentLocationSample':
      store.recordStudentLocationSample(
        payload.input as {
          studentEmail: string;
          routeId: string;
          stopId: string | null;
          lat: number;
          lng: number;
          accuracyM?: number;
        }
      );
      break;
    case 'saveRouteProposal':
      store.saveRouteProposal(payload.proposal as OptimizedRouteProposal);
      break;
    case 'applyRouteProposal':
      store.applyRouteProposal(String(payload.proposalId ?? ''));
      break;
    case 'toggleStudentBusAttendance':
      store.toggleStudentBusAttendance(
        payload.input as {
          studentEmail: string;
          studentUid?: string;
          studentName: string;
          busCode: string;
          routeId: string;
          stopName?: string | null;
          shift?: 'morning' | 'evening';
        }
      );
      break;
    case 'markNotificationRead':
      store.markNotificationRead(String(payload.notificationId ?? ''));
      break;
    case 'seedPsgitechFleet':
      store.seedPsgitechFleet();
      break;
    case 'clearAllData':
      store.clearAllData();
      break;
  }

  return {
    ...store.getState(),
    version: 2,
    updatedAt: Date.now(),
  };
}

export async function applyServerMutation(
  action: ServerMutationAction,
  payload: Record<string, unknown>
): Promise<{
  state: DemoStoreState;
  storage: 'hostinger-mysql' | 'hostinger-disk';
}> {
  const pool = getMysqlPool();
  if (pool) {
    try {
      await ensureMysqlSchema(pool);
      const conn = await pool.getConnection();
      try {
        await conn.beginTransaction();
        const [rows] = await conn.query<StateRow[]>(
          'SELECT state_json, updated_at FROM bus_app_state WHERE id = ? FOR UPDATE',
          [MYSQL_STATE_ROW_ID]
        );
        const current = rows[0]?.state_json
          ? normalizeLoadedState(JSON.parse(rows[0].state_json) as Partial<DemoStoreState>)
          : createEmptyAppState();

        const nextState = runMutationOnState(current, action, payload);
        await conn.query(
          'INSERT INTO bus_app_state (id, state_json, updated_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE state_json = VALUES(state_json), updated_at = VALUES(updated_at)',
          [MYSQL_STATE_ROW_ID, JSON.stringify(nextState), nextState.updatedAt]
        );

        // Mirror into normalized relational MySQL tables for phpMyAdmin & SQL analytics
        await syncNormalizedMysqlTables(conn, nextState);

        await conn.commit();
        return { state: nextState, storage: 'hostinger-mysql' };
      } catch (err) {
        await conn.rollback().catch(() => undefined);
        throw err;
      } finally {
        conn.release();
      }
    } catch (err) {
      console.error('[serverDb] MySQL write fallback:', err instanceof Error ? err.message : err);
    }
  }

  const current = getFileDbState();
  const nextState = runMutationOnState(current, action, payload);
  return { state: saveFileDbState(nextState), storage: 'hostinger-disk' };
}
