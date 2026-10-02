/**
 * Recover from a stale tab or service worker that requests a chunk removed by
 * a newer Netlify deploy. Reload once for each missing chunk to fetch current
 * HTML and asset references without creating a reload loop.
 */
export const installChunkLoadRecovery = (): void => {
  if (typeof window === 'undefined') return;

  window.addEventListener('vite:preloadError', (event: Event) => {
    const detail = event as Event & { payload?: unknown };
    const message = detail.payload instanceof Error
      ? detail.payload.message
      : String(detail.payload || 'unknown-chunk');
    const assetUrl = message.match(/https?:\/\/[^\s"']+/)?.[0] || message;
    const storageKey = `taxipro:chunk-reload:${assetUrl}`;

    try {
      if (window.sessionStorage.getItem(storageKey) === '1') return;
      window.sessionStorage.setItem(storageKey, '1');
    } catch {
      // Avoid a reload loop if this browser blocks session storage.
      return;
    }

    window.location.reload();
  });
};
