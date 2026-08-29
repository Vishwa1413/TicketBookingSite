import { AuthProvider } from '../context/AuthContext';
import { ThemeProvider } from '../context/ThemeContext';
import { DistrictProvider } from '../context/DistrictContext';
import { LanguageProvider } from '../context/LanguageContext';
import RequireAuth from '../components/RequireAuth';
import UserMenuClient from '../components/UserMenuClient';
import HamburgerMenu from '../components/HamburgerMenu';
import ServiceWorkerRegister from '../components/ServiceWorkerRegister';
import './globals.css';

export const metadata = {
    title: {
        default: 'Watch Your Show - Book Movie Tickets in Tamil Nadu',
        template: '%s | Watch Your Show',
    },
    description: 'Book movie tickets across all 38 districts of Tamil Nadu. Browse Tamil movies, check showtimes, and book your seats instantly on Watch Your Show.',
    keywords: ['movie tickets tamil nadu', 'tamil movie booking', 'book movie tickets', 'tamil nadu theaters', 'watch your show'],
    applicationName: 'Watch Your Show',
    appleWebApp: {
        capable: true,
        title: 'Watch Your Show',
        statusBarStyle: 'default',
    },
    icons: {
        icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
        apple: [{ url: '/icon-192.png', sizes: '192x192', type: 'image/png' }],
    },
    openGraph: {
        type: 'website',
        siteName: 'Watch Your Show',
        title: 'Watch Your Show - Book Movie Tickets in Tamil Nadu',
        description: 'Book movie tickets across all 38 districts of Tamil Nadu. Browse Tamil movies, check showtimes, and book your seats instantly on Watch Your Show.',
    },
};

export const viewport = {
    width: 'device-width',
    initialScale: 1,
    themeColor: '#C21807',
};

export default function RootLayout({ children }) {
    return (
        <html lang="en" suppressHydrationWarning>
            <body className="bg-gray-50 dark:bg-gray-900 text-gray-900 dark:text-gray-100 transition-colors duration-200">
                <ThemeProvider>
                    <LanguageProvider>
                        <AuthProvider>
                            <DistrictProvider>
                                <RequireAuth>
                                    <header className="sticky top-0 z-50 bg-primary text-white shadow-md">
                                        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                                            <div className="flex items-center justify-between h-16 gap-2">
                                                <div className="flex items-center gap-2 sm:gap-6 min-w-0">
                                                    <a href="/" className="text-lg sm:text-xl font-bold hover:opacity-90 transition whitespace-nowrap">
                                                        Watch Your Show
                                                    </a>
                                                </div>
                                                <nav className="flex items-center gap-1 sm:gap-4 flex-shrink-0">
                                                    <UserMenuClient />
                                                    <HamburgerMenu />
                                                </nav>
                                            </div>
                                        </div>
                                    </header>
                                    <main className="min-h-screen bg-gray-50 dark:bg-gray-900 transition-colors duration-200">
                                        {children}
                                    </main>
                                </RequireAuth>
                            </DistrictProvider>
                        </AuthProvider>
                    </LanguageProvider>
                </ThemeProvider>
                <ServiceWorkerRegister />
            </body>
        </html>
    );
}
