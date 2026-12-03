const { test } = require('node:test');
const assert = require('node:assert/strict');
const { processIncomingEmail } = require('./processIncomingEmail');
const { messageIdentity } = require('./messageIdentity');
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
        checkpoints: { exists: async () => false, updateOne: async (q, change) => { events.push(change.$setOnInsert.reason); } },
        loadUser: async () => ({ isLoggedIn: true, hasSnapshotted: true, processMailAfter: new Date(Date.now() - 60000), phishTrace: { enabled: true, organisations: [] } }),
        fetchMessage: async () => ({ id: 'm1', internalDate: String(Date.now()), payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: 'a@example.org' }], body: { data: Buffer.from('Hello').toString('base64url') } } }),
        assess: async () => { events.push('assess'); return { status: 'review_needed' }; },
        classify: async () => { events.push('classify'); return { name: 'Work', color: '#333333', autoReply: false }; },
        act: async () => { events.push('act'); },
    };
    return { deps, records, events };
}
test('assessment persisted before action, redelivery suppressed', async () => {
    const { deps, records, events } = setup();
    await processIncomingEmail('owner@example.org', 'm1', deps);
    assert.deepEqual(events.slice(0, 3), ['assess', 'persist', 'classify']);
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
    assert.equal(messageIdentity('ONE@example.org', 'm1'), messageIdentity('one@example.org', 'm1'));
});
test('database failures propagate and stop before any mailbox action', async () => {
    for (const failAt of [1, 2, 3]) {
        const { deps, events } = setup(); let writes = 0; const write = deps.logs.updateOne;
        deps.logs.updateOne = async (...args) => { if (++writes === failAt) throw new Error('DB unavailable'); return write(...args); };
        await assert.rejects(processIncomingEmail('owner@example.org', 'm1', deps), /DB unavailable/);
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
    const disabled = setup(); disabled.deps.loadUser = async () => ({ isLoggedIn: true, hasSnapshotted: true, processMailAfter: new Date(0), phishTrace: { enabled: false } });
    await processIncomingEmail('owner@example.org', 'm1', disabled.deps);
    assert.ok(!disabled.events.includes('assess')); assert.equal([...disabled.records.values()][0].phishTrace, undefined);
    const legacy = setup(); legacy.records.set('legacy', { userEmail: 'owner@example.org', messageId: 'm1' });
    await processIncomingEmail('owner@example.org', 'm1', legacy.deps); assert.equal(legacy.events.length, 0);
    const history = setup(); history.deps.loadUser = async () => ({ isLoggedIn: true, hasSnapshotted: true, processMailAfter: new Date(Date.now() + 10000) });
    await processIncomingEmail('owner@example.org', 'm1', history.deps); assert.deepEqual(history.events, ['skipped_history']);
    const loggedOut = setup(); loggedOut.deps.loadUser = async () => ({ isLoggedIn: false });
    await processIncomingEmail('owner@example.org', 'm1', loggedOut.deps); assert.equal(loggedOut.events.length, 0);
});

const message = (from, extraHeaders = [], internalDate = Date.now()) => async () => ({ id: 'm1', internalDate: String(internalDate),
    payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: from }, ...extraHeaders], body: { data: Buffer.from('Hello').toString('base64url') } } });

test('inbox history is never processed, even for accounts that predate the cutoff field', async () => {
    // Regression: the cutoff used to fall back to account creation, replying to a month of old mail.
    const legacy = setup(); legacy.deps.loadUser = async () => ({ isLoggedIn: true, hasSnapshotted: true, createdAt: new Date(0) });
    await processIncomingEmail('owner@example.org', 'm1', legacy.deps);
    assert.deepEqual(legacy.events, ['skipped_history']);
    const old = setup(); old.deps.fetchMessage = message('a@example.org', [], Date.now() - 86400000);
    await processIncomingEmail('owner@example.org', 'm1', old.deps);
    assert.deepEqual(old.events, ['skipped_history']);
});

test('own, no-reply, bulk, list and auto-generated mail never reaches the model', async () => {
    const cases = [
        ['Owner <OWNER@example.org>', [], 'skipped_self'],
        ['noreply@shop.example', [], 'skipped_automated'],
        ['do-not-reply@bank.example', [], 'skipped_automated'],
        ['news@shop.example', [{ name: 'List-Unsubscribe', value: '<mailto:u@shop.example>' }], 'skipped_automated'],
        ['news@shop.example', [{ name: 'Precedence', value: 'bulk' }], 'skipped_automated'],
        ['bot@other.example', [{ name: 'Auto-Submitted', value: 'auto-replied' }], 'skipped_automated'],
    ];
    for (const [from, headers, reason] of cases) {
        const { deps, events, records } = setup(); deps.fetchMessage = message(from, headers);
        await processIncomingEmail('owner@example.org', 'm1', deps);
        assert.deepEqual(events, [reason], from); assert.equal(records.size, 0);
    }
    const human = setup(); human.deps.fetchMessage = message('Alice <alice@example.org>', [{ name: 'Auto-Submitted', value: 'no' }]);
    await processIncomingEmail('owner@example.org', 'm1', human.deps);
    assert.ok(human.events.includes('act'));
});

test('uncategorised fallback mail is labelled only: no reply and no draft', async () => {
    const { deps, records } = setup();
    deps.classify = async () => ({ name: 'More Information', color: '#0891b2', noReply: true });
    await processIncomingEmail('owner@example.org', 'm1', deps);
    const result = [...records.values()][0];
    assert.equal(result.autoReplied, false); assert.equal(result.savedToDraft, false); assert.equal(result.processingState, 'complete');
});
