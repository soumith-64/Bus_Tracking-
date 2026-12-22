import { computePolylineDistanceKm, computeStopEtas } from '../eta/index.js';
import { SEVEN_DAYS_MS } from '../schemas/index.js';
import type {
  Bus,
  BusRoute,
  DriverProfile,
  Notice,
  RouteStop,
  StudentBusAllocation,
  Trip,
  UserProfile,
} from '../types/index.js';
import type { DemoStoreState } from './demoStore.js';
import { DEFAULT_NOTIFICATION_PREFERENCES } from './seedData.js';

function buildRouteStops(
  raw: Array<{
    stopId: string;
    name: string;
    landmark?: string;
    lat: number;
    lng: number;
    scheduledTime: string;
    isCampus?: boolean;
  }>
): { stops: RouteStop[]; polyline: Array<{ lat: number; lng: number }>; totalDistanceKm: number } {
  const polyline = raw.map((s) => ({ lat: s.lat, lng: s.lng }));
  let cumulativeKm = 0;
  const stops: RouteStop[] = raw.map((s, idx) => {
    if (idx > 0) {
      const prev = raw[idx - 1]!;
      cumulativeKm += computePolylineDistanceKm([
        { lat: prev.lat, lng: prev.lng },
        { lat: s.lat, lng: s.lng },
      ]);
    }
    return {
      stopId: s.stopId,
      name: s.name,
      landmark: s.landmark,
      location: { lat: s.lat, lng: s.lng },
      sequence: idx,
      scheduledTime: s.scheduledTime,
      distanceFromStartKm: Number(cumulativeKm.toFixed(2)),
      isCampus: s.isCampus,
    };
  });
  return {
    stops,
    polyline,
    totalDistanceKm: Number(cumulativeKm.toFixed(2)),
  };
}

/**
 * Reverses any Morning route (`to_college`) into its Evening Return route (`from_college`)
 * automatically — no need to configure return routes separately.
 */
export function reverseRouteForReturn(route: BusRoute): BusRoute {
  const totalKm = route.totalDistanceKm;
  const reversedStops: RouteStop[] = [...route.stops]
    .reverse()
    .map((stop, idx) => {
      // Shift morning times (e.g. 07:30..08:10) cleanly to evening return window starting 16:45
      const minsAfterDeparture = idx * 12;
      const totalMins = 16 * 60 + 45 + minsAfterDeparture;
      const hh = String(Math.floor(totalMins / 60) % 24).padStart(2, '0');
      const mm = String(totalMins % 60).padStart(2, '0');
      return {
        ...stop,
        sequence: idx,
        scheduledTime: `${hh}:${mm}`,
        distanceFromStartKm: Number(
          Math.max(0, totalKm - stop.distanceFromStartKm).toFixed(2)
        ),
      };
    });

  return {
    ...route,
    direction: route.direction === 'from_college' ? 'to_college' : 'from_college',
    startTime: route.direction === 'from_college' ? '07:15' : '16:45',
    stops: reversedStops,
    polyline: [...route.polyline].reverse(),
  };
}

/**
 * Real PSG iTech Coimbatore fleet seed:
 * - R1: Gandhipuram – Ganapathy – PSG iTech
 * - R2: Annur – Kovilpalayam – PSG iTech
 * - R3: Tirupur – Avinashi – Karumathampatti – PSG iTech
 * - R4: Pollachi – Kinathukadavu – Eachanari – Peelamedu – PSG iTech
 * Single route per corridor (auto-reverses for evening return).
 */
export function createPsgitechInitialState(nowTs = Date.now()): DemoStoreState {
  const r1Geo = buildRouteStops([
    {
      stopId: 'stop-r1-gandhipuram',
      name: 'Gandhipuram Bus Stand',
      landmark: 'Town Bus Stand Main Gate',
      lat: 11.0168,
      lng: 76.9558,
      scheduledTime: '07:25',
    },
    {
      stopId: 'stop-r1-ganapathy',
      name: 'Ganapathy',
      landmark: 'Ganapathy Bus Stop, Sathy Road',
      lat: 11.0365,
      lng: 76.9788,
      scheduledTime: '07:35',
    },
    {
      stopId: 'stop-r1-saravanampatti',
      name: 'Saravanampatti',
      landmark: 'Saravanampatti Checkpost',
      lat: 11.0772,
      lng: 76.9998,
      scheduledTime: '07:48',
    },
    {
      stopId: 'stop-r1-chinniampalayam',
      name: 'Chinniampalayam',
      landmark: 'Avinashi Road Junction',
      lat: 11.0615,
      lng: 77.0642,
      scheduledTime: '07:58',
    },
    {
      stopId: 'stop-psgitech-campus',
      name: 'PSG iTech Campus',
      landmark: 'Neelambur, NH544 Main Gate',
      lat: 11.0655,
      lng: 77.0928,
      scheduledTime: '08:10',
      isCampus: true,
    },
  ]);

  const r2Geo = buildRouteStops([
    {
      stopId: 'stop-r2-annur',
      name: 'Annur Bus Stand',
      landmark: 'Annur Main Junction',
      lat: 11.2335,
      lng: 77.1066,
      scheduledTime: '07:10',
    },
    {
      stopId: 'stop-r2-ganesapuram',
      name: 'Ganesapuram',
      landmark: 'Sathy Main Road',
      lat: 11.1782,
      lng: 77.0815,
      scheduledTime: '07:25',
    },
    {
      stopId: 'stop-r2-kovilpalayam',
      name: 'Kovilpalayam',
      landmark: 'Kovilpalayam Arch',
      lat: 11.1325,
      lng: 77.0398,
      scheduledTime: '07:40',
    },
    {
      stopId: 'stop-r2-kurumbapalayam',
      name: 'Kurumbapalayam',
      landmark: 'Kalapatti Road Cut',
      lat: 11.0955,
      lng: 77.0435,
      scheduledTime: '07:52',
    },
    {
      stopId: 'stop-psgitech-campus',
      name: 'PSG iTech Campus',
      landmark: 'Neelambur, NH544 Main Gate',
      lat: 11.0655,
      lng: 77.0928,
      scheduledTime: '08:10',
      isCampus: true,
    },
  ]);

  const r3Geo = buildRouteStops([
    {
      stopId: 'stop-r3-tirupur',
      name: 'Tirupur Old Bus Stand',
      landmark: 'Avinashi Road Entry',
      lat: 11.1085,
      lng: 77.3411,
      scheduledTime: '07:00',
    },
    {
      stopId: 'stop-r3-avinashi',
      name: 'Avinashi',
      landmark: 'Avinashi New Bus Stand',
      lat: 11.1926,
      lng: 77.2686,
      scheduledTime: '07:22',
    },
    {
      stopId: 'stop-r3-karumathampatti',
      name: 'Karumathampatti',
      landmark: 'NH544 Four Road Junction',
      lat: 11.1112,
      lng: 77.1755,
      scheduledTime: '07:42',
    },
    {
      stopId: 'stop-r3-sulur-pirivu',
      name: 'Sulur Pirivu',
      landmark: 'NH544 Highway Stop',
      lat: 11.0732,
      lng: 77.1225,
      scheduledTime: '07:56',
    },
    {
      stopId: 'stop-psgitech-campus',
      name: 'PSG iTech Campus',
      landmark: 'Neelambur, NH544 Main Gate',
      lat: 11.0655,
      lng: 77.0928,
      scheduledTime: '08:10',
      isCampus: true,
    },
  ]);

  const r4Geo = buildRouteStops([
    {
      stopId: 'stop-r4-pollachi',
      name: 'Pollachi Bus Stand',
      landmark: 'Coimbatore Main Road Gate',
      lat: 10.6581,
      lng: 77.0082,
      scheduledTime: '06:50',
    },
    {
      stopId: 'stop-r4-kinathukadavu',
      name: 'Kinathukadavu',
      landmark: 'NH83 Bus Stop',
      lat: 10.8226,
      lng: 77.0185,
      scheduledTime: '07:15',
    },
    {
      stopId: 'stop-r4-eachanari',
      name: 'Eachanari',
      landmark: 'Eachanari Vinayagar Temple',
      lat: 10.9278,
      lng: 76.9825,
      scheduledTime: '07:35',
    },
    {
      stopId: 'stop-r4-peelamedu',
      name: 'Peelamedu',
      landmark: 'PSG Tech / Hopes College',
      lat: 11.0282,
      lng: 77.0273,
      scheduledTime: '07:55',
    },
    {
      stopId: 'stop-psgitech-campus',
      name: 'PSG iTech Campus',
      landmark: 'Neelambur, NH544 Main Gate',
      lat: 11.0655,
      lng: 77.0928,
      scheduledTime: '08:15',
      isCampus: true,
    },
  ]);

  const routes: BusRoute[] = [
    {
      id: 'route-r1',
      code: 'R1',
      name: 'Gandhipuram – PSG iTech',
      description: 'Gandhipuram, Ganapathy, Saravanampatti, Chinniampalayam to PSG iTech',
      direction: 'to_college',
      startTime: '07:25',
      stops: r1Geo.stops,
      polyline: r1Geo.polyline,
      totalDistanceKm: r1Geo.totalDistanceKm,
      historicalSpeedKmh: 34,
      assignedBusId: 'bus-r1',
      assignedDriverId: 'driver-r1',
      active: true,
      isDemo: false,
    },
    {
      id: 'route-r2',
      code: 'R2',
      name: 'Annur – PSG iTech',
      description: 'Annur, Ganesapuram, Kovilpalayam, Kurumbapalayam to PSG iTech',
      direction: 'to_college',
      startTime: '07:10',
      stops: r2Geo.stops,
      polyline: r2Geo.polyline,
      totalDistanceKm: r2Geo.totalDistanceKm,
      historicalSpeedKmh: 38,
      assignedBusId: 'bus-r2',
      assignedDriverId: 'driver-r2',
      active: true,
      isDemo: false,
    },
    {
      id: 'route-r3',
      code: 'R3',
      name: 'Tirupur – PSG iTech',
      description: 'Tirupur, Avinashi, Karumathampatti, Sulur Pirivu to PSG iTech',
      direction: 'to_college',
      startTime: '07:00',
      stops: r3Geo.stops,
      polyline: r3Geo.polyline,
      totalDistanceKm: r3Geo.totalDistanceKm,
      historicalSpeedKmh: 42,
      assignedBusId: 'bus-r3',
      assignedDriverId: 'driver-r3',
      active: true,
      isDemo: false,
    },
    {
      id: 'route-r4',
      code: 'R4',
      name: 'Pollachi – PSG iTech',
      description: 'Pollachi, Kinathukadavu, Eachanari, Peelamedu to PSG iTech',
      direction: 'to_college',
      startTime: '06:50',
      stops: r4Geo.stops,
      polyline: r4Geo.polyline,
      totalDistanceKm: r4Geo.totalDistanceKm,
      historicalSpeedKmh: 40,
      assignedBusId: 'bus-r4',
      assignedDriverId: 'driver-r4',
      active: true,
      isDemo: false,
    },
  ];

  const buses: Bus[] = [
    {
      id: 'bus-r1',
      code: 'R1',
      registrationNumber: 'TN 38 BY 0101',
      capacity: 52,
      model: 'Ashok Leyland Viking',
      assignedRouteId: 'route-r1',
      assignedDriverId: 'driver-r1',
      active: true,
      isDemo: false,
    },
    {
      id: 'bus-r2',
      code: 'R2',
      registrationNumber: 'TN 38 BY 0102',
      capacity: 52,
      model: 'Ashok Leyland Viking',
      assignedRouteId: 'route-r2',
      assignedDriverId: 'driver-r2',
      active: true,
      isDemo: false,
    },
    {
      id: 'bus-r3',
      code: 'R3',
      registrationNumber: 'TN 38 BY 0103',
      capacity: 54,
      model: 'Eicher Skyline Pro',
      assignedRouteId: 'route-r3',
      assignedDriverId: 'driver-r3',
      active: true,
      isDemo: false,
    },
    {
      id: 'bus-r4',
      code: 'R4',
      registrationNumber: 'TN 38 BY 0104',
      capacity: 54,
      model: 'Tata Starbus Ultra',
      assignedRouteId: 'route-r4',
      assignedDriverId: 'driver-r4',
      active: true,
      isDemo: false,
    },
  ];

  const drivers: DriverProfile[] = [
    {
      id: 'driver-r1',
      uid: 'uid-driver-r1',
      name: 'Murugan S',
      email: 'driver1@psgitech.ac.in',
      phone: '+91 98422 10101',
      licenseNumber: 'TN38-2019-00101',
      staffRole: 'driver',
      assignedBusId: 'bus-r1',
      assignedRouteId: 'route-r1',
      active: true,
      isDemo: false,
    },
    {
      id: 'driver-r2',
      uid: 'uid-driver-r2',
      name: 'Senthil Kumar',
      email: 'driver2@psgitech.ac.in',
      phone: '+91 98422 10102',
      licenseNumber: 'TN38-2020-00102',
      staffRole: 'driver',
      assignedBusId: 'bus-r2',
      assignedRouteId: 'route-r2',
      active: true,
      isDemo: false,
    },
    {
      id: 'driver-r3',
      uid: 'uid-driver-r3',
      name: 'Karthik Raja',
      email: 'driver3@psgitech.ac.in',
      phone: '+91 98422 10103',
      licenseNumber: 'TN38-2021-00103',
      staffRole: 'driver',
      assignedBusId: 'bus-r3',
      assignedRouteId: 'route-r3',
      active: true,
      isDemo: false,
    },
    {
      id: 'driver-r4',
      uid: 'uid-driver-r4',
      name: 'Velu Pandian',
      email: 'driver4@psgitech.ac.in',
      phone: '+91 98422 10104',
      licenseNumber: 'TN38-2018-00104',
      staffRole: 'driver',
      assignedBusId: 'bus-r4',
      assignedRouteId: 'route-r4',
      active: true,
      isDemo: false,
    },
  ];

  const allocations: StudentBusAllocation[] = [
    {
      email: '26z336@psgitech.ac.in',
      studentName: 'Soumith J.V',
      busId: 'bus-r1',
      routeId: 'route-r1',
      stopId: 'stop-r1-ganapathy',
      allocatedAt: nowTs,
      allocatedBy: 'admin@psgitech.ac.in',
    },
    {
      email: '26z723@psgitech.ac.in',
      studentName: 'Student 26Z723',
      busId: 'bus-r2',
      routeId: 'route-r2',
      stopId: 'stop-r2-annur',
      allocatedAt: nowTs,
      allocatedBy: 'admin@psgitech.ac.in',
    },
    {
      email: '26z317@psgitech.ac.in',
      studentName: 'Student 26Z317',
      busId: 'bus-r3',
      routeId: 'route-r3',
      stopId: 'stop-r3-tirupur',
      allocatedAt: nowTs,
      allocatedBy: 'admin@psgitech.ac.in',
    },
  ];

  const users: UserProfile[] = [
    {
      uid: 'uid-admin-psgitech',
      role: 'admin',
      name: 'PSG iTech Transport Admin',
      email: 'admin@psgitech.ac.in',
      routeId: null,
      stopId: null,
      notifications: { ...DEFAULT_NOTIFICATION_PREFERENCES },
      locale: 'en',
      createdAt: nowTs,
      isDemo: false,
    },
    {
      uid: 'uid-26z336-psgitech-ac-in',
      role: 'student',
      name: 'Soumith J.V',
      email: '26z336@psgitech.ac.in',
      rollNumber: '26Z336',
      department: 'CSE',
      address: 'Ganapathy, Coimbatore',
      routeId: 'route-r1',
      stopId: 'stop-r1-ganapathy',
      notifications: { ...DEFAULT_NOTIFICATION_PREFERENCES },
      locale: 'en',
      createdAt: nowTs,
      isDemo: false,
    },
    {
      uid: 'uid-26z723-psgitech-ac-in',
      role: 'student',
      name: 'Student 26Z723',
      email: '26z723@psgitech.ac.in',
      rollNumber: '26Z723',
      address: 'Annur, Coimbatore',
      routeId: 'route-r2',
      stopId: 'stop-r2-annur',
      notifications: { ...DEFAULT_NOTIFICATION_PREFERENCES },
      locale: 'en',
      createdAt: nowTs,
      isDemo: false,
    },
    {
      uid: 'uid-26z317-psgitech-ac-in',
      role: 'student',
      name: 'Student 26Z317',
      email: '26z317@psgitech.ac.in',
      rollNumber: '26Z317',
      address: 'Tirupur',
      routeId: 'route-r3',
      stopId: 'stop-r3-tirupur',
      notifications: { ...DEFAULT_NOTIFICATION_PREFERENCES },
      locale: 'en',
      createdAt: nowTs,
      isDemo: false,
    },
  ];

  // Live active trips positioned directly along each corridor road so real-time map tracking works immediately
  const livePositions: Record<string, { lat: number; lng: number; speedKmh: number; headingDeg: number }> = {
    'route-r1': { lat: 11.0312, lng: 76.9742, speedKmh: 34, headingDeg: 45 },
    'route-r2': { lat: 11.1782, lng: 77.0815, speedKmh: 38, headingDeg: 200 },
    'route-r3': { lat: 11.1505, lng: 77.2245, speedKmh: 42, headingDeg: 240 },
    'route-r4': { lat: 10.9278, lng: 76.9825, speedKmh: 40, headingDeg: 12 },
  };

  const trips: Trip[] = routes.map((route) => {
    const pos = livePositions[route.id] ?? {
      lat: route.stops[0]!.location.lat,
      lng: route.stops[0]!.location.lng,
      speedKmh: 32,
      headingDeg: 45,
    };
    const tripId = `trip-${route.code.toLowerCase()}`;
    const fix = {
      id: `fix-${route.code.toLowerCase()}-init`,
      tripId,
      busId: route.assignedBusId ?? `bus-${route.code.toLowerCase()}`,
      routeId: route.id,
      driverId: route.assignedDriverId ?? `driver-${route.code.toLowerCase()}`,
      lat: pos.lat,
      lng: pos.lng,
      speedKmh: pos.speedKmh,
      headingDeg: pos.headingDeg,
      accuracyM: 10,
      stationary: false,
      ts: nowTs,
      expireAt: nowTs + SEVEN_DAYS_MS,
    };
    const eta = computeStopEtas({
      route,
      currentLocation: fix,
      activeDelayMinutes: 0,
      nowTs,
    });
    return {
      id: tripId,
      routeId: route.id,
      busId: fix.busId,
      driverId: fix.driverId,
      status: 'active',
      startedAt: nowTs - 12 * 60 * 1000,
      endedAt: null,
      updatedAt: nowTs,
      currentLocation: fix,
      lastPassedStopIndex: eta.lastPassedStopIndex,
      nextStopIndex: eta.nextStopIndex,
      stopEtas: eta.stopEtas,
      activeDelayMinutes: 0,
      activeDelayReason: null,
      activeDelayNote: null,
      delayReports: [],
      sharingLocation: true,
      reachedCollege: eta.reachedCollege,
      offRoute: eta.snap.offRoute,
      isDemo: false,
    };
  });

  const notices: Notice[] = [
    {
      id: 'notice-welcome-psgitech',
      title: 'Evening Return Buses Depart at 16:45',
      message:
        'All R1–R4 evening return buses depart from PSG iTech Main Gate in reverse route order.',
      severity: 'info',
      routeId: null,
      createdBy: 'uid-admin-psgitech',
      createdByName: 'PSG iTech Transport Office',
      createdAt: nowTs,
      isDemo: false,
    },
  ];

  return {
    version: 2,
    updatedAt: nowTs,
    routes,
    buses,
    drivers,
    trips,
    notices,
    parentLinks: [],
    notifications: [],
    users,
    analytics: [],
    allocations,
    busChangeRequests: [],
    grievances: [],
    studentLocationSamples: [],
    routeProposals: [],
    attendance: [],
  };
}
