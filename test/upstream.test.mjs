// functions/api/ pass every request on to jeff-parker.com's /api/6lets/
// (lib/upstream.js). Two parts:
//
//   1. What is sent: the path, query, body and headers, with fetch stubbed.
//   2. End to end, when jeff-parker.com's repository sits beside this one
//      (~/Documents/Jeff_Parker): the stub hands each request to that site's
//      real function on SQLite made from its schema.sql, so the shapes this
//      site's public/script.js sends and reads are checked against the code
//      that answers them. Skipped (and says so) without that repository.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { onRequestPost as resultsPost } from '../functions/api/results.js';
import { onRequestGet as userGet, onRequestPost as userPost } from '../functions/api/user.js';
import { onRequestGet as wordsGet } from '../functions/api/words.js';
import { onRequestGet as statsGet } from '../functions/api/game_stats.js';
import { onRequestGet as boardGet } from '../functions/api/dashboard/leaderboard.js';
import { onRequest as dashboardRetired } from '../functions/api/dashboard/[[path]].js';
import { unsealWord } from '../lib/wordseal.js';
import { getCurrentGameId, nextGameIds } from '../lib/puzzle.js';

const UUID = '11111111-1111-4111-8111-111111111111';
const SECRET = 'proxy-secret-for-tests';

function stubFetch(answer) {
    const calls = [];
    const real = globalThis.fetch;
    globalThis.fetch = async (url, init = {}) => {
        calls.push({ url: String(url), method: init.method, headers: init.headers || {}, body: init.body });
        return answer(String(url), init);
    };
    return { calls, restore: () => { globalThis.fetch = real; } };
}
const ok = (body = { success: true }, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const req = (path, init = {}) => new Request('https://6lets.com' + path, init);
const postReq = (path, body, headers = {}) => req(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

// ------------------------------------------------------------ 1. what is sent

test('each route goes to the same route under jeff-parker.com/api/6lets, query kept', async () => {
    const f = stubFetch(() => ok({}));
    try {
        const env = {};
        await statsGet({ request: req('/api/game_stats?game_id=2026-11-22-PM'), env });
        await boardGet({ request: req('/api/dashboard/leaderboard?game_id=2026-11-22-PM'), env });
        await userGet({ request: req(`/api/user?uuid=${UUID}&game_id=2026-11-22-PM`), env });
        await wordsGet({ request: req('/api/words'), env });
        assert.deepEqual(f.calls.map(c => c.url), [
            'https://jeff-parker.com/api/6lets/game_stats?game_id=2026-11-22-PM',
            'https://jeff-parker.com/api/6lets/dashboard/leaderboard?game_id=2026-11-22-PM',
            `https://jeff-parker.com/api/6lets/user?uuid=${UUID}&game_id=2026-11-22-PM`,
            'https://jeff-parker.com/api/6lets/words?sealed=1'
        ]);
        assert.ok(f.calls.every(c => c.method === 'GET' && c.body === undefined));
        // JP_ORIGIN points it elsewhere (a preview of jeff-parker.com, say).
        await statsGet({ request: req('/api/game_stats?game_id=x'), env: { JP_ORIGIN: 'https://preview.jeff-parker.pages.dev/' } });
        assert.equal(f.calls.at(-1).url, 'https://preview.jeff-parker.pages.dev/api/6lets/game_stats?game_id=x');
    } finally { f.restore(); }
});

test('the answer comes back as it was, status and all', async () => {
    const f = stubFetch(() => ok({ error: 'deleted' }, 410));
    try {
        const res = await userPost({ request: postReq('/api/user', { uuid: UUID, display_name: 'Ann' }), env: {} });
        assert.equal(res.status, 410);
        assert.deepEqual(await res.json(), { error: 'deleted' });
        assert.equal(res.headers.get('Cache-Control'), 'no-store');
    } finally { f.restore(); }
});

test('the player’s tag goes with the secret; never the address', async () => {
    const f = stubFetch(() => ok());
    try {
        const headers = { 'CF-Connecting-IP': '98.7.6.244' };
        await resultsPost({ request: postReq('/api/results', { pending: [] }, headers), env: { SIXLETS_PROXY_SECRET: SECRET } });
        assert.equal(f.calls[0].headers['X-6Lets-Proxy'], SECRET);
        assert.equal(f.calls[0].headers['X-6Lets-Tag'], '244');
        assert.ok(!JSON.stringify(f.calls[0]).includes('98.7.6'), 'only the tag leaves');
        await resultsPost({ request: postReq('/api/results', { pending: [] }, headers), env: {} });
        assert.equal(f.calls[1].headers['X-6Lets-Proxy'], undefined, 'no secret, no tag');
        assert.equal(f.calls[1].headers['X-6Lets-Tag'], undefined);
    } finally { f.restore(); }
});

test('results: a bare array and loose numbers still go in', async () => {
    const f = stubFetch(() => ok({ success: true, accepted: 2, skipped: 0 }));
    try {
        const a = { user_uuid: UUID, game_id: '2026-11-22-AM', guesses_taken: '3', time_taken_ms: 61000.6, solved_successfully: true, guesses: '[]' };
        const b = { ...a, game_id: '2026-11-22-PM', guesses_taken: 2, time_taken_ms: 5000 };
        const res = await resultsPost({ request: postReq('/api/results', [a, b]), env: {} });
        assert.equal(res.status, 200);
        const sent = JSON.parse(f.calls[0].body);
        assert.deepEqual(sent.pending.map(p => [p.guesses_taken, p.time_taken_ms]), [[3, 61001], [2, 5000]]);
        assert.equal(sent.pending[0].guesses, '[]', 'the rest unchanged');
        // Not JSON at all: 400, which the game takes as "drop the queue", as before.
        assert.equal((await resultsPost({ request: postReq('/api/results', 'nope'), env: {} })).status, 400);
        assert.equal(f.calls.length, 1);
    } finally { f.restore(); }
});

test('names are checked here as before, then passed on', async () => {
    const f = stubFetch(() => ok({ success: true, display_name: 'Ann' }));
    try {
        const bad = await userPost({ request: postReq('/api/user', { uuid: UUID, display_name: '<b>' }), env: {} });
        assert.equal(bad.status, 400);
        assert.match((await bad.json()).error, /24 characters or fewer/);
        assert.equal((await userPost({ request: postReq('/api/user', { uuid: UUID, display_name: 'x'.repeat(25) }), env: {} })).status, 400);
        assert.equal((await userPost({ request: postReq('/api/user', { display_name: 'Ann' }), env: {} })).status, 400);
        assert.equal(f.calls.length, 0);
        const good = await userPost({ request: postReq('/api/user', { uuid: UUID, display_name: '  Ann ' }), env: {} });
        assert.equal(good.status, 200);
        assert.deepEqual(JSON.parse(f.calls[0].body), { uuid: UUID, display_name: 'Ann' });
    } finally { f.restore(); }
});

test('jeff-parker.com out of reach, or redirecting: 502, so the game keeps its queue and words', async () => {
    let f = stubFetch(() => { throw new Error('down'); });
    try {
        assert.equal((await wordsGet({ request: req('/api/words'), env: {} })).status, 502);
        assert.equal((await resultsPost({ request: postReq('/api/results', { pending: [] }), env: {} })).status, 502);
    } finally { f.restore(); }
    f = stubFetch(() => new Response(null, { status: 301, headers: { Location: 'https://elsewhere/' } }));
    try {
        assert.equal((await statsGet({ request: req('/api/game_stats?game_id=x'), env: {} })).status, 502);
    } finally { f.restore(); }
});

test('the old dashboard routes say where it went; Log out still works', async () => {
    const f = stubFetch(() => ok());
    try {
        for (const [path, method] of [['/api/dashboard/login', 'POST'], ['/api/dashboard/runway', 'GET'], ['/api/dashboard/words?date=2026-11-22', 'GET'], ['/api/dashboard/words', 'POST'], ['/api/dashboard/passkeys/signin-options', 'POST'], ['/api/dashboard/passkeys/abc', 'DELETE']]) {
            const res = await dashboardRetired({ request: req(path, { method }), env: {} });
            assert.equal(res.status, 410, path);
            assert.match((await res.json()).error, /jeff-parker\.com\/6lets/);
        }
        const out = await dashboardRetired({ request: req('/api/dashboard/logout', { method: 'POST' }), env: {} });
        assert.equal(out.status, 200);
        assert.match(out.headers.get('Set-Cookie'), /auth_token=;.*Max-Age=0/);
        assert.equal(f.calls.length, 0, 'none of them reach jeff-parker.com');
    } finally { f.restore(); }
});

// ------------------------------------------------------------ 2. end to end

const SITE = fileURLToPath(new URL('../../Jeff_Parker/', import.meta.url));
const haveSite = existsSync(SITE + 'functions/api/6lets/results.js');
let sqlite = null;
try { sqlite = await import('node:sqlite'); } catch (e) { /* skipped below */ }
const e2eSkip = !haveSite ? 'jeff-parker.com’s repository is not beside this one' : !sqlite ? 'node:sqlite unavailable (run npm test)' : false;

function d1(sqls) {
    const db = new sqlite.DatabaseSync(':memory:');
    for (const s of sqls) db.exec(s);
    const stmt = (sql, args = []) => ({
        bind: (...a) => stmt(sql, a),
        first: async () => db.prepare(sql).get(...args) ?? null,
        all: async () => ({ results: db.prepare(sql).all(...args) }),
        run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: r.changes } }; },
        _sql: sql, _args: args
    });
    return {
        prepare: sql => stmt(sql),
        batch: async list => {
            db.exec('BEGIN');
            try { const out = []; for (const s of list) { const r = db.prepare(s._sql); out.push(/^\s*SELECT/i.test(s._sql) ? { results: r.all(...s._args) } : { meta: { changes: r.run(...s._args).changes } }); } db.exec('COMMIT'); return out; }
            catch (e) { db.exec('ROLLBACK'); throw e; }
        },
        raw: db
    };
}

test('end to end: this site’s calls, answered by jeff-parker.com’s own functions', { skip: e2eSkip }, async () => {
    const load = p => import(pathToFileURL(SITE + p).href);
    const routes = {
        '/api/6lets/results': await load('functions/api/6lets/results.js'),
        '/api/6lets/user': await load('functions/api/6lets/user.js'),
        '/api/6lets/words': await load('functions/api/6lets/words.js'),
        '/api/6lets/game_stats': await load('functions/api/6lets/game_stats.js'),
        '/api/6lets/dashboard/leaderboard': await load('functions/api/6lets/dashboard/leaderboard.js')
    };
    const DB = d1([readFileSync(SITE + 'schema.sql', 'utf8')]);
    const ids = nextGameIds(getCurrentGameId(), 80);
    ids.forEach((id, i) => DB.raw.prepare('INSERT INTO sixlets_daily_words (id, word) VALUES (?, ?)').run(id, i === 0 ? 'PHASES' : 'W' + String(i).padStart(5, '0').replace(/\d/g, d => 'ABCDEFGHIJ'[d])));
    const siteEnv = { DB, SIXLETS_PROXY_SECRET: SECRET, SIXLETS_SEAL_KEY: 'seal' };
    const f = stubFetch(async (url, init) => {
        const u = new URL(url);
        assert.equal(u.origin, 'https://jeff-parker.com');
        const mod = routes[u.pathname];
        const fn = init.method === 'POST' ? mod.onRequestPost : mod.onRequestGet;
        // As Cloudflare delivers it: from its own address, marked as a Worker's.
        const headers = { ...init.headers, 'CF-Connecting-IP': '2a06:98c0:3600::103', 'CF-Worker': '6lets.com' };
        return fn({ request: new Request(url, { method: init.method, headers, body: init.body }), env: siteEnv });
    });
    const env = { SIXLETS_PROXY_SECRET: SECRET };
    const player = { 'CF-Connecting-IP': '98.7.6.244' };
    try {
        // Words, both tiers; the sealed ones open with this site's unseal.
        const words = await (await wordsGet({ request: req('/api/words'), env })).json();
        assert.equal(words.length, 68);
        assert.equal(atob(words[0].word), 'PHASES');
        assert.equal(await unsealWord(words[8].sealed), 'W' + '00008'.replace(/\d/g, d => 'ABCDEFGHIJ'[d]));

        // A game, as public/script.js queues it, sent as it sends it.
        const game = { user_uuid: UUID, game_id: ids[0], guesses_taken: 3, time_taken_ms: 61000, solved_successfully: true, guesses: JSON.stringify(['STAPLE', 'PHRASE', 'PHASES']) };
        const sent = await resultsPost({ request: postReq('/api/results', { pending: [game] }, player), env });
        assert.deepEqual(await sent.json(), { success: true, accepted: 1, skipped: 0 });
        assert.equal(DB.raw.prepare('SELECT ip_tag FROM sixlets_player_tags WHERE uuid = ?').get(UUID).ip_tag, '244', 'the player’s tag, not Cloudflare’s');

        // The leaderboard names them by it, and stats count them.
        const board = await (await boardGet({ request: req('/api/dashboard/leaderboard?game_id=' + ids[0]), env })).json();
        assert.equal(board.leaderboard[0].display_name, 'Anonymous-244');
        assert.equal(board.leaderboard[0].pattern.length, 3);
        const stats = await (await statsGet({ request: req('/api/game_stats?game_id=' + ids[0]), env })).json();
        assert.equal(stats.total, 1);

        // A name, then the player's stats with it and the finished board.
        assert.equal((await userPost({ request: postReq('/api/user', { uuid: UUID, display_name: 'Ann' }), env })).status, 200);
        const me = await (await userGet({ request: req(`/api/user?uuid=${UUID}&game_id=${ids[0]}`), env })).json();
        assert.equal(me.display_name, 'Ann');
        assert.equal(me['6lets_completed'], 1);
        assert.equal(me.cloud_gameState, 'won');
        assert.equal(me.cloud_guesses, game.guesses);
    } finally { f.restore(); }
});
