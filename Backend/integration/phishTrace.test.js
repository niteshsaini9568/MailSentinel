const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Redis = require('ioredis');
const { Queue, Worker, QueueEvents } = require('bullmq');
const express = require('express');
const session = require('express-session');
const RedisStore = require('connect-redis').default;
const { processIncomingEmail } = require('../utils/processIncomingEmail');
const { assessEmail } = require('../utils/phishTrace');
const { checkpointKey } = require('../utils/messageIdentity');
const User = require('../models/User.model');
const EmailLog = require('../models/EmailLog.model');
const MessageCheckpoint = require('../models/MessageCheckpoint.model');

test('real Mongo/Redis: queue redelivery, typed storage, cookie sessions and account settings', async t => {
    const cleanups = [];
    t.after(async () => { for (const cleanup of cleanups.reverse()) await cleanup(); });
    const dbName = `phishtrace_integration_${process.pid}`;
    const redis = new Redis('redis://127.0.0.1:6389', { maxRetriesPerRequest: null, retryStrategy: () => null });
    cleanups.push(async () => { await redis.quit(); });
    await mongoose.connect('mongodb://127.0.0.1:27028', { dbName, serverSelectionTimeoutMS: 5000 });
    cleanups.push(async () => {
        assert.equal(mongoose.connection.name, dbName);
        await mongoose.connection.dropDatabase(); await mongoose.disconnect();
    });
    await User.create({ email: 'one@example.org', accessToken: 'synthetic-token', expiresAt: new Date(Date.now() + 3600000), isLoggedIn: true, hasSnapshotted: true, phishTrace: { enabled: true, organisations: [] } });
    const quote = 'Send me your OTP immediately.';
    const mockClient = { chat: { completions: { create: async () => ({ model: 'integration-mock', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ findings: [{ kind: 'credential_request', evidence: [{ sourceId: 'body-1', quote }] }], organisationClaims: [] }) } }] }) } } };
    let actions = 0;
    const deps = { logs: EmailLog, checkpoints: MessageCheckpoint, redis,
        loadUser: email => User.findOne({ email }),
        fetchMessage: async () => ({ id: 'queue-message', internalDate: String(Date.now() + 1000), payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: 'a@example.org' }], body: { data: Buffer.from(quote).toString('base64url') } } }),
        assess: (mail, settings) => assessEmail(mail, settings, { client: mockClient }),
        classify: async () => ({ name: 'Work', color: '#333333', autoReply: false }), act: async () => { actions++; },
    };
    const queueName = `phishtrace-integration-${process.pid}`;
    const queue = new Queue(queueName, { connection: redis });
    const events = new QueueEvents(queueName, { connection: redis });
    const worker = new Worker(queueName, job => processIncomingEmail(job.data.email, job.data.id, deps), { connection: redis });
    cleanups.push(async () => { await worker.close(); await events.close(); await queue.obliterate({ force: true }); await queue.close(); await redis.del(checkpointKey('one@example.org', 'queue-message')); });
    await events.waitUntilReady();
    for (let i = 0; i < 2; i++) {
        const job = await queue.add('assess', { email: 'one@example.org', id: 'queue-message' });
        await job.waitUntilFinished(events, 10000);
    }
    const logs = await EmailLog.find({ userEmail: 'one@example.org' }).lean();
    assert.equal(logs.length, 1); assert.equal(actions, 1);
    assert.equal(logs[0].phishTrace.findings[0].evidence[0].quote, quote);
    assert.equal(logs[0].phishTrace.model, 'integration-mock');
    assert.equal(await redis.get(checkpointKey('one@example.org', 'queue-message')), 'completed');

    const redisPath = require.resolve('../middlewares/redisMiddlewares');
    require.cache[redisPath] = { id: redisPath, filename: redisPath, loaded: true, exports: { redisConnection: redis } };
    const { requireAccount } = require('../middlewares/auth');
    const { phishTraceRouter } = require('../routes/phishTrace.routes');
    const app = express(); app.use(express.json());
    const prefix = `phishtrace-test-session:${process.pid}:`;
    app.use(session({ secret: 'local-integration-session-secret-32-characters', resave: false, saveUninitialized: false, store: new RedisStore({ client: redis, prefix }) }));
    app.get('/fixture-login', (req, res) => { req.session.email = 'one@example.org'; req.session.csrfToken = 'fixture-csrf'; res.json({ signedIn: true }); });
    app.use('/api/phishtrace', requireAccount, phishTraceRouter);
    const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
    cleanups.push(() => new Promise(resolve => server.close(resolve)));
    const base = `http://127.0.0.1:${server.address().port}`;
    const login = await fetch(`${base}/fixture-login`); const cookie = login.headers.get('set-cookie').split(';')[0];
    const headers = { Cookie: cookie, 'Content-Type': 'application/json', 'X-CSRF-Token': 'fixture-csrf' };
    const settings = { enabled: true, organisations: [{ id: 'college', name: 'College', aliases: [], domains: [{ domain: 'college.edu', allowSubdomains: false }] }] };
    assert.equal((await fetch(`${base}/api/phishtrace/settings`, { method: 'PUT', headers, body: JSON.stringify(settings) })).status, 200);
    const loaded = await (await fetch(`${base}/api/phishtrace/settings`, { headers })).json();
    assert.equal(loaded.settings.organisations[0].domains[0].domain, 'college.edu');
    assert.equal((await fetch(`${base}/api/phishtrace/settings`)).status, 401);
    assert.equal((await fetch(`${base}/api/phishtrace/settings`, { method: 'PUT', headers, body: JSON.stringify({ ...settings, email: 'victim@example.org' }) })).status, 403);
    const keys = await redis.keys(`${prefix}*`); if (keys.length) await redis.del(...keys);
});
