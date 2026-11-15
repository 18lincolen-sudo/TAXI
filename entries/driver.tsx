import React from 'react';
import ReactDOM from 'react-dom/client';
import { Provider } from 'react-redux';
import { store } from '../store';
import { DriverApp } from '../apps/DriverApp';
import '../index.css';
import '../styles/ux-driver.css';
import { setupNativeNotificationHandlers } from '../services/firebase-messaging';
import { installChunkLoadRecovery } from '../utils/chunkLoadRecovery';
import { initializeApiUrl } from '../services/driverApi';

installChunkLoadRecovery();
void initializeApiUrl(localStorage.getItem('taxi_app_script_url') || undefined);
// Initialize push notification listeners for ride alerts
setupNativeNotificationHandlers();

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error("Could not find root element");

ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
        <Provider store={store}>
            <DriverApp />
        </Provider>
    </React.StrictMode>
);
