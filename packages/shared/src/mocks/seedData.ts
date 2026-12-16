import {
  computeBearingDeg,
  computePolylineDistanceKm,
  computeStopEtas,
  snapToRoute,
} from '../eta/index.js';
import { SEVEN_DAYS_MS } from '../schemas/index.js';
import type {
  Bus,
  BusRoute,
  DelayReport,
  DriverProfile,
  GeoPoint,
  LocationFix,
  Notice,
  NotificationLogEntry,
  NotificationPreferences,
  ParentLink,
  RouteAnalytics,
  RouteStop,
  Stop,
  Trip,
  UserProfile,
} from '../types/index.js';

export const CAMPUS_LOCATION: GeoPoint = {
  lat: 13.0109,
  lng: 80.2354,
};

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  enabled: true,
  tripStarted: true,
  approaching10m: true,
  delayOver10m: true,
  routeChange: true,
  reachedCollege: true,
  leadMinutes: 10,
};

// Smooth, dense road polylines across Chennai corridors to Anna Engineering College (Guindy)
const OMR_POLYLINE: GeoPoint[] = [
  { lat: 12.901, lng: 80.2279 }, // Sholinganallur Junction (Stop 1)
  { lat: 12.9102, lng: 80.2294 },
  { lat: 12.9196, lng: 80.2313 },
  { lat: 12.9291, lng: 80.2341 },
  { lat: 12.9388, lng: 80.2374 },
  { lat: 12.9482, lng: 80.2409 },
  { lat: 12.9554, lng: 80.2428 },
  { lat: 12.9612, lng: 80.2442 }, // Perungudi Toll Plaza (Stop 2)
  { lat: 12.9675, lng: 80.2446 },
  { lat: 12.9738, lng: 80.2441 },
  { lat: 12.9801, lng: 80.2436 },
  { lat: 12.9862, lng: 80.2432 }, // Taramani Link Road (Stop 3)
  { lat: 12.9918, lng: 80.2444 },
  { lat: 12.9968, lng: 80.2464 },
  { lat: 13.0019, lng: 80.2481 },
  { lat: 13.0064, lng: 80.2492 }, // Madhya Kailash (Stop 4)
  { lat: 13.0078, lng: 80.2462 },
  { lat: 13.0089, lng: 80.2429 },
  { lat: 13.0098, lng: 80.2392 },
  { lat: 13.0109, lng: 80.2354 }, // Anna Engineering College Main Gate (Stop 5)
];

const TAMBARAM_POLYLINE: GeoPoint[] = [
  { lat: 12.9278, lng: 80.119 }, // Tambaram Sanatorium (Stop 1)
  { lat: 12.9336, lng: 80.1244 },
  { lat: 12.9395, lng: 80.1301 },
  { lat: 12.9458, lng: 80.1362 },
  { lat: 12.9516, lng: 80.1415 }, // Chromepet MIT Gate (Stop 2)
  { lat: 12.9569, lng: 80.1445 },
  { lat: 12.9624, lng: 80.1471 },
  { lat: 12.9675, lng: 80.1491 }, // Pallavaram Bus Stand (Stop 3)
  { lat: 12.9735, lng: 80.1562 },
  { lat: 12.9798, lng: 80.1642 },
  { lat: 12.9865, lng: 80.1731 },
  { lat: 12.9929, lng: 80.1835 },
  { lat: 12.9998, lng: 80.1948 },
  { lat: 13.0067, lng: 80.2055 }, // Guindy Kathipara Junction (Stop 4)
  { lat: 13.0088, lng: 80.2121 },
  { lat: 13.0105, lng: 80.2188 },
  { lat: 13.0114, lng: 80.2249 },
  { lat: 13.0112, lng: 80.2305 },
  { lat: 13.0109, lng: 80.2354 }, // Anna Engineering College Main Gate (Stop 5)
];

const VELACHERY_POLYLINE: GeoPoint[] = [
  { lat: 12.9195, lng: 80.192 }, // Medavakkam Koot Road (Stop 1)
  { lat: 12.9288, lng: 80.1964 },
  { lat: 12.9384, lng: 80.2016 },
  { lat: 12.9479, lng: 80.2072 },
  { lat: 12.9574, lng: 80.2125 },
  { lat: 12.9668, lng: 80.2169 },
  { lat: 12.9756, lng: 80.2206 }, // Velachery Vijayanagar (Stop 2)
  { lat: 12.9809, lng: 80.2198 },
  { lat: 12.9859, lng: 80.2188 },
  { lat: 12.9905, lng: 80.2179 }, // Velachery Checkpost (Stop 3)
  { lat: 12.9968, lng: 80.2194 },
  { lat: 13.0034, lng: 80.2212 },
  { lat: 13.0094, lng: 80.2229 },
  { lat: 13.0145, lng: 80.2241 }, // Little Mount Metro (Stop 4)
  { lat: 13.0136, lng: 80.2278 },
  { lat: 13.0124, lng: 80.2316 },
  { lat: 13.0109, lng: 80.2354 }, // Anna Engineering College Main Gate (Stop 5)
];

function buildRouteStops(
  polyline: readonly GeoPoint[],
  rawStops: Array<{
    stopId: string;
    name: string;
    landmark?: string;
    location: GeoPoint;
    scheduledTime: string;
    isCampus?: boolean;
  }>
): RouteStop[] {
  return rawStops.map((stop, idx) => {
    const snapped = snapToRoute(stop.location, polyline);
    return {
      stopId: stop.stopId,
      name: stop.name,
      landmark: stop.landmark,
      location: stop.location,
      sequence: idx,
      scheduledTime: stop.scheduledTime,
      distanceFromStartKm: snapped.distanceFromStartKm,
      isCampus: stop.isCampus,
    };
  });
}

export const DEMO_ROUTES: BusRoute[] = [
  {
    id: 'route-omr',
    code: 'R1',
    name: 'OMR IT Corridor Express',
    description: 'Sholinganallur to Anna Engineering College via Perungudi, Taramani & Madhya Kailash',
    direction: 'to_college',
    startTime: '07:10',
    stops: buildRouteStops(OMR_POLYLINE, [
      {
        stopId: 'stop-omr-1',
        name: 'Sholinganallur Junction',
        landmark: 'Near OMR Signal Bus Bay',
        location: { lat: 12.901, lng: 80.2279 },
        scheduledTime: '07:10',
      },
      {
        stopId: 'stop-omr-2',
        name: 'Perungudi Toll Plaza',
        landmark: 'Opposite World Trade Center',
        location: { lat: 12.9612, lng: 80.2442 },
        scheduledTime: '07:25',
      },
      {
        stopId: 'stop-omr-3',
        name: 'Taramani Link Road',
        landmark: 'CSIR Road Entrance',
        location: { lat: 12.9862, lng: 80.2432 },
        scheduledTime: '07:35',
      },
      {
        stopId: 'stop-omr-4',
        name: 'Madhya Kailash',
        landmark: 'Sardar Patel Road Bus Shelter',
        location: { lat: 13.0064, lng: 80.2492 },
        scheduledTime: '07:45',
      },
      {
        stopId: 'stop-omr-5',
        name: 'Anna Engineering College Main Gate',
        landmark: 'Guindy Campus Gate 1',
        location: CAMPUS_LOCATION,
        scheduledTime: '07:55',
        isCampus: true,
      },
    ]),
    polyline: OMR_POLYLINE,
    totalDistanceKm: computePolylineDistanceKm(OMR_POLYLINE),
    historicalSpeedKmh: 28,
    assignedBusId: 'bus-01',
    assignedDriverId: 'driver-1',
    active: true,
    isDemo: true,
  },
  {
    id: 'route-tambaram',
    code: 'R2',
    name: 'Tambaram GST Express',
    description: 'Tambaram Sanatorium to Anna Engineering College via Chromepet, Pallavaram & Guindy',
    direction: 'to_college',
    startTime: '07:05',
    stops: buildRouteStops(TAMBARAM_POLYLINE, [
      {
        stopId: 'stop-tam-1',
        name: 'Tambaram Sanatorium',
        landmark: 'MEPCO Bus Stop, GST Road',
        location: { lat: 12.9278, lng: 80.119 },
        scheduledTime: '07:05',
      },
      {
        stopId: 'stop-tam-2',
        name: 'Chromepet MIT Gate',
        landmark: 'Near MIT Flyover North',
        location: { lat: 12.9516, lng: 80.1415 },
        scheduledTime: '07:18',
      },
      {
        stopId: 'stop-tam-3',
        name: 'Pallavaram Bus Stand',
        landmark: 'GST Road Northbound Bay',
        location: { lat: 12.9675, lng: 80.1491 },
        scheduledTime: '07:28',
      },
      {
        stopId: 'stop-tam-4',
        name: 'Guindy Kathipara Junction',
        landmark: 'Kathipara Urban Square',
        location: { lat: 13.0067, lng: 80.2055 },
        scheduledTime: '07:45',
      },
      {
        stopId: 'stop-tam-5',
        name: 'Anna Engineering College Main Gate',
        landmark: 'Guindy Campus Gate 1',
        location: CAMPUS_LOCATION,
        scheduledTime: '07:55',
        isCampus: true,
      },
    ]),
    polyline: TAMBARAM_POLYLINE,
    totalDistanceKm: computePolylineDistanceKm(TAMBARAM_POLYLINE),
    historicalSpeedKmh: 25,
    assignedBusId: 'bus-02',
    assignedDriverId: 'driver-2',
    active: true,
    isDemo: true,
  },
  {
    id: 'route-velachery',
    code: 'R3',
    name: 'Velachery – Adyar Loop',
    description: 'Medavakkam to Anna Engineering College via Velachery Vijayanagar & Little Mount',
    direction: 'to_college',
    startTime: '07:15',
    stops: buildRouteStops(VELACHERY_POLYLINE, [
      {
        stopId: 'stop-vel-1',
        name: 'Medavakkam Koot Road',
        landmark: 'Velachery Main Road Corner',
        location: { lat: 12.9195, lng: 80.192 },
        scheduledTime: '07:15',
      },
      {
        stopId: 'stop-vel-2',
        name: 'Velachery Vijayanagar',
        landmark: 'Vijayanagar Bus Terminus',
        location: { lat: 12.9756, lng: 80.2206 },
        scheduledTime: '07:30',
      },
      {
        stopId: 'stop-vel-3',
        name: 'Velachery Checkpost',
        landmark: 'Guru Nanak College Arch',
        location: { lat: 12.9905, lng: 80.2179 },
        scheduledTime: '07:38',
      },
      {
        stopId: 'stop-vel-4',
        name: 'Little Mount Metro',
        landmark: 'Anna Salai Bus Shelter',
        location: { lat: 13.0145, lng: 80.2241 },
        scheduledTime: '07:47',
      },
      {
        stopId: 'stop-vel-5',
        name: 'Anna Engineering College Main Gate',
        landmark: 'Guindy Campus Gate 1',
        location: CAMPUS_LOCATION,
        scheduledTime: '07:55',
        isCampus: true,
      },
    ]),
    polyline: VELACHERY_POLYLINE,
    totalDistanceKm: computePolylineDistanceKm(VELACHERY_POLYLINE),
    historicalSpeedKmh: 24,
    assignedBusId: 'bus-03',
    assignedDriverId: 'driver-3',
    active: true,
    isDemo: true,
  },
];

export const DEMO_STOPS: Stop[] = DEMO_ROUTES.flatMap((route) =>
  route.stops.map((s) => ({
    id: s.stopId,
    name: s.name,
    landmark: s.landmark,
    location: s.location,
    isCampus: s.isCampus,
  }))
);

export const DEMO_BUSES: Bus[] = [
  {
    id: 'bus-01',
    code: 'BUS-01',
    registrationNumber: 'TN 09 CB 4101',
    capacity: 52,
    model: 'Ashok Leyland Sunshine',
    assignedRouteId: 'route-omr',
    assignedDriverId: 'driver-1',
    active: true,
    isDemo: true,
  },
  {
    id: 'bus-02',
    code: 'BUS-02',
    registrationNumber: 'TN 09 CB 4102',
    capacity: 52,
    model: 'Tata Starbus Ultra',
    assignedRouteId: 'route-tambaram',
    assignedDriverId: 'driver-2',
    active: true,
    isDemo: true,
  },
  {
    id: 'bus-03',
    code: 'BUS-03',
    registrationNumber: 'TN 09 CB 4103',
    capacity: 46,
    model: 'Eicher Skyline Pro',
    assignedRouteId: 'route-velachery',
    assignedDriverId: 'driver-3',
    active: true,
    isDemo: true,
  },
];

export const DEMO_DRIVERS: DriverProfile[] = [
  {
    id: 'driver-1',
    uid: 'uid-driver-1',
    name: 'Murugan Subramanian',
    email: 'driver1@annaeng.edu.in',
    phone: '+91 98401 22011',
    licenseNumber: 'TN09-20160048219',
    assignedBusId: 'bus-01',
    assignedRouteId: 'route-omr',
    active: true,
    isDemo: true,
  },
  {
    id: 'driver-2',
    uid: 'uid-driver-2',
    name: 'Karthik Rajendran',
    email: 'driver2@annaeng.edu.in',
    phone: '+91 98401 22012',
    licenseNumber: 'TN09-20180071904',
    assignedBusId: 'bus-02',
    assignedRouteId: 'route-tambaram',
    active: true,
    isDemo: true,
  },
  {
    id: 'driver-3',
    uid: 'uid-driver-3',
    name: 'Senthil Kumar',
    email: 'driver3@annaeng.edu.in',
    phone: '+91 98401 22013',
    licenseNumber: 'TN09-20170055312',
    assignedBusId: 'bus-03',
    assignedRouteId: 'route-velachery',
    active: true,
    isDemo: true,
  },
];

export interface DemoAccountCredential {
  role: UserProfile['role'];
  label: string;
  identifier: string;
  passwordHint?: string;
  uid: string;
}

export const DEMO_ACCOUNTS: DemoAccountCredential[] = [
  {
    role: 'student',
    label: 'Student (OMR Route)',
    identifier: 'student@annaeng.edu.in',
    uid: 'uid-student-1',
  },
  {
    role: 'parent',
    label: 'Parent (Invite Code WW4829)',
    identifier: 'WW4829',
    uid: 'uid-parent-1',
  },
  {
    role: 'driver',
    label: 'Driver (BUS-01 · OMR)',
    identifier: 'driver1@annaeng.edu.in',
    uid: 'uid-driver-1',
  },
  {
    role: 'admin',
    label: 'Transport Admin',
    identifier: 'admin@annaeng.edu.in',
    uid: 'uid-admin-1',
  },
];

export function createSeedUsers(nowTs = Date.now()): UserProfile[] {
  return [
    {
      uid: 'uid-student-1',
      role: 'student',
      name: 'Ananya Krishnan',
      email: 'student@annaeng.edu.in',
      phone: '+91 98405 11820',
      rollNumber: '22CSE041',
      department: 'Computer Science & Engineering',
      routeId: 'route-omr',
      stopId: 'stop-omr-4',
      parentInviteCode: 'WW4829',
      notifications: { ...DEFAULT_NOTIFICATION_PREFERENCES },
      locale: 'en',
      createdAt: nowTs - 30 * 24 * 60 * 60 * 1000,
      isDemo: true,
    },
    {
      uid: 'uid-parent-1',
      role: 'parent',
      name: 'Lakshmi Krishnan',
      phone: '+91 98405 11821',
      routeId: 'route-omr',
      stopId: 'stop-omr-4',
      linkedStudentId: 'uid-student-1',
      parentInviteCode: 'WW4829',
      notifications: { ...DEFAULT_NOTIFICATION_PREFERENCES },
      locale: 'en',
      createdAt: nowTs - 29 * 24 * 60 * 60 * 1000,
      isDemo: true,
    },
    {
      uid: 'uid-driver-1',
      role: 'driver',
      name: 'Murugan Subramanian',
      email: 'driver1@annaeng.edu.in',
      phone: '+91 98401 22011',
      routeId: 'route-omr',
      stopId: null,
      notifications: { ...DEFAULT_NOTIFICATION_PREFERENCES, enabled: false },
      locale: 'en',
      createdAt: nowTs - 60 * 24 * 60 * 60 * 1000,
      isDemo: true,
    },
    {
      uid: 'uid-admin-1',
      role: 'admin',
      name: 'Dr. Rajeshwari Natarajan',
      email: 'admin@annaeng.edu.in',
      phone: '+91 44 2235 8400',
      routeId: null,
      stopId: null,
      notifications: { ...DEFAULT_NOTIFICATION_PREFERENCES },
      locale: 'en',
      createdAt: nowTs - 90 * 24 * 60 * 60 * 1000,
      isDemo: true,
    },
  ];
}

export function createSeedTrips(nowTs = Date.now()): Trip[] {
  const omrRoute = DEMO_ROUTES[0];
  const tamRoute = DEMO_ROUTES[1];
  const velRoute = DEMO_ROUTES[2];

  if (!omrRoute || !tamRoute || !velRoute) {
    return [];
  }

  // Trip 1: Live active trip on Route 1 (OMR) mid-route between Perungudi & Taramani
  const omrPos: GeoPoint = { lat: 12.9738, lng: 80.2441 };
  const omrNextPos: GeoPoint = { lat: 12.9801, lng: 80.2436 };
  const omrFix: LocationFix = {
    id: 'fix-omr-seed',
    tripId: 'trip-omr-live',
    busId: 'bus-01',
    routeId: 'route-omr',
    driverId: 'driver-1',
    lat: omrPos.lat,
    lng: omrPos.lng,
    speedKmh: 31,
    headingDeg: computeBearingDeg(omrPos, omrNextPos),
    accuracyM: 8,
    stationary: false,
    ts: nowTs,
    expireAt: nowTs + SEVEN_DAYS_MS,
  };
  const omrCalc = computeStopEtas({
    route: omrRoute,
    currentLocation: omrFix,
    activeDelayMinutes: 0,
    nowTs,
  });

  // Trip 2: Delayed trip on Route 2 (Tambaram GST) near Pallavaram / Airport flyover
  const tamPos: GeoPoint = { lat: 12.9798, lng: 80.1642 };
  const tamNextPos: GeoPoint = { lat: 12.9865, lng: 80.1731 };
  const tamFix: LocationFix = {
    id: 'fix-tam-seed',
    tripId: 'trip-tambaram-delayed',
    busId: 'bus-02',
    routeId: 'route-tambaram',
    driverId: 'driver-2',
    lat: tamPos.lat,
    lng: tamPos.lng,
    speedKmh: 14,
    headingDeg: computeBearingDeg(tamPos, tamNextPos),
    accuracyM: 12,
    stationary: false,
    ts: nowTs,
    expireAt: nowTs + SEVEN_DAYS_MS,
  };
  const tamDelayReport: DelayReport = {
    id: 'delay-tam-seed',
    tripId: 'trip-tambaram-delayed',
    routeId: 'route-tambaram',
    busId: 'bus-02',
    reportedBy: 'driver-2',
    reason: 'traffic',
    delayMinutes: 12,
    note: 'Slow-moving traffic near Chennai Airport flyover on GST Road',
    createdAt: nowTs - 6 * 60_000,
    resolvedAt: null,
  };
  const tamCalc = computeStopEtas({
    route: tamRoute,
    currentLocation: tamFix,
    activeDelayMinutes: 12,
    nowTs,
  });

  return [
    {
      id: 'trip-omr-live',
      routeId: 'route-omr',
      busId: 'bus-01',
      driverId: 'driver-1',
      status: 'active',
      startedAt: nowTs - 22 * 60_000,
      endedAt: null,
      updatedAt: nowTs,
      currentLocation: omrFix,
      lastPassedStopIndex: omrCalc.lastPassedStopIndex,
      nextStopIndex: omrCalc.nextStopIndex,
      stopEtas: omrCalc.stopEtas,
      activeDelayMinutes: 0,
      activeDelayReason: null,
      activeDelayNote: null,
      delayReports: [],
      sharingLocation: true,
      reachedCollege: omrCalc.reachedCollege,
      offRoute: omrCalc.snap.offRoute,
      isDemo: true,
    },
    {
      id: 'trip-tambaram-delayed',
      routeId: 'route-tambaram',
      busId: 'bus-02',
      driverId: 'driver-2',
      status: 'delayed',
      startedAt: nowTs - 28 * 60_000,
      endedAt: null,
      updatedAt: nowTs,
      currentLocation: tamFix,
      lastPassedStopIndex: tamCalc.lastPassedStopIndex,
      nextStopIndex: tamCalc.nextStopIndex,
      stopEtas: tamCalc.stopEtas,
      activeDelayMinutes: 12,
      activeDelayReason: 'traffic',
      activeDelayNote: tamDelayReport.note ?? null,
      delayReports: [tamDelayReport],
      sharingLocation: true,
      reachedCollege: tamCalc.reachedCollege,
      offRoute: tamCalc.snap.offRoute,
      isDemo: true,
    },
    {
      id: 'trip-velachery-scheduled',
      routeId: 'route-velachery',
      busId: 'bus-03',
      driverId: 'driver-3',
      status: 'scheduled',
      startedAt: null,
      endedAt: null,
      updatedAt: nowTs - 30 * 60_000,
      currentLocation: null,
      lastPassedStopIndex: -1,
      nextStopIndex: 0,
      stopEtas: [],
      activeDelayMinutes: 0,
      activeDelayReason: null,
      activeDelayNote: null,
      delayReports: [],
      sharingLocation: false,
      reachedCollege: false,
      offRoute: false,
      isDemo: true,
    },
  ];
}

export function createSeedNotices(nowTs = Date.now()): Notice[] {
  return [
    {
      id: 'notice-gst-traffic',
      title: 'GST Road morning congestion — Route R2',
      message:
        'BUS-02 (Tambaram GST Express) is running roughly 12 minutes behind schedule near the Airport flyover. Riders at Guindy Kathipara should watch live ETA before stepping out.',
      severity: 'delay',
      routeId: 'route-tambaram',
      createdBy: 'uid-admin-1',
      createdByName: 'Transport Office',
      createdAt: nowTs - 12 * 60_000,
      expiresAt: nowTs + 6 * 60 * 60_000,
      isDemo: true,
    },
    {
      id: 'notice-evening-gate',
      title: 'Evening return departure from Campus Gate 2',
      message:
        'All afternoon return buses (R1 OMR, R2 Tambaram, R3 Velachery) board at Anna Engineering College Gate 2 starting 16:35 and depart promptly at 16:45.',
      severity: 'info',
      routeId: null,
      createdBy: 'uid-admin-1',
      createdByName: 'Transport Office',
      createdAt: nowTs - 95 * 60_000,
      expiresAt: nowTs + 12 * 60 * 60_000,
      isDemo: true,
    },
  ];
}

export function createSeedParentLinks(nowTs = Date.now()): ParentLink[] {
  return [
    {
      code: 'WW4829',
      studentUid: 'uid-student-1',
      studentName: 'Ananya Krishnan',
      routeId: 'route-omr',
      stopId: 'stop-omr-4',
      parentUid: 'uid-parent-1',
      createdAt: nowTs - 5 * 24 * 60 * 60 * 1000,
      expiresAt: nowTs + 90 * 24 * 60 * 60 * 1000,
      active: true,
      isDemo: true,
    },
  ];
}

export function createSeedNotifications(
  nowTs = Date.now()
): NotificationLogEntry[] {
  return [
    {
      id: 'notif-omr-started',
      type: 'trip_started',
      tripId: 'trip-omr-live',
      routeId: 'route-omr',
      stopId: 'stop-omr-4',
      recipientUid: 'uid-student-1',
      title: 'BUS-01 started Route R1',
      body: 'OMR IT Corridor Express departed Sholinganallur Junction on time.',
      sentAt: nowTs - 22 * 60_000,
      read: true,
    },
    {
      id: 'notif-omr-approaching',
      type: 'approaching_10m',
      tripId: 'trip-omr-live',
      routeId: 'route-omr',
      stopId: 'stop-omr-4',
      recipientUid: 'uid-student-1',
      title: 'BUS-01 is 9 min from Madhya Kailash',
      body: 'Your bus has passed Perungudi Toll Plaza and is approaching Taramani.',
      sentAt: nowTs - 2 * 60_000,
      read: false,
    },
  ];
}

export function createSeedAnalytics(nowTs = Date.now()): RouteAnalytics[] {
  return [
    {
      routeId: 'route-omr',
      routeName: 'OMR IT Corridor Express',
      busCode: 'BUS-01',
      totalTrips7d: 14,
      onTimeRatePercent: 93,
      avgDelayMinutes: 2.1,
      avgSpeedKmh: 28.4,
      activeRidersEstimate: 44,
      lastUpdatedAt: nowTs,
      isDemo: true,
    },
    {
      routeId: 'route-tambaram',
      routeName: 'Tambaram GST Express',
      busCode: 'BUS-02',
      totalTrips7d: 14,
      onTimeRatePercent: 79,
      avgDelayMinutes: 7.4,
      avgSpeedKmh: 23.8,
      activeRidersEstimate: 48,
      lastUpdatedAt: nowTs,
      isDemo: true,
    },
    {
      routeId: 'route-velachery',
      routeName: 'Velachery – Adyar Loop',
      busCode: 'BUS-03',
      totalTrips7d: 14,
      onTimeRatePercent: 86,
      avgDelayMinutes: 4.2,
      avgSpeedKmh: 24.6,
      activeRidersEstimate: 39,
      lastUpdatedAt: nowTs,
      isDemo: true,
    },
  ];
}
