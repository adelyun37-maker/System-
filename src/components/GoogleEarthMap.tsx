import React, { Component, ErrorInfo, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  AltitudeMode,
  Circle,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useApiIsLoaded,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Map3D,
  Map3DClickEvent,
  Map3DRef,
  MapMode,
  Marker3D,
  Popover,
} from '@vis.gl/react-google-maps/3d';
import {
  Compass,
  Globe2,
  Layers,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Mountain,
  RotateCcw,
  RotateCw,
  Satellite,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { AttendanceRecord, Employee, WorkLocation } from '../types/hrms';
import { LeafletMap } from './LeafletMap';

declare const __GOOGLE_MAPS_API_KEY__: string;

export type EarthMapMode =
  | '3d_hybrid'
  | '3d_satellite'
  | 'hybrid'
  | 'satellite'
  | 'terrain'
  | 'roadmap';

export interface GoogleEarthMapProps {
  locations: WorkLocation[];
  attendanceRecords?: AttendanceRecord[];
  employees?: Employee[];
  heightClass?: string;
  selectedPosition?: { latitude: number; longitude: number } | null;
  selectedRadiusMeters?: number;
  onMapClick?: (lat: number, lng: number) => void;
  focusLocation?: { latitude: number; longitude: number; zoom?: number } | null;
  defaultMode?: EarthMapMode;
}

interface TerrainPreset {
  id: string;
  nameAr: string;
  nameEn: string;
  lat: number;
  lng: number;
  range: number;
  tilt: number;
  heading: number;
  zoom: number;
}

const TERRAIN_PRESETS: TerrainPreset[] = [
  {
    id: 'nabi_shuaib',
    nameAr: 'جبل النبي شعيب (أعلى قمة بالجزيرة)',
    nameEn: 'Jabal An-Nabi Shuayb (Peak)',
    lat: 15.2792,
    lng: 43.9756,
    range: 4200,
    tilt: 68,
    heading: 35,
    zoom: 13,
  },
  {
    id: 'sanaa_basin',
    nameAr: 'صنعاء وجبل نقم',
    nameEn: 'Sanaa & Jabal Nuqum',
    lat: 15.3694,
    lng: 44.221,
    range: 5500,
    tilt: 64,
    heading: 315,
    zoom: 13,
  },
  {
    id: 'jabal_sabir',
    nameAr: 'تعز — جبل صبر',
    nameEn: 'Taiz — Jabal Sabir',
    lat: 13.5503,
    lng: 44.0067,
    range: 3800,
    tilt: 68,
    heading: 15,
    zoom: 13,
  },
  {
    id: 'shamsan_aden',
    nameAr: 'عدن — جبل شمسان والساحل',
    nameEn: 'Aden — Jabal Shamsan',
    lat: 12.7797,
    lng: 45.0187,
    range: 3600,
    tilt: 65,
    heading: 45,
    zoom: 13,
  },
  {
    id: 'dawan_hadramaut',
    nameAr: 'حضرموت — وادي دوعن والهضاب',
    nameEn: 'Hadramaut — Wadi Dawan',
    lat: 15.1667,
    lng: 48.3333,
    range: 4800,
    tilt: 66,
    heading: 20,
    zoom: 13,
  },
];

const GMP_ATTRIBUTION_IDS = ['gmp_mcp_codeassist_v1_aistudio'];

function resolveGoogleMapsApiKey(): string {
  const viteEnv = import.meta.env?.VITE_GOOGLE_MAPS_API_KEY;
  if (typeof viteEnv === 'string' && viteEnv.trim()) return viteEnv.trim();
  if (typeof __GOOGLE_MAPS_API_KEY__ === 'string' && __GOOGLE_MAPS_API_KEY__.trim()) {
    return __GOOGLE_MAPS_API_KEY__.trim();
  }
  return '';
}

function detectWebGL2Support(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(window.WebGL2RenderingContext && canvas.getContext('webgl2'));
  } catch {
    return false;
  }
}

function zoomToRangeMeters(zoom?: number): number {
  const z = zoom ?? 13;
  if (z >= 16) return 900;
  if (z >= 15) return 1500;
  if (z >= 14) return 2600;
  if (z >= 13) return 4500;
  if (z >= 11) return 12000;
  return 28000;
}

class Map3DErrorBoundary extends Component<
  { children: ReactNode; onError: () => void },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode; onError: () => void }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    this.props.onError();
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

// Helper to keep 2D camera synchronized when focusLocation or cameraTarget changes
const Map2DCameraSync: React.FC<{
  target: { latitude: number; longitude: number; zoom?: number; seq: number } | null;
}> = ({ target }) => {
  const map = useMap();
  useEffect(() => {
    if (!map || !target) return;
    map.panTo({ lat: target.latitude, lng: target.longitude });
    if (target.zoom) {
      map.setZoom(target.zoom);
    }
  }, [map, target]);
  return null;
};

// Queries elevation in meters ASL for the selected/focused coordinate
const ElevationInspector: React.FC<{
  coordinate: { latitude: number; longitude: number } | null;
  onElevation: (meters: number | null) => void;
}> = ({ coordinate, onElevation }) => {
  const elevationLib = useMapsLibrary('elevation');

  useEffect(() => {
    if (!elevationLib || !coordinate) return;
    let cancelled = false;
    const elevator = new elevationLib.ElevationService();
    elevator
      .getElevationForLocations({
        locations: [{ lat: coordinate.latitude, lng: coordinate.longitude }],
      })
      .then((res) => {
        if (cancelled) return;
        const val = res.results?.[0]?.elevation;
        onElevation(typeof val === 'number' ? Math.round(val) : null);
      })
      .catch(() => {
        if (!cancelled) onElevation(null);
      });
    return () => {
      cancelled = true;
    };
  }, [elevationLib, coordinate, onElevation]);

  return null;
};

interface ActiveInfoItem {
  id: string;
  kind: 'location' | 'attendance' | 'selected';
  lat: number;
  lng: number;
  title: string;
  subtitle: string;
  extra?: string;
}

const InnerGoogleEarthCanvas: React.FC<
  GoogleEarthMapProps & { supportsWebGL2: boolean }
> = ({
  locations,
  attendanceRecords = [],
  employees = [],
  heightClass = 'h-80',
  selectedPosition = null,
  selectedRadiusMeters = 150,
  onMapClick,
  focusLocation = null,
  defaultMode = '3d_hybrid',
  supportsWebGL2,
}) => {
  const { t, lang } = useI18n();
  const initialMode: EarthMapMode =
    !supportsWebGL2 && (defaultMode === '3d_hybrid' || defaultMode === '3d_satellite')
      ? 'hybrid'
      : defaultMode;

  const [mode, setMode] = useState<EarthMapMode>(initialMode);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [map3DFailed, setMap3DFailed] = useState(!supportsWebGL2);
  const [activeInfo, setActiveInfo] = useState<ActiveInfoItem | null>(null);
  const [elevationMeters, setElevationMeters] = useState<number | null>(null);

  // 3D camera controls state
  const [tilt, setTilt] = useState<number>(65);
  const [heading, setHeading] = useState<number>(0);
  const [range, setRange] = useState<number>(() => zoomToRangeMeters(focusLocation?.zoom));

  const map3dRef = useRef<Map3DRef | null>(null);
  const seqRef = useRef(0);

  const initialCenter = useMemo(() => {
    if (focusLocation) {
      return { lat: focusLocation.latitude, lng: focusLocation.longitude };
    }
    if (selectedPosition) {
      return { lat: selectedPosition.latitude, lng: selectedPosition.longitude };
    }
    if (locations[0]) {
      return { lat: locations[0].latitude, lng: locations[0].longitude };
    }
    return { lat: 15.3694, lng: 44.191 };
  }, [focusLocation, selectedPosition, locations]);

  const [cameraTarget, setCameraTarget] = useState<{
    latitude: number;
    longitude: number;
    zoom?: number;
    range?: number;
    tilt?: number;
    heading?: number;
    seq: number;
  } | null>(null);

  // Sync external focusLocation changes
  useEffect(() => {
    if (!focusLocation) return;
    seqRef.current += 1;
    const nextRange = zoomToRangeMeters(focusLocation.zoom);
    setRange(nextRange);
    setCameraTarget({
      latitude: focusLocation.latitude,
      longitude: focusLocation.longitude,
      zoom: focusLocation.zoom || 15,
      range: nextRange,
      seq: seqRef.current,
    });
  }, [focusLocation]);

  const is3DMode = (mode === '3d_hybrid' || mode === '3d_satellite') && !map3DFailed;

  // Apply smooth camera fly in 3D when cameraTarget updates
  useEffect(() => {
    if (!is3DMode || !cameraTarget || !map3dRef.current) return;
    try {
      map3dRef.current.flyCameraTo({
        endCamera: {
          center: {
            lat: cameraTarget.latitude,
            lng: cameraTarget.longitude,
            altitude: 0,
          },
          range: cameraTarget.range ?? range,
          tilt: cameraTarget.tilt ?? tilt,
          heading: cameraTarget.heading ?? heading,
        },
        durationMillis: 1100,
      });
    } catch {
      // ignore if element is not mounted yet
    }
  }, [cameraTarget, is3DMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const handle3DFallback = useCallback(() => {
    setMap3DFailed(true);
    setMode((prev) => (prev === '3d_hybrid' || prev === '3d_satellite' ? 'hybrid' : prev));
  }, []);

  const update3DCamera = useCallback(
    (next: { tilt?: number; heading?: number; range?: number }) => {
      const nextTilt = next.tilt !== undefined ? Math.max(0, Math.min(85, next.tilt)) : tilt;
      const nextHeading =
        next.heading !== undefined ? ((next.heading % 360) + 360) % 360 : heading;
      const nextRange =
        next.range !== undefined ? Math.max(250, Math.min(250000, next.range)) : range;

      setTilt(nextTilt);
      setHeading(nextHeading);
      setRange(nextRange);

      const m3d = map3dRef.current?.map3d;
      if (m3d) {
        try {
          m3d.tilt = nextTilt;
          m3d.heading = nextHeading;
          m3d.range = nextRange;
        } catch {
          // ignore
        }
      }
    },
    [tilt, heading, range]
  );

  const handleJumpTo = (presetId: string) => {
    if (!presetId) return;
    const site = locations.find((l) => l.id === presetId);
    if (site) {
      seqRef.current += 1;
      const nextRange = 1600;
      setRange(nextRange);
      setCameraTarget({
        latitude: site.latitude,
        longitude: site.longitude,
        zoom: 15,
        range: nextRange,
        tilt: 64,
        heading: 0,
        seq: seqRef.current,
      });
      return;
    }
    const preset = TERRAIN_PRESETS.find((p) => p.id === presetId);
    if (preset) {
      seqRef.current += 1;
      setTilt(preset.tilt);
      setHeading(preset.heading);
      setRange(preset.range);
      setCameraTarget({
        latitude: preset.lat,
        longitude: preset.lng,
        zoom: preset.zoom,
        range: preset.range,
        tilt: preset.tilt,
        heading: preset.heading,
        seq: seqRef.current,
      });
    }
  };

  const inspectedCoordinate = useMemo(() => {
    if (selectedPosition) return selectedPosition;
    if (cameraTarget) return { latitude: cameraTarget.latitude, longitude: cameraTarget.longitude };
    if (focusLocation) return { latitude: focusLocation.latitude, longitude: focusLocation.longitude };
    if (locations[0]) return { latitude: locations[0].latitude, longitude: locations[0].longitude };
    return null;
  }, [selectedPosition, cameraTarget, focusLocation, locations]);

  const mapTypeId2D =
    mode === 'satellite'
      ? 'satellite'
      : mode === 'terrain'
      ? 'terrain'
      : mode === 'roadmap'
      ? 'roadmap'
      : 'hybrid';

  const modeButtons: Array<{
    id: EarthMapMode;
    labelAr: string;
    labelEn: string;
    icon: ReactNode;
    requires3D?: boolean;
  }> = [
    {
      id: '3d_hybrid',
      labelAr: '3D إيرث',
      labelEn: '3D Earth',
      icon: <Globe2 className="w-3.5 h-3.5" />,
      requires3D: true,
    },
    {
      id: '3d_satellite',
      labelAr: '3D صافي',
      labelEn: '3D Sat',
      icon: <Mountain className="w-3.5 h-3.5" />,
      requires3D: true,
    },
    {
      id: 'hybrid',
      labelAr: 'قمر هجين',
      labelEn: 'Hybrid',
      icon: <Layers className="w-3.5 h-3.5" />,
    },
    {
      id: 'satellite',
      labelAr: 'قمر صناعي',
      labelEn: 'Satellite',
      icon: <Satellite className="w-3.5 h-3.5" />,
    },
    {
      id: 'terrain',
      labelAr: 'التضاريس والجبال',
      labelEn: 'Terrain',
      icon: <Mountain className="w-3.5 h-3.5" />,
    },
    {
      id: 'roadmap',
      labelAr: 'طرق',
      labelEn: 'Roads',
      icon: <MapIcon className="w-3.5 h-3.5" />,
    },
  ];

  const handle3DClick = (e: Map3DClickEvent) => {
    if (!onMapClick) return;
    const pos = e.detail?.position;
    if (!pos) return;
    const lat = typeof pos.lat === 'number' ? pos.lat : Number(pos.lat);
    const lng = typeof pos.lng === 'number' ? pos.lng : Number(pos.lng);
    if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
      onMapClick(Number(lat.toFixed(6)), Number(lng.toFixed(6)));
    }
  };

  const containerClasses = isFullscreen
    ? 'fixed inset-3 z-50 flex flex-col rounded-xl border border-slate-700 bg-slate-950 shadow-2xl overflow-hidden'
    : `relative flex flex-col w-full ${heightClass} rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-900`;

  return (
    <div className={containerClasses}>
      <ElevationInspector coordinate={inspectedCoordinate} onElevation={setElevationMeters} />

      {/* Top Interactive Map & Satellite Mode Bar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-1.5 bg-slate-900/95 text-slate-100 border-b border-slate-800 z-10">
        <div className="flex flex-wrap items-center gap-1">
          {modeButtons
            .filter((b) => !b.requires3D || !map3DFailed)
            .map((btn) => {
              const active = mode === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => {
                    setActiveInfo(null);
                    setMode(btn.id);
                  }}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-teal-600 text-white shadow-sm'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white'
                  }`}
                >
                  {btn.icon}
                  <span>{t(btn.labelAr, btn.labelEn)}</span>
                </button>
              );
            })}
        </div>

        <div className="flex items-center gap-1.5">
          <select
            aria-label={t('الانتقال إلى تضاريس أو موقع', 'Jump to terrain or site')}
            defaultValue=""
            onChange={(e) => {
              handleJumpTo(e.target.value);
              e.target.value = '';
            }}
            className="h-7 px-2 rounded bg-slate-800 border border-slate-700 text-[11px] text-slate-200 focus:outline-none focus:border-teal-500 max-w-[170px]"
          >
            <option value="">{t('استعراض التضاريس والمواقع...', 'Explore sites & peaks...')}</option>
            {locations.length > 0 && (
              <optgroup label={t('المواقع التشغيلية', 'Operational Sites')}>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {lang === 'ar' ? loc.nameAr : loc.nameEn}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label={t('قمم وتضاريس جغرافية', 'Mountains & Terrain')}>
              {TERRAIN_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {lang === 'ar' ? p.nameAr : p.nameEn}
                </option>
              ))}
            </optgroup>
          </select>

          {elevationMeters !== null && (
            <span
              className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 border border-slate-700 text-[11px] font-mono tabular-nums text-emerald-300"
              title={t('الارتفاع التقريبي عن سطح البحر', 'Estimated elevation ASL')}
            >
              <Mountain className="w-3 h-3" />
              {elevationMeters.toLocaleString()} {t('م', 'm')}
            </span>
          )}

          <button
            type="button"
            onClick={() => setIsFullscreen((f) => !f)}
            title={isFullscreen ? t('تصغير الخريطة', 'Exit fullscreen') : t('ملء الشاشة', 'Fullscreen')}
            className="inline-flex items-center justify-center w-7 h-7 rounded bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700 transition-colors"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Viewport */}
      <div className="relative flex-1 min-h-0 w-full">
        {is3DMode ? (
          <Map3DErrorBoundary onError={handle3DFallback}>
            <Map3D
              ref={map3dRef}
              style={{ width: '100%', height: '100%' }}
              mode={mode === '3d_satellite' ? MapMode.SATELLITE : MapMode.HYBRID}
              defaultCenter={{ lat: initialCenter.lat, lng: initialCenter.lng, altitude: 0 }}
              defaultRange={range}
              defaultTilt={tilt}
              defaultHeading={heading}
              defaultRoll={0}
              defaultLabelsDisabled={mode === '3d_satellite'}
              onClick={handle3DClick}
              onError={handle3DFallback}
              internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
            >
              {locations.map((loc) => (
                <Marker3D
                  key={`3d-loc-${loc.id}`}
                  position={{ lat: loc.latitude, lng: loc.longitude, altitude: 45 }}
                  altitudeMode={AltitudeMode.RELATIVE_TO_GROUND}
                  extruded
                  title={lang === 'ar' ? loc.nameAr : loc.nameEn}
                  onClick={() =>
                    setActiveInfo({
                      id: `loc-${loc.id}`,
                      kind: 'location',
                      lat: loc.latitude,
                      lng: loc.longitude,
                      title: lang === 'ar' ? loc.nameAr : loc.nameEn,
                      subtitle: `${t('نصف القطر:', 'Radius:')} ${loc.radiusMeters}m`,
                      extra: `${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}`,
                    })
                  }
                >
                  <Pin background="#0f766e" borderColor="#115e59" glyphColor="#ffffff" />
                </Marker3D>
              ))}

              {attendanceRecords.slice(0, 35).map((rec) => {
                const emp = employees.find((e) => e.id === rec.employeeId);
                const isAccepted = rec.status === 'accepted';
                return (
                  <Marker3D
                    key={`3d-att-${rec.id}`}
                    position={{ lat: rec.latitude, lng: rec.longitude, altitude: 25 }}
                    altitudeMode={AltitudeMode.RELATIVE_TO_GROUND}
                    extruded
                    title={emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : rec.employeeId}
                    onClick={() =>
                      setActiveInfo({
                        id: `att-${rec.id}`,
                        kind: 'attendance',
                        lat: rec.latitude,
                        lng: rec.longitude,
                        title: emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : rec.employeeId,
                        subtitle: `${
                          isAccepted ? t('مقبول', 'Accepted') : t('مرفوض جغرافياً', 'Geo-Rejected')
                        } · ${rec.distanceMeters}m`,
                        extra: `${rec.attendanceDate} · ${rec.punchedAt.slice(11, 16)}`,
                      })
                    }
                  >
                    <Pin
                      background={isAccepted ? '#10b981' : '#ef4444'}
                      borderColor={isAccepted ? '#065f46' : '#991b1b'}
                      glyphColor="#ffffff"
                      scale={0.85}
                    />
                  </Marker3D>
                );
              })}

              {selectedPosition && (
                <Marker3D
                  key="3d-selected"
                  position={{
                    lat: selectedPosition.latitude,
                    lng: selectedPosition.longitude,
                    altitude: 60,
                  }}
                  altitudeMode={AltitudeMode.RELATIVE_TO_GROUND}
                  extruded
                  title={t('النقطة المحددة', 'Selected Point')}
                  onClick={() =>
                    setActiveInfo({
                      id: 'selected-point',
                      kind: 'selected',
                      lat: selectedPosition.latitude,
                      lng: selectedPosition.longitude,
                      title: t('النقطة المحددة', 'Selected Point'),
                      subtitle: `${t('نطاق:', 'Radius:')} ${selectedRadiusMeters}m`,
                      extra: `${selectedPosition.latitude.toFixed(5)}, ${selectedPosition.longitude.toFixed(5)}`,
                    })
                  }
                >
                  <Pin background="#f59e0b" borderColor="#92400e" glyphColor="#ffffff" />
                </Marker3D>
              )}

              {activeInfo && (
                <Popover
                  open
                  position={{ lat: activeInfo.lat, lng: activeInfo.lng, altitude: 75 }}
                  altitudeMode={AltitudeMode.RELATIVE_TO_GROUND}
                  onClose={() => setActiveInfo(null)}
                >
                  <div
                    className="p-2.5 text-xs text-slate-900 min-w-[175px]"
                    dir={lang === 'ar' ? 'rtl' : 'ltr'}
                  >
                    <p className="font-bold text-slate-900">{activeInfo.title}</p>
                    <p className="text-slate-600 mt-0.5">{activeInfo.subtitle}</p>
                    {activeInfo.extra && (
                      <p className="font-mono text-[10px] text-slate-500 mt-1">{activeInfo.extra}</p>
                    )}
                  </div>
                </Popover>
              )}
            </Map3D>

            {/* 3D Terrain Camera HUD Controls */}
            <div className="absolute bottom-3 start-3 z-10 flex flex-wrap items-center gap-1 bg-slate-950/85 backdrop-blur-sm border border-slate-700/80 rounded-md p-1 text-[11px] text-slate-200 shadow-lg">
              <button
                type="button"
                onClick={() => update3DCamera({ tilt: tilt >= 60 ? 20 : 68 })}
                className="px-2 py-1 rounded hover:bg-slate-800 transition-colors inline-flex items-center gap-1"
                title={t('تبديل زاوية التضاريس 3D', 'Toggle 3D terrain tilt')}
              >
                <Mountain className="w-3 h-3 text-teal-400" />
                <span>{Math.round(tilt)}°</span>
              </button>
              <button
                type="button"
                onClick={() => update3DCamera({ heading: heading - 45 })}
                className="p-1 rounded hover:bg-slate-800 transition-colors"
                title={t('تدوير يسار', 'Rotate left')}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => update3DCamera({ heading: heading + 45 })}
                className="p-1 rounded hover:bg-slate-800 transition-colors"
                title={t('تدوير يمين', 'Rotate right')}
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => update3DCamera({ heading: 0, tilt: 65 })}
                className="p-1 rounded hover:bg-slate-800 transition-colors"
                title={t('توجيه للشمال', 'Reset north')}
              >
                <Compass className="w-3.5 h-3.5 text-amber-400" />
              </button>
              <button
                type="button"
                onClick={() => update3DCamera({ range: Math.round(range * 0.65) })}
                className="p-1 rounded hover:bg-slate-800 transition-colors"
                title={t('تقريب', 'Zoom in')}
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => update3DCamera({ range: Math.round(range * 1.45) })}
                className="p-1 rounded hover:bg-slate-800 transition-colors"
                title={t('إبعاد', 'Zoom out')}
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </Map3DErrorBoundary>
        ) : (
          <GoogleMap
            style={{ width: '100%', height: '100%' }}
            mapId="DEMO_MAP_ID"
            mapTypeId={mapTypeId2D}
            defaultCenter={initialCenter}
            defaultZoom={focusLocation?.zoom || 13}
            gestureHandling="greedy"
            mapTypeControl={false}
            streetViewControl={true}
            fullscreenControl={false}
            rotateControl={true}
            onClick={(e) => {
              if (!onMapClick || !e.detail.latLng) return;
              onMapClick(
                Number(e.detail.latLng.lat.toFixed(6)),
                Number(e.detail.latLng.lng.toFixed(6))
              );
            }}
            internalUsageAttributionIds={GMP_ATTRIBUTION_IDS}
          >
            <Map2DCameraSync target={cameraTarget} />

            {/* Geofence circles & work site markers */}
            {locations.map((loc) => (
              <React.Fragment key={`2d-loc-${loc.id}`}>
                <Circle
                  center={{ lat: loc.latitude, lng: loc.longitude }}
                  radius={loc.radiusMeters}
                  strokeColor="#0f766e"
                  strokeOpacity={0.9}
                  strokeWeight={2}
                  fillColor="#14b8a6"
                  fillOpacity={0.18}
                  clickable={false}
                />
                <AdvancedMarker
                  position={{ lat: loc.latitude, lng: loc.longitude }}
                  title={lang === 'ar' ? loc.nameAr : loc.nameEn}
                  onClick={() =>
                    setActiveInfo({
                      id: `loc-${loc.id}`,
                      kind: 'location',
                      lat: loc.latitude,
                      lng: loc.longitude,
                      title: lang === 'ar' ? loc.nameAr : loc.nameEn,
                      subtitle: `${t('نصف القطر:', 'Radius:')} ${loc.radiusMeters}m`,
                      extra: `${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}`,
                    })
                  }
                >
                  <Pin background="#0f766e" borderColor="#115e59" glyphColor="#ffffff" />
                </AdvancedMarker>
              </React.Fragment>
            ))}

            {/* Attendance markers */}
            {attendanceRecords.slice(0, 40).map((rec) => {
              const emp = employees.find((e) => e.id === rec.employeeId);
              const isAccepted = rec.status === 'accepted';
              return (
                <AdvancedMarker
                  key={`2d-att-${rec.id}`}
                  position={{ lat: rec.latitude, lng: rec.longitude }}
                  title={emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : rec.employeeId}
                  onClick={() =>
                    setActiveInfo({
                      id: `att-${rec.id}`,
                      kind: 'attendance',
                      lat: rec.latitude,
                      lng: rec.longitude,
                      title: emp ? (lang === 'ar' ? emp.fullNameAr : emp.fullNameEn) : rec.employeeId,
                      subtitle: `${
                        isAccepted ? t('مقبول', 'Accepted') : t('مرفوض جغرافياً', 'Geo-Rejected')
                      } · ${rec.distanceMeters}m`,
                      extra: `${rec.attendanceDate} · ${rec.punchedAt.slice(11, 16)}`,
                    })
                  }
                >
                  <Pin
                    background={isAccepted ? '#10b981' : '#ef4444'}
                    borderColor={isAccepted ? '#065f46' : '#991b1b'}
                    glyphColor="#ffffff"
                    scale={0.85}
                  />
                </AdvancedMarker>
              );
            })}

            {/* Selected / draft position & geofence preview */}
            {selectedPosition && (
              <>
                <Circle
                  center={{ lat: selectedPosition.latitude, lng: selectedPosition.longitude }}
                  radius={selectedRadiusMeters}
                  strokeColor="#b45309"
                  strokeOpacity={0.9}
                  strokeWeight={2}
                  fillColor="#f59e0b"
                  fillOpacity={0.18}
                  clickable={false}
                />
                <AdvancedMarker
                  position={{ lat: selectedPosition.latitude, lng: selectedPosition.longitude }}
                  title={t('النقطة المحددة', 'Selected Point')}
                  onClick={() =>
                    setActiveInfo({
                      id: 'selected-point',
                      kind: 'selected',
                      lat: selectedPosition.latitude,
                      lng: selectedPosition.longitude,
                      title: t('النقطة المحددة', 'Selected Point'),
                      subtitle: `${t('نطاق:', 'Radius:')} ${selectedRadiusMeters}m`,
                      extra: `${selectedPosition.latitude.toFixed(5)}, ${selectedPosition.longitude.toFixed(5)}`,
                    })
                  }
                >
                  <Pin background="#f59e0b" borderColor="#78350f" glyphColor="#ffffff" />
                </AdvancedMarker>
              </>
            )}

            {activeInfo && (
              <InfoWindow
                position={{ lat: activeInfo.lat, lng: activeInfo.lng }}
                onCloseClick={() => setActiveInfo(null)}
              >
                <div
                  className="p-1 text-xs text-slate-900 min-w-[165px]"
                  dir={lang === 'ar' ? 'rtl' : 'ltr'}
                >
                  <p className="font-bold text-slate-900">{activeInfo.title}</p>
                  <p className="text-slate-600 mt-0.5">{activeInfo.subtitle}</p>
                  {activeInfo.extra && (
                    <p className="font-mono text-[10px] text-slate-500 mt-1">{activeInfo.extra}</p>
                  )}
                </div>
              </InfoWindow>
            )}
          </GoogleMap>
        )}
      </div>
    </div>
  );
};

const ApiLoadingGate: React.FC<
  GoogleEarthMapProps & { supportsWebGL2: boolean }
> = (props) => {
  const isLoaded = useApiIsLoaded();
  const { t } = useI18n();

  if (!isLoaded) {
    return (
      <div
        className={`w-full ${props.heightClass || 'h-80'} rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-900 text-slate-300 flex items-center justify-center text-xs gap-2`}
      >
        <Globe2 className="w-4 h-4 animate-spin text-teal-400" />
        <span>{t('جاري تحميل خرائط الأقمار الصناعية والتضاريس...', 'Loading satellite & 3D terrain maps...')}</span>
      </div>
    );
  }

  return <InnerGoogleEarthCanvas {...props} />;
};

export const GoogleEarthMap: React.FC<GoogleEarthMapProps> = (props) => {
  const { lang } = useI18n();
  const apiKey = useMemo(() => resolveGoogleMapsApiKey(), []);
  const supportsWebGL2 = useMemo(() => detectWebGL2Support(), []);

  if (!apiKey) {
    return <LeafletMap {...props} />;
  }

  return (
    <APIProvider
      apiKey={apiKey}
      libraries={['maps', 'maps3d', 'marker', 'elevation']}
      language={lang === 'ar' ? 'ar' : 'en'}
      region="YE"
    >
      <ApiLoadingGate {...props} supportsWebGL2={supportsWebGL2} />
    </APIProvider>
  );
};
