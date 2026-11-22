import { upstream, json } from '../../lib/upstream.js';

// Finished games, passed on to jeff-parker.com's /api/6lets/results, which
// validates and scores them and keeps them (lib/upstream.js).
//
// The two differed in what they accepted; this smooths it over so nothing a
// 6lets.com browser has queued is lost:
//   - a bare array was accepted here as well as { pending: [...] }; it is
//     wrapped.
//   - the counts were read with Number() here, so a count sent as a numeric
//     string, or a time with a fraction, passed; jeff-parker.com wants whole
//     numbers, so they are made whole.
// One difference stays: a game sent without its guesses (only browsers from
// before July 2026 did) counts as lost there, since nothing can be scored.
// Every result in the database had its guesses at the move.

const MAX_BODY_BYTES = 64 * 1024;

function wholeNumber(value) {
    if (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) {
        const n = Number(value);
        if (Number.isFinite(n)) return Math.round(n);
    }
    return value;
}

export async function onRequestPost(context) {
    const text = await context.request.text();
    if (text.length > MAX_BODY_BYTES) return json({ error: 'Bad request' }, 400);
    let payload;
    try {
        payload = JSON.parse(text);
    } catch (e) {
        return json({ error: 'Bad request' }, 400);
    }
    const list = Array.isArray(payload) ? payload : (payload && Array.isArray(payload.pending) ? payload.pending : []);
    const pending = list.map(res => (res && typeof res === 'object')
        ? { ...res, guesses_taken: wholeNumber(res.guesses_taken), time_taken_ms: wholeNumber(res.time_taken_ms) }
        : res);
    return upstream(context, '/results', { body: JSON.stringify({ pending }) });
}
