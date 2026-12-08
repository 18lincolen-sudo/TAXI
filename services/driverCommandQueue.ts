import { ApiResponse } from '../types';
import { sendToBackend, ensureIdempotencyKey } from './api';
import { getFromCache, saveToCache } from './indexedDBCache';

type QueuedCommand = { id: string; action: string; payload: Record<string, any>; createdAt: number };
const QUEUE_KEY = 'driver_command_outbox_v1';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
let flushInProgress = false;

const readQueue = async (): Promise<QueuedCommand[]> => (await getFromCache<QueuedCommand[]>(QUEUE_KEY)) || [];
const writeQueue = async (items: QueuedCommand[]) => saveToCache(QUEUE_KEY, items.slice(-50), MAX_AGE_MS);
const isRetryable = (response: ApiResponse<any>) =>
  !response || response.error_code === 'TIMEOUT' || response.error_code === 'PARSE_ERROR' ||
  response.error_code === 'SERVER_BUSY_HTML' || response.error_code === 'GATEWAY_OFFLINE' ||
  /תקשורת|חיבור|שרת|timeout|network/i.test(String(response.error || ''));

export const enqueueDriverCommand = async (action: string, payload: Record<string, any>) => {
  const command = { id: ensureIdempotencyKey(action, payload) || `${action}-${Date.now()}`, action, payload: { ...payload }, createdAt: Date.now() };
  const queue = await readQueue();
  if (!queue.some(item => item.id === command.id)) {
    queue.push(command);
    await writeQueue(queue);
  }
  return { ok: true, queued: true, data: { queued: true, commandId: command.id } } as ApiResponse<any> & { queued: boolean };
};

export const flushDriverCommands = async () => {
  // FE-04: Do not flush when there is no active driver session — avoids
  // spurious 401 → Telegram spam after logout.
  if (typeof localStorage !== 'undefined' && !localStorage.getItem('taxi_driver_token')) return;
  if (flushInProgress || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  flushInProgress = true;
  try {
    const queue = await readQueue();
    const nextQueue: QueuedCommand[] = [];
    for (let index = 0; index < queue.length; index++) {
      const command = queue[index];
      if (Date.now() - command.createdAt > MAX_AGE_MS) continue;
      const response = await sendToBackend(command.action, command.payload);
      if (!response.ok && isRetryable(response)) {
        nextQueue.push(command, ...queue.slice(index + 1));
        break;
      }
    }
    await writeQueue(nextQueue);
  } finally { flushInProgress = false; }
};

export const sendDriverCommand = async <T>(action: string, payload: Record<string, any>): Promise<ApiResponse<T> & { queued?: boolean }> => {
  ensureIdempotencyKey(action, payload);
  if (typeof navigator !== 'undefined' && !navigator.onLine) return enqueueDriverCommand(action, payload);
  const response = await sendToBackend<T>(action, payload);
  if (!response.ok && isRetryable(response)) return enqueueDriverCommand(action, payload);
  return response;
};

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { void flushDriverCommands(); });
  window.setInterval(() => { void flushDriverCommands(); }, 15000);
}
