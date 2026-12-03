// End-to-end run of the real app against an in-memory MongoDB, a fake Gmail mailbox and a fake
// model provider. Nothing leaves this machine: every axios request is answered by the fakes below.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const axios = require('axios');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { OAuth2Client } = require('google-auth-library');

const OWNER = 'owner@example.org';
const DAY = 86400000;
let mongo, server, base, app, User, EmailLog, pollAccounts;

// ── Fake Gmail: deliberately IGNORES the search query, so the app's own cutoff checks are what protect history ──
const mailbox = new Map();
const sent = [], drafts = [], llmCalls = [], watchCalls = [];
let seq = 0;
function deliver({ from, subject, body, at = Date.now(), headers = [] }) {
    const id = `msg${++seq}`;
    mailbox.set(id, { id, threadId: `thread-${id}`, internalDate: String(at), labelIds: ['INBOX', 'UNREAD'], snippet: body.slice(0, 80),
        payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: from }, { name: 'Subject', value: subject }, { name: 'Message-ID', value: `<${id}@mail.example>` }, ...headers],
            body: { data: Buffer.from(body).toString('base64url') } } });
    return id;
}
const decodeRaw = raw => Buffer.from(raw, 'base64url').toString('utf8');

function fakeModel(body) {
    const prompt = body.messages.map(m => m.content).join('\n');
    llmCalls.push(prompt.includes('Classify the following email') ? 'classify' : prompt.includes('classification rule') ? 'enhance' : prompt.includes('Write a concise') ? 'reply' : 'other');
    const content = llmCalls.at(-1) === 'classify' ? (/pricing|quote/i.test(prompt.split('Email:').pop()) ? 'Sales' : 'More Information')
        : llmCalls.at(-1) === 'enhance' ? 'Emails asking about pricing, quotes or buying the product.'
        : 'Hello,\n\nThanks for your interest. Could you share your team size so we can send the right pricing?';
    return { model: 'fake-model', choices: [{ finish_reason: 'stop', message: { content } }] };
}

function fakeNetwork(config) {
    const url = new URL(config.url, 'http://invalid');
    const body = typeof config.data === 'string' ? JSON.parse(config.data) : config.data;
    const route = `${config.method.toUpperCase()} ${url.host}${url.pathname}`;
    let m;
    const reply = data => ({ data, status: 200, statusText: 'OK', headers: {}, config, request: {} });
    if (route === 'GET www.googleapis.com/oauth2/v2/userinfo') return reply({ email: OWNER, verified_email: true });
    if (route === 'POST api.openai.com/v1/chat/completions') return reply(fakeModel(body));
    if (route === 'GET gmail.googleapis.com/gmail/v1/users/me/messages') {
        const unread = [...mailbox.values()].filter(x => x.labelIds.includes('UNREAD')).sort((a, b) => b.internalDate - a.internalDate);
        return reply({ messages: unread.slice(0, config.params.maxResults).map(({ id, threadId }) => ({ id, threadId })) });
    }
    if ((m = route.match(/^GET gmail\.googleapis\.com\/gmail\/v1\/users\/me\/messages\/([^/]+)$/))) return reply(mailbox.get(m[1]));
    if ((m = route.match(/^POST gmail\.googleapis\.com\/gmail\/v1\/users\/me\/messages\/([^/]+)\/modify$/))) {
        const msg = mailbox.get(m[1]);
        msg.labelIds = [...new Set([...msg.labelIds, ...(body.addLabelIds || [])])].filter(l => !(body.removeLabelIds || []).includes(l));
        return reply({ id: msg.id });
    }
    if (route === 'POST gmail.googleapis.com/gmail/v1/users/me/watch') { watchCalls.push(['watch', body.topicName]); return reply({ historyId: '1', expiration: String(Date.now() + 7 * DAY) }); }
    if (route === 'POST gmail.googleapis.com/gmail/v1/users/me/stop') { watchCalls.push(['stop']); return reply({}); }
    if (route === 'POST gmail.googleapis.com/gmail/v1/users/me/messages/send') { sent.push({ ...body, text: decodeRaw(body.raw) }); return reply({ id: 'sent' }); }
    if (route === 'POST gmail.googleapis.com/gmail/v1/users/me/drafts') { drafts.push({ ...body.message, text: decodeRaw(body.message.raw) }); return reply({ id: 'draft' }); }
    if (route === `POST gmail.googleapis.com/gmail/v1/users/${OWNER}/labels`) return reply({ id: 'Label_sales', name: body.name });
    if (route === 'GET gmail.googleapis.com/gmail/v1/users/me/labels') return reply({ labels: [{ id: 'Label_sales', name: 'Sales' }] });
    throw new Error(`Unexpected network call in e2e test: ${route}`);
}

// ── Browser-like client with a cookie jar ──
let cookie = '', csrf = '';
async function http(path, { method = 'GET', body, headers = {} } = {}) {
    const res = await fetch(`${base}${path}`, { method, redirect: 'manual', headers: { ...(cookie && { cookie }), ...(csrf && method !== 'GET' && { 'X-CSRF-Token': csrf }), ...(body && { 'Content-Type': 'application/json' }), ...headers }, body: body && JSON.stringify(body) });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return res;
}
async function pollUntilIdle() {
    for (let i = 0; i < 30; i++) if ((await pollAccounts()).handled === 0) return;
    throw new Error('poller never went idle');
}

before(async () => {
    mongo = await MongoMemoryServer.create();
    Object.assign(process.env, { NODE_ENV: 'test', MONGODB_URI: mongo.getUri('mailsentinel_e2e'), SESSION_SECRET: randomBytes(32).toString('hex'),
        PROVIDER_ENCRYPTION_KEY: randomBytes(32).toString('base64'), FRONTEND_URL: 'http://localhost:3000', GMAIL_PUBSUB_TOPIC: 'projects/e2e/topics/gmail', GMAIL_PUSH_TOKEN: 'e2e-push-token-0123456789', MAX_AI_EMAILS_PER_DAY: '50' });
    axios.defaults.adapter = async config => fakeNetwork(config);
    OAuth2Client.prototype.getToken = async () => ({ tokens: { access_token: 'fake-access', refresh_token: 'fake-refresh', expiry_date: Date.now() + 3600000, scope: 'https://www.googleapis.com/auth/gmail.modify' } });
    app = require('../index');
    ({ pollAccounts } = require('../utils/poller'));
    User = require('../models/User.model');
    EmailLog = require('../models/EmailLog.model');
    await require('../config/db')();
    server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
    server?.close();
    await require('mongoose').disconnect();
    await mongo?.stop();
});

test('a month-old account with a full inbox: only mail arriving after switch-on is ever answered', async () => {
    // The reported situation: the account was connected a month ago and 40 unread emails sit in the inbox.
    const monthAgo = new Date(Date.now() - 30 * DAY);
    await User.collection.insertOne({ email: OWNER, accessToken: 'old', refreshToken: 'fake-refresh', expiresAt: new Date(Date.now() + 3600000), isLoggedIn: false, hasSnapshotted: true, processMailAfter: monthAgo, createdAt: monthAgo, updatedAt: monthAgo });
    for (let i = 0; i < 40; i++) deliver({ from: `Customer ${i} <c${i}@client.example>`, subject: `Old pricing question ${i}`, body: 'Can I get a pricing quote?', at: Date.now() - (i + 1) * 3600000 * 12 });

    // Sign in through the real OAuth routes.
    const start = await http('/auth/google');
    const state = new URL(start.headers.get('location')).searchParams.get('state');
    const callback = await http(`/auth/google/callback?code=fake&state=${state}`);
    assert.equal(callback.headers.get('location'), 'http://localhost:3000/dashboard');
    const session = await (await http('/auth/session')).json();
    assert.equal(session.email, OWNER); csrf = session.csrfToken;

    // Connect a provider key, then create an auto-reply rule ("toggle on the reply").
    assert.equal((await http('/api/model-providers/openai', { method: 'PUT', body: { apiKey: 'sk-fake-test-key-123' } })).status, 200);
    const created = await http(`/api/labels/${OWNER}`, { method: 'POST', body: { name: 'Sales', description: 'pricing questions', color: '#3b82f6', autoReply: true } });
    assert.equal(created.status, 201);
    llmCalls.length = 0;

    await pollUntilIdle();
    assert.deepEqual(llmCalls, [], 'no model calls for inbox history');
    assert.equal(sent.length + drafts.length, 0, 'no replies or drafts for inbox history');
    assert.equal(await EmailLog.countDocuments(), 0);
    assert.ok([...mailbox.values()].every(m => m.labelIds.includes('UNREAD')), 'history left untouched');

    // New mail arrives after switch-on.
    const lead = deliver({ from: 'Alice <alice@client.example>', subject: 'Pricing for 20 seats?', body: 'Hi, could you send a pricing quote for 20 seats?' });
    const general = deliver({ from: 'Bob <bob@friend.example>', subject: 'Lunch', body: 'Are you free for lunch on Friday?' });
    deliver({ from: 'Shop <news@shop.example>', subject: 'Pricing sale!', body: 'Big pricing sale', headers: [{ name: 'List-Unsubscribe', value: '<mailto:u@shop.example>' }] });
    deliver({ from: 'no-reply@bank.example', subject: 'Statement', body: 'Your pricing statement' });
    deliver({ from: `Me <${OWNER}>`, subject: 'Note to self: pricing', body: 'pricing quote reminder' });
    deliver({ from: 'Bot <bot@vendor.example>', subject: 'Re: pricing', body: 'I am out of office', headers: [{ name: 'Auto-Submitted', value: 'auto-replied' }] });

    await pollUntilIdle();
    assert.deepEqual(llmCalls.sort(), ['classify', 'classify', 'reply'], 'only the two human emails are classified; only the sales lead gets a reply');
    assert.equal(sent.length, 1); assert.equal(drafts.length, 0);
    assert.match(sent[0].text, /^To: alice@client\.example$/m);
    assert.match(sent[0].text, /^Auto-Submitted: auto-replied$/m);
    assert.match(sent[0].text, new RegExp(`^In-Reply-To: <${lead}@mail\\.example>$`, 'm'));
    assert.equal(sent[0].threadId, `thread-${lead}`);
    assert.ok(!mailbox.get(lead).labelIds.includes('UNREAD') && mailbox.get(lead).labelIds.includes('Label_sales'));
    assert.ok(mailbox.get(general).labelIds.includes('UNREAD'), 'uncategorised mail is not answered or marked read');

    const log = await (await http(`/api/labels/${OWNER}/emails/log`)).json();
    assert.deepEqual(log.emails.map(e => [e.subject, e.label, e.autoReplied, e.savedToDraft]).sort(),
        [['Lunch', 'More Information', false, false], ['Pricing for 20 seats?', 'Sales', true, false]]);

    // Re-polling and overlapping runs never repeat work.
    const callsBefore = llmCalls.length;
    await Promise.all([pollAccounts(), pollAccounts(), pollAccounts()]);
    assert.equal(llmCalls.length, callsBefore); assert.equal(sent.length, 1);
});

test('switching the rule to drafts saves a draft instead of sending', async () => {
    const labels = (await (await http(`/api/labels/${OWNER}`)).json()).labels;
    assert.equal((await http(`/api/labels/${OWNER}/${labels[0].id}`, { method: 'PATCH', body: { autoReply: 'yes' } })).status, 400);
    assert.equal((await http(`/api/labels/${OWNER}/${labels[0].id}`, { method: 'PATCH', body: { autoReply: false } })).status, 200);
    deliver({ from: 'Carol <carol@client.example>', subject: 'Quote please', body: 'Need a quote for pricing' });
    await pollUntilIdle();
    assert.equal(sent.length, 1); assert.equal(drafts.length, 1);
    assert.match(drafts[0].text, /^To: carol@client\.example$/m);
});

test('daily AI cap stops processing once reached', async () => {
    process.env.MAX_AI_EMAILS_PER_DAY = String(await EmailLog.countDocuments());
    const calls = llmCalls.length;
    deliver({ from: 'Dan <dan@client.example>', subject: 'pricing', body: 'pricing quote?' });
    await pollUntilIdle();
    assert.equal(llmCalls.length, calls);
    process.env.MAX_AI_EMAILS_PER_DAY = '50';
    await pollUntilIdle(); // once the cap lifts, the held-back email is processed
    assert.ok(llmCalls.length > calls);
});

const push = (email, token = process.env.GMAIL_PUSH_TOKEN) => fetch(`${base}/api/gmail/push?token=${token}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { data: Buffer.from(JSON.stringify({ emailAddress: email, historyId: '2' })).toString('base64'), messageId: '1' }, subscription: 'projects/e2e/subscriptions/gmail' }) });

test('Gmail push: watch is registered at sign-in and a notification processes new mail without any poller', async () => {
    assert.deepEqual(watchCalls[0], ['watch', 'projects/e2e/topics/gmail'], 'sign-in registers the Gmail watch');
    assert.equal((await push(OWNER, 'wrong-token-000000000000')).status, 401);
    assert.equal((await push('stranger@example.org')).status, 204, 'unknown mailbox is acknowledged and ignored');
    const before = sent.length + drafts.length;
    const id = deliver({ from: 'Gina <gina@client.example>', subject: 'pricing please', body: 'Could you send a pricing quote?' });
    assert.equal((await push(OWNER)).status, 204);
    assert.equal(sent.length + drafts.length, before + 1, 'the pushed message was handled');
    assert.ok(!mailbox.get(id).labelIds.includes('UNREAD'));
    assert.equal((await push(OWNER)).status, 204);
    assert.equal(sent.length + drafts.length, before + 1, 'duplicate notification does nothing');
    // A burst of more mail than one poll round handles is drained by a single notification.
    const burst = Array.from({ length: 5 }, (_, i) => deliver({ from: `Lead ${i} <lead${i}@client.example>`, subject: 'quote', body: 'pricing quote?' }));
    await push(OWNER);
    assert.ok(burst.every(m => !mailbox.get(m).labelIds.includes('UNREAD')));
    assert.equal((await fetch(`${base}/health/deep`)).status, 200);
});

test('signing out stops all processing; signing back in does not replay mail missed meanwhile', async () => {
    assert.equal((await http('/auth/logout', { method: 'POST' })).status, 200);
    assert.deepEqual(watchCalls.at(-1), ['stop'], 'signing out stops Gmail notifications');
    assert.equal((await http('/auth/session')).status, 401);
    const calls = llmCalls.length;
    deliver({ from: 'Eve <eve@client.example>', subject: 'pricing while away', body: 'pricing quote?' });
    await pollUntilIdle();
    assert.equal(llmCalls.length, calls, 'signed-out account is not polled');

    cookie = ''; csrf = '';
    const start = await http('/auth/google');
    await http(`/auth/google/callback?code=fake&state=${new URL(start.headers.get('location')).searchParams.get('state')}`);
    await pollUntilIdle();
    assert.equal(llmCalls.length, calls, 'mail received while signed out is treated as history');
});

test('deploying over an old database: a signed-in legacy account does not replay its backlog', async () => {
    const legacy = 'legacy@example.org', monthAgo = new Date(Date.now() - 30 * DAY);
    // Shape of an account written by the previous version (old cutoff field, still marked signed in).
    await User.collection.insertOne({ email: legacy, accessToken: 'old', refreshToken: 'r', expiresAt: new Date(Date.now() + 3600000), isLoggedIn: true, hasSnapshotted: true, historySnapshotBefore: monthAgo, createdAt: monthAgo, updatedAt: monthAgo });
    await require('../models/ModelProvider.model').create({ email: legacy, provider: 'openai', encryptedKey: require('../utils/modelProviders').encryptKey('sk-legacy-key-123', legacy, 'openai') });
    deliver({ from: 'Frank <frank@client.example>', subject: 'old pricing', body: 'pricing quote?', at: Date.now() - 5 * DAY });
    const calls = llmCalls.length;
    await pollUntilIdle();
    assert.equal(llmCalls.length, calls);
    assert.ok((await User.findOne({ email: legacy })).processMailAfter > monthAgo, 'cutoff moved to now');
});
