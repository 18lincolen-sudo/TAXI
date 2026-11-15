import React from 'react';
import ReactDOM from 'react-dom/client';
import { Provider } from 'react-redux';
import { store } from '../store';
import { PassengerApp } from '../apps/PassengerApp';
import '../index.css';
import '../styles/ux-passenger.css';
import { installChunkLoadRecovery } from '../utils/chunkLoadRecovery';
import { initializeApiUrl } from '../services/passengerApi';

installChunkLoadRecovery();
void initializeApiUrl(localStorage.getItem('taxi_app_script_url') || undefined);
const rootElement = document.getElementById('root');
if (!rootElement) throw new Error("Could not find root element");

ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
        <Provider store={store}>
            <PassengerApp />
        </Provider>
    </React.StrictMode>
);
