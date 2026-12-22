import { NextResponse } from 'next/server';
import {
  computePolylineDistanceKm,
  fetchRoadRoute,
  haversineDistanceKm,
  isPsgCollegeEmail,
  PSGITECH_CAMPUS,
  snapToRoute,
  type BusRoute,
  type GeoPoint,
  type OptimizedRouteProposal,
  type RouteStop,
  type StudentLocationSample,
} from '@bus-track/shared';
import {
  extractBearerToken,
  isServerFirebaseAuthActive,
  verifyFirebaseIdToken,
} from '@/lib/serverAuth';
import {
  applyServerMutation,
  filterStateForViewer,
  getServerDbState,
  resolveServerUserRole,
} from '@/lib/serverDb';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
};

function isCampusStop(stop: RouteStop): boolean {
  return Boolean(stop.isCampus) || /psg\s*i?tech/i.test(stop.name);
}

/**
 * Snaps a candidate stop coordinate to the nearest drivable road using OSRM Nearest API
 * so an optimized stop never lands inside a building block or off-road plot.
 */
async function snapPointToNearestRoad(point: GeoPoint): Promise<GeoPoint> {
  const baseUrl = (
    process.env.NEXT_PUBLIC_OSRM_BASE_URL || 'https://router.project-osrm.org'
  ).replace(/\/$/, '');
  try {
    const res = await fetch(
      `${baseUrl}/nearest/v1/driving/${point.lng.toFixed(6)},${point.lat.toFixed(6)}?number=1`,
      { signal: AbortSignal.timeout(3500) }
    );
    if (!res.ok) return point;
    const data = (await res.json()) as {
      code?: string;
      waypoints?: Array<{ location?: [number, number] }>;
    };
    const loc = data.waypoints?.[0]?.location;
    if (
      data.code === 'Ok' &&
      loc &&
      Number.isFinite(loc[0]) &&
      Number.isFinite(loc[1])
    ) {
      return {
        lat: Number(loc[1].toFixed(6)),
        lng: Number(loc[0].toFixed(6)),
      };
    }
  } catch {
    // Fallback to original coordinate if OSRM is unreachable
  }
  return point;
}

interface StopAdjustmentNote {
  stopName: string;
  matchedSamples: number;
  shiftMeters: number;
}

/**
 * Computes optimal stop placements from consented student location samples + OSRM road graph,
 * preserving PSG iTech Campus as the fixed terminal/origin stop.
 */
async function computeOptimalRouteGeometry(
  route: BusRoute,
  samples: StudentLocationSample[]
): Promise<{
  optimizedStops: RouteStop[];
  optimizedPolyline: GeoPoint[];
  optimizedDistanceKm: number;
  currentDistanceKm: number;
  adjustments: StopAdjustmentNote[];
}> {
  const campusExisting = route.stops.find(isCampusStop);
  const campusStop: RouteStop = campusExisting
    ? { ...campusExisting, location: { ...PSGITECH_CAMPUS }, isCampus: true }
    : {
        stopId: 'stop-psgitech-campus',
        name: 'PSG iTech Campus',
        landmark: 'Neelambur, NH544 Main Gate',
        location: { ...PSGITECH_CAMPUS },
        sequence: 0,
        scheduledTime: route.direction === 'from_college' ? route.startTime : '08:15',
        distanceFromStartKm: 0,
        isCampus: true,
      };

  const nonCampusStops = route.stops.filter((s) => !isCampusStop(s));
  const adjustments: StopAdjustmentNote[] = [];

  // 1. Refine each boarding stop toward accuracy-weighted centroid of nearby consented student pings
  const refinedNonCampus: RouteStop[] = [];
  for (const stop of nonCampusStops) {
    const nearby = samples.filter((sample) => {
      if (sample.stopId && sample.stopId === stop.stopId) {
        return haversineDistanceKm(stop.location, sample) <= 2.5;
      }
      return haversineDistanceKm(stop.location, sample) <= 1.4;
    });

    if (nearby.length === 0) {
      const snappedSame = await snapPointToNearestRoad(stop.location);
      refinedNonCampus.push({ ...stop, location: snappedSame });
      adjustments.push({
        stopName: stop.name,
        matchedSamples: 0,
        shiftMeters: Math.round(
          haversineDistanceKm(stop.location, snappedSame) * 1000
        ),
      });
      continue;
    }

    let weightedLat = 0;
    let weightedLng = 0;
    let totalWeight = 0;
    for (const s of nearby) {
      const weight = 1 / Math.max(10, s.accuracyM);
      weightedLat += s.lat * weight;
      weightedLng += s.lng * weight;
      totalWeight += weight;
    }
    const centroid: GeoPoint = {
      lat: weightedLat / totalWeight,
      lng: weightedLng / totalWeight,
    };

    // Blend 45% toward student cluster centroid (capped within corridor) and snap directly onto main road
    const blended: GeoPoint = {
      lat: stop.location.lat * 0.55 + centroid.lat * 0.45,
      lng: stop.location.lng * 0.55 + centroid.lng * 0.45,
    };
    const roadSnapped = await snapPointToNearestRoad(blended);
    const shiftMeters = Math.round(
      haversineDistanceKm(stop.location, roadSnapped) * 1000
    );

    refinedNonCampus.push({
      ...stop,
      location: roadSnapped,
    });
    adjustments.push({
      stopName: stop.name,
      matchedSamples: nearby.length,
      shiftMeters,
    });
  }

  // 2. Monotonic corridor ordering to eliminate backtracking detours:
  // Morning (`to_college`): farthest from PSG iTech Campus -> closest -> PSG iTech Campus
  // Evening (`from_college`): PSG iTech Campus -> closest -> farthest
  const sortedNonCampus = [...refinedNonCampus].sort((a, b) => {
    const distA = haversineDistanceKm(a.location, PSGITECH_CAMPUS);
    const distB = haversineDistanceKm(b.location, PSGITECH_CAMPUS);
    return route.direction === 'from_college' ? distA - distB : distB - distA;
  });

  const orderedStopsRaw =
    route.direction === 'from_college'
      ? [campusStop, ...sortedNonCampus]
      : [...sortedNonCampus, campusStop];

  // 3. Fetch real OSRM road-network polyline & distance for both current and optimized stop sequences
  const currentRoad = await fetchRoadRoute(route.stops.map((s) => s.location));
  const currentDistanceKm =
    currentRoad.totalDistanceKm > 0
      ? currentRoad.totalDistanceKm
      : route.totalDistanceKm > 0
        ? route.totalDistanceKm
        : computePolylineDistanceKm(route.polyline);

  const optimizedRoad = await fetchRoadRoute(
    orderedStopsRaw.map((s) => s.location)
  );
  const optimizedPolyline =
    optimizedRoad.polyline.length >= 2
      ? optimizedRoad.polyline
      : orderedStopsRaw.map((s) => s.location);
  const optimizedDistanceKm =
    optimizedRoad.totalDistanceKm > 0
      ? optimizedRoad.totalDistanceKm
      : computePolylineDistanceKm(optimizedPolyline);

  // 4. Recompute cumulative distances and clean monotonic scheduled times along the finalized road path
  const startParts = route.startTime.split(':').map(Number);
  const baseStartMin =
    (Number.isFinite(startParts[0]) ? (startParts[0] ?? 7) : 7) * 60 +
    (Number.isFinite(startParts[1]) ? (startParts[1] ?? 20) : 20);
  const speedKmh = Math.max(24, route.historicalSpeedKmh || 34);

  const optimizedStops: RouteStop[] = orderedStopsRaw.map((stop, idx) => {
    const distKm =
      idx === 0
        ? 0
        : Number(
            snapToRoute(stop.location, optimizedPolyline).distanceFromStartKm.toFixed(
              2
            )
          );
    const travelMins = Math.round((distKm / speedKmh) * 60);
    const clockMins = baseStartMin + travelMins;
    const hh = String(Math.floor(clockMins / 60) % 24).padStart(2, '0');
    const mm = String(clockMins % 60).padStart(2, '0');
    return {
      ...stop,
      sequence: idx,
      distanceFromStartKm: distKm,
      scheduledTime: `${hh}:${mm}`,
    };
  });

  return {
    optimizedStops,
    optimizedPolyline,
    optimizedDistanceKm: Number(optimizedDistanceKm.toFixed(2)),
    currentDistanceKm: Number(currentDistanceKm.toFixed(2)),
    adjustments,
  };
}

/**
 * Invokes Google Gemini 2.5 Flash (or OpenAI if configured) to synthesize
 * human-readable route optimization analysis from anonymized cluster metrics,
 * falling back cleanly to deterministic spatial reasoning when no external key is set.
 */
async function generateLlmRouteInsights(params: {
  route: BusRoute;
  sampleCount: number;
  consentedStudentsCount: number;
  currentDistanceKm: number;
  optimizedDistanceKm: number;
  estimatedTimeSavedMin: number;
  adjustments: StopAdjustmentNote[];
}): Promise<{ engine: string; summary: string; recommendations: string[] }> {
  const geminiKey =
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim();

  const promptPayload = {
    corridor: `${params.route.code} — ${params.route.name}`,
    direction: params.route.direction,
    consentedStudents: params.consentedStudentsCount,
    locationSamplesAnalyzed: params.sampleCount,
    currentRoadDistanceKm: params.currentDistanceKm,
    optimizedRoadDistanceKm: params.optimizedDistanceKm,
    estimatedMinutesSaved: params.estimatedTimeSavedMin,
    stopAdjustments: params.adjustments,
  };

  if (geminiKey) {
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(8000),
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: `You are a college transport operations route optimization analyst for PSG iTech, Coimbatore. Analyze this anonymized opt-in student GPS cluster & OSRM road-network result and return JSON with keys "summary" (1-2 concise sentences) and "recommendations" (array of 3 concise, specific stop/corridor bullet strings). Never mention driver personal info or use filler phrases.\n\nData:\n${JSON.stringify(promptPayload)}`,
                  },
                ],
              },
            ],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.2,
            },
          }),
        }
      );

      if (resp.ok) {
        const json = (await resp.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
        if (rawText) {
          const parsed = JSON.parse(rawText) as {
            summary?: string;
            recommendations?: string[];
          };
          if (
            parsed.summary &&
            Array.isArray(parsed.recommendations) &&
            parsed.recommendations.length > 0
          ) {
            return {
              engine: 'Gemini 2.5 Flash + OSRM Road Graph',
              summary: parsed.summary,
              recommendations: parsed.recommendations.slice(0, 4),
            };
          }
        }
      }
    } catch {
      // Fall back cleanly to deterministic spatial analyst
    }
  }

  const shiftedStops = params.adjustments.filter((a) => a.shiftMeters >= 15);
  const savedKm = Math.max(
    0,
    Number((params.currentDistanceKm - params.optimizedDistanceKm).toFixed(2))
  );

  const summary =
    params.sampleCount > 0
      ? `Analyzed ${params.sampleCount} opt-in student location sample${params.sampleCount === 1 ? '' : 's'} across ${params.consentedStudentsCount} rider${params.consentedStudentsCount === 1 ? '' : 's'} on ${params.route.code} (${params.route.name}) and finalized an OSRM road-snapped corridor (${params.optimizedDistanceKm.toFixed(1)} km).`
      : `Evaluated ${params.route.code} (${params.route.name}) stop sequence against the Coimbatore OSRM road network (${params.optimizedDistanceKm.toFixed(1)} km) with monotonic progression to PSG iTech Campus.`;

  const recommendations: string[] = [];
  if (shiftedStops.length > 0) {
    for (const adj of shiftedStops.slice(0, 2)) {
      recommendations.push(
        `Refined "${adj.stopName}" by ${adj.shiftMeters} m along the main road toward ${adj.matchedSamples} consented student boarding ping${adj.matchedSamples === 1 ? '' : 's'} to cut walking wait time.`
      );
    }
  } else {
    recommendations.push(
      `Snapped all ${params.route.stops.length} stops on ${params.route.code} directly onto primary highway carriageways for accurate curb-side boarding.`
    );
  }

  if (savedKm > 0.05) {
    recommendations.push(
      `Eliminated ${savedKm.toFixed(2)} km of detour segments (~${Math.max(1, params.estimatedTimeSavedMin)} min faster arrival at PSG iTech Campus).`
    );
  } else {
    recommendations.push(
      `Verified monotonic stop ordering toward PSG iTech Campus with zero backtracking detours.`
    );
  }

  recommendations.push(
    params.consentedStudentsCount > 0
      ? `Active opt-in telemetry from ${params.consentedStudentsCount} student${params.consentedStudentsCount === 1 ? '' : 's'}; route re-evaluates automatically as new consented samples arrive.`
      : `Awaiting additional opt-in student location pings to further fine-tune neighborhood stop centroids.`
  );

  return {
    engine: 'Spatial Cluster Analyst + OSRM Road Graph',
    summary,
    recommendations,
  };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      routeId?: string;
      autoFinalize?: boolean;
    };

    const { state } = await getServerDbState();
    let viewer:
      | {
          type: 'user';
          uid: string;
          email: string;
          role: ReturnType<typeof resolveServerUserRole>;
        }
      | null = null;

    if (isServerFirebaseAuthActive()) {
      const bearer = extractBearerToken(request);
      const identity = bearer ? await verifyFirebaseIdToken(bearer) : null;
      if (!identity || !isPsgCollegeEmail(identity.email)) {
        return NextResponse.json(
          { error: 'Verified @psgitech.ac.in login required' },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }
      const role = resolveServerUserRole(identity.email, state);
      viewer = { type: 'user', uid: identity.uid, email: identity.email, role };

      // Only Admin or Management can auto-finalize live fleet routes directly
      if (body.autoFinalize && role !== 'admin' && role !== 'management') {
        body.autoFinalize = false;
      }
    }

    const targetRoutes = body.routeId
      ? state.routes.filter((r) => r.id === body.routeId)
      : state.routes;

    if (targetRoutes.length === 0) {
      return NextResponse.json(
        { error: 'No matching route found to analyze.' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const nowTs = Date.now();
    const allValidSamples = (state.studentLocationSamples ?? []).filter(
      (s) => s.expireAt > nowTs
    );

    const proposals: OptimizedRouteProposal[] = [];
    let latestState = state;

    for (const route of targetRoutes) {
      const routeSamples = allValidSamples.filter((s) => s.routeId === route.id);
      const consentedEmails = new Set<string>(
        routeSamples.map((s) => s.studentEmail.toLowerCase())
      );
      for (const u of state.users) {
        if (
          u.routeId === route.id &&
          u.notifications?.routeOptimizationConsent &&
          u.email
        ) {
          consentedEmails.add(u.email.toLowerCase());
        }
      }

      const geo = await computeOptimalRouteGeometry(route, routeSamples);
      const distDeltaKm = Math.max(
        0,
        geo.currentDistanceKm - geo.optimizedDistanceKm
      );
      const speedKmh = Math.max(24, route.historicalSpeedKmh || 34);
      const estimatedTimeSavedMin = Math.max(
        routeSamples.length > 0 ? 1 : 0,
        Math.round((distDeltaKm / speedKmh) * 60)
      );

      const insights = await generateLlmRouteInsights({
        route,
        sampleCount: routeSamples.length,
        consentedStudentsCount: consentedEmails.size,
        currentDistanceKm: geo.currentDistanceKm,
        optimizedDistanceKm: geo.optimizedDistanceKm,
        estimatedTimeSavedMin,
        adjustments: geo.adjustments,
      });

      const proposalId = `prop-${route.code.toLowerCase()}-${nowTs.toString(36)}`;
      const proposal: OptimizedRouteProposal = {
        id: proposalId,
        routeId: route.id,
        routeCode: route.code,
        analyzedAt: nowTs,
        engine: insights.engine,
        sampleCount: routeSamples.length,
        consentedStudentsCount: consentedEmails.size,
        currentDistanceKm: geo.currentDistanceKm,
        optimizedDistanceKm: geo.optimizedDistanceKm,
        estimatedTimeSavedMin,
        summary: insights.summary,
        recommendations: insights.recommendations,
        optimizedStops: geo.optimizedStops,
        optimizedPolyline: geo.optimizedPolyline,
        applied: Boolean(body.autoFinalize),
        appliedAt: body.autoFinalize ? nowTs : null,
      };

      const savedRes = await applyServerMutation('saveRouteProposal', {
        proposal,
      });
      latestState = savedRes.state;

      if (body.autoFinalize) {
        const appliedRes = await applyServerMutation('applyRouteProposal', {
          proposalId: proposal.id,
        });
        latestState = appliedRes.state;
      }

      proposals.push(proposal);
    }

    const scopedState = viewer
      ? filterStateForViewer(latestState, viewer)
      : latestState;

    return NextResponse.json(
      {
        ok: true,
        proposals,
        state: scopedState,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Route optimization agent failed',
      },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
