import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { AttendanceRecord, Employee, WorkLocation } from '../types/hrms';
import { useI18n } from '../contexts/I18nContext';

interface LeafletMapProps {
  locations: WorkLocation[];
  attendanceRecords?: AttendanceRecord[];
  employees?: Employee[];
  heightClass?: string;
  selectedPosition?: { latitude: number; longitude: number } | null;
  selectedRadiusMeters?: number;
  onMapClick?: (lat: number, lng: number) => void;
  focusLocation?: { latitude: number; longitude: number; zoom?: number } | null;
}

export const LeafletMap: React.FC<LeafletMapProps> = ({
  locations,
  attendanceRecords = [],
  employees = [],
  heightClass = 'h-80',
  selectedPosition = null,
  selectedRadiusMeters = 150,
  onMapClick,
  focusLocation = null,
}) => {
  const { lang } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onClickRef = useRef(onMapClick);
  onClickRef.current = onMapClick;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] = focusLocation
      ? [focusLocation.latitude, focusLocation.longitude]
      : locations[0]
      ? [locations[0].latitude, locations[0].longitude]
      : [24.7136, 46.6753];

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: focusLocation?.zoom || 12,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    map.on('click', (e: L.LeafletMouseEvent) => {
      onClickRef.current?.(
        Number(e.latlng.lat.toFixed(6)),
        Number(e.latlng.lng.toFixed(6))
      );
    });

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusLocation) return;
    map.setView([focusLocation.latitude, focusLocation.longitude], focusLocation.zoom || 15, {
      animate: true,
    });
  }, [focusLocation]);

  useEffect(() => {
    const group = layerGroupRef.current;
    if (!group) return;
    group.clearLayers();

    // Draw geofence circles & center markers for all work locations
    for (const loc of locations) {
      const circle = L.circle([loc.latitude, loc.longitude], {
        radius: loc.radiusMeters,
        color: '#0f766e',
        weight: 2,
        fillColor: '#14b8a6',
        fillOpacity: 0.14,
      });
      circle.bindPopup(
        `<div style="font-family:inherit;direction:${lang === 'ar' ? 'rtl' : 'ltr'};min-width:160px">
          <strong>${lang === 'ar' ? loc.nameAr : loc.nameEn}</strong><br/>
          <span>${lang === 'ar' ? 'نصف القطر:' : 'Radius:'} ${loc.radiusMeters}m</span><br/>
          <span style="font-family:monospace;font-size:11px">${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}</span>
        </div>`
      );
      circle.addTo(group);

      L.circleMarker([loc.latitude, loc.longitude], {
        radius: 6,
        color: '#0f766e',
        fillColor: '#0f766e',
        fillOpacity: 1,
        weight: 2,
      }).addTo(group);
    }

    // Draw attendance markers (accepted = emerald, rejected = crimson)
    for (const rec of attendanceRecords.slice(0, 40)) {
      const emp = employees.find((e) => e.id === rec.employeeId);
      const isAccepted = rec.status === 'accepted';
      const marker = L.circleMarker([rec.latitude, rec.longitude], {
        radius: 7,
        color: isAccepted ? '#065f46' : '#991b1b',
        fillColor: isAccepted ? '#10b981' : '#ef4444',
        fillOpacity: 0.9,
        weight: 2,
      });
      marker.bindPopup(
        `<div style="font-family:inherit;direction:${lang === 'ar' ? 'rtl' : 'ltr'};min-width:180px">
          <strong>${emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : rec.employeeId}</strong><br/>
          <span>${isAccepted ? (lang === 'ar' ? 'مقبول' : 'Accepted') : (lang === 'ar' ? 'مرفوض جغرافياً' : 'Geo-Rejected')}</span> ·
          <span>${rec.distanceMeters}m</span><br/>
          <span style="font-size:11px;color:#64748b">${rec.attendanceDate} · ${rec.punchedAt.slice(11, 16)}</span>
        </div>`
      );
      marker.addTo(group);
    }

    // Draw selected/draft pin if provided
    if (selectedPosition) {
      L.circle([selectedPosition.latitude, selectedPosition.longitude], {
        radius: selectedRadiusMeters,
        color: '#b45309',
        dashArray: '5, 5',
        weight: 2,
        fillColor: '#f59e0b',
        fillOpacity: 0.15,
      }).addTo(group);

      L.circleMarker([selectedPosition.latitude, selectedPosition.longitude], {
        radius: 8,
        color: '#78350f',
        fillColor: '#f59e0b',
        fillOpacity: 1,
        weight: 2,
      }).addTo(group);
    }
  }, [locations, attendanceRecords, employees, selectedPosition, selectedRadiusMeters, lang]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClass} rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-100 dark:bg-slate-900`}
    />
  );
};
