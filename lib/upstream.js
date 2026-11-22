// 6lets.com keeps no database. jeff-parker.com owns 6Lets' data (its own
// database, stepwords-db, tables sixlets_*), and every route under
// functions/api/ passes its request on to the same route under
// https://jeff-parker.com/api/6lets/ and hands the answer back unchanged.
// The browser's calls, its saved state and the uuid in its localStorage
// ('6lets_uuid') stay exactly as they were, including those of copies still
// running an older public/script.js from the service worker's cache.
//
// Until November 2026 this project used its own database, sixlets-db, which is
// kept, unbound, as a backup. Switching 6lets.com off later takes nothing more
// than that: no data lives here.
//
// The player's address: a request made from here reaches jeff-parker.com from
// Cloudflare's, not the player's, so the leaderboard tag of an unnamed player
// ("Anonymous-244", lib/anon.js) is worked out here and sent as X-6Lets-Tag:
// only the tag, never the address. jeff-parker.com believes it only with the
// secret both projects hold, SIXLETS_PROXY_SECRET, in X-6Lets-Proxy (set with
// `wrangler pages secret put SIXLETS_PROXY_SECRET`); without it, players from
// here just get no tag.

import { ipTag } from './anon.js';

export const DEFAULT_ORIGIN = 'https://jeff-parker.com';

function json(body, status) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
    });
}

/**
 * Pass `context.request` on to jeff-parker.com's /api/6lets<path>, keeping
 * its query string. `init.query` adds to it, `init.body` replaces the body.
 * A 502 when jeff-parker.com can't be reached: the game treats any 5xx as
 * "try again later" (keeps its queue and its cached words).
 */
export async function upstream(context, path, init = {}) {
    const { request, env } = context;
    const origin = String((env && env.JP_ORIGIN) || DEFAULT_ORIGIN).replace(/\/+$/, '');
    const incoming = new URL(request.url);
    const target = new URL(`${origin}/api/6lets${path}`);
    target.search = incoming.search;
    for (const [k, v] of Object.entries(init.query || {})) target.searchParams.set(k, v);

    const headers = { 'Accept': 'application/json' };
    const method = init.method || request.method;
    let body;
    if (method !== 'GET' && method !== 'HEAD') {
        headers['Content-Type'] = 'application/json';
        body = init.body !== undefined ? init.body : await request.text();
    }
    const secret = env && env.SIXLETS_PROXY_SECRET;
    if (secret) {
        headers['X-6Lets-Proxy'] = secret;
        const tag = ipTag(request);
        if (tag) headers['X-6Lets-Tag'] = tag;
    }

    let res;
    try {
        res = await fetch(target.toString(), { method, headers, body, redirect: 'manual' });
    } catch (e) {
        console.error(`${method} ${path}: jeff-parker.com unreachable:`, e);
        return json({ error: 'The game server could not be reached' }, 502);
    }
    // A redirect would mean the route moved; following it could post a
    // player's results somewhere unexpected, so it's an error instead.
    if (res.status >= 300 && res.status < 400) {
        console.error(`${method} ${path}: jeff-parker.com answered ${res.status}`);
        return json({ error: 'The game server could not be reached' }, 502);
    }
    return new Response(await res.text(), {
        status: res.status,
        headers: {
            'Content-Type': res.headers.get('Content-Type') || 'application/json',
            'Cache-Control': 'no-store'
        }
    });
}

export { json };
