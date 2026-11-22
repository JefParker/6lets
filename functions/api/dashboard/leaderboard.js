import { upstream } from '../../../lib/upstream.js';

// Top ten solvers of one game, for the results dialog: jeff-parker.com's
// /api/6lets/dashboard/leaderboard, passed on unchanged (lib/upstream.js).
// It scores the grids itself, so no answer leaves it; its rows also carry
// played_at, which this site's script ignores.
export function onRequestGet(context) {
    return upstream(context, '/dashboard/leaderboard');
}
