const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const session = require('express-session');
process.env.PROVIDER_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
const User = require('../models/User.model');
const ModelProvider = require('../models/ModelProvider.model');
const axios = require('axios');
const { encryptKey, decryptKey, accountClient, providerStatus, PROVIDERS } = require('./modelProviders');
const { modelProvidersRouter } = require('../routes/modelProviders.routes');

test('encrypted API keys bind to the account and provider and detect tampering', () => {
    const encrypted = encryptKey('secret-api-key', 'owner@example.org', 'openai');
    assert.ok(!encrypted.includes('secret-api-key'));
    assert.equal(decryptKey(encrypted, 'owner@example.org', 'openai'), 'secret-api-key');
    assert.notEqual(encrypted, encryptKey('secret-api-key', 'owner@example.org', 'openai'));
    assert.throws(() => decryptKey(encrypted, 'victim@example.org', 'openai'));
    assert.throws(() => decryptKey(encrypted, 'owner@example.org', 'gemini'));
    const bytes = Buffer.from(encrypted, 'base64'); bytes[30] ^= 1;
    assert.throws(() => decryptKey(bytes.toString('base64'), 'owner@example.org', 'openai'));
});

test('provider routes enforce sessions, CSRF, account ownership, validation and masked responses', async t => {
    let activeModelProvider = 'groq';
    const records = new Map();
    const queries = [];
    t.mock.method(User, 'findOne', async q => { queries.push(q); return { activeModelProvider }; });
    t.mock.method(User, 'exists', async q => { queries.push(q); return true; });
    t.mock.method(User, 'updateOne', async (q, u) => { queries.push(q); activeModelProvider = u.$set.activeModelProvider; });
    t.mock.method(ModelProvider, 'find', q => { queries.push(q); return { select: async () => [...records.keys()].map(provider => ({ provider })) }; });
    t.mock.method(ModelProvider, 'exists', async q => { queries.push(q); return records.has(q.provider); });
    t.mock.method(ModelProvider, 'findOneAndUpdate', async (q, u) => { queries.push(q); records.set(q.provider, u.$set.encryptedKey); });
    t.mock.method(ModelProvider, 'deleteOne', async q => { queries.push(q); records.delete(q.provider); });
    const app = express(); app.use(express.json());
    app.use(session({ secret: 'test-only-session-secret-at-least-32-characters', resave: false, saveUninitialized: false }));
    app.get('/login', (req, res) => { req.session.email = 'owner@example.org'; req.session.csrfToken = 'csrf'; res.json({ ok: true }); });
    app.use('/api/model-providers', modelProvidersRouter);
    const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const base = `http://127.0.0.1:${server.address().port}`;
    const cookie = (await fetch(base + '/login')).headers.get('set-cookie').split(';')[0];
    const request = (path = '', method = 'GET', body, csrf = true, signed = true) => fetch(base + '/api/model-providers' + path, {
        method, headers: { 'Content-Type': 'application/json', ...(signed ? { Cookie: cookie } : {}), ...(csrf ? { 'X-CSRF-Token': 'csrf' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}),
    });
    assert.equal((await request('', 'GET', null, true, false)).status, 401);
    assert.equal((await request('/openai', 'PUT', { apiKey: 'secret-api-key' }, false)).status, 403);
    assert.equal((await request('/openai', 'PUT', { email: 'victim@example.org', apiKey: 'secret-api-key' })).status, 403);
    assert.equal((await request('/constructor', 'PUT', { apiKey: 'secret-api-key' })).status, 400);
    assert.equal((await request('/openai', 'PUT', { apiKey: 'a b' })).status, 400);
    assert.equal((await request('/openai/select', 'POST')).status, 409);
    const saved = await request('/openai', 'PUT', { apiKey: 'secret-api-key' });
    assert.equal(saved.status, 200);
    const data = await saved.json();
    assert.equal(data.providers.length, 3);
    assert.equal(data.providers.find(p => p.id === 'openai').configured, true);
    assert.equal(data.activeProvider, 'openai');
    assert.equal(activeModelProvider, 'openai');
    assert.ok(!JSON.stringify(data).includes('secret-api-key'));
    assert.ok(!JSON.stringify(data).includes('encryptedKey'));
    assert.equal(decryptKey(records.get('openai'), 'owner@example.org', 'openai'), 'secret-api-key');
    const secondKey = await request('/gemini', 'PUT', { apiKey: 'second-secret-key' });
    assert.equal((await secondKey.json()).activeProvider, 'gemini');
    assert.equal(activeModelProvider, 'gemini');
    assert.equal((await request('/openai/select', 'POST')).status, 200);
    assert.equal(activeModelProvider, 'openai');
    assert.equal((await request('/openai', 'DELETE')).status, 200);
    assert.equal(activeModelProvider, 'gemini');
    assert.equal((await request('/gemini', 'DELETE')).status, 200);
    assert.equal(activeModelProvider, null);
    assert.equal(records.size, 0);
    assert.ok(queries.every(q => q.email === 'owner@example.org'));
});

test('saved keys repair stale defaults and accounts without keys have no default provider', async t => {
    assert.equal(new User().activeModelProvider, null);
    let activeModelProvider = 'groq';
    let records = [{ provider: 'openai', updatedAt: new Date('2026-01-01') }];
    t.mock.method(User, 'findOne', async () => ({ activeModelProvider }));
    t.mock.method(User, 'updateOne', async (q, u) => { activeModelProvider = u.$set.activeModelProvider; });
    t.mock.method(ModelProvider, 'find', () => ({ select: async () => [...records] }));
    assert.equal((await providerStatus('owner@example.org')).activeProvider, 'openai');
    assert.equal(activeModelProvider, 'openai');
    records.push({ provider: 'gemini', updatedAt: new Date('2026-02-01') });
    assert.equal((await providerStatus('owner@example.org')).activeProvider, 'openai');
    activeModelProvider = 'groq';
    assert.equal((await providerStatus('owner@example.org')).activeProvider, 'gemini');
    assert.equal(activeModelProvider, 'gemini');
    records = [];
    assert.equal((await providerStatus('owner@example.org')).activeProvider, null);
    assert.equal(activeModelProvider, null);
    await assert.rejects(accountClient('owner@example.org'), /Add an API key/);
});

test('all three adapters use the selected model, sanitize errors and never fall back', async t => {
    let selected = 'openai', available = true;
    const calls = [];
    t.mock.method(User, 'findOne', async () => ({ activeModelProvider: selected }));
    t.mock.method(User, 'updateOne', async () => {});
    t.mock.method(ModelProvider, 'find', () => ({ select: async () => available ? [{ provider: selected }] : [] }));
    t.mock.method(ModelProvider, 'findOne', q => ({ select: async () => available ? { encryptedKey: encryptKey('private-test-key', q.email, q.provider) } : null }));
    t.mock.method(axios, 'post', async (url, body, options) => { calls.push({ url, body, options }); return { data: { model: body.model, choices: [{ finish_reason: 'stop', message: { content: 'OK' } }] } }; });
    for (selected of Object.keys(PROVIDERS)) {
        const client = await accountClient('owner@example.org');
        const result = await client.chat.completions.create({ model: 'ignored-model', messages: [{ role: 'user', content: 'hello' }] });
        assert.equal(result.model, PROVIDERS[selected].model);
        assert.equal(calls.at(-1).url, PROVIDERS[selected].url);
        assert.equal(calls.at(-1).options.headers.Authorization, 'Bearer private-test-key');
    }
    // Groq's reasoning model needs room to think before a short answer.
    await (await accountClient('owner@example.org')).chat.completions.create({ max_tokens: 30, messages: [] });
    assert.equal(calls.at(-1).body.max_tokens, 1024);
    assert.equal(calls.at(-1).body.reasoning_effort, 'low');
    calls.pop();
    available = false;
    await assert.rejects(accountClient('owner@example.org'), /Add an API key/);
    assert.equal(calls.length, 3);
    available = true;
    let failures = 0;
    t.mock.method(axios, 'post', async () => { failures++; throw { response: { status: 401, data: 'private-test-key' } }; });
    const client = await accountClient('owner@example.org');
    await assert.rejects(client.chat.completions.create({}), err => !err.message.includes('private-test-key') && err.status === 401);
    assert.equal(failures, 1);
});

test('account PhishTrace calls preserve the selected provider and do not retry failures', async () => {
    const { semanticCall } = require('./phishTrace');
    let calls = 0;
    const client = { provider: 'gemini', model: PROVIDERS.gemini.model, chat: { completions: { create: async params => {
        calls++;
        assert.equal(params.model, PROVIDERS.gemini.model);
        return { model: params.model, choices: [{ finish_reason: 'stop', message: { content: '{}' } }] };
    } } } };
    assert.equal((await semanticCall({}, { account: 'owner@example.org', client })).provider, 'gemini');
    client.chat.completions.create = async () => { calls++; throw Object.assign(new Error('Quota'), { status: 429 }); };
    await assert.rejects(semanticCall({}, { account: 'owner@example.org', client }), /Quota/);
    assert.equal(calls, 2);
});
