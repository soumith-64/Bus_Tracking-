import type { GeoPoint } from '../types/index.js';
import { computePolylineDistanceKm } from './index.js';

export interface RoadRouteResult {
  polyline: GeoPoint[];
  totalDistanceKm: number;
  durationMinutes: number | null;
  snappedToRoads: boolean;
}

const DEFAULT_OSRM_BASE_URL = 'https://router.project-osrm.org';
const MAX_POLYLINE_POINTS = 450;

const routeCache = new Map<string, RoadRouteResult>();

function cacheKeyForPoints(points: GeoPoint[]): string {
  return points
    .map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`)
    .join('|');
}

function downsamplePoints(points: GeoPoint[], maxPoints: number): GeoPoint[] {
  if (points.length <= maxPoints) return points;
  const result: GeoPoint[] = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints - 1; i += 1) {
    const idx = Math.round(i * step);
    const pt = points[idx];
    if (pt) result.push(pt);
  }
  const last = points[points.length - 1];
  if (last) result.push(last);
  return result;
}

/**
 * Fetches a real road-following driving route between ordered stops using the free
 * OpenStreetMap OSRM routing API (no API key or paid billing required).
 * Falls back gracefully to straight segments if offline or unreachable.
 */
export async function fetchRoadRoute(
  stops: GeoPoint[],
  baseUrl?: string
): Promise<RoadRouteResult> {
  if (stops.length < 2) {
    return {
      polyline: [...stops],
      totalDistanceKm: 0,
      durationMinutes: null,
      snappedToRoads: false,
    };
  }

  const key = cacheKeyForPoints(stops);
  const cached = routeCache.get(key);
  if (cached) return cached;

  const fallback: RoadRouteResult = {
    polyline: [...stops],
    totalDistanceKm: computePolylineDistanceKm(stops),
    durationMinutes: null,
    snappedToRoads: false,
  };

  if (typeof fetch !== 'function') {
    return fallback;
  }

  const resolvedBase = (
    baseUrl ||
    (typeof process !== 'undefined' ? process.env?.NEXT_PUBLIC_OSRM_BASE_URL : undefined) ||
    DEFAULT_OSRM_BASE_URL
  ).replace(/\/+$/, '');

  const coordString = stops
    .map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`)
    .join(';');

  const url = `${resolvedBase}/route/v1/driving/${coordString}?overview=full&geometries=geojson&steps=false`;

  try {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 6500) : null;

    const resp = await fetch(url, {
      signal: controller?.signal,
      headers: { Accept: 'application/json' },
    });

    if (timer) clearTimeout(timer);
    if (!resp.ok) return fallback;

    const json = (await resp.json()) as {
      code?: string;
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: {
          type?: string;
          coordinates?: Array<[number, number]>;
        };
      }>;
    };

    const primary = json.routes?.[0];
    const coords = primary?.geometry?.coordinates;
    if (json.code !== 'Ok' || !Array.isArray(coords) || coords.length < 2) {
      return fallback;
    }

    const rawPoints: GeoPoint[] = coords.map(([lng, lat]) => ({
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
    }));
    const polyline = downsamplePoints(rawPoints, MAX_POLYLINE_POINTS);
    const totalDistanceKm =
      typeof primary?.distance === 'number' && primary.distance > 0
        ? Number((primary.distance / 1000).toFixed(2))
        : computePolylineDistanceKm(polyline);
    const durationMinutes =
      typeof primary?.duration === 'number' && primary.duration > 0
        ? Math.round(primary.duration / 60)
        : null;

    const result: RoadRouteResult = {
      polyline,
      totalDistanceKm,
      durationMinutes,
      snappedToRoads: true,
    };
    routeCache.set(key, result);
    return result;
  } catch {
    return fallback;
  }
}
