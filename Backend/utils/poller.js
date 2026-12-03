// Checks a mailbox for new mail and processes it inline. Triggered by Gmail push on Vercel
// (serverless, no background worker) and from a timer in local `node index.js`.
const axios = require('axios');
const User = require('../models/User.model');
const CustomLabel = require('../models/CustomLabel.model');
const EmailLog = require('../models/EmailLog.model');
const MessageCheckpoint = require('../models/MessageCheckpoint.model');
const { accountClient, providerStatus } = require('./modelProviders');
const { getValidAccessToken } = require('./tokenManager');
const { processIncomingEmail } = require('./processIncomingEmail');
const { assessEmail } = require('./phishTrace');
const { messageIdentity } = require('./messageIdentity');
const { incomingMailQuery } = require('./incomingMailQuery');
const { createReply } = require('./createReply');

const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const MAX_EMAILS_PER_POLL = 3;
// Hard ceiling on AI-processed mail per account per 24h, so a misconfiguration can never drain provider credits.
const dailyLimit = () => Number(process.env.MAX_AI_EMAILS_PER_DAY) || 50;

const auth = token => ({ headers: { Authorization: `Bearer ${token}` }, timeout: 15000 });
const mimeHeader = value => /^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value).toString('base64')}?=`;

function rawReply(reply, mail) {
    const subject = /^re:/i.test(reply.subject) ? reply.subject : `Re: ${reply.subject || reply.label}`;
    return Buffer.from([
        'MIME-Version: 1.0',
        'Content-Type: text/html; charset=utf-8',
        `From: ${reply.from}`,
        `To: ${reply.to}`,
        `Subject: ${mimeHeader(subject)}`,
        // RFC 3834: tells other auto-responders not to answer us (prevents reply ping-pong).
        'Auto-Submitted: auto-replied',
        ...(mail.rfcMessageId ? [`In-Reply-To: ${mail.rfcMessageId}`, `References: ${mail.rfcMessageId}`] : []),
        '',
        reply.html,
    ].join('\r\n')).toString('base64url');
}

async function gmailLabelId(token, label) {
    if (label.gmailLabelId) return label.gmailLabelId;
    const { data } = await axios.get(`${GMAIL}/labels`, auth(token));
    return data.labels?.find(l => l.name.toLowerCase() === label.name.toLowerCase())?.id || null;
}

async function classifyEmail(userEmail, emailContext) {
    // Uncategorised mail is only logged: never replied to or drafted (no extra model spend).
    const fallback = { name: 'More Information', color: '#0891b2', autoReply: false, noReply: true };
    const customLabels = await CustomLabel.find({ userEmail });
    if (customLabels.length === 0) return fallback;
    const client = await accountClient(userEmail);
    const allLabels = [...customLabels, fallback];
    const labelList = allLabels.map((l, i) => `${i + 1}. ${l.name}: ${l.enhancedPrompt || 'Anything that fits no other category.'}`).join('\n');
    const response = await client.chat.completions.create({
        model: client.model,
        temperature: 0.1,
        max_tokens: 30,
        messages: [{ role: 'user', content: `Classify the following email into exactly ONE of these categories:\n\n${labelList}\n\nReply with ONLY the exact category name, nothing else.\n\nEmail:\n${emailContext}` }],
    });
    const answer = (response.choices[0]?.message?.content || '').trim().toLowerCase().replace(/^\d+\.\s*/, '').replace(/[."']/g, '');
    return allLabels.find(l => answer === l.name.toLowerCase()) || allLabels.find(l => answer.includes(l.name.toLowerCase())) || fallback;
}

function dependencies(user, token) {
    const email = user.email;
    return {
        logs: EmailLog, checkpoints: MessageCheckpoint,
        loadUser: () => User.findOne({ email }),
        fetchMessage: async (account, id) => (await axios.get(`${GMAIL}/messages/${encodeURIComponent(id)}`, auth(token))).data,
        assess: (mail, settings) => assessEmail(mail, settings, { account: email }),
        classify: classifyEmail,
        act: async (account, id, mail, label) => {
            const labelId = await gmailLabelId(token, label);
            if (labelId) await axios.post(`${GMAIL}/messages/${encodeURIComponent(id)}/modify`, { addLabelIds: [labelId] }, auth(token));
            if (label.noReply) return;
            const reply = await createReply(await accountClient(account), account, mail, label);
            const message = { raw: rawReply(reply, mail), ...(mail.threadId ? { threadId: mail.threadId } : {}) };
            if (label.autoReply) await axios.post(`${GMAIL}/messages/send`, message, auth(token));
            else await axios.post(`${GMAIL}/drafts`, { message }, auth(token));
            await axios.post(`${GMAIL}/messages/${encodeURIComponent(id)}/modify`, { removeLabelIds: ['UNREAD'] }, auth(token));
        },
    };
}

async function pollAccount(user) {
    const email = user.email;
    if (!user.processMailAfter) {
        // Legacy account without a cutoff: start from now instead of replaying its inbox.
        await User.updateOne({ _id: user._id }, { $set: { processMailAfter: new Date() } });
        return 0;
    }
    if (!(await providerStatus(email)).activeProvider) return 0;
    const used = await EmailLog.countDocuments({ userEmail: email, processedAt: { $gte: new Date(Date.now() - 86400000) } });
    const budget = Math.min(MAX_EMAILS_PER_POLL, dailyLimit() - used);
    if (budget <= 0) return 0;
    const token = await getValidAccessToken(email);
    // List more than we process so already-handled or skipped messages cannot starve newer ones.
    const { data } = await axios.get(`${GMAIL}/messages`, { ...auth(token), params: { q: incomingMailQuery(user), maxResults: 25 } });
    const deps = dependencies(user, token);
    let handled = 0;
    for (const { id } of data.messages || []) {
        if (handled >= budget) break;
        if (await EmailLog.exists({ userEmail: email, messageId: id }) || await MessageCheckpoint.exists({ _id: messageIdentity(email, id) })) continue;
        handled++;
        try { await processIncomingEmail(email, id, deps); }
        catch (err) { console.error(`Message ${id} for ${email} failed:`, err.response?.data?.error?.message || err.message); }
    }
    return handled;
}

async function pollAccounts({ deadline = Infinity } = {}) {
    const users = await User.find({ isLoggedIn: true, hasSnapshotted: true });
    const summary = { accounts: users.length, handled: 0, errors: 0 };
    for (const user of users) {
        if (Date.now() > deadline) break;
        try { summary.handled += await pollAccount(user); }
        catch (err) {
            summary.errors++;
            console.error(`Polling ${user.email} failed:`, err.response?.data?.error?.message || err.message);
        }
    }
    return summary;
}

module.exports = { pollAccounts, pollAccount, classifyEmail, rawReply };
