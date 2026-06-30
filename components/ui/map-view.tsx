'use client';

import { useEffect, useRef, useState } from 'react';
import Radar from 'radar-sdk-js';
import 'leaflet/dist/leaflet.css';

const RADAR_KEY = 'prj_live_pk_8c9d4c6a85d8b9e0aacb1b2f6f7ec0ead4cb799a';
let radarReady = false;
function ensureRadar() {
  if (!radarReady) { Radar.initialize(RADAR_KEY); radarReady = true; }
}

export interface MapPin {
  lat?: number;
  lng?: number;
  address?: string;
  city?: string;
  state?: string;
  title: string;
  subtitle?: string;
}

interface Props {
  pins: MapPin[];
  height?: string;
}

export function MapView({ pins, height = '420px' }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<unknown>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'empty'>('loading');

  useEffect(() => {
    if (!containerRef.current || pins.length === 0) { setStatus('empty'); return; }

    let cancelled = false;

    async function init() {
      // Resolve all pins to lat/lng — use stored coords if available, otherwise geocode
      const resolved: { lat: number; lng: number; title: string; subtitle?: string }[] = [];

      ensureRadar();

      for (const pin of pins) {
        if (pin.lat && pin.lng) {
          resolved.push({ lat: pin.lat, lng: pin.lng, title: pin.title, subtitle: pin.subtitle });
        } else {
          const query = [pin.address, pin.city, pin.state].filter(Boolean).join(', ');
          if (!query) continue;
          try {
            const res = await Radar.forwardGeocode({ query });
            const a = res.addresses?.[0];
            if (a?.latitude && a?.longitude) {
              resolved.push({ lat: a.latitude, lng: a.longitude, title: pin.title, subtitle: pin.subtitle });
            }
          } catch { /* skip unresolvable */ }
        }
      }

      if (cancelled || !containerRef.current) return;

      if (resolved.length === 0) { setStatus('empty'); return; }

      // Dynamic import keeps Leaflet's browser code out of the SSR bundle
      const L = (await import('leaflet')).default;

      // Fix Leaflet's default icon paths (broken by webpack asset hashing)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (L.Icon.Default.prototype as any)._getIconUrl;
      L.Icon.Default.mergeOptions({
        iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
        iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
        shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
      });

      if (cancelled || !containerRef.current) return;

      // Tear down any existing map on the container
      if (mapRef.current) {
        (mapRef.current as { remove: () => void }).remove();
        mapRef.current = null;
      }

      const avgLat = resolved.reduce((s, p) => s + p.lat, 0) / resolved.length;
      const avgLng = resolved.reduce((s, p) => s + p.lng, 0) / resolved.length;

      const map = L.map(containerRef.current).setView([avgLat, avgLng], resolved.length === 1 ? 15 : 11);
      mapRef.current = map;

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);

      resolved.forEach(p => {
        const popup = `<div style="font-family:inherit;min-width:120px"><strong style="font-size:13px">${p.title}</strong>${p.subtitle ? `<br><span style="font-size:11px;color:#6b7280">${p.subtitle}</span>` : ''}</div>`;
        L.marker([p.lat, p.lng]).addTo(map).bindPopup(popup);
      });

      // Fit all markers in view
      if (resolved.length > 1) {
        map.fitBounds(L.latLngBounds(resolved.map(p => [p.lat, p.lng] as [number, number])), { padding: [40, 40] });
      }

      setStatus('ready');
    }

    init();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        try { (mapRef.current as { remove: () => void }).remove(); } catch {}
        mapRef.current = null;
      }
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(pins)]);

  return (
    <div className="bg-white rounded-lg shadow overflow-hidden relative" style={{ height }}>
      {status === 'loading' && (
        <div className="absolute inset-0 flex items-center justify-center bg-gray-50 z-10">
          <div className="w-5 h-5 border-2 border-gray-300 border-t-gray-900 rounded-full animate-spin" />
        </div>
      )}
      {status === 'empty' && (
        <div className="absolute inset-0 flex items-center justify-center">
          <p className="text-gray-400 text-sm">No locations to show on map</p>
        </div>
      )}
      <div ref={containerRef} className="w-full h-full" />
    </div>
  );
}
