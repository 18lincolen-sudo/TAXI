import React from 'react';
import { createRoot } from 'react-dom/client';
import { MasterApp } from './MasterApp';
import './styles.css';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('MASTER root element was not found.');

createRoot(rootElement).render(
  <React.StrictMode>
    <MasterApp />
  </React.StrictMode>
);
