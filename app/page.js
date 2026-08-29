'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getAllMovies, getDistricts } from '../data/mock';
import { useLanguage } from '../context/LanguageContext';

// SEO note: This is a client component ('use client'), so Next.js metadata exports
// (`export const metadata`) are not supported here and would throw a build error.
// The homepage relies on the root layout's default metadata (app/layout.js), which
// already provides a suitable title and description for this page. Do not convert
// this page into a server component just for metadata — that would break the
// interactive movies grid (search, language filter, district selector).
function formatReleaseDate(dateStr) {
    if (!dateStr) return '';
    const date = new Date(dateStr + 'T00:00:00');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[date.getMonth()]} ${date.getDate()}`;
}

export default function HomePage() {
    const router = useRouter();
    const { t } = useLanguage();
    const [movies, setMovies] = useState([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedLanguage, setSelectedLanguage] = useState('All');
    const [districts, setDistricts] = useState([]);
    const [selectedDistrictId, setSelectedDistrictId] = useState('');

    useEffect(() => {
        const fetchData = async () => {
            const [allMovies, allDistricts] = await Promise.all([
                getAllMovies(),
                getDistricts(),
            ]);
            setMovies(allMovies);
            setDistricts(allDistricts);
            setLoading(false);
        };
        fetchData();
    }, []);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const languages = useMemo(() => {
        const langSet = new Set();
        movies.forEach(m => { if (m.language) langSet.add(m.language); });
        return ['All', ...Array.from(langSet).sort()];
    }, [movies]);

    const filteredMovies = useMemo(() => {
        return movies.filter(movie => {
            const matchesSearch = !searchTerm || movie.title.toLowerCase().includes(searchTerm.toLowerCase());
            const matchesLanguage = selectedLanguage === 'All' || movie.language === selectedLanguage;
            return matchesSearch && matchesLanguage;
        });
    }, [movies, searchTerm, selectedLanguage]);

    const nowShowing = useMemo(() => {
        return filteredMovies.filter(m => {
            // A movie is "Now Showing" only when it currently has at least one show scheduled.
            // A movie that has released but has zero shows (not yet synced today, or pulled after
            // its theatrical run) must not appear here.
            if (!m.has_shows) return false;
            if (!m.release_date) return true;
            const release = new Date(m.release_date + 'T00:00:00');
            return release <= today;
        });
    }, [filteredMovies, today]);

    const comingSoon = useMemo(() => {
        return filteredMovies.filter(m => {
            // Only future-dated movies belong in "Coming Soon". A movie that has already released
            // but now has zero shows is effectively no longer available to book, so it appears in
            // neither section.
            if (!m.release_date) return false;
            const release = new Date(m.release_date + 'T00:00:00');
            return release > today;
        });
    }, [filteredMovies, today]);

    const handleDistrictChange = (e) => {
        const districtId = e.target.value;
        if (districtId) {
            router.push(`/theaters/${districtId}`);
        }
    };

        if (loading) {
        return (
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
                    {Array.from({ length: 10 }).map((_, index) => (
                        <div
                            key={index}
                            className="card overflow-hidden animate-pulse"
                            style={{ animationDelay: `${index * 0.05}s` }}
                        >
                            <div className="aspect-[2/3] w-full bg-gray-300 dark:bg-gray-700 rounded-t-2xl"></div>
                            <div className="p-4 space-y-2">
                                <div className="h-4 bg-gray-300 dark:bg-gray-700 rounded w-3/4"></div>
                                <div className="h-3 bg-gray-300 dark:bg-gray-700 rounded w-1/4"></div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    function renderMovieGrid(movies, showReleaseDate = false) {
        if (movies.length === 0) return null;
        return (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
                {movies.map((movie, index) => (
                    <Link
                        key={movie.id}
                        href={`/movies/${movie.id}`}
                        className="card overflow-hidden animate-slide-up"
                        style={{ animationDelay: `${index * 0.05}s` }}
                    >
                        {movie.poster_url ? (
                            <div className="aspect-[2/3] w-full overflow-hidden">
                                <img
                                    src={movie.poster_url}
                                    alt={movie.title}
                                    className="w-full h-full object-cover"
                                    loading="lazy"
                                />
                            </div>
                        ) : (
                            <div className="aspect-[2/3] w-full bg-gray-200 dark:bg-gray-700 flex flex-col items-center justify-center gap-2">
                                <span className="text-3xl">🎬</span>
                                <span className="text-xs text-gray-500 dark:text-gray-300 font-medium text-center px-2">Poster Coming Soon</span>
                            </div>
                        )}
                        <div className="p-4">
                            <h3 className="font-semibold text-gray-900 dark:text-white text-sm sm:text-base truncate">{movie.title}</h3>
                            {showReleaseDate && movie.release_date && (
                                <p className="text-xs text-gray-500 dark:text-gray-300 mt-1">Releasing {formatReleaseDate(movie.release_date)}</p>
                            )}
                            {movie.language && (
                                <span className="inline-block mt-2 text-xs font-medium text-[#C21807] dark:text-[#FF6B6B] bg-red-50 dark:bg-red-900/30 px-2 py-0.5 rounded-full">
                                    {movie.language}
                                </span>
                            )}
                        </div>
                    </Link>
                ))}
            </div>
        );
    }

    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 animate-fade-in">
            <div className="mb-6 sm:mb-8">
                <h1 className="section-title mb-2">{t('allMovies')}</h1>
            </div>

            {/* District Selector */}
            <div className="mb-4 sm:mb-6">
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                    {t('browseByDistrict')}
                </label>
                <select
                    value={selectedDistrictId}
                    onChange={handleDistrictChange}
                    className="input-field"
                >
                    <option value="">{t('selectDistrict')}</option>
                    {districts.map((district) => (
                        <option key={district.id} value={district.id}>
                            {district.name}
                        </option>
                    ))}
                </select>
            </div>

            {/* Search Input */}
            <div className="relative mb-6">
                <svg className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 dark:text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder={t('search')}
                    className="input-field pl-12"
                />
            </div>

            {/* Language Filter Pills */}
            <div className="flex flex-wrap gap-2 mb-8">
                {languages.map((lang) => (
                    <button
                        key={lang}
                        onClick={() => setSelectedLanguage(lang)}
                        className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${selectedLanguage === lang
                            ? 'bg-[#C21807] text-white'
                            : 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-600'
                            }`}
                    >
                        {lang}
                    </button>
                ))}
            </div>

            {filteredMovies.length === 0 ? (
                <div className="text-center py-20">
                    <p className="text-gray-600 dark:text-gray-400 text-lg">{t('noMoviesFound')}</p>
                    <p className="text-gray-500 dark:text-gray-500 text-sm mt-2">{t('tryAdjustingSearch')}</p>
                </div>
            ) : (
                <>
                    {nowShowing.length > 0 && (
                        <div className="mb-12">
                            <h2 className="section-title text-2xl mb-6 dark:text-white">{t('nowShowing')}</h2>
                            {renderMovieGrid(nowShowing)}
                        </div>
                    )}
                    {comingSoon.length > 0 && (
                        <div>
                            <h2 className="section-title text-2xl mb-6 dark:text-white">{t('comingSoon')}</h2>
                            {renderMovieGrid(comingSoon, true)}
                        </div>
                    )}
                </>
            )}
        </div>
    );
}