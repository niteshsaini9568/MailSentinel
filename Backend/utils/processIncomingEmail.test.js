const { test } = require('node:test');
const assert = require('node:assert/strict');
const { processIncomingEmail } = require('./processIncomingEmail');
const { messageIdentity, checkpointKey } = require('./messageIdentity');
function setup() {
    const events = []; const records = new Map();
    const deps = {
        logs: {
            exists: async query => [...records.values()].some(r => r.userEmail === query.userEmail && r.messageId === query.messageId),
            updateOne: async (query, change) => {
                events.push('persist');
                if (change.$setOnInsert) { if (records.has(query._id)) return { upsertedCount: 0 }; records.set(query._id, { ...change.$setOnInsert }); return { upsertedCount: 1 }; }
                Object.assign(records.get(query._id), change.$set); return { matchedCount: 1 };
            },
        },
        checkpoints: { exists: async () => false, updateOne: async () => { events.push('skip_history'); } },
        redis: { set: async key => { events.push(`checkpoint:${key}`); } },
        loadUser: async () => ({ isLoggedIn: true, hasSnapshotted: true, phishTrace: { enabled: true, organisations: [] } }),
        fetchMessage: async () => ({ id: 'm1', internalDate: String(Date.now()), payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: 'a@example.org' }], body: { data: Buffer.from('Hello').toString('base64url') } } }),
        assess: async () => { events.push('assess'); return { status: 'review_needed' }; },
        classify: async () => { events.push('classify'); return { name: 'Work', color: '#333333', autoReply: false }; },
        act: async () => { events.push('act'); },
    };
    return { deps, records, events };
}
test('assessment persisted before action, checkpoint last, redelivery suppressed', async () => {
    const { deps, records, events } = setup();
    await processIncomingEmail('owner@example.org', 'm1', deps);
    assert.deepEqual(events.slice(0, 3), ['assess', 'persist', 'classify']);
    assert.ok(events.at(-1).startsWith('checkpoint:'));
    const result = [...records.values()][0];
    assert.equal(result.processingState, 'complete'); assert.equal(result.savedToDraft, true);
    await processIncomingEmail('owner@example.org', 'm1', deps);
    assert.equal(events.filter(e => e === 'act').length, 1);
});
test('two accounts with same provider message ID remain separate', async () => {
    const { deps, records } = setup();
    await processIncomingEmail('one@example.org', 'm1', deps);
    await processIncomingEmail('two@example.org', 'm1', deps);
    assert.equal(records.size, 2);
    assert.notEqual(messageIdentity('one@example.org', 'm1'), messageIdentity('two@example.org', 'm1'));
    assert.equal(checkpointKey('ONE@example.org', 'm1'), checkpointKey('one@example.org', 'm1'));
});
test('database failures propagate and no completion checkpoint is written', async () => {
    for (const failAt of [1, 2, 3]) {
        const { deps, events } = setup(); let writes = 0; const write = deps.logs.updateOne;
        deps.logs.updateOne = async (...args) => { if (++writes === failAt) throw new Error('DB unavailable'); return write(...args); };
        await assert.rejects(processIncomingEmail('owner@example.org', 'm1', deps), /DB unavailable/);
        assert.ok(!events.some(e => e.startsWith('checkpoint:')));
        if (failAt === 1) assert.ok(!events.includes('act'));
    }
});
test('classification failure retains assessment; external action failure is not replayed', async () => {
    for (const failing of ['classify', 'act']) {
        const { deps, records, events } = setup();
        deps[failing] = async () => { throw new Error('Failure'); };
        await processIncomingEmail('owner@example.org', 'm1', deps);
        const result = [...records.values()][0];
        assert.equal(result.phishTrace.status, 'review_needed'); assert.equal(result.processingState, 'failed');
        const count = events.length;
        await processIncomingEmail('owner@example.org', 'm1', deps); assert.equal(events.length, count);
    }
});
test('consent disabled, legacy records, first-login history and logged-out accounts', async () => {
    const disabled = setup(); disabled.deps.loadUser = async () => ({ isLoggedIn: true, hasSnapshotted: true, phishTrace: { enabled: false } });
    await processIncomingEmail('owner@example.org', 'm1', disabled.deps);
    assert.ok(!disabled.events.includes('assess')); assert.equal([...disabled.records.values()][0].phishTrace, undefined);
    const legacy = setup(); legacy.records.set('legacy', { userEmail: 'owner@example.org', messageId: 'm1' });
    await processIncomingEmail('owner@example.org', 'm1', legacy.deps); assert.equal(legacy.events.length, 0);
    const history = setup(); history.deps.loadUser = async () => ({ isLoggedIn: true, hasSnapshotted: true, historySnapshotBefore: new Date(Date.now() + 10000) });
    await processIncomingEmail('owner@example.org', 'm1', history.deps); assert.deepEqual(history.events, ['skip_history']);
    const loggedOut = setup(); loggedOut.deps.loadUser = async () => ({ isLoggedIn: false });
    await processIncomingEmail('owner@example.org', 'm1', loggedOut.deps); assert.equal(loggedOut.events.length, 0);
});
