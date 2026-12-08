import { useCallback, useEffect, useRef, useState } from 'react';
import { lookupVehicle } from '../services/driverApi';
import { VehicleLookup } from '../types';
import { normalizeVehiclePlate } from '../utils/vehicle';

export type VehicleLookupState =
  | { status: 'idle' | 'loading' | 'unavailable' | 'rate_limited'; vehicle?: VehicleLookup };

export const useVehicleLookup = (plate: string) => {
  const [state, setState] = useState<VehicleLookupState>({ status: 'idle' });
  const requestId = useRef(0);
  const timer = useRef<number | null>(null);
  const restoredVehicle = useRef<VehicleLookup | undefined>(undefined);

  const check = useCallback(async (value = plate) => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    const normalizedPlate = normalizeVehiclePlate(value);
    if (normalizedPlate.length < 7 || normalizedPlate.length > 8) return;

    const currentRequestId = ++requestId.current;
    setState({ status: 'loading' });
    try {
      const response = await lookupVehicle(normalizedPlate);
      if (currentRequestId !== requestId.current) return;

      if (response.ok && response.data) {
        setState({ status: 'idle', vehicle: response.data });
      } else {
        const errorCode = response.error_code || response.errorCode;
        setState({ status: errorCode === 'RATE_LIMITED' ? 'rate_limited' : 'unavailable' });
      }
    } catch {
      if (currentRequestId === requestId.current) setState({ status: 'unavailable' });
    }
  }, [plate]);

  const restore = useCallback((vehicle?: VehicleLookup) => {
    requestId.current += 1;
    restoredVehicle.current = vehicle;
    setState(vehicle ? { status: 'idle', vehicle } : { status: 'idle' });
  }, []);

  useEffect(() => {
    requestId.current += 1;
    const normalizedPlate = normalizeVehiclePlate(plate);
    if (restoredVehicle.current && normalizeVehiclePlate(restoredVehicle.current.plate) === normalizedPlate) {
      setState({ status: 'idle', vehicle: restoredVehicle.current });
      return;
    }
    restoredVehicle.current = undefined;
    setState({ status: 'idle' });
    if (normalizedPlate.length < 7 || normalizedPlate.length > 8) return;
    timer.current = window.setTimeout(() => {
      void check(normalizedPlate);
    }, 600);
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      requestId.current += 1;
    };
  }, [plate, check]);

  return { state, check, restore };
};
