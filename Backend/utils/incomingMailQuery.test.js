const { test } = require('node:test');
const assert = require('node:assert/strict');
const { incomingMailQuery } = require('./incomingMailQuery');

test('polling only asks Gmail for mail after the sign-in cutoff, never for history', () => {
    const processMailAfter = new Date('2026-02-01T00:00:00.999Z');
    const query = incomingMailQuery({ createdAt: new Date('2026-01-01T00:00:00.000Z'), processMailAfter });
    assert.match(query, new RegExp(`after:${Math.floor(processMailAfter.getTime() / 1000)}$`));
    assert.match(query, /^is:unread in:inbox -from:me /);
    assert.match(query, /-category:promotions/);
});
