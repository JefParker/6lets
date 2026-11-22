import { upstream } from '../../lib/upstream.js';

// How everyone did on one game: jeff-parker.com's /api/6lets/game_stats,
// passed on unchanged (lib/upstream.js).
export function onRequestGet(context) {
    return upstream(context, '/game_stats');
}
