const express = require("express");
const { timingSafeEqual } = require("node:crypto");
const User = require("../models/User.model");
const { pollAccount } = require("../utils/poller");
const { ensureWatch } = require("../utils/gmailWatch");

const gmailPushRouter = express.Router();

// Google Pub/Sub push subscription endpoint: https://<backend>/api/gmail/push?token=<GMAIL_PUSH_TOKEN>
// The notification only says "this mailbox changed"; the normal checks (cutoff, skip rules, daily cap,
// one-time claim per message) decide what, if anything, is processed.
gmailPushRouter.post("/api/gmail/push", async (req, res) => {
    const secret = process.env.GMAIL_PUSH_TOKEN || '';
    const given = Buffer.from(String(req.query.token || ''));
    if (secret.length < 16 || given.length !== Buffer.byteLength(secret) || !timingSafeEqual(given, Buffer.from(secret))) {
        return res.status(401).json({ error: 'Unauthorized' });
    }
    let email;
    try { email = String(JSON.parse(Buffer.from(req.body?.message?.data || '', 'base64').toString('utf8')).emailAddress || '').toLowerCase(); }
    catch { return res.status(204).end(); } // malformed: acknowledge so Pub/Sub does not retry it forever
    try {
        const user = await User.findOne({ email, isLoggedIn: true, hasSnapshotted: true });
        if (!user) console.log('Push: no signed-in account for this mailbox');
        if (user) {
            // A burst of mail can arrive as one notification: keep going until nothing new is left (bounded).
            let handled = 0;
            for (let round = 0, n; round < 4 && (n = await pollAccount(user)) > 0; round++) handled += n;
            console.log(`Push: ${handled} new message(s) handled`);
            await ensureWatch(email);
        }
    } catch (err) {
        console.error(`Push processing for ${email} failed:`, err.response?.data?.error?.message || err.message);
    }
    // Always acknowledge: redelivery would only repeat the same idempotent work.
    res.status(204).end();
});

module.exports = { gmailPushRouter };
