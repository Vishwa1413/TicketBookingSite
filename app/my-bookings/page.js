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
    const [cancelToast, setCancelToast] = useState('');

    useEffect(() => {
        const fetchBookings = async () => {
            if (!user) return;
            const { data, error } = await supabase
                .from('bookings')
                .select(`
                    id, seats, total_amount, payment_status, status, created_at, show_date,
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
                // Only show active (confirmed) bookings. Cancelled bookings stay in the database,
                // but are filtered out of the view so past cancellations disappear from this page.
                setBookings((data || []).filter((b) => b.status === 'confirmed'));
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
    // Handles 12-hour AM/PM correctly — 12:00 PM = noon (720), 12:00 AM = midnight (0) — and is
    // tolerant of extra/irregular whitespace, lowercase am/pm, and trailing spaces.
    function parseShowTimeToMinutes(timeStr) {
        if (!timeStr) return null;
        const cleaned = String(timeStr).trim().toUpperCase().replace(/\s+/g, ' ');
        const match = cleaned.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/);
        if (!match) return null;
        let hours = parseInt(match[1], 10);
        const minutes = parseInt(match[2], 10);
        const meridiem = match[3];
        if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
        if (meridiem === 'PM' && hours !== 12) hours += 12;
        if (meridiem === 'AM' && hours === 12) hours = 0;
        return hours * 60 + minutes;
    }

    // Builds a real JS Date for the exact moment a booking's show starts, by combining the
    // booking's show_date (a YYYY-MM-DD calendar date) with the show_time (a time-of-day string
    // like "7:00 PM"). Returns null if either can't be parsed.
    function getShowDateTime(booking) {
        const dateStr = booking.show_date;
        if (!dateStr) return null;
        const dateMatch = String(dateStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!dateMatch) return null;
        const year = parseInt(dateMatch[1], 10);
        const month = parseInt(dateMatch[2], 10) - 1; // Date months are 0-based
        const day = parseInt(dateMatch[3], 10);
        const minutes = parseShowTimeToMinutes(booking.shows?.show_time);
        if (minutes === null) return null;
        const hours = Math.floor(minutes / 60);
        const mins = minutes % 60;
        return new Date(year, month, day, hours, mins, 0, 0);
    }

    // A confirmed booking is cancellable only while its show datetime (real date + time) is still
    // in the future. Unlike the previous time-of-day-only comparison, this correctly considers the
    // calendar day the show is happening on, so a morning/afternoon show today is cancellable as
    // long as the current time is before the show starts (not merely "already passed" in the evening).
    const canCancelBooking = (booking) => {
        if (booking.status !== 'confirmed') return false;
        const showDateTime = getShowDateTime(booking);
        // If the show date/time can't be parsed (e.g. legacy data), fall back to the previous
        // time-of-day comparison so the button still behaves reasonably for such bookings.
        // NOTE: The new show_date column defaults to current_date via the SQL migration, so ALL
        // pre-existing bookings will show today's date even though they were originally booked on a
        // different day. This is a known limitation for legacy rows and matters less going forward,
        // since every NEW booking (via app/checkout/page.js) now stores an accurate show_date.
        if (showDateTime === null) {
            const now = new Date();
            const nowMinutes = now.getHours() * 60 + now.getMinutes();
            const showMinutes = parseShowTimeToMinutes(booking.shows?.show_time);
            if (showMinutes === null) return true;
            return showMinutes > nowMinutes;
        }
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
            // The booking row stays in the DB with status='cancelled' (for record-keeping/admin), but
            // remove it from the displayed list immediately and show a brief confirmation toast.
            setBookings(prev => prev.filter((b) => b.id !== bookingId));
            setCancelToast('Booking cancelled successfully');
            setTimeout(() => setCancelToast(''), 2000);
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

                {cancelToast && (
                    <div className="mb-4 bg-green-50 dark:bg-green-900/30 border-2 border-green-100 dark:border-green-700 text-green-700 dark:text-green-300 px-4 py-3 rounded-xl text-sm font-medium animate-slide-up">
                        {cancelToast}
                    </div>
                )}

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