/**
 * Close a Telegram/WebView payment window when the host allows it.
 * Normal mobile browsers block window.close() for tabs that were not opened
 * by script, so callers provide a useful fallback for that case.
 */
export const closeWindowOrFallback = (fallback: () => void): void => {
    const telegramWebApp = (window as any).Telegram?.WebApp;

    if (telegramWebApp?.close) {
        try {
            telegramWebApp.close();
            return;
        } catch {
            // Continue to the browser fallback when the host rejects close().
        }
    }

    try {
        window.close();
    } catch {
        // Some WebViews throw when close is not supported.
    }

    window.setTimeout(() => {
        if (!window.closed) fallback();
    }, 250);
};
