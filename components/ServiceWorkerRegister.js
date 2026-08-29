'use client';

import { useEffect } from 'react';

// Registers the PWA service worker. Runs only in the browser and only in
// production (avoids stale-cache issues during local development).
export default function ServiceWorkerRegister() {
    useEffect(() => {
        if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
            if (process.env.NODE_ENV === 'production') {
                window.addEventListener('load', () => {
                    navigator.serviceWorker.register('/sw.js').catch(() => {});
                });
            }
        }
    }, []);

    return null;
}
