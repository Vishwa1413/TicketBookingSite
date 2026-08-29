// Web App Manifest for PWA "Add to Home Screen" support.
// Next.js App Router (v14) supports the app/manifest.js convention, which
// automatically injects <link rel="manifest" href="/manifest.webmanifest">.
export default function manifest() {
    return {
        name: 'Watch Your Show - Movie Tickets Tamil Nadu',
        short_name: 'Watch Your Show',
        description: 'Book movie tickets across Tamil Nadu',
        start_url: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#C21807',
        icons: [
            {
                src: '/icon-192.png',
                sizes: '192x192',
                type: 'image/png',
                purpose: 'any',
            },
            {
                src: '/icon-512.png',
                sizes: '512x512',
                type: 'image/png',
                purpose: 'any',
            },
        ],
    };
}
