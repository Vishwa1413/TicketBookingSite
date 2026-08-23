'use client';

import Link from 'next/link';

export default function NotFound() {
    return (
        <div className="min-h-[60vh] flex items-center justify-center">
            <div className="text-center">
                <h1 className="text-8xl md:text-9xl font-extrabold text-[#C21807] dark:text-[#FF6B6B] leading-none mb-4 drop-shadow-sm">
                    404
                </h1>
                <h2 className="text-2xl md:text-3xl font-bold text-gray-900 dark:text-white mb-4">
                    Page Not Found
                </h2>
                <p className="text-gray-600 dark:text-gray-400 text-lg max-w-md mx-auto mb-8">
                    The page you're looking for doesn't exist or may have been moved.
                </p>
                <Link href="/" className="btn-primary inline-flex items-center justify-center">
                    Back to Home
                </Link>
            </div>
        </div>
    );
}
