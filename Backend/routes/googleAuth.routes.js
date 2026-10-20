const express = require("express");
const nodemailer = require("nodemailer");
const axios = require("axios");
const { accountClient } = require("../utils/modelProviders");
const { redisConnection } = require("../middlewares/redisMiddlewares");
const User = require("../models/User.model");
const { getValidAccessToken, createOAuthClient } = require("../utils/tokenManager");
const { randomBytes, timingSafeEqual } = require('node:crypto');
const { requireAccount } = require('../middlewares/auth');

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
        // The worker already checks message dates; a cutoff avoids scanning the inbox during login.
        user.historySnapshotBefore = user.historySnapshotBefore || user.createdAt || new Date();
        user.hasSnapshotted = true;
        user.isLoggedIn = true;
        await user.save();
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

// Helper function to send marketing/promotional email
const sendMail = async (data) => {
    try {
        const token = await getValidAccessToken(data.from);
        const transporter = nodemailer.createTransport({
            service: "gmail",
            port: 465,
            secure: true,
            auth: { user: process.env.SMTP_mail, pass: process.env.SMTP_pass }
        });

        let mailOptions = {
            from: data.from,
            to: data.to,
            subject: data.subject || "Exciting Offer",
            text: "",
            html: ""
        };

        const emailPrompt = "Generate a mail to a user about an offer and company, around 200 words. Ask if interested, not interested, or want more info. Say 'Dear User'. Name: Prity Rastogi, Company: Reach-In Box.";
        const client = await accountClient(data.from.toLowerCase());
        const response = await client.chat.completions.create({
            model: client.model,
            temperature: 0.7,
            messages: [{ role: "user", content: emailPrompt }],
        });

        const generatedText = response.choices[0].message.content;
        mailOptions.html = `
        <div style="background-color:#f5f5f5;padding:20px;border-radius:10px;text-align:center;font-family:Arial,sans-serif;">
            <h2 style="color:#333;">Exciting Offer from Reach-In Box!</h2>
            <p style="font-size:16px;color:#666;">Dear User,</p>
            <p style="font-size:16px;color:#666;">${generatedText}</p>
            <p style="font-size:16px;color:#666;">Best regards,<br/><strong>Prity Rastogi</strong><br/>Reach-In Box</p>
        </div>`;

        const output = await transporter.sendMail(mailOptions);
        console.log(`📧 Marketing email sent from ${data.from} to ${data.to}`);
        return output;
    } catch (err) {
        console.error("❌ sendMail failed:", err.message);
        throw new Error("Sending Mail Failed: " + err.message);
    }
};

// Get recent emails (Fix: corrected route path to include :email parameter)
googleRouter.get("/all-mails/:email", requireAccount, async (req, res) => {
    try {
        const { email } = req.params;
        const token = await getValidAccessToken(email);
        const url = `https://gmail.googleapis.com/gmail/v1/users/${email}/messages?maxResults=50`;
        const config = {
            method: "GET",
            url,
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }
        };
        const response = await axios(config);
        res.json(response.data);
    } catch (error) {
        console.error(`❌ get /all-mails failed for ${req.params.email}:`, error.message);
        res.status(500).json({ error: error.message });
    }
});

// Check status of authenticated user (Verify existence and active session token)
googleRouter.get("/auth/status/:email", requireAccount, async (req, res) => {
    try {
        const { email } = req.params;
        const normalizedEmail = email.toLowerCase();
        const user = await User.findOne({ email: normalizedEmail });
        if (!user) {
            return res.status(401).json({ authenticated: false, error: "User not found" });
        }
        if (!user.isLoggedIn) {
            return res.status(401).json({ authenticated: false, error: "User not logged in" });
        }
        try {
            await getValidAccessToken(normalizedEmail);
            return res.status(200).json({ authenticated: true, email: normalizedEmail, csrfToken: req.session.csrfToken });
        } catch (tokenErr) {
            return res.status(401).json({ authenticated: false, error: tokenErr.message });
        }
    } catch (err) {
        console.error("❌ Status check failed:", err.message);
        res.status(500).json({ authenticated: false, error: err.message });
    }
});

googleRouter.get('/auth/session', requireAccount, (req, res) => res.json({ email: req.session.email, csrfToken: req.session.csrfToken }));
googleRouter.post('/auth/logout', requireAccount, async (req, res, next) => {
    try {
        await User.updateOne({ email: req.session.email }, { $set: { isLoggedIn: false } });
        req.session.destroy(err => err ? next(err) : res.clearCookie('mailsentinel.sid', { path: '/' }).json({ loggedOut: true }));
    } catch (err) { next(err); }
});
module.exports = { googleRouter, sendMail };
