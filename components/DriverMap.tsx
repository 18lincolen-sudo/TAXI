import React from 'react';

interface DriverMapProps {
  apiKey?: string;
  pickupLat?: number | string;
  pickupLng?: number | string;
  destLat?: number | string;
  destLng?: number | string;
  showUserLocation?: boolean;
  className?: string;
}

/**
 * Lightweight map preview used in AcceptRide flow.
 * Uses Google Maps embed URL and gracefully falls back when coordinates are missing.
 */
export const DriverMap: React.FC<DriverMapProps> = ({
  pickupLat,
  pickupLng,
  destLat,
  destLng,
  className = 'h-44 w-full'
}) => {
  const toCoordinate = (value: number | string | undefined) => {
    if (value === undefined || value === null || value === '') return undefined;
    const coordinate = Number(value);
    return Number.isFinite(coordinate) ? coordinate : undefined;
  };
  const normalizedPickupLat = toCoordinate(pickupLat);
  const normalizedPickupLng = toCoordinate(pickupLng);
  const normalizedDestLat = toCoordinate(destLat);
  const normalizedDestLng = toCoordinate(destLng);
  const hasPickup = normalizedPickupLat !== undefined && normalizedPickupLng !== undefined;
  const hasDest = normalizedDestLat !== undefined && normalizedDestLng !== undefined;

  if (!hasPickup) {
    return (
      <div className={`${className} w-full bg-slate-100 flex items-center justify-center text-sm text-slate-500`}>
        מיקום הנסיעה יוצג כאן
      </div>
    );
  }

  const origin = `${normalizedPickupLat},${normalizedPickupLng}`;
  const destination = hasDest ? `${normalizedDestLat},${normalizedDestLng}` : origin;
  const mapsUrl = `https://www.google.com/maps?saddr=${encodeURIComponent(origin)}&daddr=${encodeURIComponent(destination)}&output=embed`;

  return (
    <iframe
      title="driver-map-preview"
      src={mapsUrl}
      className={`${className} w-full border-0`}
      loading="lazy"
      referrerPolicy="no-referrer-when-downgrade"
      allowFullScreen
    />
  );
};
