'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LocateFixed, MapPin, Minus, Plus } from 'lucide-react';
import clsx from 'clsx';
import type * as LeafletNS from 'leaflet';
import { BusRoadLoader } from '../animations/BusRoadLoader';
import type { BusMarkerState, LatLngPoint, MapStopPoint } from '../types';

export interface BusLiveMapProps {
  stops: MapStopPoint[];
  routePath?: LatLngPoint[];
  coveredPath?: LatLngPoint[];
  bus?: BusMarkerState | null;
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
}

const DEFAULT_CENTER: LatLngPoint = { lat: 13.0827, lng: 80.2707 };

function shortestAngleDelta(from: number, to: number): number {
  const diff = ((to - from + 540) % 360) - 180;
  return diff;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildBusMarkerHtml(bearing: number, isLive: boolean, busNumber?: string): string {
  const pulseRing = isLive
    ? `<span class="bus-live-pulse" style="position:absolute;inset:-6px;border-radius:9999px;border:2.5px solid #F2B01E;pointer-events:none;"></span>`
    : '';
  const badge = busNumber
    ? `<span style="position:absolute;top:-22px;left:50%;transform:translateX(-50%);background:#1F2328;color:#F2B01E;font-family:var(--font-display,sans-serif);font-size:10px;font-weight:700;padding:1px 6px;border-radius:9999px;white-space:nowrap;border:1px solid #F2B01E;">${escapeHtml(busNumber)}</span>`
    : '';

  return `
    <div style="position:relative;width:42px;height:42px;display:flex;align-items:center;justify-content:center;">
      ${pulseRing}
      ${badge}
      <div data-bus-rotator style="width:38px;height:38px;display:flex;align-items:center;justify-content:center;transform:rotate(${bearing}deg);">
        <svg width="36" height="36" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="18" cy="18" r="16" fill="#1F2328" stroke="#FFFFFF" stroke-width="2.2"/>
          <rect x="11" y="7" width="14" height="22" rx="4" fill="#F2B01E" stroke="#1F2328" stroke-width="1.4"/>
          <rect x="13" y="9.5" width="10" height="4.5" rx="1.4" fill="#1F2328"/>
          <rect x="13" y="22.5" width="10" height="3" rx="1" fill="#1F2328" opacity="0.8"/>
          <polygon points="18,2 21.5,7 14.5,7" fill="#F2B01E"/>
        </svg>
      </div>
    </div>
  `;
}

function buildStopMarkerHtml(options: {
  label?: number;
  passed: boolean;
  isUserStop: boolean;
  isSelected: boolean;
}): string {
  const { label, passed, isUserStop, isSelected } = options;
  if (isUserStop || isSelected) {
    return `
      <div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
        <svg width="26" height="26" viewBox="0 0 26 26" fill="none" xmlns="http://www.w3.org/2000/svg">
          <circle cx="13" cy="13" r="11" fill="#F2B01E" stroke="#1F2328" stroke-width="2.4"/>
          <circle cx="13" cy="13" r="4" fill="#1F2328"/>
        </svg>
      </div>
    `;
  }

  const bg = passed ? '#F2B01E' : '#FFFFFF';
  const stroke = passed ? '#1F2328' : '#2A2E35';
  const textColor = '#1F2328';

  return `
    <div style="width:22px;height:22px;border-radius:9999px;background:${bg};border:2px solid ${stroke};display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;color:${textColor};font-family:var(--font-display,sans-serif);">
      ${label !== undefined ? label : ''}
    </div>
  `;
}

function buildDraftPinHtml(): string {
  return `
    <div style="width:30px;height:30px;display:flex;align-items:center;justify-content:center;">
      <svg width="28" height="28" viewBox="0 0 28 28" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="14" cy="14" r="11" fill="#C2410C" stroke="#FFFFFF" stroke-width="2.4"/>
        <circle cx="14" cy="14" r="4" fill="#FFFFFF"/>
      </svg>
    </div>
  `;
}

export function BusLiveMap({
  stops,
  routePath,
  coveredPath,
  bus,
  selectedStopId,
  userStopId,
  onStopClick,
  editable = false,
  onMapClick,
  draftPin,
  center,
  zoom = 13,
  followBus = false,
  heightClassName = 'h-[360px] sm:h-[420px]',
  ariaLabel = 'Live college bus route map',
  className,
}: BusLiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const leafletRef = useRef<typeof LeafletNS | null>(null);
  const mapRef = useRef<LeafletNS.Map | null>(null);
  const routeLayerRef = useRef<LeafletNS.LayerGroup | null>(null);
  const coveredPolylineRef = useRef<LeafletNS.Polyline | null>(null);
  const stopsLayerRef = useRef<LeafletNS.LayerGroup | null>(null);
  const draftMarkerRef = useRef<LeafletNS.Marker | null>(null);
  const busMarkerRef = useRef<LeafletNS.Marker | null>(null);
  const lastBusMetaRef = useRef<{ isLive: boolean; busNumber?: string } | null>(null);

  const busAnimRef = useRef<number | null>(null);
  const currentBusPosRef = useRef<{ lat: number; lng: number; bearing: number } | null>(null);
  const onStopClickRef = useRef(onStopClick);
  const onMapClickRef = useRef(onMapClick);
  const hasFitBoundsRef = useRef(false);

  const [isReady, setIsReady] = useState(false);

  onStopClickRef.current = onStopClick;
  onMapClickRef.current = onMapClick;

  // Initialize Leaflet dynamically on client only
  useEffect(() => {
    let cancelled = false;

    async function initMap() {
      if (!containerRef.current || mapRef.current) return;
      const L = await import('leaflet');
      if (cancelled || !containerRef.current) return;

      leafletRef.current = L;
      const firstStop = stops[0];
      const initialCenter =
        center ??
        (bus ? { lat: bus.lat, lng: bus.lng } : undefined) ??
        (firstStop ? { lat: firstStop.lat, lng: firstStop.lng } : DEFAULT_CENTER);

      const map = L.map(containerRef.current, {
        center: [initialCenter.lat, initialCenter.lng],
        zoom,
        zoomControl: false,
        attributionControl: true,
      });

      L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
        maxZoom: 19,
        subdomains: 'abcd',
      }).addTo(map);

      routeLayerRef.current = L.layerGroup().addTo(map);
      stopsLayerRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;

      setIsReady(true);
    }

    void initMap();

    return () => {
      cancelled = true;
      if (busAnimRef.current !== null) {
        cancelAnimationFrame(busAnimRef.current);
        busAnimRef.current = null;
      }
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      routeLayerRef.current = null;
      coveredPolylineRef.current = null;
      stopsLayerRef.current = null;
      busMarkerRef.current = null;
      lastBusMetaRef.current = null;
      draftMarkerRef.current = null;
      currentBusPosRef.current = null;
      hasFitBoundsRef.current = false;
    };
    // Intentionally initialize once per mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Wire editable click-to-place handler
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !isReady) return;

    const handleClick = (event: LeafletNS.LeafletMouseEvent) => {
      if (!editable) return;
      onMapClickRef.current?.({
        lat: Number(event.latlng.lat.toFixed(6)),
        lng: Number(event.latlng.lng.toFixed(6)),
      });
    };

    map.on('click', handleClick);
    return () => {
      map.off('click', handleClick);
    };
  }, [editable, isReady]);

  // Render route polylines & stop markers
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const routeLayer = routeLayerRef.current;
    const stopsLayer = stopsLayerRef.current;
    if (!L || !map || !routeLayer || !stopsLayer || !isReady) return;

    routeLayer.clearLayers();
    stopsLayer.clearLayers();

    const fullCoords: [number, number][] =
      routePath && routePath.length >= 2
        ? routePath.map((p) => [p.lat, p.lng])
        : stops.map((s) => [s.lat, s.lng]);

    if (fullCoords.length >= 2) {
      // Base charcoal asphalt route line
      L.polyline(fullCoords, {
        color: '#2A2E35',
        weight: 5,
        opacity: 0.88,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(routeLayer);

      // Subtle dashed road centerline
      L.polyline(fullCoords, {
        color: '#FFFFFF',
        weight: 1.5,
        opacity: 0.55,
        dashArray: '6 8',
      }).addTo(routeLayer);
    }

    // Stop markers
    stops.forEach((stop, index) => {
      const isUser = Boolean(stop.isUserStop || (userStopId && stop.id === userStopId));
      const isSelected = Boolean(selectedStopId && stop.id === selectedStopId);
      const size = isUser || isSelected ? 28 : 22;

      const icon = L.divIcon({
        className: 'bus-marker-icon',
        html: buildStopMarkerHtml({
          label: stop.sequence ?? index + 1,
          passed: Boolean(stop.passed),
          isUserStop: isUser,
          isSelected,
        }),
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const marker = L.marker([stop.lat, stop.lng], {
        icon,
        title: stop.name,
        keyboard: true,
      });

      const etaLine =
        typeof stop.etaMinutes === 'number'
          ? `<div style="margin-top:2px;font-size:11px;color:#57606A;">ETA: ${
              stop.etaMinutes <= 0 ? 'Arriving' : `${Math.round(stop.etaMinutes)} min`
            }</div>`
          : '';
      const userTag = isUser
        ? `<span style="display:inline-block;margin-left:6px;background:#F2B01E;color:#1F2328;padding:0 6px;border-radius:9999px;font-size:10px;font-weight:700;">Your stop</span>`
        : '';

      marker.bindPopup(
        `<div style="font-family:var(--font-body,sans-serif);padding:2px 0;">
          <strong style="font-size:13px;">${escapeHtml(stop.name)}</strong>${userTag}
          ${etaLine}
        </div>`,
      );

      marker.on('click', () => {
        onStopClickRef.current?.(stop);
      });

      marker.addTo(stopsLayer);
    });

    // Fit bounds cleanly on first data load
    if (!hasFitBoundsRef.current && fullCoords.length >= 2) {
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const bounds = L.latLngBounds(fullCoords);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15, animate: !reducedMotion });
      hasFitBoundsRef.current = true;
    }
  }, [stops, routePath, selectedStopId, userStopId, isReady]);

  // Update covered amber overlay independently without tearing down route/stop layers
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map || !isReady) return;

    const resolvedCovered: [number, number][] =
      coveredPath && coveredPath.length >= 2
        ? coveredPath.map((p) => [p.lat, p.lng])
        : stops.filter((s) => s.passed).map((s) => [s.lat, s.lng]);

    if (bus && resolvedCovered.length >= 1) {
      resolvedCovered.push([bus.lat, bus.lng]);
    }

    if (resolvedCovered.length < 2) {
      if (coveredPolylineRef.current) {
        coveredPolylineRef.current.remove();
        coveredPolylineRef.current = null;
      }
      return;
    }

    if (!coveredPolylineRef.current) {
      coveredPolylineRef.current = L.polyline(resolvedCovered, {
        color: '#F2B01E',
        weight: 5.5,
        opacity: 1,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(map);
    } else {
      coveredPolylineRef.current.setLatLngs(resolvedCovered);
    }
  }, [coveredPath, stops, bus, isReady]);

  // Render optional Admin draft pin
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map || !isReady) return;

    if (!draftPin) {
      if (draftMarkerRef.current) {
        draftMarkerRef.current.remove();
        draftMarkerRef.current = null;
      }
      return;
    }

    if (!draftMarkerRef.current) {
      const icon = L.divIcon({
        className: 'bus-marker-icon',
        html: buildDraftPinHtml(),
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });
      draftMarkerRef.current = L.marker([draftPin.lat, draftPin.lng], {
        icon,
        zIndexOffset: 700,
      }).addTo(map);
    } else {
      draftMarkerRef.current.setLatLng([draftPin.lat, draftPin.lng]);
    }
  }, [draftPin, isReady]);

  // Smoothly interpolate yellow bus marker via requestAnimationFrame
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map || !isReady) return;

    if (!bus) {
      if (busAnimRef.current !== null) {
        cancelAnimationFrame(busAnimRef.current);
        busAnimRef.current = null;
      }
      if (busMarkerRef.current) {
        busMarkerRef.current.remove();
        busMarkerRef.current = null;
      }
      currentBusPosRef.current = null;
      return;
    }

    const targetLat = bus.lat;
    const targetLng = bus.lng;
    const targetBearing = bus.bearing ?? currentBusPosRef.current?.bearing ?? 0;
    const isLive = bus.isLive !== false;

    if (!busMarkerRef.current) {
      const icon = L.divIcon({
        className: 'bus-marker-icon',
        html: buildBusMarkerHtml(targetBearing, isLive, bus.busNumber),
        iconSize: [42, 42],
        iconAnchor: [21, 21],
      });
      busMarkerRef.current = L.marker([targetLat, targetLng], {
        icon,
        zIndexOffset: 1000,
        title: bus.busNumber ? `Bus ${bus.busNumber}` : 'College Bus',
      }).addTo(map);
      currentBusPosRef.current = {
        lat: targetLat,
        lng: targetLng,
        bearing: targetBearing,
      };
      lastBusMetaRef.current = { isLive, busNumber: bus.busNumber };
      if (followBus) {
        const reduced =
          typeof window !== 'undefined' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        map.panTo([targetLat, targetLng], { animate: !reduced, duration: 0.4 });
      }
      return;
    }

    // Update icon metadata if live/number changed
    const marker = busMarkerRef.current;
    if (
      !lastBusMetaRef.current ||
      lastBusMetaRef.current.isLive !== isLive ||
      lastBusMetaRef.current.busNumber !== bus.busNumber
    ) {
      marker.setIcon(
        L.divIcon({
          className: 'bus-marker-icon',
          html: buildBusMarkerHtml(targetBearing, isLive, bus.busNumber),
          iconSize: [42, 42],
          iconAnchor: [21, 21],
        }),
      );
      lastBusMetaRef.current = { isLive, busNumber: bus.busNumber };
    }
    const prev = currentBusPosRef.current ?? {
      lat: targetLat,
      lng: targetLng,
      bearing: targetBearing,
    };

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (busAnimRef.current !== null) {
      cancelAnimationFrame(busAnimRef.current);
      busAnimRef.current = null;
    }

    const rotator = marker.getElement()?.querySelector<HTMLElement>('[data-bus-rotator]') ?? null;

    if (reducedMotion) {
      marker.setLatLng([targetLat, targetLng]);
      if (rotator) {
        rotator.style.transform = `rotate(${targetBearing}deg)`;
      }
      if (currentBusPosRef.current) {
        currentBusPosRef.current.lat = targetLat;
        currentBusPosRef.current.lng = targetLng;
        currentBusPosRef.current.bearing = targetBearing;
      } else {
        currentBusPosRef.current = {
          lat: targetLat,
          lng: targetLng,
          bearing: targetBearing,
        };
      }
      if (followBus) {
        map.panTo([targetLat, targetLng], { animate: false });
      }
      return;
    }

    const startTime = performance.now();
    const duration = 780;
    const startLat = prev.lat;
    const startLng = prev.lng;
    const startBearing = prev.bearing;
    const deltaBearing = shortestAngleDelta(startBearing, targetBearing);

    if (rotator) {
      rotator.style.willChange = 'transform';
    }

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Cubic ease-out
      const eased = 1 - Math.pow(1 - t, 3);

      const nextLat = startLat + (targetLat - startLat) * eased;
      const nextLng = startLng + (targetLng - startLng) * eased;
      const nextBearing = startBearing + deltaBearing * eased;

      marker.setLatLng([nextLat, nextLng]);
      if (rotator) {
        rotator.style.transform = `rotate(${nextBearing}deg)`;
      }
      if (currentBusPosRef.current) {
        currentBusPosRef.current.lat = nextLat;
        currentBusPosRef.current.lng = nextLng;
        currentBusPosRef.current.bearing = nextBearing;
      } else {
        currentBusPosRef.current = {
          lat: nextLat,
          lng: nextLng,
          bearing: nextBearing,
        };
      }

      if (t < 1) {
        busAnimRef.current = requestAnimationFrame(step);
      } else {
        if (rotator) {
          rotator.style.willChange = 'auto';
        }
        busAnimRef.current = null;
      }
    };

    busAnimRef.current = requestAnimationFrame(step);

    if (followBus) {
      map.panTo([targetLat, targetLng], { animate: true, duration: 0.5 });
    }
  }, [bus, followBus, isReady]);

  const handleRecenter = useCallback(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!map || !L) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (bus) {
      map.setView([bus.lat, bus.lng], Math.max(map.getZoom(), 14), {
        animate: !reducedMotion,
      });
      return;
    }
    if (stops.length >= 2) {
      const bounds = L.latLngBounds(stops.map((s) => [s.lat, s.lng] as [number, number]));
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 15, animate: !reducedMotion });
    }
  }, [bus, stops]);

  const handleZoomIn = useCallback(() => {
    mapRef.current?.zoomIn();
  }, []);

  const handleZoomOut = useCallback(() => {
    mapRef.current?.zoomOut();
  }, []);

  return (
    <div
      className={clsx(
        'bus-map-container bus-map-tiles-light relative w-full overflow-hidden rounded-card border border-border-warm dark:border-[#3A3F47]',
        heightClassName,
        className,
      )}
      role="region"
      aria-label={ariaLabel}
    >
      <div ref={containerRef} className="h-full w-full" />

      {/* Custom Bus-on-Road loader while Leaflet boots */}
      {!isReady && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-warm-grey dark:bg-asphalt-deep">
          <BusRoadLoader size="md" label="Loading route map..." />
        </div>
      )}

      {/* Editable mode hint badge */}
      {editable && isReady && (
        <div className="pointer-events-none absolute left-3 top-3 z-[450] inline-flex items-center gap-1.5 rounded-control border border-charcoal bg-amber-bus px-2.5 py-1 text-xs font-semibold text-charcoal">
          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Click map to place stop pin</span>
        </div>
      )}

      {/* Accessible Zoom & Recenter buttons (replaces Leaflet href="#" zoom anchors) */}
      {isReady && (
        <div className="absolute bottom-8 right-3 z-[450] flex flex-col gap-1.5">
          <button
            type="button"
            onClick={handleZoomIn}
            aria-label="Zoom in"
            title="Zoom in"
            className="flex h-9 w-9 items-center justify-center rounded-control border border-border-warm bg-surface text-charcoal hover:bg-warm-grey dark:border-[#3A3F47] dark:bg-asphalt dark:text-road-white dark:hover:bg-[#323740]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleZoomOut}
            aria-label="Zoom out"
            title="Zoom out"
            className="flex h-9 w-9 items-center justify-center rounded-control border border-border-warm bg-surface text-charcoal hover:bg-warm-grey dark:border-[#3A3F47] dark:bg-asphalt dark:text-road-white dark:hover:bg-[#323740]"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
          {(bus || stops.length > 0) && (
            <button
              type="button"
              onClick={handleRecenter}
              aria-label={bus ? 'Center map on bus' : 'Fit route stops in view'}
              title={bus ? 'Center on bus' : 'Fit route'}
              className="flex h-9 w-9 items-center justify-center rounded-control border border-border-warm bg-surface text-charcoal hover:bg-warm-grey dark:border-[#3A3F47] dark:bg-asphalt dark:text-amber-bus dark:hover:bg-[#323740]"
            >
              <LocateFixed className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
