import { useEffect, useState } from 'react';
import { getSystemHealth } from './adminApi';

type HealthResult = { ok: boolean; data?: any; error?: string; code?: number; error_code?: string };
type Listener = (result: HealthResult, loading: boolean) => void;

const POLL_INTERVAL_MS = 60_000;
const listeners = new Set<Listener>();
let timer: number | null = null;
let requestInFlight = false;
let blockedByUnauthorized = false;
let lastRequestAt = 0;
let currentResult: HealthResult | null = null;

function notify(loading: boolean) {
  if (currentResult) listeners.forEach(listener => listener(currentResult!, loading));
}

async function checkHealth(force = false) {
  if (requestInFlight || blockedByUnauthorized || document.visibilityState === 'hidden') return;
  if (!force && Date.now() - lastRequestAt < POLL_INTERVAL_MS) return;
  requestInFlight = true;
  lastRequestAt = Date.now();
  listeners.forEach(listener => listener(currentResult || { ok: false }, true));
  try {
    const result = await getSystemHealth() as HealthResult;
    currentResult = result;
    if (!result.ok && (result.code === 401 || result.error_code === 'HTTP_401' || /unauthorized/i.test(result.error || ''))) {
      // A bad/expired admin token must not trigger a permanent GAS + token-refresh loop.
      blockedByUnauthorized = true;
    }
    notify(false);
  } catch (error) {
    currentResult = { ok: false, error: error instanceof Error ? error.message : 'Server Unreachable' };
    notify(false);
  } finally {
    requestInFlight = false;
  }
}

function onVisibilityChange() {
  if (document.visibilityState === 'visible') void checkHealth();
}

function startMonitor() {
  if (timer !== null) return;
  document.addEventListener('visibilitychange', onVisibilityChange);
  void checkHealth();
  timer = window.setInterval(() => void checkHealth(), POLL_INTERVAL_MS);
}

function stopMonitor() {
  if (listeners.size) return;
  if (timer !== null) window.clearInterval(timer);
  timer = null;
  document.removeEventListener('visibilitychange', onVisibilityChange);
  blockedByUnauthorized = false;
  lastRequestAt = 0;
}

/** FE-15: Call after a successful admin re-login to resume health polling in the same tab. */
export function resetHealthMonitorBlock(): void {
  blockedByUnauthorized = false;
  lastRequestAt = 0;
}

export function useSystemHealth() {
  const [state, setState] = useState<{ result: HealthResult | null; loading: boolean }>({ result: currentResult, loading: !currentResult });

  useEffect(() => {
    const listener: Listener = (result, loading) => setState({ result, loading });
    listeners.add(listener);
    if (currentResult) listener(currentResult, false);
    startMonitor();
    return () => {
      listeners.delete(listener);
      stopMonitor();
    };
  }, []);

  return {
    ...state,
    refresh: () => {
      // FE-15: Also clears blockedByUnauthorized so a re-login in the same tab
      // resumes health polling without needing a full page reload.
      blockedByUnauthorized = false;
      lastRequestAt = 0;
      void checkHealth(true);
    },
  };
}
