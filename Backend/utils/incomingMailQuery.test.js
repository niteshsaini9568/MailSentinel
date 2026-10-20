const { test } = require('node:test');
const assert = require('node:assert/strict');
const { incomingMailQuery } = require('./incomingMailQuery');

test('polling excludes inbox history while retaining the cutoff second', () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    const historySnapshotBefore = new Date('2026-02-01T00:00:00.999Z');
    assert.equal(incomingMailQuery({ createdAt, historySnapshotBefore }), `is:unread in:inbox after:${Math.floor(historySnapshotBefore.getTime() / 1000)}`);
    assert.equal(incomingMailQuery({ createdAt }), `is:unread in:inbox after:${createdAt.getTime() / 1000}`);
    assert.equal(incomingMailQuery({}), 'is:unread in:inbox');
});
