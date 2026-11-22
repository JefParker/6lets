// Unnamed players show on the leaderboard as "Anonymous-<last part of their
// IP>". jeff-parker.com keeps the tag (the first one seen) and names the rows;
// this site works the tag out and sends it (lib/upstream.js, and
// test/upstream.test.mjs for the sending).

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { ipTag, boardName } from '../lib/anon.js';

test('ipTag keeps only the last part of the address', () => {
    const req = ip => ({ headers: new Headers(ip ? { 'CF-Connecting-IP': ip } : {}) });
    assert.equal(ipTag(req('98.7.6.244')), '244');
    assert.equal(ipTag(req('2600:1700:abc::03f2')), '3f2');
    assert.equal(ipTag(req('')), '');
    assert.equal(ipTag({}), '');
});

test('boardName keeps a real name and tags the rest', () => {
    assert.equal(boardName('Ron', '5'), 'Ron');
    assert.equal(boardName('', '244'), 'Anonymous-244');
    assert.equal(boardName(null, ''), 'Anonymous');
});
