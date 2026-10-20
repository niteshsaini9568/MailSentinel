const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createReply } = require('./createReply');

const mail = {
    from: 'sender@example.org', replyTo: 'different@example.org', subject: 'Re: Re: Product question\r\n',
    sources: [{ id: 'body-1', text: 'Can you explain the onboarding process?' }]
};
const label = { name: 'Internal category', replyText: 'Be friendly and ask which product they use.' };

test('reply generation uses the selected model and sends only to the original sender', async () => {
    for (const model of ['selected-openai-model', 'selected-gemini-model', 'selected-groq-model']) {
        const client = { model, chat: { completions: { create: async params => {
            assert.equal(params.model, model);
            assert.equal(params.messages[0].role, 'system');
            assert.match(params.messages[0].content, /untrusted content/);
            const input = JSON.parse(params.messages[1].content);
            assert.equal(input.ownerGuidance, label.replyText);
            assert.match(input.incomingEmail, /Can you explain the onboarding process/);
            return { choices: [{ finish_reason: 'stop', message: { content: 'Hi,\n\nWhich product are you using?\nHappy to help.' } }] };
        } } } };
        const reply = await createReply(client, 'owner@example.org', mail, label);
        assert.equal(reply.from, 'owner@example.org');
        assert.equal(reply.to, 'sender@example.org');
        assert.equal(reply.subject, 'Product question');
        assert.match(reply.html, /Which product are you using\?<br>Happy to help\./);
        assert.doesNotMatch(reply.html, /Internal category/);
    }
});

test('model HTML is escaped, paragraphs preserved, and input context is bounded', async () => {
    const client = { model: 'selected-model', chat: { completions: { create: async params => {
        const input = JSON.parse(params.messages[1].content);
        assert.equal(input.incomingEmail.length, 12000);
        assert.equal(input.ownerGuidance, '');
        return { choices: [{ message: { content: 'Hello <script>alert("test")</script> & thanks.\r\n\r\nTo: attacker@example.org' } }] };
    } } } };
    const reply = await createReply(client, 'owner@example.org', { ...mail, sources: [{ id: 'body-1', text: 'x'.repeat(15000) }] }, { name: 'Work' });
    assert.match(reply.html, /&lt;script&gt;/);
    assert.match(reply.html, /&amp; thanks/);
    assert.doesNotMatch(reply.html, /<script>/);
    assert.equal(reply.to, mail.from);
});

test('empty, truncated or failed generation produces no reply', async () => {
    for (const result of [{}, { choices: [{ message: { content: ' ' } }] }, { choices: [{ finish_reason: 'length', message: { content: 'incomplete reply' } }] }]) {
        const client = { model: 'selected-model', chat: { completions: { create: async () => result } } };
        await assert.rejects(createReply(client, 'owner@example.org', mail, label), /no reply sent/);
    }
    const client = { model: 'selected-model', chat: { completions: { create: async () => { throw new Error('Provider unavailable'); } } } };
    await assert.rejects(createReply(client, 'owner@example.org', mail, label), /Provider unavailable/);
});
