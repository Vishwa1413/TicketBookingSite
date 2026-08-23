'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { supabase } from '../../lib/supabase';
import RequireAuth from '../../components/RequireAuth';

export default function MyBookingsPage() {
    const { user } = useAuth();
    const { t } = useLanguage();
    const [bookings, setBookings] = useState([]);
    const [loading, setLoading] = useState(true);
    const [cancellingId, setCancellingId] = useState(null);
    const [cancelError, setCancelError] = useState('');

    useEffect(() => {
        const fetchBookings = async () => {
            if (!user) return;
            const { data, error } = await supabase
                .from('bookings')
                .select(`
                    id, seats, total_amount, payment_status, status, created_at,
                    show_id,
                    shows!inner(
                        show_time, price,
                        movies!inner(title, poster_url),
                        theaters!inner(name, address)
                    )
                `)
                .eq('user_email', user.email)
                .order('created_at', { ascending: false });

            if (error) {
                console.error('Error fetching bookings:', error);
            } else {
                setBookings(data || []);
            }
            setLoading(false);
        };
        fetchBookings();
    }, [user]);

    function formatDate(dateStr) {
        const d = new Date(dateStr);
        return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    }

    // Parses a show_time string like "7:00 PM" into the total minutes from midnight, or null if invalid.
    function parseShowTimeToMinutes(timeStr) {
        if (!timeStr) return null;
        const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
        if (!match) return null;
        let hours = parseInt(match[1], 10);
        const minutes = parseInt(match[2], 10);
        const meridiem = match[3].toUpperCase();
        if (meridiem === 'PM' && hours !== 12) hours += 12;
        if (meridiem === 'AM' && hours === 12) hours = 0;
        return hours * 60 + minutes;
    }

    // The "shows" table stores show_time only as a time-of-day string (e.g. "7:00 PM") with no date,
    // and bookings don't store a show date either (shows are auto-generated without a specific date).
    // We therefore use the booking's created_at date combined with the show's show_time as a
    // reasonable proxy for when the show takes place, so the Cancel button can be hidden once a show
    // has (approximately) already passed. In a real system the show row would store an actual datetime.
    function getShowDateTimeForBooking(booking) {
        const created = new Date(booking.created_at);
        if (Number.isNaN(created.getTime())) return null;
        const minutes = parseShowTimeToMinutes(booking.shows?.show_time);
        if (minutes === null) return created; // fallback: use the booking timestamp itself
        const dayStart = new Date(created.getFullYear(), created.getMonth(), created.getDate());
        return new Date(dayStart.getTime() + minutes * 60000);
    }

    // A confirmed booking can only be cancelled while its (approximate) show time is still ahead.
    const canCancelBooking = (booking) => {
        if (booking.status !== 'confirmed') return false;
        const showDateTime = getShowDateTimeForBooking(booking);
        if (!showDateTime) return true; // couldn't determine; allow cancellation
        return showDateTime > new Date();
    };

    const handleCancelBooking = async (bookingId) => {
        const confirmed = window.confirm('Are you sure you want to cancel this booking?');
        if (!confirmed) return;
        setCancellingId(bookingId);
        setCancelError('');
        // NOTE: There's no real payment processor integrated (checkout is a mock "Pay Now"), so there
        // is no actual refund to process here. In a production app with real payments, this is where
        // a refund API call would be triggered for the cancelled booking.
        const { error } = await supabase
            .from('bookings')
            .update({ status: 'cancelled' })
            .eq('id', bookingId);
        if (error) {
            console.error('Error cancelling booking:', error);
            setCancelError('Failed to cancel the booking. Please try again.');
        } else {
            // Reflect the cancelled state immediately by updating the local list in place.
            setBookings(prev => prev.map(b => (b.id === bookingId ? { ...b, status: 'cancelled' } : b)));
        }
        setCancellingId(null);
    };

    return (
        <RequireAuth>
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 animate-fade-in">
                <div className="mb-6 sm:mb-8">
                    <h1 className="section-title mb-2">{t('myBookings')}</h1>
                    <div className="breadcrumb">
                        <Link href="/">{t('home')}</Link>
                        <span>/</span>
                        <span className="text-gray-700 dark:text-gray-300 font-medium">{t('myBookings')}</span>
                    </div>
                </div>

                {loading ? (
                    <div className="text-center py-20">
                        <p className="text-gray-600 dark:text-gray-400 text-lg">{t('loadingBookings')}</p>
                    </div>
                ) : bookings.length === 0 ? (
                    <div className="text-center py-20">
                        <p className="text-gray-600 dark:text-gray-400 text-lg">{t('noBookingsYet')}</p>
                        <Link href="/movies" className="text-[#C21807] dark:text-[#FF6B6B] font-semibold mt-4 inline-block hover:underline">{t('browseMovies')}</Link>
                    </div>
                ) : (
                    <div className="space-y-6">
                        {bookings.map((booking) => {
                            const show = booking.shows || {};
                            const movie = show.movies || {};
                            const theater = show.theaters || {};
                            const isCancelled = booking.status === 'cancelled';
                            const detailClass = isCancelled ? 'line-through text-gray-400 dark:text-gray-500' : 'text-gray-600 dark:text-gray-400';
                            return (
                                <div key={booking.id} className={`card p-4 sm:p-6 flex flex-col sm:flex-row gap-4 sm:gap-6 ${isCancelled ? 'opacity-60' : ''}`}>
                                    {movie.poster_url ? (
                                        <div className="w-full sm:w-24 flex-shrink-0">
                                            <img
                                                src={movie.poster_url}
                                                alt={movie.title}
                                                className={`w-full sm:w-24 h-36 object-cover rounded-xl ${isCancelled ? 'grayscale opacity-60' : ''}`}
                                            />
                                        </div>
                                    ) : (
                                        <div className="w-full sm:w-24 flex-shrink-0 h-36 bg-gray-200 dark:bg-gray-700 rounded-xl flex flex-col items-center justify-center gap-1">
                                            <span className="text-2xl">🎬</span>
                                            <span className="text-[10px] text-gray-500 dark:text-gray-300 font-medium text-center px-1">{t('posterComingSoon')}</span>
                                        </div>
                                    )}
                                    <div className="flex-1 min-w-0">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <h3 className={`text-lg font-bold ${isCancelled ? 'line-through' : ''} text-gray-900 dark:text-white truncate`}>{movie.title || 'Unknown'}</h3>
                                            {isCancelled && (
                                                <span className="px-3 py-1 rounded-full text-xs font-bold bg-gray-200 dark:bg-gray-700 text-gray-600 dark:text-gray-300">Cancelled</span>
                                            )}
                                        </div>
                                        <p className={`text-sm ${detailClass} mt-1`}>{theater.name}{theater.address ? `, ${theater.address}` : ''}</p>
                                        <p className={`text-sm ${detailClass}`}>{t('showTime')}: {show.show_time}</p>
                                        <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-sm ${isCancelled ? 'opacity-70' : ''}`}>
                                            <span className={`text-gray-700 dark:text-gray-300 font-medium ${isCancelled ? 'line-through' : ''}`}>{t('seats')}: {booking.seats}</span>
                                            <span className={`text-gray-700 dark:text-gray-300 font-medium ${isCancelled ? 'line-through' : ''}`}>{t('paid')}: ₹{booking.total_amount}</span>
                                            <span className="text-gray-500 dark:text-gray-400 text-xs">{t('bookedOn')} {formatDate(booking.created_at)}</span>
                                        </div>
                                        {!isCancelled && canCancelBooking(booking) && (
                                            <div className="mt-3">
                                                <button
                                                    onClick={() => handleCancelBooking(booking.id)}
                                                    disabled={cancellingId === booking.id}
                                                    className="inline-flex items-center gap-2 border-2 border-red-500 dark:border-red-500 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl px-4 py-2 font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                                >
                                                    {cancellingId === booking.id ? 'Cancelling...' : 'Cancel Booking'}
                                                </button>
                                            </div>
                                        )}
                                        {cancelError && (
                                            <p className="mt-2 text-red-600 dark:text-red-400 text-sm">{cancelError}</p>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </RequireAuth>
    );
}