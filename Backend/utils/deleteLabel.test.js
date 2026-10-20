const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const session = require('express-session');
const axios = require('axios');
const User = require('../models/User.model');
const CustomLabel = require('../models/CustomLabel.model');
const { labelsRouter } = require('../routes/labels.routes');

test('label deletion synchronizes Gmail, tolerates already-deleted labels and retains failed deletions', async t => {
    const app = express();
    app.use(session({ secret: 'fixture-session-secret-at-least-32-characters', resave: false, saveUninitialized: false }));
    app.get('/login', (req, res) => {
        req.session.email = 'owner@example.org'; req.session.csrfToken = 'fixture-csrf'; res.send('ok');
    });
    app.use('/api/labels', labelsRouter);
    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const base = `http://127.0.0.1:${server.address().port}`;
    const cookie = (await fetch(base + '/login')).headers.get('set-cookie').split(';')[0];
    let record;
    let gmailFailure;
    let databaseFailure = false;
    const events = [];
    t.mock.method(User, 'findOne', async () => ({ accessToken: 'fixture-token', expiresAt: new Date(Date.now() + 3600000) }));
    t.mock.method(CustomLabel, 'findOne', async query => {
        assert.deepEqual(query, { userEmail: 'owner@example.org', _id: 'fixture-label' });
        return record;
    });
    t.mock.method(CustomLabel, 'findOneAndDelete', async query => {
        assert.deepEqual(query, { userEmail: 'owner@example.org', _id: 'fixture-label' });
        events.push('database');
        if (databaseFailure) throw new Error('fixture database failure');
        const deleted = record; record = null; return deleted;
    });
    t.mock.method(axios, 'delete', async (url, config) => {
        events.push('gmail');
        assert.equal(url, 'https://gmail.googleapis.com/gmail/v1/users/owner%40example.org/labels/Label_123');
        assert.equal(config.timeout, 10000);
        assert.equal(config.headers.Authorization, 'Bearer fixture-token');
        if (gmailFailure) throw gmailFailure;
    });
    const request = (email = 'owner@example.org', csrf = true) => fetch(`${base}/api/labels/${email}/fixture-label`, {
        method: 'DELETE', headers: { Cookie: cookie, ...(csrf ? { 'X-CSRF-Token': 'fixture-csrf' } : {}) }
    });
    record = { gmailLabelId: 'Label_123' };
    assert.equal((await request('victim@example.org')).status, 403);
    assert.equal((await request('owner@example.org', false)).status, 403);
    assert.deepEqual(events, []);
    assert.equal((await request()).status, 200);
    assert.deepEqual(events, ['gmail', 'database']);
    assert.equal(record, null);

    for (const status of [403, 429, 500]) {
        events.length = 0; record = { gmailLabelId: 'Label_123' };
        gmailFailure = { response: { status } };
        assert.equal((await request()).status, 502);
        assert.deepEqual(events, ['gmail']);
        assert.ok(record);
    }
    events.length = 0;
    gmailFailure = { response: { status: 404 } };
    assert.equal((await request()).status, 200);
    assert.deepEqual(events, ['gmail', 'database']);

    events.length = 0; record = { gmailLabelId: null };
    assert.equal((await request()).status, 200);
    assert.deepEqual(events, ['database']);
    events.length = 0;
    assert.equal((await request()).status, 404);
    assert.deepEqual(events, []);

    record = { gmailLabelId: 'Label_123' }; gmailFailure = undefined; databaseFailure = true;
    assert.equal((await request()).status, 500);
    assert.ok(record);
    databaseFailure = false; gmailFailure = { response: { status: 404 } };
    assert.equal((await request()).status, 200);
    assert.equal(record, null);
});
