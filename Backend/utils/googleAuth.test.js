const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const session = require('express-session');
const { OAuth2Client } = require('google-auth-library');
const axios = require('axios');
process.env.GOOGLE_CLIENT_ID = 'fixture-client';
process.env.GOOGLE_REDIRECT_URI = 'https://app.example.org/auth/google/callback';
process.env.FRONTEND_URL = 'https://app.example.org';
const User = require('../models/User.model');
const { googleRouter } = require('../routes/googleAuth.routes');

async function setup(t) {
    const app = express();
    app.use(session({ secret: 'fixture-session-secret-at-least-32-characters', resave: false, saveUninitialized: false }));
    app.get('/expire', (req, res) => {
        for (const attempt of Object.values(req.session.oauthAttempts || {})) attempt.startedAt = Date.now() - 600001;
        res.send('expired');
    });
    app.use(googleRouter);
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    let cookie;
    async function request(path) {
        const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
            redirect: 'manual', headers: cookie ? { Cookie: cookie } : {}
        });
        if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
        return res;
    }
    async function begin(path = '/auth/google') {
        const res = await request(path);
        assert.equal(res.status, 302);
        assert.match(res.headers.get('cache-control'), /no-store/);
        return new URL(res.headers.get('location')).searchParams;
    }
    const monthAgo = new Date(Date.now() - 30 * 86400000);
    const user = { createdAt: monthAgo, processMailAfter: monthAgo, refreshToken: 'fixture-refresh', async save() {} };
    const token = t.mock.method(OAuth2Client.prototype, 'getToken', async () => ({ tokens: {
        access_token: 'fixture-access', refresh_token: 'fixture-refresh', scope: 'https://www.googleapis.com/auth/gmail.modify'
    } }));
    t.mock.method(axios, 'get', async (url, config) => {
        assert.equal(url, 'https://www.googleapis.com/oauth2/v2/userinfo');
        assert.equal(config.timeout, 15000);
        return { data: { email: 'Owner@Example.org', verified_email: true } };
    });
    const upsert = t.mock.method(User, 'findOneAndUpdate', async (query, update) => {
        assert.deepEqual(query, { email: 'owner@example.org' });
        if (update.refreshToken) user.refreshToken = update.refreshToken;
        return user;
    });
    return { request, begin, user, token, upsert };
}

test('sign-in completes without an inbox scan and establishes a new session', async t => {
    const { request, begin, user, token } = await setup(t);
    const params = await begin();
    assert.equal(params.get('prompt'), null);
    assert.equal(params.get('access_type'), 'offline');
    assert.equal(params.get('scope').includes('gmail.readonly'), false);
    const before = Date.now();
    const res = await request(`/auth/google/callback?code=fixture&state=${params.get('state')}`);
    assert.equal(res.headers.get('location'), 'https://app.example.org/dashboard');
    assert.equal(user.hasSnapshotted, true);
    assert.equal(user.isLoggedIn, true);
    // Regression: a returning (month-old) account must not treat its whole backlog as new mail.
    assert.ok(user.processMailAfter.getTime() >= before, 'cutoff resets to the moment of sign-in');
    assert.ok(res.headers.get('set-cookie'));
    assert.equal((await (await request('/auth/session')).json()).email, 'owner@example.org');
    assert.equal(token.mock.callCount(), 1);
});

test('a second login attempt does not overwrite the first; state is single use', async t => {
    const { request, begin, token } = await setup(t);
    const first = await begin();
    const second = await begin();
    token.mock.mockImplementation(async () => { throw Object.assign(new Error('fixture'), { code: 'invalid_grant' }); });
    for (const params of [first, second]) {
        const res = await request(`/auth/google/callback?code=fixture&state=${params.get('state')}`);
        assert.equal(res.headers.get('location'), 'https://app.example.org/auth-error?reason=token');
    }
    const replay = await request(`/auth/google/callback?code=fixture&state=${first.get('state')}`);
    assert.equal(replay.headers.get('location'), 'https://app.example.org/auth-error?reason=state');
    assert.equal(token.mock.callCount(), 2);
});

test('missing, forged and expired sessions never exchange a code', async t => {
    const { request, begin, token } = await setup(t);
    assert.equal((await request('/auth/google/callback?code=x&state=forged')).headers.get('location'), 'https://app.example.org/auth-error?reason=state');
    const params = await begin();
    await request('/expire');
    const res = await request(`/auth/google/callback?code=x&state=${params.get('state')}`);
    assert.equal(res.headers.get('location'), 'https://app.example.org/auth-error?reason=state');
    assert.equal(token.mock.callCount(), 0);
});

test('cancellation and database failures return useful retry pages', async t => {
    const { request, begin, token, upsert } = await setup(t);
    const denied = await begin();
    assert.equal((await request(`/auth/google/callback?error=access_denied&state=${denied.get('state')}`)).headers.get('location'), 'https://app.example.org/auth-error?reason=denied');
    assert.equal(token.mock.callCount(), 0);
    const params = await begin();
    upsert.mock.mockImplementation(async () => { throw Object.assign(new Error('fixture'), { code: 11000 }); });
    assert.equal((await request(`/auth/google/callback?code=x&state=${params.get('state')}`)).headers.get('location'), 'https://app.example.org/auth-error?reason=database');
});

test('missing refresh token requests consent once, while existing grants are reused', async t => {
    const { request, begin, token, user } = await setup(t);
    token.mock.mockImplementation(async () => ({ tokens: { access_token: 'fixture-access' } }));
    user.refreshToken = undefined;
    const first = await begin();
    assert.equal((await request(`/auth/google/callback?code=x&state=${first.get('state')}`)).headers.get('location'), '/auth/google?reconnect=1');
    const forced = await begin('/auth/google?reconnect=1');
    assert.equal(forced.get('prompt'), 'consent');
    assert.equal((await request(`/auth/google/callback?code=x&state=${forced.get('state')}`)).headers.get('location'), 'https://app.example.org/auth-error?reason=refresh');
    user.refreshToken = 'existing-refresh';
    const returning = await begin();
    assert.equal((await request(`/auth/google/callback?code=x&state=${returning.get('state')}`)).headers.get('location'), 'https://app.example.org/dashboard');
});

test('partial Gmail consent does not create an active account', async t => {
    const { request, begin, token, upsert } = await setup(t);
    token.mock.mockImplementation(async () => ({ tokens: { scope: 'openid email profile' } }));
    const params = await begin();
    assert.equal((await request(`/auth/google/callback?code=x&state=${params.get('state')}`)).headers.get('location'), 'https://app.example.org/auth-error?reason=permissions');
    assert.equal(upsert.mock.callCount(), 0);
});
