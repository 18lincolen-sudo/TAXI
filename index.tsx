import React from 'react';
import ReactDOM from 'react-dom/client';
import { Provider } from 'react-redux';
import { store } from './store';
import { PassengerApp } from './apps/PassengerApp';
import './index.css';
import { setupNativeNotificationHandlers } from './services/firebase-messaging';

// Initialize push notification listeners for order/payment alerts
setupNativeNotificationHandlers();

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error("Could not find root element");

ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
        <Provider store={store}>
            <PassengerApp />
        </Provider>
    </React.StrictMode>
);

// Register Service Worker for PWA / Offline Stability
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js', { scope: '/' })
            .then(reg => console.log('[PWA] Service Worker registered:', reg.scope))
            .catch(err => console.warn('[PWA] Service Worker registration failed:', err));
    });
}