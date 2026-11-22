import { upstream } from '../../lib/upstream.js';

// The schedule, from jeff-parker.com's /api/6lets/words (lib/upstream.js),
// asked for with ?sealed=1 so it carries both tiers this site has always
// served:
//
//   { id, word }    the current game and the next few half-days, base64
//   { id, sealed }  up to ~30 further days, sealed (lib/wordseal.js, the
//                   reference for public/script.js's unsealWord), for weeks
//                   offline
//
// It also keeps the schedule topped up there. A 5xx (or jeff-parker.com out of
// reach) makes the browser and the service worker keep their cached copy.
export function onRequestGet(context) {
    return upstream(context, '/words', { query: { sealed: '1' } });
}
