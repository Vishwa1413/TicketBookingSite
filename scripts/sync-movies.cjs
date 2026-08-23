// scripts/sync-movies.js
// This script fetches upcoming/now-playing Tamil movies from TMDB
// and inserts/updates them in the Supabase "movies" table.
// Run manually with: node scripts/sync-movies.cjs
// (Later this can be automated with a cron job / scheduled task)

require('dotenv').config({ path: '.env.local' });
const { createClient } = require('@supabase/supabase-js');
const nodemailer = require('nodemailer');

const TMDB_API_KEY = process.env.TMDB_API_KEY;
const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
);

// How many days a movie is assumed to remain in Tamil Nadu theaters after release before its
// shows are pulled (bookability removed). See the theatrical-run cleanup step below.
const THEATRICAL_RUN_DAYS = 28;

// Returns a local calendar date string (YYYY-MM-DD) for the given Date.
function toLocalDateString(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

// Returns today's local date as a YYYY-MM-DD string.
function getTodayString() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return toLocalDateString(today);
}

// Returns a local date string N days ago (used for the theatrical-run cutoff).
function getDaysAgoString(days) {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setTime(date.getTime() - days * 24 * 60 * 60 * 1000);
    return toLocalDateString(date);
}

// A movie is considered "released" (and thus gets bookable showtimes) once its release date has
// arrived (today or in the past). Future-dated "Coming Soon" movies must stay with zero shows.
// A missing release date is treated as released so existing behavior is preserved.
function isMovieReleased(releaseDate) {
    if (!releaseDate) return true;
    const release = new Date(`${releaseDate}T00:00:00`);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return release <= today;
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// Sends a "tickets now open" email to every user who requested a notification for this movie and
// hasn't been notified yet, then marks each row notified=true so they are not emailed again.
// Uses the same nodemailer/Gmail pattern as the rest of the app (EMAIL_USER / EMAIL_APP_PASSWORD).
// Each send is wrapped in its own try/catch so one failure doesn't stop the rest, with a small
// delay between emails to avoid rate limits.
async function notifyUsersBookingOpened(movie) {
    let sentCount = 0;
    try {
        const { data: notifyRequests, error: queryError } = await supabase
            .from('notify_requests')
            .select('id, user_email')
            .eq('movie_id', movie.id)
            .eq('notified', false);

        if (queryError) {
            console.log(`Warning: Could not query notify requests for ${movie.title}:`, queryError.message);
            return sentCount;
        }

        for (const request of notifyRequests || []) {
            try {
                const transporter = nodemailer.createTransport({
                    service: 'gmail',
                    auth: {
                        user: process.env.EMAIL_USER,
                        pass: process.env.EMAIL_APP_PASSWORD,
                    },
                });

                await transporter.sendMail({
                    from: `"Watch Your Show" <${process.env.EMAIL_USER}>`,
                    to: request.user_email,
                    subject: `🎬 Tickets now open for ${movie.title}!`,
                    html: `<div style="font-family: sans-serif; padding: 20px; max-width: 500px;">
                        <h2 style="color: #C21807;">Watch Your Show</h2>
                        <h3>🎬 Tickets now open for ${movie.title}!</h3>
                        <p>Good news — booking for <strong>${movie.title}</strong> is now open.</p>
                        <p>Head over to the site, log in, and book your seats before they're gone.</p>
                        <p style="margin-top: 20px; color: #666;">Thank you for visiting — enjoy the show!</p>
                      </div>`,
                });

                const { error: updateError } = await supabase
                    .from('notify_requests')
                    .update({ notified: true })
                    .eq('id', request.id);
                if (updateError) {
                    console.log(`Warning: Could not mark ${request.user_email} as notified for ${movie.title}:`, updateError.message);
                } else {
                    sentCount++;
                }
            } catch (err) {
                console.log(`Warning: Failed to send booking-open email to ${request.user_email} for ${movie.title}:`, err.message);
            }

            await sleep(200); // small delay between emails to avoid rate limits
        }
    } catch (err) {
        console.log(`Warning: Notification step failed for ${movie.title}:`, err.message);
    }
    return sentCount;
}

async function fetchTamilMovies(endpoint) {
    const url = `https://api.themoviedb.org/3/movie/${endpoint}?api_key=${TMDB_API_KEY}&region=IN&with_original_language=ta&language=en-US`;
    const res = await fetch(url);
    const data = await res.json();
    return data.results || [];
}

async function fetchIndiaMovies(endpoint) {
    const url = `https://api.themoviedb.org/3/movie/${endpoint}?api_key=${TMDB_API_KEY}&region=IN&language=en-US`;
    const res = await fetch(url);
    const data = await res.json();
    return data.results || [];
}

async function fetchMovieDetails(movieId) {
    const url = `https://api.themoviedb.org/3/movie/${movieId}?api_key=${TMDB_API_KEY}&language=en-US`;
    const res = await fetch(url);
    return await res.json();
}

async function fetchMovieCredits(movieId) {
    const url = `https://api.themoviedb.org/3/movie/${movieId}/credits?api_key=${TMDB_API_KEY}`;
    const res = await fetch(url);
    return await res.json();
}

async function fetchMovieReleaseDates(movieId) {
    const url = `https://api.themoviedb.org/3/movie/${movieId}/release_dates?api_key=${TMDB_API_KEY}`;
    const res = await fetch(url);
    return await res.json();
}

async function fetchMovieTrailer(movieId) {
    const url = `https://api.themoviedb.org/3/movie/${movieId}/videos?api_key=${TMDB_API_KEY}`;
    const res = await fetch(url);
    const data = await res.json();
    const videos = data.results || [];
    // Priority: official Trailer on YouTube > any Trailer on YouTube > any Teaser on YouTube
    const officialTrailer = videos.find(v => v.type === 'Trailer' && v.site === 'YouTube' && v.official === true);
    if (officialTrailer) return officialTrailer.key;
    const anyTrailer = videos.find(v => v.type === 'Trailer' && v.site === 'YouTube');
    if (anyTrailer) return anyTrailer.key;
    const teaser = videos.find(v => v.type === 'Teaser' && v.site === 'YouTube');
    return teaser ? teaser.key : null;
}

// Translate English text to Tamil using MyMemory's free translation API.
// Note: MyMemory free tier has a ~500 character limit per request and rate limits
// (~5000 words/day without an email param). We truncate to 490 chars to stay safe.
async function translateToTamil(text) {
    if (!text) return null;
    try {
        const truncated = text.length > 490 ? text.slice(0, 490) : text;
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(truncated)}&langpair=en|ta`;
        const res = await fetch(url);
        const data = await res.json();
        return data.responseData?.translatedText || null;
    } catch (err) {
        console.warn('Translation failed:', err.message);
        return null;
    }
}

async function syncMovies() {
    console.log('Fetching Tamil movies from TMDB...');

    const nowPlaying = await fetchTamilMovies('now_playing');
    const upcoming = await fetchTamilMovies('upcoming');

    const allMovies = [...nowPlaying, ...upcoming].filter(
        (m) => m.original_language === 'ta'
    );

    console.log(`Found ${allMovies.length} Tamil movies.`);

    // --- Step 2: Fetch major international releases (assumed Tamil-dubbed) ---
    // This includes major international releases (popularity > 80 or vote_count > 300) based on
    // the assumption that big-budget Hollywood tentpoles typically receive Tamil-dubbed theatrical
    // releases in Tamil Nadu — TMDB's spoken_languages data is often too slow/incomplete to rely
    // on for this, especially for very recent releases.
    console.log('\n--- Fetching major international releases with Tamil dubs ---');
    const internationalNowPlaying = await fetchIndiaMovies('now_playing');
    const internationalUpcoming = await fetchIndiaMovies('upcoming');

    // De-duplicate by TMDB ID and filter to non-Tamil originals that pass popularity threshold
    const existingTmdbIds = new Set(allMovies.map(m => m.id));
    const candidateInternational = [...internationalNowPlaying, ...internationalUpcoming]
        .filter((m) => m.original_language !== 'ta' && !existingTmdbIds.has(m.id))
        .filter((m) => (m.popularity || 0) > 80 || (m.vote_count || 0) > 300);

    console.log(`Found ${candidateInternational.length} major international release candidates.`);

    const internationalMovies = [...candidateInternational];

    console.log(`\nInternational movies to sync (assumed Tamil-dubbed): ${internationalMovies.length}`);
    allMovies.push(...internationalMovies);

    if (allMovies.length === 0) {
        console.log('No Tamil movies found in now_playing/upcoming. Trying discover endpoint...');
        const discoverUrl = `https://api.themoviedb.org/3/discover/movie?api_key=${TMDB_API_KEY}&with_original_language=ta&sort_by=release_date.desc&region=IN`;
        const res = await fetch(discoverUrl);
        const data = await res.json();
        allMovies.push(...(data.results || []));
    }

    let inserted = 0;
    let updated = 0;
    let totalShowsCreated = 0;

    // Cache all theater IDs once for show creation
    let allTheaterIds = [];
    try {
        const { data: theaters } = await supabase.from('theaters').select('id');
        allTheaterIds = (theaters || []).map(t => t.id);
    } catch (err) {
        console.warn('Warning: Could not fetch theaters for show creation:', err.message);
    }

    const showTimes = ['10:00 AM', '1:00 PM', '4:00 PM', '7:00 PM', '9:30 PM'];

    for (const movie of allMovies) {
        const posterUrl = movie.poster_path
            ? `https://image.tmdb.org/t/p/w500${movie.poster_path}`
            : null;

        let description = null;
        let descriptionTa = null;
        let runtime = null;
        let director = null;
        let castNames = null;
        let certificate = 'UA';

        try {
            const details = await fetchMovieDetails(movie.id);
            description = details.overview || null;
            runtime = details.runtime || null;
        } catch (err) {
            console.warn(`Warning: Failed to fetch details for movie ${movie.id} (${movie.title}):`, err.message);
        }

        await sleep(250);

        // Translate description to Tamil (failures leave descriptionTa as null, retried on future runs)
        try {
            descriptionTa = await translateToTamil(description);
        } catch (err) {
            console.warn(`Warning: Translation failed for movie ${movie.id} (${movie.title}):`, err.message);
        }
        await sleep(300);

        try {
            const credits = await fetchMovieCredits(movie.id);
            const directors = (credits.crew || [])
                .filter(person => person.job === 'Director')
                .map(person => person.name);
            director = directors.length > 0 ? directors.join(', ') : null;
            const topCast = (credits.cast || []).slice(0, 4).map(person => person.name);
            castNames = topCast.length > 0 ? topCast.join(', ') : null;
        } catch (err) {
            console.warn(`Warning: Failed to fetch credits for movie ${movie.id} (${movie.title}):`, err.message);
        }

        await sleep(250);

        try {
            const releaseDates = await fetchMovieReleaseDates(movie.id);
            const indiaResult = (releaseDates.results || []).find(r => r.iso_3166_1 === 'IN');
            if (indiaResult && indiaResult.release_dates) {
                const certEntry = indiaResult.release_dates.find(rd => rd.certification && rd.certification.trim() !== '');
                if (certEntry) {
                    certificate = certEntry.certification;
                }
            }
        } catch (err) {
            console.warn(`Warning: Failed to fetch release dates for movie ${movie.id} (${movie.title}):`, err.message);
        }

        await sleep(250);

        let trailerKey = null;
        try {
            trailerKey = await fetchMovieTrailer(movie.id);
        } catch (err) {
            console.warn(`Warning: Failed to fetch trailer for movie ${movie.id} (${movie.title}):`, err.message);
        }

        await sleep(250);

        const { data: existing } = await supabase
            .from('movies')
            .select('id')
            .eq('tmdb_id', movie.id)
            .single();

        if (existing) {
            await supabase
                .from('movies')
                .update({
                    title: movie.title,
                    poster_url: posterUrl,
                    release_date: movie.release_date || null,
                    description: description,
                    description_ta: descriptionTa,
                    runtime: runtime,
                    director: director,
                    cast_names: castNames,
                    certificate: certificate,
                    trailer_key: trailerKey,
                    synced_at: new Date().toISOString(),
                })
                .eq('tmdb_id', movie.id);
            updated++;
        } else {
            const { data: insertedMovie, error: insertError } = await supabase
                .from('movies')
                .insert({
                    title: movie.title,
                    language: 'Tamil',
                    poster_url: posterUrl,
                    tmdb_id: movie.id,
                    release_date: movie.release_date || null,
                    description: description,
                    description_ta: descriptionTa,
                    runtime: runtime,
                    director: director,
                    cast_names: castNames,
                    certificate: certificate,
                    trailer_key: trailerKey,
                })
                .select('id')
                .single();

            if (insertError) {
                console.warn(`Warning: Failed to insert movie ${movie.title}:`, insertError.message);
                continue;
            }

            inserted++;

            // Auto-create shows for this new movie across all theaters. Only create shows for
            // movies that have actually released (release_date is today or in the past) —
            // future-dated "Coming Soon" movies must have zero bookable shows until their
            // release day arrives.
            if (isMovieReleased(movie.release_date) && allTheaterIds.length > 0 && insertedMovie) {
                let showsCreated = 0;
                const showRows = allTheaterIds.map(theaterId => ({
                    theater_id: theaterId,
                    movie_id: insertedMovie.id,
                    show_time: showTimes[Math.floor(Math.random() * showTimes.length)],
                    price: Math.floor(Math.random() * 151) + 150, // 150 to 300
                }));

                // Insert in batches of 50 to avoid request size limits
                for (let i = 0; i < showRows.length; i += 50) {
                    try {
                        const batch = showRows.slice(i, i + 50);
                        const { error: showError } = await supabase.from('shows').insert(batch);
                        if (showError) {
                            console.warn(`Warning: Failed to create shows batch for ${movie.title}:`, showError.message);
                        } else {
                            showsCreated += batch.length;
                        }
                    } catch (err) {
                        console.warn(`Warning: Error creating shows batch for ${movie.title}:`, err.message);
                    }
                }

                totalShowsCreated += showsCreated;
                console.log(`Created ${showsCreated} shows for ${movie.title}`);
            }
        }
    }

    console.log(`Sync complete. Inserted: ${inserted}, Updated: ${updated}, Shows created: ${totalShowsCreated}`);

    // Backfill missing trailers, posters, and Tamil translations for existing movies
    console.log('\n--- Backfilling missing trailers, posters, and Tamil translations ---');
    let backfilled = 0;
    try {
        const { data: missingMovies, error: queryError } = await supabase
            .from('movies')
            .select('id, tmdb_id, title, description, description_ta')
            .or('trailer_key.is.null,poster_url.is.null,description_ta.is.null');

        if (queryError) {
            console.warn('Warning: Could not query movies for backfill:', queryError.message);
        } else if (missingMovies && missingMovies.length > 0) {
            console.log(`Found ${missingMovies.length} movies missing trailer_key, poster_url, or description_ta.`);

            for (const movie of missingMovies) {
                let trailerKey = null;
                let posterUrl = null;
                let descriptionTa = null;

                try {
                    const details = await fetchMovieDetails(movie.tmdb_id);
                    posterUrl = details.poster_path
                        ? `https://image.tmdb.org/t/p/w500${details.poster_path}`
                        : null;
                } catch (err) {
                    console.warn(`Warning: Failed to fetch details for backfill movie ${movie.tmdb_id} (${movie.title}):`, err.message);
                }

                await sleep(250);

                try {
                    trailerKey = await fetchMovieTrailer(movie.tmdb_id);
                } catch (err) {
                    console.warn(`Warning: Failed to fetch trailer for backfill movie ${movie.tmdb_id} (${movie.title}):`, err.message);
                }

                await sleep(250);

                // Translate description to Tamil if missing but English description exists
                if (!movie.description_ta && movie.description) {
                    try {
                        descriptionTa = await translateToTamil(movie.description);
                    } catch (err) {
                        console.warn(`Warning: Translation failed for backfill movie ${movie.tmdb_id} (${movie.title}):`, err.message);
                    }
                    await sleep(300);
                }

                const updateFields = {};
                if (trailerKey !== null) updateFields.trailer_key = trailerKey;
                if (posterUrl !== null) updateFields.poster_url = posterUrl;
                if (descriptionTa !== null) updateFields.description_ta = descriptionTa;
                if (Object.keys(updateFields).length > 0) {
                    updateFields.synced_at = new Date().toISOString();
                    const { error: updateError } = await supabase
                        .from('movies')
                        .update(updateFields)
                        .eq('id', movie.id);

                    if (updateError) {
                        console.warn(`Warning: Failed to update backfill movie ${movie.title}:`, updateError.message);
                    } else {
                        backfilled++;
                        const parts = [];
                        if (trailerKey !== null) parts.push('trailer');
                        if (posterUrl !== null) parts.push('poster');
                        if (descriptionTa !== null) parts.push('Tamil translation');
                        console.log(`Backfilled ${parts.join(' + ')} for ${movie.title}`);
                    }
                }
            }
        } else {
            console.log('No movies need backfill.');
        }
    } catch (err) {
        console.warn('Warning: Backfill pass failed:', err.message);
    }

    console.log(`Backfill complete. Updated: ${backfilled} movies.`);

    // --- Release-date catch-up: create shows for movies that have just reached their release date ---
    // Movies inserted earlier with a future release_date get no shows until release day. On the
    // first daily sync run on/after their release, this step creates their shows so they become
    // bookable. The lower bound (>= cutoff) ensures we never re-create shows that the theatrical
    // cleanup step below has just removed (movies more than THEATRICAL_RUN_DAYS old).
    console.log('\n--- Creating shows for movies that have reached their release date ---');
    let caughtUpMovies = 0;
    let totalNotifySent = 0;
    try {
        const todayStr = getTodayString();
        const cutoffStr = getDaysAgoString(THEATRICAL_RUN_DAYS);

        const { data: releasedMovies, error: releasedError } = await supabase
            .from('movies')
            .select('id, title')
            .gte('release_date', cutoffStr)
            .lte('release_date', todayStr);

        if (releasedError) {
            console.log('Warning: Could not query released movies for catch-up:', releasedError.message);
        } else if (releasedMovies && releasedMovies.length > 0) {
            for (const movie of releasedMovies) {
                try {
                    const { count, error: countError } = await supabase
                        .from('shows')
                        .select('id', { count: 'exact' })
                        .eq('movie_id', movie.id);
                    if (countError) {
                        console.log(`Warning: Could not count shows for ${movie.title}:`, countError.message);
                        continue;
                    }
                    if (count && count > 0) continue; // already has shows

                    if (allTheaterIds.length === 0) continue;

                    let showsCreated = 0;
                    const showRows = allTheaterIds.map(theaterId => ({
                        theater_id: theaterId,
                        movie_id: movie.id,
                        show_time: showTimes[Math.floor(Math.random() * showTimes.length)],
                        price: Math.floor(Math.random() * 151) + 150, // 150 to 300
                    }));

                    for (let i = 0; i < showRows.length; i += 50) {
                        try {
                            const batch = showRows.slice(i, i + 50);
                            const { error: showError } = await supabase.from('shows').insert(batch);
                            if (showError) {
                                console.log(`Warning: Failed to create shows batch for ${movie.title}:`, showError.message);
                            } else {
                                showsCreated += batch.length;
                            }
                        } catch (err) {
                            console.log(`Warning: Error creating shows batch for ${movie.title}:`, err.message);
                        }
                    }

                    if (showsCreated > 0) {
                        caughtUpMovies++;
                        console.log(`Created ${showsCreated} shows for released movie ${movie.title}`);

                        // Booking is now open for this movie — email anyone who asked to be notified.
                        const sent = await notifyUsersBookingOpened(movie);
                        totalNotifySent += sent;
                        console.log(`Sent ${sent} booking-open notification email(s) for ${movie.title}.`);
                    }
                } catch (err) {
                    console.log(`Warning: Release-date catch-up failed for movie ${movie.title}:`, err.message);
                }
            }
            console.log(`Release-date catch-up complete. Created shows for ${caughtUpMovies} newly released movie(s).`);
            console.log(`Sent notification emails total: ${totalNotifySent}.`);
        } else {
            console.log('Release-date catch-up complete. No released movies were missing shows.');
        }
    } catch (err) {
        console.log('Warning: Release-date catch-up step failed:', err.message);
    }

    // --- Remove shows for movies that have finished their theatrical run ---
    // Real Tamil movies usually run in Tamil Nadu theaters for ~3-4 weeks (28 days) after release.
    // Past that, they are commonly pulled for newer releases. We delete only show rows (removing
    // showtimes/bookability) but keep the movie row itself intact so existing bookings' history,
    // confirmations, and PDFs still reference valid movie data.
    // This uses a 28-day heuristic since there's no real data source for exactly when a movie is
    // pulled from Tamil Nadu theaters — this can be adjusted via THEATRICAL_RUN_DAYS if needed.
    console.log('\n--- Removing shows for movies past their theatrical run ---');
    let removedMoviesCount = 0;
    try {
        // A movie is "past its theatrical run" when release_date is strictly older than this cutoff.
        const cutoffStr = getDaysAgoString(THEATRICAL_RUN_DAYS); // e.g. today (2026-08-23) - 28 days => '2026-07-26'

        const { data: oldMovies, error: oldMoviesError } = await supabase
            .from('movies')
            .select('id, title')
            .lt('release_date', cutoffStr);

        if (oldMoviesError) {
            console.log('Warning: Could not query movies past their theatrical run:', oldMoviesError.message);
        } else {
            const matched = oldMovies || [];

            // TEMP DEBUG LOG — print today's calculated cutoff date and exactly which movies the
            // query matched BEFORE deleting anything. This confirms the date comparison is finding
            // the expected old releases (e.g. "Jana Nayagan" at 31 days past release).
            const matchedDesc = matched.map(m => `${m.title} (id:${m.id})`).join(', ');
            console.log(`Cutoff date: ${cutoffStr}. Found ${matched.length} movies with release_date more than ${THEATRICAL_RUN_DAYS} days in the past.`);
            if (matched.length > 0) {
                console.log(`Matched movies: ${matchedDesc}`);
            }

            const removedTitles = [];
            for (const movie of matched) {
                const { error: deleteError } = await supabase
                    .from('shows')
                    .delete()
                    .eq('movie_id', movie.id);

                if (deleteError) {
                    console.log(`Warning: Failed to remove shows for ${movie.title} (id:${movie.id}):`, deleteError.message);
                } else {
                    removedMoviesCount++;
                    removedTitles.push(movie.title);
                }
            }

            if (removedTitles.length > 0) {
                console.log(`Removed shows for ${removedMoviesCount} movies past their theatrical run: ${removedTitles.join(', ')}`);
            } else {
                console.log('Theatrical-run cleanup complete. No movies found past their theatrical run.');
            }
        }
    } catch (err) {
        console.log('Warning: Theatrical-run cleanup step failed:', err.message);
    }
}

syncMovies().catch((err) => {
    console.error('Sync failed:', err);
    process.exit(1);
});
