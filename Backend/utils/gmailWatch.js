// Gmail push notifications: Gmail tells /api/gmail/push about new mail, so no cron or polling loop is needed.
// A watch lasts 7 days; it is renewed on sign-in, dashboard visits and every push it delivers.
const axios = require('axios');
const User = require('../models/User.model');
const { getValidAccessToken } = require('./tokenManager');

const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const RENEW_BEFORE_MS = 2 * 86400000;

async function ensureWatch(email, { force = false } = {}) {
    const topicName = process.env.GMAIL_PUBSUB_TOPIC;
    if (!topicName) return false;
    const user = await User.findOne({ email });
    if (!user?.isLoggedIn) return false;
    if (!force && user.gmailWatchExpiresAt && user.gmailWatchExpiresAt.getTime() - Date.now() > RENEW_BEFORE_MS) return true;
    const token = await getValidAccessToken(email);
    const { data } = await axios.post(`${GMAIL}/watch`, { topicName, labelIds: ['INBOX'], labelFilterBehavior: 'INCLUDE' },
        { headers: { Authorization: `Bearer ${token}` }, timeout: 15000 });
    await User.updateOne({ email }, { $set: { gmailWatchExpiresAt: new Date(Number(data.expiration)) } });
    return true;
}

async function stopWatch(email) {
    if (!process.env.GMAIL_PUBSUB_TOPIC) return;
    const token = await getValidAccessToken(email);
    await axios.post(`${GMAIL}/stop`, {}, { headers: { Authorization: `Bearer ${token}` }, timeout: 15000 });
    await User.updateOne({ email }, { $unset: { gmailWatchExpiresAt: '' } });
}

// Watch failures must never block sign-in or sign-out; they are logged and retried on the next visit.
const quietly = (label, fn) => (...args) => fn(...args).catch(err => {
    console.error(`Gmail ${label} failed:`, err.response?.data?.error?.message || err.message);
    return false;
});

module.exports = { ensureWatch: quietly('watch', ensureWatch), stopWatch: quietly('stop', stopWatch) };
