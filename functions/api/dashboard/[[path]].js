import { json } from '../../../lib/upstream.js';

// 6lets.com's dashboard is retired. Its words, runway, stats and leaderboard
// are jeff-parker.com's 6Lets dashboard now (https://jeff-parker.com/6lets/,
// the speedometer, behind that site's admin session), working on the same
// data. Every dashboard route but the public leaderboard (leaderboard.js,
// which Pages matches before this catch-all) answers 410 with where it went;
// the dashboard shows the message as its error.
//
// Its login (AdminUsers, AdminCredentials, AdminChallenges, AdminSessions)
// stayed in the old database, sixlets-db, kept as a backup. Log out still
// answers yes and clears the old session cookie, so the button works.

const MOVED = 'The 6Lets dashboard has moved to jeff-parker.com/6lets/';

export function onRequest(context) {
    const path = new URL(context.request.url).pathname;
    if (path === '/api/dashboard/logout' && context.request.method === 'POST') {
        return new Response(JSON.stringify({ success: true }), {
            headers: {
                'Content-Type': 'application/json',
                'Cache-Control': 'no-store',
                'Set-Cookie': 'auth_token=; HttpOnly; Secure; Path=/; Max-Age=0; SameSite=Strict'
            }
        });
    }
    return json({ error: MOVED, moved: 'https://jeff-parker.com/6lets/' }, 410);
}
