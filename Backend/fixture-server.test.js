const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFixtureApp } = require('./fixture-server');
test('synthetic endpoint uses shared service with mocked AI, no Gmail/database', async t => {
    const quote = 'Send me your OTP immediately.';
    const client = { chat: { completions: { create: async () => ({ model: 'mock-model', choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ findings: [{ kind: 'credential_request', evidence: [{ sourceId: 'body-1', quote }] }], organisationClaims: [] }) } }] }) } } };
    const server = createFixtureApp({ client }).listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const base = `http://127.0.0.1:${server.address().port}/api/fixtures/assess`;
    const res = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subject: 'Synthetic', body: quote }) });
    const data = await res.json();
    assert.equal(res.status, 200); assert.equal(data.synthetic, true);
    assert.equal(data.phishTrace.findings[0].origin, 'llm'); assert.equal(data.phishTrace.model, 'mock-model');
    assert.equal((await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 400);
});
