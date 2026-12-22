export type UserRole = 'student' | 'parent' | 'driver' | 'admin' | 'management';

export type TripStatus =
  | 'scheduled'
  | 'active'
  | 'paused'
  | 'delayed'
  | 'arrived'
  | 'ended';

export type DelayReason = 'traffic' | 'breakdown' | 'weather' | 'roadblock';

export type AlertType =
  | 'trip_started'
  | 'approaching_10m'
  | 'delay_over_10m'
  | 'route_change'
  | 'reached_college';

export type NoticeSeverity = 'info' | 'delay' | 'alert';

export type StatusDisplayCode =
  | 'not_started'
  | 'left_college'
  | 'stops_away'
  | 'arriving'
  | 'arrived'
  | 'delayed'
  | 'paused';

export type RouteDirection = 'to_college' | 'from_college';

export type SupportedLocale = 'en' | 'ta';

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface Bus {
  id: string;
  code: string;
  registrationNumber: string;
  capacity: number;
  model: string;
  assignedRouteId: string | null;
  assignedDriverId: string | null;
  active: boolean;
  isDemo?: boolean;
}

export interface Stop {
  id: string;
  name: string;
  landmark?: string;
  location: GeoPoint;
  isCampus?: boolean;
}

export interface RouteStop {
  stopId: string;
  name: string;
  landmark?: string;
  location: GeoPoint;
  sequence: number;
  scheduledTime: string; // HH:mm (24-hour)
  distanceFromStartKm: number;
  isCampus?: boolean;
}

export interface BusRoute {
  id: string;
  code: string;
  name: string;
  description: string;
  direction: RouteDirection;
  startTime: string; // HH:mm (24-hour)
  stops: RouteStop[];
  polyline: GeoPoint[];
  totalDistanceKm: number;
  historicalSpeedKmh: number;
  assignedBusId: string | null;
  assignedDriverId: string | null;
  active: boolean;
  isDemo?: boolean;
}

export interface DriverProfile {
  id: string;
  uid: string;
  name: string;
  email: string;
  phone: string;
  licenseNumber: string;
  staffRole?: 'driver' | 'conductor';
  assignedBusId: string | null;
  assignedRouteId: string | null;
  active: boolean;
  isDemo?: boolean;
}

export interface LocationFix {
  id?: string;
  tripId: string;
  busId: string;
  routeId: string;
  driverId: string;
  lat: number;
  lng: number;
  speedKmh: number;
  headingDeg: number;
  accuracyM: number;
  stationary?: boolean;
  ts: number; // Epoch ms
  expireAt: number; // Epoch ms (ts + 7 days TTL)
}

export interface DelayReport {
  id: string;
  tripId: string;
  routeId: string;
  busId: string;
  reportedBy: string;
  reason: DelayReason;
  delayMinutes: number;
  note?: string;
  createdAt: number;
  resolvedAt?: number | null;
}

export interface StopEta {
  stopId: string;
  stopName: string;
  sequence: number;
  etaMinutes: number;
  estimatedArrivalTs: number;
  distanceRemainingKm: number;
  passed: boolean;
  isNext: boolean;
}

export interface Trip {
  id: string;
  routeId: string;
  busId: string;
  driverId: string;
  status: TripStatus;
  startedAt: number | null;
  endedAt: number | null;
  updatedAt: number;
  currentLocation: LocationFix | null;
  lastPassedStopIndex: number;
  nextStopIndex: number;
  stopEtas: StopEta[];
  activeDelayMinutes: number;
  activeDelayReason: DelayReason | null;
  activeDelayNote?: string | null;
  delayReports: DelayReport[];
  sharingLocation: boolean;
  reachedCollege: boolean;
  offRoute?: boolean;
  isDemo?: boolean;
}

export interface NotificationPreferences {
  enabled: boolean;
  tripStarted: boolean;
  approaching10m: boolean;
  delayOver10m: boolean;
  routeChange: boolean;
  reachedCollege: boolean;
  emailAlerts?: boolean;
  smsAlerts?: boolean;
  /** Explicit opt-in consent allowing anonymized boarding location samples for route optimization */
  routeOptimizationConsent?: boolean;
  leadMinutes: number;
}

export interface UserProfile {
  uid: string;
  role: UserRole;
  name: string;
  email?: string;
  phone?: string;
  rollNumber?: string;
  department?: string;
  guardianName?: string;
  guardianPhone?: string;
  bloodGroup?: string;
  address?: string;
  seatNumber?: string;
  routeId: string | null;
  stopId: string | null;
  linkedStudentId?: string | null;
  parentInviteCode?: string | null;
  notifications: NotificationPreferences;
  locale: SupportedLocale;
  createdAt: number;
  isDemo?: boolean;
}

export interface ParentLink {
  code: string;
  studentUid: string;
  studentName: string;
  routeId: string;
  stopId: string;
  parentUid?: string | null;
  createdAt: number;
  expiresAt: number;
  active: boolean;
  isDemo?: boolean;
}

export interface Notice {
  id: string;
  title: string;
  message: string;
  severity: NoticeSeverity;
  routeId: string | null; // null = broadcast to all routes
  createdBy: string;
  createdByName: string;
  createdAt: number;
  expiresAt?: number | null;
  isDemo?: boolean;
}

export interface NotificationLogEntry {
  id: string;
  type: AlertType;
  tripId: string | null;
  routeId: string;
  stopId?: string | null;
  recipientUid?: string | null;
  title: string;
  body: string;
  sentAt: number;
  read: boolean;
}

export interface RouteAnalytics {
  routeId: string;
  routeName: string;
  busCode: string;
  totalTrips7d: number;
  onTimeRatePercent: number;
  avgDelayMinutes: number;
  avgSpeedKmh: number;
  activeRidersEstimate: number;
  lastUpdatedAt: number;
  isDemo?: boolean;
}

export interface StudentStatusSummary {
  code: StatusDisplayCode;
  label: string;
  sublabel: string;
  stopsAway: number;
  etaMinutes: number | null;
  progressPercent: number;
  delayMinutes: number;
  isApproaching: boolean;
  reachedCollege: boolean;
}

export const PSG_COLLEGE_EMAIL_DOMAIN = '@psgitech.ac.in';

export const PSGITECH_CAMPUS: GeoPoint = {
  lat: 11.0655,
  lng: 77.0928,
};

export function isPsgCollegeEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized.endsWith(PSG_COLLEGE_EMAIL_DOMAIN)) return false;
  const localPart = normalized.slice(0, -PSG_COLLEGE_EMAIL_DOMAIN.length);
  return /^[a-z0-9._%+-]+$/.test(localPart) && localPart.length >= 2;
}

export type BusChangeRequestStatus = 'pending' | 'approved' | 'rejected';

export interface StudentBusAllocation {
  email: string;
  studentName: string;
  busId: string;
  routeId: string;
  stopId: string | null;
  allocatedAt: number;
  allocatedBy: string;
}

export interface BusChangeRequest {
  id: string;
  studentEmail: string;
  studentName: string;
  fromRouteId: string | null;
  requestedRouteId: string;
  requestedBusId: string | null;
  travelDate: string;
  reason: string;
  status: BusChangeRequestStatus;
  createdAt: number;
  reviewedAt?: number | null;
  reviewedBy?: string | null;
  adminNote?: string | null;
}

export type GrievanceCategory =
  | 'delay'
  | 'safety'
  | 'bus_condition'
  | 'route_stop'
  | 'staff_behavior'
  | 'allocation'
  | 'other';

export type GrievancePriority = 'low' | 'medium' | 'high' | 'urgent';

export type GrievanceStatus = 'open' | 'in_progress' | 'resolved' | 'closed';

export interface GrievanceComment {
  id: string;
  authorName: string;
  authorRole: UserRole;
  text: string;
  createdAt: number;
}

export interface Grievance {
  id: string;
  ticketNo: string;
  submittedByEmail: string;
  submittedByName: string;
  submittedByRole: UserRole;
  routeId: string | null;
  busCode: string | null;
  category: GrievanceCategory;
  priority: GrievancePriority;
  status: GrievanceStatus;
  subject: string;
  description: string;
  escalated: boolean;
  resolutionNote: string;
  reviewedBy?: string | null;
  comments: GrievanceComment[];
  createdAt: number;
  updatedAt: number;
}

export interface StudentLocationSample {
  id: string;
  studentEmail: string;
  routeId: string;
  stopId: string | null;
  lat: number;
  lng: number;
  accuracyM: number;
  ts: number;
  expireAt: number;
}

export interface OptimizedRouteProposal {
  id: string;
  routeId: string;
  routeCode: string;
  analyzedAt: number;
  engine: string;
  sampleCount: number;
  consentedStudentsCount: number;
  currentDistanceKm: number;
  optimizedDistanceKm: number;
  estimatedTimeSavedMin: number;
  summary: string;
  recommendations: string[];
  optimizedStops: RouteStop[];
  optimizedPolyline: GeoPoint[];
  applied: boolean;
  appliedAt: number | null;
}

export type BusAttendanceStatus = 'in_bus' | 'left_bus';

export interface BusAttendanceRecord {
  id: string;
  studentEmail: string;
  studentUid: string;
  studentName: string;
  busCode: string;
  routeId: string;
  stopName: string | null;
  shift: 'morning' | 'evening';
  dateIso: string;
  status: BusAttendanceStatus;
  boardedAt: number;
  leftAt: number | null;
  updatedAt: number;
}
