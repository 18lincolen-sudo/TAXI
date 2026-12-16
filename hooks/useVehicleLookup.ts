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
  const activeLookup = useRef<{ plate: string; promise: Promise<void> } | null>(null);
  const completedLookup = useRef<{ plate: string; retryable: boolean } | null>(null);

  const check = useCallback((value = plate, force = false): Promise<void> => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    const normalizedPlate = normalizeVehiclePlate(value);
    if (normalizedPlate.length < 7 || normalizedPlate.length > 8) return Promise.resolve();
    if (!force) {
      if (activeLookup.current?.plate === normalizedPlate) return activeLookup.current.promise;
      if (completedLookup.current?.plate === normalizedPlate && !completedLookup.current.retryable) {
        return Promise.resolve();
      }
    }

    const currentRequestId = ++requestId.current;
    setState({ status: 'loading' });
    let lookupPromise: Promise<void>;
    lookupPromise = Promise.resolve()
      .then(() => lookupVehicle(normalizedPlate))
      .then((response) => {
        if (currentRequestId !== requestId.current) return;
        if (response.ok && response.data) {
          const retryable = response.data.status === 'unavailable' || response.data.status === 'unavailable_expiry';
          completedLookup.current = { plate: normalizedPlate, retryable };
          setState({ status: 'idle', vehicle: response.data });
        } else {
          const errorCode = response.error_code || response.errorCode;
          completedLookup.current = { plate: normalizedPlate, retryable: true };
          setState({ status: errorCode === 'RATE_LIMITED' ? 'rate_limited' : 'unavailable' });
        }
      })
      .catch(() => {
        if (currentRequestId === requestId.current) {
          completedLookup.current = { plate: normalizedPlate, retryable: true };
          setState({ status: 'unavailable' });
        }
      })
      .finally(() => {
        if (activeLookup.current?.promise === lookupPromise) activeLookup.current = null;
      });
    activeLookup.current = { plate: normalizedPlate, promise: lookupPromise };
    return lookupPromise;
  }, [plate]);

  const restore = useCallback((vehicle?: VehicleLookup) => {
    requestId.current += 1;
    activeLookup.current = null;
    restoredVehicle.current = vehicle;
    const restoredPlate = vehicle ? normalizeVehiclePlate(vehicle.plate) : '';
    completedLookup.current = restoredPlate
      ? { plate: restoredPlate, retryable: vehicle?.status === 'unavailable' || vehicle?.status === 'unavailable_expiry' }
      : null;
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
      if (activeLookup.current?.plate === normalizedPlate) activeLookup.current = null;
    };
  }, [plate, check]);

  return { state, check, restore };
};
