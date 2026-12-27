import { applyYoungLookFromUrl } from './src/fancy/youngLooks';
applyYoungLookFromUrl();
import React from 'react';
import './src/index.css';
import { createRoot } from 'react-dom/client';
import App from './src/App.tsx';

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Could not find root element to mount to');
}

createRoot(rootElement).render(<App />);
