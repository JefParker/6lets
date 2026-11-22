import { upstream, json } from '../../lib/upstream.js';

// A player's stats (GET) and display name (POST), from and to jeff-parker.com's
// /api/6lets/user (lib/upstream.js). The uuid is this browser's own
// ('6lets_uuid'), as before.
//
// Names are checked here first, as this site always checked them, so a name
// this site turned away is still turned away with the same message; the
// display-name box allows 24 characters. jeff-parker.com then applies the
// rules all its games share (invisible characters dropped, at most 20
// characters), so the leaderboard there and here shows the same name.

const MAX_DISPLAY_NAME_LENGTH = 24;

// Control characters and angle brackets. The leaderboard renders names as
// text either way; this is the second layer, not the only one.
function hasDisallowedChars(str) {
    if (str.includes('<') || str.includes('>')) return true;
    for (let i = 0; i < str.length; i++) {
        const code = str.charCodeAt(i);
        if (code < 32 || code === 127) return true;
    }
    return false;
}

export function onRequestGet(context) {
    return upstream(context, '/user');
}

export async function onRequestPost(context) {
    let body;
    try {
        body = await context.request.json();
    } catch (e) {
        return json({ error: 'Bad request' }, 400);
    }
    if (!body || typeof body !== 'object' || !body.uuid) return json({ error: 'Missing uuid' }, 400);

    const name = body.display_name == null ? '' : body.display_name;
    if (typeof name !== 'string' || name.trim().length > MAX_DISPLAY_NAME_LENGTH || hasDisallowedChars(name.trim())) {
        return json({
            error: `Display name must be ${MAX_DISPLAY_NAME_LENGTH} characters or fewer and cannot contain < or >`
        }, 400);
    }
    return upstream(context, '/user', { body: JSON.stringify({ uuid: body.uuid, display_name: name.trim() }) });
}
