const express = require("express");
const axios = require("axios");
const User = require("../models/User.model");
const { createOAuthClient } = require("../utils/tokenManager");
const { randomBytes, timingSafeEqual } = require('node:crypto');
const { requireAccount } = require('../middlewares/auth');
const { ensureWatch, stopWatch } = require('../utils/gmailWatch');

require("dotenv").config();

const googleRouter = express.Router();

const frontendUrl = () => (process.env.FRONTEND_URL || "https://mail-sentinel.vercel.app").replace(/\/$/, "");
const authError = (res, reason) => res.redirect(`${frontendUrl()}/auth-error?reason=${reason}`);
const STATE_TTL = 10 * 60 * 1000;

// Auth redirects and session responses must never be reused by a browser or proxy.
googleRouter.use('/auth', (req, res, next) => {
    res.set('Cache-Control', 'no-store, private');
    next();
});

googleRouter.get("/auth/google", (req, res) => {
    const state = randomBytes(32).toString('hex');
    const attempts = Object.entries(req.session.oauthAttempts || {})
        .filter(([, attempt]) => Date.now() - attempt.startedAt < STATE_TTL).slice(-4);
    req.session.oauthAttempts = Object.fromEntries([...attempts, [state, { startedAt: Date.now(), forceConsent: req.query.reconnect === '1' }]]);
    const authUrl = createOAuthClient().generateAuthUrl({
        state,
        access_type: "offline",
        ...(req.query.reconnect === '1' ? { prompt: "consent" } : {}),
        scope: [
            "https://www.googleapis.com/auth/userinfo.email",
            "https://www.googleapis.com/auth/userinfo.profile",
            "https://www.googleapis.com/auth/gmail.modify"
        ]
    });
    req.session.save(err => {
        if (err) {
            console.error('OAuth session could not be saved');
            return authError(res, 'session');
        }
        res.redirect(authUrl);
    });
});

googleRouter.get("/auth/google/callback", async (req, res) => {
    const { code, state } = req.query;
    const attempts = req.session.oauthAttempts || {};
    const expected = typeof state === 'string' && /^[a-f0-9]{64}$/.test(state)
        ? Object.keys(attempts).find(key => key.length === state.length && timingSafeEqual(Buffer.from(key), Buffer.from(state)))
        : undefined;
    if (!expected || Date.now() - attempts[expected].startedAt >= STATE_TTL) return authError(res, 'state');
    const attempt = attempts[expected];
    delete attempts[expected];
    let stage = 'session';
    try {
        await new Promise((resolve, reject) => req.session.save(err => err ? reject(err) : resolve()));
        if (req.query.error) return authError(res, 'denied');
        if (typeof code !== 'string' || !code) return authError(res, 'code');
        stage = 'token';
        const { tokens } = await createOAuthClient().getToken(code);
        if (tokens.scope && !tokens.scope.split(' ').includes('https://www.googleapis.com/auth/gmail.modify')) {
            return authError(res, 'permissions');
        }
        const accessToken = tokens.access_token;
        stage = 'profile';
        const userInfoResponse = await axios.get(
            "https://www.googleapis.com/oauth2/v2/userinfo",
            { timeout: 15000, headers: { Authorization: `Bearer ${accessToken}` } }
        );
        const userEmail = userInfoResponse.data.email;
        if (typeof userEmail !== 'string' || !userInfoResponse.data.verified_email) {
            throw new Error('Google did not return a verified email');
        }
        const email = userEmail.toLowerCase();
        stage = 'database';
        const updateFields = {
            accessToken,
            expiresAt: new Date(tokens.expiry_date || (Date.now() + 3600 * 1000)),
            isLoggedIn: false
        };
        if (tokens.refresh_token) updateFields.refreshToken = tokens.refresh_token;
        const user = await User.findOneAndUpdate({ email }, updateFields, { upsert: true, new: true });
        if (!user.refreshToken) {
            // Google can omit a refresh token on repeat grants; request explicit consent once.
            if (attempt.forceConsent) return authError(res, 'refresh');
            return res.redirect('/auth/google?reconnect=1');
        }
        // Only mail that arrives after this sign-in is ever processed. Reset on every sign-in so
        // a returning account never treats its backlog (or mail received while signed out) as new.
        user.processMailAfter = new Date();
        user.hasSnapshotted = true;
        user.isLoggedIn = true;
        await user.save();
        await ensureWatch(email, { force: true });
        stage = 'session';
        await new Promise((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
        req.session.email = email;
        req.session.csrfToken = randomBytes(32).toString('hex');
        await new Promise((resolve, reject) => req.session.save(err => err ? reject(err) : resolve()));
        console.log(`Google sign-in completed for ${email}`);
        res.redirect(`${frontendUrl()}/dashboard`);
    } catch (error) {
        console.error(`OAuth failed at ${stage}:`, error.code || error.response?.status || error.name);
        authError(res, stage);
    }
});

googleRouter.get('/auth/session', requireAccount, async (req, res) => {
    await ensureWatch(req.session.email); // renews the 7-day Gmail watch when it is close to expiry
    res.json({ email: req.session.email, csrfToken: req.session.csrfToken });
});
googleRouter.post('/auth/logout', requireAccount, async (req, res, next) => {
    try {
        await stopWatch(req.session.email);
        await User.updateOne({ email: req.session.email }, { $set: { isLoggedIn: false } });
        req.session.destroy(err => err ? next(err) : res.clearCookie('mailsentinel.sid', { path: '/' }).json({ loggedOut: true }));
    } catch (err) { next(err); }
});
module.exports = { googleRouter };
