import { z } from 'zod';

export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export const PARENT_INVITE_CODE_REGEX = /^[A-Z0-9]{6}$/;
export const TIME_24H_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export const userRoleSchema = z.enum(['student', 'parent', 'driver', 'admin']);

export const tripStatusSchema = z.enum([
  'scheduled',
  'active',
  'paused',
  'delayed',
  'arrived',
  'ended',
]);

export const delayReasonSchema = z.enum([
  'traffic',
  'breakdown',
  'weather',
  'roadblock',
]);

export const alertTypeSchema = z.enum([
  'trip_started',
  'approaching_10m',
  'delay_over_10m',
  'route_change',
  'reached_college',
]);

export const noticeSeveritySchema = z.enum(['info', 'delay', 'alert']);

export const routeDirectionSchema = z.enum(['to_college', 'from_college']);

export const supportedLocaleSchema = z.enum(['en', 'ta']);

export const geoPointSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
});

export const parentInviteCodeSchema = z
  .string()
  .regex(
    PARENT_INVITE_CODE_REGEX,
    'Invite code must be exactly 6 uppercase letters or digits (A-Z, 0-9)'
  );

export function normalizeInviteCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export const locationFixSchema = z
  .object({
    id: z.string().min(1).max(128).optional(),
    tripId: z.string().min(1).max(128),
    busId: z.string().min(1).max(64),
    routeId: z.string().min(1).max(64),
    driverId: z.string().min(1).max(128),
    lat: z.number().finite().min(-90).max(90),
    lng: z.number().finite().min(-180).max(180),
    speedKmh: z.number().finite().min(0).max(140),
    headingDeg: z.number().finite().min(0).max(360),
    accuracyM: z.number().finite().min(0).max(5000),
    stationary: z.boolean().optional(),
    ts: z.number().int().positive(),
    expireAt: z.number().int().positive(),
  })
  .refine((data) => data.expireAt >= data.ts, {
    message: 'expireAt must be greater than or equal to ts',
    path: ['expireAt'],
  })
  .refine((data) => data.expireAt <= data.ts + SEVEN_DAYS_MS + 60_000, {
    message: 'expireAt must not exceed the 7-day location retention window',
    path: ['expireAt'],
  });

export const delayReportInputSchema = z.object({
  tripId: z.string().min(1).max(128),
  routeId: z.string().min(1).max(64),
  busId: z.string().min(1).max(64),
  reason: delayReasonSchema,
  delayMinutes: z.number().int().min(1).max(180),
  note: z.string().trim().max(240).optional(),
});

export const noticeCreateSchema = z.object({
  title: z.string().trim().min(3).max(120),
  message: z.string().trim().min(5).max(500),
  severity: noticeSeveritySchema,
  routeId: z.string().min(1).max(64).nullable(),
  expiresAt: z.number().int().positive().nullable().optional(),
});

export const stopCreateSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  name: z.string().trim().min(2).max(100),
  landmark: z.string().trim().max(140).optional(),
  location: geoPointSchema,
  isCampus: z.boolean().optional(),
});

export const routeStopInputSchema = z.object({
  stopId: z.string().min(1).max(64),
  name: z.string().trim().min(2).max(100),
  landmark: z.string().trim().max(140).optional(),
  location: geoPointSchema,
  sequence: z.number().int().min(0).max(100),
  scheduledTime: z
    .string()
    .regex(TIME_24H_REGEX, 'Scheduled time must use 24-hour HH:mm format'),
  distanceFromStartKm: z.number().finite().min(0).max(300),
  isCampus: z.boolean().optional(),
});

export const routeCreateSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  code: z.string().trim().min(1).max(16),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().min(4).max(240),
  direction: routeDirectionSchema.default('to_college'),
  startTime: z
    .string()
    .regex(TIME_24H_REGEX, 'Start time must use 24-hour HH:mm format'),
  stops: z.array(routeStopInputSchema).min(2, 'A route requires at least 2 stops'),
  polyline: z
    .array(geoPointSchema)
    .min(2, 'A route polyline requires at least 2 coordinates'),
  historicalSpeedKmh: z.number().finite().min(8).max(60).default(26),
  assignedBusId: z.string().min(1).max(64).nullable().default(null),
  assignedDriverId: z.string().min(1).max(128).nullable().default(null),
  active: z.boolean().default(true),
});

export const busCreateSchema = z.object({
  id: z.string().min(1).max(64).optional(),
  code: z.string().trim().min(2).max(24),
  registrationNumber: z.string().trim().min(4).max(24),
  capacity: z.number().int().min(10).max(80),
  model: z.string().trim().min(2).max(80),
  assignedRouteId: z.string().min(1).max(64).nullable().default(null),
  assignedDriverId: z.string().min(1).max(128).nullable().default(null),
  active: z.boolean().default(true),
});

export const notificationPreferencesSchema = z.object({
  enabled: z.boolean(),
  tripStarted: z.boolean(),
  approaching10m: z.boolean(),
  delayOver10m: z.boolean(),
  routeChange: z.boolean(),
  reachedCollege: z.boolean(),
  leadMinutes: z.number().int().min(3).max(30).default(10),
  emailAlerts: z.boolean().optional(),
  smsAlerts: z.boolean().optional(),
  routeOptimizationConsent: z.boolean().optional(),
});

export const studentPreferencesSchema = z.object({
  routeId: z.string().min(1).max(64),
  stopId: z.string().min(1).max(64),
  notifications: notificationPreferencesSchema,
  locale: supportedLocaleSchema.default('en'),
});

export const tripStartSchema = z.object({
  routeId: z.string().min(1).max(64),
  busId: z.string().min(1).max(64),
  driverId: z.string().min(1).max(128),
});

export type LocationFixInput = z.infer<typeof locationFixSchema>;
export type DelayReportInput = z.infer<typeof delayReportInputSchema>;
export type NoticeCreateInput = z.infer<typeof noticeCreateSchema>;
export type StopCreateInput = z.infer<typeof stopCreateSchema>;
export type RouteStopInput = z.infer<typeof routeStopInputSchema>;
export type RouteCreateInput = z.infer<typeof routeCreateSchema>;
export type BusCreateInput = z.infer<typeof busCreateSchema>;
export type StudentPreferencesInput = z.infer<typeof studentPreferencesSchema>;
export type TripStartInput = z.infer<typeof tripStartSchema>;
