import React from 'react';
import './src/index.css';
import { createRoot } from 'react-dom/client';

import App from './src/App.tsx';
import { lazy, Suspense } from 'react';

// Only load Vercel Analytics on actual Vercel deployments (avoids 404 on local/preview/self-host)
const isVercelHost = typeof window !== 'undefined'
    && (window.location.hostname.endsWith('.vercel.app') || import.meta.env.VITE_ENABLE_VERCEL_ANALYTICS === '1');
const VercelAnalytics = isVercelHost
    ? lazy(() => import('@vercel/analytics/react').then(m => ({ default: m.Analytics })))
    : null;

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = createRoot(rootElement);
root.render(
  <React.StrictMode>
    <App />
    {VercelAnalytics && <Suspense fallback={null}><VercelAnalytics /></Suspense>}
  </React.StrictMode>
);