'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  Crosshair,
  Layers,
  LocateFixed,
  MapPin,
  Minus,
  Plus,
} from 'lucide-react';
import clsx from 'clsx';
import type * as MapLibreNS from 'maplibre-gl';
import { fetchRoadRoute, haversineDistanceKm } from '@bus-track/shared';
import { BusRoadLoader } from '../animations/BusRoadLoader';
import type { BusMarkerState, LatLngPoint, MapStopPoint } from '../types';

export interface HighlightSegmentSpec {
  from: LatLngPoint;
  to: LatLngPoint;
  color: string;
  /** When true and `to` is off the bus road, draws a clean dashed connector from the route into `to` so there is never a floating gap */
  connectToEndpoint?: boolean;
}

export interface BusLiveMapProps {
  stops: MapStopPoint[];
  routePath?: LatLngPoint[];
  coveredPath?: LatLngPoint[];
  /** Dynamic road-snapped highlight drawn strictly between `from` and `to` along the single route */
  highlightSegment?: HighlightSegmentSpec | null;
  /** When true, displays only Start/End pins (no intermediate stop clutter) for the clean 4-element student view */
  minimalEndpointsOnly?: boolean;
  /** Initial map basemap: high-res Satellite imagery or 3D Vector Street map */
  defaultViewMode?: 'satellite' | 'street';
  /** Start tilted in interactive 3D perspective */
  default3D?: boolean;
  bus?: BusMarkerState | null;
  buses?: BusMarkerState[];
  userLocation?: LatLngPoint | null;
  onLocateUser?: (coords: LatLngPoint) => void;
  routeColor?: string;
  selectedStopId?: string | null;
  userStopId?: string | null;
  onStopClick?: (stop: MapStopPoint) => void;
  editable?: boolean;
  onMapClick?: (coords: LatLngPoint) => void;
  draftPin?: LatLngPoint | null;
  center?: LatLngPoint;
  zoom?: number;
  followBus?: boolean;
  heightClassName?: string;
  ariaLabel?: string;
  className?: string;
  controlsPosition?: 'bottom-right' | 'top-right';
  borderless?: boolean;
}

const DEFAULT_CENTER: LatLngPoint = { lat: 11.0655, lng: 77.0928 };
const ROUTE_SOURCE_ID = 'wowbus-route-source';
const COVERED_SOURCE_ID = 'wowbus-covered-source';
const HIGHLIGHT_SOURCE_ID = 'wowbus-highlight-source';
const CONNECTOR_SOURCE_ID = 'wowbus-connector-source';
const MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

const SATELLITE_STYLE: MapLibreNS.StyleSpecification = {
  version: 8,
  sources: {
    'esri-satellite': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Imagery &copy; Esri',
    },
    'esri-roads': {
      type: 'raster',
      tiles: [
        'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
    },
    'esri-labels': {
      type: 'raster',
      tiles: [
        'https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
    },
  },
  layers: [
    {
      id: 'satellite-imagery',
      type: 'raster',
      source: 'esri-satellite',
    },
    {
      id: 'satellite-roads',
      type: 'raster',
      source: 'esri-roads',
      paint: { 'raster-opacity': 0.85 },
    },
    {
      id: 'satellite-labels',
      type: 'raster',
      source: 'esri-labels',
    },
  ],
};

const FALLBACK_STREET_STYLE: MapLibreNS.StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '&copy; OpenStreetMap contributors',
    },
  },
  layers: [
    {
      id: 'osm-tiles',
      type: 'raster',
      source: 'osm',
    },
  ],
};

function projectPointOntoPath(
  point: LatLngPoint,
  path: readonly LatLngPoint[],
): { segIndex: number; t: number; snapped: LatLngPoint } {
  if (path.length === 0) {
    return { segIndex: 0, t: 0, snapped: point };
  }
  if (path.length === 1) {
    return { segIndex: 0, t: 0, snapped: path[0]! };
  }

  let bestDistSq = Number.POSITIVE_INFINITY;
  let bestSeg = 0;
  let bestT = 0;
  let bestPoint: LatLngPoint = path[0]!;

  for (let i = 0; i < path.length - 1; i += 1) {
    const a = path[i]!;
    const b = path[i + 1]!;
    const cosLat = Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180);
    const ax = a.lng * cosLat;
    const ay = a.lat;
    const bx = b.lng * cosLat;
    const by = b.lat;
    const px = point.lng * cosLat;
    const py = point.lat;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t =
      lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;
    const candLat = a.lat + (b.lat - a.lat) * t;
    const candLng = a.lng + (b.lng - a.lng) * t;
    const ex = (point.lng - candLng) * cosLat;
    const ey = point.lat - candLat;
    const distSq = ex * ex + ey * ey;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestSeg = i;
      bestT = t;
      bestPoint = { lat: candLat, lng: candLng };
    }
  }

  return { segIndex: bestSeg, t: bestT, snapped: bestPoint };
}

/**
 * Slices the exact road-snapped sub-polyline between two points (`from` and `to`)
 * along the single route path so the highlight follows roads accurately.
 */
function sliceRouteSegment(
  path: readonly LatLngPoint[],
  from: LatLngPoint,
  to: LatLngPoint,
): { coords: [number, number][]; snappedFrom: LatLngPoint; snappedTo: LatLngPoint } {
  if (path.length < 2) {
    return {
      coords: [
        [from.lng, from.lat],
        [to.lng, to.lat],
      ],
      snappedFrom: from,
      snappedTo: to,
    };
  }

  const pA = projectPointOntoPath(from, path);
  const pB = projectPointOntoPath(to, path);

  const aScore = pA.segIndex + pA.t;
  const bScore = pB.segIndex + pB.t;
  const low = aScore <= bScore ? pA : pB;
  const high = aScore <= bScore ? pB : pA;

  const coords: [number, number][] = [[low.snapped.lng, low.snapped.lat]];

  for (let i = low.segIndex + 1; i <= high.segIndex; i += 1) {
    const pt = path[i];
    if (pt) {
      coords.push([pt.lng, pt.lat]);
    }
  }

  coords.push([high.snapped.lng, high.snapped.lat]);
  return {
    coords,
    snappedFrom: pA.snapped,
    snappedTo: pB.snapped,
  };
}

function buildEndpointMarkerEl(kind: 'start' | 'end', name: string): HTMLDivElement {
  const el = document.createElement('div');
  el.setAttribute('aria-label', `${kind === 'start' ? 'Start' : 'Destination'}: ${name}`);
  const bg = kind === 'start' ? '#0f172a' : '#6c1d45';
  const dot = kind === 'start' ? '#ffffff' : '#f2c966';
  const tag = kind === 'start' ? 'START' : 'END';
  el.innerHTML = `
    <span style="display:flex;align-items:center;gap:5px;background:${bg};color:#ffffff;padding:4px 10px;border-radius:9999px;border:2px solid #ffffff;box-shadow:0 6px 18px rgba(2,6,23,0.35);font-size:10px;font-weight:800;letter-spacing:0.06em;white-space:nowrap;">
      <span style="width:7px;height:7px;border-radius:9999px;background:${dot};"></span>
      ${tag}: ${escapeHtml(name)}
    </span>
  `;
  return el;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildWowBusMarkerEl(
  routeColor: string,
  isLive: boolean,
  busNumber?: string,
): HTMLDivElement {
  const wrapper = document.createElement('div');
  wrapper.style.position = 'relative';
  wrapper.style.display = 'flex';
  wrapper.style.alignItems = 'center';
  wrapper.style.justifyContent = 'center';

  if (busNumber) {
    const label = document.createElement('span');
    label.textContent = busNumber;
    label.style.position = 'absolute';
    label.style.bottom = 'calc(100% + 5px)';
    label.style.left = '50%';
    label.style.transform = 'translateX(-50%)';
    label.style.padding = '2px 8px';
    label.style.borderRadius = '9999px';
    label.style.background = '#020617';
    label.style.color = '#f2c966';
    label.style.fontSize = '10px';
    label.style.fontWeight = '800';
    label.style.letterSpacing = '0.04em';
    label.style.whiteSpace = 'nowrap';
    label.style.boxShadow = '0 4px 12px rgba(2,6,23,0.28)';
    wrapper.appendChild(label);
  }

  const badge = document.createElement('div');
  badge.className = `wowbus-marker${isLive ? ' is-live' : ''}`;
  badge.style.setProperty('--route-color', routeColor);
  badge.innerHTML =
    '<svg aria-hidden="true" viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="15" rx="3"/><path d="M6 9h12M8 14h.01M16 14h.01M8 18v2M16 18v2"/></svg>';
  badge.setAttribute('aria-label', busNumber ? `Live bus ${busNumber}` : 'Live college bus');

  wrapper.appendChild(badge);
  return wrapper;
}

function buildStopMarkerEl(options: {
  label?: number;
  passed: boolean;
  isUserStop: boolean;
  isSelected: boolean;
  name: string;
}): HTMLButtonElement {
  const { label, passed, isUserStop, isSelected, name } = options;
  const el = document.createElement('button');
  el.type = 'button';
  el.setAttribute('aria-label', isUserStop ? `${name} (Your stop)` : name);
  el.style.cursor = 'pointer';
  el.style.border = 'none';
  el.style.padding = '0';
  el.style.background = 'transparent';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';

  if (isUserStop || isSelected) {
    el.innerHTML = `
      <span style="display:flex;align-items:center;gap:4px;background:#6c1d45;color:#ffffff;padding:3px 9px;border-radius:9999px;border:2.5px solid #ffffff;box-shadow:0 6px 18px rgba(15,23,42,0.28);font-size:11px;font-weight:800;white-space:nowrap;">
        <span style="width:7px;height:7px;border-radius:9999px;background:#f2c966;"></span>
        ${escapeHtml(isUserStop ? 'Your stop' : name)}
      </span>
    `;
    return el;
  }

  const bg = passed ? '#059669' : '#ffffff';
  const color = passed ? '#ffffff' : '#0f172a';
  const border = passed ? '#ffffff' : '#0f172a';
  el.innerHTML = `
    <span style="width:24px;height:24px;border-radius:9999px;background:${bg};color:${color};border:2.5px solid ${border};box-shadow:0 4px 10px rgba(15,23,42,0.22);display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:800;">
      ${label !== undefined ? label : ''}
    </span>
  `;
  return el;
}

function buildDraftPinEl(): HTMLDivElement {
  const el = document.createElement('div');
  el.style.width = '30px';
  el.style.height = '30px';
  el.style.borderRadius = '9999px';
  el.style.background = '#6c1d45';
  el.style.border = '3px solid #ffffff';
  el.style.boxShadow = '0 6px 16px rgba(108,29,69,0.4)';
  el.style.display = 'grid';
  el.style.placeItems = 'center';
  el.innerHTML = '<span style="width:8px;height:8px;border-radius:9999px;background:#f2c966;"></span>';
  return el;
}

function buildUserLocationEl(): HTMLDivElement {
  const el = document.createElement('div');
  el.setAttribute('aria-label', 'Your current location');
  el.style.position = 'relative';
  el.style.width = '22px';
  el.style.height = '22px';
  el.style.display = 'grid';
  el.style.placeItems = 'center';
  el.innerHTML = `
    <span style="position:absolute;inset:-8px;border-radius:9999px;background:rgba(5,150,105,0.22);"></span>
    <span style="width:16px;height:16px;border-radius:9999px;background:#059669;border:3px solid #ffffff;box-shadow:0 3px 10px rgba(5,150,105,0.45);"></span>
  `;
  return el;
}

export function BusLiveMap({
  stops,
  routePath,
  coveredPath,
  highlightSegment,
  minimalEndpointsOnly = false,
  defaultViewMode = 'satellite',
  default3D = true,
  bus,
  buses,
  userLocation,
  onLocateUser,
  routeColor = '#059669',
  selectedStopId,
  userStopId,
  onStopClick,
  editable = false,
  onMapClick,
  draftPin,
  center,
  zoom = 13,
  followBus = false,
  heightClassName = 'h-[380px] sm:h-[440px]',
  ariaLabel = 'Live college bus route map',
  className,
  controlsPosition = 'bottom-right',
  borderless = false,
}: BusLiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const maplibreglRef = useRef<typeof MapLibreNS | null>(null);
  const mapRef = useRef<MapLibreNS.Map | null>(null);
  const stopMarkersRef = useRef<MapLibreNS.Marker[]>([]);
  const extraBusMarkersRef = useRef<MapLibreNS.Marker[]>([]);
  const primaryBusMarkerRef = useRef<MapLibreNS.Marker | null>(null);
  const draftMarkerRef = useRef<MapLibreNS.Marker | null>(null);
  const userMarkerRef = useRef<MapLibreNS.Marker | null>(null);
  const [internalUserLoc, setInternalUserLoc] = useState<LatLngPoint | null>(null);
  const effectiveUserLoc = userLocation ?? internalUserLoc;
  const busAnimRef = useRef<number | null>(null);
  const currentBusPosRef = useRef<{ lat: number; lng: number } | null>(null);
  const lastBusMetaRef = useRef<{ isLive: boolean; busNumber?: string; routeColor: string } | null>(
    null,
  );
  const hasFitBoundsRef = useRef(false);
  const onStopClickRef = useRef(onStopClick);
  const onMapClickRef = useRef(onMapClick);
  const streetStyleCacheRef = useRef<MapLibreNS.StyleSpecification | null>(null);

  const [isReady, setIsReady] = useState(false);
  const [styleLoaded, setStyleLoaded] = useState(false);
  const [styleRevision, setStyleRevision] = useState(0);
  const [mapUnavailable, setMapUnavailable] = useState(false);
  const [viewMode, setViewMode] = useState<'satellite' | 'street'>(defaultViewMode);
  const [is3D, setIs3D] = useState<boolean>(default3D);
  const [snappedRoadPath, setSnappedRoadPath] = useState<LatLngPoint[] | null>(null);

  onStopClickRef.current = onStopClick;
  onMapClickRef.current = onMapClick;

  const loadStreetStyle = useCallback(async (): Promise<MapLibreNS.StyleSpecification> => {
    if (streetStyleCacheRef.current) return streetStyleCacheRef.current;
    try {
      const res = await fetch(MAP_STYLE_URL, { signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        const json = (await res.json()) as MapLibreNS.StyleSpecification;
        streetStyleCacheRef.current = json;
        return json;
      }
    } catch {
      // Fall back cleanly when offline
    }
    return FALLBACK_STREET_STYLE;
  }, []);

  const ensureRouteLayers = useCallback((map: MapLibreNS.Map, color: string) => {
    if (!map.getSource(ROUTE_SOURCE_ID)) {
      map.addSource(ROUTE_SOURCE_ID, {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: [] },
        },
      });
      map.addLayer({
        id: 'wowbus-route-casing',
        type: 'line',
        source: ROUTE_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#ffffff',
          'line-width': 8.5,
          'line-opacity': 0.92,
        },
      });
      map.addLayer({
        id: 'wowbus-route-line',
        type: 'line',
        source: ROUTE_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#1F2328',
          'line-width': 4.5,
          'line-opacity': 0.88,
        },
      });
    }

    if (!map.getSource(COVERED_SOURCE_ID)) {
      map.addSource(COVERED_SOURCE_ID, {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: [] },
        },
      });
      map.addLayer({
        id: 'wowbus-covered-line',
        type: 'line',
        source: COVERED_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': color,
          'line-width': 5.5,
          'line-opacity': 1,
        },
      });
    }

    if (!map.getSource(HIGHLIGHT_SOURCE_ID)) {
      map.addSource(HIGHLIGHT_SOURCE_ID, {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: [] },
        },
      });
      map.addLayer({
        id: 'wowbus-highlight-casing',
        type: 'line',
        source: HIGHLIGHT_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#0f172a',
          'line-width': 10,
          'line-opacity': 0.85,
        },
      });
      map.addLayer({
        id: 'wowbus-highlight-line',
        type: 'line',
        source: HIGHLIGHT_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#F2B01E',
          'line-width': 6,
          'line-opacity': 1,
        },
      });
    }

    if (!map.getSource(CONNECTOR_SOURCE_ID)) {
      map.addSource(CONNECTOR_SOURCE_ID, {
        type: 'geojson',
        data: {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: [] },
        },
      });
      map.addLayer({
        id: 'wowbus-connector-casing',
        type: 'line',
        source: CONNECTOR_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#0f172a',
          'line-width': 7,
          'line-opacity': 0.7,
        },
      });
      map.addLayer({
        id: 'wowbus-connector-line',
        type: 'line',
        source: CONNECTOR_SOURCE_ID,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#F2B01E',
          'line-width': 4,
          'line-dasharray': [2, 2],
          'line-opacity': 0.95,
        },
      });
    }
  }, []);

  // Initialize MapLibre GL map once
  useEffect(() => {
    let disposed = false;

    async function initMap() {
      if (!containerRef.current || mapRef.current) return;
      const maplibregl = await import('maplibre-gl');
      if (disposed || !containerRef.current) return;

      maplibreglRef.current = maplibregl;
      if (typeof maplibregl.setWorkerUrl === 'function') {
        maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs');
      }
      const firstStop = stops[0];
      const initialCenter =
        center ??
        (bus ? { lat: bus.lat, lng: bus.lng } : undefined) ??
        (firstStop ? { lat: firstStop.lat, lng: firstStop.lng } : DEFAULT_CENTER);

      const resolvedStyle =
        defaultViewMode === 'satellite'
          ? SATELLITE_STYLE
          : await loadStreetStyle();
      if (disposed || !containerRef.current) return;

      let map: MapLibreNS.Map;
      try {
        map = new maplibregl.Map({
          container: containerRef.current,
          style: resolvedStyle,
          center: [initialCenter.lng, initialCenter.lat],
          zoom,
          pitch: default3D ? 52 : 0,
          bearing: default3D ? -14 : 0,
          maxPitch: 75,
          dragRotate: true,
          touchPitch: true,
          pitchWithRotate: true,
          attributionControl: false,
        });
      } catch {
        // WebGL unavailable or map failed to initialize — keep showing the BusRoadLoader cleanly
        if (!disposed) {
          setMapUnavailable(true);
        }
        return;
      }

      map.on('error', () => {
        // Prevent uncaught MapLibre tile/network errors when offline
      });

      map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');

      map.on('load', () => {
        if (disposed) return;
        ensureRouteLayers(map, routeColor);
        setMapUnavailable(false);
        setStyleLoaded(true);
        setStyleRevision((r) => r + 1);
      });

      mapRef.current = map;
      setIsReady(true);
    }

    void initMap();

    return () => {
      disposed = true;
      if (busAnimRef.current !== null) {
        cancelAnimationFrame(busAnimRef.current);
        busAnimRef.current = null;
      }
      stopMarkersRef.current.forEach((m) => m.remove());
      stopMarkersRef.current = [];
      extraBusMarkersRef.current.forEach((m) => m.remove());
      extraBusMarkersRef.current = [];
      primaryBusMarkerRef.current?.remove();
      primaryBusMarkerRef.current = null;
      draftMarkerRef.current?.remove();
      draftMarkerRef.current = null;
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
      currentBusPosRef.current = null;
      lastBusMetaRef.current = null;
      hasFitBoundsRef.current = false;
    };
    // Intentionally initialize once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Editable click-to-place stop handler for Admin
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isReady) return;

    const handleClick = (event: MapLibreNS.MapMouseEvent) => {
      if (!editable) return;
      onMapClickRef.current?.({
        lat: Number(event.lngLat.lat.toFixed(6)),
        lng: Number(event.lngLat.lng.toFixed(6)),
      });
    };

    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [editable, isReady]);

  // Auto-snap straight-line stop lists to real OpenStreetMap roads via free OSRM
  useEffect(() => {
    let cancelled = false;
    // If we already have a dense road polyline (more points than stops + 2), use it directly
    if (routePath && routePath.length > stops.length + 2) {
      setSnappedRoadPath(null);
      return;
    }
    if (stops.length < 2) {
      setSnappedRoadPath(null);
      return;
    }
    const waypoints = stops.map((s) => ({ lat: s.lat, lng: s.lng }));
    void fetchRoadRoute(waypoints).then((res) => {
      if (cancelled) return;
      if (res.snappedToRoads && res.polyline.length >= 2) {
        setSnappedRoadPath(res.polyline);
      } else {
        setSnappedRoadPath(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [routePath, stops]);

  // Update route polyline & stop markers
  useEffect(() => {
    const maplibregl = maplibreglRef.current;
    const map = mapRef.current;
    if (!maplibregl || !map || !isReady) return;

    const effectivePath =
      routePath && routePath.length > stops.length + 2
        ? routePath
        : snappedRoadPath && snappedRoadPath.length >= 2
          ? snappedRoadPath
          : routePath && routePath.length >= 2
            ? routePath
            : stops;

    const fullCoords: [number, number][] = effectivePath.map((p) => [p.lng, p.lat]);

    if (styleLoaded) {
      ensureRouteLayers(map, routeColor);
      const src = map.getSource(ROUTE_SOURCE_ID) as MapLibreNS.GeoJSONSource | undefined;
      if (src) {
        src.setData({
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: fullCoords,
          },
        });
      }
      if (map.getLayer('wowbus-covered-line')) {
        map.setPaintProperty('wowbus-covered-line', 'line-color', routeColor);
      }
    }

    // Refresh stop markers
    stopMarkersRef.current.forEach((m) => m.remove());
    stopMarkersRef.current = [];

    if (minimalEndpointsOnly) {
      // Clean 4-element mode: render ONLY Start & End endpoints (no cluttered middle circles)
      const firstStop = stops[0];
      const lastStop = stops.length > 1 ? stops[stops.length - 1] : undefined;
      if (firstStop) {
        const el = buildEndpointMarkerEl('start', firstStop.name);
        const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([firstStop.lng, firstStop.lat])
          .addTo(map);
        stopMarkersRef.current.push(marker);
      }
      if (lastStop) {
        const el = buildEndpointMarkerEl('end', lastStop.name);
        const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([lastStop.lng, lastStop.lat])
          .addTo(map);
        stopMarkersRef.current.push(marker);
      }
    } else {
      stops.forEach((stop, index) => {
        const isUser = Boolean(stop.isUserStop || (userStopId && stop.id === userStopId));
        const isSelected = Boolean(selectedStopId && stop.id === selectedStopId);
        const el = buildStopMarkerEl({
          label: stop.sequence ?? index + 1,
          passed: Boolean(stop.passed),
          isUserStop: isUser,
          isSelected,
          name: stop.name,
        });

        el.addEventListener('click', (e) => {
          e.stopPropagation();
          onStopClickRef.current?.(stop);
        });

        const etaLine =
          typeof stop.etaMinutes === 'number'
            ? `<div style="margin-top:3px;font-size:12px;font-weight:700;color:#059669;">ETA: ${
                stop.etaMinutes <= 0 ? 'Arriving' : `${Math.round(stop.etaMinutes)} min`
              }</div>`
            : '';
        const popup = new maplibregl.Popup({ offset: 16, closeButton: false }).setHTML(
          `<div><strong style="font-size:13px;color:#020617;">${escapeHtml(stop.name)}</strong>${etaLine}</div>`,
        );

        const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([stop.lng, stop.lat])
          .setPopup(popup)
          .addTo(map);
        stopMarkersRef.current.push(marker);
      });
    }

    if (!hasFitBoundsRef.current && fullCoords.length >= 2) {
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const bounds = new maplibregl.LngLatBounds();
      for (const coord of fullCoords) {
        bounds.extend(coord);
      }
      const isDesktop = (containerRef.current?.clientWidth ?? 0) >= 768;
      map.fitBounds(bounds, {
        padding: isDesktop
          ? { top: 90, bottom: 90, left: 460, right: 80 }
          : { top: 76, bottom: 72, left: 48, right: 48 },
        maxZoom: 15,
        duration: reducedMotion ? 0 : 650,
      });
      hasFitBoundsRef.current = true;
    }
  }, [
    stops,
    routePath,
    snappedRoadPath,
    routeColor,
    selectedStopId,
    userStopId,
    minimalEndpointsOnly,
    isReady,
    styleLoaded,
    styleRevision,
    ensureRouteLayers,
  ]);

  // Update covered path GeoJSON independently without recreating markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;

    const resolvedCovered: [number, number][] =
      highlightSegment
        ? []
        : coveredPath && coveredPath.length >= 2
          ? coveredPath.map((p) => [p.lng, p.lat])
          : minimalEndpointsOnly
            ? []
            : stops.filter((s) => s.passed).map((s) => [s.lng, s.lat]);

    if (!highlightSegment && !minimalEndpointsOnly && bus && resolvedCovered.length >= 1) {
      resolvedCovered.push([bus.lng, bus.lat]);
    }

    const src = map.getSource(COVERED_SOURCE_ID) as MapLibreNS.GeoJSONSource | undefined;
    if (src) {
      src.setData({
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: resolvedCovered.length >= 2 ? resolvedCovered : [],
        },
      });
    }
  }, [coveredPath, stops, bus, highlightSegment, minimalEndpointsOnly, styleLoaded, styleRevision]);

  // Dynamic boarding-aware highlight segment strictly along the single road route
  // + seamless connector to the user's current location dot so there is NEVER a floating gap
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleLoaded) return;
    ensureRouteLayers(map, routeColor);

    const src = map.getSource(HIGHLIGHT_SOURCE_ID) as MapLibreNS.GeoJSONSource | undefined;
    const connSrc = map.getSource(CONNECTOR_SOURCE_ID) as MapLibreNS.GeoJSONSource | undefined;
    if (!src) return;

    if (!highlightSegment) {
      src.setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: [] },
      });
      connSrc?.setData({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: [] },
      });
      return;
    }

    const effectivePath =
      routePath && routePath.length > stops.length + 2
        ? routePath
        : snappedRoadPath && snappedRoadPath.length >= 2
          ? snappedRoadPath
          : routePath && routePath.length >= 2
            ? routePath
            : stops;

    const sliced = sliceRouteSegment(
      effectivePath,
      highlightSegment.from,
      highlightSegment.to,
    );

    if (map.getLayer('wowbus-highlight-line')) {
      map.setPaintProperty('wowbus-highlight-line', 'line-color', highlightSegment.color);
    }
    if (map.getLayer('wowbus-connector-line')) {
      map.setPaintProperty('wowbus-connector-line', 'line-color', highlightSegment.color);
    }

    src.setData({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: sliced.coords.length >= 2 ? sliced.coords : [],
      },
    });

    // If destination (e.g. student's live GPS dot) is > 30m off the main road, connect the
    // nearest point on the bus route cleanly right into the center of the dot (zero gap!)
    const offRoadDistKm = haversineDistanceKm(sliced.snappedTo, highlightSegment.to);
    const shouldConnect = Boolean(highlightSegment.connectToEndpoint) && offRoadDistKm > 0.03;

    connSrc?.setData({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: shouldConnect
          ? [
              [sliced.snappedTo.lng, sliced.snappedTo.lat],
              [highlightSegment.to.lng, highlightSegment.to.lat],
            ]
          : [],
      },
    });
  }, [
    highlightSegment,
    routePath,
    snappedRoadPath,
    stops,
    routeColor,
    styleLoaded,
    styleRevision,
    ensureRouteLayers,
  ]);

  // Render optional Admin draft stop pin (draggable + smoothly fly map to searched/pinned spot)
  useEffect(() => {
    const maplibregl = maplibreglRef.current;
    const map = mapRef.current;
    if (!maplibregl || !map || !isReady) return;

    if (!draftPin) {
      draftMarkerRef.current?.remove();
      draftMarkerRef.current = null;
      return;
    }

    if (!draftMarkerRef.current) {
      const marker = new maplibregl.Marker({
        element: buildDraftPinEl(),
        anchor: 'center',
        draggable: editable,
      })
        .setLngLat([draftPin.lng, draftPin.lat])
        .addTo(map);

      if (editable) {
        marker.on('dragend', () => {
          const lngLat = marker.getLngLat();
          onMapClickRef.current?.({
            lat: Number(lngLat.lat.toFixed(6)),
            lng: Number(lngLat.lng.toFixed(6)),
          });
        });
      }
      draftMarkerRef.current = marker;
    } else {
      draftMarkerRef.current.setLngLat([draftPin.lng, draftPin.lat]);
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    map.flyTo({
      center: [draftPin.lng, draftPin.lat],
      zoom: Math.max(map.getZoom(), 15),
      duration: reducedMotion ? 0 : 700,
    });
  }, [draftPin, editable, isReady]);

  // Smoothly interpolate primary WOwBus marker via requestAnimationFrame,
  // snapped directly onto the road-snapped route line so the bus NEVER floats outside the road
  useEffect(() => {
    const maplibregl = maplibreglRef.current;
    const map = mapRef.current;
    if (!maplibregl || !map || !isReady) return;

    if (!bus) {
      if (busAnimRef.current !== null) {
        cancelAnimationFrame(busAnimRef.current);
        busAnimRef.current = null;
      }
      primaryBusMarkerRef.current?.remove();
      primaryBusMarkerRef.current = null;
      currentBusPosRef.current = null;
      lastBusMetaRef.current = null;
      return;
    }

    const effectivePath =
      routePath && routePath.length > stops.length + 2
        ? routePath
        : snappedRoadPath && snappedRoadPath.length >= 2
          ? snappedRoadPath
          : routePath && routePath.length >= 2
            ? routePath
            : stops;

    let targetLat = bus.lat;
    let targetLng = bus.lng;
    if (effectivePath.length >= 2) {
      const projected = projectPointOntoPath({ lat: bus.lat, lng: bus.lng }, effectivePath);
      const distKm = haversineDistanceKm({ lat: bus.lat, lng: bus.lng }, projected.snapped);
      // Lock bus marker cleanly onto the road line whenever within 2.5 km of the route corridor
      if (distKm <= 2.5) {
        targetLat = projected.snapped.lat;
        targetLng = projected.snapped.lng;
      }
    }

    const isLive = bus.isLive !== false;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const metaChanged =
      !lastBusMetaRef.current ||
      lastBusMetaRef.current.isLive !== isLive ||
      lastBusMetaRef.current.busNumber !== bus.busNumber ||
      lastBusMetaRef.current.routeColor !== routeColor;

    if (!primaryBusMarkerRef.current || metaChanged) {
      primaryBusMarkerRef.current?.remove();
      const el = buildWowBusMarkerEl(routeColor, isLive, bus.busNumber);
      primaryBusMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([targetLng, targetLat])
        .addTo(map);
      currentBusPosRef.current = { lat: targetLat, lng: targetLng };
      lastBusMetaRef.current = { isLive, busNumber: bus.busNumber, routeColor };
      if (followBus) {
        map.easeTo({ center: [targetLng, targetLat], duration: reducedMotion ? 0 : 450 });
      }
      return;
    }

    const marker = primaryBusMarkerRef.current;
    const prev = currentBusPosRef.current ?? { lat: targetLat, lng: targetLng };

    if (busAnimRef.current !== null) {
      cancelAnimationFrame(busAnimRef.current);
      busAnimRef.current = null;
    }

    if (reducedMotion) {
      marker.setLngLat([targetLng, targetLat]);
      if (currentBusPosRef.current) {
        currentBusPosRef.current.lat = targetLat;
        currentBusPosRef.current.lng = targetLng;
      }
      if (followBus) {
        map.jumpTo({ center: [targetLng, targetLat] });
      }
      return;
    }

    const startTime = performance.now();
    const duration = 750;
    const startLat = prev.lat;
    const startLng = prev.lng;

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const nextLat = startLat + (targetLat - startLat) * eased;
      const nextLng = startLng + (targetLng - startLng) * eased;

      marker.setLngLat([nextLng, nextLat]);
      if (currentBusPosRef.current) {
        currentBusPosRef.current.lat = nextLat;
        currentBusPosRef.current.lng = nextLng;
      }
      if (t < 1) {
        busAnimRef.current = requestAnimationFrame(step);
      } else {
        busAnimRef.current = null;
      }
    };

    busAnimRef.current = requestAnimationFrame(step);
    if (followBus) {
      map.easeTo({ center: [targetLng, targetLat], duration: 550 });
    }
  }, [bus, routePath, snappedRoadPath, stops, routeColor, followBus, isReady]);

  // Render optional multi-bus markers (for Admin Fleet Overview)
  useEffect(() => {
    const maplibregl = maplibreglRef.current;
    const map = mapRef.current;
    if (!maplibregl || !map || !isReady) return;

    extraBusMarkersRef.current.forEach((m) => m.remove());
    extraBusMarkersRef.current = [];
    if (!buses || buses.length === 0) return;

    buses.forEach((item, idx) => {
      const color = idx === 0 ? '#059669' : idx === 1 ? '#6c1d45' : '#0f172a';
      const el = buildWowBusMarkerEl(color, item.isLive !== false, item.busNumber);
      const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([item.lng, item.lat])
        .addTo(map);
      extraBusMarkersRef.current.push(marker);
    });
  }, [buses, isReady]);

  // Render live user current-location marker
  useEffect(() => {
    const maplibregl = maplibreglRef.current;
    const map = mapRef.current;
    if (!maplibregl || !map || !isReady) return;

    if (!effectiveUserLoc) {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      return;
    }

    if (!userMarkerRef.current) {
      const popup = new maplibregl.Popup({ offset: 14, closeButton: false }).setHTML(
        '<div><strong style="font-size:12px;color:#020617;">Your current location</strong></div>',
      );
      userMarkerRef.current = new maplibregl.Marker({
        element: buildUserLocationEl(),
        anchor: 'center',
      })
        .setLngLat([effectiveUserLoc.lng, effectiveUserLoc.lat])
        .setPopup(popup)
        .addTo(map);
    } else {
      userMarkerRef.current.setLngLat([effectiveUserLoc.lng, effectiveUserLoc.lat]);
    }
  }, [effectiveUserLoc, isReady]);

  const handleLocateMe = useCallback(() => {
    const map = mapRef.current;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (effectiveUserLoc && map) {
      map.easeTo({
        center: [effectiveUserLoc.lng, effectiveUserLoc.lat],
        zoom: Math.max(map.getZoom(), 15),
        duration: reducedMotion ? 0 : 500,
      });
    }

    if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords: LatLngPoint = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          };
          setInternalUserLoc(coords);
          onLocateUser?.(coords);
          map?.easeTo({
            center: [coords.lng, coords.lat],
            zoom: 15,
            duration: reducedMotion ? 0 : 500,
          });
        },
        () => undefined,
        { enableHighAccuracy: true, timeout: 8000 },
      );
    }
  }, [effectiveUserLoc, onLocateUser]);

  const handleRecenter = useCallback(() => {
    const map = mapRef.current;
    const maplibregl = maplibreglRef.current;
    if (!map || !maplibregl) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (bus) {
      map.easeTo({
        center: [bus.lng, bus.lat],
        zoom: Math.max(map.getZoom(), 14),
        duration: reducedMotion ? 0 : 450,
      });
      return;
    }
    if (stops.length >= 2) {
      const bounds = new maplibregl.LngLatBounds();
      stops.forEach((s) => bounds.extend([s.lng, s.lat]));
      map.fitBounds(bounds, {
        padding: 64,
        maxZoom: 15,
        duration: reducedMotion ? 0 : 450,
      });
    }
  }, [bus, stops]);

  const handleZoomIn = useCallback(() => {
    mapRef.current?.zoomIn();
  }, []);

  const handleZoomOut = useCallback(() => {
    mapRef.current?.zoomOut();
  }, []);

  const handleToggleViewMode = useCallback(async () => {
    const map = mapRef.current;
    if (!map) return;
    const nextMode: 'satellite' | 'street' =
      viewMode === 'satellite' ? 'street' : 'satellite';
    setViewMode(nextMode);
    const nextStyle =
      nextMode === 'satellite' ? SATELLITE_STYLE : await loadStreetStyle();
    map.once('style.load', () => {
      ensureRouteLayers(map, routeColor);
      setStyleRevision((r) => r + 1);
    });
    map.setStyle(nextStyle);
  }, [viewMode, loadStreetStyle, ensureRouteLayers, routeColor]);

  const handleToggle3D = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const next3D = !is3D;
    setIs3D(next3D);
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.easeTo({
      pitch: next3D ? 52 : 0,
      bearing: next3D ? -14 : 0,
      duration: reducedMotion ? 0 : 450,
    });
  }, [is3D]);

  return (
    <div
      className={clsx(
        'relative w-full overflow-hidden bg-[#dfe8e5]',
        !borderless && 'rounded-[24px] border border-slate-200/90 shadow-sm',
        heightClassName,
        className,
      )}
      role="region"
      aria-label={ariaLabel}
    >
      <div ref={containerRef} className="h-full w-full" />

      {(!isReady || !styleLoaded || mapUnavailable) && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 z-20 flex items-center justify-center bg-[#eef3f1]"
        >
          <BusRoadLoader
            size="md"
            label={
              mapUnavailable
                ? 'Loading map — reconnecting to live map...'
                : 'Loading live bus map...'
            }
          />
        </div>
      )}

      {editable && isReady && styleLoaded && !mapUnavailable && (
        <div className="pointer-events-none absolute left-4 top-4 z-20 inline-flex items-center gap-1.5 rounded-full bg-[#6c1d45] px-3.5 py-1.5 text-xs font-bold text-white shadow-lg">
          <MapPin className="h-3.5 w-3.5 text-[#f2c966]" aria-hidden="true" />
          <span>Click map to place stop pin</span>
        </div>
      )}

      {isReady && styleLoaded && !mapUnavailable && (
        <div
          className={clsx(
            'absolute right-3 z-20 flex flex-col gap-2 sm:right-4',
            controlsPosition === 'top-right' ? 'top-20' : 'bottom-16 md:bottom-20',
          )}
        >
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="Zoom in"
            title="Zoom in"
            className="flex h-10 w-10 items-center justify-center rounded-[14px] border border-white/80 bg-white/95 text-slate-900 shadow-lg shadow-slate-900/10 backdrop-blur-md transition-transform hover:-translate-y-0.5"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            aria-label="Zoom out"
            title="Zoom out"
            className="flex h-10 w-10 items-center justify-center rounded-[14px] border border-white/80 bg-white/95 text-slate-900 shadow-lg shadow-slate-900/10 backdrop-blur-md transition-transform hover:-translate-y-0.5"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => void handleToggleViewMode()}
            aria-label={
              viewMode === 'satellite'
                ? 'Switch to street map'
                : 'Switch to satellite view'
            }
            title={
              viewMode === 'satellite'
                ? 'Satellite View (tap for Street)'
                : 'Street View (tap for Satellite)'
            }
            className={clsx(
              'flex h-10 w-10 items-center justify-center rounded-[14px] border shadow-lg shadow-slate-900/10 backdrop-blur-md transition-transform hover:-translate-y-0.5',
              viewMode === 'satellite'
                ? 'border-[#6c1d45] bg-[#6c1d45] text-[#f2c966]'
                : 'border-white/80 bg-white/95 text-slate-900',
            )}
          >
            <Layers className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleToggle3D}
            aria-label={is3D ? 'Switch to 2D flat map' : 'Switch to 3D tilted map'}
            title={is3D ? '3D View Active (tap for 2D)' : '2D View (tap for 3D)'}
            className={clsx(
              'flex h-10 w-10 items-center justify-center rounded-[14px] border text-[11px] font-extrabold shadow-lg shadow-slate-900/10 backdrop-blur-md transition-transform hover:-translate-y-0.5',
              is3D
                ? 'border-slate-900 bg-slate-950 text-[#f2c966]'
                : 'border-white/80 bg-white/95 text-slate-900',
            )}
          >
            {is3D ? '3D' : <Box className="h-4 w-4" aria-hidden="true" />}
          </button>
          <button
            type="button"
            onClick={handleLocateMe}
            aria-label="Center on my current location"
            title="My current location"
            className="flex h-10 w-10 items-center justify-center rounded-[14px] border border-white/80 bg-white/95 text-emerald-700 shadow-lg shadow-slate-900/10 backdrop-blur-md transition-transform hover:-translate-y-0.5"
          >
            <Crosshair className="h-4 w-4" aria-hidden="true" />
          </button>
          {(bus || stops.length > 0) && (
            <button
              type="button"
              onClick={handleRecenter}
              aria-label={bus ? 'Center map on bus' : 'Fit route stops in view'}
              title={bus ? 'Center on bus' : 'Fit route'}
              className="flex h-10 w-10 items-center justify-center rounded-[14px] border border-white/80 bg-white/95 text-[#6c1d45] shadow-lg shadow-slate-900/10 backdrop-blur-md transition-transform hover:-translate-y-0.5"
            >
              <LocateFixed className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
