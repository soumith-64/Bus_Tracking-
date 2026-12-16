export type BusStatus =
  | 'on_time'
  | 'delayed'
  | 'alert'
  | 'breakdown'
  | 'arrived'
  | 'idle'
  | 'ended';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface TimelineStopItem {
  id: string;
  name: string;
  landmark?: string;
  etaMinutes?: number | null;
  scheduledTime?: string;
  status: 'passed' | 'current' | 'upcoming';
  isUserStop?: boolean;
  distanceText?: string;
}

export interface MapStopPoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
  sequence?: number;
  etaMinutes?: number | null;
  passed?: boolean;
  isUserStop?: boolean;
}

export interface BusMarkerState {
  lat: number;
  lng: number;
  bearing?: number;
  speedKmh?: number;
  busNumber?: string;
  isLive?: boolean;
}
