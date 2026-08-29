'use client';

import { usePathname } from 'next/navigation';
import UserMenuClient from './UserMenuClient';
import HamburgerMenu from './HamburgerMenu';

export default function SiteHeader() {
    const pathname = usePathname();

    // Auth pages (login/signup) have their own standalone layout and must not
    // show the app header or hamburger menu, regardless of auth state.
    if (pathname === '/login' || pathname === '/signup') {
        return null;
    }

    return (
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
    );
}