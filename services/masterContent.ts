import { useEffect, useState } from 'react';
import type { MasterSiteKey } from '../MASTER/shared/contentRegistry.js';

type PublicContent = Record<string, string>;

const masterContentEnabled = import.meta.env.VITE_MASTER_CONTENT_ENABLED === 'true';
const configuredApiUrl = (import.meta.env.VITE_MASTER_API_URL || 'https://taxipro-master-api.onrender.com').replace(/\/+$/, '');
const apiBase = configuredApiUrl.endsWith('/api') ? configuredApiUrl : `${configuredApiUrl}/api`;
const cachedContent = new Map<MasterSiteKey, { expiresAt: number; content: PublicContent }>();
const inFlightRequests = new Map<MasterSiteKey, Promise<PublicContent>>();
const CONTENT_CACHE_MS = 60_000;

async function requestPublicContent(site: MasterSiteKey): Promise<PublicContent> {
  const cached = cachedContent.get(site);
  if (cached && cached.expiresAt > Date.now()) return cached.content;

  const existingRequest = inFlightRequests.get(site);
  if (existingRequest) return existingRequest;

  const request = fetch(`${apiBase}/v1/public/content/${site}`, {
    headers: { accept: 'application/json' },
    signal: AbortSignal.timeout(8_000)
  }).then(async response => {
    if (!response.ok) throw new Error(`MASTER public content request failed (${response.status}).`);
    const body: unknown = await response.json();
    if (!body || typeof body !== 'object' || !('content' in body) || !body.content || typeof body.content !== 'object') {
      throw new Error('MASTER public content response has an invalid shape.');
    }

    const content = Object.fromEntries(
      Object.entries(body.content).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    );
    cachedContent.set(site, { expiresAt: Date.now() + CONTENT_CACHE_MS, content });
    return content;
  }).finally(() => {
    inFlightRequests.delete(site);
  });

  inFlightRequests.set(site, request);
  return request;
}

export function useMasterContent(site: MasterSiteKey): PublicContent {
  const [content, setContent] = useState<PublicContent>({});

  useEffect(() => {
    if (!masterContentEnabled) return;
    let active = true;
    void requestPublicContent(site)
      .then(result => {
        if (active) setContent(result);
      })
      .catch(error => {
        if (active) console.warn(`[MASTER content] ${site} content unavailable; using built-in text.`, error);
      });

    return () => {
      active = false;
    };
  }, [site]);

  return content;
}
