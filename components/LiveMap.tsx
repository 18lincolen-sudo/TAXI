import React, { useEffect, useRef, useState } from 'react';
import isEqual from 'lodash/isEqual';
import { MapPin } from 'lucide-react';
import { MapContainer, TileLayer, Marker, Popup, useMap, ZoomControl, Polyline, Tooltip } from 'react-leaflet';
import * as L from 'leaflet';
import MarkerClusterGroup from 'react-leaflet-markercluster';
import { getStatusConfig } from '../config/statusConfig';
import 'leaflet/dist/leaflet.css';
import 'leaflet.heat';
// leaflet.marker.slideto extends L.Marker with .slideTo()
import 'leaflet.marker.slideto';

// ─── Fix Leaflet Default Icon ────────────────────────────────────────────────
// Use CDN URLs instead of relative module paths to avoid Vite bundling issues
const MARKER_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images';

delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: `${MARKER_CDN}/marker-icon-2x.png`,
  iconUrl:       `${MARKER_CDN}/marker-icon.png`,
  shadowUrl:     `${MARKER_CDN}/marker-shadow.png`,
});

// ─── SVG Marker Factory ───────────────────────────────────────────────────────
const createMarkerIcon = (color: string) => L.divIcon({
    html: `
        <svg width="25" height="41" viewBox="0 0 25 41" xmlns="http://www.w3.org/2000/svg"
             style="filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));">
            <path d="M12.5 0C5.596 0 0 5.596 0 12.5C0 21.875 12.5 41 12.5 41S25 21.875 25 12.5C25 5.596 19.404 0 12.5 0Z" fill="${color}"/>
            <circle cx="12.5" cy="12.5" r="5" fill="white" fill-opacity="0.8"/>
        </svg>`,
    className: 'custom-marker',
    iconSize:    [25, 41],
    iconAnchor:  [12, 41],
    popupAnchor: [1, -34],
});

const redIcon    = createMarkerIcon('#ef4444');
const greenIcon  = createMarkerIcon('#22c55e');
const blueIcon   = createMarkerIcon('#3b82f6');
const orangeIcon = createMarkerIcon('#f97316');

const getStatusIcon = (status?: string) => {
    const s = (status || '').toLowerCase();
    if (s === 'pending' || s === 'broadcasted' || s === 'assigned' || s === 'waiting_assignment') return orangeIcon;
    if (s === 'arrived')                        return orangeIcon;
    if (s === 'in_progress' || s === 'on_route') return blueIcon;
    if (s === 'completed'   || s === 'paid')     return greenIcon;
    if (s === 'cancelled' || s === 'failed' || s === 'expired') return redIcon;
    return orangeIcon;
};

// ─── Passenger Icon ───────────────────────────────────────────────────────────
const createPassengerIcon = () => L.divIcon({
    html: `
    <div class="passenger-pulse">
      <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"
           fill="#fb7185" stroke="#1E293B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
           style="filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));">
        <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </svg>
    </div>
    <style>
      .passenger-pulse { animation: pulse-rose 2s infinite; }
      @keyframes pulse-rose {
        0%   { transform: scale(1);   filter: drop-shadow(0 0 0   rgba(251,113,133,0.7)); }
        70%  { transform: scale(1.1); filter: drop-shadow(0 0 10px rgba(251,113,133,0));   }
        100% { transform: scale(1);   filter: drop-shadow(0 0 0   rgba(251,113,133,0));   }
      }
    </style>`,
    className: 'passenger-marker',
    iconSize:   [24, 24],
    iconAnchor: [12, 12],
});

// ─── Car Icon ─────────────────────────────────────────────────────────────────
const createCarIcon = (heading: number) => L.divIcon({
    html: `
    <div style="transform: rotate(${heading}deg); transition: transform 0.5s ease;">
      <svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 24 24"
           fill="#FBBF24" stroke="#1E293B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
           style="filter: drop-shadow(0 2px 4px rgba(0,0,0,0.3));">
        <path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2" />
        <circle cx="7" cy="17" r="2" />
        <path d="M9 17h6" />
        <circle cx="17" cy="17" r="2" />
      </svg>
    </div>`,
    className: 'driver-marker',
    iconSize:   [32, 32],
    iconAnchor: [16, 16],
});

// ─── Cluster Icon Factory ─────────────────────────────────────────────────────
const createClusterIcon = (cluster: any) => L.divIcon({
    html: `
    <div style="
      background: rgba(251,191,36,0.92);
      border: 2px solid #1E293B;
      border-radius: 50%;
      width: 36px; height: 36px;
      display: flex; align-items: center; justify-content: center;
      font-weight: 700; font-size: 13px;
      color: #1E293B;
      box-shadow: 0 2px 8px rgba(0,0,0,0.4);
    ">${cluster.getChildCount()}</div>`,
    className: 'driver-cluster',
    iconSize: [36, 36],
});

// ─── Types ────────────────────────────────────────────────────────────────────
interface Location {
    lat: number;
    lng: number;
    address?: string;
}

interface LiveMapProps {
    pickup?:      Location;
    destination?: Location;
    driver?:      Location & { heading?: number };
    status?:      string;
    orders?:      any[];
    drivers?:     any[];
    passengers?:  any[];
    apiKey?:      string;
    heatmapData?: number[][];
    showHeatmap?: boolean;
    globalMode?:  boolean;
    className?:   string;
    showTileErrorFallback?: boolean;
    onSmartAssignClick?: (orderId: string) => void;
    selectedOrderId?: string | null;
    onOrderSelect?: (orderId: string) => void;
}

const safeLat = (value: unknown): number | null => {
    if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= -90 && number <= 90 ? number : null;
};
const safeLng = (value: unknown): number | null => {
    if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= -180 && number <= 180 ? number : null;
};
const validCoords = (lat: unknown, lng: unknown): [number, number] | null => {
    const la = safeLat(lat), ln = safeLng(lng);
    return (la !== null && ln !== null) ? [la, ln] : null;
};

const normalizeHeatmapPoints = (data: unknown): number[][] => {
    if (!Array.isArray(data)) {
        console.warn('[LiveMap] Heatmap data is not an array; rendering an empty heatmap.');
        return [];
    }

    let invalidPoints = 0;
    const points = data.flatMap((point): number[][] => {
        if (!Array.isArray(point) || point.length < 2) {
            invalidPoints += 1;
            return [];
        }

        const coordinates = validCoords(point[0], point[1]);
        if (!coordinates) {
            invalidPoints += 1;
            return [];
        }

        const intensity = point[2] === undefined ? undefined : Number(point[2]);
        if (intensity !== undefined && !Number.isFinite(intensity)) {
            invalidPoints += 1;
            return [];
        }

        return [intensity === undefined ? coordinates : [...coordinates, intensity]];
    });

    if (invalidPoints > 0) {
        console.warn('[LiveMap] Skipped malformed heatmap points.', { invalidPoints, totalPoints: data.length });
    }

    return points;
};

// ─── Heatmap Layer ────────────────────────────────────────────────────────────
const HeatmapLayer: React.FC<{ data: number[][] }> = ({ data }) => {
    const map = useMap();
    useEffect(() => {
        if (!data || data.length === 0) return;
        const heatLayer = (L as any).heatLayer(data, {
            radius: 25, blur: 15, maxZoom: 17,
            gradient: { 0.4: 'blue', 0.65: 'lime', 1: 'red' },
        }).addTo(map);
        return () => { map.removeLayer(heatLayer); };
    }, [data, map]);
    return null;
};

// ─── Map Controller ───────────────────────────────────────────────────────────
const MapController: React.FC<{ bounds: L.LatLngBoundsExpression | null }> = ({ bounds }) => {
    const map = useMap();
    useEffect(() => {
        if (bounds) map.fitBounds(bounds, { padding: [50, 50], maxZoom: 16 });
    }, [bounds, map]);
    return null;
};

// ─── Smooth Driver Markers (inner component, has map access) ──────────────────
const DriverMarkers: React.FC<{
    drivers:              any[];
    onSmartAssignClick?:  ((orderId: string) => void);
}> = ({ drivers }) => {
    const map             = useMap();
    const markerRefs      = useRef<Record<string, L.Marker>>({});

    useEffect(() => {
        const currentIds = new Set<string>();

        drivers.forEach(d => {
            const coords = validCoords(d.lat, d.lng);
            if (!coords) return;

            const id = String(d.driverId || d.phone || Math.random());
            currentIds.add(id);

            if (markerRefs.current[id]) {
                // Slide existing marker to new position
                const marker = markerRefs.current[id];
                (marker as any).slideTo(coords, { duration: 1000, keepAtCenter: false });
                // Update heading icon
                marker.setIcon(createCarIcon(d.heading || 0));
            } else {
                // Create new marker
                const marker = L.marker(coords, { icon: createCarIcon(d.heading || 0) });
                const isOnline = d.status === 'online' || d.status === 'in_progress';
                marker.bindPopup(`
                    <div style="text-align:right;font-family:sans-serif;min-width:120px;" dir="rtl">
                        <strong style="color:#1e293b;font-size:14px;display:block;margin-bottom:4px">${d.driverName || ''}</strong>
                        <div style="display:flex;align-items:center;gap:8px;font-size:12px;margin-bottom:4px">
                            <div style="width:8px;height:8px;border-radius:50%;background:${isOnline ? '#22c55e' : '#ef4444'}"></div>
                            <span style="color:#64748b">${d.status === 'online' ? 'פנוי' : d.status === 'in_progress' ? 'בנסיעה' : 'לא זמין'}</span>
                        </div>
                        <div style="font-size:10px;color:#94a3b8;font-family:monospace;margin-top:8px" dir="ltr">${d.phone || ''}</div>
                    </div>
                `);
                marker.addTo(map);
                markerRefs.current[id] = marker;
            }
        });

        // Remove stale markers
        Object.keys(markerRefs.current).forEach(id => {
            if (!currentIds.has(id)) {
                markerRefs.current[id].remove();
                delete markerRefs.current[id];
            }
        });
    }, [drivers, map]);

    // Cleanup on unmount
    useEffect(() => {
        return () => {
            Object.values(markerRefs.current).forEach(m => m.remove());
            markerRefs.current = {};
        };
    }, []);

    return null;
};

// ─── Live Status Overlay Panel ────────────────────────────────────────────────
const LiveOverlay: React.FC<{ orders?: any[]; drivers?: any[]; passengers?: any[] }> = ({
    orders, drivers, passengers,
}) => {
    const onlineDrivers  = drivers?.filter(d => d.status === 'online' || d.status === 'in_progress').length ?? 0;
    const activeRides    = orders?.filter(o  => ['in_progress','on_route','arrived'].includes(o.status)).length ?? 0;
    const pendingOrders  = orders?.filter(o  => ['pending','waiting_assignment','broadcasted','assigned'].includes(o.status)).length ?? 0;
    const livePassengers = passengers?.length ?? 0;

    const stats = [
        { label: 'נהגים פעילים',      value: onlineDrivers,  color: '#C9A45C' },
        { label: 'נסיעות פעילות',     value: activeRides,    color: '#38bdf8' },
        { label: 'ממתינות לשיבוץ',    value: pendingOrders,  color: '#f59e0b' },
        { label: 'נוסעים Live',        value: livePassengers, color: '#fb7185' },
    ];

    return (
        <div style={{
            position: 'absolute', top: 12, right: 12,
            zIndex: 1000, pointerEvents: 'none',
            display: 'flex', flexDirection: 'column', gap: 6, minWidth: 148,
        }}>
            {/* LIVE badge */}
            <div style={{
                background: 'rgba(15,23,42,0.88)',
                backdropFilter: 'blur(10px)',
                border: '1px solid rgba(255,255,255,0.09)',
                borderRadius: 10, padding: '6px 12px',
                display: 'flex', alignItems: 'center', gap: 7,
            }}>
                <span style={{
                    width: 8, height: 8, borderRadius: '50%',
                    background: '#22c55e',
                    boxShadow: '0 0 6px #22c55e',
                    display: 'inline-block',
                    animation: 'livePulse 1.5s ease-in-out infinite',
                }}/>
                <span style={{ color: '#f8fafc', fontSize: 11, fontWeight: 700, letterSpacing: 3, textTransform: 'uppercase' }}>
                    Live
                </span>
                <style>{`
                    @keyframes livePulse {
                        0%, 100% { opacity: 1; box-shadow: 0 0 6px #22c55e; }
                        50%       { opacity: 0.3; box-shadow: 0 0 2px #22c55e; }
                    }
                `}</style>
            </div>

            {/* Stat rows */}
            {stats.map(s => (
                <div key={s.label} style={{
                    background: 'rgba(15,23,42,0.78)',
                    backdropFilter: 'blur(8px)',
                    border: '1px solid rgba(255,255,255,0.06)',
                    borderRadius: 8, padding: '5px 10px',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12,
                }}>
                    <span style={{ color: '#94a3b8', fontSize: 10, fontWeight: 500 }}>{s.label}</span>
                    <span style={{ color: s.color, fontSize: 14, fontWeight: 700 }}>{s.value}</span>
                </div>
            ))}
        </div>
    );
};

// ─── Main Component ───────────────────────────────────────────────────────────
export const LiveMapComponent: React.FC<LiveMapProps> = ({
    pickup, destination, driver, status,
    orders, drivers, passengers,
    heatmapData, showHeatmap,
    globalMode, className,
    showTileErrorFallback = false,
    onSmartAssignClick,
    selectedOrderId,
    onOrderSelect,
}) => {
    const [hasTileError, setHasTileError] = useState(false);
    const safeOrders = orders?.filter(order => order != null) ?? [];
    const safeDrivers = drivers?.filter(item => item != null) ?? [];
    const safePassengers = passengers?.filter(passenger => passenger != null) ?? [];
    const safeHeatmapData = React.useMemo(() => normalizeHeatmapPoints(heatmapData), [heatmapData]);
    const isGlobal = globalMode || safeOrders.length > 0 || safeDrivers.length > 0;

    // ── Bounds ────────────────────────────────────────────────────────────────
    const bounds = React.useMemo(() => {
        const points: L.LatLngExpression[] = [];

        if (showHeatmap && safeHeatmapData.length > 0) {
            safeHeatmapData.forEach(p => {
                const c = validCoords(p[0], p[1]);
                if (c) points.push(c);
            });
        }

        if (pickup)      { const c = validCoords(pickup.lat,      pickup.lng);      if (c) points.push(c); }
        if (destination) { const c = validCoords(destination.lat, destination.lng); if (c) points.push(c); }
        if (driver)      { const c = validCoords(driver.lat,      driver.lng);      if (c) points.push(c); }

        safeOrders.forEach(o => {
            const pu = validCoords(o.pickupLat, o.pickupLng);
            if (pu) points.push(pu);
            if (['assigned','arrived','in_progress','on_route'].includes(o.status)) {
                const ds = validCoords(o.destinationLat, o.destinationLng);
                if (ds) points.push(ds);
            }
        });

        safeDrivers.forEach(d => {
            const c = validCoords(d.lat, d.lng);
            if (c) points.push(c);
        });

        safePassengers.forEach(p => {
            const c = validCoords(p.lat, p.lng);
            if (c) points.push(c);
        });

        if (points.length === 0) return null;
        return L.latLngBounds(points as L.LatLngExpression[]);
    }, [pickup, destination, driver, safeOrders, safeDrivers, safePassengers, safeHeatmapData, showHeatmap]);

    const center: L.LatLngExpression =
        (pickup && pickup.lat) ? [pickup.lat, pickup.lng] : [32.0853, 34.7818];

    useEffect(() => {
        setHasTileError(false);
    }, [pickup?.lat, pickup?.lng, destination?.lat, destination?.lng]);

    const handleTileError = () => {
        if (showTileErrorFallback) setHasTileError(true);
    };

    return (
        <div className={`w-full h-full rounded-2xl overflow-hidden shadow-[inset_0_2px_10px_rgba(0,0,0,0.04)] border border-slate-100 surface ${className ?? ''} relative z-0`}>
            <MapContainer
                center={center}
                zoom={13}
                style={{ height: '100%', width: '100%', background: 'transparent' }}
                zoomControl={false}
            >
                <TileLayer
                    url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
                    errorTileUrl="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                    eventHandlers={{ tileerror: handleTileError }}
                />

                {/* Heatmap */}
                {showHeatmap && <HeatmapLayer data={safeHeatmapData} />}

                {/* ── Single Trip ──────────────────────────────────────────── */}
                {!showHeatmap && pickup && validCoords(pickup.lat, pickup.lng) && (
                    <Marker position={[pickup.lat, pickup.lng]} icon={getStatusIcon(status)}>
                        <Popup>Pickup: {pickup.address}</Popup>
                    </Marker>
                )}
                {!showHeatmap && destination && validCoords(destination.lat, destination.lng) && (
                    <Marker position={[destination.lat, destination.lng]}
                            icon={status === 'completed' || status === 'paid' ? greenIcon : redIcon}>
                        <Popup>Destination: {destination.address}</Popup>
                    </Marker>
                )}
                {driver && validCoords(driver.lat, driver.lng) && (
                    <Marker position={[driver.lat, driver.lng]} icon={createCarIcon(driver.heading || 0)}>
                        <Popup>Driver</Popup>
                        <Tooltip permanent direction="top" offset={[0, -20]}>
                            <div className="font-black text-[10px] surface-card px-3 py-1.5 rounded-xl shadow-2xl border border-slate-100 text-amber-400 uppercase tracking-widest">
                                {driver.address || 'נהג בדרך'}
                            </div>
                        </Tooltip>
                    </Marker>
                )}

                {/* ── Global: Orders ───────────────────────────────────────── */}
                {!showHeatmap && safeOrders.map((o, idx) => {
                    const puCoords = validCoords(o.pickupLat, o.pickupLng);
                    const dsCoords = validCoords(o.destinationLat, o.destinationLng);
                    const activeStatuses = ['assigned','arrived','in_progress','on_route','completed','paid'];
                    return (
                        <React.Fragment key={`order-group-${idx}`}>
                            {puCoords && (
                                <Marker
                                    position={puCoords}
                                    icon={selectedOrderId === String(o.orderId) ? createMarkerIcon('#6366f1') : getStatusIcon(o.status)}
                                    eventHandlers={{ click: () => onOrderSelect?.(String(o.orderId)) }}
                                >
                                    <Popup>
                                        <div className="text-right font-sans" dir="rtl">
                                            <strong className="text-slate-800 block mb-1">נוסע: {o.customerName || 'לקוח מזדמן'}</strong>
                                            <div className="text-xs text-slate-500 mb-2">{o.pickupAddress}</div>
                                            <div className="text-xs mb-3">סטטוס: <b>{getStatusConfig(o.status).label}</b></div>
                                            {(o.status === 'pending' || o.status === 'waiting_assignment') && onSmartAssignClick && (
                                                <button
                                                    onClick={() => onSmartAssignClick(o.orderId)}
                                                    className="bg-indigo-600 text-white px-3 py-1.5 rounded-lg w-full text-xs font-bold shadow hover:bg-indigo-700 transition-colors"
                                                >
                                                    שיבוץ נהג חכם 🚀
                                                </button>
                                            )}
                                        </div>
                                    </Popup>
                                </Marker>
                            )}
                            {dsCoords && activeStatuses.includes(o.status) && (
                                <Marker
                                    position={dsCoords}
                                    icon={selectedOrderId === String(o.orderId) ? createMarkerIcon('#6366f1') : o.status === 'completed' || o.status === 'paid' ? greenIcon : redIcon}
                                    eventHandlers={{ click: () => onOrderSelect?.(String(o.orderId)) }}
                                >
                                    <Popup>
                                        <strong dir="ltr">הזמנה #{o.orderId} · יעד</strong><br />
                                        {o.destinationAddress}<br />
                                        סטטוס: {getStatusConfig(o.status).label}
                                    </Popup>
                                </Marker>
                            )}
                            {puCoords && dsCoords && activeStatuses.includes(o.status) && (
                                <Polyline
                                    positions={[puCoords, dsCoords]}
                                    color={o.status === 'completed' || o.status === 'paid' ? '#22c55e' : '#C9A45C'}
                                    weight={2} opacity={0.6} dashArray="5, 10"
                                />
                            )}
                        </React.Fragment>
                    );
                })}

                {/* ── Global: Drivers (clustered + smooth movement) ────────── */}
                {!showHeatmap && safeDrivers.length > 0 && (
                    <MarkerClusterGroup
                        chunkedLoading
                        maxClusterRadius={60}
                        iconCreateFunction={createClusterIcon}
                    >
                        <DriverMarkers drivers={safeDrivers} />
                    </MarkerClusterGroup>
                )}

                {/* ── Global: Passengers ───────────────────────────────────── */}
                {safePassengers.map((p, idx) => {
                    const coords = validCoords(p.lat, p.lng);
                    if (!coords) return null;
                    return (
                        <Marker key={`passenger-${idx}`} position={coords} icon={createPassengerIcon()}>
                            <Popup>
                                <div className="text-right font-sans" dir="rtl">
                                    <strong className="text-slate-800 text-sm block mb-1">נוסע בזמן אמת</strong>
                                    <div className="text-[10px] text-slate-400 font-mono mb-2" dir="ltr">{p.phone}</div>
                                    <div className="text-xs text-rose-500 font-bold">משתף מיקום בוואטסאפ</div>
                                    <div className="text-[10px] text-slate-400 mt-2">עודכן: {new Date(p.timestamp).toLocaleTimeString('he-IL')}</div>
                                </div>
                            </Popup>
                        </Marker>
                    );
                })}

                <MapController bounds={bounds} />

                {/* ── Live Overlay Panel ───────────────────────────────────── */}
                {isGlobal && (
                    <LiveOverlay orders={safeOrders} drivers={safeDrivers} passengers={safePassengers} />
                )}
            </MapContainer>

            {showTileErrorFallback && hasTileError && (
                <div role="status" className="passenger-map-fallback absolute inset-0 z-[500] flex items-center justify-center p-6 text-center">
                    <div className="max-w-sm">
                        <MapPin className="mx-auto mb-3 text-amber-700" size={30} aria-hidden="true" />
                        <strong className="block text-lg font-black text-slate-950">המפה אינה זמינה כרגע</strong>
                        <p className="mt-2 text-sm leading-relaxed text-slate-700">
                            {pickup?.address && destination?.address
                                ? `${pickup.address} ← ${destination.address}`
                                : 'פרטי המסלול והסטטוס נשארים זמינים למטה.'}
                        </p>
                    </div>
                </div>
            )}

            <div className="absolute bottom-4 left-4 text-[9px] font-mono text-slate-500 surface px-3 py-1 rounded-full border border-slate-100 z-[1000] tracking-widest uppercase">
                &copy; OpenStreetMap | CartoDB Dark
            </div>
        </div>
    );
};

export const LiveMap = React.memo(LiveMapComponent, (prevProps, nextProps) =>
    isEqual(prevProps.orders,      nextProps.orders)      &&
    isEqual(prevProps.drivers,     nextProps.drivers)     &&
    isEqual(prevProps.passengers,  nextProps.passengers)  &&
    isEqual(prevProps.driver,      nextProps.driver)      &&
    isEqual(prevProps.pickup,      nextProps.pickup)      &&
    isEqual(prevProps.destination, nextProps.destination) &&
    prevProps.status      === nextProps.status      &&
    prevProps.showHeatmap === nextProps.showHeatmap  &&
    isEqual(prevProps.heatmapData, nextProps.heatmapData) &&
    prevProps.globalMode  === nextProps.globalMode &&
    prevProps.selectedOrderId === nextProps.selectedOrderId
    && prevProps.onOrderSelect === nextProps.onOrderSelect
);